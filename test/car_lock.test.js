// Замок на машине: пока включён — ни продажи государству, ни рынка, ни предложения игроку, ни апгрейдера;
// при включении открытый лот и предложение снимаются; чужую машину закрыть/открыть нельзя; прямой записью — тоже нельзя.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb } from './db-shim.js';
import * as E from '../tgcloud/lib/engine.js';
import * as G from '../tgcloud/lib/engine3.js';
import { garageView, carView } from '../tgcloud/lib/views.js';
import { upgradeSpin, upgradeTargets } from '../tgcloud/lib/upgrade.js';

let db;
const carOf = async (u, car = 8) => { await db.run(`INSERT INTO car_grants (op_id, user_id, car_id, source, created_at) VALUES (:o, :u, :c, 'admin', (SELECT now FROM v_now))`, { ':o': 'g' + Math.random(), ':u': u, ':c': car });
  return (await db.get('SELECT id FROM user_cars WHERE user_id = :u ORDER BY id DESC LIMIT 1', { ':u': u })).id; };
const locked = { code: 'CAR_LOCKED' };

beforeEach(async () => {
  db = makeDb(); E.dropSettingsCache();
  await E.migrate(db);
  await E.ensureUser(db, { id: 2, username: 'owner' });
  await E.ensureUser(db, { id: 3, username: 'friend' });
});

test('замок запрещает любые способы избавиться от машины', async () => {
  const epic = (await db.get("SELECT id FROM cars WHERE rarity = 'epic' AND is_active = 1 ORDER BY price LIMIT 1")).id;
  const car = await carOf(2, epic);
  assert.deepEqual(await E.lockCar(db, 2, car, true), { locked: 1 });
  assert.equal((await carView(db, 2, car)).locked, 1);
  assert.equal((await garageView(db, 2)).cars.find((c) => c.user_car_id === car).locked, 1);
  await assert.rejects(E.sellCar(db, 2, car), locked);
  await assert.rejects(G.listCar(db, 2, car, 100000), locked);
  await assert.rejects(E.offerCar(db, 2, car, '@friend', 100000), locked);
  const tg = (await upgradeTargets(db, 2, [car])).targets[0];
  if (tg) await assert.rejects(upgradeSpin(db, 2, [car], tg.id, 'up1', 0), locked);
  // в обход кода — тоже нельзя
  await assert.rejects(db.run("UPDATE user_cars SET status = 'sold' WHERE id = :c", { ':c': car }), /CAR_LOCKED/);
  await assert.rejects(db.run('UPDATE user_cars SET user_id = 3 WHERE id = :c', { ':c': car }), /CAR_LOCKED/);
  // чужой замок не трогается
  await assert.rejects(E.lockCar(db, 3, car, false), { code: 'CAR_NOT_FOUND' });
  // сняли замок — продаётся
  await E.lockCar(db, 2, car, false);
  const sold = await E.sellCar(db, 2, car);
  assert.ok(sold.amount > 0);
  await assert.rejects(E.lockCar(db, 2, car, true), { code: 'CAR_NOT_FOUND' }, 'проданную не закрыть');
  assert.deepEqual(await E.audit(db), []);
});

test('замок снимает открытый лот и предложение игроку', async () => {
  const epic = (await db.get("SELECT id FROM cars WHERE rarity = 'epic' AND is_active = 1 ORDER BY price LIMIT 1")).id;
  const a = await carOf(2, epic), b = await carOf(2, epic);
  const lot = await G.listCar(db, 2, a, 100000);
  const offer = await E.offerCar(db, 2, b, '@friend', 100000);
  await E.lockCar(db, 2, a, true); await E.lockCar(db, 2, b, true);
  assert.equal((await db.get("SELECT status FROM market_listings WHERE user_car_id = :c", { ':c': a })).status, 'cancelled');
  assert.equal((await db.get("SELECT status FROM sale_offers WHERE user_car_id = :c", { ':c': b })).status, 'cancelled');
  await assert.rejects(G.buyListing(db, 3, lot.id ?? lot.listing_id ?? (await db.get('SELECT id FROM market_listings WHERE user_car_id = :c', { ':c': a })).id));
  await assert.rejects(E.answerOffer(db, 3, offer.id, true));
  assert.equal((await db.get('SELECT user_id FROM user_cars WHERE id = :c', { ':c': a })).user_id, 2);
  assert.equal((await db.get('SELECT user_id FROM user_cars WHERE id = :c', { ':c': b })).user_id, 2);
  assert.deepEqual(await E.audit(db), []);
});
