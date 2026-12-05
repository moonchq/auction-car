// lib/botui.js — экраны бота. Навигация — клавиатура под полем ввода (главное меню и настройки),
// каждый раздел — карточка: баннер раздела (web/public/cargoo/w/<раздел>-<язык>.jpg), короткий текст блоками
// и, если нужно, кнопки действий под карточкой. Тексты — lib/bot_i18n.js, данные — views.js (те же, что в Mini App).
import { profileView, topView, money, esc, nick, RARITY } from './views.js';
import { settings, getUser } from './engine.js';
import { tr } from './bot_i18n.js';
import { table } from './richui.js';
import { MINI_APP_URL, BOT_USERNAME, SITE_URL, termsUrl, privacyUrl } from './config.js';

export const bannerUrl = (key, lang) => `${SITE_URL}w/${key}-${lang === 'ru' ? 'ru' : 'en'}.jpg`;
const app = (lang, hash = '', key = 'b_open') => ({ text: tr(lang, key), web_app: { url: MINI_APP_URL + (hash ? '#' + hash : '') } });
const inline = (rows) => (rows.length ? { inline_keyboard: rows } : undefined);

// ---------- клавиатуры ----------
export function mainKeyboard(lang) {
  const b = (k) => ({ text: tr(lang, k) });
  return {
    keyboard: [
      // не web_app: Mini App с кнопки клавиатуры открывается без initData (без входа) — кнопка присылает карточку
      // с инлайн-кнопкой запуска, оттуда игра открывается как надо
      [{ text: tr(lang, 'b_play'), style: 'primary' }],
      [b('b_auction'), b('b_top')],
      [b('b_profile'), b('b_ref')],
      [b('b_settings')],
    ],
    resize_keyboard: true, is_persistent: true, input_field_placeholder: 'Cargoo',
  };
}
export function settingsKeyboard(lang) {
  const b = (k) => ({ text: tr(lang, k) });
  return {
    keyboard: [
      [b('b_lang')],
      [b('b_howto'), b('b_promo')],
      [b('b_help'), b('b_rules')],
      [b('b_stats'), b('b_groups')],
      [b('b_support'), b('b_back')],
    ],
    resize_keyboard: true, is_persistent: true, input_field_placeholder: 'Cargoo',
  };
}
// подпись кнопки клавиатуры (без эмодзи — у кнопок он иконкой) → раздел; оба языка
const plainText = (s) => String(s ?? '').replace(/\p{Extended_Pictographic}|️|‍|[\u{1F1E6}-\u{1F1FF}]/gu, '').trim().toLowerCase();
const KEYS = { b_auction: 'auction', b_top: 'top', b_profile: 'profile', b_ref: 'ref', b_settings: 'settings', b_lang: 'lang', b_howto: 'howto',
  b_promo: 'promo', b_help: 'help', b_rules: 'rules', b_stats: 'stats', b_groups: 'groups', b_support: 'support', b_back: 'menu', b_play: 'app' };
const BUTTONS = new Map();
for (const l of ['en', 'ru']) for (const [k, v] of Object.entries(KEYS)) BUTTONS.set(plainText(tr(l, k)), v);
export const buttonAction = (text) => BUTTONS.get(plainText(text)) ?? null;

// ---------- онбординг ----------
export function greetScreen(first) {
  return { text: tr('en', 'greet', { name: first ? ', ' + esc(first) : '' }) };
}
export function langScreen() {
  return {
    banner: 'lang', text: tr('en', 'choose_lang'),
    reply_markup: { inline_keyboard: [[{ text: '🇬🇧 English', callback_data: 'lang:en', style: 'primary' }, { text: '🇷🇺 Русский', callback_data: 'lang:ru' }]] },
  };
}
export function consentScreen(lang) {
  return {
    banner: 'consent', text: tr(lang, 'consent', { terms: termsUrl(lang), privacy: privacyUrl(lang) }),
    reply_markup: { inline_keyboard: [
      [{ text: tr(lang, 'b_terms'), url: termsUrl(lang) }, { text: tr(lang, 'b_privacy'), url: privacyUrl(lang) }],
      [{ text: tr(lang, 'b_accept'), callback_data: 'consent', style: 'success' }],
    ] },
  };
}

// ---------- разделы ----------
export async function menuScreen(db, uid, lang) {
  const p = await profileView(db, uid);
  const bonus = p.bonus.available ? tr(lang, 'menu_bonus', { amount: money(p.bonus.amount) }) : '';
  return {
    banner: 'menu', keyboard: mainKeyboard(lang),
    text: tr(lang, 'menu', { balance: money(p.balance), owned: p.garage.owned, cap: p.garage.capacity, place: p.place, bonus }),
  };
}
// настройки — карточка с инлайн-кнопками (клавиатура под полем ввода остаётся главным меню);
// разделы открываются в этой же карточке, с кнопкой «Назад»
export const SETTINGS_SECTIONS = ['howto', 'help', 'rules', 'stats', 'groups', 'support'];
export function settingsScreen(lang) {
  const b = (k, x, extra = {}) => ({ text: tr(lang, k), callback_data: x, ...extra });
  return {
    banner: 'settings', text: tr(lang, 'settings'),
    reply_markup: { inline_keyboard: [
      [b('b_lang', `lang:${lang === 'ru' ? 'en' : 'ru'}:s`, { style: 'primary' })],
      [b('b_howto', 'm:howto'), b('b_promo', 'm:promo')],
      [b('b_help', 'm:help'), b('b_rules', 'm:rules')],
      [b('b_stats', 'm:stats'), b('b_groups', 'm:groups')],
      [b('b_support', 'm:support')],
    ] },
  };
}
// раздел из настроек: те же кнопки раздела + «Назад» в настройки
export function withBack(screen, lang) {
  const rows = screen.reply_markup?.inline_keyboard ?? [];
  return { ...screen, reply_markup: { inline_keyboard: [...rows, [{ text: tr(lang, 'b_back'), callback_data: 'm:settings' }]] } };
}
const card = (banner, lang, key, vars = {}, rows = []) => ({ banner, text: tr(lang, key, vars), reply_markup: inline(rows) });
export const howtoScreen = (lang) => card('howto', lang, 'howto', {}, [[{ ...app(lang, '', 'b_play'), style: 'primary' }]]);
export const playScreen = (lang) => card('menu', lang, 'play_card', {}, [[{ ...app(lang, '', 'b_play_open'), style: 'primary' }]]);
export const helpScreen = (lang) => card('help', lang, 'help');
export const rulesScreen = (lang) => card('rules', lang, 'rules', { terms: termsUrl(lang), privacy: privacyUrl(lang) },
  [[{ text: tr(lang, 'b_terms'), url: termsUrl(lang) }, { text: tr(lang, 'b_privacy'), url: privacyUrl(lang) }]]);
export const supportScreen = (lang) => card('support', lang, 'support', {}, [[{ text: tr(lang, 'b_write'), callback_data: 'ask:support', style: 'primary' }]]);

export async function statsScreen(db, uid, lang) {
  const u = await getUser(db, uid);
  const n = async (q) => (await db.get(q).catch(() => null))?.n ?? 0;
  const vars = {
    bids: u.bids_made, wins: u.wins, opened: u.containers_opened, got: u.cars_obtained, sold: u.cars_sold,
    earned: money(u.earned_total), spent: money(u.spent_total), refs: u.referrals_count,
    players: await n('SELECT count(*) AS n FROM users WHERE id > 0'),
    cars: await n("SELECT count(*) AS n FROM user_cars WHERE status = 'owned'"),
    auctions: await n("SELECT count(*) AS n FROM auctions WHERE status = 'won'"),
    races: await n("SELECT count(*) AS n FROM races WHERE status = 'done'") + await n("SELECT count(*) AS n FROM drives WHERE status = 'done'"),
  };
  // rich-карточка: две таблицы — «Ты» и «Игра»
  const L = (key) => tr(lang, key);
  const me = [['🔥', L('st_bids'), vars.bids], ['🏆', L('st_wins'), vars.wins], ['🎁', L('st_opened'), vars.opened], ['🚗', L('st_got'), vars.got],
    ['💸', L('st_sold'), vars.sold], ['💰', L('st_earned'), vars.earned], ['🛒', L('st_spent'), vars.spent], ['🤝', L('st_refs'), vars.refs]];
  const game = [['👥', L('st_players'), vars.players], ['🚗', L('st_cars'), vars.cars], ['🔥', L('st_auctions'), vars.auctions], ['🏁', L('st_races'), vars.races]];
  const richHtml = `<h3>📊 ${L('b_stats').replace(/^\S+\s/, '')}</h3>` + table([[L('st_you'), ''], ...me.map(([i, t, v]) => [`${i} ${t}`, `<b>${v}</b>`])], ['left', 'right'])
    + table([[L('st_game'), ''], ...game.map(([i, t, v]) => [`${i} ${t}`, `<b>${v}</b>`])], ['left', 'right']);
  return { ...card('stats', lang, 'stats', vars), richHtml };
}

export async function groupsScreen(db, lang) {
  const rows = await db.all(`SELECT g.title, g.username FROM groups g WHERE g.is_active = 1 AND g.username IS NOT NULL
    ORDER BY (SELECT count(*) FROM rooms r WHERE r.scope = 'group' AND r.scope_id = g.chat_id) DESC LIMIT 5`).catch(() => []);
  const list = rows.length ? tr(lang, 'groups_list', { items: rows.map((g) => `· <a href="https://t.me/${encodeURIComponent(g.username)}">${esc(g.title || '@' + g.username)}</a>`).join('\n') }) : '';
  return card('groups', lang, 'groups', { list }, [[{ text: tr(lang, 'b_add_group'), url: `https://t.me/${BOT_USERNAME}?startgroup=play`, style: 'primary' }]]);
}

export async function profileScreen(db, uid, lang) {
  const p = await profileView(db, uid);
  const best = p.best ? tr(lang, 'profile_best', { icon: RARITY[p.best.rarity]?.icon ?? '', name: esc(p.best.name), price: money(p.best.price) }) : '';
  const rows = [];
  if (p.bonus.available) rows.push([{ text: tr(lang, 'b_bonus', { amount: money(p.bonus.amount) }), callback_data: 'bonus', style: 'success' }]);
  rows.push([app(lang, 'profile')]);
  return card('profile', lang, 'profile', {
    nick: nick(p.user), vip: p.user.is_vip ? ' 👑' : '', balance: money(p.balance), place: p.place,
    owned: p.garage.owned, cap: p.garage.capacity, value: money(p.garage.value), best, wins: p.stats.wins, opened: p.stats.containers_opened,
  }, rows);
}

export async function topScreen(db, lang, kind = 'balance') {
  const k = ['balance', 'garage', 'wins'].includes(kind) ? kind : 'balance';
  const list = await topView(db, k);
  const medal = (i) => ['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`;
  const lines = list.slice(0, 10).map((u, i) => `${medal(i)} ${nick(u)}${u.is_vip ? ' 👑' : ''} · <b>${k === 'wins' ? u.value : money(u.value)}</b>`);
  const tab = (t) => ({ text: tr(lang, 'b_t_' + t), callback_data: 'top:' + t, ...(t === k ? { style: 'primary' } : {}) });
  // в rich-карточке — таблица: место, игрок (имя ссылкой), значение
  const rows = list.slice(0, 10).map((u, i) => [medal(i), `${nick(u)}${u.is_vip ? ' 👑' : ''}`, `<b>${k === 'wins' ? u.value : money(u.value)}</b>`]);
  const richHtml = `<h3>${tr(lang, 'top_' + k).replace(/<\/?b>/g, '')}</h3>` + (rows.length ? table([['#', tr(lang, 'rr_top_player'), tr(lang, 'rr_top_value')], ...rows], ['center', 'left', 'right']) : `<p>${tr(lang, 'top_empty')}</p>`);
  return {
    banner: 'top', richHtml,
    text: tr(lang, 'top_' + k) + '\n<blockquote>' + (lines.join('\n') || tr(lang, 'top_empty')) + '</blockquote>',
    reply_markup: { inline_keyboard: [[tab('balance'), tab('garage'), tab('wins')], [app(lang, 'top')]] },
  };
}

export async function refScreen(db, uid, lang) {
  const st = await settings(db);
  const u = await getUser(db, uid);
  const link = `https://t.me/${BOT_USERNAME}?start=ref_${uid}`;
  return card('ref', lang, 'ref', { inviter: money(st.ref_inviter), invited: money(st.ref_invited), first: money(st.ref_first_purchase), every: st.ref_epic_every, count: u.referrals_count, link },
    [[{ text: tr(lang, 'b_share'), url: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(tr(lang, 'share_text'))}`, style: 'primary' }]]);
}

// карточка → параметры sendPhoto (клавиатура — у меню и настроек, кнопки действий — у остальных)
export const widgetParams = (screen, lang) => ({
  photo: bannerUrl(screen.banner ?? 'menu', lang), caption: screen.text, parse_mode: 'HTML',
  ...(screen.keyboard || screen.reply_markup ? { reply_markup: screen.keyboard ?? screen.reply_markup } : {}),
});
