// lib/pvp_race.js — гонка PvP 1 на 1 (утверждённый план v3). Сервер считает гонку целиком по зерну:
// одинаковые машины, навык, трасса, погода и зерно → одинаковый результат (досчёт после сбоя даёт тот же итог).
// Клиент только проигрывает запись гонки (времена участков и события), повлиять на итог не может.
//
// Показатели машины (0…1) — из существующих характеристик с тюнингом (applyTune), без новых параметров:
//   S скорость, A разгон, P мощность на тонну, H управляемость (+ тормоза), R надёжность, M лёгкость, D аэродинамика.
// Сила на трассе p = взвешенное среднее показателей (веса трассы, сдвиг от погоды).
// Скорость участка: v = v_участка × (1 − 0,25·(1 − p)) × погода × (1 + бонус навыка) × (1 − замедления) × форма × шум.
import { carMass, carAero } from './drive.js';

const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

export function norm(c) {
  const acc = (c.accel_x100 ?? 900) / 100, m = carMass(c), pw = ((c.power ?? 150) / m) * 1000;
  return {
    S: cl(((c.max_speed ?? 180) - 100) / 380),
    A: cl(Math.log(14 / acc) / Math.log(7)),
    P: cl(Math.log(pw / 40) / Math.log(900 / 40)),
    // тормоза (brakeK до 1,2) засчитываются в управляемость: полный тюнинг тормозов — до +4 пунктов
    H: cl(((c.handling ?? 50) + ((c.brakeK ?? 1) - 1) * 20 - 40) / 60),
    R: cl(((c.reliability ?? 70) - 65) / 30),
    M: cl((2500 - m) / 1250),
    D: carAero(c),
  };
}

// city — «Техничная» (короткие прямые, связки поворотов), mountain — «Серпантин» (змейка влево-вправо);
// id прежние: по ним досчитываются и показываются уже сыгранные гонки
export const TRACK_IDS = ['drag', 'highway', 'city', 'mountain', 'rally', 'hairpin', 'circuit'];
// веса показателей (сумма 100) и участки [тип, длина м]
export const TRACKS = {
  drag:     { w: { A: 34, P: 30, S: 20, R: 6, H: 4, M: 3, D: 3 }, sec: [['launch', 100], ['straight', 302]] },
  highway:  { w: { S: 34, P: 20, D: 16, H: 12, R: 10, A: 5, M: 3 }, sec: [['launch', 150], ['straight', 500], ['fast', 250], ['straight', 450], ['fast', 200], ['straight', 450]] },
  city:     { w: { H: 28, A: 22, M: 18, P: 12, R: 8, S: 6, D: 6 }, sec: [['launch', 80], ['slow', 150], ['straight', 220], ['slow', 140], ['slow', 160], ['straight', 200], ['slow', 150], ['fast', 100]] },
  mountain: { w: { P: 26, H: 24, M: 14, D: 10, R: 10, A: 10, S: 6 }, sec: [['launch', 80], ['slow', 150], ['fast', 200], ['slow', 160], ['rough', 120], ['fast', 200], ['slow', 150], ['straight', 180]] },
  rally:    { w: { R: 30, H: 24, M: 14, P: 14, A: 8, S: 6, D: 4 }, sec: [['launch', 80], ['rough', 220], ['slow', 140], ['rough', 220], ['fast', 180], ['rough', 200], ['straight', 140], ['rough', 160]] },
  // «Шпильки»: три разворота на 180°, торможение и разгон из поворота
  hairpin:  { w: { H: 30, A: 24, M: 16, P: 12, R: 8, D: 6, S: 4 }, sec: [['launch', 80], ['straight', 160], ['slow', 110], ['straight', 150], ['slow', 110], ['straight', 150], ['slow', 110], ['straight', 140], ['fast', 120]] },
  // «Кольцо»: замкнутый круг — прямые и четыре поворота
  circuit:  { w: { S: 24, H: 22, P: 16, A: 12, D: 12, M: 8, R: 6 }, sec: [['launch', 100], ['straight', 300], ['fast', 160], ['straight', 240], ['slow', 130], ['straight', 400], ['fast', 160], ['straight', 240], ['slow', 130]] },
};
export const SECTOR_V = { launch: 32, straight: 88, fast: 62, slow: 26, rough: 34 };
export const WEATHER_IDS = ['sun', 'rain', 'fog'];
export const WEATHER = {
  sun:  { spd: { launch: 1, straight: 1, fast: 1, slow: 1, rough: 1 }, ev: { overheat: 1.3 }, skillK: 1, wShift: {} },
  rain: { spd: { launch: .9, straight: .95, fast: .86, slow: .88, rough: .9 }, ev: { skid: 2.0, spin: 2.2, exit: 1.4, collision: 1.3, overheat: .6, crash: 1.8 }, skillK: 1.25, wShift: { H: .10, D: .04, S: -.08, P: -.06 } },
  fog:  { spd: { launch: 1, straight: .9, fast: .9, slow: .95, rough: .95 }, ev: { exit: 1.3, collision: 1.7, speedloss: 1.3, crash: 1.4 }, skillK: 1.5, wShift: { S: -.06, H: .06 } },
};
export const W_START = [['sun', 60], ['rain', 25], ['fog', 15]];
export const W_CHANGE = 0.025; // резкая смена погоды на участке, не больше одной за гонку

// события: base — вероятность за гонку у машины, cap — потолок; who: 'me' видит только хозяин, 'both' — оба
export const EVENTS = {
  skid:       { base: .12,  cap: .35, who: 'me',   bad: true,  driver: true, lose: [.15, .4] },
  speedloss:  { base: .10,  cap: .25, who: 'me',   bad: true,  lose: [.25, .6] },
  exit:       { base: .07,  cap: .22, who: 'me',   bad: true,  driver: true, lose: [.3, .7] },
  overheat:   { base: .04,  cap: .15, who: 'me',   bad: true,  slow: .04 },
  overtake:   { base: .15,  cap: .40, who: 'both', bad: false, gain: [.25, .6] },
  puncture:   { base: .015, cap: .05, who: 'me',   bad: true,  lose: [1.5, 3.5] },
  collision:  { base: .02,  cap: .06, who: 'both', bad: true,  lose: [.4, 1.4] },
  spin:       { base: .02,  cap: .08, who: 'me',   bad: true,  driver: true, lose: [1.5, 3.0] },
  suspension: { base: .008, cap: .03, who: 'me',   bad: true,  slow: .05 },
  engine:     { base: .003, cap: .01, who: 'both', bad: true,  dnf: true },
  // авария (с версии 2): сход и машина разбита — только обычные, редкие и эпические; шанс маленький (~0,35% за гонку, в дождь выше)
  crash:      { base: .0025, cap: .008, who: 'both', bad: true, driver: true, dnf: true, wreck: true },
};
// версия модели гонки: 1 — до миграции 85 (старые гонки досчитываются и показываются по ней);
// 2 — скорость на участке не выше максималки машины (доля по типу участка) и авария
export const SIM_VER = 2;
export const VCAP = { launch: .62, straight: .95, fast: .88, slow: 1, rough: .8 };
export const WRECKABLE = ['common', 'rare', 'epic'];
const TRACK_EV = {
  drag: { skid: .6, exit: 0, overtake: .5, puncture: .4, collision: .3, spin: .5, suspension: .3, overheat: .6, crash: .4 },
  highway: { overheat: 1.4, exit: .6 },
  city: { exit: 1.4, skid: 1.2, collision: 1.5, crash: 1.1 },
  mountain: { exit: 1.3, overheat: 1.3, spin: 1.2, crash: 1.3 },
  rally: { puncture: 2.5, suspension: 3, skid: 1.3, speedloss: 1.2, crash: 1.3 },
  // новые трассы откалиброваны так, чтобы утверждённые частоты событий за гонку не изменились
  hairpin: { skid: 1.0, speedloss: 1.05, exit: .88, overheat: 1.05, overtake: .58, puncture: 1.12, collision: .9, spin: .94, suspension: 1.39, engine: 1.14 },
  circuit: { skid: 1.02, speedloss: 1.03, exit: .87, overheat: 1.06, overtake: .63, puncture: 1.23, collision: .97, spin: .9, suspension: 1.22, engine: .96 },
};
const OT_TYPE = { launch: .5, straight: 1.3, fast: .9, slow: 1.1, rough: .7 };
// калибровка: частоты событий совпадают с базовыми (симуляции плана v3)
export const K = { skid: 0.658, speedloss: 1.05, exit: 1.083, overheat: 1.308, overtake: 1.091, puncture: 0.956, collision: 0.368, spin: 0.693, suspension: 1.156, engine: 1.298, crash: 1 };
export const P = { SENS: 0.25, FORM: 0.015, NOISE: 0.022, SKQ: 0.735, SK: { straight: 0.004, corner: 0.012, err: 0.35, loss: 0.30, ot: 0.40 } };

function carMult(id, n, sk, turbo) {
  const drv = 1 - P.SK.err * P.SKQ * sk;
  switch (id) {
    case 'skid': return (1.6 - n.H) * drv;
    case 'speedloss': return 1.3 - 0.6 * n.R;
    case 'exit': return (1.5 - 0.6 * n.H - 0.4 * n.M) * drv;
    case 'overheat': return (1.8 - 1.6 * n.R) * (0.8 + 0.4 * n.P) * (1 + 0.15 * turbo / 5);
    case 'puncture': return 1.3 - 0.6 * n.R;
    case 'spin': return (1.6 - n.H) * (1.2 - 0.4 * n.D) * drv;
    case 'suspension': return 1.4 - n.R;
    case 'engine': return (1.5 - n.R) * (1 + 0.5 * turbo / 5);
    case 'crash': return (1.5 - 0.6 * n.H - 0.3 * n.R) * drv;
  }
  return 1;
}

export function rng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const between = (r, [a, b]) => a + (b - a) * r();
const gauss = (r) => { let x = 0; for (let i = 0; i < 6; i++) x += r(); return (x - 3) / Math.sqrt(0.5); };

export function perfT(n, trackId, wShift = {}) {
  const w = TRACKS[trackId].w; let s = 0, tot = 0;
  for (const k of Object.keys(w)) { const ww = Math.max(0, w[k] / 100 + (wShift[k] ?? 0)); s += ww * n[k]; tot += ww; }
  return s / tot;
}
// сила машины на трассе в пунктах (0…100) — для выбора машины игроком и для отчёта антиабуза
// с версии 2 учитывается максималка: сила снижается на столько, на сколько потолок скорости удлиняет круг
export function points(car, trackId, weather = 'sun', ver = SIM_VER) {
  const p = perfT(norm(car), trackId, WEATHER[weather].wShift), vmax = (car?.max_speed ?? 0) / 3.6;
  if (ver < 2 || !(vmax > 0)) return 100 * p;
  let t0 = 0, t1 = 0;
  for (const [type, len] of TRACKS[trackId].sec) { const v0 = SECTOR_V[type] * (1 - P.SENS * (1 - p)); t0 += len / v0; t1 += len / Math.min(v0, vmax * VCAP[type]); }
  return 100 * p * (t0 / t1);
}

// погода на старте по случайному числу 0…1 (объявляется до выбора машин)
export function pickWeather(x) { let v = x * 100; for (const [id, p] of W_START) { if (v < p) return id; v -= p; } return 'sun'; }

// Гонка. a, b: { car (с тюнингом), level 0…30 }; ver — версия модели (по умолчанию 1, у новых матчей — SIM_VER). Возвращает победителя (0, 1 или −1 при сходе обоих),
// времена, отметки времени по участкам (для проигрывания) и журнал событий.
export function simulate({ track, weather, seed, a, b, ver = 1 }) {
  const tr = TRACKS[track];
  if (!tr || !WEATHER[weather]) throw new Error('BAD_RACE');
  const r = rng(seed), re = rng((seed ^ 0x9e3779b9) >>> 0);
  let w = weather;
  const cars = [a, b].map((p) => ({ n: norm(p.car), sk: Math.max(0, Math.min(30, p.level ?? 0)) / 30, turbo: p.car?.tune?.turbo ?? 0,
    t: 0, slow: 0, dnf: false, wreck: false, bad: 0, cnt: {}, splits: [], form: 1 + gauss(r) * P.FORM,
    vmax: (p.car?.max_speed ?? 0) / 3.6, canWreck: ver >= 2 && WRECKABLE.includes(p.car?.rarity) }));
  const log = []; const N = tr.sec.length; let changed = false;
  const perSector = (p) => 1 - Math.pow(1 - p, 1 / N);
  for (let i = 0; i < N; i++) {
    if (!changed && i > 0 && r() < W_CHANGE) { const next = w === 'sun' ? (r() < .65 ? 'rain' : 'fog') : 'sun'; log.push({ i, who: 'both', ev: 'weather', from: w, to: next }); w = next; changed = true; }
    const W = WEATHER[w]; const [type, len] = tr.sec[i];
    for (const c of cars) {
      const p = perfT(c.n, track, W.wShift);
      const sk = c.sk * W.skillK * P.SKQ;
      const skSpd = 1 + (type === 'straight' || type === 'launch' ? P.SK.straight : P.SK.corner) * Math.min(1.5, sk);
      if (ver < 2) c.v = SECTOR_V[type] * (1 - P.SENS * (1 - p)) * W.spd[type] * skSpd * (1 - c.slow) * c.form * (1 + gauss(r) * P.NOISE);
      else {
        // не быстрее максималки: средняя скорость участка — не выше доли максимальной скорости машины
        const v0 = SECTOR_V[type] * (1 - P.SENS * (1 - p)) * skSpd * c.form;
        c.v = (c.vmax > 0 ? Math.min(v0, c.vmax * VCAP[type]) : v0) * W.spd[type] * (1 - c.slow) * (1 + gauss(r) * P.NOISE);
      }
      if (!c.dnf) c.t += len / c.v;
    }
    for (const [ci, c] of cars.entries()) {
      if (c.dnf) continue;
      const o = cars[1 - ci]; const gap = c.t - o.t;
      for (const [id, e] of Object.entries(EVENTS)) {
        if (id === 'crash' && !c.canWreck) continue;
        if ((c.cnt[id] ?? 0) >= (id === 'skid' ? 2 : 1)) continue;
        if (e.bad && c.bad >= 3) continue;
        let pS;
        if (id === 'overtake') {
          if (o.dnf || !(gap > 0 && gap < 1.5)) continue;
          const adv = Math.max(0.3, Math.min(2.5, 1 + 10 * (c.v / o.v - 1)));
          pS = 0.06 * K.overtake * OT_TYPE[type] * adv * (1 + P.SK.ot * P.SKQ * c.sk) * (TRACK_EV[track]?.overtake ?? 1);
        } else if (id === 'collision') {
          if (ci === 1 || o.dnf || Math.abs(gap) > 0.8) continue;
          pS = Math.min(.5, perSector(e.base * K.collision * (W.ev.collision ?? 1) * (TRACK_EV[track]?.collision ?? 1)) * 3);
        } else {
          pS = perSector(Math.min(e.cap, e.base * K[id] * carMult(id, c.n, c.sk, c.turbo) * (W.ev[id] ?? 1) * (TRACK_EV[track]?.[id] ?? 1)));
        }
        if (re() >= pS) continue;
        c.cnt[id] = (c.cnt[id] ?? 0) + 1; if (e.bad) c.bad++;
        if (id === 'collision') { for (const [k, cc] of cars.entries()) { const l = between(re, e.lose) * (1.25 - 0.5 * cc.n.M); cc.t += l; log.push({ i, who: 'both', ev: id, car: k, lose: +l.toFixed(3) }); } continue; }
        if (e.dnf) { c.dnf = true; if (e.wreck) c.wreck = true; log.push({ i, who: 'both', ev: id, car: ci }); continue; }
        if (id === 'overtake') { const g = Math.min(between(re, e.gain), gap + 0.15); c.t -= g; log.push({ i, who: 'both', ev: id, car: ci, gain: +g.toFixed(3) }); continue; }
        if (e.slow) { c.slow += e.slow; log.push({ i, who: 'me', ev: id, car: ci }); continue; }
        const l = between(re, e.lose) * (e.driver ? 1 - P.SK.loss * P.SKQ * c.sk : 1);
        c.t += l; log.push({ i, who: 'me', ev: id, car: ci, lose: +l.toFixed(3) });
      }
    }
    for (const c of cars) c.splits.push(c.dnf ? null : Math.round(c.t * 1000));
  }
  const [A, B] = cars;
  const winner = A.dnf && B.dnf ? -1 : A.dnf ? 1 : B.dnf ? 0 : A.t <= B.t ? 0 : 1;
  return {
    winner, ms: cars.map((c) => (c.dnf ? null : Math.round(c.t * 1000))), dnf: [A.dnf, B.dnf], wreck: [A.wreck, B.wreck], ver,
    close: !A.dnf && !B.dnf && Math.abs(A.t - B.t) < 0.5, weather, weatherEnd: w, splits: cars.map((c) => c.splits), log,
  };
}

// запись гонки для игрока side (0/1): общие события — обоим, личные события соперника скрыты
export function viewFor(res, side) {
  return { ...res, me: side, log: res.log.filter((e) => e.who === 'both' || e.car === side) };
}
