// Прогон сценария бота локально: поддельный Telegram API записывает вызовы, обработчики — настоящие.
import http from 'node:http';
const calls = []; let mid = 1000;
const srv = http.createServer(async (req, res) => {
  let body = ''; for await (const c of req) body += c;
  const method = req.url.split('/').pop();
  let p = {}; try { p = JSON.parse(body); } catch { p = { raw: body.slice(0, 80) }; }
  calls.push([method, p]);
  const msg = { message_id: ++mid, chat: { id: p.chat_id, type: 'private' }, date: 0, ...(method === 'sendPhoto' ? { photo: [{ file_id: 'F' + mid }] } : {}), text: p.text };
  const result = /^(send|edit)/.test(method) ? msg : method === 'getChatMember' ? { status: 'member' } : true;
  res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: true, result }));
}).listen(8111);
await new Promise((r) => setTimeout(r, 200));
const { default: onMessage } = await import('../tgcloud/handlers/message.js');
const { default: onCb } = await import('../tgcloud/handlers/callback_query.js');
const { db } = await import('sdk');
const { migrate } = await import('../tgcloud/lib/engine.js');
await migrate(db);
const from = { id: 4242, is_bot: false, first_name: 'Tester', username: 'tester', language_code: 'ru' };
const chat = { id: 4242, type: 'private' };
let n = 1;
const say = async (text, extra = {}) => { calls.length = 0; const t = Date.now(); try { await onMessage({ message_id: ++n, date: 0, chat, from, text, ...extra }); } catch (e) { console.log('  ✗', text, e.description ?? e.message); } return report('msg ' + text, t); };
const tap = async (data, message = { message_id: mid, chat, photo: [{}] }) => { calls.length = 0; const t = Date.now(); try { await onCb({ id: 'q' + ++n, from, data, message }); } catch (e) { console.log('  ✗', data, e.description ?? e.message); } return report('cb ' + data, t); };
function report(what, t) {
  const sum = calls.filter(([m]) => m !== 'answerCallbackQuery').map(([m, p]) => m + (p.caption ? ':' + p.caption.replace(/<[^>]+>/g, '').slice(0, 28).replace(/\n/g, ' ') : p.text ? ':' + String(p.text).replace(/<[^>]+>/g, '').slice(0, 28).replace(/\n/g, ' ') : p.message_id ? '#' + p.message_id : ''));
  const kb = calls.find(([, p]) => p.reply_markup?.keyboard)?.[1].reply_markup.keyboard.flat().map((b) => b.text).join('|');
  console.log(`${what.padEnd(22)} ${Date.now() - t}ms  ${sum.join(' , ')}${kb ? '  KB[' + kb + ']' : ''}`);
  return calls.slice();
}
await say('/start');
await tap('lang:ru');
await tap('consent');
for (const t of ['Топ', 'Профиль', 'Рефералы', 'Настройки', 'Как играть?', 'Промокод', 'Помощь', 'Правила', 'Статистика', 'Группы', 'Поддержка', 'Язык: Русский']) await say(t);
for (const t of ['How to play?', 'Language: English', 'Back', 'Auction', 'Top', 'Profile', 'Referral', 'Settings']) await say(t);
await tap('top:wins'); await tap('ask:support'); await tap('bonus');
await say('PROMO1', { reply_to_message: { from: { is_bot: true }, text: '🎫 Send the promo code in reply to this message:' } });
await say('не открывается гараж', { reply_to_message: { from: { is_bot: true }, text: '💬 Describe your problem or idea in one message:' } });
srv.close(); process.exit(0);
