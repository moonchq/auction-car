// Новые трассы PvP («Шпильки», «Кольцо»): миграция 75 пересобирает pvp_matches с новым CHECK —
// сыгранные матчи, триггеры и индексы на месте, гонки на новых трассах создаются и доезжают до итога.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, setClock } from './db-shim.js';
import * as E from '../tgcloud/lib/engine.js';
import * as P from '../tgcloud/lib/pvp.js';
import * as R from '../tgcloud/lib/pvp_race.js';
import { NOW } from '../tgcloud/lib/sql.js';

test('миграция 75: матчи, триггеры и индексы сохраняются; новые трассы играются', async () => {
  const db = makeDb(); E.dropSettingsCache();
  await db.run('CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL)');
  await db.run('INSERT INTO schema_migrations (id, applied_at) VALUES (75, 0)');
  await E.migrate(db);                                         // всё, кроме 75: старая схема
  assert.match((await db.get("SELECT sql FROM sqlite_master WHERE name = 'pvp_matches'")).sql, /'rally'\)\)/);
  let seq = 0, clock = 0;
  const give = async (u, car) => { await db.run(`INSERT INTO car_grants (op_id, user_id, car_id, source, created_at) VALUES (:o, :u, :c, 'admin', ${NOW})`, { ':o': 'g' + ++seq, ':u': u, ':c': car }); };
  const car = (await db.get('SELECT id FROM cars WHERE is_active = 1 AND max_speed IS NOT NULL ORDER BY price LIMIT 1')).id;
  for (let u = 2; u <= 21; u++) { await E.ensureUser(db, { id: u, username: 'u' + u }); await give(u, car); }
  const play = async (a, b) => {
    for (const u of [a, b]) await P.profile(db, u);
    await db.run('UPDATE pvp_profile SET elo = 1000 WHERE user_id IN (:a, :b)', { ':a': a, ':b': b }); // окно подбора ±50
    await P.join(db, a, { mode: 'free' }); const s = await P.join(db, b, { mode: 'free' });
    assert.ok(s.match, 'пара сведена');
    for (const u of [a, b]) await P.pick(db, u, s.match.id, (await P.matchView(db, u, s.match.id)).cars[0].user_car_id);
    return P.matchView(db, a, s.match.id);
  };
  const all = [...R.TRACK_IDS]; R.TRACK_IDS.splice(5);         // до миграции — только прежние трассы
  await play(2, 3); await play(4, 5);
  R.TRACK_IDS.splice(0, R.TRACK_IDS.length, ...all);
  const before = await db.all("SELECT * FROM pvp_matches ORDER BY id");
  const objs = async () => (await db.all("SELECT type, name, sql FROM sqlite_master WHERE (tbl_name = 'pvp_matches' OR sql LIKE '%pvp_matches%') AND type IN ('trigger', 'index') ORDER BY name"));
  const o1 = await objs();
  assert.ok(o1.filter((x) => x.type === 'trigger').length >= 10);
  // запуск 75
  await db.run('DELETE FROM schema_migrations WHERE id = 75');
  assert.deepEqual(await E.migrate(db), [75]);
  assert.match((await db.get("SELECT sql FROM sqlite_master WHERE name = 'pvp_matches'")).sql, /'hairpin', 'circuit'/);
  assert.deepEqual(await db.all("SELECT * FROM pvp_matches ORDER BY id"), before, 'строки матчей без изменений');
  assert.deepEqual((await objs()).map((x) => x.name), o1.map((x) => x.name), 'все триггеры и индексы на месте');
  assert.equal(await db.get("SELECT 1 AS x FROM sqlite_master WHERE name IN ('mig75_saved', 'pvp_matches_v2')"), null);
  // повторный запуск ничего не ломает
  await db.run('DELETE FROM schema_migrations WHERE id = 75');
  await E.migrate(db);
  assert.deepEqual((await objs()).map((x) => x.name), o1.map((x) => x.name));
  // триггеры работают: удалить матч нельзя
  await assert.rejects(db.run('DELETE FROM pvp_matches WHERE id = :i', { ':i': before[0].id }), /IMMUTABLE/);
  // гонки доезжают на всех трассах, в том числе новых
  const seen = new Set();
  for (let i = 0, u = 6; i < 60 && seen.size < R.TRACK_IDS.length; i++) {
    const a = 6 + (i % 8) * 2, b = a + 1;
    const v = await play(a, b);
    assert.equal(v.status, 'done'); assert.equal(v.sectors.length, v.race.splits[0].length);
    seen.add(v.track);
    await setClock(db, (clock += 3 * 86400)); void u;
  }
  assert.ok(seen.has('hairpin') && seen.has('circuit'), `трассы: ${[...seen].join(', ')}`);
  assert.deepEqual(await E.audit(db), []);
});
