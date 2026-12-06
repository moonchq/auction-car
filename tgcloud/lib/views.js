// lib/views.js — общие представления данных для бота и Mini App. И бот, и Mini App
import { OPERATOR_ID } from './config.js';
import { COPIES } from './sql.js';
import { applyTune, tuneTotal } from './tune.js';
import { tuneOf } from './tuning.js';
// читают одно и то же отсюда, поэтому всё, что меняется в одном, сразу видно в другом.
import { GameError, settings, getUser, chances, nextTier, bonusState, sellRate, now } from './engine.js';

export const RARITY = {
  // значки — сердечки цвета редкости: у них есть анимированные премиум-версии
  common: { ru: 'Обычная', icon: '🩶' },
  rare: { ru: 'Редкая', icon: '💙' },
  epic: { ru: 'Эпическая', icon: '💜' },
  mythic: { ru: 'Легендарная', icon: '💛' },
  mystic: { ru: 'Мистическая', icon: '❤️‍🔥' },
};

export const money = (n) => '$' + Math.round(Number(n) || 0).toLocaleString('ru-RU').replace(/ /g, ' ');
export const who = (u) => u?.first_name || (u?.username ? '@' + u.username : u?.id ? 'игрок ' + u.id : '—');

const USER_COLS = 'id, username, first_name, photo_url, is_vip';

export async function roomView(db, roomId, uid = null) {
  const st = await settings(db);
  const room = await db.get('SELECT * FROM rooms WHERE id = :r', { ':r': roomId });
  if (!room) return null;
  const t = await now(db);
  const members = await db.all(
    `SELECT u.id, u.username, u.first_name, u.photo_url, u.is_vip, m.missed FROM room_members m JOIN users u ON u.id = m.user_id
     WHERE m.room_id = :r AND m.left_at IS NULL ORDER BY m.joined_at`, { ':r': roomId });
  const a = await db.get(`SELECT * FROM auctions WHERE room_id = :r ORDER BY id DESC LIMIT 1`, { ':r': roomId });
  let auction = null;
  if (a) {
    const c = await db.get('SELECT * FROM containers WHERE id = :c', { ':c': a.container_id });
    const bids = await db.all(
      `SELECT b.amount, b.created_at, b.user_id, u.username, u.first_name FROM bids b LEFT JOIN users u ON u.id = b.user_id
       WHERE b.auction_id = :a ORDER BY b.id DESC LIMIT 8`, { ':a': a.id });
    const leader = a.leader_id ? await db.get(`SELECT ${USER_COLS} FROM users WHERE id = :u`, { ':u': a.leader_id }) : null;
    let car = null;
    if (!a.car_id && a.shown_car_id) car = { ...(await db.get(`SELECT c.*, ${COPIES()} FROM cars c WHERE c.id = :c`, { ':c': a.shown_car_id })), shown: true };
    if (a.car_id) {
      car = await db.get(`SELECT c.*, ${COPIES()} FROM cars c WHERE c.id = :c`, { ':c': a.car_id });
      const uc = await db.get(`SELECT id, status, sold_amount FROM user_cars WHERE source = 'auction' AND source_ref = :a`, { ':a': a.id });
      car = { ...car, user_car_id: uc?.id ?? null, auto_sold: uc?.status === 'sold' ? uc.sold_amount : null };
    }
    auction = {
      id: a.id, status: a.status, container: c, initial: a.initial_bid, current: a.current_bid, leader, bids_count: a.bids_count,
      ends_at: a.ends_at, left: Math.max(0, a.ends_at - t), min_bid: Math.max(st.min_bid ?? 0, a.current_bid + st.bet_step), extend: st.bid_extend_s ?? null, bids, car,
      chances: await chances(db, a.container_id, a.initial_bid),
    };
    // идут новые торги — итог прошлого лота строкой в карточке (пауза между контейнерами короткая)
    if (a.status === 'active') {
      const p = await db.get(`SELECT id, status, current_bid, car_id, leader_id FROM auctions WHERE room_id = :r AND id < :a ORDER BY id DESC LIMIT 1`, { ':r': roomId, ':a': a.id });
      if (p?.status === 'won' && p.car_id) {
        const pc = await db.get('SELECT name, rarity FROM cars WHERE id = :c', { ':c': p.car_id });
        const pl = await db.get(`SELECT ${USER_COLS} FROM users WHERE id = :u`, { ':u': p.leader_id });
        if (pc && pl) auction.prev = { amount: p.current_bid, car: pc, leader: pl };
      }
    }
  }
  const me = uid ? members.find((m) => m.id === uid) : null;
  // выкинут за пропуски (и ещё не вернулся)
  const kicked = uid && !me ? !!(await db.get('SELECT 1 AS x FROM room_members WHERE room_id = :r AND user_id = :u AND kicked = 1 AND left_at IS NOT NULL', { ':r': roomId, ':u': uid })) : false;
  return {
    id: room.id, number: room.number, scope: room.scope, scope_id: room.scope_id, status: room.status, rev: room.rev,
    max: room.max_players, members, count: members.length, next_at: room.next_at, now: t, step: st.bet_step,
    timer: st.auction_timer_s, kick_after: st.kick_after, next_delay: st.next_delay_s, auction, in_room: !!me, my_missed: me?.missed ?? 0, kicked,
  };
}

export async function garageView(db, uid, { page = 1, size = 30, rarity = null } = {}) {
  const u = await getUser(db, uid);
  const where = `uc.user_id = :u AND uc.status = 'owned'` + (rarity ? ' AND c.rarity = :r' : '');
  const p = { ':u': uid, ...(rarity ? { ':r': rarity } : {}) };
  const total = (await db.get(`SELECT count(*) AS n FROM user_cars uc JOIN cars c ON c.id = uc.car_id WHERE ${where}`, p)).n;
  const rows = await db.all(
    `SELECT uc.id AS user_car_id, uc.obtained_at, uc.source, uc.paid, uc.locked, c.*, ${COPIES()},
       (SELECT COALESCE(sum(level), 0) FROM car_tuning t WHERE t.user_car_id = uc.id) AS tune_level
     FROM user_cars uc JOIN cars c ON c.id = uc.car_id
     WHERE ${where} ORDER BY CASE c.rarity WHEN 'mystic' THEN -1 WHEN 'mythic' THEN 0 WHEN 'epic' THEN 1 WHEN 'rare' THEN 2 ELSE 3 END, c.price DESC, uc.id DESC
     LIMIT :n OFFSET :o`, { ...p, ':n': size, ':o': (Math.max(1, page) - 1) * size });
  const value = (await db.get(`SELECT COALESCE(sum(c.price), 0) AS v FROM user_cars uc JOIN cars c ON c.id = uc.car_id WHERE uc.user_id = :u AND uc.status = 'owned'`, { ':u': uid })).v;
  const owned = (await db.get(`SELECT count(*) AS n FROM user_cars WHERE user_id = :u AND status = 'owned'`, { ':u': uid })).n;
  const containers = await db.all(
    `SELECT uc.container_id AS id, uc.qty, c.name, c.emoji, c.price, c.country, m.flag FROM user_containers uc JOIN containers c ON c.id = uc.container_id LEFT JOIN container_meta m ON m.container_id = c.id
     WHERE uc.user_id = :u AND uc.qty > 0`, { ':u': uid });
  const offers = await db.all(
    `SELECT o.*, c.name AS car_name, c.rarity, s.username AS seller_username, s.first_name AS seller_name
     FROM sale_offers o JOIN user_cars uc ON uc.id = o.user_car_id JOIN cars c ON c.id = uc.car_id LEFT JOIN users s ON s.id = o.seller_id
     WHERE (o.buyer_id = :u OR o.seller_id = :u) AND o.status = 'pending' AND o.expires_at > (SELECT now FROM v_now) ORDER BY o.id DESC`, { ':u': uid });
  return { me: uid, cars: rows, total, page, size, owned, capacity: u.garage_capacity, value, containers, offers, next_tier: await nextTier(db, u) };
}

export async function carView(db, uid, userCarId) {
  const r = await db.get(
    `SELECT uc.id AS user_car_id, uc.user_id, uc.obtained_at, uc.source, uc.paid, uc.status, uc.locked, c.*, ${COPIES()} FROM user_cars uc JOIN cars c ON c.id = uc.car_id
     WHERE uc.id = :i`, { ':i': userCarId });
  if (!r || r.user_id !== uid) return null;
  const sale = r.status === 'owned' ? await sellRate(db, uid, userCarId) : null;
  // характеристики с тюнингом; заводские — в base
  const tuned = applyTune(r, await tuneOf(db, r.user_car_id));
  return { ...tuned, base: { power: r.power, max_speed: r.max_speed, accel_x100: r.accel_x100, handling: r.handling, reliability: r.reliability }, tune_level: tuneTotal(tuned.tune), sale };
}

// цена машин в гараже игрока u (для «Состояния» и места в рейтинге)
const GARAGE_SUM = `(SELECT COALESCE(sum(c.price), 0) FROM user_cars uc JOIN cars c ON c.id = uc.car_id WHERE uc.user_id = u.id AND uc.status = 'owned')`;

export async function profileView(db, uid) {
  const u = await getUser(db, uid);
  const st = await settings(db);
  const g = await db.get(
    `SELECT count(*) AS n, COALESCE(sum(c.price), 0) AS v FROM user_cars uc JOIN cars c ON c.id = uc.car_id WHERE uc.user_id = :u AND uc.status = 'owned'`, { ':u': uid });
  const best = await db.get(
    `SELECT c.name, c.rarity, c.price FROM user_cars uc JOIN cars c ON c.id = uc.car_id WHERE uc.user_id = :u AND uc.status = 'owned' ORDER BY c.price DESC LIMIT 1`, { ':u': uid });
  // место — как во вкладке «Состояние» у лидеров: деньги + машины в гараже
  const place = (await db.get(`SELECT count(*) + 1 AS p FROM users u WHERE u.id > 0 AND u.id <> ${OPERATOR_ID} AND u.is_banned = 0 AND u.balance + ${GARAGE_SUM} > :w`, { ':w': u.balance + g.v })).p;
  return {
    user: { id: u.id, username: u.username, first_name: u.first_name, photo_url: u.photo_url, is_vip: u.is_vip, is_admin: u.is_admin, created_at: u.created_at, profile_bg: u.profile_bg ?? null, profile_frame: u.profile_frame ?? null },
    balance: u.balance, garage: { owned: g.n, value: g.v, capacity: u.garage_capacity }, best,
    stats: {
      containers_opened: u.containers_opened, wins: u.wins, bids_made: u.bids_made, cars_obtained: u.cars_obtained,
      cars_sold: u.cars_sold, spent_total: u.spent_total, earned_total: u.earned_total, referrals: u.referrals_count,
    },
    place, bonus: await bonusState(db, uid), vip_price: st.vip_price,
    referral: { inviter: st.ref_inviter, invited: st.ref_invited, first_purchase: st.ref_first_purchase, epic_every: st.ref_epic_every },
    fees: {
      quick: u.is_vip ? st.comm_quick_vip_bps : st.comm_quick_bps, state: u.is_vip ? st.comm_state_vip_bps : st.comm_state_bps,
      player: u.is_vip ? st.comm_player_vip_bps : st.comm_player_bps, transfer: u.is_vip ? st.comm_transfer_vip_bps : st.comm_transfer_bps,
    },
  };
}

// подробная статистика игрока — одна для бота (/stats) и Mini App (профиль → «Статистика»); только чтение
export async function statsView(db, uid, { full = true } = {}) {
  const u = await getUser(db, uid);
  if (!u || u.id <= 0) throw new GameError('USER_NOT_FOUND');
  const p = await profileView(db, uid);
  const q = { ':u': uid };
  const one = async (sql, d = 0) => (await db.get(sql, q).catch(() => null))?.n ?? d;
  const upg = (await db.get('SELECT count(*) AS n, COALESCE(sum(won), 0) AS w FROM upgrades WHERE user_id = :u', q).catch(() => null)) ?? { n: 0, w: 0 };
  const pvp = (await db.get('SELECT elo, races, wins FROM pvp_profile WHERE user_id = :u', q).catch(() => null)) ?? { elo: 1000, races: 0, wins: 0 };
  const byR = Object.fromEntries((await db.all(`SELECT c.rarity AS r, count(*) AS n FROM user_cars uc JOIN cars c ON c.id = uc.car_id
    WHERE uc.user_id = :u AND uc.status = 'owned' GROUP BY c.rarity`, q).catch(() => [])).map((x) => [x.r, x.n]));
  return {
    auction: { bids: u.bids_made, played: await one('SELECT count(DISTINCT auction_id) AS n FROM bids WHERE user_id = :u'), wins: u.wins,
      top_win: await one("SELECT max(current_bid) AS n FROM auctions WHERE leader_id = :u AND status = 'won'"), opened: u.containers_opened },
    garage: { owned: p.garage.owned, capacity: p.garage.capacity, value: p.garage.value, rarities: byR, best: p.best ?? null, got: u.cars_obtained, sold: u.cars_sold },
    race: { elo: pvp.elo, pvp_races: pvp.races, pvp_wins: pvp.wins,
      races: await one("SELECT count(*) AS n FROM races WHERE status = 'done' AND (host_id = :u OR guest_id = :u)"),
      race_wins: await one("SELECT count(*) AS n FROM races WHERE status = 'done' AND winner_id = :u") },
    money: { balance: full ? u.balance : null, earned: u.earned_total, spent: u.spent_total, upgrades: upg.n, upgrades_won: upg.w,
      sales: await one("SELECT count(*) AS n FROM market_listings WHERE seller_id = :u AND status = 'sold'"),
      buys: await one("SELECT count(*) AS n FROM market_listings WHERE buyer_id = :u AND status = 'sold'") },
    more: { place: p.place, referrals: u.referrals_count, since: u.created_at ?? null },
  };
}

// Лидеры: «Состояние» (деньги + цена машин в гараже), ELO гонок 1 на 1 (только кто ездил), победы на аукционе.
// balance/garage/racers — для старых кнопок в чатах. Служебный OPERATOR_ID (консоль) в топ не попадает.
export async function topView(db, kind = 'worth') {
  const order = {
    worth: `u.balance + ${GARAGE_SUM}`,
    elo: 'p.elo',
    balance: 'u.balance',
    garage: GARAGE_SUM,
    wins: 'u.wins',
    racers: `(SELECT count(*) FROM races WHERE status = 'done' AND winner_id = u.id)`,
  }[kind] ?? `u.balance + ${GARAGE_SUM}`;
  const pvp = kind === 'elo' ? 'JOIN pvp_profile p ON p.user_id = u.id AND p.races > 0' : '';
  return db.all(`SELECT u.id, u.username, u.first_name, u.photo_url, u.is_vip, u.profile_frame, ${order} AS value FROM users u ${pvp}
    WHERE u.id > 0 AND u.id <> ${OPERATOR_ID} AND u.is_banned = 0 ORDER BY value DESC, u.id LIMIT 30`);
}

export async function catalogView(db) {
  const containers = await db.all('SELECT c.*, m.flag, m.min_price, m.max_price FROM containers c LEFT JOIN container_meta m ON m.container_id = c.id WHERE c.is_enabled = 1 ORDER BY c.price, c.id');
  const cars = await db.all(
    `SELECT c.*, ${COPIES()}, cc.container_id, cc.weight, CASE WHEN c.exclusive = 1 THEN (SELECT count(*) FROM user_cars u WHERE u.car_id = c.id) END AS issued
     FROM cars c JOIN container_cars cc ON cc.car_id = c.id WHERE c.is_active = 1 ORDER BY c.price DESC`);
  for (const c of containers) c.chances = await chances(db, c.id);
  return { containers, cars };
}

// ---------- тексты для бота ----------
import { tr, rarityName, nameL } from './bot_i18n.js';
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export { esc };

// ник игрока — имя в Telegram ссылкой на его аккаунт: с username — t.me/<username>, без него — tg://user?id
export function nick(u) {
  const id = u?.id ?? u?.user_id;
  const name = u?.first_name || (u?.username ? '@' + u.username : id ? String(id) : '—');
  if (u?.username) return `<a href="https://t.me/${encodeURIComponent(u.username)}">${esc(name)}</a>`;
  return id ? `<a href="tg://user?id=${Number(id)}">${esc(name)}</a>` : esc(name);
}

// номер машины для игроков: трёхзначный code (id в базе — внутренний)
export const carNo = (c) => '№' + String(c?.code ?? c?.id ?? 0).padStart(3, '0');

export function carCardText(c, { sale = null, autoSold = null, lang = 'en' } = {}) {
  const r = RARITY[c.rarity] ?? RARITY.common;
  const L = (k, v) => tr(lang, k, v);
  let t = `${r.icon} <b>${esc(c.name)}</b> · ${carNo(c)}${c.exclusive ? L('car_exclusive') + (c.copies != null ? L('car_copies', { n: c.copies }) : '') : ''}\n<i>${rarityName(lang, c.rarity)}${c.country ? ' · ' + esc(nameL(lang, c.country)) : ''}</i>\n\n`;
  t += L('car_speed', { v: c.max_speed, a: (c.accel_x100 / 100).toFixed(1) }) + '\n';
  t += L('car_power', { p: c.power, h: c.handling, r: c.reliability }) + '\n';
  t += L('car_price', { m: money(c.price) });
  if (autoSold != null) t += '\n\n' + L('car_autosold', { m: money(autoSold) });
  else if (sale) t += '\n' + L('car_sale', { k: L(sale.quick ? 'car_quick' : 'car_state'), m: money(sale.amount), fee: sale.rate / 100 });
  return t;
}

// шанс из тысячных → проценты: 907 → «90,7%», 1 → «0,1%» (через запятую по-русски, через точку по-английски)
const pct = (pm, lang) => {
  const v = (Number(pm) || 0) / 10;
  const str = Number.isInteger(v) ? String(v) : v.toFixed(1);
  return (lang === 'ru' ? str.replace('.', ',') : str) + '%';
};

// живое сообщение комнаты — карточка: шапка, контейнер с шансами, торги, последние ставки, подсказка
export function roomText(v, { group = false, lang = 'en' } = {}) {
  const L = (k, x) => tr(lang, k, x);
  const a = v.auction;
  const head = L('room_head', { n: v.number, count: v.count, max: v.max });
  if (!a) return head + '\n\n' + L('room_wait');
  const c = a.container, ch = a.chances;
  const chances = [['common', '🩶'], ['rare', '💙'], ['epic', '💜'], ['mythic', '💛'], ['mystic', '❤️‍🔥']]
    .filter(([r]) => ch[r] > 0).map(([r, icon]) => `${icon} ${pct(ch[r], lang)}`).join('  ');
  let t = head + '\n\n' + L('room_box', { name: esc(nameL(lang, c.name)), chances });
  if (a.status === 'active') {
    t += '\n' + (a.leader
      ? L('room_live', { m: money(a.current), nick: nick(a.leader), s: a.left, next: money(a.min_bid) })
      : L('room_live_none', { m: money(a.current), s: a.left }));
    if (a.bids.length > 1) t += '\n' + L('room_bids', { items: a.bids.slice(1, 4).map((b) => `· ${nick(b)} — ${money(b.amount)}`).join('\n') }) + '\n';
    t += '\n' + (group ? L('room_hint_group') : L('room_hint', { k: v.kick_after }));
    return t;
  }
  const carVars = () => { const r = RARITY[a.car.rarity] ?? RARITY.common; return { icon: r.icon, car: esc(a.car.name), rarity: rarityName(lang, a.car.rarity), price: money(a.car.price), nick: nick(a.leader), m: money(a.current) }; };
  if (a.status === 'won' && a.car) t += '\n' + L('room_sold', carVars());
  else if (a.status === 'no_bids') t += '\n' + (a.car ? L('room_nobids_car', carVars()) : L('room_nobids'));
  else t += '\n' + L('room_cancel');
  t += '\n' + (v.status === 'open' ? L('room_next', { s: Math.max(0, v.next_at - v.now) }) : L('room_closed'));
  return t;
}

export function roomKeyboard(v, { group = false, appUrl = null, appLink = null, lang = 'en' } = {}) {
  const rows = [];
  if (v.auction?.status === 'active') {
    rows.push([500, 1000, 5000].map((x) => ({ text: `+${money(Math.max(x, v.step))}`, callback_data: `b:${v.id}:${Math.max(x, v.step)}`, style: 'primary' })));
  } else if (group) {
    rows.push([{ text: tr(lang, 'b_join'), callback_data: `j:${v.scope_id}`, style: 'success' }]);
  }
  const app = group ? (appLink ? { text: tr(lang, 'b_app'), url: appLink } : null) : appUrl ? { text: tr(lang, 'b_app'), web_app: { url: appUrl } } : null;
  const second = [];
  if (app) second.push(app);
  if (!group) second.push({ text: tr(lang, 'b_leave'), callback_data: `l:${v.id}` });
  if (second.length) rows.push(second);
  return { inline_keyboard: rows };
}
