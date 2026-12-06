// stars.js — магазин за Telegram Stars и сообщения игроков о проблемах и идеях.
// Счёт: createInvoiceLink (Mini App) или sendInvoice (бот) с payload «st:товар:игрок:сезон».
// pre_checkout_query проверяет, что товар ещё можно купить; successful_payment выдаёт его.
import { NOW, COPIES } from './sql.js';
import { GameError, getUser, settings, openContainer } from './engine.js';
import { currentSeason } from './engine3.js';
import { money, esc } from './views.js';
import { tr, nameL } from './bot_i18n.js';
import { DELUXE_LEVELS } from './ddl6.js';
// премиум Battle Pass — один раз за сезон, делюкс — до 3 раз за сезон (миграция 80)
export const DELUXE_MAX = 3;
import { APP_NAME } from './config.js';
import { bonusHours } from './texts.js';

async function bpState(db, uid) {
  const se = await currentSeason(db);
  if (!se) return { se: null };
  const pr = (await db.get('SELECT xp, premium, deluxe FROM bp_progress WHERE user_id = :u AND season = :s', { ':u': uid, ':s': se.id })) ?? { xp: 0, premium: 0, deluxe: 0 };
  const level = Math.min(se.levels, Math.floor(pr.xp / se.xp_level));
  // deluxe — сколько раз куплен делюкс в этом сезоне (до DELUXE_MAX)
  return { se, premium: pr.premium === 1, deluxe: pr.deluxe, level, max: se.levels };
}

const SEASONAL = ['bp', 'bpdx', 'bplvl'];
const cosId = (p) => (p?.kind === 'cosmetic' ? String(p.id).slice(4) : null);
// оформление, которое уже есть у игрока (для проверки покупки за звёзды)
const ownedCos = async (db, uid) => new Set((await db.all('SELECT cosmetic_id FROM user_cosmetics WHERE user_id = :u', { ':u': uid })).map((r) => r.cosmetic_id));

// Почему товар сейчас нельзя купить (null — можно). own — оформление, которое уже есть у игрока.
function blocker(p, u, b, own = new Set()) {
  if (!p || !p.is_active) return 'ITEM_UNAVAILABLE';
  if (p.kind === 'cosmetic' && own.has(cosId(p))) return 'ALREADY_OWNED';
  if (p.kind === 'vip' && u.is_vip === 1) return 'ALREADY_VIP';
  if (['bp', 'bpdx', 'bplvl'].includes(p.kind) && !b.se) return 'BP_NO_SEASON';
  if (p.kind === 'bp' && b.premium) return 'BP_ALREADY';
  if (p.kind === 'bpdx' && !b.premium) return 'BP_NEED_PREMIUM';
  if (p.kind === 'bpdx' && b.deluxe >= DELUXE_MAX) return 'BP_DELUXE_ALREADY';
  if ((p.kind === 'bpdx' || p.kind === 'bplvl') && b.level >= b.max) return 'BP_MAX_LEVEL';
  return null;
}

// товары магазина; оформление продаётся на своей странице (cosmetics.js), поэтому здесь без него
export async function starProducts(db, uid) {
  const list = await db.all(`SELECT * FROM star_products WHERE is_active = 1 AND kind <> 'cosmetic' ORDER BY sort, id`);
  const u = await getUser(db, uid);
  const b = await bpState(db, uid);
  const carOf = (id) => (id ? db.get(`SELECT c.*, ${COPIES()} FROM cars c WHERE c.id = :c`, { ':c': id }) : null);
  const car = await carOf(b.se?.prem_car_id), dxCar = await carOf(b.se?.dx_car_id);
  const st = await settings(db);
  const vipCar = await carOf(st.vip_car_id);
  const base = list.filter((p) => p.kind === 'money').reduce((m, p) => Math.min(m, p.money / p.stars), Infinity);
  return list.map((p) => ({
    ...p,
    // выгода относительно самого маленького пакета, в процентах
    bonus_pct: p.kind === 'money' && Number.isFinite(base) ? Math.round(((p.money / p.stars) / base - 1) * 100) : 0,
    owned: p.kind === 'vip' ? u.is_vip === 1 : p.kind === 'bp' ? b.premium : p.kind === 'bpdx' ? b.deluxe >= DELUXE_MAX : false,
    blocked: blocker(p, u, b),
    ...(p.kind === 'bp' ? { season: b.se?.name ?? null, car } : {}),
    ...(p.kind === 'bpdx' ? { car: dxCar, levels: DELUXE_LEVELS, bought: b.deluxe ?? 0, max: DELUXE_MAX } : {}),
    ...(p.kind === 'vip' ? { perks: vipPerks(st, vipCar), car: vipCar } : {}),
  }));
}

// Что даёт VIP — из текущих настроек, чтобы цифры всегда совпадали с игрой.
export function vipPerks(st, car = null) {
  const pct = (bps) => `${bps / 100}%`;
  const hours = (s) => (s >= 3600 ? `${s / 3600} ч` : `${Math.round(s / 60)} мин`);
  return [
    ...(car ? [['car', `${car.name} в подарок`, `${({ mystic: 'мистическая', mythic: 'легендарная', epic: 'эпическая', rare: 'редкая' })[car.rarity] ?? ''} машина${car.exclusive ? ', эксклюзив — только за VIP' : ''}, сразу в гараж`]] : []),
    ['garage', `+${st.garage_vip_bonus} мест в гараже`, `до ${st.garage_max + st.garage_vip_bonus} машин вместо ${st.garage_max}`],
    ['bonus', `Бонус ${money(st.daily_bonus_vip)} вместо ${money(st.daily_bonus)}`, `в ${bonusHours(st)}, пока на балансе меньше ${money(st.bonus_cap_vip)} (без VIP — ${money(st.bonus_cap)})`],
    ['quick', `Быстрая продажа — ${pct(st.comm_quick_vip_bps)} вместо ${pct(st.comm_quick_bps)}`, `${hours(st.quick_sell_window_vip_s ?? st.quick_sell_window_s)} после выигрыша вместо ${hours(st.quick_sell_window_s)}`],
    ['state', `Продажа государству — ${pct(st.comm_state_vip_bps)} вместо ${pct(st.comm_state_bps)}`, 'в любое время'],
    ['market', `Рынок и продажа игроку — ${pct(st.comm_player_vip_bps)} вместо ${pct(st.comm_player_bps)}`, 'комиссия с каждой сделки'],
    ['transfer', `Переводы — ${pct(st.comm_transfer_vip_bps)} вместо ${pct(st.comm_transfer_bps)}`, 'деньги друзьям без потерь'],
    ['badge', 'Корона 👑 у ника', 'в профиле, лидерах и на аукционе'],
  ];
}

export function productTitle(p, se, cos = null) {
  if (p.kind === 'cosmetic') return `${cos?.kind === 'frame' ? 'Рамка' : 'Фон'} «${cos?.name ?? ''}»`;
  if (p.kind === 'money') return `${money(p.money)} на баланс`;
  if (p.kind === 'vip') return 'VIP навсегда';
  if (p.kind === 'bpdx') return 'Battle Pass Делюкс';
  if (p.kind === 'bplvl') return 'Уровень Battle Pass';
  return `Премиум Battle Pass${se ? ' · ' + se.name : ''}`;
}
function productDescription(p, st, car, cos = null) {
  if (p.kind === 'cosmetic') return `${cos?.kind === 'frame' ? 'Анимированная рамка аватара' : 'Анимированный фон профиля'} «${cos?.name ?? ''}» навсегда. Сразу надевается, видно всем игрокам.`;
  if (p.kind === 'money') return `Игровая валюта ${APP_NAME}: ${money(p.money)} сразу на баланс.`;
  if (p.kind === 'vip') return `${car ? `${car.name} в подарок. ` : ''}Навсегда: +${st.garage_vip_bonus} мест в гараже, бонус ${money(st.daily_bonus_vip)} в ${bonusHours(st)}, комиссии ниже (переводы ${st.comm_transfer_vip_bps / 100}%, рынок ${st.comm_player_vip_bps / 100}%, быстрая продажа ${st.comm_quick_vip_bps / 100}% в течение ${(st.quick_sell_window_vip_s ?? 7200) / 3600} ч).`;
  if (p.kind === 'bpdx') return `${car ? `Легендарная ${car.name} сразу в гараж + ` : ''}${DELUXE_LEVELS} уровней Battle Pass. Только для владельцев премиума, до ${DELUXE_MAX} раз за сезон.`;
  if (p.kind === 'bplvl') return 'Сразу открывает следующий уровень Battle Pass.';
  return `${car ? `Машина ${car.name} сразу в гараж + ` : ''}премиум-награды всех уровней сезона.`;
}

// Параметры счёта (одинаковые для бота и Mini App).
export async function invoiceParams(db, uid, productId) {
  const p = await db.get('SELECT * FROM star_products WHERE id = :p', { ':p': String(productId ?? '') });
  const b = await bpState(db, uid);
  const why = blocker(p, await getUser(db, uid), b, await ownedCos(db, uid));
  if (why) throw new GameError(why);
  const st = await settings(db);
  const cos = p.kind === 'cosmetic' ? await db.get('SELECT * FROM cosmetics WHERE id = :i', { ':i': cosId(p) }) : null;
  const carId = p.kind === 'bp' ? b.se?.prem_car_id : p.kind === 'bpdx' ? b.se?.dx_car_id : p.kind === 'vip' ? st.vip_car_id : null;
  const car = carId ? await db.get('SELECT name FROM cars WHERE id = :c', { ':c': carId }) : null;
  return {
    title: productTitle(p, b.se, cos).slice(0, 32),
    description: productDescription(p, st, car, cos).slice(0, 255),
    payload: `st:${p.id}:${uid}:${b.se?.id ?? 0}`,
    currency: 'XTR',
    prices: [{ label: productTitle(p, b.se, cos).slice(0, 32), amount: p.stars }],
  };
}

function parsePayload(s) {
  const m = /^st:([a-z0-9_]+):(\d+):(\d+)$/.exec(String(s ?? ''));
  return m ? { product: m[1], uid: Number(m[2]), season: Number(m[3]) || null } : null;
}

const WHY = {
  ALREADY_VIP: 'VIP у вас уже есть.', BP_ALREADY: 'Премиум этого сезона у вас уже есть.', BP_NO_SEASON: 'Сезон Battle Pass сейчас не идёт.',
  ALREADY_OWNED: 'Это оформление у вас уже есть.', BP_NEED_PREMIUM: 'Делюкс доступен только после покупки премиума.', BP_DELUXE_ALREADY: 'Делюкс в этом сезоне уже куплен 3 раза.', BP_MAX_LEVEL: 'Все уровни уже открыты.',
};

// pre_checkout_query: последний шанс отказать до списания звёзд.
export async function precheck(db, q) {
  const pl = parsePayload(q.invoice_payload);
  if (!pl || pl.uid !== Number(q.from?.id) || q.currency !== 'XTR') return { ok: false, error: 'Счёт устарел — откройте магазин заново.' };
  const p = await db.get('SELECT * FROM star_products WHERE id = :p', { ':p': pl.product });
  if (!p || p.stars !== Number(q.total_amount)) return { ok: false, error: 'Цена изменилась — откройте магазин заново.' };
  const b = await bpState(db, pl.uid);
  const why = blocker(p, await getUser(db, pl.uid), b, await ownedCos(db, pl.uid));
  if (why) return { ok: false, error: WHY[why] ?? 'Товар сейчас недоступен.' };
  if (['bp', 'bpdx', 'bplvl'].includes(p.kind) && b.se.id !== pl.season) return { ok: false, error: 'Сезон Battle Pass сменился — откройте магазин заново.' };
  return { ok: true };
}

// successful_payment: звёзды уже списаны. Если товар успел стать недоступен (VIP уже есть,
// сезон закончился) — платёж записывается как возврат, и бот возвращает звёзды.
export async function deliver(db, uid, sp) {
  const pl = parsePayload(sp.invoice_payload);
  const charge = String(sp.telegram_payment_charge_id ?? '');
  if (!charge) throw new GameError('BAD_INPUT');
  const done = await db.get('SELECT * FROM star_payments WHERE charge_id = :c', { ':c': charge });
  if (done) return { ...done, duplicate: true };
  const stars = Number(sp.total_amount) || 0;
  const p = pl ? await db.get('SELECT * FROM star_products WHERE id = :p', { ':p': pl.product }) : null;
  let kind = p?.kind ?? 'refund', amount = p?.kind === 'money' ? p.money : 0, season = null;
  // защита от подделки: счёт этого игрока, валюта — звёзды, оплачено не меньше цены товара (иначе — возврат)
  if (p && (pl.uid !== Number(uid) || (sp.currency && sp.currency !== 'XTR') || stars < p.stars)) kind = 'refund';
  if (p && kind !== 'refund' && p.kind !== 'money') {
    const b = await bpState(db, uid);
    const why = blocker({ ...p, is_active: 1 }, await getUser(db, uid), b, await ownedCos(db, uid));
    if (why || (SEASONAL.includes(p.kind) && b.se.id !== pl.season)) kind = 'refund';
    else if (SEASONAL.includes(p.kind)) season = b.se.id;
  }
  // случайный контейнер: любой включённый, в котором есть машины
  const box = kind === 'box' ? await db.get(`SELECT c.id, c.name FROM containers c WHERE c.is_enabled = 1
    AND EXISTS (SELECT 1 FROM container_cars cc JOIN cars x ON x.id = cc.car_id WHERE cc.container_id = c.id AND x.is_active = 1) ORDER BY random() LIMIT 1`) : null;
  if (kind === 'box' && !box) kind = 'refund';
  await db.run(`INSERT INTO star_payments (charge_id, user_id, product, kind, stars, money, season, ref, created_at)
    VALUES (:c, :u, :p, :k, :s, :m, :se, :ref, ${NOW}) ON CONFLICT (charge_id) DO NOTHING`,
  { ':c': charge, ':u': uid, ':p': p?.id ?? pl?.product ?? '?', ':k': kind, ':s': stars, ':m': kind === 'money' ? amount : 0, ':se': season, ':ref': box?.id ?? null });
  // контейнер сразу открывается; не вышло (например, гараж полон) — остаётся у игрока, откроет сам
  if (kind === 'box') {
    let opened = null;
    try { opened = await openContainer(db, uid, box.id, 'box:' + charge); } catch (e) { console.warn('box open', String(e?.code ?? e?.message ?? e)); }
    const car = opened ? await db.get(`SELECT c.*, ${COPIES()} FROM cars c WHERE c.id = :c`, { ':c': opened.car_id }) : null;
    return { product: p?.id, kind, money: 0, stars, refund: false, charge, car, container: box, opened: !!opened };
  }
  const col = kind === 'bp' ? 'prem_car_id' : kind === 'bpdx' ? 'dx_car_id' : null;
  const car = col ? await db.get(`SELECT c.*, ${COPIES()} FROM bp_seasons s JOIN cars c ON c.id = s.${col} WHERE s.id = :s`, { ':s': season })
    : kind === 'vip' ? await db.get(`SELECT c.*, ${COPIES()} FROM cars c WHERE c.id = (SELECT v FROM settings WHERE k = 'vip_car_id')`) : null;
  const cos = kind === 'cosmetic' ? await db.get('SELECT * FROM cosmetics WHERE id = :i', { ':i': cosId(p) }) : null;
  return { product: p?.id, kind, money: kind === 'money' ? amount : 0, stars, refund: kind === 'refund', charge, car, cosmetic: cos };
}

export function deliveredText(r, lang = 'en') {
  const L = (k, v) => tr(lang, k, v);
  const car = (k) => (r.car ? L(k, { car: esc(r.car.name) }) : '');
  if (r.duplicate) return L('pay_dup');
  if (r.refund) return L('pay_refund');
  if (r.kind === 'vip') return L('pay_vip', { car: car('pay_vip_car') });
  if (r.kind === 'bp') return L('pay_bp', { car: car('pay_bp_car') });
  if (r.kind === 'bpdx') return L('pay_bpdx', { n: DELUXE_LEVELS, car: car('pay_bpdx_car') });
  if (r.kind === 'bplvl') return L('pay_bplvl');
  if (r.kind === 'box') return r.opened ? L('pay_box', { c: esc(nameL(lang, r.container?.name ?? '')), car: esc(r.car?.name ?? '') }) : L('pay_box_kept', { c: esc(nameL(lang, r.container?.name ?? '')) });
  if (r.kind === 'cosmetic') return L('pay_cos', { kind: L(r.cosmetic?.kind === 'frame' ? 'pay_frame' : 'pay_bg'), name: esc(r.cosmetic?.name ?? '') });
  return L('pay_money', { m: money(r.money) });
}

// ---------- сообщения о проблемах и идеях ----------
// слово — кусок между пробелами, где есть буква или цифра
export const FEEDBACK_MIN_WORDS = 5;
export const feedbackWords = (s) => String(s ?? '').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

export async function sendFeedback(db, uid, kind, text) {
  const k = kind === 'bug' ? 'bug' : 'idea';
  const t = String(text ?? '').trim().slice(0, 1000);
  if (feedbackWords(t) < FEEDBACK_MIN_WORDS) throw new GameError('FEEDBACK_SHORT');
  const r = await db.run(`INSERT INTO feedback (user_id, kind, text, created_at) VALUES (:u, :k, :t, ${NOW})`, { ':u': uid, ':k': k, ':t': t });
  return Number(r.lastInsertRowid);
}
export async function myFeedback(db, uid) {
  return db.all('SELECT * FROM feedback WHERE user_id = :u ORDER BY id DESC LIMIT 20', { ':u': uid });
}
export async function feedbackList(db, status = 'new') {
  return db.all(`SELECT f.*, u.username, u.first_name FROM feedback f LEFT JOIN users u ON u.id = f.user_id
    WHERE (:s = 'all' OR f.status = :s) ORDER BY f.id DESC LIMIT 100`, { ':s': ['new', 'done', 'all'].includes(status) ? status : 'new' });
}
export async function answerFeedback(db, adminId, id, answer) {
  const a = String(answer ?? '').trim().slice(0, 1000) || null;
  await db.run(`UPDATE feedback SET answer = COALESCE(:a, answer), status = 'done', answered_by = :b, answered_at = ${NOW} WHERE id = :i`,
    { ':a': a, ':b': adminId, ':i': Number(id) || 0 });
}
