// lib/botui.js — экраны бота: приветствие, выбор языка, согласие, меню и разделы меню.
// Один экран — одно сообщение: кнопки меню перерисовывают его на месте (callback m:<раздел>).
// Данные — те же функции views.js, что и в Mini App. Тексты — lib/bot_i18n.js.
import { profileView, topView, money, esc, nick, RARITY } from './views.js';
import { settings, getUser } from './engine.js';
import { tr } from './bot_i18n.js';
import { MINI_APP_URL, BOT_USERNAME, termsUrl, privacyUrl } from './config.js';

const app = (lang, hash = '', key = 'b_open') => ({ text: tr(lang, key), web_app: { url: MINI_APP_URL + (hash ? '#' + hash : '') } });
const back = (lang, to = 'menu') => ({ text: tr(lang, to === 'menu' ? 'b_menu' : 'b_back'), callback_data: 'm:' + to });

// ---------- онбординг ----------
export function greetScreen(first) {
  return { text: tr('en', 'greet', { name: first ? ', ' + esc(first) : '' }) };
}
export function langScreen() {
  return {
    text: tr('en', 'choose_lang'),
    reply_markup: { inline_keyboard: [[{ text: '🇬🇧 English', callback_data: 'lang:en' }, { text: '🇷🇺 Русский', callback_data: 'lang:ru' }]] },
  };
}
export function consentScreen(lang) {
  return {
    text: tr(lang, 'consent', { terms: termsUrl(lang), privacy: privacyUrl(lang) }),
    reply_markup: { inline_keyboard: [
      [{ text: tr(lang, 'b_terms'), url: termsUrl(lang) }, { text: tr(lang, 'b_privacy'), url: privacyUrl(lang) }],
      [{ text: tr(lang, 'b_accept'), callback_data: 'consent', style: 'success' }],
    ] },
  };
}

// ---------- меню ----------
export async function menuScreen(db, uid, lang) {
  const p = await profileView(db, uid);
  const bonus = p.bonus.available ? tr(lang, 'menu_bonus', { amount: money(p.bonus.amount) }) : '';
  return {
    text: tr(lang, 'menu', { balance: money(p.balance), owned: p.garage.owned, cap: p.garage.capacity, place: p.place, bonus }),
    reply_markup: { inline_keyboard: [
      [{ ...app(lang, '', 'b_play'), style: 'primary' }],
      [{ text: tr(lang, 'b_auction'), callback_data: 'm:auction' }, { text: tr(lang, 'b_top'), callback_data: 'm:top' }],
      [{ text: tr(lang, 'b_profile'), callback_data: 'm:profile' }, { text: tr(lang, 'b_ref'), callback_data: 'm:ref' }],
      [{ text: tr(lang, 'b_settings'), callback_data: 'm:settings' }],
    ] },
  };
}

export function settingsScreen(lang) {
  const b = (k, to) => ({ text: tr(lang, k), callback_data: 'm:' + to });
  return {
    text: tr(lang, 'settings'),
    reply_markup: { inline_keyboard: [
      [{ text: tr(lang, 'b_lang'), callback_data: 'lang:' + (lang === 'ru' ? 'en' : 'ru') + ':s' }],
      [b('b_howto', 'howto'), b('b_promo', 'promo')],
      [b('b_help', 'help'), b('b_rules', 'rules')],
      [b('b_stats', 'stats'), b('b_groups', 'groups')],
      [b('b_support', 'support')],
      [back(lang)],
    ] },
  };
}

// простые текстовые экраны из настроек: кнопка «Назад» возвращает в настройки
export function textScreen(lang, key, vars = {}, extraRows = []) {
  return { text: tr(lang, key, vars), reply_markup: { inline_keyboard: [...extraRows, [back(lang, 'settings')]] } };
}
export const howtoScreen = (lang) => textScreen(lang, 'howto', {}, [[app(lang, '', 'b_play')]]);
export const helpScreen = (lang) => textScreen(lang, 'help');
export const rulesScreen = (lang) => textScreen(lang, 'rules', { terms: termsUrl(lang), privacy: privacyUrl(lang) },
  [[{ text: tr(lang, 'b_terms'), url: termsUrl(lang) }, { text: tr(lang, 'b_privacy'), url: privacyUrl(lang) }]]);
export const supportScreen = (lang) => textScreen(lang, 'support', {}, [[{ text: tr(lang, 'b_write'), callback_data: 'ask:support', style: 'primary' }]]);

export async function statsScreen(db, uid, lang) {
  const u = await getUser(db, uid);
  const n = async (q) => (await db.get(q))?.n ?? 0;
  const vars = {
    bids: u.bids_made, wins: u.wins, opened: u.containers_opened, got: u.cars_obtained, sold: u.cars_sold,
    earned: money(u.earned_total), spent: money(u.spent_total), refs: u.referrals_count,
    players: await n('SELECT count(*) AS n FROM users WHERE id > 0'),
    cars: await n("SELECT count(*) AS n FROM user_cars WHERE status = 'owned'"),
    auctions: await n("SELECT count(*) AS n FROM auctions WHERE status = 'won'"),
    races: await n("SELECT count(*) AS n FROM races WHERE status = 'done'") + await n("SELECT count(*) AS n FROM drives WHERE status = 'done'"),
  };
  return textScreen(lang, 'stats', vars);
}

export async function groupsScreen(db, lang) {
  const rows = await db.all(`SELECT g.title, g.username FROM groups g WHERE g.is_active = 1 AND g.username IS NOT NULL
    ORDER BY (SELECT count(*) FROM rooms r WHERE r.scope = 'group' AND r.scope_id = g.chat_id) DESC LIMIT 5`).catch(() => []);
  const list = rows.length ? tr(lang, 'groups_list', { items: rows.map((g) => `· <a href="https://t.me/${encodeURIComponent(g.username)}">${esc(g.title || '@' + g.username)}</a>`).join('\n') }) : '';
  return textScreen(lang, 'groups', { list }, [[{ text: tr(lang, 'b_add_group'), url: `https://t.me/${BOT_USERNAME}?startgroup=play`, style: 'primary' }]]);
}

// ---------- профиль, топ, рефералы ----------
export async function profileScreen(db, uid, lang) {
  const p = await profileView(db, uid);
  const best = p.best ? tr(lang, 'profile_best', { icon: RARITY[p.best.rarity]?.icon ?? '', name: esc(p.best.name), price: money(p.best.price) }) : '';
  const text = tr(lang, 'profile', {
    nick: nick(p.user), vip: p.user.is_vip ? ' 👑' : '', balance: money(p.balance), place: p.place,
    owned: p.garage.owned, cap: p.garage.capacity, value: money(p.garage.value), best, wins: p.stats.wins, opened: p.stats.containers_opened,
  });
  const rows = [];
  if (p.bonus.available) rows.push([{ text: tr(lang, 'b_bonus', { amount: money(p.bonus.amount) }), callback_data: 'bonus', style: 'success' }]);
  rows.push([app(lang, 'profile')], [back(lang)]);
  return { text, reply_markup: { inline_keyboard: rows } };
}

export async function topScreen(db, lang, kind = 'balance') {
  const k = ['balance', 'garage', 'wins'].includes(kind) ? kind : 'balance';
  const list = await topView(db, k);
  const medal = (i) => ['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`;
  const lines = list.slice(0, 15).map((u, i) => `${medal(i)} ${nick(u)}${u.is_vip ? ' 👑' : ''} — ${k === 'wins' ? u.value : money(u.value)}`);
  const tab = (t) => ({ text: tr(lang, 'b_t_' + t), callback_data: 'top:' + t, ...(t === k ? { style: 'primary' } : {}) });
  return {
    text: tr(lang, 'top_' + k) + '\n\n' + (lines.join('\n') || tr(lang, 'top_empty')),
    reply_markup: { inline_keyboard: [[tab('balance'), tab('garage'), tab('wins')], [app(lang, 'top')], [back(lang)]] },
  };
}

export async function refScreen(db, uid, lang) {
  const st = await settings(db);
  const u = await getUser(db, uid);
  const link = `https://t.me/${BOT_USERNAME}?start=ref_${uid}`;
  return {
    text: tr(lang, 'ref', { inviter: money(st.ref_inviter), invited: money(st.ref_invited), first: money(st.ref_first_purchase), every: st.ref_epic_every, count: u.referrals_count, link }),
    reply_markup: { inline_keyboard: [
      [{ text: tr(lang, 'b_share'), url: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(tr(lang, 'share_text'))}`, style: 'primary' }],
      [back(lang)],
    ] },
  };
}
