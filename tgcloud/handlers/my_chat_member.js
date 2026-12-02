// handlers/my_chat_member.js — бота добавили в группу или удалили из неё.
// Язык бота в группе — язык того, кто добавил (потом админы меняют командой /lang).
import { api as rawApi, db } from 'sdk';
import { tr, langOf } from '../lib/bot_i18n.js';
import { wrapApi } from '../lib/tgout.js';

const api = wrapApi(rawApi);

export default async function (u) {
  const chat = u.chat;
  if (!chat || (chat.type !== 'group' && chat.type !== 'supergroup')) return;
  const status = u.new_chat_member?.status;
  if (['member', 'administrator'].includes(status)) {
    const lang = u.from?.id ? await langOf(db, Number(u.from.id)) : 'en';
    await db.run(
      `INSERT INTO groups (chat_id, title, username, created_at, lang) VALUES (:c, :t, :u, (SELECT now FROM v_now), :l)
       ON CONFLICT (chat_id) DO UPDATE SET title = excluded.title, is_active = 1`,
      { ':c': chat.id, ':t': chat.title ?? null, ':u': chat.username ?? null, ':l': lang });
    await api.sendMessage({ chat_id: chat.id, parse_mode: 'HTML', text: tr(lang, 'group_added') }).catch(() => {});
  } else if (['left', 'kicked'].includes(status)) {
    await db.run('UPDATE groups SET is_active = 0 WHERE chat_id = :c', { ':c': chat.id });
    await db.run(`UPDATE rooms SET stop_requested = 1 WHERE scope = 'group' AND scope_id = :c AND status = 'open'`, { ':c': chat.id });
    await db.run('UPDATE room_msgs SET active = 0 WHERE chat_id = :c', { ':c': chat.id });
  }
}
