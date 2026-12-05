import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, setClock } from './db-shim.js';
import * as E from '../tgcloud/lib/engine.js';
import * as T from '../tgcloud/lib/tuning.js';
import * as R from '../tgcloud/lib/engine_drive.js';
import { applyTune, tunePrice, PART_IDS } from '../tgcloud/lib/tune.js';
import * as D from '../tgcloud/lib/drive.js';

let db, n = 0, clock = 0;
const op = () => 'op' + ++n;
const bal = async (u) => (await E.getUser(db, u)).balance;
const ok = async () => assert.deepEqual(await E.audit(db), []);
const give = async (u, car) => {
  await db.run(`INSERT INTO car_grants (op_id, user_id, car_id, source, created_at) VALUES (:o, :u, :c, 'admin', (SELECT now FROM v_now))`, { ':o': op(), ':u': u, ':c': car });
  return (await db.get('SELECT id FROM user_cars WHERE user_id = :u ORDER BY id DESC LIMIT 1', { ':u': u })).id;
};
beforeEach(async () => {
  db = makeDb(); n = 0; clock = 0; E.dropSettingsCache(); await E.migrate(db);
  await E.ensureUser(db, { id: 2, username: 'u2' }); await E.ensureUser(db, { id: 3, username: 'u3' });
  await E.ensureUser(db, { id: 9, username: 'adm' }, { admin: true });
  for (const u of [2, 3]) await E.adminAdjust(db, 9, u, 5_000_000, 'тест', 'seed' + u);
});

test('тюнинг: уровень по порядку, цена от стоимости машины списывается, до максимума 5', async () => {
  const car = await db.get('SELECT id, price, power FROM cars WHERE is_active = 1 AND price BETWEEN 20000 AND 60000 LIMIT 1');
  const uc = await give(2, car.id);
  const b0 = await bal(2);
  let v = await T.tuneBuy(db, 2, uc, 'engine', op());
  assert.equal(v.levels.engine, 1);
  assert.equal(await bal(2), b0 - tunePrice(car.price, 1));
  assert.ok(v.tuned.power > car.power);
  for (let l = 2; l <= 5; l++) v = await T.tuneBuy(db, 2, uc, 'engine', op());
  assert.equal(v.levels.engine, 5);
  assert.equal(v.parts.find((p) => p.id === 'engine').price, null);
  await assert.rejects(T.tuneBuy(db, 2, uc, 'engine', op()), (e) => e.code === 'TUNE_MAX');
  assert.equal(b0 - (await bal(2)), [1, 2, 3, 4, 5].reduce((s, l) => s + tunePrice(car.price, l), 0));
  // повтор с тем же op — без второго списания
  const b1 = await bal(2); const same = op();
  await T.tuneBuy(db, 2, uc, 'tires', same); await T.tuneBuy(db, 2, uc, 'tires', same);
  assert.equal(await bal(2), b1 - tunePrice(car.price, 1));
  await ok();
});

test('тюнинг: чужая машина, подделка цены и уровня, нехватка денег — отклоняются', async () => {
  const car = await db.get('SELECT id, price FROM cars WHERE is_active = 1 AND price > 100000 LIMIT 1');
  const uc = await give(2, car.id);
  await assert.rejects(T.tuneBuy(db, 3, uc, 'engine', op()), (e) => e.code === 'CAR_NOT_FOUND');
  await assert.rejects(db.run(`INSERT INTO tuning_buys (op_id, user_id, user_car_id, part, level, price, created_at) VALUES ('h1', 2, ${uc}, 'engine', 1, 1, (SELECT now FROM v_now))`));
  await assert.rejects(db.run(`INSERT INTO tuning_buys (op_id, user_id, user_car_id, part, level, price, created_at) VALUES ('h2', 2, ${uc}, 'engine', 3, ${tunePrice(car.price, 3)}, (SELECT now FROM v_now))`));
  await E.adminAdjust(db, 9, 2, -((await bal(2)) - 100), 'тест', 'drain');
  await assert.rejects(T.tuneBuy(db, 2, uc, 'engine', op()));
  assert.equal((await T.tuneView(db, 2, uc)).levels.engine, 0);
  await ok();
});

test('тюнинг: потолок +20 %, дешёвая машина не догоняет суперкар; шины важнее в снегу', () => {
  const cheap = { power: 150, max_speed: 190, accel_x100: 950, handling: 62, reliability: 82, body: 'hatch' };
  const sup = { power: 650, max_speed: 330, accel_x100: 290, handling: 88, reliability: 80, body: 'super' };
  const full = applyTune(cheap, Object.fromEntries(PART_IDS.map((p) => [p, 5])));
  // реальный потолок: +20 % мощности и −20 % времени разгона за полный тюнинг
  assert.equal(full.power, Math.round(cheap.power * 1.2));
  assert.equal(full.accel_x100, Math.round(cheap.accel_x100 * 0.8));
  assert.ok(full.brakeK <= 1.2 + 1e-9 && full.tireK <= 1.15 + 1e-9);
  assert.ok(T.carStrength(full) < T.carStrength(sup));
  const time = (car, wi) => { let t = 0; for (let k = 0; k < 4; k++) { const s = D.makeSeed(0, wi, 9 + k); const tr = D.buildTrack('circuit', s); t += D.simulateAi(tr, D.carParams(car, 'circuit', 0.5), D.aiDriver(s, 0.8)).ms; } return t; };
  const tires = applyTune(cheap, { tires: 5 });
  const gainSun = time(cheap, 0) - time(tires, 0), gainSnow = time(cheap, 4) - time(tires, 4);
  assert.ok(gainSnow > gainSun, `шины: в снегу выигрыш ${gainSnow} > на солнце ${gainSun}`);
});

test('тюнинг в заезде: уровни запоминаются при старте, пересчёт и повтор — с ними', async () => {
  const car = await db.get('SELECT * FROM cars WHERE is_active = 1 AND price BETWEEN 20000 AND 60000 LIMIT 1');
  const uc = await give(2, car.id);
  for (let i = 0; i < 3; i++) await T.tuneBuy(db, 2, uc, 'engine', op());
  const d = await R.driveStart(db, 2, { mode: 'bot', carId: uc, track: 'drag', stake: 1000, opId: op() });
  assert.ok(d.car.power > car.power, 'в заезде машина с тюнингом');
  await T.tuneBuy(db, 2, uc, 'engine', op()); // после старта — на этот заезд не влияет
  const tr = D.buildTrack(d.track, d.seed), cp = D.carParams(d.car, d.track, d.reaction);
  const ai = D.aiDriver(d.seed + 1, 0.9), st = D.newState(tr), inputs = []; let last = -1;
  while (!st.finished && st.tick < tr.maxTicks) { const m = D.aiMask(tr, cp, st, ai); if (m !== last) { inputs.push([st.tick + 1, m]); last = m; } D.step(tr, cp, st, m); }
  clock += 300; await setClock(db, clock);
  const f = await R.driveFinish(db, 2, { driveId: d.id, inputs });
  assert.equal(f.race.host_ms, st.ms, 'сервер считает с тюнингом на момент старта');
  await ok();
});

test('автозаезд: водитель-ИИ игрока проезжает на сервере, итог сразу, повтор с тем же op — без второго расчёта', async () => {
  const car = await db.get('SELECT * FROM cars WHERE is_active = 1 AND price BETWEEN 20000 AND 60000 LIMIT 1');
  const uc = await give(2, car.id);
  const b0 = await bal(2), o = op();
  const r = await R.driveAuto(db, 2, { mode: 'bot', carId: uc, track: 'circuit', stake: 1000, opId: o });
  assert.equal(r.drive.status, 'done');
  assert.ok(r.result.race && r.result.race.status === 'done', 'гонка с ботом завершена сразу');
  // по записанным нажатиям клиент получает то же время
  const tr = D.buildTrack(r.drive.track, r.drive.seed);
  const st = D.simulate(tr, D.carParams(r.drive.car, r.drive.track, r.drive.reaction), r.drive.inputs);
  assert.equal(st.finished ? st.ms : null, r.result.drive.ms);
  const won = r.result.race.winner_id === 2;
  assert.equal(await bal(2), won ? b0 + r.result.race.payout : b0 - 1000);
  const again = await R.driveAuto(db, 2, { mode: 'bot', carId: uc, track: 'circuit', stake: 1000, opId: o });
  assert.equal(again.drive.id, r.drive.id);
  assert.equal(await bal(2), won ? b0 + r.result.race.payout : b0 - 1000);
  // вызов и принятие вызова — тоже автоматически (старые вызовы открыты для проверки прежней механики)
  await db.run("UPDATE settings SET v = 1 WHERE k = 'legacy_pvp_open'");
  const uc3 = await give(3, car.id);
  const h = await R.driveAuto(db, 2, { mode: 'host', carId: uc, track: 'drag', stake: 2000, opId: op() });
  assert.equal(h.result.race.status, 'open');
  const g = await R.driveAuto(db, 3, { mode: 'guest', carId: uc3, raceId: h.result.race.id, opId: op() });
  assert.equal(g.result.race.status, 'done');
  assert.ok(g.drive.rival?.inputs?.length, 'соперник-призрак с нажатиями для показа на карте');
  await ok();
});
