import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb } from './db-shim.js';
import * as E from '../tgcloud/lib/engine.js';
import * as G from '../tgcloud/lib/engine3.js';

const schema = async (db) => (await db.all("SELECT type, name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name")).map((r) => r.type + ':' + r.name);

test('миграция 28: cars пересобрана без потерь, мистическая редкость работает', async () => {
  const db = makeDb(); E.dropSettingsCache();
  // база «как сейчас на сервере»: все миграции до 27
  await db.run('CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL)');
  await db.run('INSERT INTO schema_migrations (id, applied_at) VALUES (28, 0), (29, 0), (30, 0), (31, 0), (32, 0), (33, 0), (34, 0), (35, 0), (36, 0), (37, 0), (38, 0), (39, 0), (40, 0), (41, 0), (42, 0), (43, 0), (44, 0), (45, 0), (46, 0), (47, 0), (48, 0), (49, 0), (50, 0), (51, 0), (52, 0), (53, 0), (54, 0), (55, 0), (56, 0), (57, 0), (58, 0), (59, 0), (60, 0), (61, 0), (62, 0), (63, 0), (64, 0), (65, 0), (66, 0), (67, 0), (68, 0), (69, 0), (70, 0), (71, 0), (72, 0), (73, 0), (74, 0), (75, 0), (76, 0), (77, 0), (78, 0), (79, 0), (80, 0), (81, 0), (82, 0), (83, 0), (84, 0), (85, 0)');
  await E.migrate(db);
  await E.ensureUser(db, { id: 2, username: 'u2' });
  await db.run(`INSERT INTO car_grants (op_id, user_id, car_id, source, created_at) VALUES ('g1', 2, 57, 'admin', (SELECT now FROM v_now))`);
  // старая схема: мистическую не записать
  await assert.rejects(db.run("UPDATE cars SET rarity = 'mystic' WHERE id = 57"));
  const before = await schema(db);
  const carsBefore = await db.all('SELECT * FROM cars ORDER BY id');
  const gBefore = await db.all('SELECT * FROM user_cars ORDER BY id');
  await db.run('DELETE FROM schema_migrations WHERE id = 28');
  assert.deepEqual(await E.migrate(db), [28]);
  await db.run('DELETE FROM schema_migrations WHERE id = 29');
  E.dropSettingsCache();
  assert.deepEqual(await schema(db), before, 'все таблицы, индексы, триггеры и представления на месте');
  assert.deepEqual(await db.all('SELECT * FROM cars ORDER BY id'), carsBefore, 'машины не изменились');
  assert.deepEqual(await db.all('SELECT * FROM user_cars ORDER BY id'), gBefore, 'гаражи не изменились');
  assert.deepEqual(await E.audit(db), []);
  await db.run('DELETE FROM schema_migrations WHERE id >= 30');
  assert.deepEqual(await E.migrate(db), [29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85]);
  // мистическая: записывается, падает из контейнера с шансом, выставляется на рынок
  await db.run("UPDATE cars SET rarity = 'epic' WHERE rarity = 'mystic'");
  await db.run("UPDATE cars SET rarity = 'mystic' WHERE id = 57"); // единственная мистическая в контейнере
  const ch = await E.chances(db, 8);
  assert.equal(ch.mystic, 1); // в «Неизвестном» легендарных нет — их шанс 0
  await db.run('UPDATE containers SET chance_common = 0, chance_rare = 0, chance_epic = 0, chance_mythic = 0, chance_mystic = 1000 WHERE id = 8');
  assert.equal(await E.rollCar(db, 8), 57);
  const uc = (await db.get('SELECT id FROM user_cars WHERE user_id = 2')).id;
  const l = await G.listCar(db, 2, uc, 1000);
  assert.ok(l.id);
});

test('у каждой машины трёхзначный номер: каталог из car_codes.js, остальные 900+, номера не повторяются', async () => {
  const { CAR_CODES } = await import('../tgcloud/lib/car_codes.js');
  const { worldIds } = await import('../tgcloud/lib/ddl8.js');
  for (let c = 1; c <= 8; c++) for (const id of worldIds(c)) assert.ok(CAR_CODES[id] >= c * 100 && CAR_CODES[id] < c * 100 + 100, `нет номера у машины ${id}`);
  const db = makeDb(); E.dropSettingsCache();
  await E.migrate(db);
  const rows = await db.all('SELECT id, code FROM cars');
  assert.ok(rows.every((r) => r.code >= 100 && r.code <= 999), 'все номера трёхзначные');
  assert.equal(new Set(rows.map((r) => r.code)).size, rows.length, 'номера не повторяются');
  for (const r of rows) if (CAR_CODES[r.id]) assert.equal(r.code, CAR_CODES[r.id]);
  assert.ok(rows.filter((r) => !CAR_CODES[r.id]).every((r) => r.code >= 900));
  await assert.rejects(db.run('UPDATE cars SET code = 1000 WHERE id = 1'));
});

test('эксклюзив с тиражом: когда выдан весь тираж, машина больше не выпадает', async () => {
  const db = makeDb(); E.dropSettingsCache();
  await E.migrate(db);
  await E.ensureUser(db, { id: 2, username: 'u2' });
  const car = (await db.get("SELECT c.id FROM cars c JOIN container_cars cc ON cc.car_id = c.id WHERE cc.container_id = 8 AND c.rarity = 'mystic' LIMIT 1")).id;
  await db.run("UPDATE cars SET rarity = 'epic' WHERE rarity = 'mystic' AND id <> :c", { ':c': car });
  await db.run('UPDATE containers SET chance_common = 0, chance_rare = 0, chance_epic = 0, chance_mythic = 0, chance_mystic = 1000 WHERE id = 8');
  await db.run('UPDATE cars SET exclusive = 1, edition = 1 WHERE id = :c', { ':c': car });
  assert.equal(await E.rollCar(db, 8), car);
  await db.run(`INSERT INTO car_grants (op_id, user_id, car_id, source, created_at) VALUES ('x1', 2, :c, 'admin', (SELECT now FROM v_now))`, { ':c': car });
  assert.notEqual(await E.rollCar(db, 8), car, 'тираж выдан — больше не выпадает');
  assert.equal((await E.chances(db, 8)).mystic, 0, 'и шанс мистической в контейнере теперь 0');
});

test('машины сезона Battle Pass после пересчёта: премиум — эпическая, делюкс — легендарная, не пустые', async () => {
  const db = makeDb(); E.dropSettingsCache();
  await E.migrate(db);
  const s = await db.all('SELECT b.prem_car_id, b.dx_car_id, p.rarity AS pr, d.rarity AS dr FROM bp_seasons b LEFT JOIN cars p ON p.id = b.prem_car_id LEFT JOIN cars d ON d.id = b.dx_car_id');
  for (const x of s) {
    if (x.prem_car_id != null) assert.equal(x.pr, 'epic');
    if (x.dx_car_id != null) assert.equal(x.dr, 'mythic');
  }
});

test('цена контейнера в своей вилке (не выше $19 900) и равна средней машине из него; шансы растут с ценой; мистическая всегда 1 из 1000', async () => {
  const db = makeDb(); E.dropSettingsCache();
  await E.migrate(db);
  const { containerCars, CONTAINER_MAX } = await import('../tgcloud/lib/catalog_world.js');
  const { expectedValue, tOf } = await import('../tgcloud/lib/odds.js');
  for (const c of [1, 2, 3, 4, 6, 7, 8, 9]) {
    const ct = await db.get('SELECT c.price, m.min_price, m.max_price, m.t_top_pm FROM containers c JOIN container_meta m ON m.container_id = c.id WHERE c.id = :c', { ':c': c });
    assert.ok(ct.min_price <= ct.price && ct.price <= ct.max_price && ct.max_price <= CONTAINER_MAX, `контейнер ${c}: ${ct.min_price} ≤ ${ct.price} ≤ ${ct.max_price}`);
    // при стартовой цене средняя машина из контейнера не дешевле его; с 04.12.2026 контейнеры не дороже $19 900
    // при тех же шансах — перевес в пользу игрока до +40%, торги поднимают цену дальше
    const cars = containerCars(c);
    const ev = expectedValue(cars, tOf(ct.price, ct.min_price, ct.max_price, ct.t_top_pm / 1000));
    assert.ok(ev >= ct.price && ev <= ct.price * 1.4, `контейнер ${c}: цена ${ct.price}, средняя машина ${Math.round(ev)}`);
    const lo = await E.chances(db, c, ct.min_price), hi = await E.chances(db, c, ct.max_price);
    const myst = cars.some((x) => x.rarity === 'mystic') ? 1 : 0; // мистическая — 1 из 1000, если она есть в контейнере
    assert.equal(lo.mystic, myst); assert.equal(hi.mystic, myst);
    assert.equal(['common', 'rare', 'epic', 'mythic', 'mystic'].reduce((s2, r) => s2 + lo[r], 0), 1000);
    assert.ok(hi.common < lo.common && hi.epic >= lo.epic, `контейнер ${c}: дороже — выше шанс редких`);
    // шанс редкой растёт к верху вилки; tTop (миграция 62) ослабляет рост у части контейнеров
    if (lo.rare) { assert.equal(lo.rare, 50); assert.ok(hi.rare > 50 && hi.rare <= 140); if (ct.t_top_pm === 1000) assert.equal(hi.rare, 140); }
  }
});

test('бонус: в 00:00 и 12:00 по Москве, $25 000 (VIP $50 000), только при балансе меньше $100 000 (VIP $200 000)', async () => {
  const { setClock } = await import('./db-shim.js');
  const db = makeDb(); E.dropSettingsCache();
  await E.migrate(db);
  await E.ensureUser(db, { id: 2, username: 'u2' });
  // ставим часы на 11:00 МСК (08:00 UTC) ближайших суток
  const real = (await db.get('SELECT now FROM v_now')).now;
  const at = (h) => Math.floor((real + 10800) / 86400) * 86400 + h * 3600 - 10800; // h — час по Москве
  await setClock(db, at(11) - real + 86400);
  E.dropSettingsCache();
  const b0 = await E.bonusState(db, 2);
  assert.equal(b0.amount, 25_000); assert.equal(b0.cap, 100_000);
  const bal0 = (await E.getUser(db, 2)).balance;
  await E.claimBonus(db, 2);
  assert.equal((await E.getUser(db, 2)).balance, bal0 + 25_000);
  await E.ensureUser(db, { id: 3, username: 'adm' }); await db.run('UPDATE users SET is_admin = 1 WHERE id = 3');
  await E.adminAdjust(db, 3, 2, -50_000, 'тест', 'adj1'); // меньше лимита — проверяем именно время
  await assert.rejects(E.claimBonus(db, 2), { code: 'BONUS_TOO_EARLY' }, 'второй раз до 12:00 нельзя');
  assert.equal((await E.bonusState(db, 2)).next_at, at(12) + 86400, 'следующий — в 12:00');
  await setClock(db, at(12) - real + 86400 + 5);
  await E.claimBonus(db, 2); // после 12:00 — снова можно
  await setClock(db, at(24) - real + 86400 + 5);
  await E.adminAdjust(db, 3, 2, 100_000, 'тест', 'adj2');
  await assert.rejects(E.claimBonus(db, 2), { code: 'BONUS_RICH' }, 'от $100 000 на счету — бонуса нет');
});
