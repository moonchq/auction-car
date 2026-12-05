// Эксклюзив: признак is_exclusive и число существующих экземпляров (copies) — из базы, без отдельного счётчика.
// Создание и окончательное удаление меняют число, продажа/покупка/передача между игроками — нет; повтор выдачи — без дублей.
// VIP-машина №990: новые характеристики и цена, редкость и всё остальное без изменений.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb } from './db-shim.js';
import * as E from '../tgcloud/lib/engine.js';
import * as G from '../tgcloud/lib/engine3.js';
import * as V from '../tgcloud/lib/views.js';
import { deleteAccount } from '../tgcloud/lib/reset.js';
import { COPIES } from '../tgcloud/lib/sql.js';
import { MIGRATION_72 } from '../tgcloud/lib/ddl13.js';

let db, seq = 0;
const NOW = '(SELECT now FROM v_now)';
const grant = (u, car = 990, op = 'x' + ++seq) => db.run(`INSERT INTO car_grants (op_id, user_id, car_id, source, created_at) VALUES (:o, :u, :c, 'shop', ${NOW})`, { ':o': op, ':u': u, ':c': car });
const last = async (u, car = 990) => (await db.get("SELECT id FROM user_cars WHERE user_id = :u AND car_id = :c AND status = 'owned' ORDER BY id DESC", { ':u': u, ':c': car })).id;
const copies = async (car = 990) => (await db.get(`SELECT ${COPIES()} FROM cars c WHERE c.id = :c`, { ':c': car })).copies;
const ok = async () => assert.deepEqual(await E.audit(db), []);

beforeEach(async () => {
  db = makeDb(); seq = 0; E.dropSettingsCache();
  await E.migrate(db);
  for (const n of [2, 3, 4, 5]) await E.ensureUser(db, { id: n, username: 'u' + n });
  await db.run('UPDATE users SET is_admin = 1 WHERE id = 5');
  await db.run(`INSERT INTO admin_adjusts (op_id, admin_id, user_id, delta, reason, created_at) VALUES ('top3', 5, 3, 5000000, 't', ${NOW})`);
});

test('VIP-машина №990: 720 л.с., 2,9 с, 325 км/ч, 94/90, $1 000 000; легендарная эксклюзивная, не в контейнерах; остальные машины не тронуты', async () => {
  const c = await db.get('SELECT * FROM cars WHERE id = 990');
  assert.deepEqual([c.power, c.accel_x100, c.max_speed, c.handling, c.reliability, c.price], [720, 290, 325, 94, 90, 1_000_000]);
  assert.deepEqual([c.rarity, c.exclusive, c.is_active, c.code], ['mythic', 1, 0, 990]);
  assert.ok(!(await db.get('SELECT 1 FROM container_cars WHERE car_id = 990')));
  // повторное применение миграции ничего не меняет, другие машины не задеты
  const before = await db.all('SELECT * FROM cars ORDER BY id');
  for (const q of MIGRATION_72) await db.run(q);
  assert.deepEqual(await db.all('SELECT * FROM cars ORDER BY id'), before);
});

test('число экземпляров: создание +1, продажа на рынке, покупка, передача — без изменений, продажа государству и удаление аккаунта — −1', async () => {
  assert.equal(await copies(), 0);
  await grant(2); await grant(3); await grant(4);
  assert.equal(await copies(), 3);
  // рынок: выставлена — всё ещё существует; куплена — та же машина у другого игрока
  const uc2 = await last(2);
  const l = await G.listCar(db, 2, uc2, 900_000);
  assert.equal(await copies(), 3, 'выставленная на продажу считается');
  const m = await G.marketView(db, 3, {});
  assert.equal(m.list.find((x) => x.user_car_id === uc2).copies, 3, 'рынок показывает число');
  await G.buyListing(db, 3, l.id);
  assert.equal(await copies(), 3, 'покупка не меняет');
  // передача: предложение игроку и согласие
  const uc4 = await last(4);
  const o = await E.offerCar(db, 4, uc4, '3', 1000);
  await E.answerOffer(db, 3, o.id, true);
  assert.equal((await db.get('SELECT user_id FROM user_cars WHERE id = :i', { ':i': uc4 })).user_id, 3);
  assert.equal(await copies(), 3, 'передача не меняет');
  // окончательное удаление: продажа государству
  await E.sellCar(db, 3, uc4);
  assert.equal(await copies(), 2);
  // удаление аккаунта: у игрока 3 две такие машины (своя и купленная) — обе исчезают
  await deleteAccount(db, 3, 5, 'del');
  assert.equal(await copies(), 0);
  await ok();
});

test('повтор выдачи с тем же запросом — без дублей, даже одновременно; обычные машины без метки', async () => {
  const same = await Promise.allSettled(Array.from({ length: 10 }, () => grant(2, 990, 'vipcar:2')));
  assert.equal(same.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(await copies(), 1);
  const plain = await db.get('SELECT id FROM cars WHERE exclusive = 0 AND is_active = 1 LIMIT 1');
  await grant(2, plain.id);
  const r = await db.get(`SELECT ${COPIES()} FROM cars c WHERE c.id = :c`, { ':c': plain.id });
  assert.deepEqual(r, { is_exclusive: 0, copies: null }, 'у обычной машины ни метки, ни числа');
});

test('экраны и бот получают метку и число из базы', async () => {
  await grant(2); await grant(3);
  const g = await V.garageView(db, 2, {});
  const mine = g.cars.find((c) => c.id === 990);
  assert.equal(mine.is_exclusive, 1); assert.equal(mine.copies, 2);
  assert.equal((await V.carView(db, 2, mine.user_car_id)).copies, 2);
  const p = await G.playerView(db, 3, 2);
  assert.equal(p.cars.find((c) => c.id === 990).copies, 2);
  // каталог контейнеров: эксклюзив из контейнера
  const cc = await db.get('SELECT car_id FROM container_cars LIMIT 1');
  await db.run('UPDATE cars SET exclusive = 1 WHERE id = :c', { ':c': cc.car_id });
  await grant(4, cc.car_id);
  const cat = await V.catalogView(db);
  assert.equal(cat.cars.find((c) => c.id === cc.car_id).copies, 1);
  // текст бота: «✦ EXCLUSIVE · 2 шт.»; без числа — только метка; обычная — без метки
  const car = await db.get(`SELECT c.*, ${COPIES()} FROM cars c WHERE c.id = 990`);
  assert.match(V.carCardText(car, { lang: 'ru' }), /✦ EXCLUSIVE · 2 шт\./);
  assert.match(V.carCardText(car, { lang: 'en' }), /✦ EXCLUSIVE · 2 pcs/);
  const noCount = V.carCardText({ ...car, copies: null }, { lang: 'ru' });
  assert.ok(noCount.includes('✦ EXCLUSIVE') && !noCount.includes('шт.'));
  assert.ok(!V.carCardText({ ...car, exclusive: 0, copies: null }, { lang: 'ru' }).includes('EXCLUSIVE'));
  assert.ok(!/выпущено|у игроков|доступно/i.test(V.carCardText(car, { lang: 'ru' })));
});
