// lib/ddl12.js — миграция 42: апгрейдер машин.
// Игрок ставит от 1 до 6 своих машин и выбирает машину дороже. Шанс = (сумма цен своих / цена цели) × (1 − комиссия),
// но не больше upgrade_max_ppm и не меньше upgrade_min_ppm (миллионные доли). Выигрыш — цель в гараж, проигрыш — ставка сгорает.
// Всё делает одна команда INSERT INTO upgrades: проверки — в BEFORE, списание машин и выдача приза — в AFTER.
import { NOW, S, RATE, giveCar, post } from './sql.js';

const ITEMS = 'SELECT value FROM json_each(NEW.items)';
const N_ITEMS = 'json_array_length(NEW.items)';
const IN_VALUE = `(SELECT sum(c.price) FROM user_cars u JOIN cars c ON c.id = u.car_id WHERE u.id IN (${ITEMS}))`;
// шанс в миллионных: in × (10000 − комиссия) × 100 / цена цели, не больше максимума
export const UP_CHANCE = (inV, target, u) => `MIN(${S('upgrade_max_ppm')}, (${inV}) * (10000 - ${RATE('upgrade_edge', u)}) * 100 / (${target}))`;

export const UPGRADE_SETTINGS = { upgrade_edge_bps: 1000, upgrade_edge_vip_bps: 500, upgrade_max_ppm: 750_000, upgrade_min_ppm: 10_000, upgrade_max_items: 6 };

export const MIGRATION_42 = [
  `CREATE TABLE IF NOT EXISTS upgrades (
     id INTEGER PRIMARY KEY AUTOINCREMENT, op_id TEXT NOT NULL UNIQUE, user_id INTEGER NOT NULL,
     items TEXT NOT NULL, target_car_id INTEGER NOT NULL, in_value INTEGER NOT NULL, target_value INTEGER NOT NULL,
     chance_ppm INTEGER NOT NULL CHECK (chance_ppm BETWEEN 1 AND 1000000), roll INTEGER NOT NULL CHECK (roll BETWEEN 0 AND 999999),
     won INTEGER NOT NULL CHECK (won IN (0, 1)), created_at INTEGER NOT NULL
   )`,
  'CREATE INDEX IF NOT EXISTS idx_upgrades_user ON upgrades (user_id, id)',
  `CREATE TRIGGER IF NOT EXISTS upgrades_no_update BEFORE UPDATE ON upgrades BEGIN SELECT RAISE(ABORT, 'IMMUTABLE'); END`,
  `CREATE TRIGGER IF NOT EXISTS upgrades_no_delete BEFORE DELETE ON upgrades BEGIN SELECT RAISE(ABORT, 'IMMUTABLE'); END`,
  ...Object.entries(UPGRADE_SETTINGS).map(([k, v]) => `INSERT INTO settings (k, v) VALUES ('${k}', ${v}) ON CONFLICT (k) DO NOTHING`),
  `CREATE TRIGGER IF NOT EXISTS upgrades_bi BEFORE INSERT ON upgrades BEGIN
     SELECT RAISE(ABORT, 'USER_BANNED') WHERE (SELECT is_banned FROM users WHERE id = NEW.user_id) = 1;
     SELECT RAISE(ABORT, 'BAD_UPGRADE') WHERE NEW.created_at <> ${NOW} OR json_valid(NEW.items) = 0 OR json_type(NEW.items) <> 'array';
     SELECT RAISE(ABORT, 'BAD_ITEMS') WHERE ${N_ITEMS} < 1 OR ${N_ITEMS} > ${S('upgrade_max_items')}
       OR (SELECT count(DISTINCT value) FROM json_each(NEW.items)) <> ${N_ITEMS};
     SELECT RAISE(ABORT, 'CAR_NOT_FOUND') WHERE (SELECT count(*) FROM user_cars WHERE id IN (${ITEMS})
       AND user_id = NEW.user_id AND status = 'owned') <> ${N_ITEMS};
     SELECT RAISE(ABORT, 'BAD_TARGET') WHERE NOT EXISTS (SELECT 1 FROM cars WHERE id = NEW.target_car_id AND is_active = 1);
     SELECT RAISE(ABORT, 'BAD_UPGRADE') WHERE NEW.in_value <> ${IN_VALUE}
       OR NEW.target_value <> (SELECT price FROM cars WHERE id = NEW.target_car_id);
     SELECT RAISE(ABORT, 'TARGET_TOO_CHEAP') WHERE NEW.target_value <= NEW.in_value;
     SELECT RAISE(ABORT, 'CHANCE_TOO_LOW') WHERE ${UP_CHANCE('NEW.in_value', 'NEW.target_value', 'NEW.user_id')} < ${S('upgrade_min_ppm')};
     SELECT RAISE(ABORT, 'BAD_UPGRADE') WHERE NEW.chance_ppm <> ${UP_CHANCE('NEW.in_value', 'NEW.target_value', 'NEW.user_id')}
       OR NEW.won <> (NEW.roll < NEW.chance_ppm);
   END`,
  `CREATE TRIGGER IF NOT EXISTS upgrades_ai AFTER INSERT ON upgrades BEGIN
     UPDATE market_listings SET status = 'cancelled', resolved_at = ${NOW} WHERE user_car_id IN (${ITEMS}) AND status = 'open';
     UPDATE sale_offers SET status = 'cancelled', resolved_at = ${NOW} WHERE user_car_id IN (${ITEMS}) AND status = 'pending';
     UPDATE user_cars SET status = 'sold', sold_amount = 0, sold_at = ${NOW} WHERE id IN (${ITEMS});
     ${giveCar("'upgrade:' || NEW.id", 'NEW.user_id', 'NEW.target_car_id', 'upgrade', 'NEW.id', { when: 'NEW.won = 1' })}
   END`,
];

// 43: аукцион — минимальная ставка (min_bid, по умолчанию $1 000) проверяется в базе; таймер больше не сбрасывается
// на полный: ставка продлевает торги до bid_extend_s секунд, если до конца осталось меньше (защита от снайпинга).
// Длительность торгов фиксируется при старте контейнера (auction_timer_s), продление берётся из настроек в момент ставки.
export const AUCTION_SETTINGS = { min_bid: 1000, bid_extend_s: 10 };
export const MIGRATION_43 = [
  ...Object.entries(AUCTION_SETTINGS).map(([k, v]) => `INSERT INTO settings (k, v) VALUES ('${k}', ${v}) ON CONFLICT (k) DO NOTHING`),
  'DROP TRIGGER IF EXISTS bids_bi',
  `CREATE TRIGGER bids_bi BEFORE INSERT ON bids BEGIN
     SELECT RAISE(ABORT, 'AUCTION_OVER') WHERE NOT EXISTS (
       SELECT 1 FROM auctions WHERE id = NEW.auction_id AND status = 'active' AND ends_at > ${NOW});
     SELECT RAISE(ABORT, 'NOT_IN_ROOM') WHERE NOT EXISTS (
       SELECT 1 FROM room_members m JOIN auctions a ON a.room_id = m.room_id
       WHERE a.id = NEW.auction_id AND m.user_id = NEW.user_id AND m.left_at IS NULL);
     SELECT RAISE(ABORT, 'USER_BANNED') WHERE (SELECT is_banned FROM users WHERE id = NEW.user_id) = 1;
     SELECT RAISE(ABORT, 'BID_TOO_LOW') WHERE NEW.amount < COALESCE(${S('min_bid')}, 0)
       OR NEW.amount < (SELECT current_bid FROM auctions WHERE id = NEW.auction_id) + ${S('bet_step')};
     SELECT RAISE(ABORT, 'BAD_BID') WHERE NEW.created_at <> ${NOW};
   END`,
  'DROP TRIGGER IF EXISTS bids_ai',
  `CREATE TRIGGER bids_ai AFTER INSERT ON bids BEGIN
     ${post("'bid:' || NEW.id", 'NEW.user_id', 'bid',
      `-(NEW.amount - CASE WHEN (SELECT leader_id FROM auctions WHERE id = NEW.auction_id) = NEW.user_id
                         THEN (SELECT current_bid FROM auctions WHERE id = NEW.auction_id) ELSE 0 END)`, 'NEW.auction_id')}
     ${post("'bid:' || NEW.id", '(SELECT leader_id FROM auctions WHERE id = NEW.auction_id)', 'bid_refund',
      `CASE WHEN (SELECT leader_id FROM auctions WHERE id = NEW.auction_id) IS NOT NEW.user_id
            THEN (SELECT current_bid FROM auctions WHERE id = NEW.auction_id) ELSE 0 END`, 'NEW.auction_id')}
     UPDATE auctions SET current_bid = NEW.amount, leader_id = NEW.user_id, bids_count = bids_count + 1,
       ends_at = MAX(ends_at, ${NOW} + COALESCE(${S('bid_extend_s')}, ${S('auction_timer_s')})) WHERE id = NEW.auction_id;
     UPDATE room_members SET missed = 0 WHERE user_id = NEW.user_id
       AND room_id = (SELECT room_id FROM auctions WHERE id = NEW.auction_id);
     UPDATE users SET bids_made = bids_made + 1 WHERE id = NEW.user_id;
     UPDATE rooms SET rev = rev + 1 WHERE id = (SELECT room_id FROM auctions WHERE id = NEW.auction_id);
   END`,
];

// 44: тюнинг. Уровень узла покупается одной командой INSERT INTO tuning_buys: проверка (машина своя,
// уровень следующий, цена по формуле) — в BEFORE, списание денег и запись уровня — в AFTER.
// Цена в этой миграции: 3/5/8/12/17 % стоимости машины, не меньше $300 (новые цены — миграция 46).
// Заезд запоминает уровни при старте (drives.tune) — повтор и пересчёт сервера идут с ними.
import { PART_IDS, LEVEL_PCT, MIN_STEP, MAX_LEVEL } from './tune.js';
const PCT_SQL = (lvl, pcts) => `(CASE ${lvl} ${pcts.map((p, i) => `WHEN ${i + 1} THEN ${p}`).join(' ')} END)`;
export const TUNE_PRICE_SQL = (carPrice, lvl, pcts = LEVEL_PCT, min = MIN_STEP) => `MAX(${min}, ROUND(${carPrice} * ${PCT_SQL(lvl, pcts)} / 100.0 / 100) * 100)`;
const TUNE_BI = (pcts, min, parts = null) => `CREATE TRIGGER IF NOT EXISTS tuning_buys_bi BEFORE INSERT ON tuning_buys BEGIN
     SELECT RAISE(ABORT, 'USER_BANNED') WHERE (SELECT is_banned FROM users WHERE id = NEW.user_id) = 1;${parts ? `
     SELECT RAISE(ABORT, 'BAD_TUNE') WHERE NEW.part NOT IN (${parts.map((p) => `'${p}'`).join(', ')});` : ''}
     SELECT RAISE(ABORT, 'CAR_NOT_FOUND') WHERE NOT EXISTS (SELECT 1 FROM user_cars WHERE id = NEW.user_car_id AND user_id = NEW.user_id AND status = 'owned');
     SELECT RAISE(ABORT, 'TUNE_MAX') WHERE ${CUR_LVL} >= ${MAX_LEVEL};
     SELECT RAISE(ABORT, 'BAD_TUNE') WHERE NEW.level <> ${CUR_LVL} + 1 OR NEW.created_at <> ${NOW}
       OR NEW.price <> ${TUNE_PRICE_SQL('(SELECT c.price FROM user_cars u JOIN cars c ON c.id = u.car_id WHERE u.id = NEW.user_car_id)', 'NEW.level', pcts, min)};
   END`;
const CUR_LVL = 'COALESCE((SELECT level FROM car_tuning WHERE user_car_id = NEW.user_car_id AND part = NEW.part), 0)';
export const MIGRATION_44 = [
  `CREATE TABLE IF NOT EXISTS car_tuning (
     user_car_id INTEGER NOT NULL, part TEXT NOT NULL, level INTEGER NOT NULL CHECK (level BETWEEN 0 AND ${MAX_LEVEL}),
     updated_at INTEGER NOT NULL, PRIMARY KEY (user_car_id, part)
   )`,
  `CREATE TABLE IF NOT EXISTS tuning_buys (
     id INTEGER PRIMARY KEY AUTOINCREMENT, op_id TEXT NOT NULL UNIQUE, user_id INTEGER NOT NULL, user_car_id INTEGER NOT NULL,
     part TEXT NOT NULL CHECK (part IN (${PART_IDS.map((p) => `'${p}'`).join(', ')})), level INTEGER NOT NULL,
     price INTEGER NOT NULL CHECK (price > 0), created_at INTEGER NOT NULL
   )`,
  'CREATE INDEX IF NOT EXISTS idx_tuning_buys_user ON tuning_buys (user_id, id)',
  `CREATE TRIGGER IF NOT EXISTS tuning_buys_no_update BEFORE UPDATE ON tuning_buys BEGIN SELECT RAISE(ABORT, 'IMMUTABLE'); END`,
  `CREATE TRIGGER IF NOT EXISTS tuning_buys_no_delete BEFORE DELETE ON tuning_buys BEGIN SELECT RAISE(ABORT, 'IMMUTABLE'); END`,
  TUNE_BI([3, 5, 8, 12, 17], 300),
  `CREATE TRIGGER IF NOT EXISTS tuning_buys_ai AFTER INSERT ON tuning_buys BEGIN
     ${post("'tune:' || NEW.id", 'NEW.user_id', 'tuning', '-NEW.price', 'NEW.id')}
     INSERT INTO car_tuning (user_car_id, part, level, updated_at) VALUES (NEW.user_car_id, NEW.part, NEW.level, ${NOW})
       ON CONFLICT (user_car_id, part) DO UPDATE SET level = excluded.level, updated_at = excluded.updated_at;
   END`,
  'ALTER TABLE drives ADD COLUMN tune TEXT',
  'DROP TRIGGER IF EXISTS drives_bu',
  `CREATE TRIGGER drives_bu BEFORE UPDATE ON drives BEGIN
     SELECT RAISE(ABORT, 'IMMUTABLE') WHERE NEW.user_id <> OLD.user_id OR NEW.user_car <> OLD.user_car OR NEW.car_id <> OLD.car_id
       OR NEW.mode <> OLD.mode OR NEW.race_id IS NOT OLD.race_id OR NEW.track <> OLD.track OR NEW.stake <> OLD.stake OR NEW.seed <> OLD.seed
       OR NEW.reaction_x1000 <> OLD.reaction_x1000 OR NEW.bot_car IS NOT OLD.bot_car OR NEW.bot_ms IS NOT OLD.bot_ms OR NEW.created_at <> OLD.created_at
       OR NEW.tune IS NOT OLD.tune;
     SELECT RAISE(ABORT, 'DRIVE_CLOSED') WHERE OLD.status <> 'driving';
     SELECT RAISE(ABORT, 'BAD_RACE') WHERE NEW.finished_at IS NOT ${NOW}
       OR (NEW.status = 'done' AND (NEW.ms IS NULL OR NEW.inputs IS NULL))
       OR (NEW.status = 'refunded' AND (NEW.mode <> 'guest' OR EXISTS (SELECT 1 FROM races WHERE id = OLD.race_id AND status = 'open')))
       OR NEW.status = 'driving';
   END`,
];

// 45: Car Auction 2.0 — единая шкала цен (игровая = заводская × 0,36, редкость по цене) и честные контейнеры
// (вилка цены = средняя машина из контейнера, шансы ниже). Балансы и машины игроков не меняются.
import { catalogSync } from './ddl8.js';
import { CAR_CODES } from './car_codes.js';
import { CONTAINER_BALANCE, CONTAINER_MAX, containerBand, containerPrice } from './catalog_world.js';
export const MIGRATION_45 = catalogSync({ band: true });

// 46: тюнинг 2.0 — реальные доработки и потолок прироста (lib/tune.js), ступени дороже:
// 5/8/12/18/27 % стоимости машины, не меньше $1 000. Уже купленные уровни сохраняются.
export const MIGRATION_46 = [
  'DROP TRIGGER IF EXISTS tuning_buys_bi',
  TUNE_BI([5, 8, 12, 18, 27], 1000),
];

// 47: апгрейдер 2.0 — к машинам можно доплатить деньгами (cash), чтобы поднять шанс.
// Ставка = цены машин + доплата; доплата списывается в той же команде (не хватает денег — отказ),
// при проигрыше сгорает вместе с машинами. Шанс считается тем же правилом.
const IN_VALUE2 = `(${IN_VALUE} + NEW.cash)`;
export const MIGRATION_47 = [
  'ALTER TABLE upgrades ADD COLUMN cash INTEGER NOT NULL DEFAULT 0',
  'DROP TRIGGER IF EXISTS upgrades_bi',
  `CREATE TRIGGER upgrades_bi BEFORE INSERT ON upgrades BEGIN
     SELECT RAISE(ABORT, 'USER_BANNED') WHERE (SELECT is_banned FROM users WHERE id = NEW.user_id) = 1;
     SELECT RAISE(ABORT, 'BAD_UPGRADE') WHERE NEW.created_at <> ${NOW} OR json_valid(NEW.items) = 0 OR json_type(NEW.items) <> 'array';
     SELECT RAISE(ABORT, 'BAD_AMOUNT') WHERE NEW.cash < 0 OR NEW.cash <> CAST(NEW.cash AS INTEGER);
     SELECT RAISE(ABORT, 'INSUFFICIENT_FUNDS') WHERE NEW.cash > (SELECT balance FROM users WHERE id = NEW.user_id);
     SELECT RAISE(ABORT, 'BAD_ITEMS') WHERE ${N_ITEMS} < 1 OR ${N_ITEMS} > ${S('upgrade_max_items')}
       OR (SELECT count(DISTINCT value) FROM json_each(NEW.items)) <> ${N_ITEMS};
     SELECT RAISE(ABORT, 'CAR_NOT_FOUND') WHERE (SELECT count(*) FROM user_cars WHERE id IN (${ITEMS})
       AND user_id = NEW.user_id AND status = 'owned') <> ${N_ITEMS};
     SELECT RAISE(ABORT, 'BAD_TARGET') WHERE NOT EXISTS (SELECT 1 FROM cars WHERE id = NEW.target_car_id AND is_active = 1);
     SELECT RAISE(ABORT, 'BAD_UPGRADE') WHERE NEW.in_value <> ${IN_VALUE2}
       OR NEW.target_value <> (SELECT price FROM cars WHERE id = NEW.target_car_id);
     SELECT RAISE(ABORT, 'TARGET_TOO_CHEAP') WHERE NEW.target_value <= NEW.in_value;
     SELECT RAISE(ABORT, 'CHANCE_TOO_LOW') WHERE ${UP_CHANCE('NEW.in_value', 'NEW.target_value', 'NEW.user_id')} < ${S('upgrade_min_ppm')};
     SELECT RAISE(ABORT, 'BAD_UPGRADE') WHERE NEW.chance_ppm <> ${UP_CHANCE('NEW.in_value', 'NEW.target_value', 'NEW.user_id')}
       OR NEW.won <> (NEW.roll < NEW.chance_ppm);
   END`,
  'DROP TRIGGER IF EXISTS upgrades_ai',
  `CREATE TRIGGER upgrades_ai AFTER INSERT ON upgrades BEGIN
     ${post("'upcash:' || NEW.id", 'NEW.user_id', 'upgrade_cash', '-NEW.cash', 'NEW.id')}
     UPDATE market_listings SET status = 'cancelled', resolved_at = ${NOW} WHERE user_car_id IN (${ITEMS}) AND status = 'open';
     UPDATE sale_offers SET status = 'cancelled', resolved_at = ${NOW} WHERE user_car_id IN (${ITEMS}) AND status = 'pending';
     UPDATE user_cars SET status = 'sold', sold_amount = 0, sold_at = ${NOW} WHERE id IN (${ITEMS});
     ${giveCar("'upgrade:' || NEW.id", 'NEW.user_id', 'NEW.target_car_id', 'upgrade', 'NEW.id', { when: 'NEW.won = 1' })}
   END`,
];

// 48: индексы журнала операций для сверки (audit): проверка залогов ищет проводки по аукциону (ref),
// проверка возвратов — ставки по виду операции. Без них каждая проверка читала весь журнал.
export const MIGRATION_48 = [
  'CREATE INDEX IF NOT EXISTS idx_ledger_ref ON ledger (ref, user_id, kind)',
  'CREATE INDEX IF NOT EXISTS idx_ledger_kind ON ledger (kind, ref, user_id)',
];

// 49: оформление профиля (фоны и рамки) — только за Telegram Stars.
// У каждого оформления свой товар «cos_<id>» в star_products. Оплата (star_payments, kind 'cosmetic')
// выдаёт оформление триггером star_pay_cos и сразу надевает его. Получить оформление можно только так:
// cos_buy_bi требует оплаченный звёздами товар, а игровые деньги больше не списываются (price = 0).
// Уже купленное за деньги остаётся у игроков.
export const COSMETIC_STARS = { carbon: 25, checker: 35, neon: 50, flames: 75, galaxy: 100, aurora: 150, goldrush: 250,
  chrome: 25, fire: 50, pulse: 75, rainbow: 100, gold: 150, legend: 250 };
export const MIGRATION_49 = [
  `CREATE TABLE IF NOT EXISTS star_products_v3 (
     id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('money', 'vip', 'bp', 'bpdx', 'bplvl', 'cosmetic')),
     stars INTEGER NOT NULL CHECK (stars > 0), money INTEGER NOT NULL DEFAULT 0 CHECK (money >= 0),
     badge TEXT, sort INTEGER NOT NULL DEFAULT 0, is_active INTEGER NOT NULL DEFAULT 1, was_stars INTEGER
   )`,
  'INSERT INTO star_products_v3 (id, kind, stars, money, badge, sort, is_active, was_stars) SELECT id, kind, stars, money, badge, sort, is_active, was_stars FROM star_products',
  'DROP TABLE star_products',
  'ALTER TABLE star_products_v3 RENAME TO star_products',
  ...Object.entries(COSMETIC_STARS).map(([id, stars], i) => `INSERT INTO star_products (id, kind, stars, money, sort)
     SELECT 'cos_${id}', 'cosmetic', ${stars}, 0, ${100 + i} WHERE EXISTS (SELECT 1 FROM cosmetics WHERE id = '${id}') ON CONFLICT (id) DO NOTHING`),
  'DROP TRIGGER IF EXISTS cos_buy_bi',
  `CREATE TRIGGER cos_buy_bi BEFORE INSERT ON user_cosmetics BEGIN
     SELECT RAISE(ABORT, 'ITEM_UNAVAILABLE') WHERE NOT EXISTS (SELECT 1 FROM cosmetics WHERE id = NEW.cosmetic_id);
     SELECT RAISE(ABORT, 'STARS_ONLY') WHERE NOT EXISTS (SELECT 1 FROM star_payments WHERE user_id = NEW.user_id AND kind = 'cosmetic' AND product = 'cos_' || NEW.cosmetic_id);
     SELECT RAISE(ABORT, 'BAD_PURCHASE') WHERE NEW.price <> 0 OR NEW.created_at <> ${NOW};
   END`,
  `CREATE TRIGGER IF NOT EXISTS star_pay_cos AFTER INSERT ON star_payments WHEN NEW.kind = 'cosmetic' BEGIN
     INSERT INTO user_cosmetics (user_id, cosmetic_id, price, created_at)
       SELECT NEW.user_id, substr(NEW.product, 5), 0, ${NOW}
       WHERE NOT EXISTS (SELECT 1 FROM user_cosmetics WHERE user_id = NEW.user_id AND cosmetic_id = substr(NEW.product, 5));
   END`,
];

// 50: тюнинг в 2 раза дешевле — 2,5/4/6/9/13,5 % цены машины за ступень, не меньше $500 (lib/tune.js).
// Уже купленные ступени не меняются, деньги за них не пересчитываются.
export const MIGRATION_50 = [
  'DROP TRIGGER IF EXISTS tuning_buys_bi',
  TUNE_BI(LEVEL_PCT, MIN_STEP),
];

// 51: индекс машин игроков по модели — «сколько выдано» (эксклюзивы, каталог в админке) и «есть ли у игрока
// эта модель» (коллекция в прогрессе) читают несколько строк, а не все машины всех игроков.
export const MIGRATION_51 = [
  'CREATE INDEX IF NOT EXISTS idx_uc_car ON user_cars (car_id, user_id)',
];

// 52: подарок за VIP — эксклюзивная легендарная BMV M5 F90 Competition (id 990, №990), только за VIP:
// её нет ни в одном контейнере (каталог держит такие машины неактивными — не выпадает и не берётся в апгрейдере).
// Заводские характеристики F90 Competition: 625 л.с., 0–100 за 3,3 с, 305 км/ч. Цена — в коридоре легендарных.
// Игроки с VIP, у которых её ещё нет, получают её сразу. Обычная BMV M5 (id 14) остаётся в контейнере.
export const VIP_CAR_990 = { id: 990, code: 990, name: 'BMV M5 F90 Competition', power: 625, accel_x100: 330, max_speed: 305, handling: 74, reliability: 86, price: 220_000, color: '#1d4f91' };
export const MIGRATION_52 = [
  `INSERT INTO cars (id, name, country, rarity, max_speed, accel_x100, power, handling, reliability, price, color, body, is_active, code, factory, exclusive, edition)
     SELECT ${VIP_CAR_990.id}, '${VIP_CAR_990.name}', COALESCE((SELECT country FROM cars WHERE id = 14), 'Германия'), 'mythic',
       ${VIP_CAR_990.max_speed}, ${VIP_CAR_990.accel_x100}, ${VIP_CAR_990.power}, ${VIP_CAR_990.handling}, ${VIP_CAR_990.reliability}, ${VIP_CAR_990.price},
       '${VIP_CAR_990.color}', 'sedan', 0, ${VIP_CAR_990.code}, (SELECT factory FROM cars WHERE id = 14), 1, NULL
     WHERE NOT EXISTS (SELECT 1 FROM cars WHERE id = ${VIP_CAR_990.id})`,
  `UPDATE settings SET v = ${VIP_CAR_990.id} WHERE k = 'vip_car_id'`,
  `INSERT INTO car_grants (op_id, user_id, car_id, source, created_at)
     SELECT 'vipcar990:' || id, id, ${VIP_CAR_990.id}, 'shop', ${NOW} FROM users
     WHERE is_vip = 1 AND NOT EXISTS (SELECT 1 FROM user_cars WHERE user_id = users.id AND car_id = ${VIP_CAR_990.id})
       AND NOT EXISTS (SELECT 1 FROM car_grants WHERE op_id = 'vipcar990:' || users.id)`,
];

// 53: тюнинг — убраны «Облегчение» и «Аэродинамика» (их уровни на машинах удаляются, покупка закрыта в базе);
// Battle Pass — не больше одного уровня в день за игру. Опыт копится как раньше, но сверх «следующий уровень
// и часть пути к ещё одному» за сутки (по Москве) не засчитывается. Уровни, купленные за звёзды (делюкс,
// «уровень»), лимит не тратят: он сдвигается вместе с покупкой.
const BP_DAY = `((${NOW} + 10800) / 86400)`;
const BP_L = 'COALESCE((SELECT xp_level FROM bp_seasons WHERE id = NEW.season), 1000)';
const BP_BOUGHT = `EXISTS (SELECT 1 FROM star_payments WHERE user_id = NEW.user_id AND season = NEW.season AND kind IN ('bpdx', 'bplvl') AND created_at = ${NOW})`;
export const MIGRATION_53 = [
  "DELETE FROM car_tuning WHERE part IN ('aero', 'weight')",
  'DROP TRIGGER IF EXISTS tuning_buys_bi',
  TUNE_BI(LEVEL_PCT, MIN_STEP, PART_IDS),
  'ALTER TABLE bp_progress ADD COLUMN cap_day INTEGER',
  'ALTER TABLE bp_progress ADD COLUMN cap_lvl INTEGER',
  `CREATE TRIGGER IF NOT EXISTS bp_daily_ai AFTER INSERT ON bp_progress BEGIN
     UPDATE bp_progress SET cap_day = ${BP_DAY}, cap_lvl = 0, xp = MIN(xp, 2 * ${BP_L} - 1) WHERE user_id = NEW.user_id AND season = NEW.season;
   END`,
  `CREATE TRIGGER IF NOT EXISTS bp_daily_au AFTER UPDATE OF xp ON bp_progress WHEN NEW.xp > OLD.xp BEGIN
     UPDATE bp_progress SET cap_day = ${BP_DAY}, cap_lvl = OLD.xp / ${BP_L}
       WHERE user_id = NEW.user_id AND season = NEW.season AND cap_day IS NOT ${BP_DAY};
     UPDATE bp_progress SET cap_lvl = cap_lvl + (NEW.xp / ${BP_L} - OLD.xp / ${BP_L})
       WHERE user_id = NEW.user_id AND season = NEW.season AND ${BP_BOUGHT};
     UPDATE bp_progress SET xp = MAX(OLD.xp, MIN(NEW.xp, (cap_lvl + 2) * ${BP_L} - 1))
       WHERE user_id = NEW.user_id AND season = NEW.season AND NOT ${BP_BOUGHT};
   END`,
];

// 54: выход из аукциона при полном закрытии Mini App (не при сворачивании). Открытое приложение раз в 20 с
// отмечается (room_members.app_seen); свёрнутое — помечает себя «отошёл» на 10 минут, пока живо — продлевает (app_away).
// Игрок из Mini App без отметки дольше 2 минут и не свёрнутый выходит из комнаты (lib/engine.js: tick).
// Ставка при выходе остаётся: если она последняя — машина уходит в гараж. Игроки из чата с ботом не затрагиваются.
export const MIGRATION_54 = [
  'ALTER TABLE room_members ADD COLUMN app_seen INTEGER',
  'ALTER TABLE room_members ADD COLUMN app_away INTEGER',
];

// 55: замена машин с битыми моделями: Bentley Flying Spur → Rolls-Royce Wraith (id 903),
// Chery Arrizo 5 → Chery Arrizo 6 Pro (id 613); у остальных (Stratos, Velar, UNI-V, Emgrand, 2104) — новые картинки.
// id машин не меняются; синхронизация каталога обновляет название, характеристики, цену и редкость.
export const MIGRATION_55 = catalogSync({ specs: true, band: true });

// 56: новые машины во всех контейнерах (по 4, в России 1 — она выпадает в «Неизвестном»), замена битых моделей:
// Geely Emgrand → BYD Song Plus (id 602), Lada 2104 → VAZ 2101 (id 509). Новым машинам — постоянные номера из car_codes.js.
export const NEW_CARS_56 = [250, 251, 252, 253, 151, 152, 153, 154, 350, 351, 352, 353, 450, 451, 452, 453, 543, 648, 649, 650, 651, 748, 749, 750, 751, 842, 843, 844, 845, 914, 915, 916, 917];
export const MIGRATION_56 = [
  ...catalogSync({ specs: true, band: true }),
  ...NEW_CARS_56.map((id) => `UPDATE cars SET code = ${CAR_CODES[id]} WHERE id = ${id} AND code IS NOT ${CAR_CODES[id]}`),
];

// 57: согласие с условиями и политикой конфиденциальности (version — редакция документов), язык сообщений бота в группе.
// Основной язык бота — английский: у кого ещё нет настроек, бот и Mini App говорят по-английски.
export const MIGRATION_57 = [
  `CREATE TABLE IF NOT EXISTS consents (
     user_id INTEGER PRIMARY KEY, version INTEGER NOT NULL, accepted_at INTEGER NOT NULL
   )`,
  "ALTER TABLE groups ADD COLUMN lang TEXT NOT NULL DEFAULT 'en'",
];

// 58: основной язык — английский. Язык, сохранённый раньше по умолчанию, не был выбором игрока:
// всем ставится английский, lang_chosen = 0 — бот один раз предложит выбрать язык (выбор ставит lang_chosen = 1).
// bot_widgets — последняя карточка раздела в чате с ботом: при открытии нового раздела она удаляется.
export const MIGRATION_58 = [
  'ALTER TABLE user_settings ADD COLUMN lang_chosen INTEGER NOT NULL DEFAULT 0',
  "UPDATE user_settings SET lang = 'en', lang_chosen = 0",
  `CREATE TABLE IF NOT EXISTS bot_widgets (
     chat_id INTEGER PRIMARY KEY, message_id INTEGER NOT NULL, updated_at INTEGER NOT NULL
   )`,
];

// 59: баннеры карточек бота загружаются в Telegram один раз (banner_files: file_id) — дальше карточка
// приходит мгновенно; bot_log — журнал обработки нажатий (раздел, время ответа, ошибка) для разбора проблем.
export const MIGRATION_59 = [
  `CREATE TABLE IF NOT EXISTS banner_files (key TEXT PRIMARY KEY, file_id TEXT NOT NULL, updated_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS bot_log (
     id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, kind TEXT NOT NULL, what TEXT, ms INTEGER, error TEXT, created_at INTEGER NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS idx_bot_log_t ON bot_log (created_at)`,
];

// 60: язык Telegram игрока (language_code) и Premium — для статистики: какие языки добавлять в игру.
// Обновляется при каждом входе (бот и Mini App передают language_code).
export const MIGRATION_60 = [
  'ALTER TABLE users ADD COLUMN tg_lang TEXT',
  'ALTER TABLE users ADD COLUMN tg_premium INTEGER NOT NULL DEFAULT 0',
  'CREATE INDEX IF NOT EXISTS idx_users_tg_lang ON users (tg_lang)',
  // сообщение, к которому привязана клавиатура меню: его не удаляем, иначе клавиатура пропадает
  'ALTER TABLE bot_widgets ADD COLUMN kb_message_id INTEGER',
];

// 61: баланс (правки не больше чем на 10%): мистические машины +10% (мистика — от $800 000, легендарные до $600 000),
// реферальные награды −10%, пакеты игровых денег за Telegram Stars −10%. Цены остальных машин, контейнеры
// (вилки пересчитываются под новые цены), гонки, бонусы, Battle Pass и цены VIP/BP в звёздах — без изменений.
export const STAR_MONEY_61 = { m50: 135_000, m100: 300_000, m250: 810_000, m500: 1_800_000, m1000: 4_050_000, m2500: 10_800_000 };
export const MIGRATION_61 = [
  "UPDATE settings SET v = 45000 WHERE k = 'ref_inviter'",
  "UPDATE settings SET v = 22500 WHERE k = 'ref_invited'",
  "UPDATE settings SET v = 135000 WHERE k = 'ref_first_purchase'",
  ...Object.entries(STAR_MONEY_61).map(([id, m]) => `UPDATE star_products SET money = ${m} WHERE id = '${id}' AND kind = 'money'`),
  ...catalogSync({ specs: true, band: true }),
];

// 62: баланс по Cargoo_balance_proposal_v1: цены машин внутри редкости — 65% заводская цена + 35% сила (car_prices.js),
// мистические от $800 000; вилки и цены контейнеров по ожидаемой стоимости машины (CONTAINER_BALANCE);
// рефералы $25 000 / $15 000 / $75 000; победа над ботом в гонке +75% ставки (было +90%);
// Stars: VIP 199 ⭐, Battle Pass премиум 69 ⭐, делюкс 59 ⭐, пакеты денег меньше. Бонусы, тюнинг, апгрейдер, Battle Pass — без изменений.
export const STAR_MONEY_62 = { m50: 100_000, m100: 220_000, m250: 600_000, m500: 1_300_000, m1000: 2_800_000, m2500: 7_500_000 };
export const MIGRATION_62 = [
  "UPDATE settings SET v = 25000 WHERE k = 'ref_inviter'",
  "UPDATE settings SET v = 15000 WHERE k = 'ref_invited'",
  "UPDATE settings SET v = 75000 WHERE k = 'ref_first_purchase'",
  "UPDATE settings SET v = 7500 WHERE k = 'race_bot_win_bps'",
  ...Object.entries(STAR_MONEY_62).map(([id, m]) => `UPDATE star_products SET money = ${m} WHERE id = '${id}' AND kind = 'money'`),
  "UPDATE star_products SET stars = 199 WHERE id = 'vip'",
  "UPDATE star_products SET stars = 69, was_stars = 99 WHERE id = 'bp'",
  "UPDATE star_products SET stars = 59 WHERE id = 'bpdx'",
  ...catalogSync({ specs: true, band: true }),
];

// 63: живые торги без внешнего таймера. На платформе нет cron, поэтому после нажатия в боте обработчик ещё ~24 с
// «ведёт» комнаты (lib/driver.js): обновляет таймер, закрывает торги и сразу запускает следующий контейнер.
// Чтобы закрытие всегда попадало в это окно, торги идут 20 с (поздняя ставка продлевает до 10 с), пауза между
// контейнерами — 3 с. room_driver — аренда: ведёт один, самый свежий обработчик.
export const MIGRATION_63 = [
  `CREATE TABLE IF NOT EXISTS room_driver (k INTEGER PRIMARY KEY CHECK (k = 1), token TEXT NOT NULL, chat_id INTEGER, until INTEGER NOT NULL)`,
  // сколько миллисекунд обработчик может вести комнаты (0 — выключено); выключается сам, если нажатия начинают ждать
  "INSERT OR IGNORE INTO settings (k, v) VALUES ('driver_ms', 23000)",
  "UPDATE settings SET v = 20 WHERE k = 'auction_timer_s'",
  "UPDATE settings SET v = 3 WHERE k = 'next_delay_s'",
];

// 64: контейнер не дороже $19 900. Вилка цены каждого контейнера сжимается пропорционально (catalog_world.js, fit):
// место стартовой цены в вилке — а значит и шансы выпадения — не меняется; плавающая цена начинает с базовой. Контейнеры без вилки (из админки) просто ограничиваются $19 900.
export const MIGRATION_64 = [
  ...Object.keys(CONTAINER_BALANCE).flatMap((cid) => {
    const { lo, hi, tTop } = containerBand(+cid);
    return [
      `UPDATE container_meta SET min_price = ${lo}, max_price = ${hi}, t_top_pm = ${Math.round(tTop * 1000)}, base_price = ${containerPrice(+cid)},
         market = ${Math.round(containerPrice(+cid) * 100 / 55)}, prev_price = ${containerPrice(+cid)} WHERE container_id = ${cid}`,
      `UPDATE containers SET price = ${containerPrice(+cid)} WHERE id = ${cid}`,
    ];
  }),
  `UPDATE containers SET price = ${CONTAINER_MAX} WHERE price > ${CONTAINER_MAX}`,
  `UPDATE container_meta SET max_price = ${CONTAINER_MAX} WHERE max_price > ${CONTAINER_MAX}`,
  `UPDATE container_meta SET min_price = ${CONTAINER_MAX} - 1000 WHERE min_price >= ${CONTAINER_MAX}`,
];

// 65: запросы бота (промокод, поддержка, оплата) без force_reply — он прятал клавиатуру меню. Бот помнит, что ждёт
// ответ в этом чате (10 минут); любая кнопка меню или команда запрос отменяет.
export const MIGRATION_65 = [
  `CREATE TABLE IF NOT EXISTS bot_prompts (
     chat_id INTEGER PRIMARY KEY, kind TEXT NOT NULL, message_id INTEGER, created_at INTEGER NOT NULL
   )`,
];

// 66: из комнаты выкидывает после 3 контейнеров подряд без ставки (было 2)
export const MIGRATION_66 = ["UPDATE settings SET v = 3 WHERE k = 'kick_after'"];

// 67: VIP за 149 ⭐ (зачёркнуто 199 ⭐); «случайный контейнер» за 4 ⭐ — товар 'box': при оплате выбирается случайный
// контейнер (star_payments.ref), триггер кладёт его игроку, и он сразу открывается (stars.js, deliver).
export const MIGRATION_67 = [
  `CREATE TABLE IF NOT EXISTS star_products_v4 (
     id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('money', 'vip', 'bp', 'bpdx', 'bplvl', 'cosmetic', 'box')),
     stars INTEGER NOT NULL CHECK (stars > 0), money INTEGER NOT NULL DEFAULT 0 CHECK (money >= 0),
     badge TEXT, sort INTEGER NOT NULL DEFAULT 0, is_active INTEGER NOT NULL DEFAULT 1, was_stars INTEGER
   )`,
  'INSERT INTO star_products_v4 (id, kind, stars, money, badge, sort, is_active, was_stars) SELECT id, kind, stars, money, badge, sort, is_active, was_stars FROM star_products',
  'DROP TABLE star_products',
  'ALTER TABLE star_products_v4 RENAME TO star_products',
  "INSERT INTO star_products (id, kind, stars, money, sort) VALUES ('box', 'box', 4, 0, 5) ON CONFLICT (id) DO NOTHING",
  "UPDATE star_products SET stars = 149, was_stars = 199 WHERE id = 'vip'",
  'ALTER TABLE star_payments ADD COLUMN ref INTEGER',
  `CREATE TRIGGER IF NOT EXISTS star_pay_box AFTER INSERT ON star_payments WHEN NEW.kind = 'box' AND NEW.ref IS NOT NULL BEGIN
     INSERT INTO user_containers (user_id, container_id, qty) VALUES (NEW.user_id, NEW.ref, 1)
       ON CONFLICT (user_id, container_id) DO UPDATE SET qty = qty + 1;
   END`,
];

// 68: новая коллекция оформления — фоны «Голограмма», «Ночной город», «Гиперскорость», «Дрифт», «Гроза»
// и рамки «Тахометр», «Покрышка», «Голограмма», «Молния», «Финиш», «Нитро». Только за звёзды (как в миграции 49).
// Витрина сортируется по цене: от дешёвых к дорогим.
export const COSMETICS_2 = [
  ['hologram', 'bg', 'Голограмма', 120], ['nightcity', 'bg', 'Ночной город', 90], ['warp', 'bg', 'Гиперскорость', 60],
  ['drift', 'bg', 'Дрифт', 80], ['storm', 'bg', 'Гроза', 70],
  ['tacho', 'frame', 'Тахометр', 60], ['tire', 'frame', 'Покрышка', 40], ['holo', 'frame', 'Голограмма', 120],
  ['bolt', 'frame', 'Молния', 90], ['finish', 'frame', 'Финиш', 35], ['nitro', 'frame', 'Нитро', 75],
];
export const MIGRATION_68 = [
  ...COSMETICS_2.map(([id, kind, name]) => `INSERT INTO cosmetics (id, kind, name, price, sort) VALUES ('${id}', '${kind}', '${name}', 1, 0) ON CONFLICT (id) DO NOTHING`),
  ...COSMETICS_2.map(([id, , , stars]) => `INSERT INTO star_products (id, kind, stars, money, sort) VALUES ('cos_${id}', 'cosmetic', ${stars}, 0, 200) ON CONFLICT (id) DO NOTHING`),
  `UPDATE cosmetics SET sort = COALESCE((SELECT stars FROM star_products WHERE id = 'cos_' || cosmetics.id), 999)`,
];

// 69: задания за деньги. Виды: channel — подписка на канал или группу (проверяется через getChatMember, бот должен
// быть админом канала), bot и link — открыть бота или ссылку (проверить нельзя: награда не раньше чем через
// task_wait_s секунд после открытия), refs — пригласить N друзей (считает триггер).
// Награда — один раз на игрока (ключ task_id + user_id и op_id в журнале), сумму берёт триггер из задания.
export const MIGRATION_69 = [
  `CREATE TABLE IF NOT EXISTS tasks (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     kind TEXT NOT NULL CHECK (kind IN ('channel', 'bot', 'link', 'refs')),
     title TEXT NOT NULL, title_en TEXT, url TEXT, chat TEXT, target INTEGER NOT NULL DEFAULT 0 CHECK (target >= 0),
     reward INTEGER NOT NULL CHECK (reward > 0 AND reward <= 100000000),
     max_claims INTEGER CHECK (max_claims IS NULL OR max_claims > 0), claims INTEGER NOT NULL DEFAULT 0,
     is_active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS task_opens (task_id INTEGER NOT NULL, user_id INTEGER NOT NULL, opened_at INTEGER NOT NULL, PRIMARY KEY (task_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS task_claims (
     task_id INTEGER NOT NULL, user_id INTEGER NOT NULL, reward INTEGER NOT NULL, created_at INTEGER NOT NULL,
     PRIMARY KEY (task_id, user_id)
   )`,
  "INSERT INTO settings (k, v) VALUES ('task_wait_s', 10) ON CONFLICT (k) DO NOTHING",
  `CREATE TRIGGER IF NOT EXISTS task_claims_bi BEFORE INSERT ON task_claims BEGIN
     SELECT RAISE(ABORT, 'TASK_UNAVAILABLE') WHERE NOT EXISTS (SELECT 1 FROM tasks WHERE id = NEW.task_id AND is_active = 1);
     SELECT RAISE(ABORT, 'BAD_INPUT') WHERE NEW.reward <> (SELECT reward FROM tasks WHERE id = NEW.task_id) OR NEW.created_at <> ${NOW};
     SELECT RAISE(ABORT, 'TASK_LIMIT') WHERE (SELECT max_claims IS NOT NULL AND claims >= max_claims FROM tasks WHERE id = NEW.task_id);
     SELECT RAISE(ABORT, 'TASK_NOT_DONE') WHERE (SELECT kind FROM tasks WHERE id = NEW.task_id) = 'refs'
       AND (SELECT count(*) FROM referrals WHERE inviter_id = NEW.user_id) < (SELECT target FROM tasks WHERE id = NEW.task_id);
     SELECT RAISE(ABORT, 'TASK_WAIT') WHERE (SELECT kind FROM tasks WHERE id = NEW.task_id) IN ('bot', 'link')
       AND NOT EXISTS (SELECT 1 FROM task_opens WHERE task_id = NEW.task_id AND user_id = NEW.user_id
         AND opened_at <= ${NOW} - COALESCE((SELECT v FROM settings WHERE k = 'task_wait_s'), 10));
   END`,
  `CREATE TRIGGER IF NOT EXISTS task_claims_ai AFTER INSERT ON task_claims BEGIN
     ${post("'task:' || NEW.task_id", 'NEW.user_id', 'task', 'NEW.reward', 'NEW.task_id')}
     UPDATE tasks SET claims = claims + 1 WHERE id = NEW.task_id;
   END`,
  `CREATE TRIGGER IF NOT EXISTS task_claims_nu BEFORE UPDATE ON task_claims BEGIN SELECT RAISE(ABORT, 'IMMUTABLE'); END`,
  `CREATE TRIGGER IF NOT EXISTS task_claims_nd BEFORE DELETE ON task_claims BEGIN SELECT RAISE(ABORT, 'IMMUTABLE'); END`,
];

// 70: рассылка от админа (команда broadcast): копия любого сообщения (текст, фото, видео, кнопки) игрокам выбранной
// аудитории. Очередь — по одному игроку, каждый получает рассылку один раз (ключ broadcast_id + user_id).
export const MIGRATION_70 = [
  `CREATE TABLE IF NOT EXISTS broadcasts (
     id INTEGER PRIMARY KEY AUTOINCREMENT, admin_id INTEGER NOT NULL, from_chat_id INTEGER NOT NULL, message_id INTEGER NOT NULL,
     audience TEXT, status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sending', 'done', 'stopped')),
     total INTEGER NOT NULL DEFAULT 0, sent INTEGER NOT NULL DEFAULT 0, failed INTEGER NOT NULL DEFAULT 0,
     status_chat_id INTEGER, status_msg_id INTEGER, created_at INTEGER NOT NULL, started_at INTEGER, finished_at INTEGER
   )`,
  `CREATE TABLE IF NOT EXISTS broadcast_queue (
     broadcast_id INTEGER NOT NULL, user_id INTEGER NOT NULL, claimed_at INTEGER, done_at INTEGER, ok INTEGER,
     PRIMARY KEY (broadcast_id, user_id)
   )`,
  'CREATE INDEX IF NOT EXISTS idx_bq_pending ON broadcast_queue (broadcast_id, claimed_at)',
];
