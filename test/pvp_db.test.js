// PvP 1 на 1, этап 2: схема (миграция 71). Деньги, лимиты и журналы — только триггерами базы:
// ставки замораживаются и выплачиваются один раз, лимит пары не обойти, ELO и опыт пишутся в итог гонки,
// заморозка ставок по отметке до решения администратора, покупка опыта по таблице цен.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeDb, setClock } from './db-shim.js';
import * as E from '../tgcloud/lib/engine.js';
import * as U from '../tgcloud/lib/pvp_rules.js';
import { deleteAccount } from '../tgcloud/lib/reset.js';

let db, clock = 0, seq = 0;
const NOW = '(SELECT now FROM v_now)';
const tick = async (s) => { clock += s; await setClock(db, clock); };
const bal = async (u) => (await E.getUser(db, u)).balance;
const ok = async () => assert.deepEqual(await E.audit(db), []);
const give = async (u, car = 8) => {
  await db.run(`INSERT INTO car_grants (op_id, user_id, car_id, source, created_at) VALUES (:o, :u, :c, 'admin', ${NOW})`, { ':o': 'g' + ++seq, ':u': u, ':c': car });
  return (await db.get('SELECT id FROM user_cars WHERE user_id = :u ORDER BY id DESC LIMIT 1', { ':u': u })).id;
};
const CAR = {};
// комиссия победителя: VIP — pvp_fee_vip_bps (5%), без VIP — pvp_fee_bps (10%)
const fee = async (u) => (await db.get("SELECT v FROM settings WHERE k = CASE WHEN (SELECT is_vip FROM users WHERE id = :u) = 1 THEN 'pvp_fee_vip_bps' ELSE 'pvp_fee_bps' END", { ':u': u ?? 0 })).v;
const FEE_SQL = (p) => `CASE WHEN :m = 'stake' THEN (SELECT v FROM settings WHERE k = CASE WHEN (SELECT is_vip FROM users WHERE id = ${p}) = 1 THEN 'pvp_fee_vip_bps' ELSE 'pvp_fee_bps' END) END`;

async function mk(a, b, { mode = 'free', stake = 0, status = 'picking' } = {}) {
  const r = await db.run(
    `INSERT INTO pvp_matches (op_id, a, b, lo, hi, mode, stake, sim, fee_bps, fee_a, fee_b, track, weather, seed, status, created_at, deadline)
     VALUES (:o, :a, :b, min(:a, :b), max(:a, :b), :m, :s, 2, :f, ${FEE_SQL(':a')}, ${FEE_SQL(':b')}, 'city', 'rain', 4242, :st, ${NOW}, ${NOW} + 60)`,
    { ':o': 'm' + ++seq, ':a': a, ':b': b, ':m': mode, ':s': stake, ':f': mode === 'stake' ? (await db.get("SELECT v FROM settings WHERE k = 'race_pvp_fee_bps'")).v : 0, ':st': status });
  return r.lastInsertRowid;
}
// машины подставляются по игрокам матча
async function go(id, opts = {}) {
  const m = await db.get('SELECT a, b, mode FROM pvp_matches WHERE id = :i', { ':i': id });
  const ranked = opts.ranked ?? (m.mode === 'free' ? 1 : 0);
  return db.run(
    `UPDATE pvp_matches SET status = 'started', car_a = :ca, car_b = :cb, snap_a = '{}', snap_b = '{}', pts_a = 500, pts_b = 500, best_a = 600, best_b = 600, level_a = 0, level_b = 0, ranked = :r,
       elo_a = (SELECT elo FROM pvp_profile WHERE user_id = a), elo_b = (SELECT elo FROM pvp_profile WHERE user_id = b), started_at = ${NOW}
     WHERE id = :i AND status = 'picking'`,
    { ':i': id, ':r': ranked, ':ca': opts.carA ?? CAR[m.a], ':cb': opts.carB ?? CAR[m.b] });
}
async function finish(id, winner, { xa = 40, xb = 15 } = {}) {
  const m = await db.get('SELECT * FROM pvp_matches WHERE id = :i', { ':i': id });
  const games = async (u) => (await db.get('SELECT ranked FROM pvp_profile WHERE user_id = :u', { ':u': u })).ranked;
  const s = winner === -1 ? 0.5 : winner === 0 ? 1 : 0;
  const da = m.ranked ? U.eloDelta(m.elo_a, m.elo_b, s, await games(m.a)) : 0, dbb = m.ranked ? U.eloDelta(m.elo_b, m.elo_a, 1 - s, await games(m.b)) : 0;
  const friend = m.mode === 'friend';
  return db.run(
    `UPDATE pvp_matches SET status = 'done', winner = :w, ms_a = 60000, ms_b = 61000, close = 0, d_elo_a = :da, d_elo_b = :db, xp_a = :xa, xp_b = :xb, finished_at = ${NOW}
     WHERE id = :i AND status = 'started'`,
    { ':i': id, ':w': winner, ':da': da, ':db': dbb, ':xa': friend ? 0 : xa, ':xb': friend ? 0 : xb });
}
const cancel = (id, why = 'timeout') => db.run(`UPDATE pvp_matches SET status = 'cancelled', cancel_reason = :r, finished_at = ${NOW} WHERE id = :i`, { ':i': id, ':r': why });
const flag = (u, last = 1, blocks = 1) => db.run(
  `INSERT INTO pvp_flags (user_id, rule, rule_version, blocks_stakes, params, signal, elo_from, elo_to, last_match_id, status, created_at)
   VALUES (:u, 'loss_series', 1, :b, '{}', '{}', 1200, 1040, :l, :s, ${NOW})`, { ':u': u, ':l': last, ':b': blocks, ':s': blocks ? 'open' : 'info' });

beforeEach(async () => {
  db = makeDb(); clock = 0; seq = 0; E.dropSettingsCache();
  await E.migrate(db);
  for (const n of [2, 3, 4, 5]) { await E.ensureUser(db, { id: n, username: 'u' + n }); CAR[n] = await give(n); }
  await db.run('UPDATE users SET is_admin = 1 WHERE id = 5');
});

test('ставка: замораживается при создании, банк минус комиссия — победителю один раз, повтор итога невозможен', async () => {
  const b2 = await bal(2), b3 = await bal(3), f = await fee(2);
  const id = await mk(2, 3, { mode: 'stake', stake: 20_000 });
  assert.equal(await bal(2), b2 - 20_000); assert.equal(await bal(3), b3 - 20_000);
  await ok();
  await go(id); await finish(id, 0);
  const pot = Math.floor(40_000 * (10000 - f) / 10000);
  assert.equal(await bal(2), b2 - 20_000 + pot); assert.equal(await bal(3), b3 - 20_000);
  assert.equal((await finish(id, 1)).rowsAffected, 0, 'повтор итога ничего не меняет');
  await assert.rejects(db.run(`UPDATE pvp_matches SET status = 'done' WHERE id = :i`, { ':i': id }), /PVP_CLOSED/);
  await assert.rejects(db.run("UPDATE pvp_matches SET winner = 1 WHERE id = :i", { ':i': id }), /PVP_CLOSED/);
  await assert.rejects(db.run('DELETE FROM pvp_matches WHERE id = :i', { ':i': id }), /IMMUTABLE/);
  assert.equal(await bal(2), b2 - 20_000 + pot, 'выплата одна');
  assert.equal((await db.get("SELECT count(*) AS n FROM ledger WHERE kind = 'pvp_win'")).n, 1);
  assert.equal((await db.get('SELECT count(*) AS n FROM pvp_busy')).n, 0, 'оба свободны');
  await ok();
});

test('ставка: ничья (сошли оба) и отмена до старта возвращают ставки; без денег матч не создаётся', async () => {
  const b2 = await bal(2), b3 = await bal(3);
  const d = await mk(2, 3, { mode: 'stake', stake: 5000 }); await go(d); await finish(d, -1, { xa: 5, xb: 5 });
  assert.equal(await bal(2), b2); assert.equal(await bal(3), b3);
  const c = await mk(2, 3, { mode: 'stake', stake: 5000, status: 'confirm' });
  await assert.rejects(db.run(`UPDATE pvp_matches SET status = 'cancelled', finished_at = ${NOW} WHERE id = :i`, { ':i': c }), /PVP_BAD/, 'причина отмены обязательна');
  await cancel(c, 'not_confirmed');
  assert.equal(await bal(2), b2); assert.equal(await bal(3), b3);
  assert.equal((await go(c)).rowsAffected, 0);
  await assert.rejects(db.run(`UPDATE pvp_matches SET status = 'started' WHERE id = :i`, { ':i': c }), /PVP_CLOSED/);
  // у игрока 4 не хватает денег — ничего не меняется
  await db.run(`INSERT INTO admin_adjusts (op_id, admin_id, user_id, delta, reason, created_at) VALUES ('adj1', 5, 4, :d, 't', ${NOW})`, { ':d': -(await bal(4)) + 100 });
  const b4 = await bal(4);
  await assert.rejects(mk(2, 4, { mode: 'stake', stake: 5000 }));
  assert.equal(await bal(2), b2); assert.equal(await bal(4), b4);
  assert.equal((await db.get('SELECT count(*) AS n FROM pvp_busy')).n, 0);
  // ставка вне пределов
  await assert.rejects(mk(2, 3, { mode: 'stake', stake: 100 }), /BAD_STAKE/);
  await assert.rejects(mk(2, 3, { mode: 'free', stake: 500 }), /CHECK/);
  await ok();
});

test('один игрок — одна активная гонка; после старта машины, уровни и ELO не меняются, отмена невозможна', async () => {
  const id = await mk(2, 3);
  await assert.rejects(mk(2, 4), /PVP_BUSY/);
  await assert.rejects(mk(4, 3), /PVP_BUSY/);
  await assert.rejects(db.run(`INSERT INTO pvp_queue (user_id, mode, stake, cls, started_at, seen_at) VALUES (2, 'free', 0, 3, ${NOW}, ${NOW})`), /PVP_BUSY/);
  await assert.rejects(go(id, { carA: CAR[3] }), /PVP_NO_CAR/, 'чужая машина');
  await go(id);
  await assert.rejects(db.run('UPDATE pvp_matches SET car_a = :c WHERE id = :i', { ':c': await give(2), ':i': id }), /PVP_STARTED/);
  await assert.rejects(db.run('UPDATE pvp_matches SET level_a = 30 WHERE id = :i', { ':i': id }), /PVP_STARTED/);
  await assert.rejects(db.run("UPDATE pvp_matches SET track = 'drag' WHERE id = :i", { ':i': id }), /PVP_FIXED/);
  await assert.rejects(cancel(id), /PVP_BAD_STATUS/);
  await assert.rejects(db.run('DELETE FROM pvp_busy WHERE user_id = 2').then(() => E.audit(db)).then((p) => { if (p.length) throw new Error('AUDIT ' + p[0].kind); }), /pvp_busy_mismatch/);
});

test('проданную машину выставить нельзя; ELO на старте должен совпадать с профилем', async () => {
  const id = await mk(2, 3);
  await E.sellCar(db, 2, CAR[2]);
  await assert.rejects(go(id), /PVP_NO_CAR/);
  CAR[2] = await give(2);
  await assert.rejects(db.run(`UPDATE pvp_matches SET status = 'started', car_a = :a, car_b = :b, snap_a = '{}', snap_b = '{}', pts_a = 500, pts_b = 500, best_a = 600, best_b = 600, level_a = 0, level_b = 0,
      elo_a = 1500, elo_b = 1000, started_at = ${NOW} WHERE id = :i`, { ':a': CAR[2], ':b': CAR[3], ':i': id }), /PVP_BAD/);
});

test('лимит пары на ставки: 10 начавшихся гонок за скользящие 24 ч, обе стороны; отмена до старта слот не тратит', async () => {
  const N = U.STAKE_PAIR_DAY;
  assert.equal(N, 10);
  const play = async (a, b) => { const id = await mk(a, b, { mode: 'stake', stake: 5000 }); await go(id); await finish(id, 0); return id; };
  // отменённые до старта не считаются
  for (let i = 0; i < 5; i++) await cancel(await mk(2, 3, { mode: 'stake', stake: 5000 }), 'left');
  await play(2, 3);
  for (let i = 1; i < N; i++) { await tick(60); await play(i % 2 ? 3 : 2, i % 2 ? 2 : 3); }
  const b2 = await bal(2), b3 = await bal(3);
  const over = await mk(2, 3, { mode: 'stake', stake: 5000 });
  await assert.rejects(go(over), /PAIR_STAKE_LIMIT/);
  assert.equal((await db.get('SELECT status FROM pvp_matches WHERE id = :i', { ':i': over })).status, 'picking', 'старт откатился целиком');
  await cancel(over, 'pair_limit');
  assert.equal(await bal(2), b2); assert.equal(await bal(3), b3);
  // гонки без ставки лимит ставок не трогают
  const free = await mk(3, 2); await go(free, { ranked: 0 }); await finish(free, 1);
  // ровно через 24 ч после первой — освобождается один слот; за секунду до — нет
  await tick(86400 - 60 * (N - 1) - 1);
  const x = await mk(2, 3, { mode: 'stake', stake: 5000 });
  await assert.rejects(go(x), /PAIR_STAKE_LIMIT/);
  await tick(1); await go(x); await finish(x, 1);
  const y = await mk(3, 2, { mode: 'stake', stake: 5000 });
  await assert.rejects(go(y), /PAIR_STAKE_LIMIT/, 'вторая ещё в окне');
  await tick(60); await go(y, { ranked: 0 }); await finish(y, 0);
  // другая пара не затронута
  await play(2, 4); await play(4, 2);
  // в любом окне 24 ч у пары не больше N начавшихся гонок на ставки
  const st = (await db.all("SELECT started_at FROM pvp_matches WHERE mode = 'stake' AND lo = 2 AND hi = 3 AND started_at IS NOT NULL ORDER BY started_at")).map((r) => r.started_at);
  assert.equal(st.length, N + 2);
  for (let i = N; i < st.length; i++) assert.ok(st[i] - st[i - N] >= 86400);
  await ok();
});

test('комиссия ставки — по победителю: VIP 5%, без VIP 10%; ставка фиксируется при создании матча', async () => {
  await db.run('UPDATE users SET is_vip = 1 WHERE id = 2');
  assert.equal(await fee(2), 500); assert.equal(await fee(3), 1000);
  const b2 = await bal(2), b3 = await bal(3);
  const v = await mk(2, 3, { mode: 'stake', stake: 20_000 }); await go(v); await finish(v, 0);
  assert.equal(await bal(2), b2 - 20_000 + 38_000, 'VIP получает банк минус 5%');
  const n = await mk(2, 3, { mode: 'stake', stake: 20_000 }); await go(n); await finish(n, 1);
  assert.equal(await bal(3), b3 - 40_000 + 36_000, 'без VIP — банк минус 10%');
  const m = await db.get('SELECT * FROM pvp_matches WHERE id = :i', { ':i': v });
  assert.equal(U.potFor(m, 0), 38_000); assert.equal(U.potFor(m, 1), 36_000);
  // подделать комиссию нельзя ни при создании, ни потом
  await assert.rejects(db.run(`INSERT INTO pvp_matches (op_id, a, b, lo, hi, mode, stake, sim, fee_bps, fee_a, fee_b, track, weather, seed, status, created_at, deadline)
    VALUES ('fake', 3, 4, 3, 4, 'stake', 5000, 2, 500, 500, 500, 'city', 'rain', 1, 'picking', ${NOW}, ${NOW} + 60)`), /PVP_BAD_FEE/);
  await assert.rejects(db.run(`INSERT INTO pvp_matches (op_id, a, b, lo, hi, mode, stake, sim, fee_bps, fee_a, fee_b, track, weather, seed, status, created_at, deadline)
    VALUES ('fake2', 3, 4, 3, 4, 'free', 0, 2, 0, 1000, NULL, 'city', 'rain', 1, 'picking', ${NOW}, ${NOW} + 60)`), /PVP_BAD_FEE/);
  const p = await mk(3, 4, { mode: 'stake', stake: 5000 });
  await assert.rejects(db.run('UPDATE pvp_matches SET fee_a = 0 WHERE id = :i', { ':i': p }), /PVP_FIXED/);
  // VIP, купленный после создания матча, комиссию этого матча не меняет
  await db.run('UPDATE users SET is_vip = 1 WHERE id = 3');
  const b3x = await bal(3); await go(p); await finish(p, 0);
  assert.equal(await bal(3), b3x + 9000);
  await ok();
});

test('авария: разбитая машина (эпик и ниже) уходит из гаража по итогу гонки; легендарную и доехавшую разбить нельзя', async () => {
  // у 2 — эпическая (машина 8), у 3 — легендарная (16)
  CAR[3] = await give(3, 16);
  const done = (id, set) => db.run(`UPDATE pvp_matches SET status = 'done', winner = :w, ms_a = :ma, ms_b = :mb, close = 0, d_elo_a = 0, d_elo_b = 0, xp_a = 0, xp_b = 0,
      wreck_a = :wa, wreck_b = :wb, finished_at = ${NOW} WHERE id = :i AND status = 'started'`, { ':i': id, ':w': 1, ':ma': null, ':mb': 60000, ':wa': 0, ':wb': 0, ...set });
  // старая модель матча при создании не допускается
  await assert.rejects(db.run(`INSERT INTO pvp_matches (op_id, a, b, lo, hi, mode, stake, sim, fee_bps, track, weather, seed, status, created_at, deadline)
    VALUES ('old', 2, 3, 2, 3, 'free', 0, 1, 0, 'city', 'rain', 1, 'picking', ${NOW}, ${NOW} + 60)`), /PVP_BAD/);
  const id = await mk(2, 3, { mode: 'stake', stake: 5000 }); await go(id, { ranked: 0 });
  await assert.rejects(db.run('UPDATE pvp_matches SET sim = 1 WHERE id = :i', { ':i': id }), /PVP_FIXED|PVP_STARTED/);
  await assert.rejects(done(id, { ':wb': 1 }), /PVP_BAD/, 'доехавшую машину не разбить');
  await assert.rejects(done(id, { ':w': 0, ':ma': 60000, ':mb': null, ':wb': 1 }), /PVP_BAD/, 'легендарную не разбить');
  await assert.rejects(db.run(`INSERT INTO pvp_wrecks (user_car_id, match_id, user_id, car_id, created_at) VALUES (:c, :m, 2, 8, ${NOW})`, { ':c': CAR[2], ':m': id }), /PVP_BAD/, 'без итога гонки — нельзя');
  await db.run('UPDATE user_cars SET locked = 1 WHERE id = :c', { ':c': CAR[2] });
  const b2 = await bal(2), b3 = await bal(3);
  await done(id, { ':wa': 1 });
  const uc = await db.get('SELECT status, sold_amount, locked FROM user_cars WHERE id = :c', { ':c': CAR[2] });
  assert.equal(uc.status, 'sold'); assert.equal(uc.sold_amount, 0); assert.equal(uc.locked, 0, 'замок от продажи от аварии не спасает');
  assert.deepEqual(await db.get('SELECT match_id, user_id, car_id FROM pvp_wrecks WHERE user_car_id = :c', { ':c': CAR[2] }), { match_id: id, user_id: 2, car_id: 8 });
  assert.equal(await bal(2), b2, 'проигравший ничего не получает'); assert.ok(await bal(3) > b3, 'выплата победителю как обычно');
  await assert.rejects(db.run('DELETE FROM pvp_wrecks'), /IMMUTABLE/);
  await assert.rejects(go(await mk(2, 4)), /PVP_NO_CAR/, 'разбитую машину не выставить');
  await ok();
});

test('ELO: первые 10 рейтинговых гонок пары за 24 ч меняют рейтинг, дальше гонка идёт без рейтинга; журнал и профиль сходятся', async () => {
  const N = U.ELO_PAIR_DAY;
  assert.equal(N, 10);
  for (let i = 0; i < N; i++) { const id = await mk(2, 3); await go(id); await finish(id, 0); }
  const p2 = await db.get('SELECT * FROM pvp_profile WHERE user_id = 2'), p3 = await db.get('SELECT * FROM pvp_profile WHERE user_id = 3');
  assert.equal(p2.ranked, N); assert.equal(p2.wins, N); assert.ok(p2.elo > 1000 && p3.elo < 1000);
  const last = await db.get('SELECT elo_after FROM pvp_elo_log WHERE user_id = 2 ORDER BY match_id DESC LIMIT 1');
  assert.equal(p2.elo, last.elo_after);
  const third = await mk(3, 2);
  await assert.rejects(go(third), /PVP_RANKED_LIMIT/);
  await go(third, { ranked: 0 }); await finish(third, 0);
  assert.equal((await db.get('SELECT elo FROM pvp_profile WHERE user_id = 2')).elo, p2.elo, 'гонка сверх лимита рейтинг не меняет');
  assert.equal((await db.get('SELECT races FROM pvp_profile WHERE user_id = 2')).races, N + 1);
  assert.equal((await db.get('SELECT count(*) AS n FROM pvp_elo_log')).n, 2 * N);
  await assert.rejects(db.run('UPDATE pvp_elo_log SET elo_after = 5000'), /IMMUTABLE/);
  await assert.rejects(db.run('DELETE FROM pvp_elo_log'), /IMMUTABLE/);
  // нерейтинговая гонка с ненулевым изменением отклоняется; изменение больше K — тоже
  const f = await mk(2, 4); await go(f, { ranked: 0 });
  await assert.rejects(db.run(`UPDATE pvp_matches SET status = 'done', winner = 0, d_elo_a = 5, d_elo_b = -5, xp_a = 40, xp_b = 15, finished_at = ${NOW} WHERE id = :i`, { ':i': f }), /PVP_BAD/);
  await finish(f, 0);
  const g = await mk(2, 4); await go(g);
  await assert.rejects(db.run(`UPDATE pvp_matches SET status = 'done', winner = 0, d_elo_a = 41, d_elo_b = -41, xp_a = 40, xp_b = 15, finished_at = ${NOW} WHERE id = :i`, { ':i': g }), /PVP_BAD/);
  await finish(g, 1);
  // пол рейтинга 100
  await db.run("UPDATE pvp_profile SET elo = 110 WHERE user_id = 4");
  await db.run(`INSERT INTO pvp_elo_log (match_id, user_id, elo_before, elo_after, created_at) VALUES (999999, 4, 0, 110, ${NOW} + 1)`);
  await tick(5);
  const h = await mk(4, 3); await go(h); await finish(h, 1);
  const p4 = await db.get('SELECT elo FROM pvp_profile WHERE user_id = 4');
  assert.equal(p4.elo, Math.max(100, 110 + U.eloDelta(110, (await db.get('SELECT elo_b FROM pvp_matches WHERE id = :i', { ':i': h })).elo_b, 0, 1)));
  await ok();
});

test('вызов друга: без рейтинга, без ставки, без опыта', async () => {
  const id = await mk(2, 3, { mode: 'friend' });
  await assert.rejects(go(id, { ranked: 1 }), /PVP_BAD/);
  await go(id);
  await assert.rejects(db.run(`UPDATE pvp_matches SET status = 'done', winner = 0, d_elo_a = 0, d_elo_b = 0, xp_a = 40, xp_b = 15, finished_at = ${NOW} WHERE id = :i`, { ':i': id }), /PVP_BAD/);
  await finish(id, 0);
  const p = await db.get('SELECT elo, xp_earned, ranked, races FROM pvp_profile WHERE user_id = 2');
  assert.deepEqual(p, { elo: 1000, xp_earned: 0, ranked: 0, races: 1 });
  await assert.rejects(mk(2, 3, { mode: 'friend', stake: 500 }), /CHECK/);
  await ok();
});

test('заморозка ставок по отметке: только ставки, до решения администратора; решение с комментарием и в журнал полей', async () => {
  await flag(2);
  await assert.rejects(db.run(`INSERT INTO pvp_queue (user_id, mode, stake, cls, started_at, seen_at) VALUES (2, 'stake', 5000, 3, ${NOW}, ${NOW})`), /STAKE_REVIEW/);
  await assert.rejects(mk(3, 2, { mode: 'stake', stake: 5000 }), /STAKE_REVIEW/);
  // гонки без ставки доступны, ELO/деньги/опыт не трогаются
  const f = await mk(2, 3); await go(f); await finish(f, 0);
  await db.run(`INSERT INTO pvp_queue (user_id, mode, stake, cls, started_at, seen_at) VALUES (2, 'free', 0, 3, ${NOW}, ${NOW})`);
  await db.run('DELETE FROM pvp_queue WHERE user_id = 2');
  // автоснятия нет: через 30 дней всё ещё заморожено
  await tick(30 * 86400);
  await assert.rejects(mk(2, 3, { mode: 'stake', stake: 5000 }), /STAKE_REVIEW/);
  const fl = await db.get('SELECT id FROM pvp_flags WHERE user_id = 2');
  // решает только администратор; «оставить» — с комментарием; поля отметки не переписать; удалить нельзя
  await assert.rejects(db.run(`UPDATE pvp_flags SET status = 'cleared', decided_by = 3, decided_at = ${NOW} WHERE id = :i`, { ':i': fl.id }), /NOT_ADMIN/);
  await assert.rejects(db.run(`UPDATE pvp_flags SET status = 'upheld', decided_by = 5, decided_at = ${NOW}, note = ' ' WHERE id = :i`, { ':i': fl.id }), /FLAG_NOTE/);
  await assert.rejects(db.run(`UPDATE pvp_flags SET signal = '{"x":1}' WHERE id = :i`, { ':i': fl.id }), /PVP_FIXED/);
  await assert.rejects(db.run('DELETE FROM pvp_flags'), /IMMUTABLE/);
  await db.run(`UPDATE pvp_flags SET status = 'upheld', decided_by = 5, decided_at = ${NOW}, note = 'проверено, серия намеренная' WHERE id = :i`, { ':i': fl.id });
  await assert.rejects(mk(2, 3, { mode: 'stake', stake: 5000 }), /STAKE_REVIEW/, '«оставить» — ставки закрыты');
  await assert.rejects(db.run(`UPDATE pvp_flags SET status = 'open' WHERE id = :i`, { ':i': fl.id }), /FLAG_BAD_STATUS/);
  await db.run(`UPDATE pvp_flags SET status = 'cleared', decided_by = 5, decided_at = ${NOW}, note = 'снято' WHERE id = :i`, { ':i': fl.id });
  const s = await mk(2, 3, { mode: 'stake', stake: 5000 }); await go(s); await finish(s, 1);
  // повторная отметка на тех же гонках невозможна (та же последняя гонка)
  await assert.rejects(flag(2, 1), /UNIQUE/);
  // сигналы «только для отчёта» ставки не блокируют
  await flag(3, 7, 0);
  const t = await mk(2, 3, { mode: 'stake', stake: 5000 }); await go(t); await finish(t, 1);
  // отметку, поставленную во время гонки на ставку, проверяет и старт
  const u = await mk(2, 4, { mode: 'stake', stake: 5000 }); await flag(4, 9);
  await assert.rejects(go(u), /STAKE_REVIEW/); await cancel(u, 'stake_review');
  await ok();
});

test('покупка опыта: $1 за единицу, без условия «не больше заработанного», не выше 30 уровня', async () => {
  const id = await mk(2, 3); await go(id); await finish(id, 0, { xa: 45, xb: 15 });
  await db.run('UPDATE pvp_profile SET xp_earned = 1000 WHERE user_id = 2');
  const buy = (n, total, price) => db.run(`INSERT INTO pvp_xp_buys (user_id, total_before, amount, price, created_at) VALUES (2, :t, :n, :p, ${NOW})`, { ':t': total, ':n': n, ':p': price });
  const b = await bal(2);
  assert.equal(U.xpCost(1000, 100).cost, 100, '$1 за единицу опыта');
  await assert.rejects(buy(100, 1000, U.xpCost(1000, 100).cost - 1), /XP_PRICE/);
  await assert.rejects(buy(100, 999, U.xpCost(999, 100).cost), /XP_CHANGED/, 'опыт изменился — повторный запрос не пройдёт');
  await buy(1001, 1000, U.xpCost(1000, 1001).cost);
  await buy(600, 2001, U.xpCost(2001, 600).cost);
  assert.equal(await bal(2), b - 1001 - 600);
  const pr = await db.get('SELECT xp_earned, xp_paid, xp_bought FROM pvp_profile WHERE user_id = 2');
  assert.deepEqual({ ...pr }, { xp_earned: 1000, xp_paid: 0, xp_bought: 1601 }, 'купить больше заработанного можно');
  await assert.rejects(db.run('UPDATE pvp_profile SET xp_bought = 0 WHERE user_id = 2'), /PVP_BAD/, 'купленный опыт не уменьшается');
  // потолок 30 уровня
  await db.run('UPDATE pvp_profile SET xp_earned = 30000 WHERE user_id = 3');
  const big = U.xpCost(30000, 15000);
  assert.equal(big.bought, 15000);
  await db.run(`INSERT INTO admin_adjusts (op_id, admin_id, user_id, delta, reason, created_at) VALUES ('adj2', 5, 3, :d, 't', ${NOW})`, { ':d': big.cost });
  await assert.rejects(db.run(`INSERT INTO pvp_xp_buys (user_id, total_before, amount, price, created_at) VALUES (3, 30000, 15001, :p, ${NOW})`, { ':p': U.xpCost(30000, 15001).cost }), /XP_LIMIT|XP_PRICE/);
  await db.run(`INSERT INTO pvp_xp_buys (user_id, total_before, amount, price, created_at) VALUES (3, 30000, 15000, :p, ${NOW})`, { ':p': big.cost });
  assert.equal(U.levelOf(45000), 30);
  // цены в базе совпадают с формулой на всех уровнях
  for (const [t, n] of [[0, 1], [0, 50], [49, 2], [12345, 678], [44000, 1000], [0, 22500]]) {
    const r = await db.get(`SELECT ((SELECT cum_milli + (:x - xp_from) * unit_milli FROM pvp_xp_levels WHERE xp_from <= :x ORDER BY xp_from DESC LIMIT 1)
      - (SELECT cum_milli + (:t - xp_from) * unit_milli FROM pvp_xp_levels WHERE xp_from <= :t ORDER BY xp_from DESC LIMIT 1) + 999) / 1000 AS p`, { ':x': BigInt(t + n), ':t': BigInt(t) });
    assert.equal(r.p, U.xpCost(t, n).cost, `${t}+${n}`);
  }
  await assert.rejects(db.run('UPDATE pvp_xp_buys SET price = 1'), /IMMUTABLE/);
  assert.ok((await db.get("SELECT count(*) AS n FROM ledger WHERE kind = 'pvp_xp'")).n === 3);
  await ok();
});

test('удаление аккаунта во время гонки на ставку отклоняется', async () => {
  const id = await mk(2, 3, { mode: 'stake', stake: 5000 });
  await assert.rejects(deleteAccount(db, 3, 5, 'del1'), /PVP_BUSY/);
  await cancel(id, 'left');
  await deleteAccount(db, 3, 5, 'del2');
  await ok();
});

// Параллельные процессы на одном файле базы: каждый в цикле создаёт матч на ставку для одной пары, стартует и завершает.
// Сколько бы попыток ни шло одновременно, стартовать за 24 ч могут ровно 2 гонки, деньги сходятся.
test('параллельные процессы: лимит пары и выплаты держатся под нагрузкой', { timeout: 120_000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pvp-'));
  const file = path.join(dir, 'db.sqlite');
  const { DatabaseSync } = await import('node:sqlite');
  const raw = new DatabaseSync(file);
  raw.exec('PRAGMA journal_mode = WAL');
  const fdb = { async run(q, p) { const r = raw.prepare(q).run(p ?? {}); return { rowsAffected: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) }; },
    async all(q, p) { return raw.prepare(q).all(p ?? {}).map((r) => ({ ...r })); }, async get(q, p) { const r = raw.prepare(q).get(p ?? {}); return r ? { ...r } : null; } };
  E.dropSettingsCache(); await E.migrate(fdb);
  for (const n of [2, 3]) await E.ensureUser(fdb, { id: n, username: 'u' + n });
  for (const n of [2, 3]) await fdb.run(`INSERT INTO car_grants (op_id, user_id, car_id, source, created_at) VALUES (:o, :u, 8, 'admin', ${NOW})`, { ':o': 'pg' + n, ':u': n });
  raw.close();
  const worker = path.join(dir, 'w.mjs');
  fs.writeFileSync(worker, `
    import { DatabaseSync } from 'node:sqlite';
    const db = new DatabaseSync(process.argv[2]); db.exec('PRAGMA busy_timeout = 5000');
    const id = Number(process.argv[3]); const out = { started: 0, errors: {} };
    const NOW = '(SELECT now FROM v_now)';
    for (let i = 0; i < 40; i++) {
      try {
        const [a, b] = (i + id) % 2 ? [2, 3] : [3, 2];
        const r = db.prepare(\`INSERT INTO pvp_matches (op_id, a, b, lo, hi, mode, stake, sim, fee_bps, fee_a, fee_b, track, weather, seed, status, created_at, deadline)
          VALUES (?, ?, ?, 2, 3, 'stake', 5000, 2, (SELECT v FROM settings WHERE k = 'race_pvp_fee_bps'), (SELECT v FROM settings WHERE k = 'pvp_fee_bps'), (SELECT v FROM settings WHERE k = 'pvp_fee_bps'), 'drag', 'sun', 1, 'picking', \${NOW}, \${NOW} + 60)\`).run('w' + id + ':' + i, a, b);
        const m = Number(r.lastInsertRowid);
        try {
          db.prepare(\`UPDATE pvp_matches SET status = 'started', car_a = (SELECT id FROM user_cars WHERE user_id = a), car_b = (SELECT id FROM user_cars WHERE user_id = b),
            snap_a = '{}', snap_b = '{}', pts_a = 500, pts_b = 500, best_a = 600, best_b = 600, level_a = 0, level_b = 0, ranked = 0, elo_a = (SELECT elo FROM pvp_profile WHERE user_id = a),
            elo_b = (SELECT elo FROM pvp_profile WHERE user_id = b), started_at = \${NOW} WHERE id = ? AND status = 'picking'\`).run(m);
          out.started++;
          db.prepare(\`UPDATE pvp_matches SET status = 'done', winner = 0, d_elo_a = 0, d_elo_b = 0, xp_a = 40, xp_b = 15, finished_at = \${NOW} WHERE id = ?\`).run(m);
        } catch (e) {
          out.errors[e.message] = (out.errors[e.message] ?? 0) + 1;
          db.prepare(\`UPDATE pvp_matches SET status = 'cancelled', cancel_reason = 'limit', finished_at = \${NOW} WHERE id = ?\`).run(m);
        }
      } catch (e) { const k = e.message.replace(/[0-9]+/g, ''); out.errors[k] = (out.errors[k] ?? 0) + 1; }
    }
    console.log(JSON.stringify(out));`);
  const runOne = (i) => new Promise((res, rej) => {
    const p = spawn(process.execPath, [worker, file, String(i)], { stdio: ['ignore', 'pipe', 'pipe'] });
    let o = '', e = ''; p.stdout.on('data', (d) => (o += d)); p.stderr.on('data', (d) => (e += d));
    p.on('exit', (c) => (c ? rej(new Error(e)) : res(JSON.parse(o.trim().split('\n').pop()))));
  });
  const res = await Promise.all([0, 1, 2, 3, 4, 5].map(runOne));
  const started = res.reduce((s, r) => s + r.started, 0);
  assert.equal(started, 10, JSON.stringify(res));
  const raw2 = new DatabaseSync(file);
  const fdb2 = { ...fdb, async all(q, p) { return raw2.prepare(q).all(p ?? {}).map((r) => ({ ...r })); }, async get(q, p) { const r = raw2.prepare(q).get(p ?? {}); return r ? { ...r } : null; } };
  assert.equal(raw2.prepare("SELECT count(*) AS n FROM pvp_matches WHERE started_at IS NOT NULL").get().n, 10);
  assert.equal(raw2.prepare("SELECT count(*) AS n FROM pvp_matches WHERE status IN ('confirm', 'picking', 'started')").get().n, 0);
  assert.deepEqual(await E.audit(fdb2), []);
  raw2.close(); fs.rmSync(dir, { recursive: true, force: true });
});
