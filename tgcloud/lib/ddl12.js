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
