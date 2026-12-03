// lib/tgout.js — оформление исходящих сообщений бота.
// Каждый эмодзи в тексте заменяется анимированной премиум-версией (<tg-emoji>), у кнопок эмодзи из начала
// подписи становится иконкой кнопки (icon_custom_emoji_id, Bot API 9.4). Если премиум-эмодзи нельзя показать,
// Telegram выводит обычный эмодзи — текст не ломается. Ссылки в тексте без предпросмотра.
import { PREMIUM } from './premium_emoji.js';

const KEYS = Object.keys(PREMIUM).sort((a, b) => b.length - a.length);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const RE = new RegExp(KEYS.map(esc).join('|'), 'gu');
const START = new RegExp('^(' + KEYS.map(esc).join('|') + ')\\s*', 'u');

// HTML: заменяем только в тексте (не внутри тегов и не внутри уже готовых <tg-emoji>)
export function pe(html) {
  if (!html) return html;
  const parts = String(html).split(/(<tg-emoji[^>]*>[\s\S]*?<\/tg-emoji>|<[^>]+>)/);
  return parts.map((p, i) => (i % 2 ? p : p.replace(RE, (e) => `<tg-emoji emoji-id="${PREMIUM[e]}">${e}</tg-emoji>`))).join('');
}

// эмодзи в начале подписи кнопки → иконка кнопки
export function btn(b) {
  if (!b || typeof b.text !== 'string' || b.icon_custom_emoji_id) return b;
  const m = START.exec(b.text);
  if (!m || !b.text.slice(m[0].length).trim()) return b;
  return { ...b, text: b.text.slice(m[0].length), icon_custom_emoji_id: PREMIUM[m[1]] };
}
export function kb(markup) {
  if (!markup) return markup;
  if (markup.inline_keyboard) return { ...markup, inline_keyboard: markup.inline_keyboard.map((r) => r.map(btn)) };
  if (markup.keyboard) return { ...markup, keyboard: markup.keyboard.map((r) => r.map(btn)) };
  return markup;
}

const NO_PREVIEW = { is_disabled: true };
export function prep(method, p) {
  if (!p || typeof p !== 'object') return p;
  const html = p.parse_mode === 'HTML';
  const out = { ...p };
  if (html && typeof out.text === 'string') out.text = pe(out.text);
  if (html && typeof out.caption === 'string') out.caption = pe(out.caption);
  if (out.media && out.media.parse_mode === 'HTML' && typeof out.media.caption === 'string') out.media = { ...out.media, caption: pe(out.media.caption) };
  if (out.rich_message?.html) out.rich_message = { ...out.rich_message, html: pe(out.rich_message.html) };
  if (out.reply_markup) out.reply_markup = kb(out.reply_markup);
  if ((method === 'sendMessage' || method === 'editMessageText') && !out.link_preview_options && !out.rich_message) out.link_preview_options = NO_PREVIEW;
  return out;
}

const METHODS = new Set(['sendRichMessage', 'sendMessage', 'editMessageText', 'editMessageCaption', 'editMessageMedia', 'editMessageReplyMarkup', 'sendPhoto', 'sendAnimation', 'sendVideo', 'sendInvoice']);
// обёртка над api платформы: те же методы, но с оформлением
export function wrapApi(api) {
  return new Proxy(api, {
    get(target, name) {
      const f = target[name];
      if (typeof f !== 'function' || !METHODS.has(name)) return typeof f === 'function' ? f.bind(target) : f;
      return (p, ...rest) => f.call(target, prep(name, p), ...rest);
    },
  });
}
