// lib/aliases.js — команды словом, без «/», на русском и английском (регистр не важен).
// Полные слова работают как есть и с точкой: «топ», «.топ», «ставка 7500». Короткие — только с точкой: «.т», «.с 7500», «.п».
// В личке — все; в группе — только аукцион (войти, ставка, выйти) и перевод, чтобы бот не отвечал на обычную переписку.
// args: 'none' — только само слово; 'opt' — с текстом после слова или без; 'need' — только с текстом после слова.
// Порядок и cmd — как в помощи (/help): у каждой команды сначала «/команда», затем слова.
export const ALIASES = [
  { cmd: 'menu', slash: 'start', args: 'none', en: ['menu', 'start'], ru: ['меню', 'старт'], short: ['m', 'м'] },
  { cmd: 'play', slash: 'play', args: 'none', group: true, en: ['play', 'auction'], ru: ['играть', 'аукцион'], short: ['a', 'auc', 'а', 'аук'] },
  { cmd: 'bet', slash: 'bet', args: 'need', group: true, en: ['bet'], ru: ['ставка'], short: ['b', 'с', 'ст'] },
  { cmd: 'leave', slash: 'leave', args: 'none', group: true, en: ['leave', 'exit'], ru: ['выйти', 'выход'], short: ['l', 'в'] },
  { cmd: 'profile', slash: 'profile', args: 'none', en: ['profile'], ru: ['профиль'], short: ['p', 'me', 'п', 'я'] },
  { cmd: 'stats', slash: 'stats', args: 'none', en: ['stats', 'statistics'], ru: ['статистика'], short: ['st', 'стат'] },
  { cmd: 'top', slash: 'top', args: 'none', en: ['top', 'leaders'], ru: ['топ', 'лидеры'], short: ['t', 'т'] },
  { cmd: 'bonus', slash: 'bonus', args: 'none', en: ['bonus'], ru: ['бонус'], short: ['bn', 'бн'] },
  { cmd: 'transfer', slash: 'transfer', args: 'opt', group: true, en: ['transfer', 'send'], ru: ['перевод', 'перевести'], short: ['tr', 'пер'] },
  { cmd: 'promo', slash: 'promo', args: 'opt', en: ['promo', 'code'], ru: ['промокод', 'промо', 'код'], short: [] },
  { cmd: 'ref', slash: 'ref', args: 'none', en: ['referral', 'invite'], ru: ['рефералы', 'пригласить'], short: ['ref', 'реф'] },
  { cmd: 'tasks', slash: 'tasks', args: 'none', en: ['tasks', 'quests'], ru: ['задания', 'задачи'], short: ['tk', 'зад'] },
  { cmd: 'shop', slash: 'shop', args: 'none', en: ['shop', 'store'], ru: ['магазин'], short: ['маг'] },
  { cmd: 'report', slash: 'report', args: 'opt', en: ['report', 'bug'], ru: ['репорт', 'жалоба', 'баг'], short: ['rep'] },
  { cmd: 'paysupport', slash: 'paysupport', args: 'opt', en: ['paysupport'], ru: ['оплата', 'платеж', 'платёж'], short: ['pay'] },
  { cmd: 'settings', slash: 'settings', args: 'none', en: ['settings'], ru: ['настройки'], short: ['set', 'настр'] },
  { cmd: 'rules', slash: 'rules', args: 'none', en: ['rules'], ru: ['правила'], short: [] },
  { cmd: 'help', slash: 'help', args: 'none', en: ['help', 'commands'], ru: ['помощь', 'команды'], short: ['h', 'хелп'] },
  { cmd: 'broadcast', slash: 'broadcast', args: 'none', admin: true, en: ['broadcast'], ru: ['рассылка'], short: ['bc'] },
];

const FULL = new Map(), SHORT = new Map();
for (const a of ALIASES) {
  for (const w of [...a.en, ...a.ru]) { if (FULL.has(w) || SHORT.has(w)) throw new Error('alias twice: ' + w); FULL.set(w, a); }
  for (const w of a.short) { if (FULL.has(w) || SHORT.has(w)) throw new Error('alias twice: ' + w); SHORT.set(w, a); }
}

// текст → { cmd, args } или null
export function parseAlias(text, { group = false, admin = false } = {}) {
  const m = /^(\.?)(\S+)(?:\s+([\s\S]+))?$/.exec(String(text ?? '').trim());
  if (!m) return null;
  const w = m[2].toLowerCase();
  const a = FULL.get(w) ?? (m[1] ? SHORT.get(w) : null);
  if (!a || (group && !a.group) || (a.admin && !admin)) return null;
  const args = (m[3] ?? '').trim();
  if ((a.args === 'none' && args) || (a.args === 'need' && !args)) return null;
  if (a.cmd === 'bet' && !/^\$?[\d\s]+$/.test(args)) return null;
  if (a.cmd === 'transfer' && group && !/^(@\S+\s+)?\$?[\d\s]+$/.test(args)) return null;
  return { cmd: a.cmd, args };
}

// слова команды для помощи: полные и короткие (с точкой)
export const aliasWords = (cmd, lang) => {
  const a = ALIASES.find((x) => x.cmd === cmd);
  if (!a) return '';
  const full = lang === 'ru' ? a.ru : a.en;
  const short = a.short.filter((s) => (lang === 'ru') !== /^[a-z]/.test(s));
  return [...full, ...short.map((s) => '.' + s)].join(', ');
};
