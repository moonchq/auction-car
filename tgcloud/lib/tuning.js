// lib/tuning.js — тюнинг машины игрока: просмотр (уровни, цены, «до/после») и покупка уровня.
// Проверки и списание денег — триггеры tuning_buys (lib/ddl12.js), здесь — подготовка и ответ.
import { GameError, toGameError, idOf } from './engine.js';
import { PARTS, PART_IDS, MAX_LEVEL, MAX_GAIN, tunePrice, applyTune, levelsOf, tuneTotal } from './tune.js';
import { strength } from './catalog_world.js';

const NOW = '(SELECT now FROM v_now)';
export async function tuneOf(db, userCarId) {
  const rows = await db.all('SELECT part, level FROM car_tuning WHERE user_car_id = :i', { ':i': userCarId });
  return levelsOf(Object.fromEntries(rows.map((r) => [r.part, r.level])));
}
// сила машины для подбора соперника (та же формула, что у цен каталога)
export const carStrength = (c) => strength({ hp: c.power, speed: c.max_speed, accel: c.accel_x100 / 100 });

export async function tuneView(db, uid, userCarId) {
  const uc = await db.get(`SELECT uc.id AS user_car_id, c.* FROM user_cars uc JOIN cars c ON c.id = uc.car_id
    WHERE uc.id = :i AND uc.user_id = :u AND uc.status = 'owned'`, { ':i': userCarId, ':u': uid });
  if (!uc) throw new GameError('CAR_NOT_FOUND');
  const L = await tuneOf(db, uc.user_car_id);
  const tuned = applyTune(uc, L);
  const spent = (await db.get('SELECT COALESCE(sum(price), 0) AS s FROM tuning_buys WHERE user_car_id = :i', { ':i': uc.user_car_id })).s;
  const parts = PART_IDS.map((p) => {
    const lvl = L[p], next = lvl < MAX_LEVEL ? applyTune(uc, { ...L, [p]: lvl + 1 }) : null;
    return { id: p, name: PARTS[p].name, icon: PARTS[p].icon, what: PARTS[p].what, level: lvl, max: MAX_LEVEL, steps: PARTS[p].steps,
      price: next ? tunePrice(uc.price, lvl + 1) : null, after: next && pick(next) };
  });
  return { max_gain: MAX_GAIN, car: pick(uc), tuned: pick(tuned), base_strength: carStrength(uc), strength: carStrength(tuned), total: tuneTotal(L), spent, parts, levels: L };
}
const pick = (c) => ({ id: c.id, power: c.power, max_speed: c.max_speed, accel_x100: c.accel_x100, handling: c.handling, reliability: c.reliability,
  tireK: c.tireK ?? 1, brakeK: c.brakeK ?? 1, aeroAdd: c.aeroAdd ?? 0, massK: c.massK ?? 1, power0: c.power0 ?? c.power, body: c.body, price: c.price, name: c.name, rarity: c.rarity });

export async function tuneBuy(db, uid, userCarId, part, opId) {
  if (!PART_IDS.includes(part)) throw new GameError('BAD_INPUT');
  const op = `tune:${uid}:${String(opId ?? '').slice(0, 64)}`;
  const done = await db.get('SELECT * FROM tuning_buys WHERE op_id = :op', { ':op': op });
  if (!done) {
    const uc = await db.get(`SELECT uc.id, c.price FROM user_cars uc JOIN cars c ON c.id = uc.car_id WHERE uc.id = :i AND uc.user_id = :u AND uc.status = 'owned'`,
      { ':i': idOf(userCarId), ':u': uid });
    if (!uc) throw new GameError('CAR_NOT_FOUND');
    const lvl = (await tuneOf(db, uc.id))[part] + 1;
    if (lvl > MAX_LEVEL) throw new GameError('TUNE_MAX');
    try {
      await db.run(`INSERT INTO tuning_buys (op_id, user_id, user_car_id, part, level, price, created_at) VALUES (:op, :u, :uc, :p, :l, :pr, ${NOW})`,
        { ':op': op, ':u': uid, ':uc': uc.id, ':p': part, ':l': lvl, ':pr': tunePrice(uc.price, lvl) });
    } catch (e) { throw toGameError(e) ?? e; }
  }
  return tuneView(db, uid, idOf(userCarId));
}
