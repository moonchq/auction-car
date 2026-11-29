// lib/tune.js — тюнинг машин: 8 узлов по 5 ступеней, у каждой ступени — реальная доработка
// (прошивка Stage 1, даунпайп, койловеры, карбон-керамика…). Прирост — в процентах от заводских
// характеристик и ограничен тем, что даёт настоящий тюнинг: полный тюнинг машины — максимум
// +20 % мощности, −20 % времени разгона, +20 % к тормозам, +15 % сцепления. Дешёвая машина
// остаётся в своём классе. Цена ступени — процент стоимости машины (5 ступеней узла = 70 %,
// полный тюнинг = 5,6 цены машины), не меньше $1 000 за ступень.
// Уровни хранятся в car_tuning (по машине игрока), заезд запоминает их при старте (drives.tune).

export const MAX_LEVEL = 5;
export const LEVEL_PCT = [5, 8, 12, 18, 27];  // цена ступени 1…5, % цены машины
export const MIN_STEP = 1000;
export const MAX_GAIN = 0.2;                  // потолок: мощность +20 %, разгон −20 %
// total — прирост узла за все 5 ступеней (делится поровну между ступенями):
// power/speed/accel — доля (accel меньше — лучше), handling/rel — пункты, grip — сцепление шин,
// brake — тормоза, aero — прижим, mass — масса
export const PARTS = {
  engine: { name: 'Двигатель', icon: '⚙️', what: 'мощность и разгон', total: { power: 0.08, speed: 0.025, accel: -0.04 },
    steps: ['Прошивка Stage 1', 'Холодный впуск', 'Спортивный выхлоп', 'Прошивка Stage 2', 'Распредвалы и форсунки'] },
  turbo: { name: 'Наддув', icon: '🌀', what: 'мощность, но надёжность ниже', total: { power: 0.12, speed: 0.03, accel: -0.06, rel: -5 },
    steps: ['Даунпайп', 'Увеличенный интеркулер', 'Турбина побольше', 'Прошивка Stage 3', 'Гибридная турбина'] },
  gearbox: { name: 'Трансмиссия', icon: '🔧', what: 'разгон', total: { accel: -0.06 },
    steps: ['Облегчённый маховик', 'Спортивное сцепление', 'Короткие передачи', 'Блокировка дифференциала', 'Секвентальная КПП'] },
  suspension: { name: 'Подвеска', icon: '🛞', what: 'управляемость, ямы', total: { handling: 8, rel: 2 },
    steps: ['Спортивные пружины', 'Стабилизаторы', 'Койловеры', 'Полиуретановые сайлентблоки', 'Трековый развал-схождение'] },
  tires: { name: 'Шины и диски', icon: '⭕', what: 'сцепление, особенно в дождь и снег', total: { handling: 6, grip: 0.15 },
    steps: ['Спортивная резина', 'Кованые диски', 'Широкие шины', 'Полуслики', 'Слики R-compound'] },
  brakes: { name: 'Тормоза', icon: '🛑', what: 'короче тормозной путь', total: { brake: 0.2 },
    steps: ['Спортивные колодки', 'Армированные шланги', 'Перфорированные диски', 'Многопоршневые суппорты', 'Карбон-керамика'] },
  aero: { name: 'Аэродинамика', icon: '🪽', what: 'прижим на скорости, ветер', total: { aero: 0.15, handling: 3, speed: -0.01 },
    steps: ['Сплиттер', 'Боковые юбки', 'Диффузор', 'Антикрыло', 'Активная аэродинамика'] },
  weight: { name: 'Облегчение', icon: '🪶', what: 'масса: тормоза и разгон', total: { mass: -0.08, accel: -0.04 },
    steps: ['Без запаски и шумоизоляции', 'Ковшеобразные сиденья', 'Карбоновый капот', 'Лёгкий аккумулятор и стёкла', 'Карбоновые панели'] },
};
export const PART_IDS = Object.keys(PARTS);

export function tunePrice(carPrice, level) {
  if (level < 1 || level > MAX_LEVEL) return null;
  return Math.max(MIN_STEP, Math.round((carPrice * LEVEL_PCT[level - 1]) / 100 / 100) * 100);
}
export const levelsOf = (tune) => Object.fromEntries(PART_IDS.map((p) => [p, Math.max(0, Math.min(MAX_LEVEL, Math.floor(Number(tune?.[p]) || 0)))]));
export const tuneTotal = (tune) => PART_IDS.reduce((s, p) => s + (levelsOf(tune)[p] || 0), 0);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

// Характеристики машины с тюнингом (целые числа, как в каталоге) + параметры физики заезда
export function applyTune(car, tune) {
  const L = levelsOf(tune);
  const sum = (k) => PART_IDS.reduce((s, p) => s + ((PARTS[p].total[k] ?? 0) * L[p]) / MAX_LEVEL, 0);
  if (!tuneTotal(L)) return { ...car, tune: L };
  return {
    ...car,
    power: Math.round((car.power ?? 150) * (1 + clamp(sum('power'), 0, MAX_GAIN))),
    max_speed: Math.round((car.max_speed ?? 180) * (1 + sum('speed'))),
    accel_x100: Math.round((car.accel_x100 ?? 900) * (1 + clamp(sum('accel'), -MAX_GAIN, 0))),
    handling: Math.min(100, Math.round((car.handling ?? 50) + sum('handling'))),
    reliability: clamp(Math.round((car.reliability ?? 70) + sum('rel')), 30, 100),
    tireK: 1 + sum('grip'), brakeK: 1 + sum('brake'), aeroAdd: sum('aero'), massK: 1 + sum('mass'),
    power0: car.power0 ?? car.power, tune: L,
  };
}
