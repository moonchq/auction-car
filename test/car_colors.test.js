// Миграция 76: цвет машины в гонке — цвет кузова по фото.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb } from './db-shim.js';
import * as E from '../tgcloud/lib/engine.js';
import { CAR_COLORS } from '../tgcloud/lib/car_colors.js';

test('миграция 76: цвета кузова по фото', async () => {
  const db = makeDb(); E.dropSettingsCache();
  await db.run('CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL)');
  await db.run('INSERT INTO schema_migrations (id, applied_at) VALUES (76, 0)');
  await E.migrate(db);
  await db.run('DELETE FROM schema_migrations WHERE id = 76');
  assert.deepEqual(await E.migrate(db), [76]);
  const col = async (id) => (await db.get('SELECT color FROM cars WHERE id = :i', { ':i': id }))?.color;
  const ids = Object.keys(CAR_COLORS).map(Number);
  let n = 0;
  for (const id of ids) { const c = await col(id); if (c !== undefined) { assert.equal(c, CAR_COLORS[id]); n++; } }
  assert.ok(n > 400, `машин с цветом по фото: ${n}`);
  for (const c of Object.values(CAR_COLORS)) assert.match(c, /^#[0-9a-f]{6}$/);
  assert.deepEqual(await E.audit(db), []);
});
