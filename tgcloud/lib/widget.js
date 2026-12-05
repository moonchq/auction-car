// lib/widget.js — карточки разделов в чате с ботом. Клавиатура меню привязана к сообщению меню (или настроек) —
// оно остаётся в чате, пока не придёт новое с клавиатурой (удалишь его — клавиатура пропадёт). Карточка раздела —
// одна: новая отправляется сразу, прошлая и нажатие кнопки убираются после неё (пустого экрана нет).
// Баннер загружается в Telegram один раз, дальше — по file_id (banner_files): карточка приходит мгновенно.
import { widgetParams, bannerUrl } from './botui.js';
import { cardHtml } from './richui.js';

const fileKey = (screen, lang) => `${screen.banner ?? 'menu'}-${lang === 'ru' ? 'ru' : 'en'}`;

export async function showWidget(db, api, chatId, screen, lang, { remove = [] } = {}) {
  const prev = await db.get('SELECT message_id, kb_message_id FROM bot_widgets WHERE chat_id = :c', { ':c': chatId }).catch(() => null);
  const key = fileKey(screen, lang);
  const cached = await db.get('SELECT file_id FROM banner_files WHERE key = :k', { ':k': key }).catch(() => null);
  const params = widgetParams(screen, lang);
  let m = null;
  // основной вид — Rich Message (картинка, заголовок, таблицы, цитаты); не принял Telegram — прежняя карточка с фото
  const rm = screen.keyboard ?? screen.reply_markup;
  try {
    m = await api.sendRichMessage({ chat_id: chatId, rich_message: { html: cardHtml(screen, bannerUrl(screen.banner ?? 'menu', lang)) }, ...(rm ? { reply_markup: rm } : {}) });
  } catch (e) { console.warn('widget rich', String(e?.description ?? e?.message ?? e)); m = null; }
  // запасной вид: фото с подписью — только у меню, остальные — текстом
  if (!m && screen.photo) for (const photo of cached ? [cached.file_id, params.photo] : [params.photo]) {
    try { m = await api.sendPhoto({ chat_id: chatId, ...params, photo }); break; }
    catch (e) { console.warn('widget photo', String(e?.description ?? e?.message ?? e)); }
  }
  if (m?.photo?.length && !cached) {
    await db.run(`INSERT INTO banner_files (key, file_id, updated_at) VALUES (:k, :f, (SELECT now FROM v_now))
      ON CONFLICT (key) DO UPDATE SET file_id = excluded.file_id, updated_at = excluded.updated_at`, { ':k': key, ':f': m.photo[m.photo.length - 1].file_id }).catch(() => {});
  }
  if (!m) {
    m = await api.sendMessage({ chat_id: chatId, text: screen.text, parse_mode: 'HTML', ...(rm ? { reply_markup: rm } : {}) });
  }
  const withKb = !!screen.keyboard?.keyboard;
  const kbId = withKb ? m?.message_id : prev?.kb_message_id ?? null;
  if (m?.message_id) {
    await db.run(`INSERT INTO bot_widgets (chat_id, message_id, kb_message_id, updated_at) VALUES (:c, :m, :k, (SELECT now FROM v_now))
      ON CONFLICT (chat_id) DO UPDATE SET message_id = excluded.message_id, kb_message_id = excluded.kb_message_id, updated_at = excluded.updated_at`,
    { ':c': chatId, ':m': m.message_id, ':k': kbId }).catch(() => {});
  }
  // прошлая карточка уходит, но не сообщение с действующей клавиатурой; старое с клавиатурой — когда пришло новое
  const gone = [...remove, prev?.message_id, withKb ? prev?.kb_message_id : null].filter((x) => x && x !== m?.message_id && x !== kbId);
  await Promise.all(gone.map((id) => api.deleteMessage({ chat_id: chatId, message_id: id }).catch(() => {})));
  return m;
}

// журнал обработки: что нажали, за сколько ответили, ошибка (последние записи смотрит оператор: ops bot_log)
export async function logBot(db, row) {
  await db.run(`INSERT INTO bot_log (user_id, kind, what, ms, error, created_at) VALUES (:u, :k, :w, :ms, :e, (SELECT now FROM v_now))`,
    { ':u': row.user ?? null, ':k': row.kind, ':w': String(row.what ?? '').slice(0, 100), ':ms': row.ms ?? null, ':e': row.error ? String(row.error).slice(0, 500) : null }).catch(() => {});
}

// ---------- запросы ответа (промокод, поддержка, оплата) ----------
// Раньше — force_reply, но он прячет клавиатуру меню. Теперь бот помнит, что ждёт ответ (10 минут), а у запроса
// кнопка «Отмена»; кнопка меню или команда запрос снимает.
const PROMPT_TTL_S = 600;
export async function askPrompt(db, api, chatId, kind, text, cancelText) {
  await clearPrompt(db, api, chatId);
  const m = await api.sendMessage({ chat_id: chatId, text, parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: cancelText, callback_data: 'cancel' }]] } });
  await db.run(`INSERT INTO bot_prompts (chat_id, kind, message_id, created_at) VALUES (:c, :k, :m, (SELECT now FROM v_now))
    ON CONFLICT (chat_id) DO UPDATE SET kind = excluded.kind, message_id = excluded.message_id, created_at = excluded.created_at`,
  { ':c': chatId, ':k': kind, ':m': m?.message_id ?? null }).catch(() => {});
  return m;
}
// ждёт ли бот ответ в этом чате; запрос снимается (и его сообщение убирается)
export async function takePrompt(db, api, chatId) {
  const p = await db.get(`SELECT kind, message_id FROM bot_prompts WHERE chat_id = :c AND created_at >= (SELECT now FROM v_now) - ${PROMPT_TTL_S}`, { ':c': chatId }).catch(() => null);
  await clearPrompt(db, api, chatId);
  return p?.kind ?? null;
}
export async function clearPrompt(db, api, chatId) {
  const p = await db.get('SELECT message_id FROM bot_prompts WHERE chat_id = :c', { ':c': chatId }).catch(() => null);
  if (!p) return;
  await db.run('DELETE FROM bot_prompts WHERE chat_id = :c', { ':c': chatId }).catch(() => {});
  if (p.message_id) await api.deleteMessage({ chat_id: chatId, message_id: p.message_id }).catch(() => {});
}
