// Синхронизация бота и Mini App: живые сообщения комнат (с картинками) и уведомления.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, setClock } from './db-shim.js';
import * as E from '../tgcloud/lib/engine.js';
import { postRoom, refreshMessages, deliverOutbox, sync, b64 } from '../tgcloud/lib/live.js';
import { roomView, roomText } from '../tgcloud/lib/views.js';

let db, clock = 0, seq = 0, api, sent, edits;
const tick = async (s) => { clock += s; await setClock(db, clock); };
class InputFile { constructor(b, n) { this.b = b; this.n = n; } }
const textOf = (p) => p.text ?? p.caption ?? p.media?.caption ?? '';

beforeEach(async () => {
  db = makeDb(); clock = 0; seq = 0; sent = []; edits = [];
  E.dropSettingsCache();
  await E.migrate(db);
  for (const n of [2, 3]) await E.ensureUser(db, { id: n, username: 'u' + n });
  let mid = 100;
  api = {
    async sendMessage(p) { sent.push(p); return { message_id: ++mid }; },
    async sendPhoto(p) { sent.push(p); return { message_id: ++mid, photo: [{ file_id: 'PH' }] }; },
    async editMessageText(p) { edits.push({ ...p, how: 'text' }); return true; },
    async editMessageCaption(p) { edits.push({ ...p, how: 'caption' }); return true; },
    async editMessageMedia(p) { edits.push({ ...p, how: 'media' }); return { photo: [{ file_id: 'PH2' }] }; },
  };
});

test('сообщение комнаты — фото контейнера; ставка из Mini App обновляет подпись', async () => {
  const room = await E.joinRoom(db, 2, { via: 'bot' });
  await postRoom(db, api, InputFile, room, 2, { userId: 2 });
  assert.match(sent[0].photo, /\/art\/container-\d\.jpg\?v=/, 'рисунок контейнера по ссылке');
  assert.match(sent[0].caption, /AUCTION<\/b> · room #1/, 'основной язык — английский');
  assert.equal(sent[0].reply_markup.inline_keyboard[0].length, 3, 'кнопки ставок');
  await E.joinRoom(db, 3, { via: 'app' });
  await E.bid(db, 3, room, { raise: 500, opId: 'x' + ++seq }); // ставка «из Mini App»
  await tick(1);
  assert.equal(await refreshMessages(db, api, InputFile, { roomId: room }), 1);
  assert.equal(edits[0].how, 'caption', 'контейнер тот же — меняется только подпись');
  assert.match(textOf(edits[0]), /@u3/);
  assert.equal(await refreshMessages(db, api, InputFile, { roomId: room }), 0, 'без изменений — не трогаем');
  await tick(5);
  assert.equal(await refreshMessages(db, api, InputFile, { roomId: room }), 1, 'идёт отсчёт — обновляем таймер');
});

test('победа: картинка меняется на машину, победителю — карточка машины с фото', async () => {
  const room = await E.joinRoom(db, 2, { via: 'bot' });
  await postRoom(db, api, InputFile, room, 2, { userId: 2 });
  await E.bid(db, 2, room, { raise: 500, opId: 'y1' });
  await tick(31);
  await sync(db, api, InputFile, { roomId: room });
  const last = edits[edits.length - 1];
  assert.equal(last.how, 'media');
  assert.match(last.media.media, /\/art\/car-\d+\.jpg/);
  assert.match(textOf(last), /Sold!/);
  const card = sent.find((s) => /The container is yours/.test(textOf(s)));
  assert.ok(card, 'карточка победителю');
  assert.match(card.photo, /\/art\/car-\d+\.jpg/);
  assert.match(card.reply_markup.inline_keyboard[0][0].text, /Sell for/);
  assert.equal(await deliverOutbox(db, api, InputFile), 0, 'уведомление не дублируется');
  const v = await roomView(db, room);
  assert.match(roomText(v, { lang: 'ru' }), /Следующий контейнер/);
  // следующий контейнер — снова его картинка
  await tick(9);
  await sync(db, api, InputFile, { roomId: room });
  const next = edits[edits.length - 1];
  assert.equal(next.how, 'media');
  assert.match(next.media.media, /\/art\/container-\d\.jpg/);
});

test('марки вымышленные: в каталоге нет реальных брендов', async () => {
  const names = (await db.all('SELECT name FROM cars')).map((r) => r.name).join(' ');
  for (const brand of ['Toyota', 'Honda', 'Nissan', 'BMW', 'Porsche', 'Ferrari', 'Lamborghini', 'Ford', 'Chevrolet', 'Dodge', 'Audi', 'Mercedes', 'Fiat', 'Alfa', 'Maserati', 'Lexus', 'Subaru', 'Mitsubishi', 'Volkswagen', 'Opel']) {
    assert.ok(!new RegExp(`\\b${brand}\\b`).test(names), brand);
  }
});

test('base64 картинок декодируется без atob', () => {
  assert.deepEqual([...b64('data:image/png;base64,iVBORw0KGgo=')], [137, 80, 78, 71, 13, 10, 26, 10]);
});

test('ведущий: без нажатий торги закрываются сами и стартует новый контейнер; выключатель driver_ms', async () => {
  const { drive, guardLag } = await import('../tgcloud/lib/driver.js');
  const st = await E.settings(db, { fresh: true });
  assert.equal(st.auction_timer_s, 20, 'торги 20 с — закрытие попадает в окно ведущего');
  assert.equal(st.next_delay_s, 3);
  const room = await E.joinRoom(db, 2, { via: 'bot' });
  await postRoom(db, api, InputFile, room, 2, { userId: 2 });
  await E.bid(db, 2, room, { raise: 500, opId: 'x' + ++seq });
  const first = (await roomView(db, room)).auction.id;
  assert.equal(await drive(db, api, InputFile, {}), 0, 'в Node (свой сервер, тесты) ведущий не нужен');
  await tick(21);
  assert.ok(await drive(db, api, InputFile, { force: true, stepMs: 2, budgetMs: 40, chatId: 2 }) > 0);
  assert.equal((await roomView(db, room)).auction.status, 'won', 'торги закрыты без нажатий');
  await tick(3);
  await drive(db, api, InputFile, { force: true, stepMs: 2, budgetMs: 40, chatId: 2 });
  const v = await roomView(db, room);
  assert.notEqual(v.auction.id, first, 'новый контейнер стартовал сам');
  assert.equal(v.auction.status, 'active');
  assert.ok(v.auction.prev, 'итог прошлого лота в карточке');
  // нажатие пришло с опозданием, пока этот чат вёл торги, — ведущий выключается
  await db.run('UPDATE room_driver SET until = (SELECT now FROM v_now)');
  await guardLag(db, 2, clock - 10);
  E.dropSettingsCache();
  assert.equal((await E.settings(db, { fresh: true })).driver_ms, 0);
  assert.equal(await drive(db, api, InputFile, { force: true, stepMs: 2, budgetMs: 40 }), 0);
});
