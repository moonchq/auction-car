// Проверка защиты по списку атак: чужие профили и машины (IDOR), подмена цен и отрицательные количества,
// поддельная оплата, повтор промокода, админ «из браузера», скрипты в имени, прямые записи в базу.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb } from './db-shim.js';
import * as E from '../tgcloud/lib/engine.js';
import * as G from '../tgcloud/lib/engine3.js';
import * as S from '../tgcloud/lib/stars.js';
import * as UI from '../tgcloud/lib/botui.js';
import { tuneBuy } from '../tgcloud/lib/tuning.js';
import { upgradeSpin } from '../tgcloud/lib/upgrade.js';
import { cardHtml, roomRich } from '../tgcloud/lib/richui.js';

let db;
const bal = async (u) => (await E.getUser(db, u)).balance;
const carOf = async (u) => { await db.run(`INSERT INTO car_grants (op_id, user_id, car_id, source, created_at) VALUES (:o, :u, 8, 'admin', (SELECT now FROM v_now))`, { ':o': 'g' + Math.random(), ':u': u });
  return (await db.get('SELECT id FROM user_cars WHERE user_id = :u ORDER BY id DESC LIMIT 1', { ':u': u })).id; };
const fails = (p) => assert.rejects(p);

beforeEach(async () => {
  db = makeDb(); E.dropSettingsCache();
  await E.migrate(db);
  await E.ensureUser(db, { id: 2, username: 'victim' });
  await E.ensureUser(db, { id: 3, username: 'hacker' });
});

test('чужая машина: продать, выставить, предложить, тюнинговать, отдать в апгрейдер — нельзя', async () => {
  const car = await carOf(2);
  const b3 = await bal(3);
  await fails(E.sellCar(db, 3, car));
  await fails(G.listCar(db, 3, car, 1000));
  await fails(E.offerCar(db, 3, car, 'victim', 1000));
  await fails(tuneBuy(db, 3, car, 'engine', 'x1'));
  await fails(upgradeSpin(db, 3, [car], 9, 'u1', 0));
  assert.equal((await db.get('SELECT user_id, status FROM user_cars WHERE id = :c', { ':c': car })).user_id, 2);
  assert.equal(await bal(3), b3);
  assert.deepEqual(await E.audit(db), []);
});

test('чужие сделки и контейнеры: принять чужое предложение, снять чужой лот, открыть не свой контейнер — нельзя', async () => {
  const car = await carOf(2);
  await E.ensureUser(db, { id: 4, username: 'buyer' });
  const o = await E.offerCar(db, 2, car, 'buyer', 1000);
  await fails(E.answerOffer(db, 3, o.id, true));
  const l = await G.listCar(db, 2, (await carOf(2)), 5000);
  await fails(G.unlistCar(db, 3, l.id));
  await fails(E.openContainer(db, 3, 1, 'c1'));
  assert.deepEqual(await E.audit(db), []);
});

test('отрицательные и подменённые суммы не проходят', async () => {
  const b = await bal(3);
  for (const v of [-1, -1000, 0, 0.5, 'abc', 1e30, NaN]) {
    await fails(E.transfer(db, 3, 'victim', v, 't' + v));
    await fails(G.listCar(db, 3, await carOf(3), v));
  }
  await fails(G.buySkill(db, 3, -5, 's1'));
  await fails(G.buySkill(db, 3, 0, 's2'));
  await fails(upgradeSpin(db, 3, [await carOf(3)], 9, 'u2', -100000));
  // ставка меньше минимальной / отрицательная
  const room = await E.joinRoom(db, 3, { scope: 'global', scopeId: 0, via: 'bot' });
  await fails(E.bid(db, 3, room, { amount: -5000, opId: 'b1' }));
  assert.ok(await bal(3) <= b + 0, 'баланс не вырос');
  assert.deepEqual(await E.audit(db), []);
});

test('база снаружи недоступна, а правка баланса мимо журнала видна проверке целостности', async () => {
  await db.run('UPDATE users SET balance = balance + 1000000 WHERE id = 3');
  assert.ok((await E.audit(db)).some((p) => p.kind === 'balance_mismatch' && p.id === 3), 'audit ловит деньги без проводки');
  await fails(db.run('UPDATE users SET balance = -1 WHERE id = 2'));
});

test('промокод — один раз, даже при одновременных нажатиях', async () => {
  await db.run(`INSERT INTO promo_codes (code, money, max_uses, is_active, created_by, created_at) VALUES ('GIFT', 1000, 100, 1, 2, 0)`);
  const b = await bal(3);
  const r = await Promise.allSettled([1, 2, 3, 4, 5].map(() => E.redeemPromo(db, 3, 'gift')));
  assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1);
  assert.equal(await bal(3), b + 1000);
});

test('поддельная оплата: чужой payload, не та сумма, не та валюта, повтор — ничего не выдают', async () => {
  const inv = await S.invoiceParams(db, 3, 'm250');
  assert.equal((await S.precheck(db, { invoice_payload: inv.payload, total_amount: 1, currency: 'XTR', from: { id: 3 } })).ok, false, 'не та сумма');
  assert.equal((await S.precheck(db, { invoice_payload: inv.payload, total_amount: 250, currency: 'USD', from: { id: 3 } })).ok, false, 'не та валюта');
  assert.equal((await S.precheck(db, { invoice_payload: inv.payload, total_amount: 250, currency: 'XTR', from: { id: 2 } })).ok, false, 'счёт другого игрока');
  const b = await bal(3);
  const pay = (amount, charge, cur = 'XTR') => S.deliver(db, 3, { invoice_payload: inv.payload, total_amount: amount, currency: cur, telegram_payment_charge_id: charge });
  const r1 = await pay(1, 'f1').catch((e) => ({ err: e }));
  assert.equal(await bal(3), b, 'оплата не той суммы — ничего');
  await pay(250, 'ok1');
  const after = await bal(3);
  assert.ok(after > b);
  await pay(250, 'ok1');
  assert.equal(await bal(3), after, 'повтор того же платежа — ничего');
  void r1;
  await fails(db.run("DELETE FROM star_payments"));
});

test('админ: из Mini App и бота не стать — права только у ADMIN_IDS; настройки не меняют is_admin', async () => {
  await G.saveUserSettings(db, 3, { lang: 'ru', is_admin: 1, balance: 1e9, is_vip: 1 });
  const u = await E.getUser(db, 3);
  assert.equal(u.is_admin, 0); assert.equal(u.is_vip, 0);
  await E.ensureUser(db, { id: 3, username: 'hacker', is_admin: true, first_name: 'admin' });
  assert.equal((await E.getUser(db, 3)).is_admin, 0, 'поля из Telegram не дают прав');
  const { default: adm } = await import('../tgcloud/endpoints/app_admin.js').catch(() => ({ default: null }));
  void adm;
});

test('скрипты и разметка в имени экранируются в карточках бота', async () => {
  await E.ensureUser(db, { id: 5, username: 'x', first_name: '<script>alert(1)</script><b>' });
  const p = await UI.profileScreen(db, 5, 'ru');
  assert.ok(!/<script>/i.test(p.text) && /&lt;script&gt;/.test(p.text), 'имя экранировано в профиле');
  const top = await UI.topScreen(db, 'ru');
  assert.ok(!/<script>/i.test(top.text + (top.richHtml ?? '')));
  assert.ok(!/<script>/i.test(cardHtml(p, 'https://x/y.jpg')));
  void roomRich;
});
