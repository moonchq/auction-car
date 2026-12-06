// PvP 1 на 1, этап 1: модель гонки и правила (план v3). Детерминизм, видимость событий,
// контроль баланса (частоты событий, навык, разница силы) и числа навыка/ELO.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb } from './db-shim.js';
import * as E from '../tgcloud/lib/engine.js';
import * as R from '../tgcloud/lib/pvp_race.js';
import * as U from '../tgcloud/lib/pvp_rules.js';
import { applyTune } from '../tgcloud/lib/tune.js';

const db = makeDb(); await E.migrate(db);
const CARS = (await db.all("SELECT * FROM cars WHERE is_active = 1")).filter((c) => c.max_speed && c.accel_x100 && c.power);
let s = 12345; const rnd = () => (s = (Math.imul(s, 1103515245) + 12345) >>> 0);
const pick = (a) => a[rnd() % a.length];
const PTS = new Map(); const pts = (c, t) => { const k = c.id + t; if (!PTS.has(k)) PTS.set(k, R.points(c, t)); return PTS.get(k); };
const byTrack = Object.fromEntries(R.TRACK_IDS.map((t) => [t, [...CARS].sort((a, b) => pts(a, t) - pts(b, t))]));
// пара машин с разницей силы на трассе в [lo, hi): b сильнее a
function pair(t, lo, hi) {
  for (;;) {
    const a = pick(CARS), pa = pts(a, t);
    const L = byTrack[t].filter((c) => { const d = pts(c, t) - pa; return d >= lo && d < hi; });
    if (L.length) return [a, pick(L)];
  }
}
const race = (t, a, b, la = 0, lb = 0, w = R.pickWeather((rnd() % 1000) / 1000)) => R.simulate({ track: t, weather: w, seed: rnd(), a: { car: a, level: la }, b: { car: b, level: lb } });

test('гонка детерминирована: те же машины, навык, трасса, погода и зерно — тот же результат', () => {
  const [a, b] = pair('city', -3, 3);
  const x = R.simulate({ track: 'city', weather: 'rain', seed: 777, a: { car: a, level: 10 }, b: { car: b, level: 0 } });
  const y = R.simulate({ track: 'city', weather: 'rain', seed: 777, a: { car: a, level: 10 }, b: { car: b, level: 0 } });
  assert.deepEqual(x, y);
  const z = R.simulate({ track: 'city', weather: 'rain', seed: 778, a: { car: a, level: 10 }, b: { car: b, level: 0 } });
  assert.notDeepEqual(x.ms, z.ms);
  assert.throws(() => R.simulate({ track: 'moon', weather: 'sun', seed: 1, a: { car: a }, b: { car: b } }), /BAD_RACE/);
});

test('каждый видит общие события и только свои личные', () => {
  let checked = 0;
  for (let i = 0; i < 400 && checked < 30; i++) {
    const [a, b] = pair('rally', -5, 5); const res = race('rally', a, b);
    if (!res.log.some((e) => e.who === 'me')) continue;
    for (const side of [0, 1]) {
      const v = R.viewFor(res, side);
      assert.ok(v.log.every((e) => e.who === 'both' || e.car === side), 'чужие личные события скрыты');
      assert.equal(v.log.filter((e) => e.who === 'both').length, res.log.filter((e) => e.who === 'both').length, 'общие события видят оба');
    }
    checked++;
  }
  assert.ok(checked > 10);
});

test('частоты событий у машины за гонку совпадают с утверждёнными (±1 п.п.)', () => {
  const cnt = {}; let carRaces = 0;
  for (let i = 0; i < 20000; i++) {
    const t = pick(R.TRACK_IDS); const [a, b] = pair(t, -6, 6.01);
    const res = race(t, a, b, rnd() % 31, rnd() % 31);
    for (const e of res.log) if (e.ev !== 'weather') { const k = e.ev === 'collision' ? (e.car === 0 ? 'collision' : null) : e.ev; if (k) cnt[k] = (cnt[k] ?? 0) + 1; }
    carRaces += 2;
  }
  for (const [id, e] of Object.entries(R.EVENTS)) {
    const f = ((cnt[id] ?? 0) / carRaces) * (id === 'collision' ? 2 : 1);
    assert.ok(Math.abs(f - e.base) <= 0.01, `${id}: ${(100 * f).toFixed(2)}% при базе ${100 * e.base}%`);
  }
});

test('навык 30 против 0 на равных машинах — 59–63% побед; разница 6 пунктов — 70–76%', () => {
  let w = 0, n = 0;
  for (let i = 0; i < 12000; i++) { const t = pick(R.TRACK_IDS); const [a, b] = pair(t, -0.5, 0.5); const r = race(t, a, b, 30, 0); if (r.winner < 0) continue; w += r.winner === 0; n++; }
  const skill = w / n; assert.ok(skill >= 0.59 && skill <= 0.63, `навык 30 vs 0: ${(100 * skill).toFixed(1)}%`);
  w = 0; n = 0;
  for (let i = 0; i < 8000; i++) { const t = pick(R.TRACK_IDS); const [a, b] = pair(t, 6, 6.99); const r = race(t, b, a, 15, 15); if (r.winner < 0) continue; w += r.winner === 0; n++; }
  const gap = w / n; assert.ok(gap >= 0.70 && gap <= 0.76, `разница 6: ${(100 * gap).toFixed(1)}%`);
});

test('трассы любят разное: главный показатель у трасс свой, лучшие машины на драге и ралли не совпадают', () => {
  const main = R.TRACK_IDS.map((t) => Object.entries(R.TRACKS[t].w).sort((a, b) => b[1] - a[1])[0][0]);
  assert.deepEqual(main, ['A', 'S', 'H', 'P', 'R', 'H', 'S']);
  for (const rar of ['common', 'rare', 'epic']) {
    const top = (t) => new Set(byTrack[t].filter((c) => c.rarity === rar).slice(-10).map((c) => c.id));
    const d = top('drag'), r = top('rally');
    assert.ok([...d].filter((i) => r.has(i)).length < 10, rar);
  }
  // тюнинг поднимает силу, тормоза идут в управляемость
  const c = CARS.find((x) => x.rarity === 'common');
  assert.ok(R.points(applyTune(c, { engine: 5, gearbox: 5 }), 'drag') > R.points(c, 'drag'));
  assert.ok(R.norm(applyTune(c, { brakes: 5 })).H > R.norm(c).H);
});

test('навык: уровни, цена опыта ($1 за единицу), покупка до 30 уровня', () => {
  assert.equal(U.levelOf(0), 0); assert.equal(U.levelOf(49), 0); assert.equal(U.levelOf(50), 1); assert.equal(U.levelOf(45000), 30); assert.equal(U.levelOf(10 ** 9), 30);
  assert.equal(U.raceXp({ won: true, close: true }), 45); assert.equal(U.raceXp({ won: false }), 15); assert.equal(U.raceXp({ dnf: true, won: false }), 5);
  // уровень стоит столько $, сколько в нём опыта: 1 → 2 — 150 опыта = $150; весь путь до 30 — $45 000
  for (let L = 0; L < 30; L++) assert.equal(U.xpCost(U.xpForLevel(L), U.xpForLevel(L + 1) - U.xpForLevel(L)).cost, U.xpForLevel(L + 1) - U.xpForLevel(L));
  assert.equal(U.xpCost(0, 45000).cost, 45000);
  assert.equal(U.xpBuyable(1000), 44000); assert.equal(U.xpBuyable(45000), 0, 'не выше 30 уровня'); assert.equal(U.xpBuyable(50000), 0);
  const c = U.xpCost(44990, 100); assert.deepEqual(c, { cost: 10, bought: 10 }, 'сверх 30 уровня не продаётся');
});

test('ELO: формула, плавный K, ничья, рейтинг подбора на ставки, окно поиска', () => {
  assert.equal(U.eloDelta(1000, 1000, 1, 99), 12); assert.equal(U.eloDelta(1000, 1000, 0, 99), -12);
  assert.equal(U.eloDelta(1000, 1200, 1, 99), 18); assert.equal(U.eloDelta(1000, 800, 0, 99), -18);
  assert.equal(U.eloDelta(1000, 1000, 1, 0), 20);
  assert.equal(U.eloDelta(1100, 1000, 0.5, 99), -3, 'ничья: фаворит немного теряет');
  assert.equal(U.kFactor(0), 40); assert.equal(U.kFactor(15), 24); assert.equal(U.kFactor(100), 24);
  for (let g = 0; g < 15; g++) assert.ok(U.kFactor(g) - U.kFactor(g + 1) < 1.1, 'K снижается плавно');
  assert.equal(U.stakeRating(1000, 1300), 1250); assert.equal(U.stakeRating(1210, 1210), 1210); assert.equal(U.stakeRating(1170, 1200), 1170); assert.equal(U.stakeRating(1000, null), 1000);
  assert.equal(U.windowAt(0), 50); assert.equal(U.windowAt(15), 100); assert.equal(U.windowAt(45), 200); assert.equal(U.windowAt(500), 300);
});

test('модель v2: средняя скорость участка не выше максималки машины; авария — только у обычных, редких и эпических, редко', () => {
  let crash = 0, elig = 0, over = 0, n = 0, wrongWreck = 0;
  for (let i = 0; i < 6000; i++) {
    const t = pick(R.TRACK_IDS), a = pick(CARS), b = pick(CARS), w = R.pickWeather((rnd() % 1000) / 1000), seed = rnd();
    const x = R.simulate({ track: t, weather: w, seed, a: { car: a }, b: { car: b }, ver: 2 });
    assert.equal(x.ver, 2);
    for (const [k, c] of [a, b].entries()) {
      if (x.wreck[k] && (!R.WRECKABLE.includes(c.rarity) || !x.dnf[k])) wrongWreck++;
      if (R.WRECKABLE.includes(c.rarity)) { elig++; if (x.wreck[k]) crash++; }
      let prev = 0;
      for (const [j, ms] of x.splits[k].entries()) {
        if (ms == null) break;
        const [type, len] = R.TRACKS[t].sec[j]; const v = (len / ((ms - prev) / 1000)) * 3.6; prev = ms;
        if (x.log.some((e) => e.i === j && e.car === k && e.ev === 'overtake')) continue; // обгон срезает время участка
        n++; if (v > c.max_speed * R.VCAP[type] * 1.12) over++;
      }
    }
    // старая модель авариями не пользуется и не меняется
    assert.ok(!R.simulate({ track: t, weather: w, seed, a: { car: a }, b: { car: b } }).wreck.some(Boolean));
  }
  assert.equal(wrongWreck, 0);
  assert.ok(over / n < 0.01, `превышений максималки ${over}/${n}`);
  const p = crash / elig;
  assert.ok(p > 0.001 && p < 0.008, `авария ${(p * 100).toFixed(2)}% за гонку`);
});
