import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb } from './db-shim.js';
import * as E from '../tgcloud/lib/engine.js';
import * as C from '../tgcloud/lib/cosmetics.js';
import * as S from '../tgcloud/lib/stars.js';

let db;
beforeEach(async () => {
  db = makeDb(); E.dropSettingsCache();
  await E.migrate(db);
  await E.ensureUser(db, { id: 2, username: 'u2' });
  await E.ensureUser(db, { id: 1, username: 'adm' }, { admin: true });
});

test('оформление — только за звёзды: за деньги и напрямую в базу не купить', async () => {
  await E.adminAdjust(db, 1, 2, 2_500_000, 'test', 'a1');
  await assert.rejects(C.buyCosmetic(db, 2, 'neon'), { code: 'STARS_ONLY' });
  await assert.rejects(db.run(`INSERT INTO user_cosmetics (user_id, cosmetic_id, price, created_at) VALUES (2, 'neon', 0, (SELECT now FROM v_now))`), /STARS_ONLY/);
  const v = await C.cosmeticsView(db, 2);
  assert.ok(v.items.filter((i) => i.kind === 'bg').length >= 6 && v.items.filter((i) => i.kind === 'frame').length >= 6);
  for (const i of v.items) { assert.ok(i.stars > 0, `${i.id}: цена в звёздах`); assert.equal(i.product, 'cos_' + i.id); }
  assert.equal(v.bg, null);
  assert.ok(!(await S.starProducts(db, 2)).some((p) => p.kind === 'cosmetic'), 'в общем магазине оформления нет');
});

test('оплата звёздами выдаёт и надевает; повторная покупка — отказ до оплаты и возврат после', async () => {
  await E.adminAdjust(db, 1, 2, 2_500_000, 'test', 'a1');
  const b0 = (await E.getUser(db, 2)).balance;
  const inv = await S.invoiceParams(db, 2, 'cos_neon');
  assert.equal(inv.currency, 'XTR');
  const stars = inv.prices[0].amount;
  assert.deepEqual(await S.precheck(db, { invoice_payload: inv.payload, from: { id: 2 }, currency: 'XTR', total_amount: stars }), { ok: true });
  const r = await S.deliver(db, 2, { invoice_payload: inv.payload, telegram_payment_charge_id: 'ch1', total_amount: stars });
  assert.equal(r.kind, 'cosmetic');
  let v = await C.cosmeticsView(db, 2);
  assert.equal(v.bg, 'neon', 'сразу надет');
  assert.equal(v.balance, b0, 'игровые деньги не списаны');
  await assert.rejects(S.invoiceParams(db, 2, 'cos_neon'), { code: 'ALREADY_OWNED' });
  assert.equal((await S.precheck(db, { invoice_payload: inv.payload, from: { id: 2 }, currency: 'XTR', total_amount: stars })).ok, false);
  const again = await S.deliver(db, 2, { invoice_payload: inv.payload, telegram_payment_charge_id: 'ch2', total_amount: stars });
  assert.equal(again.refund, true, 'оплата уже купленного — возврат звёзд');
  const f = await S.invoiceParams(db, 2, 'cos_fire');
  await S.deliver(db, 2, { invoice_payload: f.payload, telegram_payment_charge_id: 'ch3', total_amount: f.prices[0].amount });
  v = await C.cosmeticsView(db, 2);
  assert.equal(v.frame, 'fire');
  await assert.rejects(C.equipCosmetic(db, 2, 'gold'), { code: 'NOT_OWNED' });
  v = await C.equipCosmetic(db, 2, null, 'bg');
  assert.equal(v.bg, null);
  v = await C.equipCosmetic(db, 2, 'neon');
  assert.equal(v.bg, 'neon');
  assert.deepEqual(await E.audit(db), []);
});

test('эпическая машина за каждых 5 друзей', async () => {
  assert.equal((await E.settings(db)).ref_epic_every, 5);
  for (let i = 10; i < 15; i++) await E.ensureUser(db, { id: i, username: 'f' + i }, { ref: '2' });
  assert.equal(await E.referralRewards(db, 2), 1);
  const car = await db.get(`SELECT c.rarity FROM car_grants g JOIN cars c ON c.id = g.car_id WHERE g.user_id = 2 AND g.source = 'referral'`);
  assert.equal(car.rarity, 'epic');
});

test('ценовая сетка оформления: цены на 4 или 9, потолки по редкости, редкость в витрине', async () => {
  const { COSMETIC_GRID } = await import('../tgcloud/lib/ddl13.js');
  const v = await C.cosmeticsView(db, 2);
  assert.equal(v.items.length, Object.keys(COSMETIC_GRID).length, 'все 24 оформления в продаже');
  // фоны: редкие до 34 (Гиперскорость — по утверждённой таблице), эпические до 66, легендарные до 100; рамки: до 50 / 100 / 150
  const cap = { bg: { common: 19, rare: 34, epic: 66, mythic: 100 }, frame: { common: 29, rare: 50, epic: 100, mythic: 150 } };
  for (const c of v.items) {
    const [stars, rarity] = COSMETIC_GRID[c.id];
    assert.equal(c.stars, stars, c.id); assert.equal(c.rarity, rarity, c.id);
    assert.ok([4, 9].includes(c.stars % 10), `${c.id}: ${c.stars} оканчивается на 4 или 9`);
    assert.ok(c.stars <= cap[c.kind][rarity], `${c.id}: ${c.stars} в пределах редкости`);
  }
  // витрина по цене
  for (const kind of ['bg', 'frame']) {
    const s = v.items.filter((c) => c.kind === kind).map((c) => c.stars);
    assert.deepEqual(s, [...s].sort((a, b) => a - b));
  }
});
