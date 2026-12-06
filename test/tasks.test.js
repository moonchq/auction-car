import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, setClock } from './db-shim.js';
import * as E from '../tgcloud/lib/engine.js';
import * as T from '../tgcloud/lib/tasks.js';

let db;
const bal = async (u) => (await E.getUser(db, u)).balance;
const api = (status) => ({ getChatMember: async ({ user_id }) => ({ status: typeof status === 'function' ? status(user_id) : status }), getMe: async () => ({ id: 1 }) });

beforeEach(async () => {
  db = makeDb(); E.dropSettingsCache();
  await E.migrate(db);
  await E.ensureUser(db, { id: 2, username: 'u2' });
  await E.ensureUser(db, { id: 3, username: 'u3' });
});

test('подписка на канал: без подписки не засчитывается, с подпиской — один раз', async () => {
  const { id } = await T.saveTask(db, api('administrator'), { kind: 'channel', title: 'Канал Cargoo', url: 'https://t.me/cargoo_news', reward: 5000 });
  assert.equal((await db.get('SELECT chat FROM tasks WHERE id = :i', { ':i': id })).chat, '@cargoo_news', 'канал берётся из ссылки');
  await assert.rejects(T.claimTask(db, api('left'), 2, id), { code: 'TASK_NOT_SUBSCRIBED' });
  const b0 = await bal(2);
  await T.claimTask(db, api('member'), 2, id);
  assert.equal(await bal(2), b0 + 5000);
  await assert.rejects(T.claimTask(db, api('member'), 2, id), { code: 'TASK_DONE' });
  // в обход кода — напрямую в таблицу повторить нельзя, и сумму не подменить
  await assert.rejects(db.run('INSERT INTO task_claims (task_id, user_id, reward, created_at) VALUES (:t, 3, 999999, (SELECT now FROM v_now))', { ':t': id }));
  await assert.rejects(db.run('INSERT INTO task_claims (task_id, user_id, reward, created_at) VALUES (:t, 2, 5000, (SELECT now FROM v_now))', { ':t': id }));
  await assert.rejects(db.run('DELETE FROM task_claims'), /IMMUTABLE/);
  assert.equal(await bal(2), b0 + 5000);
  assert.deepEqual(await E.audit(db), []);
});

test('бот и ссылка: награда только через task_wait_s после открытия', async () => {
  const { id } = await T.saveTask(db, null, { kind: 'bot', title: 'Запустите бота', url: '@SomeGameBot', reward: 2000 });
  await assert.rejects(T.claimTask(db, null, 2, id), { code: 'TASK_WAIT' });
  await T.openTask(db, 2, id);
  await assert.rejects(T.claimTask(db, null, 2, id), { code: 'TASK_WAIT' });
  await setClock(db, 11);
  await T.claimTask(db, null, 2, id);
  const v = await T.tasksView(db, 2);
  assert.equal(v.items.find((x) => x.id === id).done, true);
  assert.equal(v.earned, 2000);
});

test('пригласите друзей: считает триггер; лимит наград и выключение', async () => {
  const { id } = await T.saveTask(db, null, { kind: 'refs', title: 'Пригласите 2 друзей', target: 2, reward: 10000, max_claims: 1 });
  await assert.rejects(T.claimTask(db, null, 2, id), { code: 'TASK_NOT_DONE' });
  await E.ensureUser(db, { id: 10, username: 'a' }, { ref: 2 });
  await E.ensureUser(db, { id: 11, username: 'b' }, { ref: 2 });
  await E.ensureUser(db, { id: 12, username: 'c' }, { ref: 3 });
  await E.ensureUser(db, { id: 13, username: 'd' }, { ref: 3 });
  await T.claimTask(db, null, 2, id);
  await assert.rejects(T.claimTask(db, null, 3, id), { code: 'TASK_LIMIT' });
  await T.toggleTask(db, id, false);
  assert.equal((await T.tasksView(db, 3)).items.length, 0, 'выключенное не видно');
  assert.equal((await T.tasksView(db, 2)).items.length, 1, 'выполненное остаётся в истории');
  assert.deepEqual(await E.audit(db), []);
});

test('ссылки и каналы проверяются: только https и @username', async () => {
  await assert.rejects(T.saveTask(db, null, { kind: 'link', title: 'x1', url: 'javascript:alert(1)', reward: 1 }), { code: 'BAD_URL' });
  await assert.rejects(T.saveTask(db, null, { kind: 'link', title: 'x1', url: 'https://a.b/"><script>', reward: 1 }), { code: 'BAD_URL' });
  await assert.rejects(T.saveTask(db, null, { kind: 'channel', title: 'x1', url: 'https://example.com', reward: 1 }), { code: 'BAD_CHAT' });
  await assert.rejects(T.saveTask(db, null, { kind: 'link', title: 'x1', url: 'https://a.b', reward: -5 }), { code: 'BAD_INPUT' });
  const bad = { getChatMember: async () => { throw new Error('Bad Request: member list is inaccessible'); }, getMe: async () => ({ id: 1 }) };
  await assert.rejects(T.saveTask(db, bad, { kind: 'channel', title: 'x1', url: '@closed_chan', reward: 1 }), { code: 'TASK_BOT_NOT_ADMIN' });
});
