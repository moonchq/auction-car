// lib/botui.js — экраны бота. Навигация — клавиатура под полем ввода (главное меню и настройки),
// каждый раздел — карточка: баннер раздела (web/public/cargoo/w/<раздел>-<язык>.jpg), короткий текст блоками
// и, если нужно, кнопки действий под карточкой. Тексты — lib/bot_i18n.js, данные — views.js (те же, что в Mini App).
import { profileView, statsView, topView, money, esc, nick, RARITY } from './views.js';
import { settings, getUser } from './engine.js';
import { tr, rarityName } from './bot_i18n.js';
import { table } from './richui.js';
import { aliasWords } from './aliases.js';
import { tasksView } from './tasks.js';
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
      // «Играть» — выбор: аукцион прямо в боте или вся игра в Mini App (кнопка «Аукцион» со старых клавиатур тоже работает)
      [{ text: tr(lang, 'b_play'), style: 'primary' }],
      [b('b_top'), b('b_profile')],
      [b('b_ref'), b('b_tasks'), b('b_settings')],
    ],
    resize_keyboard: true, is_persistent: true, input_field_placeholder: 'Cargoo',
  };
}
// подпись кнопки клавиатуры (без эмодзи — у кнопок он иконкой) → раздел; оба языка
const plainText = (s) => String(s ?? '').replace(/\p{Extended_Pictographic}|️|‍|[\u{1F1E6}-\u{1F1FF}]/gu, '').trim().toLowerCase();
const KEYS = { b_auction: 'auction', b_top: 'top', b_profile: 'profile', b_ref: 'ref', b_settings: 'settings', b_lang: 'lang', b_howto: 'howto',
  b_promo: 'promo', b_help: 'help', b_rules: 'rules', b_stats: 'stats', b_groups: 'groups', b_support: 'support', b_back: 'menu', b_play: 'app', b_tasks: 'tasks' };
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
    banner: 'menu', photo: true, keyboard: mainKeyboard(lang),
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
export const playScreen = (lang) => card('menu', lang, 'play_card', {}, [
  [{ ...app(lang, '', 'b_play_open'), style: 'primary' }],
  [{ text: tr(lang, 'b_play_bot'), callback_data: 'm:auction' }],
]);
// помощь: команда — что делает; ниже раскрывающийся блок со словами вместо команд (короткие — с точкой)
const HELP = [['start'], ['play'], ['bet', ' 7500'], ['leave'], ['profile'], ['stats'], ['top'], ['bonus'], ['transfer', ' @nick 5000'], ['promo', ' CODE'],
  ['ref'], ['tasks'], ['shop'], ['report'], ['paysupport'], ['settings'], ['rules'], ['help']];
const ALIAS_OF = { start: 'menu' };
export function helpScreen(lang) {
  const L = (k) => tr(lang, k);
  const arg = (a) => (lang === 'ru' ? (a ?? '').replace('@nick', '@ник').replace('CODE', 'КОД') : a ?? '');
  const cmd = ([c, a]) => `/${c}${arg(a)}`;
  const words = (c) => aliasWords(ALIAS_OF[c] ?? c, lang);
  const withWords = HELP.filter(([c]) => words(c));
  const richHtml = `<h3>${L('h_title')}</h3>`
    + table([[L('h_cmd'), L('h_what')], ...HELP.map((h) => [`<code>${cmd(h)}</code>`, L('h_' + h[0])])], ['left', 'left'])
    + `<details><summary>${L('h_words')}</summary>`
    + table([[L('h_cmd'), L('h_word_col')], ...withWords.map(([c]) => [`/${c}`, esc(words(c))])], ['left', 'left'])
    + `<p>${L('h_dot')}</p></details>`;
  // запасной текст (если rich-сообщение не прошло): команды, слова — в раскрывающейся цитате
  const text = `<b>${L('h_title')}</b>\n<blockquote>` + HELP.map((h) => `${cmd(h)} — ${L('h_' + h[0]).replace(/ — .*$/, '')}`).join('\n') + '</blockquote>'
    + '<blockquote expandable>' + withWords.filter(([c]) => !['rules', 'help', 'paysupport', 'report', 'settings'].includes(c)).map(([c]) => `/${c}: ${esc(words(c))}`).join('\n') + '</blockquote>'
    + L('h_dot');
  return { banner: 'help', text, richHtml };
}
export const rulesScreen = (lang) => card('rules', lang, 'rules', { terms: termsUrl(lang), privacy: privacyUrl(lang) },
  [[{ text: tr(lang, 'b_terms'), url: termsUrl(lang) }, { text: tr(lang, 'b_privacy'), url: privacyUrl(lang) }]]);
export const supportScreen = (lang) => card('support', lang, 'support', {}, [[{ text: tr(lang, 'b_write'), callback_data: 'ask:support', style: 'primary' }]]);

// статистика — только игрок, подробно: аукционы, гараж (по редкостям), гонки, деньги и сделки, друзья, стаж
export async function statsScreen(db, uid, lang, { full = false, back = false } = {}) {
  const u = await getUser(db, uid);
  const { auction: A, garage: G, race: R, money: M, more: X } = await statsView(db, uid);
  const L = (k, v) => tr(lang, k, v);
  const rate = (w, n) => (n ? Math.round((w * 100) / n) + '%' : '—');
  const since = X.since ? new Date(X.since * 1000).toISOString().slice(0, 10).split('-').reverse().join('.') : '—';
  const rows = {
    auction: [['🔥', L('st_bids'), A.bids], ['🎯', L('st_played'), A.played], ['🏆', L('st_wins'), `${A.wins} · ${rate(A.wins, A.played)}`],
      ['💎', L('st_top_win'), A.top_win ? money(A.top_win) : '—'], ['🎁', L('st_opened'), A.opened]],
    garage: [['🚗', L('st_now'), `${G.owned}/${G.capacity}`], ['💰', L('st_value'), money(G.value)],
      ...['mystic', 'mythic', 'epic', 'rare', 'common'].filter((r) => G.rarities[r]).map((r) => [RARITY[r]?.icon ?? '', rarityName(lang, r), G.rarities[r]]),
      ['⭐️', L('st_best'), G.best ? esc(G.best.name) : '—'], ['📥', L('st_got'), G.got], ['💸', L('st_sold'), G.sold]],
    race: [['🏆', L('st_pvp_elo'), R.elo], ['🏁', L('st_pvp_races'), R.pvp_races], ['🥇', L('st_pvp_wins'), `${R.pvp_wins} · ${rate(R.pvp_wins, R.pvp_races)}`],
      ...(R.races ? [['🏁', L('st_races'), R.races], ['🥇', L('st_race_wins'), `${R.race_wins} · ${rate(R.race_wins, R.races)}`]] : [])],
    money: [['🪙', L('st_balance'), money(M.balance)], ['📈', L('st_earned'), money(M.earned)], ['🛒', L('st_spent'), money(M.spent)],
      ['✨', L('st_upgrades'), `${M.upgrades} · ${L('st_upg_won')} ${M.upgrades_won}`], ['🏪', L('st_market'), `${M.sales} / ${M.buys}`]],
    more: [['🏅', L('st_place'), '#' + X.place], ['🤝', L('st_refs'), X.referrals], ['📆', L('st_since'), since]],
  };
  // кратко — главное: деньги, гараж, ELO, победы в аукционах, место; кнопка «Подробнее» — все группы
  const brief = [['🪙', L('st_balance'), money(M.balance)], ['🚗', L('st_now'), `${G.owned}/${G.capacity} · ${money(G.value)}`], ['🏆', L('st_pvp_elo'), R.elo],
    ['🔥', L('st_wins'), `${A.wins} · ${rate(A.wins, A.played)}`], ['🏅', L('st_place'), '#' + X.place]];
  const groups = full ? [['st_g_auction', rows.auction], ['st_g_garage', rows.garage], ['st_g_race', rows.race], ['st_g_money', rows.money], ['st_g_more', rows.more]] : [[null, brief]];
  const t = (key, list) => table([...(key ? [[L(key), '']] : []), ...list.map(([i, k, v]) => [`${i} ${k}`, `<b>${v}</b>`])], ['left', 'right']);
  const title = L('b_stats').replace(/^\S+\s/, '');
  const richHtml = `<h3>📊 ${title} · ${nick(u)}</h3>` + groups.map(([k, l]) => t(k, l)).join('');
  // запасной текст (если rich-сообщение не прошло): те же группы цитатами
  const block = (key, list) => '<blockquote>' + (key ? `<b>${L(key)}</b>\n` : '') + list.map(([i, k, v]) => `${i} ${k}: <b>${v}</b>`).join('\n') + '</blockquote>';
  const text = `📊 <b>${title}</b>\n` + groups.map(([k, l]) => block(k, l)).join('');
  const sfx = back ? ':s' : '';
  return { banner: 'stats', text, richHtml, reply_markup: inline([[{ text: L(full ? 'b_st_less' : 'b_st_more'), callback_data: `sx:${full ? 'short' : 'full'}${sfx}` }]]) };
}

export async function groupsScreen(db, lang) {
  const rows = await db.all(`SELECT g.title, g.username FROM groups g WHERE g.is_active = 1 AND g.username IS NOT NULL
    ORDER BY (SELECT count(*) FROM rooms r WHERE r.scope = 'group' AND r.scope_id = g.chat_id) DESC LIMIT 5`).catch(() => []);
  const list = rows.length ? tr(lang, 'groups_list', { items: rows.map((g) => `· <a href="https://t.me/${encodeURIComponent(g.username)}">${esc(g.title || '@' + g.username)}</a>`).join('\n') }) : '';
  return card('groups', lang, 'groups', { list }, [[{ text: tr(lang, 'b_add_group'), url: `https://t.me/${BOT_USERNAME}?startgroup=play`, style: 'primary' }]]);
}

// ELO 1 на 1 — только чтение; кто ещё не играл — стартовые 1000
const pvpOf = async (db, uid) => (await db.get('SELECT elo FROM pvp_profile WHERE user_id = :u', { ':u': uid }).catch(() => null)) ?? { elo: 1000 };

export async function profileScreen(db, uid, lang) {
  const p = await profileView(db, uid);
  const pvp = await pvpOf(db, uid);
  const best = p.best ? tr(lang, 'profile_best', { icon: RARITY[p.best.rarity]?.icon ?? '', name: esc(p.best.name), price: money(p.best.price) }) : '';
  const rows = [];
  if (p.bonus.available) rows.push([{ text: tr(lang, 'b_bonus', { amount: money(p.bonus.amount) }), callback_data: 'bonus', style: 'success' }]);
  rows.push([app(lang, 'profile')]);
  return card('profile', lang, 'profile', {
    nick: nick(p.user), vip: p.user.is_vip ? ' 👑' : '', balance: money(p.balance), place: p.place,
    owned: p.garage.owned, cap: p.garage.capacity, value: money(p.garage.value), best, wins: p.stats.wins, opened: p.stats.containers_opened,
    elo: pvp.elo,
  }, rows);
}

export async function topScreen(db, lang, kind = 'worth') {
  // старые кнопки balance/garage из прежних сообщений открывают «Состояние»
  const k = ['worth', 'elo', 'wins'].includes(kind) ? kind : 'worth';
  const val = (u) => (k === 'worth' ? money(u.value) : u.value);
  const list = await topView(db, k);
  const medal = (i) => ['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`;
  const lines = list.slice(0, 10).map((u, i) => `${medal(i)} ${nick(u)}${u.is_vip ? ' 👑' : ''} · <b>${val(u)}</b>`);
  const tab = (t) => ({ text: tr(lang, 'b_t_' + t), callback_data: 'top:' + t, ...(t === k ? { style: 'primary' } : {}) });
  // в rich-карточке — таблица: место, игрок (имя ссылкой), значение
  const rows = list.slice(0, 10).map((u, i) => [medal(i), `${nick(u)}${u.is_vip ? ' 👑' : ''}`, `<b>${val(u)}</b>`]);
  const richHtml = `<h3>${tr(lang, 'top_' + k).replace(/<\/?b>/g, '')}</h3>` + (rows.length ? table([['#', tr(lang, 'rr_top_player'), tr(lang, 'rr_top_value')], ...rows], ['center', 'left', 'right']) : `<p>${tr(lang, 'top_empty')}</p>`);
  return {
    banner: 'top', richHtml,
    text: tr(lang, 'top_' + k) + '\n<blockquote>' + (lines.join('\n') || tr(lang, 'top_empty')) + '</blockquote>',
    reply_markup: { inline_keyboard: [[tab('worth'), tab('elo'), tab('wins')], [app(lang, 'top')]] },
  };
}

export async function refScreen(db, uid, lang) {
  const st = await settings(db);
  const u = await getUser(db, uid);
  const link = `https://t.me/${BOT_USERNAME}?start=ref_${uid}`;
  return card('ref', lang, 'ref', { inviter: money(st.ref_inviter), invited: money(st.ref_invited), first: money(st.ref_first_purchase), every: st.ref_epic_every, count: u.referrals_count, link },
    [[{ text: tr(lang, 'b_share'), url: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(tr(lang, 'share_text'))}`, style: 'primary' }]]);
}

// задания: список с наградами, под карточкой — ссылка задания и «Проверить» (для друзей — «Поделиться»)
const TASK_ICON = { channel: '📣', bot: '🤖', link: '🔗', refs: '👥' };
export async function tasksScreen(db, uid, lang) {
  const v = await tasksView(db, uid);
  const title = (t) => esc(lang === 'en' && t.title_en ? t.title_en : t.title);
  const open = v.items.filter((t) => !t.done && !t.full);
  const list = v.items.length ? v.items.map((t) => tr(lang, 'task_line', { icon: TASK_ICON[t.kind], title: title(t), reward: money(t.reward),
    state: t.done ? ' ✅' : t.kind === 'refs' ? ` · ${Math.min(v.refs, t.target)}/${t.target}` : '' })).join('\n') : tr(lang, 'tasks_empty');
  const link = `https://t.me/${BOT_USERNAME}?start=ref_${uid}`;
  const rows = open.slice(0, 8).map((t) => [
    t.kind === 'refs'
      ? { text: tr(lang, 'b_share'), url: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(tr(lang, 'share_text'))}` }
      : { text: `${TASK_ICON[t.kind]} ${lang === 'en' && t.title_en ? t.title_en : t.title}`.slice(0, 60), url: t.url },
    { text: tr(lang, 'b_task_check', { reward: money(t.reward) }), callback_data: `tk:${t.id}`, style: 'primary' },
  ]);
  return card('ref', lang, 'tasks', { list, earned: v.earned ? tr(lang, 'tasks_earned', { m: money(v.earned) }) : '' }, rows);
}

// карточка → параметры sendPhoto (клавиатура — у меню и настроек, кнопки действий — у остальных)
export const widgetParams = (screen, lang) => ({
  photo: bannerUrl(screen.banner ?? 'menu', lang), caption: screen.text, parse_mode: 'HTML',
  ...(screen.keyboard || screen.reply_markup ? { reply_markup: screen.keyboard ?? screen.reply_markup } : {}),
});
