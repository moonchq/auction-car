import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, setClock } from './db-shim.js';
import * as E from '../tgcloud/lib/engine.js';
import * as T from '../tgcloud/lib/tuning.js';
import * as R from '../tgcloud/lib/engine_drive.js';
import * as U from '../tgcloud/lib/upgrade.js';
import * as S from '../tgcloud/lib/stars.js';
import { resetPlayers, PLAYER_TABLES } from '../tgcloud/lib/reset.js';

test('сброс игры: данные игроков удалены, каталог цел, оставленная машина с тюнингом на месте, играть можно дальше', async () => {
  const db = makeDb(); E.dropSettingsCache(); await E.migrate(db);
  let n = 0; const op = () => 'op' + ++n;
  await E.ensureUser(db, { id: 9, username: 'adm' }, { admin: true });
  await E.ensureUser(db, { id: 2, username: 'u2' });
  await E.ensureUser(db, { id: 3, username: 'u3' }, { ref: '2' });
  for (const u of [2, 3]) await E.adminAdjust(db, 9, u, 3_000_000, 'тест', 'seed' + u);
  const give = async (u, car) => {
    await db.run(`INSERT INTO car_grants (op_id, user_id, car_id, source, created_at) VALUES (:o, :u, :c, 'admin', (SELECT now FROM v_now))`, { ':o': op(), ':u': u, ':c': car });
    return (await db.get('SELECT max(id) AS id FROM user_cars WHERE user_id = :u', { ':u': u })).id;
  };
  const cars = await db.all('SELECT id FROM cars WHERE is_active = 1 AND price BETWEEN 15000 AND 60000 LIMIT 4');
  const keep = await give(9, cars[0].id), other = await give(9, cars[1].id), c2 = await give(2, cars[2].id), c3 = await give(3, cars[3].id);
  for (const p of ['engine', 'turbo']) for (let i = 0; i < 3; i++) await T.tuneBuy(db, 9, keep, p, op());
  await T.tuneBuy(db, 2, c2, 'tires', op());
  await R.driveAuto(db, 2, { mode: 'bot', carId: c2, track: 'drag', stake: 1000, opId: op() });
  await U.upgradeSpin(db, 3, [c3], (await U.upgradeTargets(db, 3, [c3])).targets[0].id, op()).catch(() => {});
  const inv = await S.invoiceParams(db, 2, 'cos_neon');
  await S.deliver(db, 2, { invoice_payload: inv.payload, telegram_payment_charge_id: 'ch1', total_amount: inv.prices[0].amount });
  const room = await E.joinRoom?.(db, 2).catch(() => null);
  void room;
  const catalog = async () => Object.fromEntries(await Promise.all(['cars', 'containers', 'container_cars', 'settings', 'bp_seasons', 'bp_levels', 'cosmetics', 'star_products', 'garage_tiers', 'skill_prices']
    .map(async (t) => [t, (await db.get(`SELECT count(*) AS n FROM ${t}`)).n])));
  const cat0 = await catalog();
  const trg0 = (await db.get(`SELECT count(*) AS n FROM sqlite_master WHERE type = 'trigger'`)).n;

  const r = await resetPlayers(db, { keep: [keep] });
  assert.equal(r.triggers, trg0, 'все триггеры восстановлены');
  assert.deepEqual(await catalog(), cat0, 'каталог, настройки, сезон и товары не тронуты');
  for (const t of PLAYER_TABLES.filter((x) => x !== 'ledger')) assert.equal((await db.get(`SELECT count(*) AS n FROM ${t}`)).n, 0, `${t} пуста`);
  const st = await E.settings(db);
  for (const u of [2, 3, 9]) {
    const x = await E.getUser(db, u);
    assert.equal(x.balance, st.start_balance, `у ${u} стартовый баланс`);
    assert.equal(x.is_vip, 0); assert.equal(x.bids_made, 0); assert.equal(x.profile_bg, null);
    assert.equal(x.garage_capacity, st.garage_start);
  }
  assert.equal((await E.getUser(db, 9)).is_admin, 1, 'админ остался админом');
  const left = await db.all('SELECT id, user_id FROM user_cars');
  assert.deepEqual(left, [{ id: keep, user_id: 9 }], 'осталась только оставленная машина');
  assert.equal((await T.tuneView(db, 9, keep)).total, 6, 'тюнинг оставленной машины на месте');
  assert.deepEqual(await E.audit(db), [], 'балансы сходятся с журналом');

  // игра работает после сброса: тюнинг, гонка, повторная покупка оформления за звёзды
  await T.tuneBuy(db, 9, keep, 'tires', op());
  const nc = await give(2, cars[2].id);
  const d = await R.driveAuto(db, 2, { mode: 'bot', carId: nc, track: 'circuit', stake: 1000, opId: op() });
  assert.equal(d.drive.status, 'done');
  await assert.rejects(T.tuneBuy(db, 3, keep, 'engine', op()), (e) => e.code === 'CAR_NOT_FOUND');
  const inv2 = await S.invoiceParams(db, 2, 'cos_neon');
  assert.ok(inv2.payload, 'купленное до сброса оформление можно купить снова');
  await setClock(db, 10);
  assert.deepEqual(await E.audit(db), []);
});

test('удаление аккаунта по запросу: прогресс и личное удалены, журнал денег цел, другие игроки не задеты', async () => {
  const { deleteAccount } = await import('../tgcloud/lib/reset.js');
  const { saveUserSettings, addFriend } = await import('../tgcloud/lib/engine3.js');
  const { acceptConsent } = await import('../tgcloud/lib/consent.js');
  const db = makeDb(); E.dropSettingsCache(); await E.migrate(db);
  let n = 0; const op = () => 'd' + ++n;
  await E.ensureUser(db, { id: 9, username: 'adm' }, { admin: true });
  await E.ensureUser(db, { id: 2, username: 'gone', first_name: 'Gone', language_code: 'ru', is_premium: true });
  await E.ensureUser(db, { id: 3, username: 'stay', first_name: 'Stay' });
  await E.adminAdjust(db, 9, 2, 2_000_000, 'тест', 's2');
  const give = async (u) => {
    const car = (await db.get('SELECT id FROM cars WHERE is_active = 1 AND price BETWEEN 15000 AND 60000 LIMIT 1')).id;
    await db.run(`INSERT INTO car_grants (op_id, user_id, car_id, source, created_at) VALUES (:o, :u, :c, 'admin', (SELECT now FROM v_now))`, { ':o': op(), ':u': u, ':c': car });
    return (await db.get('SELECT max(id) AS id FROM user_cars WHERE user_id = :u', { ':u': u })).id;
  };
  const c2 = await give(2), c3 = await give(3);
  await T.tuneBuy(db, 2, c2, 'engine', op());
  await saveUserSettings(db, 2, { lang: 'ru' }); await acceptConsent(db, 2);
  await addFriend(db, 2, 3).catch(() => {});
  const trg0 = (await db.get(`SELECT count(*) AS n FROM sqlite_master WHERE type = 'trigger'`)).n;
  const ledger0 = (await db.get('SELECT count(*) AS n FROM ledger WHERE user_id = 2')).n;
  await assert.rejects(deleteAccount(db, 9, 9, op()), /IS_ADMIN/, 'админа так не удалить');
  const r = await deleteAccount(db, 2, 9, op());
  assert.equal(r.removed.cars, 1);
  const u = await E.getUser(db, 2);
  assert.equal(u.balance, 0); assert.equal(u.username, null); assert.equal(u.first_name, null); assert.equal(u.tg_lang, null);
  assert.equal((await db.get('SELECT count(*) AS n FROM user_cars WHERE user_id = 2')).n, 0, 'машин нет');
  assert.equal((await db.get('SELECT count(*) AS n FROM car_tuning WHERE user_car_id = :c', { ':c': c2 })).n, 0, 'тюнинга нет');
  for (const t of ['user_settings', 'consents']) assert.equal((await db.get(`SELECT count(*) AS n FROM ${t} WHERE user_id = 2`)).n, 0, t);
  assert.equal((await db.get('SELECT count(*) AS n FROM friends WHERE user_id = 2 OR friend_id = 2')).n, 0, 'друзей нет');
  assert.ok((await db.get('SELECT count(*) AS n FROM ledger WHERE user_id = 2')).n > ledger0, 'журнал денег цел, обнуление — проводкой');
  assert.equal((await db.get('SELECT count(*) AS n FROM user_cars WHERE id = :c', { ':c': c3 })).n, 1, 'машина другого игрока на месте');
  assert.equal((await db.get(`SELECT count(*) AS n FROM sqlite_master WHERE type = 'trigger'`)).n, trg0, 'триггеры восстановлены');
  assert.deepEqual(await E.audit(db), [], 'балансы сходятся с журналом');
  // вернулся — играет как новый, без старого прогресса
  await E.ensureUser(db, { id: 2, username: 'gone', first_name: 'Gone' });
  assert.equal((await E.getUser(db, 2)).first_name, 'Gone');
});
