// lib/widget.js — карточки разделов в чате с ботом. В чате живёт одна карточка: при открытии нового раздела
// прошлая удаляется (bot_widgets), чтобы переписка не разрасталась. Нажатие кнопки клавиатуры тоже убирается.
import { widgetParams } from './botui.js';

export async function showWidget(db, api, chatId, screen, lang) {
  const prev = await db.get('SELECT message_id FROM bot_widgets WHERE chat_id = :c', { ':c': chatId }).catch(() => null);
  if (prev) await api.deleteMessage({ chat_id: chatId, message_id: prev.message_id }).catch(() => {});
  let m;
  try { m = await api.sendPhoto({ chat_id: chatId, ...widgetParams(screen, lang) }); }
  catch (e) {
    console.warn('widget photo', String(e?.description ?? e?.message ?? e));
    const rm = screen.keyboard ?? screen.reply_markup;
    m = await api.sendMessage({ chat_id: chatId, text: screen.text, parse_mode: 'HTML', ...(rm ? { reply_markup: rm } : {}) });
  }
  await db.run(`INSERT INTO bot_widgets (chat_id, message_id, updated_at) VALUES (:c, :m, (SELECT now FROM v_now))
    ON CONFLICT (chat_id) DO UPDATE SET message_id = excluded.message_id, updated_at = excluded.updated_at`, { ':c': chatId, ':m': m.message_id }).catch(() => {});
  return m;
}
