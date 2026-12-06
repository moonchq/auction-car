import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb } from './db-shim.js';
import * as E from '../tgcloud/lib/engine.js';
import { errText, errorVars } from '../tgcloud/lib/texts.js';

let db;
beforeEach(async () => { db = makeDb(); E.dropSettingsCache(); await E.migrate(db); });

test('тексты ошибок берут числа из текущих настроек (одни и те же для бота и Mini App)', async () => {
  let st = await E.settings(db, { fresh: true });
  assert.equal(errText({ code: 'BAD_STAKE' }, st), 'Ставка в гонке — от $500 до $500 000');
  await db.run(`UPDATE settings SET v = 2000 WHERE k = 'race_min_stake'`);
  st = await E.settings(db, { fresh: true });
  assert.equal(errorVars('BAD_STAKE', st).race_min_stake, '$2 000');
  assert.match(errText({ code: 'BONUS_RICH' }, st), /\$100 000.*\$200 000/);
  assert.equal(errText({ code: 'BID_TOO_LOW' }, st), 'Ставка — от $1 000 и выше текущей хотя бы на $2 500');
  assert.equal(errText({ code: 'NO_SUCH' }, st), 'Не получилось, попробуйте ещё раз');
});

test('новые настройки аукциона и апгрейдера есть в базе', async () => {
  const st = await E.settings(db, { fresh: true });
  assert.equal(st.min_bid, 1000);
  assert.equal(st.bid_extend_s, 10);
  assert.equal(st.upgrade_edge_bps, 1000);
});
