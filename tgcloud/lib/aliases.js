// lib/aliases.js — команды словом, без «/»: полные и короткие, на русском и английском (регистр не важен).
// «топ», «t», «ставка 7500», «с 7500», «перевод @alex 5000», «промо CODE» — то же, что /top, /bet 7500 и т. д.
// В личке — все; в группе — только аукционные (войти, ставка, выйти), чтобы бот не отвечал на обычную переписку.
// args: 'none' — только само слово; 'opt' — с текстом после слова или без; 'need' — только с текстом после слова.
export const ALIASES = [
  { cmd: 'menu', args: 'none', en: ['menu', 'm', 'start'], ru: ['меню', 'м', 'старт'] },
  { cmd: 'play', args: 'none', group: true, en: ['play', 'auction', 'auc', 'a'], ru: ['играть', 'аукцион', 'аук', 'а'] },
  { cmd: 'bet', args: 'need', group: true, en: ['bet', 'b'], ru: ['ставка', 'ст', 'с'] },
  { cmd: 'leave', args: 'none', group: true, en: ['leave', 'exit', 'l'], ru: ['выйти', 'выход', 'в'] },
  { cmd: 'profile', args: 'none', en: ['profile', 'me', 'p'], ru: ['профиль', 'я', 'п'] },
  { cmd: 'top', args: 'none', en: ['top', 'leaders', 't'], ru: ['топ', 'лидеры', 'т'] },
  { cmd: 'bonus', args: 'none', en: ['bonus', 'bn'], ru: ['бонус', 'бн'] },
  { cmd: 'stats', args: 'none', en: ['stats', 'statistics', 'st'], ru: ['статистика', 'стат'] },
  { cmd: 'ref', args: 'none', en: ['referral', 'invite', 'ref'], ru: ['рефералы', 'пригласить', 'реф'] },
  { cmd: 'tasks', args: 'none', en: ['tasks', 'quests', 'tk'], ru: ['задания', 'задачи', 'зад'] },
  { cmd: 'garage', args: 'none', en: ['garage', 'g'], ru: ['гараж', 'г'] },
  { cmd: 'shop', args: 'none', en: ['shop', 'store'], ru: ['магазин', 'маг'] },
  { cmd: 'promo', args: 'opt', en: ['promo', 'code'], ru: ['промокод', 'промо', 'код'] },
  { cmd: 'transfer', args: 'opt', en: ['transfer', 'send', 'tr'], ru: ['перевод', 'перевести', 'пер'] },
  { cmd: 'report', args: 'opt', en: ['report', 'bug', 'rep'], ru: ['репорт', 'жалоба', 'баг'] },
  { cmd: 'paysupport', args: 'opt', en: ['paysupport', 'pay'], ru: ['оплата', 'платеж', 'платёж'] },
  { cmd: 'settings', args: 'none', en: ['settings', 'set'], ru: ['настройки', 'настр'] },
  { cmd: 'help', args: 'none', en: ['help', 'commands', 'h'], ru: ['помощь', 'команды', 'хелп'] },
  { cmd: 'broadcast', args: 'none', admin: true, en: ['broadcast', 'bc'], ru: ['рассылка'] },
  { cmd: 'rules', args: 'none', en: ['rules'], ru: ['правила'] },
];

const INDEX = new Map();
for (const a of ALIASES) for (const w of [...a.en, ...a.ru]) {
  if (INDEX.has(w)) throw new Error('alias twice: ' + w);
  INDEX.set(w, a);
}

// текст → { cmd, args } или null
export function parseAlias(text, { group = false, admin = false } = {}) {
  const m = /^(\S+)(?:\s+([\s\S]+))?$/.exec(String(text ?? '').trim());
  if (!m) return null;
  const a = INDEX.get(m[1].toLowerCase());
  if (!a || (group && !a.group) || (a.admin && !admin)) return null;
  const args = (m[2] ?? '').trim();
  if ((a.args === 'none' && args) || (a.args === 'need' && !args)) return null;
  if (a.cmd === 'bet' && !/^\$?[\d\s]+$/.test(args)) return null;
  return { cmd: a.cmd, args };
}
