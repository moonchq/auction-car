// Демо-база для скриншотов Mini App (локально, не прод): игроки, машины, комната аукциона со ставками.
import { db } from 'sdk';
import * as E from '/home/user/auction-car/tgcloud/lib/engine.js';
import { acceptConsent } from '/home/user/auction-car/tgcloud/lib/consent.js';
import { saveUserSettings } from '/home/user/auction-car/tgcloud/lib/engine3.js';
await E.migrate(db);
await db.run("UPDATE settings SET v = 45 WHERE k = 'auction_timer_s'");
E.dropSettingsCache();
const players = [[1001, 'Alex_Drift', 'Alex'], [1002, 'nightrider', 'Mia'], [1003, 'turbo_kid', 'Leo'], [1004, 'v8_queen', 'Sara'], [1005, 'apex', 'Max']];
await E.ensureUser(db, { id: 9, username: 'admin' }, { admin: true });
for (const [id, u, f] of players) {
  await E.ensureUser(db, { id, username: u, first_name: f });
  await E.adminAdjust(db, 9, id, 1_500_000 + id * 3700, 'demo', 'seed' + id);
  await acceptConsent(db, id); await saveUserSettings(db, id, { lang: 'en' });
}
let n = 0;
const give = async (u, car) => db.run(`INSERT INTO car_grants (op_id, user_id, car_id, source, created_at) VALUES (:o, :u, :c, 'admin', (SELECT now FROM v_now))`, { ':o': 'g' + ++n, ':u': u, ':c': car });
for (const c of [744, 450, 251, 151, 917, 353, 842, 250, 914, 252, 154]) await give(1001, c).catch((e) => console.log('car', c, e.message));
for (const [i, c] of [[1002, 352], [1003, 451], [1004, 748], [1005, 509]]) await give(i, c).catch(() => {});
const room = await E.joinRoom(db, 1001, { via: 'app' });
for (const u of [1002, 1003, 1004, 1005]) await E.joinRoom(db, u, { via: 'app' });
await E.tick(db);
let k = 0;
for (const [u, r] of [[1002, 500], [1003, 1000], [1004, 500], [1002, 5000], [1005, 1000], [1003, 1000]]) await E.bid(db, u, room, { raise: r, opId: 'b' + ++k }).catch((e) => console.log('bid', e.message));
console.log('room', room, (await db.get('SELECT count(*) AS n FROM user_cars')).n, 'cars');
