// lib/broadcast.js — рассылка от админа. Админ пишет «broadcast» (или отвечает этим словом на любое сообщение),
// присылает что угодно — текст, фото, видео, альбомную подпись, кнопки, — выбирает аудиторию и подтверждает.
// Бот копирует сообщение (copyMessage: без «Переслано от»), по одному игроку, не больше ~20 в секунду.
// Отправка идёт в обработчике нажатия, пока есть время, потом продолжается в sync() при любом действии в игре.
import { NOW } from './sql.js';
import { tr, langOf } from './bot_i18n.js';

const DAY = 86400;
export const AUDIENCES = ['all', 'active', 'inactive', 'vip', 'ru', 'en', 'new'];
// кому: все игроки, кроме забаненных; активные — заходили за 7 дней, неактивные — нет; новые — пришли за 7 дней
const WHERE = {
  all: '1',
  active: `u.last_seen >= ${NOW} - ${7 * DAY}`,
  inactive: `u.last_seen < ${NOW} - ${7 * DAY}`,
  vip: 'u.is_vip = 1',
  ru: "COALESCE((SELECT lang FROM user_settings s WHERE s.user_id = u.id), 'en') = 'ru'",
  en: "COALESCE((SELECT lang FROM user_settings s WHERE s.user_id = u.id), 'en') <> 'ru'",
  new: `u.created_at >= ${NOW} - ${7 * DAY}`,
};
const audienceSql = (a) => `FROM users u WHERE u.id > 0 AND u.is_banned = 0 AND (${WHERE[a] ?? '0'})`;

export async function audienceCounts(db) {
  const out = {};
  for (const a of AUDIENCES) out[a] = (await db.get(`SELECT count(*) AS n ${audienceSql(a)}`)).n;
  return out;
}

export async function createDraft(db, adminId, fromChatId, messageId) {
  const r = await db.run(`INSERT INTO broadcasts (admin_id, from_chat_id, message_id, created_at) VALUES (:a, :c, :m, ${NOW})`,
    { ':a': adminId, ':c': fromChatId, ':m': messageId });
  return Number(r.lastInsertRowid);
}
export const getBroadcast = (db, id) => db.get('SELECT * FROM broadcasts WHERE id = :i', { ':i': Math.floor(Number(id)) || 0 });

// запуск: очередь заполняется один раз (повторное нажатие ничего не меняет)
export async function startBroadcast(db, id, audience, statusChatId, statusMsgId) {
  if (!AUDIENCES.includes(audience)) throw new Error('BAD_AUDIENCE');
  const b = await getBroadcast(db, id);
  if (!b || b.status !== 'draft') return b;
  const r = await db.run(`UPDATE broadcasts SET status = 'sending', audience = :a, started_at = ${NOW}, status_chat_id = :sc, status_msg_id = :sm
    WHERE id = :i AND status = 'draft'`, { ':a': audience, ':i': b.id, ':sc': statusChatId, ':sm': statusMsgId });
  if (!r.rowsAffected) return getBroadcast(db, id);
  await db.run(`INSERT INTO broadcast_queue (broadcast_id, user_id) SELECT :i, u.id ${audienceSql(audience)} ON CONFLICT DO NOTHING`, { ':i': b.id });
  await db.run('UPDATE broadcasts SET total = (SELECT count(*) FROM broadcast_queue WHERE broadcast_id = :i) WHERE id = :i', { ':i': b.id });
  return getBroadcast(db, id);
}
export async function stopBroadcast(db, id) {
  await db.run(`UPDATE broadcasts SET status = 'stopped', finished_at = ${NOW} WHERE id = :i AND status IN ('draft', 'sending')`, { ':i': Math.floor(Number(id)) || 0 });
  return getBroadcast(db, id);
}

function pause(ms) { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch { /* без паузы */ } }

// отправить следующую порцию; budgetMs — сколько можно потратить, limit — не больше стольких сообщений
export async function pumpBroadcasts(db, api, { limit = 15, budgetMs = 3000, gapMs = 45 } = {}) {
  const t0 = Date.now();
  const b = await db.get("SELECT * FROM broadcasts WHERE status = 'sending' ORDER BY id LIMIT 1").catch(() => null);
  if (!b) return 0;
  let n = 0;
  while (n < limit && Date.now() - t0 < budgetMs) {
    const row = await db.get('SELECT user_id FROM broadcast_queue WHERE broadcast_id = :b AND claimed_at IS NULL LIMIT 1', { ':b': b.id });
    if (!row) {
      // всё разослано (зависшие больше 2 минут — считаем недоставленными)
      await db.run(`UPDATE broadcast_queue SET done_at = ${NOW}, ok = 0 WHERE broadcast_id = :b AND done_at IS NULL AND claimed_at < ${NOW} - 120`, { ':b': b.id });
      const left = await db.get('SELECT count(*) AS n FROM broadcast_queue WHERE broadcast_id = :b AND done_at IS NULL', { ':b': b.id });
      if (!left.n) await db.run(`UPDATE broadcasts SET status = 'done', finished_at = ${NOW},
        sent = (SELECT count(*) FROM broadcast_queue WHERE broadcast_id = :b AND ok = 1),
        failed = (SELECT count(*) FROM broadcast_queue WHERE broadcast_id = :b AND ok = 0) WHERE id = :b AND status = 'sending'`, { ':b': b.id });
      // итог — в сообщение со статусом у админа
      const fin = await getBroadcast(db, b.id);
      if (!left.n && fin.status_chat_id && fin.status_msg_id) {
        const sc = statusScreen(fin, await langOf(db, fin.admin_id));
        await api.editMessageText({ chat_id: fin.status_chat_id, message_id: fin.status_msg_id, text: sc.text, parse_mode: 'HTML', reply_markup: sc.reply_markup }).catch(() => {});
      }
      break;
    }
    const claim = await db.run(`UPDATE broadcast_queue SET claimed_at = ${NOW} WHERE broadcast_id = :b AND user_id = :u AND claimed_at IS NULL`, { ':b': b.id, ':u': row.user_id });
    if (!claim.rowsAffected) continue;
    let ok = 1;
    try {
      await api.copyMessage({ chat_id: row.user_id, from_chat_id: b.from_chat_id, message_id: b.message_id });
    } catch (e) {
      const retry = Number(e?.parameters?.retry_after ?? e?.retry_after ?? 0);
      if (retry > 0 || /too many requests/i.test(String(e?.description ?? e?.message ?? ''))) {
        // лимит Telegram: вернуть игрока в очередь и закончить порцию
        await db.run('UPDATE broadcast_queue SET claimed_at = NULL WHERE broadcast_id = :b AND user_id = :u', { ':b': b.id, ':u': row.user_id });
        break;
      }
      ok = 0;
    }
    await db.run(`UPDATE broadcast_queue SET done_at = ${NOW}, ok = :ok WHERE broadcast_id = :b AND user_id = :u`, { ':ok': ok, ':b': b.id, ':u': row.user_id });
    await db.run(`UPDATE broadcasts SET ${ok ? 'sent = sent + 1' : 'failed = failed + 1'} WHERE id = :b`, { ':b': b.id });
    n++;
    if (gapMs) pause(gapMs);
  }
  return n;
}

// ---------- экраны рассылки (сообщения админу) ----------
const kb = (rows) => ({ inline_keyboard: rows });
export async function pickScreen(db, id, lang) {
  const c = await audienceCounts(db);
  const b = (a) => ({ text: `${tr(lang, 'aud_' + a)} · ${c[a]}`, callback_data: `bc:${id}:a:${a}` });
  return { text: tr(lang, 'bc_pick', { id }), reply_markup: kb([[b('all')], [b('active'), b('inactive')], [b('vip'), b('new')], [b('ru'), b('en')], [{ text: tr(lang, 'b_cancel'), callback_data: `bc:${id}:x` }]]) };
}
export async function confirmScreen(db, id, audience, lang) {
  const n = (await audienceCounts(db))[audience] ?? 0;
  return { text: tr(lang, 'bc_confirm', { id, aud: tr(lang, 'aud_' + audience), n }), n,
    reply_markup: kb([[{ text: tr(lang, 'b_bc_send'), callback_data: `bc:${id}:go:${audience}`, style: 'primary' }], [{ text: tr(lang, 'b_back'), callback_data: `bc:${id}:p` }, { text: tr(lang, 'b_cancel'), callback_data: `bc:${id}:x` }]]) };
}
export function statusScreen(b, lang) {
  const left = Math.max(0, b.total - b.sent - b.failed);
  const state = tr(lang, b.status === 'done' ? 'bc_done' : b.status === 'stopped' ? 'bc_stopped' : 'bc_sending');
  return { text: tr(lang, 'bc_status', { id: b.id, aud: tr(lang, 'aud_' + (b.audience ?? 'all')), state, sent: b.sent, failed: b.failed, left }),
    reply_markup: b.status === 'sending' ? kb([[{ text: tr(lang, 'b_bc_refresh'), callback_data: `bc:${b.id}:r` }, { text: tr(lang, 'b_bc_stop'), callback_data: `bc:${b.id}:s` }]]) : undefined };
}
