// Лидеры: «Состояние» = деньги + цена машин в гараже; ELO — только кто ездил 1 на 1; служебный id консоли в топ не попадает.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb } from './db-shim.js';
import * as E from '../tgcloud/lib/engine.js';
import { topView, profileView } from '../tgcloud/lib/views.js';
import { OPERATOR_ID } from '../tgcloud/lib/config.js';

test('лидеры: состояние, ELO, без служебного аккаунта', async () => {
  const db = makeDb(); E.dropSettingsCache();
  await E.migrate(db);
  for (const id of [2, 3, OPERATOR_ID]) await E.ensureUser(db, { id, username: 'u' + id });
  // у 2 денег столько же, но есть дорогая машина — по состоянию он выше
  await db.run(`INSERT INTO car_grants (op_id, user_id, car_id, source, created_at) VALUES ('g1', 2, 8, 'admin', (SELECT now FROM v_now))`);
  const price = (await db.get('SELECT price FROM cars WHERE id = 8')).price;
  const bal = async (u) => (await db.get('SELECT balance FROM users WHERE id = :u', { ':u': u })).balance;
  const worth = await topView(db, 'worth');
  assert.deepEqual(worth.map((u) => u.id), [2, 3], 'служебный id консоли не в топе');
  assert.equal(worth[0].value, (await bal(2)) + price);
  assert.equal((await profileView(db, 2)).place, 1);
  assert.equal((await profileView(db, 3)).place, 2);
  // ELO: пустой, пока никто не гонялся; потом — по рейтингу
  assert.deepEqual(await topView(db, 'elo'), []);
  await db.run(`INSERT INTO pvp_profile (user_id, elo, races, wins, created_at) VALUES (3, 1040, 2, 2, 0), (2, 990, 1, 0, 0), (${OPERATOR_ID}, 1500, 3, 3, 0)`);
  assert.deepEqual((await topView(db, 'elo')).map((u) => [u.id, u.value]), [[3, 1040], [2, 990]]);
});
