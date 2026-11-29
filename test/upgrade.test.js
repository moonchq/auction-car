import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb } from './db-shim.js';
import * as E from '../tgcloud/lib/engine.js';
import * as U from '../tgcloud/lib/upgrade.js';

let db, n = 0;
const ok = async () => assert.deepEqual(await E.audit(db), []);
const give = async (u, car) => {
  await db.run(`INSERT INTO car_grants (op_id, user_id, car_id, source, created_at) VALUES (:o, :u, :c, 'admin', (SELECT now FROM v_now))`, { ':o': 'g' + ++n, ':u': u, ':c': car });
  return (await db.get(`SELECT max(id) AS id FROM user_cars WHERE user_id = :u`, { ':u': u })).id;
};
const priced = async (lo, hi) => db.get('SELECT id, price FROM cars WHERE is_active = 1 AND price BETWEEN :a AND :b ORDER BY price LIMIT 1', { ':a': lo, ':b': hi });
const owned = async (u) => (await db.get(`SELECT count(*) AS n FROM user_cars WHERE user_id = :u AND status = 'owned'`, { ':u': u })).n;

beforeEach(async () => {
  db = makeDb(); E.dropSettingsCache();
  await E.migrate(db);
  await E.ensureUser(db, { id: 2, username: 'u2' });
  await E.ensureUser(db, { id: 3, username: 'u3' });
});

test('апгрейдер: цели дороже ставки, шанс = ставка / цель × 90 %, не больше 75 %', async () => {
  const a = await priced(10_000, 20_000); const uc = await give(2, a.id);
  const t = await U.upgradeTargets(db, 2, [uc]);
  assert.equal(t.value, a.price);
  assert.ok(t.targets.length > 10);
  for (const c of t.targets) {
    assert.ok(c.price > a.price);
    assert.equal(c.chance_ppm, Math.min(750_000, Math.floor((a.price * 9000 * 100) / c.price)));
    assert.ok(c.chance_ppm >= 10_000);
  }
});

test('апгрейдер: выигрыш — цель в гараже, ставка сгорает; проигрыш — только сгорает; повтор не крутит заново', async () => {
  const a = await priced(10_000, 20_000), b = await priced(30_000, 60_000);
  let wins = 0, losses = 0;
  for (let i = 0; i < 40 && (!wins || !losses); i++) {
    const uc = await give(2, a.id); const before = await owned(2);
    const r = await U.upgradeSpin(db, 2, [uc], b.id, 'op' + i);
    assert.equal(r.chance_ppm, Math.floor((a.price * 9000 * 100) / b.price));
    assert.equal((await db.get('SELECT status FROM user_cars WHERE id = :i', { ':i': uc })).status, 'sold');
    if (r.won) { wins++; assert.equal(await owned(2), before); assert.equal((await db.get('SELECT car_id FROM user_cars WHERE id = :i', { ':i': r.user_car_id })).car_id, b.id); }
    else { losses++; assert.equal(await owned(2), before - 1); assert.equal(r.user_car_id, null); }
    const again = await U.upgradeSpin(db, 2, [uc], b.id, 'op' + i);
    assert.equal(again.won, r.won); assert.equal(again.id, r.id);
  }
  assert.ok(wins && losses, 'за 40 попыток есть и выигрыши, и проигрыши');
  await ok();
});

test('апгрейдер: несколько машин складываются; чужая, проданная, дешёвая цель и подделка шанса отклоняются', async () => {
  const a = await priced(5_000, 10_000), b = await priced(10_100, 20_000);
  const u1 = await give(2, a.id), u2 = await give(2, a.id), foreign = await give(3, a.id);
  const t = await U.upgradeTargets(db, 2, [u1, u2]);
  assert.equal(t.value, a.price * 2);
  await assert.rejects(U.upgradeSpin(db, 2, [u1, foreign], b.id, 'x1'), (e) => e.code === 'CAR_NOT_FOUND');
  const cheap = await priced(1, a.price);
  await assert.rejects(U.upgradeSpin(db, 2, [u1], cheap.id, 'x2'), (e) => e.code === 'TARGET_TOO_CHEAP');
  await assert.rejects(U.upgradeSpin(db, 2, [1, 2, 3, 4, 5, 6, 7], b.id, 'x3'), (e) => e.code === 'BAD_ITEMS');
  // подделка: шанс 100 % в обход движка
  await assert.rejects(db.run(`INSERT INTO upgrades (op_id, user_id, items, target_car_id, in_value, target_value, chance_ppm, roll, won, created_at)
    VALUES ('hack', 2, '[${u1}]', ${b.id}, ${a.price}, ${b.price}, 1000000, 0, 1, (SELECT now FROM v_now))`));
  // слишком дорогая цель (шанс меньше 1 %)
  const far = await db.get('SELECT id FROM cars WHERE is_active = 1 AND price > :p ORDER BY price DESC LIMIT 1', { ':p': a.price * 120 });
  await assert.rejects(U.upgradeSpin(db, 2, [u1], far.id, 'x4'), (e) => e.code === 'CHANCE_TOO_LOW');
  assert.equal(await owned(2), 2);
  await ok();
});

test('апгрейдер: машина снимается с рынка; VIP — комиссия 5 %', async () => {
  const a = await priced(10_000, 20_000), b = await priced(40_000, 80_000);
  const uc = await give(2, a.id);
  await db.run(`INSERT INTO market_listings (seller_id, user_car_id, price, rate_bps, created_at) VALUES (2, :u, 99999, 2500, (SELECT now FROM v_now))`, { ':u': uc }).catch(() => {});
  await db.run('UPDATE users SET is_vip = 1 WHERE id = 2').catch(() => {});
  const vip = (await E.getUser(db, 2)).is_vip;
  const r = await U.upgradeSpin(db, 2, [uc], b.id, 'v1');
  assert.equal(r.chance_ppm, Math.floor((a.price * (vip ? 9500 : 9000) * 100) / b.price));
  assert.equal((await db.get(`SELECT count(*) AS n FROM market_listings WHERE user_car_id = :u AND status = 'open'`, { ':u': uc })).n, 0);
  await ok();
});

test('апгрейдер: доплата деньгами поднимает шанс, списывается сразу и сгорает при проигрыше; больше баланса — отказ', async () => {
  await E.ensureUser(db, { id: 9, username: 'adm' }, { admin: true });
  await E.adminAdjust(db, 9, 2, 100_000, 'тест', 'seed');
  const a = await priced(10_000, 20_000), b = await priced(60_000, 120_000);
  const uc = await give(2, a.id);
  const plain = await U.upgradeTargets(db, 2, [uc]);
  const boosted = await U.upgradeTargets(db, 2, [uc], 20_000);
  assert.equal(boosted.value, a.price + 20_000);
  const ch = (t) => t.targets.find((c) => c.id === b.id)?.chance_ppm ?? 0;
  assert.ok(ch(boosted) > ch(plain), 'с доплатой шанс выше');
  const bal0 = (await E.getUser(db, 2)).balance;
  const r = await U.upgradeSpin(db, 2, [uc], b.id, 'cash1', 20_000);
  assert.equal(r.cash, 20_000);
  assert.equal(r.in_value, a.price + 20_000);
  assert.equal((await E.getUser(db, 2)).balance, bal0 - 20_000, 'доплата списана при любом исходе');
  const uc2 = await give(2, a.id);
  await E.adminAdjust(db, 9, 2, -((await E.getUser(db, 2)).balance - 1000), 'тест', 'drain');
  await assert.rejects(U.upgradeSpin(db, 2, [uc2], b.id, 'cash2', 20_000), (e) => e.code === 'INSUFFICIENT_FUNDS');
  await assert.rejects(U.upgradeSpin(db, 2, [uc2], b.id, 'cash3', -5), (e) => e.code === 'BAD_AMOUNT');
  await ok();
});
