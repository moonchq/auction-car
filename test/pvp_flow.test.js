// PvP 1 на 1, этап 3: серверная логика целиком — поиск по ELO с расширением окна, фоновый поиск и подтверждение,
// выбор машин и автовыбор, гонка и итог, ставки, лимиты пары, досчёт после сбоя, вызов друга, покупка опыта,
// отметки антиабуза, отчёт и решения администратора.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, setClock } from './db-shim.js';
import * as E from '../tgcloud/lib/engine.js';
import * as P from '../tgcloud/lib/pvp.js';
import * as U from '../tgcloud/lib/pvp_rules.js';
import * as R from '../tgcloud/lib/pvp_race.js';
import * as G from '../tgcloud/lib/engine3.js';
import * as B from '../tgcloud/lib/botui.js';
import { statsView } from '../tgcloud/lib/views.js';

let db, clock = 0, seq = 0;
const NOW = '(SELECT now FROM v_now)';
const tick = async (s) => { clock += s; await setClock(db, clock); };
const bal = async (u) => (await E.getUser(db, u)).balance;
const ok = async () => assert.deepEqual(await E.audit(db), []);
const give = async (u, car) => {
  await db.run(`INSERT INTO car_grants (op_id, user_id, car_id, source, created_at) VALUES (:o, :u, :c, 'admin', ${NOW})`, { ':o': 'g' + ++seq, ':u': u, ':c': car });
  return (await db.get('SELECT id FROM user_cars WHERE user_id = :u ORDER BY id DESC LIMIT 1', { ':u': u })).id;
};
let STRONG, WEAK;
const UC = {};
const busyMatch = async (u) => (await db.get('SELECT match_id FROM pvp_busy WHERE user_id = :u', { ':u': u }))?.match_id;
const match = (id) => db.get('SELECT * FROM pvp_matches WHERE id = :i', { ':i': id });
// оба выбрали — гонка сразу
// пара сводится, когда окно подбора дорастёт до разницы их рейтингов (оба «в приложении»)
async function meet(a, b) {
  for (let k = 0; k < 12 && !(await busyMatch(a)); k++) { await tick(10); await P.state(db, a); await P.state(db, b); await P.pvpTick(db); }
  return busyMatch(a);
}
// авария (редко) разбивает обычную/редкую/эпическую машину — для следующих гонок теста выдаём такую же заново
async function alive(u, kind) {
  const r = await db.get('SELECT status FROM user_cars WHERE id = :c', { ':c': UC[u][kind] });
  if (r?.status !== 'owned') UC[u][kind] = await give(u, kind === 'weak' ? WEAK : STRONG);
  return UC[u][kind];
}
async function race(a, b, { carA, carB } = {}) {
  const id = await meet(a, b);
  await P.pick(db, a, id, carA ?? await alive(a, 'weak'));
  await P.pick(db, b, id, carB ?? await alive(b, 'weak'));
  return match(id);
}
const setElo = async (u, elo) => {
  await P.profile(db, u);
  await db.run('UPDATE pvp_profile SET elo = :e WHERE user_id = :u', { ':e': elo, ':u': u });
  await db.run(`INSERT INTO pvp_elo_log (match_id, user_id, elo_before, elo_after, created_at) VALUES (:m, :u, 1000, :e, ${NOW} - 86400 * 30)`, { ':m': 900000 + u, ':u': u, ':e': elo });
};

beforeEach(async () => {
  db = makeDb(); clock = 0; seq = 0; E.dropSettingsCache();
  await E.migrate(db);
  STRONG = (await db.get('SELECT id FROM cars WHERE is_active = 1 ORDER BY price DESC LIMIT 1')).id;
  WEAK = (await db.get('SELECT id FROM cars WHERE is_active = 1 AND max_speed IS NOT NULL ORDER BY price LIMIT 1')).id;
  for (let n = 2; n <= 9; n++) {
    await E.ensureUser(db, { id: n, username: 'u' + n });
    UC[n] = { weak: await give(n, WEAK), strong: await give(n, STRONG) };
  }
  await db.run('UPDATE users SET is_admin = 1 WHERE id = 9');
});

test('поиск в приложении: равные рейтинги сводятся сразу, трасса и погода видны, выбор машин, гонка, итог, ELO и опыт', async () => {
  const s2 = await P.join(db, 2, { mode: 'free' });
  assert.ok(s2.queue && !s2.match);
  const s3 = await P.join(db, 3, { mode: 'free' });
  assert.equal(s3.queue, null);
  assert.equal(s3.match.status, 'picking');
  assert.ok(R.TRACK_IDS.includes(s3.match.track) && R.WEATHER_IDS.includes(s3.match.weather));
  assert.equal(s3.match.deadline_in, U.PICK_S);
  assert.equal(s3.match.cars[0].pts >= s3.match.cars[1].pts, true, 'машины отсортированы по силе на трассе');
  await assert.rejects(P.join(db, 2, { mode: 'free' }), { code: 'PVP_BUSY' });
  const id = s3.match.id;
  const v1 = await P.pick(db, 2, id, UC[2].strong);
  assert.equal(v1.opponent_picked, false);
  assert.equal((await P.matchView(db, 3, id)).opponent_picked, true, 'видно только, что соперник выбрал, но не что');
  await assert.rejects(P.pick(db, 3, id, UC[2].weak), { code: 'CAR_NOT_FOUND' });
  const v = await P.pick(db, 3, id, UC[3].weak);
  assert.equal(v.status, 'done');
  const m = await match(id);
  assert.equal(m.ranked, 1);
  const p2 = await P.profile(db, 2), p3 = await P.profile(db, 3);
  assert.equal(p2.elo + p3.elo, 2000, 'равные K — сумма сохраняется');
  assert.equal(p2.races, 1); assert.equal(p2.xp_earned, m.xp_a);
  assert.ok([40, 45, 15, 20, 5].includes(m.xp_a));
  // гонку видит каждый: свои личные события и общие
  const r2 = await P.matchView(db, 2, id), r3 = await P.matchView(db, 3, id);
  assert.ok(r2.race.log.every((e) => e.who === 'both' || e.car === 0));
  assert.ok(r3.race.log.every((e) => e.who === 'both' || e.car === 1));
  assert.equal(r2.won, m.winner === 0);
  assert.equal((await P.history(db, 2)).length, 1);
  // для проигрывания на карте: участки трассы совпадают с отрезками времени, итог и изменения для обоих
  assert.equal(r2.sectors.length, r2.race.splits[0].length);
  assert.equal(r2.sectors.length, r2.race.splits[1].length);
  assert.deepEqual(r2.d_elo, [m.d_elo_a, m.d_elo_b]);
  assert.equal(r3.xp, m.xp_b);
  const h = (await P.history(db, 3))[0];
  assert.equal(h.result, m.winner === 1 ? 'win' : m.winner === -1 ? 'draw' : 'loss');
  assert.equal(h.opponent.id, 2);
  // ELO и гонки 1 на 1 видны в профиле (своём и чужом)
  const pv = (await G.playerView(db, 3, 2)).pvp;
  assert.deepEqual(pv, { elo: p2.elo, races: 1, wins: p2.wins, level: p2.level });
  assert.deepEqual((await G.playerView(db, 2, 9)).pvp, { elo: 1000, races: 0, wins: 0, level: 0 }, 'кто не играл — 1000');
  // и в карточке профиля бота, и в статистике
  const card2 = (await B.profileScreen(db, 2, 'ru')).text;
  assert.ok(card2.includes(`ELO: <b>${p2.elo}</b>`) && !card2.includes('1 на 1'), 'в карточке профиля только ELO');
  assert.ok((await B.profileScreen(db, 9, 'en')).text.includes("ELO: <b>1000</b>"));
  const sv = await statsView(db, 2, { full: false });
  assert.equal(sv.race.elo, p2.elo); assert.equal(sv.race.pvp_races, 1); assert.equal(sv.money.balance, null, 'чужой баланс скрыт');
  assert.equal(typeof (await statsView(db, 2)).money.balance, 'number');
  await assert.rejects(statsView(db, 987654), /USER_NOT_FOUND/);
  const brief = await B.statsScreen(db, 2, 'ru');
  assert.match(brief.text, new RegExp(`ELO: <b>${p2.elo}</b>`), 'кратко: ELO');
  assert.ok(!brief.text.includes('Гонок 1 на 1') && brief.reply_markup.inline_keyboard[0][0].callback_data === 'sx:full', 'кратко — с кнопкой «Подробнее»');
  assert.match((await B.statsScreen(db, 2, 'ru', { full: true })).text, new RegExp(`ELO: <b>${p2.elo}</b>[\\s\\S]*Гонок 1 на 1: <b>1</b>`));
  // с запуском нового PvP кнопка старых вызовов скрыта
  assert.equal((await G.racesView(db, 2)).legacy_open, false);
  await ok();
});

test('окно подбора расширяется со временем ожидания и не больше ±300', async () => {
  await setElo(2, 1000); await setElo(3, 1190); await setElo(4, 1400);
  await P.join(db, 2, { mode: 'free' }); await P.join(db, 3, { mode: 'free' }); await P.join(db, 4, { mode: 'free' });
  const keep = async () => { for (const u of [2, 3, 4]) await P.state(db, u); };
  for (const s of [10, 10, 10]) { await tick(s); await keep(); await P.pvpTick(db); }
  assert.equal(await busyMatch(2), undefined, 'через 30 с окно ±150 — разница 190 ещё велика');
  await tick(10); await keep(); await P.pvpTick(db);
  assert.ok(await busyMatch(2), 'через 40 с окно ±200');
  assert.equal(await busyMatch(4), undefined);
  // 4 остаётся один: дальше ±300 окно не растёт; через 15 минут поиск заканчивается уведомлением
  await P.join(db, 5, { mode: 'free' }); await setElo(5, 1000);
  await db.run('UPDATE pvp_queue SET rating = 1000 WHERE user_id = 5');
  for (let i = 0; i < 10; i++) { await tick(100); await P.state(db, 5); await P.pvpTick(db); }
  assert.equal(await busyMatch(4), undefined, 'разница 400 не сводится никогда');
  await tick(10); await P.pvpTick(db);
  assert.equal((await db.get('SELECT count(*) AS n FROM pvp_queue WHERE user_id = 4')).n, 0);
  assert.equal((await db.get("SELECT count(*) AS n FROM outbox WHERE chat_id = 4 AND kind = 'pvp_nomatch'")).n, 1);
});

test('фоновый поиск: соперник найден — уведомление и 60 с на подтверждение; подтвердил — выбор; не выбрал — лучшая машина', async () => {
  await P.join(db, 2, { mode: 'free' });
  await tick(130); await P.pvpTick(db);
  assert.equal((await db.get('SELECT background FROM pvp_queue WHERE user_id = 2')).background, 1);
  const s3 = await P.join(db, 3, { mode: 'free' });
  assert.equal(s3.match.status, 'confirm');
  assert.deepEqual(s3.match.confirmed, { me: true, opponent: false });
  assert.equal((await db.get("SELECT count(*) AS n FROM outbox WHERE chat_id = 2 AND kind = 'pvp_found'")).n, 1);
  const v = await P.confirm(db, 2, s3.match.id);
  assert.equal(v.status, 'picking');
  await P.pick(db, 3, v.id, UC[3].weak);
  await tick(U.PICK_S); await P.pvpTick(db);
  const m = await match(v.id);
  assert.equal(m.status, 'done');
  assert.equal(m.car_a, UC[2].strong, 'не выбрал — взята лучшая машина под трассу и погоду');
  assert.equal(m.car_b, UC[3].weak);
  assert.equal(m.pts_a, m.best_a);
  assert.equal((await db.get("SELECT count(*) AS n FROM outbox WHERE chat_id = 2 AND kind = 'pvp_done'")).n, 1, 'итог фоновому игроку — в бот');
  await ok();
});

test('3 неподтверждённых матча подряд — поиск на паузе 10 минут; подтвердивший возвращается в поиск', async () => {
  for (let i = 0; i < 3; i++) {
    await P.join(db, 2, { mode: 'free' });
    await tick(11); await P.pvpTick(db); // закрыл приложение — поиск в фоне
    const s = await P.join(db, 3, { mode: 'free' });
    assert.equal(s.match.status, 'confirm');
    await tick(U.CONFIRM_S); await P.pvpTick(db);
    assert.equal((await match(s.match.id)).cancel_reason, 'not_confirmed');
    assert.ok(await db.get('SELECT 1 AS x FROM pvp_queue WHERE user_id = 3'), 'подтвердивший снова ищет');
    await P.leave(db, 3);
  }
  await assert.rejects(P.join(db, 2, { mode: 'free' }), { code: 'PVP_SEARCH_LOCKED' });
  assert.ok((await P.state(db, 2)).locked_s > 0);
  await tick(U.MISS_LOCK_S); await P.join(db, 2, { mode: 'free' });
  // отказ тоже считается пропуском, а подтверждение обнуляет счёт
  assert.equal((await P.profile(db, 2)).miss_streak, 0);
});

test('ставки: равные ступени, банк минус комиссия победителя (без VIP 10%), без денег — нельзя; рейтинг подбора на ставки учитывает пик за 14 суток', async () => {
  await assert.rejects(P.join(db, 2, { mode: 'stake', stake: 777 }), { code: 'BAD_STAKE' });
  await P.join(db, 2, { mode: 'stake', stake: 5000 });
  await P.join(db, 3, { mode: 'stake', stake: 20000 });
  assert.equal(await busyMatch(2), undefined, 'разные ставки не сводятся');
  await P.leave(db, 3);
  const b2 = await bal(2), b3 = await bal(3);
  await P.join(db, 3, { mode: 'stake', stake: 5000 });
  const m = await race(2, 3, { carA: UC[2].strong, carB: UC[3].weak });
  assert.equal(m.status, 'done');
  const pot = U.potFor(m, m.winner);
  if (m.winner >= 0) assert.equal(pot, 9000, 'без VIP — банк минус 10%');
  const w = m.winner === 0 ? 2 : m.winner === 1 ? 3 : null;
  if (w) { assert.equal(await bal(w), (w === 2 ? b2 : b3) - 5000 + pot); assert.equal(await bal(w === 2 ? 3 : 2), (w === 2 ? b3 : b2) - 5000); }
  // пик за 14 суток: ELO упал — на ставки ищем по max(ELO, пик − 50), обычный поиск — по текущему ELO
  await setElo(4, 1300);
  await db.run(`INSERT INTO pvp_elo_log (match_id, user_id, elo_before, elo_after, created_at) VALUES (800001, 4, 1300, 1150, ${NOW})`);
  await db.run('UPDATE pvp_profile SET elo = 1150 WHERE user_id = 4');
  assert.equal((await P.state(db, 4)).stake_rating, 1250);
  assert.equal(await P.ratingFor(db, 4, 'free'), 1150);
  await tick(14 * 86400 + 1);
  assert.equal((await P.state(db, 4)).stake_rating, 1150, 'пик вышел из окна 14 суток');
  // денег нет
  await db.run(`INSERT INTO admin_adjusts (op_id, admin_id, user_id, delta, reason, created_at) VALUES ('a5', 9, 5, :d, 't', ${NOW})`, { ':d': -(await bal(5)) + 100 });
  await assert.rejects(P.join(db, 5, { mode: 'stake', stake: 5000 }), { code: 'INSUFFICIENT_FUNDS' });
  await ok();
});

test('лимит пары: 10 гонок на ставки и 10 гонок ELO за 24 ч; ставки без ELO; опыт — за первые 10 гонок пары', async () => {
  const N = U.STAKE_PAIR_DAY;
  for (let i = 0; i < N; i++) {
    await P.join(db, 2, { mode: 'stake', stake: 5000 }); await P.join(db, 3, { mode: 'stake', stake: 5000 });
    const ms = await race(2, 3);
    assert.equal(ms.status, 'done'); assert.equal(ms.ranked, 0, 'ставка не меняет ELO'); assert.equal(ms.d_elo_a, 0);
    assert.ok(ms.xp_a + ms.xp_b > 0, 'первые 10 гонок пары дают опыт');
  }
  assert.equal((await P.profile(db, 2)).elo, 1000);
  await P.join(db, 2, { mode: 'stake', stake: 5000 }); await P.join(db, 3, { mode: 'stake', stake: 5000 });
  assert.equal(await busyMatch(2), undefined, 'на ставки пара больше не сводится');
  await P.leave(db, 2); await P.leave(db, 3);
  for (let i = 0; i < U.ELO_PAIR_DAY; i++) {
    await P.join(db, 2, { mode: 'free' }); await P.join(db, 3, { mode: 'free' });
    const m = await race(2, 3);
    assert.equal(m.status, 'done'); assert.equal(m.ranked, 1, 'гонки на ставку слоты ELO не тратят');
    assert.equal(m.xp_a + m.xp_b, 0, 'опыт пары за сутки уже получен');
  }
  await P.join(db, 2, { mode: 'free' }); await P.join(db, 3, { mode: 'free' });
  assert.equal(await busyMatch(2), undefined, '11-я гонка ELO с тем же соперником — не сводится');
  await P.leave(db, 2); await P.leave(db, 3);
  await tick(86400);
  await P.join(db, 2, { mode: 'stake', stake: 5000 }); await P.join(db, 3, { mode: 'stake', stake: 5000 });
  assert.ok(await meet(2, 3), 'через сутки снова можно');
  await ok();
});

test('сбой после старта: матч досчитывается из сохранённого, итог тот же, выплата одна', async () => {
  await P.join(db, 2, { mode: 'stake', stake: 5000 }); await P.join(db, 3, { mode: 'stake', stake: 5000 });
  const id = await busyMatch(2);
  const m0 = await match(id);
  // «сбой»: старт записан, итог — нет
  const cars = async (u) => (await P.carsFor(db, u, m0.track, m0.weather))[0];
  const ca = await cars(2), cb = await cars(3);
  await db.run(`UPDATE pvp_matches SET status = 'started', car_a = :ca, car_b = :cb, snap_a = :sa, snap_b = :sb, pts_a = 1, pts_b = 1, best_a = 1, best_b = 1,
      level_a = 0, level_b = 0, ranked = 0, elo_a = 1000, elo_b = 1000, started_at = ${NOW} WHERE id = :i`,
    { ':i': id, ':ca': ca.user_car_id, ':cb': cb.user_car_id, ':sa': JSON.stringify(ca), ':sb': JSON.stringify(cb) });
  const expect = R.simulate({ track: m0.track, weather: m0.weather, seed: m0.seed, a: { car: ca, level: 0 }, b: { car: cb, level: 0 } });
  await tick(5); await P.pvpTick(db);
  const m = await match(id);
  assert.equal(m.status, 'done'); assert.equal(m.winner, expect.winner); assert.equal(m.ms_a, expect.ms[0]);
  const b2 = await bal(2);
  await P.pvpTick(db); await P.matchView(db, 2, id);
  assert.equal(await bal(2), b2);
  assert.equal((await db.get("SELECT count(*) AS n FROM ledger WHERE ref = :i AND kind = 'pvp_win'", { ':i': id })).n, m.winner === -1 ? 0 : 1);
  await ok();
});

test('авария на сервере: обычная машина разбита — ушла из гаража, в итоге и истории отмечено; повторный досчёт ничего не меняет', async () => {
  const cars = async (u) => (await P.carsFor(db, u, 'rally', 'rain')).find((c) => c.user_car_id === UC[u].weak);
  const ca = await cars(2), cb = await cars(3);
  let seed = 1;
  for (; seed < 200000; seed++) { const x = R.simulate({ track: 'rally', weather: 'rain', seed, ver: 2, a: { car: ca, level: 0 }, b: { car: cb, level: 0 } }); if (x.wreck[0] && !x.wreck[1]) break; }
  const r = await db.run(`INSERT INTO pvp_matches (op_id, a, b, lo, hi, mode, stake, sim, fee_bps, track, weather, seed, status, created_at, deadline)
    VALUES ('crash1', 2, 3, 2, 3, 'free', 0, 2, 0, 'rally', 'rain', :s, 'picking', ${NOW}, ${NOW} + 60)`, { ':s': seed });
  const id = r.lastInsertRowid;
  await db.run(`UPDATE pvp_matches SET status = 'started', car_a = :ca, car_b = :cb, snap_a = :sa, snap_b = :sb, pts_a = 1, pts_b = 1, best_a = 1, best_b = 1,
      level_a = 0, level_b = 0, ranked = 0, elo_a = 1000, elo_b = 1000, started_at = ${NOW} WHERE id = :i`,
    { ':i': id, ':ca': ca.user_car_id, ':cb': cb.user_car_id, ':sa': JSON.stringify(ca), ':sb': JSON.stringify(cb) });
  await tick(5); await P.pvpTick(db);
  const m = await match(id);
  assert.equal(m.status, 'done'); assert.equal(m.wreck_a, 1); assert.equal(m.wreck_b, 0); assert.equal(m.winner, 1); assert.equal(m.ms_a, null);
  assert.equal((await db.get('SELECT status FROM user_cars WHERE id = :c', { ':c': ca.user_car_id })).status, 'sold');
  assert.ok(!(await P.carsFor(db, 2, 'rally', 'rain')).some((c) => c.user_car_id === ca.user_car_id), 'в выборе машин её нет');
  const v = await P.matchView(db, 2, id);
  assert.deepEqual(v.wreck, [true, false]); assert.ok(v.race.log.some((e) => e.ev === 'crash' && e.car === 0), 'авария видна обоим');
  assert.ok((await P.matchView(db, 3, id)).race.log.some((e) => e.ev === 'crash'));
  assert.equal((await P.history(db, 2))[0].wreck, true); assert.equal((await P.history(db, 3))[0].wreck, false);
  await P.pvpTick(db);
  assert.equal((await db.get('SELECT count(*) AS n FROM pvp_wrecks')).n, 1);
  await ok();
});

test('вызов друга по ссылке: друг принимает — сразу выбор машин без подтверждения, гонка без ELO, ставок и опыта', async () => {
  const c = await P.challengeCreate(db, 2);
  await assert.rejects(P.challengeAccept(db, 2, c.code), { code: 'SELF_RACE' });
  await assert.rejects(P.challengeAccept(db, 3, 'nope'), { code: 'PVP_CHALLENGE_NOT_FOUND' });
  const v = await P.challengeAccept(db, 3, c.code);
  assert.equal(v.status, 'picking'); assert.equal(v.mode, 'friend');
  assert.deepEqual(v.confirmed, { me: true, opponent: true }, 'вызвавший уже согласился — подтверждать нечего');
  assert.ok(v.deadline_in >= 59, 'у вызвавшего минута на выбор машины');
  await assert.rejects(P.challengeAccept(db, 4, c.code), { code: 'PVP_CHALLENGE_CLOSED' });
  assert.equal((await db.get("SELECT count(*) AS n FROM outbox WHERE chat_id = 2 AND kind = 'pvp_found'")).n, 1, 'вызвавшему — сообщение «принял, выбирайте машину»');
  await P.pick(db, 3, v.id, UC[3].weak);
  await tick(61); await P.pvpTick(db);
  const m = await match(v.id);
  assert.equal(m.status, 'done', 'вызвавший не выбрал — поехала лучшая машина под трассу');
  assert.equal(m.ranked, 0); assert.equal(m.stake, 0); assert.equal(m.xp_a + m.xp_b, 0);
  assert.equal((await P.profile(db, 2)).elo, 1000);
  assert.equal((await P.profile(db, 2)).miss_streak, 0);
  // ссылка живёт час
  const c2 = await P.challengeCreate(db, 2);
  await tick(U.CHALLENGE_S);
  await assert.rejects(P.challengeAccept(db, 3, c2.code), { code: 'PVP_CHALLENGE_CLOSED' });
  await ok();
});

test('вызов друга из списка: только знакомым, принять может только он, входящие видны в «Гонках», отказ', async () => {
  await assert.rejects(P.challengeFriend(db, 2, 3), { code: 'PVP_NOT_FRIEND' }, 'случайного игрока позвать нельзя');
  await assert.rejects(P.challengeFriend(db, 2, 2), { code: 'SELF_RACE' });
  await G.addFriend(db, 2, 3);
  const c = await P.challengeFriend(db, 2, 3);
  assert.equal((await db.get("SELECT count(*) AS n FROM outbox WHERE chat_id = 3 AND kind = 'pvp_invite'")).n, 1, 'другу — сообщение в боте');
  assert.equal((await P.state(db, 2)).challenge.to.id, 3);
  const inv = (await P.state(db, 3)).invites;
  assert.equal(inv.length, 1); assert.equal(inv[0].id, 2); assert.equal(inv[0].code, c.code);
  await assert.rejects(P.challengeAccept(db, 4, c.code), { code: 'PVP_CHALLENGE_NOT_FOUND' }, 'чужой вызов не принять');
  await P.challengeDecline(db, 3, c.code);
  assert.equal((await P.state(db, 3)).invites.length, 0);
  assert.equal((await P.state(db, 2)).challenge, null);
  const c2 = await P.challengeFriend(db, 2, 3);
  const v = await P.challengeAccept(db, 3, c2.code);
  assert.equal(v.status, 'picking');
  await ok();
});

test('вызов друга на ставку: только ступени, деньги замораживаются при принятии, банк минус комиссия победителя, без ELO и опыта, лимит пары', async () => {
  await G.addFriend(db, 2, 3);
  await assert.rejects(P.challengeFriend(db, 2, 3, 777), { code: 'BAD_STAKE' });
  await assert.rejects(P.challengeFriend(db, 2, 3, 500), { code: 'BAD_STAKE' }, 'старых ступеней больше нет');
  await assert.rejects(db.run(`INSERT INTO pvp_challenges (code, from_id, stake, created_at, expires_at) VALUES ('x1', 2, 1234, ${NOW}, ${NOW} + 60)`), /BAD_STAKE/, 'и в базе');
  const b2 = await bal(2), b3 = await bal(3);
  const c = await P.challengeFriend(db, 2, 3, 20000);
  assert.equal(c.stake, 20000);
  assert.equal(await bal(2), b2, 'при вызове деньги не списываются');
  assert.equal((await P.state(db, 3)).invites[0].stake, 20000, 'друг видит ставку');
  await assert.rejects(db.run("UPDATE pvp_challenges SET stake = 5000 WHERE code = :c", { ':c': c.code }), /PVP_FIXED/, 'ставку вызова не поменять');
  // у вызвавшего кончились деньги — понятная ошибка, вызов остаётся открытым
  await db.run(`INSERT INTO admin_adjusts (op_id, admin_id, user_id, delta, reason, created_at) VALUES ('fs1', 9, 2, :d, 't', ${NOW})`, { ':d': -(b2 - 100) });
  await assert.rejects(P.challengeAccept(db, 3, c.code), { code: 'PVP_CHALLENGER_STAKE' });
  await db.run(`INSERT INTO admin_adjusts (op_id, admin_id, user_id, delta, reason, created_at) VALUES ('fs2', 9, 2, :d, 't', ${NOW})`, { ':d': b2 - 100 });
  const v = await P.challengeAccept(db, 3, c.code);
  assert.equal(v.status, 'picking'); assert.equal(v.mode, 'stake'); assert.equal(v.friend, true); assert.equal(v.stake, 20000);
  assert.equal(await bal(2), b2 - 20000); assert.equal(await bal(3), b3 - 20000);
  await P.pick(db, 2, v.id, UC[2].strong); await P.pick(db, 3, v.id, UC[3].weak);
  const m = await match(v.id);
  assert.equal(m.status, 'done'); assert.equal(m.friend, 1); assert.equal(m.ranked, 0); assert.equal(m.xp_a + m.xp_b, 0);
  assert.equal((await P.profile(db, 2)).elo, 1000); assert.equal((await P.profile(db, 3)).elo, 1000);
  const pot = U.potFor(m, m.winner);
  assert.ok(m.fee_a === 1000 && m.fee_b === 1000, 'комиссия как у ставок из поиска: без VIP 10%');
  if (m.winner >= 0) { const w = m.winner === 0 ? 2 : 3; assert.equal(await bal(w), (w === 2 ? b2 : b3) - 20000 + pot); }
  else { assert.equal(await bal(2), b2); assert.equal(await bal(3), b3); }
  const h = await P.history(db, 2);
  assert.equal(h[0].friend, true); assert.equal(h[0].stake, 20000);
  // в базе: вызов друга не может быть рейтинговым и не даёт опыта
  await assert.rejects(db.run('UPDATE pvp_matches SET friend = 0 WHERE id = :i', { ':i': v.id }), /PVP_CLOSED|PVP_FIXED/);
  // лимит пары: 10 гонок на ставку за 24 ч — 11-й вызов на ставку этой паре не создать
  for (let i = 1; i < U.STAKE_PAIR_DAY; i++) {
    const c2 = await P.challengeFriend(db, 2, 3, 5000);
    const v2 = await P.challengeAccept(db, 3, c2.code);
    await P.pick(db, 2, v2.id, await alive(2, 'weak')); await P.pick(db, 3, v2.id, await alive(3, 'weak'));
  }
  await assert.rejects(P.challengeFriend(db, 2, 3, 5000), { code: 'PAIR_STAKE_LIMIT' });
  const c3 = await P.challengeFriend(db, 2, 3);
  assert.equal(c3.stake, 0, 'без ставки — можно');
  await ok();
});

test('вызов друга на ставку: ставки заморожены отметкой — нельзя ни вызвать, ни принять', async () => {
  await G.addFriend(db, 2, 3);
  await G.addFriend(db, 3, 2);
  await db.run(`INSERT INTO pvp_flags (user_id, rule, rule_version, blocks_stakes, params, signal, last_match_id, status, created_at) VALUES (3, 'loss_series', 1, 1, '{}', '{}', 1, 'open', ${NOW})`);
  await assert.rejects(P.challengeFriend(db, 3, 2, 5000), { code: 'STAKE_REVIEW' });
  const c = await P.challengeFriend(db, 2, 3, 5000);
  await assert.rejects(P.challengeAccept(db, 3, c.code), { code: 'STAKE_REVIEW' });
  assert.equal((await db.get('SELECT count(*) AS n FROM pvp_busy')).n, 0);
  await ok();
});

test('подбор по классу: обычные / редкие и эпические / легендарные и мистические; машина выше класса матча не едет', async () => {
  const CMN = (await db.get("SELECT id FROM cars WHERE is_active = 1 AND rarity = 'common' AND max_speed IS NOT NULL ORDER BY price LIMIT 1")).id;
  const LEG = (await db.get("SELECT id FROM cars WHERE is_active = 1 AND rarity IN ('mythic', 'mystic') ORDER BY price LIMIT 1")).id;
  for (const u of [20, 21, 22]) await E.ensureUser(db, { id: u, username: 'c' + u });
  const c20 = await give(20, CMN), c21 = await give(21, CMN); await give(22, CMN); await give(22, LEG);
  assert.equal(await P.garageClass(db, 20), 1); assert.equal(await P.garageClass(db, 22), 3);
  // новичок с легендаркой (22) не попадает к игроку с обычными машинами (20)
  await P.join(db, 20, { mode: 'free' }); await P.join(db, 22, { mode: 'free' });
  for (let k = 0; k < 12; k++) { await tick(10); await P.state(db, 20); await P.state(db, 22); await P.pvpTick(db); }
  assert.equal(await busyMatch(20), undefined, 'разные классы не сводятся');
  assert.equal((await P.state(db, 20)).queue.cls, 1);
  await P.leave(db, 22);
  await P.join(db, 21, { mode: 'free' });
  const id = await meet(20, 21);
  assert.ok(id, 'один класс — сводятся');
  assert.equal((await match(id)).cls, 1);
  if ((await match(id)).status === 'confirm') { await P.confirm(db, 20, id); await P.confirm(db, 21, id); }
  assert.equal((await match(id)).status, 'picking');
  // во время выбора у 21 появилась легендарка — в этой гонке её нет в списке и выбрать её нельзя
  const leg21 = await give(21, LEG);
  const v = await P.matchView(db, 21, id);
  assert.ok(v.cars.every((c) => c.rarity === 'common'));
  await assert.rejects(P.pick(db, 21, id, leg21), { code: 'PVP_CLASS' });
  // и в базе: старт с машиной выше класса отклоняется
  await assert.rejects(db.run(`UPDATE pvp_matches SET status = 'started', car_a = :a, car_b = :b, snap_a = '{}', snap_b = '{}', pts_a = 1, pts_b = 1, best_a = 1, best_b = 1,
      level_a = 0, level_b = 0, ranked = 1, elo_a = 1000, elo_b = 1000, started_at = ${NOW} WHERE id = :i`, { ':i': id, ':a': c20, ':b': leg21 }), /PVP_CLASS/);
  await P.pick(db, 20, id, c20); await P.pick(db, 21, id, c21);
  const m = await match(id);
  assert.equal(m.status, 'done'); assert.equal(JSON.parse(m.snap_b).rarity, 'common');
  await ok();
});

test('покупка опыта: $1 за единицу, больше заработанного можно, до 30 уровня, деньги сгорают', async () => {
  await P.join(db, 2, { mode: 'free' }); await P.join(db, 3, { mode: 'free' }); await race(2, 3);
  const p = await P.profile(db, 2);
  assert.ok(p.xp_earned > 0);
  const b = await bal(2);
  const n = p.xp_earned * 3;
  const q = await P.xpQuote(db, 2, n);
  const r = await P.buyXp(db, 2, n);
  assert.equal(r.price, q.price); assert.equal(r.price, n, '$1 за единицу');
  assert.equal(await bal(2), b - r.price);
  assert.equal(r.profile.xp, 4 * p.xp_earned); assert.equal(r.profile.bought, n);
  assert.equal(r.profile.buyable, 45000 - 4 * p.xp_earned);
  await assert.rejects(P.buyXp(db, 2, r.profile.buyable + 1), { code: 'XP_LIMIT' });
  await ok();
});

test('подозрительная серия поражений: ставки замораживаются до решения админа, напоминания, отчёт, журнал решений', async () => {
  // игрок 2 проигрывает рейтинговые гонки слабой машиной, имея сильную (по 2 гонки с 6 соперниками)
  let flagged = null;
  await setElo(2, 1150);
  for (const o of [3, 4, 5, 6, 7, 8]) {
    for (let i = 0; i < 2; i++) {
      await P.join(db, 2, { mode: 'free' }); await P.join(db, o, { mode: 'free' });
      const id = await meet(2, o); // ELO игрока 2 падает — соперник находится, когда окно расширится
      const m0 = await match(id);
      const [a, b] = m0.a === 2 ? [2, o] : [o, 2];
      await P.pick(db, a, id, a === 2 ? UC[2].weak : UC[a].strong);
      await P.pick(db, b, id, b === 2 ? UC[2].weak : UC[b].strong);
      flagged = await db.get("SELECT * FROM pvp_flags WHERE user_id = 2 AND rule = 'loss_series'");
    }
  }
  const p2 = await P.profile(db, 2);
  assert.ok(flagged, `отметка поставлена (ELO ${p2.elo})`);
  assert.equal(flagged.status, 'open'); assert.equal(flagged.blocks_stakes, 1);
  const sig = JSON.parse(flagged.signal);
  assert.ok(sig.losses >= 7 && sig.weak >= 5 && sig.drop >= 150);
  assert.equal((await db.get('SELECT count(*) AS n FROM pvp_flag_races WHERE flag_id = :f', { ':f': flagged.id })).n, 10, 'снимок последних 10 гонок');
  const fr = await db.get('SELECT * FROM pvp_flag_races WHERE flag_id = :f LIMIT 1', { ':f': flagged.id });
  assert.ok(fr.best_pts - fr.car_pts >= 80 && fr.best_car_id === STRONG && fr.car_id === WEAK);
  assert.equal((await db.get("SELECT count(*) AS n FROM outbox WHERE chat_id = 9 AND kind = 'pvp_flag'")).n, 1, 'админу — сразу');
  // ставки закрыты, без ставки — можно; ELO, деньги, опыт не тронуты
  await assert.rejects(P.join(db, 2, { mode: 'stake', stake: 5000 }), { code: 'STAKE_REVIEW' });
  const st = await P.state(db, 2);
  assert.ok(st.review && st.review.waiting_s >= 0);
  assert.equal((await P.profile(db, 2)).elo, p2.elo);
  await P.join(db, 2, { mode: 'free' }); await P.leave(db, 2);
  // напоминание раз в 24 ч, автоснятия нет
  await tick(86400); await P.pvpTick(db);
  assert.equal((await db.get("SELECT count(*) AS n FROM outbox WHERE chat_id = 9 AND kind = 'pvp_flag'")).n, 2);
  await tick(7 * 86400); await P.pvpTick(db);
  await assert.rejects(P.join(db, 2, { mode: 'stake', stake: 5000 }), { code: 'STAKE_REVIEW' });
  const rep = await P.report(db);
  const f = rep.flags.find((x) => x.id === flagged.id);
  assert.equal(f.races.length, 10); assert.ok(f.waiting_s >= 8 * 86400);
  // решение: не админ — нельзя; «оставить» без комментария — нельзя; «снять» — ставки открыты, запись в журнале
  await assert.rejects(P.decide(db, 3, flagged.id, 'clear'), { code: 'NOT_ADMIN' });
  await assert.rejects(P.decide(db, 9, flagged.id, 'uphold', ''), { code: 'FLAG_NOTE' });
  await P.decide(db, 9, flagged.id, 'clear', 'проверено: новичок');
  const log = await db.get("SELECT * FROM admin_log WHERE action = 'pvp_flag_cleared'");
  assert.equal(JSON.parse(log.details).flag, flagged.id);
  await P.join(db, 2, { mode: 'stake', stake: 5000 }); await P.leave(db, 2);
  // по тем же гонкам повторно не ставится
  assert.equal(await P.checkLossSeries(db, 2), null);
  await ok();
});

test('уведомления бота: найден соперник с кнопками, итог фоновому игроку, отметка админу', async () => {
  const { deliverOutbox } = await import('../tgcloud/lib/live.js');
  const sent = [];
  const api = { sendMessage: async (m) => { sent.push(m); return { message_id: sent.length }; } };
  await P.join(db, 2, { mode: 'stake', stake: 5000 });
  await tick(130); await P.pvpTick(db);
  await P.join(db, 3, { mode: 'stake', stake: 5000 });
  await deliverOutbox(db, api, null, { limit: 10 });
  const found = sent.find((m) => m.chat_id === 2);
  assert.match(found.text, /ELO 1000/);
  assert.deepEqual(found.reply_markup.inline_keyboard[0].map((b) => b.callback_data), [`pv:${await busyMatch(2)}`, `pn:${await busyMatch(2)}`]);
  await P.confirm(db, 2, await busyMatch(2));
  await race(2, 3);
  await deliverOutbox(db, api, null, { limit: 10 });
  const done = sent.filter((m) => m.chat_id === 2).pop();
  assert.match(done.text, /1v1|1 на 1/);
  assert.doesNotMatch(done.text, /ELO/, "ставка — без ELO"); assert.match(done.text, /XP/);
  // поиск без результата за 15 минут
  await P.join(db, 4, { mode: 'free' }); await setElo(4, 1000);
  await tick(U.BACKGROUND_S + 1); await P.pvpTick(db);
  await deliverOutbox(db, api, null, { limit: 10 });
  assert.ok(sent.some((m) => m.chat_id === 4 && /15/.test(m.text)));
});
