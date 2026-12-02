import { makeDb } from '../test/db-shim.js';
import * as E from '../tgcloud/lib/engine.js';
const db = makeDb(); await E.migrate(db);
const tabs = await db.all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
for (const { name } of tabs) {
  const cols = (await db.all(`SELECT name FROM pragma_table_info('${name}')`)).map((c) => c.name);
  const uc = cols.filter((c) => /(^|_)(user|buyer|seller|from|to|inviter|invited|leader|host|guest|winner|admin|friend|owner|chat)(_id)?$/.test(c) || c === 'user_id');
  const trg = (await db.all(`SELECT name FROM sqlite_master WHERE type='trigger' AND tbl_name='${name}'`)).length;
  if (uc.length) console.log(name.padEnd(20), uc.join(','), trg ? `trg:${trg}` : '');
}
