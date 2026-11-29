import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb } from './db-shim.js';
import * as E from '../tgcloud/lib/engine.js';
import * as P from '../tgcloud/lib/progress.js';

let db;
beforeEach(async () => { db = makeDb(); E.dropSettingsCache(); await E.migrate(db); await E.ensureUser(db, { id: 2, username: 'u2' }); });

test('уровень: растёт с опытом, пороги возрастают', () => {
  assert.equal(P.levelOf(0).level, 1);
  assert.equal(P.levelOf(119).level, 1); assert.equal(P.levelOf(120).level, 2);
  const a = P.levelOf(5000), b = P.levelOf(50000);
  assert.ok(b.level > a.level && a.level > 2);
  assert.ok(P.levelOf(50000).need > P.levelOf(5000).need);
});

test('прогресс: опыт и достижения из действий, денег не начисляет', async () => {
  const b0 = (await E.getUser(db, 2)).balance;
  const p0 = await P.progressView(db, 2);
  assert.equal(p0.level, 1); assert.equal(p0.collection.got, 0);
  await db.run(`INSERT INTO car_grants (op_id, user_id, car_id, source, created_at) VALUES ('g1', 2, (SELECT id FROM cars WHERE is_active = 1 LIMIT 1), 'admin', (SELECT now FROM v_now))`);
  const p1 = await P.progressView(db, 2);
  assert.equal(p1.collection.got, 1);
  assert.ok(p1.xp > p0.xp);
  assert.equal(p1.achievements.length, P.ACHIEVEMENTS.length);
  assert.equal((await E.getUser(db, 2)).balance, b0, 'прогресс не создаёт денег');
  assert.deepEqual(await E.audit(db), []);
});
