// lib/tune.js — тюнинг машин. Один и тот же файл у сервера и Mini App (копия web/src/tune.js).
// 8 узлов по 5 уровней. Прирост — в процентах от заводских характеристик, поэтому дешёвая машина
// после полного тюнинга остаётся в своём классе (+45 % мощности максимум), но заметно быстрее.
// Цена уровня — процент от стоимости машины (сумма 5 уровней = 45 %), не меньше $300 за уровень.
// Уровни хранятся в car_tuning (по машине игрока), заезд запоминает их при старте (drives.tune).

export const MAX_LEVEL = 5;
export const LEVEL_PCT = [3, 5, 8, 12, 17];  // цена уровня 1…5, % цены машины
export const MIN_STEP = 300;
// на 1 уровень: power/speed/accel — доля (accel меньше — лучше), handling/rel — пункты,
// grip — сцепление шин, brake — тормоза, aero — прижим, mass — масса
export const PARTS = {
  engine: { name: 'Двигатель', icon: '⚙️', per: { power: 0.04, speed: 0.012, accel: -0.015 }, what: 'мощность и максималка' },
  turbo: { name: 'Турбонаддув', icon: '🌀', per: { power: 0.05, accel: -0.02, rel: -2 }, what: 'мощность, но надёжность ниже' },
  gearbox: { name: 'Трансмиссия', icon: '🔧', per: { accel: -0.03, speed: 0.008 }, what: 'разгон' },
  suspension: { name: 'Подвеска', icon: '🛞', per: { handling: 3, rel: 1 }, what: 'управляемость, ямы' },
  tires: { name: 'Шины', icon: '⭕', per: { handling: 2, grip: 0.03 }, what: 'сцепление, особенно в дождь и снег' },
  brakes: { name: 'Тормоза', icon: '🛑', per: { brake: 0.07 }, what: 'короче тормозной путь' },
  aero: { name: 'Аэродинамика', icon: '🪽', per: { aero: 0.04, handling: 1 }, what: 'прижим на скорости, ветер' },
  weight: { name: 'Облегчение', icon: '🪶', per: { mass: -0.03, accel: -0.012 }, what: 'масса: тормоза и разгон' },
};
export const PART_IDS = Object.keys(PARTS);

export function tunePrice(carPrice, level) {
  if (level < 1 || level > MAX_LEVEL) return null;
  return Math.max(MIN_STEP, Math.round((carPrice * LEVEL_PCT[level - 1]) / 100 / 100) * 100);
}
export const levelsOf = (tune) => Object.fromEntries(PART_IDS.map((p) => [p, Math.max(0, Math.min(MAX_LEVEL, Math.floor(Number(tune?.[p]) || 0)))]));
export const tuneTotal = (tune) => PART_IDS.reduce((s, p) => s + (levelsOf(tune)[p] || 0), 0);

// Характеристики машины с тюнингом (целые числа, как в каталоге) + параметры физики заезда
export function applyTune(car, tune) {
  const L = levelsOf(tune);
  const sum = (k) => PART_IDS.reduce((s, p) => s + (PARTS[p].per[k] ?? 0) * L[p], 0);
  if (!tuneTotal(L)) return { ...car, tune: L };
  return {
    ...car,
    power: Math.round((car.power ?? 150) * (1 + sum('power'))),
    max_speed: Math.round((car.max_speed ?? 180) * (1 + sum('speed'))),
    accel_x100: Math.round((car.accel_x100 ?? 900) * (1 + sum('accel'))),
    handling: Math.min(100, Math.round((car.handling ?? 50) + sum('handling'))),
    reliability: Math.max(30, Math.min(100, Math.round((car.reliability ?? 70) + sum('rel')))),
    tireK: 1 + sum('grip'), brakeK: 1 + sum('brake'), aeroAdd: sum('aero'), massK: 1 + sum('mass'),
    power0: car.power0 ?? car.power, tune: L,
  };
}
