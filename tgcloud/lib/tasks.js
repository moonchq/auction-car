// lib/tasks.js — задания за деньги: подписаться на канал, открыть бота или ссылку, пригласить друзей.
// Награда — один раз на игрока; сумму и условия проверяет триггер task_claims_bi (миграция 69),
// подписку на канал — этот код через getChatMember (бот должен быть админом канала).
import { NOW } from './sql.js';
import { GameError, toGameError, settings } from './engine.js';

const KINDS = ['channel', 'bot', 'link', 'refs'];
const int = (v, lo = 0, hi = 1e9) => { const n = Math.floor(Number(v)); if (!Number.isFinite(n) || n < lo || n > hi) throw new GameError('BAD_INPUT'); return n; };
const text = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
async function exec(db, q, p) { try { return await db.run(q, p); } catch (e) { throw toGameError(e) ?? e; } }

// ссылка только https:// или t.me/…; канал — @username или числовой id (-100…)
export function cleanUrl(v) {
  const s = text(v, 300);
  if (!s) return null;
  const u = /^@([A-Za-z0-9_]{4,32})$/.exec(s) ? `https://t.me/${s.slice(1)}` : s;
  if (!/^https:\/\/[^\s<>"']+$/i.test(u)) throw new GameError('BAD_URL');
  return u;
}
export function cleanChat(v, url) {
  let s = text(v, 64);
  if (!s && url) s = /^https:\/\/t\.me\/([A-Za-z0-9_]{4,32})\/?$/i.exec(url)?.[1] ?? '';
  if (!s) return null;
  if (/^-?\d{5,20}$/.test(s)) return s;
  const name = s.replace(/^@/, '');
  if (!/^[A-Za-z0-9_]{4,32}$/.test(name)) throw new GameError('BAD_CHAT');
  return '@' + name;
}

// список для игрока: активные задания, у каждого — выполнено ли, открыто ли, прогресс друзей
export async function tasksView(db, uid) {
  const st = await settings(db);
  const list = await db.all(`SELECT t.*, (c.user_id IS NOT NULL) AS done, o.opened_at, ${NOW} AS now FROM tasks t
    LEFT JOIN task_claims c ON c.task_id = t.id AND c.user_id = :u
    LEFT JOIN task_opens o ON o.task_id = t.id AND o.user_id = :u
    WHERE t.is_active = 1 OR c.user_id IS NOT NULL ORDER BY (c.user_id IS NOT NULL), t.sort, t.id`, { ':u': uid });
  const refs = (await db.get('SELECT count(*) AS n FROM referrals WHERE inviter_id = :u', { ':u': uid })).n;
  const wait = Number(st.task_wait_s ?? 10);
  return {
    refs,
    earned: (await db.get("SELECT COALESCE(sum(reward), 0) AS s FROM task_claims WHERE user_id = :u", { ':u': uid })).s,
    items: list.map((t) => ({
      id: t.id, kind: t.kind, title: t.title, title_en: t.title_en, url: t.url, reward: t.reward, target: t.target,
      done: !!t.done, opened: t.opened_at != null, wait_s: t.opened_at != null ? Math.max(0, t.opened_at + wait - t.now) : wait,
      full: t.max_claims != null && t.claims >= t.max_claims && !t.done,
    })),
  };
}

// игрок открыл ссылку задания — с этого момента идёт ожидание для bot / link
export async function openTask(db, uid, id) {
  const t = await db.get('SELECT * FROM tasks WHERE id = :i AND is_active = 1', { ':i': int(id, 1) });
  if (!t) throw new GameError('TASK_UNAVAILABLE');
  await db.run(`INSERT INTO task_opens (task_id, user_id, opened_at) VALUES (:t, :u, ${NOW}) ON CONFLICT DO NOTHING`, { ':t': t.id, ':u': uid });
  return { url: t.url };
}

// проверить подписку на канал: участник, админ, создатель (или ограниченный, но в чате)
async function isMember(api, chat, uid) {
  try {
    const m = await api.getChatMember({ chat_id: chat, user_id: uid });
    return ['member', 'administrator', 'creator'].includes(m?.status) || (m?.status === 'restricted' && m?.is_member);
  } catch (e) {
    console.warn('task getChatMember', chat, String(e?.description ?? e?.message ?? e));
    throw new GameError('TASK_CHECK_FAILED');
  }
}

// забрать награду: проверки — здесь (канал) и в триггере (повтор, лимит, друзья, ожидание)
export async function claimTask(db, api, uid, id) {
  const t = await db.get('SELECT * FROM tasks WHERE id = :i', { ':i': int(id, 1) });
  if (!t || !t.is_active) throw new GameError('TASK_UNAVAILABLE');
  if (await db.get('SELECT 1 AS x FROM task_claims WHERE task_id = :t AND user_id = :u', { ':t': t.id, ':u': uid })) throw new GameError('TASK_DONE');
  if (t.kind === 'channel') {
    if (!t.chat) throw new GameError('TASK_CHECK_FAILED');
    if (!(await isMember(api, t.chat, uid))) throw new GameError('TASK_NOT_SUBSCRIBED');
  }
  await exec(db, `INSERT INTO task_claims (task_id, user_id, reward, created_at) VALUES (:t, :u, :r, ${NOW})`, { ':t': t.id, ':u': uid, ':r': t.reward });
  return { reward: t.reward, title: t.title };
}

// ---------- админка ----------
export async function adminTasks(db) {
  return { list: await db.all('SELECT * FROM tasks ORDER BY is_active DESC, sort, id DESC') };
}
export async function saveTask(db, api, input) {
  const kind = KINDS.includes(input.kind) ? input.kind : null;
  if (!kind) throw new GameError('BAD_INPUT');
  const title = text(input.title, 80);
  if (title.length < 2) throw new GameError('BAD_INPUT');
  const url = kind === 'refs' ? null : cleanUrl(input.url);
  if (kind !== 'refs' && !url) throw new GameError('BAD_URL');
  const chat = kind === 'channel' ? cleanChat(input.chat, url) : null;
  if (kind === 'channel' && !chat) throw new GameError('BAD_CHAT');
  // бот должен видеть участников канала — проверяем сразу, иначе задание не засчитается никому
  if (kind === 'channel' && api) {
    try { await api.getChatMember({ chat_id: chat, user_id: (await api.getMe()).id }); }
    catch { throw new GameError('TASK_BOT_NOT_ADMIN'); }
  }
  const f = {
    ':k': kind, ':t': title, ':te': text(input.title_en, 80) || null, ':url': url, ':c': chat,
    ':tg': kind === 'refs' ? int(input.target, 1, 10000) : 0, ':r': int(input.reward, 1, 100_000_000),
    ':m': input.max_claims === '' || input.max_claims == null ? null : int(input.max_claims, 1, 10_000_000),
    ':s': int(input.sort ?? 0, 0, 10000), ':a': input.is_active === 0 || input.is_active === false ? 0 : 1,
  };
  if (input.id) {
    const id = int(input.id, 1);
    await exec(db, `UPDATE tasks SET kind = :k, title = :t, title_en = :te, url = :url, chat = :c, target = :tg, reward = :r, max_claims = :m, sort = :s, is_active = :a WHERE id = :id`, { ...f, ':id': id });
    return { id };
  }
  const r = await exec(db, `INSERT INTO tasks (kind, title, title_en, url, chat, target, reward, max_claims, sort, is_active, created_at)
    VALUES (:k, :t, :te, :url, :c, :tg, :r, :m, :s, :a, ${NOW})`, f);
  return { id: Number(r.lastInsertRowid) };
}
export async function toggleTask(db, id, active) {
  await db.run('UPDATE tasks SET is_active = :a WHERE id = :i', { ':a': active ? 1 : 0, ':i': int(id, 1) });
  return { ok: true };
}
