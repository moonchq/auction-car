// lib/richui.js — карточки бота как Rich Messages (Bot API 10.1+): картинка, заголовок, таблицы, цитаты, раскрывающиеся
// блоки и подвал. Отправка — sendRichMessage, перерисовка — editMessageText с rich_message. Если Telegram rich-сообщение
// не принял, вызывающий код отправляет прежнюю карточку (фото с подписью или текст) — игра не ломается.
import { tr, rarityName, nameL } from './bot_i18n.js';
import { money, esc, nick, RARITY, carNo } from './views.js';

const isUrl = (s) => typeof s === 'string' && /^https?:\/\//.test(s);
const img = (url) => (isUrl(url) ? `<img src="${esc(url)}"/>` : '');

// Текст карточки (Telegram HTML с переносами строк) → rich HTML: первая строка — заголовок, цитаты — цитаты,
// абзацы — <p>, курсивная строка-подсказка — подвал. Встроенная разметка (<b>, <a>, <code>, <tg-emoji>) не меняется.
export function toRich(text) {
  const parts = String(text ?? '').split(/(<blockquote(?: expandable)?>[\s\S]*?<\/blockquote>)/);
  const out = [];
  let first = true;
  for (const part of parts) {
    if (!part.trim()) continue;
    if (part.startsWith('<blockquote')) { out.push(part.replace(/\n/g, '<br>')); first = false; continue; }
    for (const para of part.trim().split(/\n{2,}/)) {
      let lines = para.split('\n').filter((l) => l.trim());
      if (!lines.length) continue;
      if (first) { out.push(`<h3>${lines[0].replace(/<\/?b>/g, '')}</h3>`); lines = lines.slice(1); first = false; if (!lines.length) continue; }
      const body = lines.join('<br>');
      out.push(/^<i>[\s\S]*<\/i>$/.test(body) ? `<footer>${body.replace(/<\/?i>/g, '')}</footer>` : `<p>${body}</p>`);
    }
  }
  return out.join('');
}

// карточка раздела: баннер + своя rich-разметка экрана (если есть) или текст, переведённый в rich
export const cardHtml = (screen, bannerUrl) => img(bannerUrl) + (screen.richHtml ?? toRich(screen.text));

// таблица: rows — массив строк, первая — заголовок; align — выравнивание колонок
export function table(rows, align = []) {
  const cell = (tag, v, i) => `<${tag}${align[i] ? ` align="${align[i]}"` : ''}>${v}</${tag}>`;
  return '<table bordered striped compact>' + rows.map((r, ri) => '<tr>' + r.map((v, i) => cell(ri === 0 ? 'th' : 'td', v, i)).join('') + '</tr>').join('') + '</table>';
}

const pct = (pm, lang) => { const v = (Number(pm) || 0) / 10; const s = Number.isInteger(v) ? String(v) : v.toFixed(1); return (lang === 'ru' ? s.replace('.', ',') : s) + '%'; };
const ICON = { common: '🩶', rare: '💙', epic: '💜', mythic: '💛', mystic: '❤️‍🔥' };

// ---------- комната аукциона ----------
export function roomRich(v, { group = false, lang = 'en', imageUrl = null } = {}) {
  const L = (k, x) => tr(lang, k, x);
  const a = v.auction;
  let h = img(imageUrl) + `<h3>🔥 ${L('rr_title', { n: v.number })}</h3>`;
  if (!a) return h + `<p>👥 ${v.count}/${v.max} · ${L('rr_wait')}</p>`;
  const c = a.container;
  h += `<p>👥 ${v.count}/${v.max} · 🎁 <b>${esc(nameL(lang, c.name))}</b></p>`;
  if (a.status === 'active') {
    const rows = [[L('rr_rarity'), L('rr_chance')], ...['common', 'rare', 'epic', 'mythic', 'mystic'].filter((r) => a.chances[r] > 0)
      .map((r) => [`${ICON[r]} ${rarityName(lang, r)}`, `<b>${pct(a.chances[r], lang)}</b>`])];
    h += table(rows, ['left', 'right']);
    h += '<blockquote>' + (a.leader
      ? [L('rr_bid', { m: money(a.current) }), L('rr_leader', { nick: nick(a.leader) }), L('rr_left', { s: a.left }), L('rr_next', { m: money(a.min_bid) })]
      : [L('rr_start', { m: money(a.current) }), L('rr_first'), L('rr_left', { s: a.left })]).join('<br>') + '</blockquote>';
    if (a.bids.length > 1) h += `<details><summary>${L('rr_bids', { n: a.bids_count ?? a.bids.length })}</summary><ul>${a.bids.slice(0, 6).map((b) => `<li>${nick(b)} — <b>${money(b.amount)}</b></li>`).join('')}</ul></details>`;
    h += `<footer>${group ? L('rr_hint_group') : L('rr_hint', { k: v.kick_after })}</footer>`;
    return h;
  }
  if (a.car) {
    const r = RARITY[a.car.rarity] ?? RARITY.common;
    h += '<blockquote>' + (a.status === 'won'
      ? [L('rr_sold', { nick: nick(a.leader), m: money(a.current) }), `${r.icon} <b>${esc(a.car.name)}</b>`, L('rr_value', { rarity: rarityName(lang, a.car.rarity), m: money(a.car.price) })]
      : [L('rr_nobids'), `${r.icon} <b>${esc(a.car.name)}</b>`, L('rr_value', { rarity: rarityName(lang, a.car.rarity), m: money(a.car.price) })]).join('<br>') + '</blockquote>';
  } else h += `<blockquote>${a.status === 'no_bids' ? L('rr_nobids') : L('room_cancel').replace(/<[^>]+>/g, '')}</blockquote>`;
  h += `<p>${v.status === 'open' ? L('room_next', { s: Math.max(0, v.next_at - v.now) }) : L('room_closed')}</p>`;
  return h;
}

// ---------- карточка машины ----------
export function carRich(c, { lang = 'en', imageUrl = null, title = '', sale = null, autoSold = null } = {}) {
  const L = (k, x) => tr(lang, k, x);
  const r = RARITY[c.rarity] ?? RARITY.common;
  let h = img(imageUrl);
  if (title) h += `<h3>${title}</h3>`;
  h += `<h4>${r.icon} ${esc(c.name)} · ${carNo(c)}${c.exclusive ? L('car_exclusive') : ''}</h4>`;
  h += `<p><i>${rarityName(lang, c.rarity)}${c.country ? ' · ' + esc(nameL(lang, c.country)) : ''}</i></p>`;
  h += table([[L('rr_spec'), ''], [L('rr_speed'), `${c.max_speed} ${lang === 'ru' ? 'км/ч' : 'km/h'}`], [L('rr_accel'), `${(c.accel_x100 / 100).toFixed(1)} ${lang === 'ru' ? 'с' : 's'}`],
    [L('rr_power'), `${c.power} ${lang === 'ru' ? 'л.с.' : 'hp'}`], [L('rr_handling'), String(c.handling)], [L('rr_reliability'), String(c.reliability)]], ['left', 'right']);
  h += `<blockquote>${L('car_price', { m: money(c.price) })}`;
  if (autoSold != null) h += '<br>' + L('car_autosold', { m: money(autoSold) });
  else if (sale) h += '<br>' + L('car_sale', { k: L(sale.quick ? 'car_quick' : 'car_state'), m: money(sale.amount), fee: sale.rate / 100 });
  return h + '</blockquote>';
}
