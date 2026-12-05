// lib/upgrade.js — апгрейдер: свои машины (1–6) и доплата деньгами → машина дороже с шансом по цене.
// Шанс считается и проверяется в триггере upgrades_bi (lib/ddl12.js); здесь — подбор целей и бросок.
import { COPIES } from './sql.js';
import { GameError, toGameError, settings, getUser, idOf } from './engine.js';

const NOW = '(SELECT now FROM v_now)';
const roll = () => {
  const b = new Uint32Array(1);
  globalThis.crypto.getRandomValues(b);
  return b[0] % 1_000_000;
};

const cashOf = (v) => { const n = Math.floor(Number(v) || 0); if (!Number.isSafeInteger(n) || n < 0) throw new GameError('BAD_AMOUNT'); return n; };
async function stake(db, uid, itemIds, st, cash = 0) {
  const ids = [...new Set((Array.isArray(itemIds) ? itemIds : []).map(idOf))];
  if (!ids.length || ids.length > st.upgrade_max_items) throw new GameError('BAD_ITEMS');
  const rows = await db.all(`SELECT u.id, c.price FROM user_cars u JOIN cars c ON c.id = u.car_id
    WHERE u.user_id = :u AND u.status = 'owned' AND u.id IN (${ids.join(',')})`, { ':u': uid });
  if (rows.length !== ids.length) throw new GameError('CAR_NOT_FOUND');
  return { ids, cars: rows.reduce((s, r) => s + r.price, 0), value: rows.reduce((s, r) => s + r.price, 0) + cash };
}
const chanceOf = (inV, target, edge, st) => Math.min(st.upgrade_max_ppm, Math.floor((inV * (10000 - edge) * 100) / target));

// Цели: активные машины дороже ставки, с шансом не ниже минимального; от дешёвых к дорогим
export async function upgradeTargets(db, uid, itemIds, cashIn = 0) {
  const st = await settings(db), u = await getUser(db, uid);
  const edge = u?.is_vip ? st.upgrade_edge_vip_bps : st.upgrade_edge_bps;
  const cash = cashOf(cashIn);
  const { value, cars: carsValue } = await stake(db, uid, itemIds, st, cash);
  const maxPrice = Math.floor((value * (10000 - edge) * 100) / st.upgrade_min_ppm);
  const cars = await db.all(`SELECT id, name, country, rarity, price, power, max_speed, accel_x100, body, color, code FROM cars
    WHERE is_active = 1 AND price > :v AND price <= :m ORDER BY price, id`, { ':v': value, ':m': maxPrice });
  return { value, cars_value: carsValue, cash, balance: u?.balance ?? 0, edge_bps: edge, max_ppm: st.upgrade_max_ppm, min_ppm: st.upgrade_min_ppm, max_items: st.upgrade_max_items,
    targets: cars.map((c) => ({ ...c, chance_ppm: chanceOf(value, c.price, edge, st) })) };
}

export async function upgradeSpin(db, uid, itemIds, targetId, opId, cashIn = 0) {
  const op = `up:${uid}:${String(opId ?? '').slice(0, 64)}`;
  const done = await db.get('SELECT * FROM upgrades WHERE op_id = :op', { ':op': op });
  if (done) return result(db, done);
  const st = await settings(db), u = await getUser(db, uid);
  const edge = u?.is_vip ? st.upgrade_edge_vip_bps : st.upgrade_edge_bps;
  const cash = cashOf(cashIn);
  const { ids, value } = await stake(db, uid, itemIds, st, cash);
  const target = await db.get('SELECT id, price FROM cars WHERE id = :c AND is_active = 1', { ':c': idOf(targetId) });
  if (!target) throw new GameError('BAD_TARGET');
  if (target.price <= value) throw new GameError('TARGET_TOO_CHEAP');
  const chance = chanceOf(value, target.price, edge, st);
  if (chance < st.upgrade_min_ppm) throw new GameError('CHANCE_TOO_LOW');
  const r = roll();
  try {
    await db.run(`INSERT INTO upgrades (op_id, user_id, items, cash, target_car_id, in_value, target_value, chance_ppm, roll, won, created_at)
      VALUES (:op, :u, :items, :cash, :t, :v, :tv, :ch, :r, :w, ${NOW})`,
      { ':op': op, ':u': uid, ':items': JSON.stringify(ids), ':cash': cash, ':t': target.id, ':v': value, ':tv': target.price, ':ch': chance, ':r': r, ':w': r < chance ? 1 : 0 });
  } catch (e) { throw toGameError(e) ?? e; }
  return result(db, await db.get('SELECT * FROM upgrades WHERE op_id = :op', { ':op': op }));
}

async function result(db, row) {
  const prize = row.won ? await db.get(`SELECT id, status, sold_amount FROM user_cars WHERE source = 'upgrade' AND source_ref = :i`, { ':i': row.id }) : null;
  const car = await db.get(`SELECT c.*, ${COPIES()} FROM cars c WHERE c.id = :c`, { ':c': row.target_car_id });
  return { id: row.id, won: !!row.won, chance_ppm: row.chance_ppm, roll: row.roll, in_value: row.in_value, cash: row.cash ?? 0, target_value: row.target_value,
    items: JSON.parse(row.items), car, user_car_id: prize?.id ?? null };
}

// Последние апгрейды игрока (для истории на экране)
export async function upgradeHistory(db, uid, limit = 10) {
  const rows = await db.all(`SELECT g.id, g.won, g.chance_ppm, g.in_value, g.target_value, g.created_at, c.name, c.rarity, g.target_car_id AS car_id
    FROM upgrades g JOIN cars c ON c.id = g.target_car_id WHERE g.user_id = :u ORDER BY g.id DESC LIMIT :n`, { ':u': uid, ':n': limit });
  return rows.map((r) => ({ ...r, won: !!r.won }));
}
