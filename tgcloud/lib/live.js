// lib/live.js — синхронизация бота и Mini App.
//
// Состояние игры одно — в базе. Mini App опрашивает его раз в секунду, а сообщения
// бота о комнатах (в личке и в группах) запоминаются в room_msgs и перерисовываются,
// когда в комнате что-то изменилось (rooms.rev) или идёт отсчёт таймера. Таймеров на
// платформе нет, поэтому всё это происходит при каждом обращении к боту или Mini App:
// sync() «догоняет» время, обновляет устаревшие сообщения и отправляет уведомления.
import { pvpTick } from './pvp.js';
import { potFor } from './pvp_rules.js';
import { COPIES, NOW } from './sql.js';
import { pumpBroadcasts } from './broadcast.js';
import { tick, sellRate } from './engine.js';
import { roomView, roomText, roomKeyboard, carCardText, money, esc, nick, RARITY } from './views.js';
import { tr, chatLang, langOf } from './bot_i18n.js';
import { roomRich, carRich } from './richui.js';
import { MINI_APP_URL, appLink } from './config.js';
import { ART } from './art_manifest.js';
import { PHOTOS } from './photo_manifest.js';

const COUNTDOWN_EVERY_S = 4;

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function b64(s) {
  const clean = String(s).replace(/^data:[^,]*,/, '').replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0, buf = 0, bits = 0;
  for (const ch of clean) {
    buf = (buf << 6) | B64.indexOf(ch); bits += 6;
    if (bits >= 8) { bits -= 8; out[o++] = (buf >> bits) & 255; }
  }
  return out.subarray(0, o);
}

export async function registerRoomMsg(db, { chatId, messageId, roomId, userId = null, rev = 0, media = null }) {
  // в одном чате живёт одно сообщение комнаты — старые больше не обновляются
  await db.run('UPDATE room_msgs SET active = 0 WHERE chat_id = :c AND room_id = :r AND active = 1', { ':c': chatId, ':r': roomId });
  await db.run(
    `INSERT INTO room_msgs (chat_id, message_id, room_id, user_id, shown_rev, shown_at, media) VALUES (:c, :m, :r, :u, :rev, (SELECT now FROM v_now), :md)
     ON CONFLICT (chat_id, message_id) DO UPDATE SET room_id = excluded.room_id, active = 1, shown_rev = excluded.shown_rev, shown_at = excluded.shown_at, media = excluded.media`,
    { ':c': chatId, ':m': messageId, ':r': roomId, ':u': userId, ':rev': rev, ':md': media });
}

const isGroupChat = (chatId) => Number(chatId) < 0;

export function renderRoom(v, chatId, lang = 'en', imageUrl = null) {
  const group = isGroupChat(chatId);
  return {
    rich: roomRich(v, { group, lang, imageUrl }),
    text: roomText(v, { group, lang }),
    reply_markup: roomKeyboard(v, { group, lang, appUrl: MINI_APP_URL, appLink: appLink(group ? `g${-Number(chatId)}` : 'play') }),
  };
}

// ---------- картинки для бота ----------
// 1) фото, загруженное в админке (file_id после первой отправки);
// 2) готовый рисунок стартового каталога (JPEG рядом с Mini App);
// иначе — без картинки.
const artUrl = (kind, id) => {
  if (kind === 'car' && PHOTOS[id]) return `${MINI_APP_URL}art/car-${id}.jpg?v=${PHOTOS[id]}`;
  const max = kind === 'car' ? ART.cars : ART.containers;
  return Number(id) >= 1 && Number(id) <= max ? `${MINI_APP_URL}art/${kind}-${id}.jpg?v=${ART.v}` : null;
};

export async function imageFor(db, InputFile, kind, id) {
  const img = await db.get('SELECT * FROM images WHERE kind = :k AND ref_id = :i', { ':k': kind, ':i': id });
  if (img) {
    if (img.file_id) return { media: img.file_id, key: `${kind}:${id}:u${img.v}` };
    return { media: new InputFile(b64(img.data), `${kind}-${id}.jpg`, { type: img.mime }), key: `${kind}:${id}:u${img.v}`, kind, id, v: img.v };
  }
  const url = artUrl(kind, id);
  return url ? { media: url, key: `${kind}:${id}:a${kind === 'car' && PHOTOS[id] ? 'p' + PHOTOS[id] : ART.v}` } : null;
}

// после первой загрузки запоминаем file_id, чтобы не загружать картинку снова
async function rememberFileId(db, img, msg) {
  if (!img?.v || !msg?.photo?.length) return;
  await db.run('UPDATE images SET file_id = :f WHERE kind = :k AND ref_id = :i AND v = :v',
    { ':f': msg.photo[msg.photo.length - 1].file_id, ':k': img.kind, ':i': img.id, ':v': img.v });
}

// какая картинка у сообщения комнаты сейчас: разыгранная машина или текущий контейнер
async function roomImage(db, InputFile, v) {
  const a = v.auction;
  if (!a) return null;
  if (a.status === 'won' && a.car) return imageFor(db, InputFile, 'car', a.car.id);
  return imageFor(db, InputFile, 'container', a.container.id);
}

// Отправить новое живое сообщение комнаты в чат. Основной вид — Rich Message (картинка контейнера или машины,
// таблица шансов, блок ставки); не принял Telegram — прежнее фото с подписью или текст.
const urlOf = (img) => (img && typeof img.media === 'string' && /^https?:\/\//.test(img.media) ? img.media : null);
export async function postRoom(db, api, InputFile, roomId, chatId, { userId = null, threadId = null } = {}) {
  const v = await roomView(db, roomId, userId);
  const lang = await chatLang(db, chatId);
  const thread = threadId ? { message_thread_id: threadId } : {};
  const img = await roomImage(db, InputFile, v).catch(() => null);
  const r = renderRoom(v, chatId, lang, urlOf(img));
  let m = null;
  try { m = await api.sendRichMessage({ chat_id: chatId, rich_message: { html: r.rich }, reply_markup: r.reply_markup, ...thread }); }
  catch (e) { console.warn('room rich', String(e?.description ?? e?.message ?? e)); m = null; }
  if (m) {
    await registerRoomMsg(db, { chatId, messageId: m.message_id, roomId, userId, rev: v.rev, media: 'rich' });
    return m;
  }
  if (img) {
    try {
      m = await api.sendPhoto({ chat_id: chatId, photo: img.media, caption: r.text, parse_mode: 'HTML', reply_markup: r.reply_markup, ...thread });
      await rememberFileId(db, img, m);
    } catch (e) { console.warn('room photo', String(e?.description ?? e)); m = null; }
  }
  if (!m) m = await api.sendMessage({ chat_id: chatId, parse_mode: 'HTML', text: r.text, reply_markup: r.reply_markup, ...thread });
  await registerRoomMsg(db, { chatId, messageId: m.message_id, roomId, userId, rev: v.rev, media: m.photo ? (img?.key ?? 'photo') : null });
  return m;
}

async function editRow(db, api, InputFile, row, v) {
  const claim = await db.run(
    'UPDATE room_msgs SET shown_rev = :rev, shown_at = (SELECT now FROM v_now) WHERE chat_id = :c AND message_id = :m AND shown_at = :at',
    { ':rev': v.rev, ':c': row.chat_id, ':m': row.message_id, ':at': row.shown_at });
  if (!claim.rowsAffected) return false; // уже обновляет другой запрос
  const target = { chat_id: row.chat_id, message_id: row.message_id };
  try {
    if (row.media === 'rich') {
      const img = await roomImage(db, InputFile, v).catch(() => null);
      const r = renderRoom(v, row.chat_id, await chatLang(db, row.chat_id), urlOf(img));
      await api.editMessageText({ ...target, rich_message: { html: r.rich }, reply_markup: r.reply_markup });
      return true;
    }
    const r = renderRoom(v, row.chat_id, await chatLang(db, row.chat_id));
    if (!row.media) {
      await api.editMessageText({ ...target, parse_mode: 'HTML', text: r.text, reply_markup: r.reply_markup });
    } else {
      const img = await roomImage(db, InputFile, v).catch(() => null);
      if (img && img.key !== row.media) {
        // сменился контейнер или разыграна машина — меняем картинку вместе с подписью
        const m = await api.editMessageMedia({ ...target, media: { type: 'photo', media: img.media, caption: r.text, parse_mode: 'HTML' }, reply_markup: r.reply_markup });
        await rememberFileId(db, img, m);
        await db.run('UPDATE room_msgs SET media = :md WHERE chat_id = :c AND message_id = :m', { ':md': img.key, ':c': row.chat_id, ':m': row.message_id });
      } else {
        await api.editMessageCaption({ ...target, caption: r.text, parse_mode: 'HTML', reply_markup: r.reply_markup });
      }
    }
    return true;
  } catch (e) {
    const d = String(e?.description ?? e?.message ?? e);
    if (/not modified/i.test(d)) return true;
    if (/not found|can't be edited|MESSAGE_ID_INVALID|chat not found|bot was blocked|kicked|forbidden|deactivated/i.test(d)) {
      await db.run('UPDATE room_msgs SET active = 0 WHERE chat_id = :c AND message_id = :m', { ':c': row.chat_id, ':m': row.message_id });
    } else if (/Too Many Requests/i.test(d)) {
      // лимит Telegram — попробуем позже
      await db.run('UPDATE room_msgs SET shown_rev = -1 WHERE chat_id = :c AND message_id = :m', { ':c': row.chat_id, ':m': row.message_id });
    } else console.warn('room edit', d);
    return false;
  }
}

// Перерисовать устаревшие сообщения: сначала указанной комнаты, затем любые.
export async function refreshMessages(db, api, InputFile, { roomId = null, limit = 4 } = {}) {
  const rows = await db.all(
    `SELECT m.*, r.rev, r.status AS room_status
     FROM room_msgs m JOIN rooms r ON r.id = m.room_id
     WHERE m.active = 1 AND (:r IS NULL OR m.room_id = :r)
       AND m.shown_at <= (SELECT now FROM v_now) - CASE WHEN m.shown_rev < r.rev THEN 0 ELSE 1 END
       AND (m.shown_rev < r.rev OR (r.status = 'open' AND m.shown_at <= (SELECT now FROM v_now) - :cd))
     ORDER BY (m.shown_rev < r.rev) DESC, m.shown_at LIMIT :n`,
    { ':r': roomId, ':cd': COUNTDOWN_EVERY_S, ':n': limit });
  const views = new Map();
  let n = 0;
  for (const row of rows) {
    if (!views.has(row.room_id)) views.set(row.room_id, await roomView(db, row.room_id));
    if (await editRow(db, api, InputFile, row, views.get(row.room_id))) n++;
    // закрытую комнату после последнего обновления больше не трогаем
    if (row.room_status === 'closed') await db.run('UPDATE room_msgs SET active = 0 WHERE chat_id = :c AND message_id = :m', { ':c': row.chat_id, ':m': row.message_id });
  }
  return n;
}

async function sendCar(db, api, InputFile, chatId, carId, caption, markup, rich = null) {
  const img = await imageFor(db, InputFile, 'car', carId).catch(() => null);
  // rich-карточка машины: фото, характеристики таблицей, цена; rich(url) собирает разметку
  if (rich) {
    try { return await api.sendRichMessage({ chat_id: chatId, rich_message: { html: rich(urlOf(img)) }, ...(markup ? { reply_markup: markup } : {}) }); }
    catch (e) { console.warn('car rich', String(e?.description ?? e?.message ?? e)); }
  }
  if (img) {
    try {
      const m = await api.sendPhoto({ chat_id: chatId, photo: img.media, caption, parse_mode: 'HTML', reply_markup: markup });
      await rememberFileId(db, img, m);
      return m;
    } catch (e) { console.warn('car photo', String(e?.description ?? e)); }
  }
  return api.sendMessage({ chat_id: chatId, text: caption, parse_mode: 'HTML', reply_markup: markup });
}

export { sendCar };

// Уведомления (победа, кик, предложения о продаже) — по одному, без повторов.
export async function deliverOutbox(db, api, InputFile, { limit = 3 } = {}) {
  const rows = await db.all('SELECT * FROM outbox WHERE sent_at IS NULL AND claimed_at IS NULL ORDER BY id LIMIT :n', { ':n': limit });
  let n = 0;
  for (const o of rows) {
    const claim = await db.run('UPDATE outbox SET claimed_at = (SELECT now FROM v_now) WHERE id = :i AND claimed_at IS NULL', { ':i': o.id });
    if (!claim.rowsAffected) continue;
    try {
      await sendOne(db, api, InputFile, o);
      n++;
    } catch (e) {
      const d = String(e?.description ?? e?.message ?? e);
      if (!/forbidden|chat not found|blocked|deactivated/i.test(d)) console.warn('outbox', o.kind, d);
    }
    await db.run('UPDATE outbox SET sent_at = (SELECT now FROM v_now) WHERE id = :i', { ':i': o.id });
  }
  return n;
}

const NOTIFY = { won: 'n_auction', kicked: 'n_auction', offer: 'n_deals', offer_done: 'n_deals', transfer: 'n_deals', market_sold: 'n_deals', race: 'n_races', pvp_done: 'n_races' };
async function sendOne(db, api, InputFile, o) {
  const key = NOTIFY[o.kind];
  if (key) {
    const st = await db.get(`SELECT ${key} AS on_ FROM user_settings WHERE user_id = :u`, { ':u': o.chat_id }).catch(() => null);
    if (st && st.on_ === 0) return; // игрок выключил такие уведомления
  }
  const lang = await langOf(db, o.chat_id);
  const L = (k, v) => tr(lang, k, v);
  const send = (text, extra = {}) => api.sendMessage({ chat_id: o.chat_id, parse_mode: 'HTML', text, ...extra });
  if (o.kind === 'won') {
    const a = await db.get('SELECT * FROM auctions WHERE id = :a', { ':a': o.ref });
    // играет в Mini App (или закрыл его) — выигрыш виден в приложении, машина уже в гараже: в бот не пишем
    const m = a && await db.get('SELECT via FROM room_members WHERE room_id = :r AND user_id = :u', { ':r': a.room_id, ':u': a.leader_id });
    if (m?.via === 'app') return;
    const uc = await db.get(`SELECT * FROM user_cars WHERE source = 'auction' AND source_ref = :a`, { ':a': o.ref });
    if (!a || !uc) return;
    const car = await db.get(`SELECT c.*, ${COPIES()} FROM cars c WHERE c.id = :c`, { ':c': uc.car_id });
    const r = RARITY[car.rarity] ?? RARITY.common;
    let sale = null;
    if (uc.status === 'owned') sale = await sellRate(db, uc.user_id, uc.id).catch(() => null);
    const caption = L('n_won', { m: money(a.current_bid), icon: r.icon }) + '\n\n' + carCardText(car, { sale, lang, autoSold: uc.status === 'sold' ? uc.sold_amount : null });
    const kb = uc.status === 'owned'
      ? { inline_keyboard: [[{ text: L('b_sell_for', { m: money(sale?.amount ?? 0) }), callback_data: `s:${uc.id}` }, { text: L('b_to_garage'), web_app: { url: MINI_APP_URL + '#garage' } }]] }
      : undefined;
    await sendCar(db, api, InputFile, o.chat_id, car.id, caption, kb,
      (url) => carRich(car, { lang, imageUrl: url, title: L('n_won', { m: money(a.current_bid), icon: r.icon }).split('\n')[0].replace(/<\/?b>/g, ''), sale, autoSold: uc.status === 'sold' ? uc.sold_amount : null }));
  } else if (o.kind === 'kicked') {
    await send(L('n_kicked'));
  } else if (o.kind === 'offer') {
    const of = await db.get(
      `SELECT o.*, c.name, c.rarity, c.price AS car_price, s.id AS seller_uid, s.username, s.first_name FROM sale_offers o JOIN user_cars uc ON uc.id = o.user_car_id
       JOIN cars c ON c.id = uc.car_id LEFT JOIN users s ON s.id = o.seller_id WHERE o.id = :o`, { ':o': o.ref });
    if (!of || of.status !== 'pending') return;
    const r = RARITY[of.rarity] ?? RARITY.common;
    await send(L('n_offer', { nick: nick({ id: of.seller_uid, username: of.username, first_name: of.first_name }), icon: r.icon, car: esc(of.name), value: money(of.car_price), m: money(of.price) }), {
      reply_markup: { inline_keyboard: [[{ text: L('b_buy'), callback_data: `oa:${of.id}`, style: 'success' }, { text: L('b_decline'), callback_data: `od:${of.id}`, style: 'danger' }]] },
    });
  } else if (o.kind === 'offer_done') {
    const of = await db.get(`SELECT o.*, c.name FROM sale_offers o JOIN user_cars uc ON uc.id = o.user_car_id JOIN cars c ON c.id = uc.car_id WHERE o.id = :o`, { ':o': o.ref });
    if (!of) return;
    const net = Math.floor((of.price * (10000 - of.rate_bps)) / 10000);
    await send(of.status === 'accepted' ? L('n_offer_ok', { car: esc(of.name), m: money(of.price), net: money(net), fee: of.rate_bps / 100 }) : L('n_offer_no', { car: esc(of.name) }));
  } else if (o.kind === 'race') {
    const r = await db.get('SELECT r.*, u.id AS guest_uid, u.username, u.first_name FROM races r LEFT JOIN users u ON u.id = r.guest_id WHERE r.id = :i', { ':i': o.ref });
    if (!r) return;
    const won = r.winner_id === o.chat_id;
    await send(L('n_race', { nick: nick({ id: r.guest_uid, username: r.username, first_name: r.first_name }), res: L(won ? 'n_race_won' : 'n_race_lost'), a: (r.host_ms / 1000).toFixed(2), b: (r.guest_ms / 1000).toFixed(2), m: money(r.stake) }),
      { reply_markup: { inline_keyboard: [[{ text: L('b_races'), web_app: { url: MINI_APP_URL + '#race' } }]] } });
  } else if (o.kind === 'market_sold') {
    const l = await db.get('SELECT l.*, c.name FROM market_listings l JOIN user_cars uc ON uc.id = l.user_car_id JOIN cars c ON c.id = uc.car_id WHERE l.id = :i', { ':i': o.ref });
    if (l) await send(L('n_market', { car: esc(l.name), m: money(l.price), net: money(Math.floor((l.price * (10000 - l.rate_bps)) / 10000)) }));
  } else if (o.kind === 'feedback') {
    // сообщение для разработчиков — по-русски
    const f = await db.get('SELECT f.*, u.username, u.first_name FROM feedback f LEFT JOIN users u ON u.id = f.user_id WHERE f.id = :i', { ':i': o.ref });
    if (f) await send(`${f.kind === 'bug' ? '❗️ <b>Проблема</b>' : '💡 <b>Идея</b>'} №${f.id} от ${nick({ id: f.user_id, username: f.username, first_name: f.first_name })} (id ${f.user_id}):\n\n${esc(f.text)}`,
      { reply_markup: { inline_keyboard: [[{ text: '✍️ Ответить в админке', web_app: { url: MINI_APP_URL + '#admin' } }]] } });
  } else if (o.kind === 'feedback_reply') {
    const f = await db.get('SELECT * FROM feedback WHERE id = :i', { ':i': o.ref });
    if (f?.answer) await send(L('n_reply', { id: f.id, q: esc(f.text.slice(0, 200)), a: esc(f.answer) }));
  } else if (o.kind.startsWith('pvp_')) {
    await sendPvp(db, o, L, send);
  } else if (o.kind === 'transfer') {
    const t = await db.get('SELECT t.*, u.username, u.first_name FROM transfers t LEFT JOIN users u ON u.id = t.from_id WHERE t.id = :i', { ':i': o.ref });
    if (t) await send(L('n_transfer', { nick: nick({ id: t.from_id, username: t.username, first_name: t.first_name }), m: money(t.amount - t.commission) }));
  }
}

// PvP 1 на 1: найден соперник (подтверждение из фона), отмена, итог, поиск без результата; админам — отметки антиабуза
async function sendPvp(db, o, L, send) {
  const app = { text: L('b_pvp_open'), web_app: { url: MINI_APP_URL + '#pvp' } };
  if (o.kind === 'pvp_nomatch') return send(L('n_pvp_nomatch'));
  // друг позвал из списка в Mini App: кнопка открывает раздел гонок, там вызов принимается одним нажатием
  if (o.kind === 'pvp_invite') {
    const c = await db.get(`SELECT c.status, c.stake, c.expires_at > ${NOW} AS live, u.id, u.username, u.first_name FROM pvp_challenges c JOIN users u ON u.id = c.from_id WHERE c.id = :i`, { ':i': o.ref });
    if (!c || c.status !== 'open' || !c.live) return;
    return send(c.stake ? L('n_pvp_invite_stake', { nick: nick(c), m: money(c.stake) }) : L('n_pvp_invite', { nick: nick(c) }), { reply_markup: { inline_keyboard: [[{ text: L('b_pvp_open'), web_app: { url: MINI_APP_URL + '#pvp' } }]] } });
  }
  if (o.kind === 'pvp_flag') {
    const f = await db.get('SELECT f.*, u.username, u.first_name FROM pvp_flags f LEFT JOIN users u ON u.id = f.user_id WHERE f.id = :i', { ':i': o.ref });
    if (!f || f.status !== 'open') return;
    const sg = JSON.parse(f.signal || '{}');
    const h = Math.floor(((await db.get('SELECT now FROM v_now')).now - f.created_at) / 3600);
    return send(`🚩 <b>PvP: отметка №${f.id}</b> — ${nick({ id: f.user_id, username: f.username, first_name: f.first_name })} (id ${f.user_id})\n`
      + `Серия поражений: ${sg.losses} из ${sg.races}, на заметно слабой машине — ${sg.weak}; ELO ${sg.elo_max} → ${sg.elo_now}.\n`
      + `Ставки игрока закрыты до решения. ${h ? `Ждёт решения ${h} ч.` : 'Новая отметка.'}`,
      { reply_markup: { inline_keyboard: [[{ text: '🛡 Открыть отчёт', web_app: { url: MINI_APP_URL + '#admin' } }]] } });
  }
  const m = await db.get('SELECT * FROM pvp_matches WHERE id = :i', { ':i': o.ref });
  if (!m) return;
  const side = m.a === o.chat_id ? 0 : 1;
  const opp = await db.get('SELECT u.id, u.username, u.first_name, COALESCE(p.elo, 1000) AS elo FROM users u LEFT JOIN pvp_profile p ON p.user_id = u.id WHERE u.id = :u', { ':u': side ? m.a : m.b });
  const who = nick(opp ?? {});
  const track = L('pvp_track_' + m.track), weather = L('pvp_w_' + m.weather);
  // друг принял вызов: подтверждать не нужно — сразу выбор машины
  if (o.kind === 'pvp_found' && (m.mode === 'friend' || m.friend === 1)) {
    if (m.status !== 'picking') return;
    return send(L('n_pvp_friend', { nick: who, track, weather, stake: m.stake ? L('n_pvp_friend_stake', { m: money(m.stake) }) : '' }), { reply_markup: { inline_keyboard: [[app]] } });
  }
  if (o.kind === 'pvp_found') {
    if (m.status !== 'confirm') return;
    const text = L('n_pvp_found', { nick: who, elo: opp?.elo ?? 1000, mode: m.stake ? L('n_pvp_stake', { m: money(m.stake) }) : L('n_pvp_free'), track, weather });
    return send(text, { reply_markup: { inline_keyboard: [[{ text: L('b_pvp_ok'), callback_data: `pv:${m.id}`, style: 'success' }, { text: L('b_pvp_no'), callback_data: `pn:${m.id}`, style: 'danger' }]] } });
  }
  if (o.kind === 'pvp_cancel') return send(L('n_pvp_cancel', { nick: who, why: m.stake ? L('n_pvp_cancel_stake') : '' }));
  if (o.kind === 'pvp_done' && m.status === 'done') {
    const me = side ? 'b' : 'a';
    const res = m.winner === -1 ? L('n_pvp_draw') : m.winner === side ? L('n_pvp_won') : L('n_pvp_lost');
    const d = m[`d_elo_${me}`], xp = m[`xp_${me}`];
    const pot = potFor(m, side);
    return send(L('n_pvp_done', { nick: who, track, res,
      elo: m.ranked ? L('n_pvp_elo', { d: (d > 0 ? '+' : '') + d }) : '', xp: xp ? L('n_pvp_xp', { n: xp }) : '',
      money: m.stake && m.winner === side ? L('n_pvp_money', { m: money(pot) }) : '',
      wreck: m[`wreck_${me}`] ? L('n_pvp_wreck', { car: esc(JSON.parse(m[`snap_${me}`] || '{}').name ?? '') }) : '' }), { reply_markup: { inline_keyboard: [[app]] } });
  }
}

// Главная точка синхронизации: вызывается в каждом обработчике и endpoint.
export async function sync(db, api, InputFile, { roomId = null, limit = 4 } = {}) {
  try { await tick(db); } catch (e) { console.warn('tick', String(e?.message ?? e)); }
  try { await pvpTick(db); } catch (e) { console.warn('pvp', String(e?.message ?? e)); }
  try {
    if (roomId) await refreshMessages(db, api, InputFile, { roomId, limit: 8 });
    await refreshMessages(db, api, InputFile, { limit });
  } catch (e) { console.warn('refresh', String(e?.message ?? e)); }
  try { await deliverOutbox(db, api, InputFile); } catch (e) { console.warn('outbox', String(e?.message ?? e)); }
  // рассылка админа продолжается понемногу при каждом действии в игре
  try { await pumpBroadcasts(db, api, { limit: 5, budgetMs: 800, gapMs: 0 }); } catch (e) { console.warn('broadcast', String(e?.message ?? e)); }
}
