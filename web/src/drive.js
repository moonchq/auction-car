// lib/drive.js — заезд, которым игрок управляет сам. Один и тот же код работает в Mini App
// (игра в реальном времени) и на сервере (сервер пересчитывает заезд по записанным нажатиям
// и сам определяет время — подделать результат нельзя).
// Только детерминированная арифметика (+ − × ÷ √, целочисленный ГСЧ): без sin/exp/log,
// чтобы на любом телефоне и на сервере получалось одно и то же.
//
// Трассы:
//  drag    — 402 м по прямой: держи обороты на старте, переключай передачи в зелёной зоне, нитро.
//  circuit — кольцо с поворотами и медленными машинами: руль, тормоз перед поворотом, нитро.
//  ralli   — грунт (сцепление хуже), крутые повороты и камни на дороге.
// Характеристики машины: скорость — максималка, разгон — ускорение, мощность — сила нитро,
// управление — сцепление в повороте, руль и тормоза, надёжность — потери при вылете и ударах.
// Навык гонщика — задержка старта (реакция).
//
// Гонки 2.0 (seed с битом V2): у заезда есть тип трассы, погода и события — всё однозначно
// следует из seed, поэтому сервер, Mini App и повтор считают одно и то же. Старые seed (< V2)
// считаются как раньше, без погоды и событий.
//  погода — сцепление (mu), тормоза, видимость, ветер; сцепление ограничивает разгон
//           (мощная машина на льду буксует, слабая — почти нет), поворот и торможение;
//  машина — масса (тормоза), аэродинамика (прижим на скорости, чувствительность к ветру),
//           управляемость (шины: сцепление и тяга), надёжность (поломки, ямы, удары).

export const TICK = 60;                     // шагов в секунду
export const HALF = 3.1, LANE = 1.45, WALL = HALF + 2.2;
export const B = { L: 1, R: 2, BRAKE: 4, NITRO: 8, GAS: 16, SHIFT: 32 };
export const GEARS = [0.3, 0.47, 0.62, 0.76, 0.89, 1.0];
export const DTRACKS = {
  drag: { L: 402, manual: true, grip: 1, nitro: 2.0 },
  circuit: { L: 1300, grip: 1, nitro: 3.5, traffic: 9 },
  rally: { L: 1100, grip: 0.78, nitro: 3.5, rocks: 18 },
};
export const MAX_SECONDS = 150;

// ---------- Гонки 2.0: трассы, погода, события ----------
export const V2 = 0x80000000;
// gap/len/rad — промежуток между поворотами, длина поворота, радиус (мин, разброс), м
export const LAYOUTS = {
  drag: [{ id: 'strip', name: 'Драг-полоса', L: 402 }],
  circuit: [
    { id: 'city', name: 'Городская', L: 1100, gap: [35, 90], len: [30, 60], rad: [32, 60], traffic: 14, nitro: 3 },
    { id: 'ring', name: 'Кольцевая', L: 1500, gap: [60, 140], len: [60, 110], rad: [60, 120], traffic: 9, nitro: 3.5 },
    { id: 'speedway', name: 'Скоростная', L: 2000, gap: [140, 200], len: [90, 140], rad: [150, 220], traffic: 7, nitro: 4.5 },
    { id: 'technical', name: 'Техническая', L: 1200, gap: [25, 60], len: [35, 70], rad: [26, 44], traffic: 4, nitro: 2.5 },
  ],
  rally: [
    { id: 'mountain', name: 'Горная', L: 1200, gap: [30, 80], len: [40, 80], rad: [28, 55], grip: 0.92, rocks: 10, slope: 0.12, nitro: 3 },
    { id: 'rough', name: 'Плохое покрытие', L: 1100, gap: [50, 130], len: [50, 110], rad: [48, 120], grip: 0.78, rocks: 18, bumps: 26, nitro: 3.5 },
  ],
};
// mu — сцепление, brake — тормоза, vis — видимость (0…1), wind — сила ветра
export const WEATHER = {
  sun: { name: 'Солнечно', mu: 1, brake: 1, vis: 1, wind: 0 },
  rain: { name: 'Дождь', mu: 0.82, brake: 0.85, vis: 0.8, wind: 0.15 },
  storm: { name: 'Ливень', mu: 0.7, brake: 0.74, vis: 0.55, wind: 0.3, aqua: true },
  fog: { name: 'Туман', mu: 0.95, brake: 0.95, vis: 0.3, wind: 0 },
  snow: { name: 'Снег', mu: 0.6, brake: 0.68, vis: 0.65, wind: 0.2 },
  ice: { name: 'Гололёд', mu: 0.42, brake: 0.5, vis: 0.9, wind: 0.1 },
  wind: { name: 'Сильный ветер', mu: 1, brake: 1, vis: 0.95, wind: 1 },
};
export const WEATHER_IDS = ['sun', 'rain', 'storm', 'fog', 'snow', 'ice', 'wind'];
const W_CHANCE = [34, 18, 8, 12, 10, 6, 12];
const MODE_IDX = { drag: 0, circuit: 1, rally: 2 };
export const SLOT_S = 1200; // условия на трассах меняются каждые 20 минут
// прогноз: тип трассы и погода режима в слоте времени (одинаков для всех игроков)
export function forecast(track, slot) {
  const r = rng((Math.imul(slot, 0x9e3779b1) ^ (MODE_IDX[track] * 40503 + 17)) >>> 0);
  r();
  const L = LAYOUTS[track] ?? LAYOUTS.drag;
  const li = Math.floor(r() * L.length);
  let x = r() * 100, wi = 0;
  while (wi < W_CHANCE.length - 1 && x >= W_CHANCE[wi]) { x -= W_CHANCE[wi]; wi++; }
  return { layout: L[li].id, weather: WEATHER_IDS[wi], li, wi, slot, until: (slot + 1) * SLOT_S };
}
// seed заезда 2.0: бит V2 | тип трассы (2 бита) | погода (3 бита) | случайные 26 бит
export const makeSeed = (li, wi, rand) => V2 + (li & 3) * 0x20000000 + (wi & 7) * 0x4000000 + ((rand >>> 0) & 0x3ffffff);
export function conditions(track, seed) {
  const sd = seed >>> 0;
  if (sd < V2) return { v2: false, layout: null, weather: 'sun' };
  const L = LAYOUTS[track] ?? LAYOUTS.drag;
  return { v2: true, layout: L[Math.min(L.length - 1, (sd >>> 29) & 3)], weather: WEATHER_IDS[Math.min(WEATHER_IDS.length - 1, (sd >>> 26) & 7)] };
}
// масса и аэродинамика по кузову (до тюнинга; тюнинг — этап 3)
const MASS = { super: 1450, coupe: 1550, roadster: 1300, hatch: 1250, sedan: 1600, wagon: 1650, suv: 2150, van: 2000 };
const AERO = { super: 0.85, coupe: 0.65, roadster: 0.55, sedan: 0.5, wagon: 0.45, hatch: 0.4, suv: 0.25, van: 0.15 };
export const carMass = (car) => Math.round(((MASS[car?.body] ?? 1550) + Math.min(400, (car?.power0 ?? car?.power ?? 150) * 0.25)) * (car?.massK ?? 1));
export const carAero = (car) => Math.min(1, (AERO[car?.body] ?? 0.45) + (car?.aeroAdd ?? 0));

export const MAX_INPUTS = 6000;

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const sgn = (x) => (x > 0 ? 1 : x < 0 ? -1 : 0);
const abs = (x) => (x < 0 ? -x : x);

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Трасса из seed: когда загорится зелёный, кривизна каждого метра, препятствия.
export function buildTrack(track, seed) {
  const T0 = DTRACKS[track];
  if (!T0) throw new Error('BAD_TRACK');
  const cond = conditions(track, seed);
  const lay = cond.layout;
  const T = cond.v2 ? { ...T0, ...lay, grip: lay.grip ?? T0.grip } : T0;
  const r = rng(seed);
  const green = 150 + Math.floor(r() * 60);
  const n = T.L + 400;
  const k = new Float64Array(n);
  if (track !== 'drag') {
    let s = 110;
    while (s < n) {
      s += cond.v2 ? T.gap[0] + Math.floor(r() * T.gap[1]) : 50 + Math.floor(r() * 130);
      const len = cond.v2 ? T.len[0] + Math.floor(r() * T.len[1]) : 50 + Math.floor(r() * 110), ease = 25;
      const kk = cond.v2 ? (1 / (T.rad[0] + r() * T.rad[1])) * (r() < 0.5 ? -1 : 1)
        : (1 / (48 + r() * 120)) * (r() < 0.5 ? -1 : 1) * (track === 'rally' ? 1.15 : 1);
      for (let i = 0; i < len + 2 * ease && s + i < n; i++) {
        const f = i < ease ? i / ease : i > len + ease ? (len + 2 * ease - i) / ease : 1;
        k[s + i] = kk * f;
      }
      s += len + 2 * ease;
    }
  }
  const obs = [];
  if (T.traffic) for (let i = 0; i < T.traffic; i++) obs.push({ kind: 'car', s0: 170 + r() * (T.L - 320), x: r() < 0.5 ? -LANE : LANE, v: 19 + r() * 9, c: i });
  if (T.rocks) for (let i = 0; i < T.rocks; i++) obs.push({ kind: 'rock', s0: 140 + r() * (T.L - 230), x: (r() * 2 - 1) * (HALF - 0.9), v: 0, c: i });
  const tr = { track, seed, L: T.L, green, k, obs, T, maxTicks: green + MAX_SECONDS * TICK, v2: cond.v2, cond };
  if (cond.v2) addEvents(tr, track, seed);
  return tr;
}

// События заезда 2.0 (из seed, свой ГСЧ — основа трассы от них не меняется):
//  crash — авария: разбитые машины перекрывают полосу (и конусы перед ними);
//  change — смена погоды с середины; tech — поломка (у ненадёжной машины вероятнее);
//  boost — бонусный участок (нитро); patch — масло, лужа или грязь (сцепление ниже);
//  tailwind — попутный ветер на драге; slip — ошибка пилота (только у бота).
function addEvents(tr, track, seed) {
  const r = rng((seed ^ 0x9e3779b9) >>> 0), L = tr.L, ev = [];
  const W = WEATHER[tr.cond.weather];
  tr.wz = [{ s0: 0, w: tr.cond.weather }];
  tr.zones = [];           // участки с другим сцеплением: { s0, s1, mu, kind }
  tr.bumps = [];           // ямы: позиции, м
  tr.wind = null;          // порывы бокового ветра через каждые 20 м
  if (W.wind > 0) {
    const n = Math.ceil((L + 400) / 20) + 1, g = new Float64Array(n);
    let x = 0;
    for (let i = 0; i < n; i++) { x = x * 0.7 + (r() * 2 - 1) * 0.6; g[i] = x * W.wind; }
    tr.wind = g;
  }
  if (track === 'drag') {
    if (r() < 0.35) { const s0 = 120 + Math.floor(r() * 150); ev.push({ kind: 'tailwind', s0, s1: s0 + 60 }); }
    if (r() < 0.3) { tr.zones.push({ s0: 0, s1: 25, mu: 0.75, kind: 'wet' }); ev.push({ kind: 'patch', s0: 0, s1: 25, sub: 'wet' }); }
  } else {
    if (r() < 0.35) {
      const s0 = Math.floor(L * (0.3 + r() * 0.4)), x = r() < 0.5 ? -LANE : LANE;
      tr.obs.push({ kind: 'wreck', s0, x, v: 0, c: 100 }, { kind: 'wreck', s0: s0 + 5, x: x * 0.55, v: 0, c: 101 });
      for (let i = 0; i < 4; i++) tr.obs.push({ kind: 'cone', s0: s0 - 30 + i * 6, x: x * (1 - i * 0.12), v: 0, c: 102 + i });
      ev.push({ kind: 'crash', s0 });
    }
    // «ремонт» (конусы на полосе) убран; числа ГСЧ тратятся как раньше, чтобы у сыгранных заездов не сдвинулись другие события
    if (r() < 0.3) { r(); r(); }
    if (r() < 0.4) { const s0 = Math.floor(L * (0.2 + r() * 0.6)); ev.push({ kind: 'boost', s0, s1: s0 + 30 }); }
    if (r() < 0.35) {
      const s0 = Math.floor(L * (0.1 + r() * 0.8)), sub = track === 'rally' ? 'mud' : r() < 0.5 ? 'oil' : 'wet';
      tr.zones.push({ s0, s1: s0 + 25, mu: sub === 'oil' ? 0.55 : 0.7, kind: sub });
      ev.push({ kind: 'patch', s0, s1: s0 + 25, sub });
    }
    if (r() < 0.5) { const s0 = Math.floor(L * (0.2 + r() * 0.6)); ev.push({ kind: 'slip', s0, s1: s0 + 35 }); }
  }
  if (r() < 0.2) {
    const to = ['sun', 'rain', 'storm', 'fog', 'snow'].filter((w) => w !== tr.cond.weather)[Math.floor(r() * 4)];
    const s0 = Math.floor(L * 0.5);
    tr.wz.push({ s0, w: to });
    ev.push({ kind: 'change', s0, to });
  }
  // поломка: порог u одинаков для обоих, срабатывает, если u < (1 − надёжность) × 0,9
  ev.push({ kind: 'tech', s0: Math.floor(L * (0.25 + r() * 0.5)), u: r(), dur: Math.round(2.5 * TICK) });
  if (tr.T.bumps) for (let i = 0; i < tr.T.bumps; i++) tr.bumps.push(Math.floor(80 + r() * (L - 120)));
  tr.bumps.sort((a, b) => a - b);
  tr.events = ev;
}
export const weatherAt = (tr, s) => { let w = tr.wz?.[0]?.w ?? 'sun'; if (tr.wz) for (const z of tr.wz) if (s >= z.s0) w = z.w; return w; };
const zoneMu = (tr, s) => { let m = 1; if (tr.zones) for (const z of tr.zones) if (s >= z.s0 && s < z.s1) m *= z.mu; return m; };
// сцепление дороги в точке s при скорости v (0…1): погода × покрытие × аквапланирование в ливень
export function muAt(tr, s, v = 0) {
  if (!tr.v2) return 1;
  const W = WEATHER[weatherAt(tr, s)];
  let m = W.mu * zoneMu(tr, s);
  if (W.aqua && v > 22) { const q = 1 - (v - 22) * 0.012; m *= q < 0.65 ? 0.65 : q; }
  return m;
}
// предельное боковое ускорение в повороте: шины (управляемость) × дорога + прижим (аэро на скорости)
export function gripAt(tr, cp, s, v) {
  if (!tr.v2) return cp.grip;
  // хорошие шины важнее на мокром и в снегу: прибавка растёт, когда сцепление дороги ниже
  const mu = muAt(tr, s, v), tk = 1 + (cp.tireK - 1) * (2 - mu);
  return cp.grip * mu * tk + cp.aero * v * v * 0.0008;
}
export const windAt = (tr, s) => (tr.wind ? tr.wind[s < 0 ? 0 : Math.min(tr.wind.length - 1, Math.floor(s / 20))] : 0);
export const eventAt = (tr, kind, s) => tr.events?.find((e) => e.kind === kind && s >= e.s0 && s < (e.s1 ?? e.s0 + 1));
export const obsAt = (tr, o, tick) => o.s0 + o.v * (tick > tr.green ? (tick - tr.green) / TICK : 0);
export const curveAt = (tr, s) => tr.k[s < 0 ? 0 : s >= tr.k.length ? tr.k.length - 1 : Math.floor(s)];

// Характеристики машины → физика. reactionS — показатель навыка (0,98 … 0,20).
export function carParams(car, track, reactionS) {
  const vmax = Math.max(25, (car.max_speed || 180) / 3.6);
  const t0 = Math.max(1.8, (car.accel_x100 || 900) / 100);
  const r = Math.min(0.9, 27.8 / vmax);
  let ln = 0, p = r;                         // ln((1+r)/(1−r)) рядом — одинаково на любом движке
  for (let i = 1; i < 80; i += 2) { ln += p / i; p *= r * r; }
  ln *= 2;
  const h = clamp01((car.handling || 50) / 100), rel = clamp01((car.reliability || 70) / 100), pw = clamp01((car.power || 150) / 1000);
  const mass = carMass(car), mk = 1500 / mass;
  return {
    vmax, A: (vmax / (2 * t0)) * ln, grip: 9.81 * (0.85 + 0.55 * h) * DTRACKS[track].grip,
    steer: 4 + 3 * h, brake: 8 + 4 * h, nitroA: 3 + 5 * pw, rel, clutch: Math.round(reactionS * 0.4 * TICK),
    // для заездов 2.0: масса (тормоза), прижим и ветер (аэро), тяга шин (управляемость)
    mass, aero: carAero(car), trac: (0.75 + 0.45 * h) * (car.tireK ?? 1), brakeM: (mk < 0.8 ? 0.8 : mk > 1.15 ? 1.15 : mk) * (car.brakeK ?? 1),
    tireK: car.tireK ?? 1,
  };
}

export function newState(tr, x0 = -LANE) {
  return {
    tick: 0, s: 0, v: 0, x: x0, a: 0, gear: 1, rpm: 0.15, shiftT: 0, startAt: -1, launched: false, launch: null,
    spin: 0, bog: 0, nitro: Math.round(tr.T.nitro * TICK), nitroMax: Math.round(tr.T.nitro * TICK), nitroOn: false,
    prev: 0, finished: false, ms: 0, off: false, slide: 0, hits: 0, shift: null, cd: {}, passed: {}, hit: -1, near: -1,
    techT: 0, techDone: 0, boostDone: 0, bump: 0, ev: null, evDone: {},
  };
}

// Один шаг (1/60 с). mask — нажатые кнопки (B.*). Возвращает состояние.
export function step(tr, cp, st, mask) {
  const dt = 1 / TICK;
  const t = ++st.tick;
  const manual = !!tr.T.manual;
  const rise = (mask & B.SHIFT) && !(st.prev & B.SHIFT);
  st.prev = mask;
  st.hit = -1; st.near = -1; st.ev = null;
  if (st.finished) { st.v = st.v > 0.5 ? st.v * 0.985 : 0; st.s += st.v * dt; return st; }

  if (!st.launched) {
    if (manual) { st.rpm += (mask & B.GAS ? 1.5 : -2.2) * dt; st.rpm = st.rpm < 0.12 ? 0.12 : st.rpm > 1 ? 1 : st.rpm; }
    if (t >= tr.green && st.startAt < 0) {
      if (!manual) st.startAt = t + cp.clutch;
      else if (mask & B.GAS) {
        st.startAt = t + cp.clutch;
        const q = st.rpm;
        // на мокром и скользком старте колёса срываются раньше
        const qs = tr.v2 ? 0.9 - (1 - muAt(tr, 0)) * 0.5 : 0.9;
        st.launch = q > qs ? 'spin' : q < 0.45 ? 'bog' : q >= 0.6 && q <= qs - 0.1 ? 'perfect' : 'good';
      }
    }
    if (st.startAt >= 0 && t >= st.startAt) {
      st.launched = true;
      if (st.launch === 'spin') st.spin = 42;
      else if (st.launch === 'bog') st.bog = 30;
      else if (st.launch === 'perfect') st.v = 1.5;
    }
    if (!st.launched) return st;
  }

  st.nitroOn = !!(mask & B.NITRO) && st.nitro > 0 && !(mask & B.BRAKE);
  let vm = st.nitroOn ? cp.vmax * 1.08 : cp.vmax;
  if (tr.v2) {
    const tw = eventAt(tr, 'tailwind', st.s);
    if (tw) vm *= 1.03;
    if (tr.wind) vm *= 1 - 0.04 * (1 - cp.aero) * WEATHER[weatherAt(tr, st.s)].wind; // встречные порывы
  }
  const env = st.v >= vm ? 0 : 1 - (st.v * st.v) / (vm * vm);
  let a;
  if (manual) {
    let top = cp.vmax * GEARS[st.gear - 1];
    st.rpm = st.v / top;
    if (rise && st.gear < 6 && st.shiftT <= 0) {
      const q = st.rpm >= 0.9 && st.rpm < 0.98 ? 'perfect' : st.rpm >= 0.78 && st.rpm < 0.98 ? 'good' : st.rpm >= 0.98 ? 'late' : 'early';
      st.shiftT = q === 'perfect' ? 3 : q === 'good' ? 7 : 10;
      if (q === 'perfect') st.v += 0.4;
      st.gear++; st.shift = { tick: t, q };
      top = cp.vmax * GEARS[st.gear - 1];
      st.rpm = st.v / top;
    }
    if (st.shiftT > 0) { st.shiftT--; a = 0; }
    else if (st.rpm >= 1) { a = 0; if (st.v > top) st.v = top; }
    else a = cp.A * env * (0.45 + 0.55 * st.rpm);
  } else {
    a = mask & B.BRAKE ? -cp.brake * (tr.v2 ? WEATHER[weatherAt(tr, st.s)].brake * cp.brakeM * (0.5 + 0.5 * zoneMu(tr, st.s)) : 1) : cp.A * env;
    st.gear = 1 + Math.min(5, Math.floor((st.v / cp.vmax) * 6));
  }
  if (st.spin > 0) { st.spin--; a *= 0.35; }
  if (st.bog > 0) { st.bog--; a *= 0.55; }
  if (st.nitroOn) { st.nitro--; if (st.v < vm) a += cp.nitroA; }
  if (tr.v2) {
    // поломка: у ненадёжной машины на 2,5 с падает мощность
    const te = tr.events.find((e) => e.kind === 'tech');
    if (te && !st.techDone && st.s >= te.s0) { st.techDone = 1; if (te.u < (1 - cp.rel) * 0.9) { st.techT = te.dur; st.ev = 'tech'; } }
    if (st.techT > 0) { st.techT--; if (a > 0) a *= 0.45; }
    // тяга ограничена сцеплением: мощную машину на льду и в снегу срывает в пробуксовку
    if (a > 0) { const cap = 9.81 * muAt(tr, st.s, st.v) * cp.trac * (tr.T.slope ? 1 - tr.T.slope * 0.5 : 1); if (a > cap) a = cap; }
    if (tr.T.slope) a -= 9.81 * tr.T.slope * 0.35; // подъём на горной трассе
  }
  if (st.v > vm) a = a < -2 ? a : -2;

  if (!manual) {
    const ki = curveAt(tr, st.s);
    const demand = st.v * st.v * ki;           // боковое ускорение в повороте
    const steerIn = (mask & B.R ? 1 : 0) - (mask & B.L ? 1 : 0);
    const gripNow = tr.v2 ? gripAt(tr, cp, st.s, st.v) : cp.grip;
    const steerK = tr.v2 ? 0.55 + 0.45 * muAt(tr, st.s, st.v) : 1; // на льду руль слушается хуже
    let vx = steerIn * cp.steer * steerK * (st.v < 8 ? st.v / 8 : 1) - demand * 0.12;
    if (tr.v2 && tr.wind) vx += windAt(tr, st.s) * (1 - cp.aero) * 1.8;   // боковой ветер сносит лёгкий кузов
    const over = abs(demand) - gripNow;
    st.slide = 0;
    if (over > 0) { vx -= sgn(demand) * over * 0.35; a -= over * 0.45; st.slide = over; }
    st.x += vx * dt;
    st.off = abs(st.x) > HALF;
    if (st.off) { a -= (5 + st.v * 0.12) * (1.3 - 0.5 * cp.rel); }
    if (abs(st.x) > WALL) { st.x = sgn(st.x) * WALL; st.v *= 0.985; }
    for (let i = 0; i < tr.obs.length; i++) {
      const o = tr.obs[i];
      const ds = obsAt(tr, o, t) - st.s;
      if (ds > 60 || ds < -8) continue;
      const dx = abs(o.x - st.x);
      const car = o.kind === 'car', big = car || o.kind === 'wreck', cone = o.kind === 'cone';
      if (!(st.cd[i] > t) && ds > -1 && ds < (big ? 4.2 : cone ? 1.0 : 1.6) && dx < (big ? 1.85 : cone ? 0.9 : 1.3)) {
        if (car) { if (st.v > o.v * 0.85) st.v = o.v * 0.85; }
        else if (o.kind === 'wreck') st.v *= 0.45 + 0.3 * cp.rel;
        else if (cone) st.v *= 0.92;
        else st.v *= 0.55 + 0.25 * cp.rel;
        st.cd[i] = t + 60; st.hits++; st.hit = i;
        st.x += st.x >= o.x ? 0.5 : -0.5;
      }
      if (!st.passed[i] && ds < -4.5) {
        st.passed[i] = 1;
        if (car && !(st.cd[i] > t - 60) && dx < 2.9) { st.nitro = Math.min(st.nitroMax, st.nitro + 24); st.near = i; }
      }
    }
  }

  st.a = a;
  st.v += a * dt;
  if (st.v < 0) st.v = 0;
  const s0 = st.s;
  st.s += st.v * dt;
  if (tr.v2) {
    // бонусный участок — запас нитро; ямы — потеря скорости (меньше у надёжной машины)
    const bo = tr.events.find((e) => e.kind === 'boost');
    if (bo && !st.boostDone && st.s >= bo.s0 && s0 < bo.s1 && abs(st.x) < HALF) { st.boostDone = 1; st.nitro = Math.min(st.nitroMax, st.nitro + 90); st.ev = 'boost'; }
    while (st.bump < tr.bumps.length && tr.bumps[st.bump] <= st.s) { if (tr.bumps[st.bump] > s0) { st.v *= 0.95 + 0.04 * cp.rel; st.ev = 'bump'; } st.bump++; }
    for (const e of tr.events) {
      if (st.evDone[e.kind] || st.s < e.s0 || s0 >= e.s0) continue;
      if (e.kind === 'change' || e.kind === 'patch' || e.kind === 'crash') { st.evDone[e.kind] = 1; st.ev = st.ev ?? e.kind; }
    }
  }
  if (st.s >= tr.L) {
    const frac = (tr.L - s0) / (st.s - s0);
    st.finished = true;
    st.ms = Math.round((t - 1 - tr.green + frac) * (1000 / TICK));
  }
  return st;
}

// Пересчёт заезда по нажатиям: inputs = [[тик, кнопки], …] — кнопки действуют с этого тика.
export function simulate(tr, cp, inputs, x0 = -LANE) {
  const st = newState(tr, x0);
  let i = 0, mask = 0;
  while (!st.finished && st.tick < tr.maxTicks) {
    while (i < inputs.length && inputs[i][0] <= st.tick + 1) mask = inputs[i++][1];
    step(tr, cp, st, mask);
  }
  return st;
}

export function validInputs(x, maxTicks) {
  if (!Array.isArray(x) || x.length > MAX_INPUTS) return false;
  let last = 0;
  for (const e of x) {
    if (!Array.isArray(e) || e.length !== 2) return false;
    const [t, m] = e;
    if (!Number.isInteger(t) || !Number.isInteger(m) || t < last || t > maxTicks || m < 0 || m > 63) return false;
    last = t;
  }
  return true;
}

// ---------- соперник-бот: «водитель» с уровнем a (0,55 … 0,9) ----------
export function aiDriver(seed, a) {
  const r = rng(seed ^ 0x5bd1e995);
  return {
    a, react: Math.round(8 + (1 - a) * 30 + r() * 8), launchRpm: 0.7 + (r() - 0.5) * (1 - a) * 0.6,
    shiftRpm: 0.95 - (1 - a) * 0.32 - r() * 0.04, nitroGear: 3 + Math.floor(r() * 2),
    margin: 0.84 + a * 0.14, lane: LANE, wobble: (1 - a) * 0.5,
  };
}
export function aiMask(tr, cp, st, ai) {
  const t = st.tick + 1;
  if (tr.T.manual) {
    let m = 0;
    if (!st.launched) { if (t < tr.green ? st.rpm < ai.launchRpm : t >= tr.green + ai.react || st.rpm < ai.launchRpm) m |= B.GAS; return m; }
    if (st.gear < 6 && st.shiftT <= 0 && st.rpm >= ai.shiftRpm && !(st.prev & B.SHIFT)) m |= B.SHIFT;
    if (st.gear >= ai.nitroGear) m |= B.NITRO;
    return m;
  }
  if (!st.launched) return 0;
  let m = 0;
  // тормоз перед поворотом
  let kmax = 0;
  const look = st.v * 1.8 + 12;
  for (let d = 0; d < look; d += 4) { const k = abs(curveAt(tr, st.s + d)); if (k > kmax) kmax = k; }
  if (kmax > 0) {
    const g = tr.v2 ? gripAt(tr, cp, st.s + look * 0.5, st.v) : cp.grip;
    const vis = tr.v2 ? WEATHER[weatherAt(tr, st.s)].vis : 1;
    const vl = Math.sqrt(g / kmax) * ai.margin * (tr.v2 ? 0.93 + 0.07 * vis : 1);
    if (st.v > vl + 0.5) m |= B.BRAKE;
  }
  // объезд препятствий: из нескольких линий выбираем самую свободную на 55 м вперёд
  let tx = ai.lane, best = -1;
  for (const cx of [ai.lane, -LANE, LANE, -2.3, 0, 2.3]) {
    let free = 9;
    for (const o of tr.obs) {
      const ds = obsAt(tr, o, t) - st.s;
      if (ds > -2 && ds < 55) { const d = abs(o.x - cx); if (d < free) free = d; }
    }
    if (free > best + 0.3) { best = free; tx = cx; }
  }
  ai.lane = tx;
  let want = (tx - st.x) * 1.8 + st.v * st.v * curveAt(tr, st.s) * 0.12;
  if (tr.v2) {
    if (tr.wind) want -= windAt(tr, st.s) * (1 - cp.aero) * 1.8 * 0.9; // бот парирует ветер
    const sl = eventAt(tr, 'slip', st.s);
    if (sl) want += (sl.s0 % 2 ? 1.4 : -1.4); // ошибка пилота
  }
  if (want > 0.6 + ai.wobble) m |= B.R; else if (want < -0.6 - ai.wobble) m |= B.L;
  // нитро на прямой
  let kn = 0;
  for (let d = 0; d < 150; d += 10) { const k = abs(curveAt(tr, st.s + d)); if (k > kn) kn = k; }
  if (kn < 0.002 && st.v > 15 && !(m & B.BRAKE)) m |= B.NITRO;
  return m;
}
export function simulateAi(tr, cp, ai, x0 = LANE) {
  const st = newState(tr, x0);
  while (!st.finished && st.tick < tr.maxTicks) step(tr, cp, st, aiMask(tr, cp, st, ai));
  return st;
}
