// lib/ddl13.js — миграция 71: PvP 1 на 1 (утверждённый план v3).
// Каждая операция — одна команда, все последствия (ставки, выплаты, ELO, опыт, слоты пары) — триггеры в том же запросе.
//
// Жизнь матча: confirm (найден в фоне, ждём подтверждения) → picking (трасса и погода объявлены, выбор машин)
//   → started (машины зафиксированы, зерно записано) → done; до старта — cancelled (ставки возвращаются).
// Ставка замораживается при создании матча (pvp_stake), возвращается при отмене (pvp_refund), банк − комиссия — победителю (pvp_win).
// Лимиты пары — «слоты» pvp_pair_slots: у пары 2 слота; старт гонки занимает свободный слот одним условным UPDATE
// (свободен — гонка в нём началась 24 ч назад или раньше). Две одновременные попытки не могут занять одну строку,
// слотов два — поэтому начавшихся гонок пары за любые 24 ч не больше двух (kind 'stake' — ставки, kind 'elo' — рейтинг).
// Отменённые до старта матчи слот не занимают.
import { NOW, S, post } from './sql.js';
import { xpForLevel, xpUnitMilli, xpCumMilli, SKILL_MAX, STAKE_TIERS, XP_UNIT_MILLI, CLASS_SQL } from './pvp_rules.js';
import { starPay10 } from './ddl6.js';

const IMMUTABLE = (t) => [
  `CREATE TRIGGER IF NOT EXISTS ${t}_no_update BEFORE UPDATE ON ${t} BEGIN SELECT RAISE(ABORT, 'IMMUTABLE'); END`,
  `CREATE TRIGGER IF NOT EXISTS ${t}_no_delete BEFORE DELETE ON ${t} BEGIN SELECT RAISE(ABORT, 'IMMUTABLE'); END`,
];
// занять слот пары (kind) для матча NEW.id; если занят — откат всего запроса с ошибкой err
const CLAIM = (kind, err, when) => `
     INSERT OR IGNORE INTO pvp_pair_slots (kind, lo, hi, slot, match_id, started_at)
       SELECT '${kind}', NEW.lo, NEW.hi, 1, NULL, -1000000000 WHERE ${when}
       UNION ALL SELECT '${kind}', NEW.lo, NEW.hi, 2, NULL, -1000000000 WHERE ${when};
     UPDATE pvp_pair_slots SET match_id = NEW.id, started_at = ${NOW}
       WHERE ${when} AND kind = '${kind}' AND lo = NEW.lo AND hi = NEW.hi AND started_at <= ${NOW} - 86400
         AND slot = (SELECT min(slot) FROM pvp_pair_slots WHERE kind = '${kind}' AND lo = NEW.lo AND hi = NEW.hi AND started_at <= ${NOW} - 86400);
     SELECT RAISE(ABORT, '${err}') WHERE ${when}
       AND NOT EXISTS (SELECT 1 FROM pvp_pair_slots WHERE kind = '${kind}' AND lo = NEW.lo AND hi = NEW.hi AND match_id = NEW.id);`;
const FROZEN = (u) => `EXISTS (SELECT 1 FROM pvp_flags WHERE user_id = ${u} AND status IN ('open', 'upheld'))`;
const POT = '(NEW.stake * 2 * (10000 - NEW.fee_bps) / 10000)';
// накопленная цена x единиц опыта в тысячных $ (таблица уровней)
const CUM = (x) => `(SELECT cum_milli + ((${x}) - xp_from) * unit_milli FROM pvp_xp_levels WHERE xp_from <= (${x}) ORDER BY xp_from DESC LIMIT 1)`;

function xpLevels() {
  const rows = [];
  for (let L = 0; L < SKILL_MAX; L++) rows.push(`(${L}, ${xpForLevel(L)}, ${xpUnitMilli(L)}, ${xpCumMilli(xpForLevel(L))})`);
  rows.push(`(${SKILL_MAX}, ${xpForLevel(SKILL_MAX)}, 0, ${xpCumMilli(xpForLevel(SKILL_MAX))})`);
  return `INSERT OR IGNORE INTO pvp_xp_levels (level, xp_from, unit_milli, cum_milli) VALUES ${rows.join(', ')}`;
}

export const MIGRATION_71 = [
  // старые вызовы пока открыты (1): схема выкатывается раньше нового PvP; закрывает их (0) миграция запуска нового PvP
  `INSERT OR IGNORE INTO settings (k, v) VALUES ('legacy_pvp_open', 1)`,
  // ---------- профиль PvP: ELO, рейтинговые гонки, опыт навыка (заработанный и купленный)
  `CREATE TABLE IF NOT EXISTS pvp_profile (
     user_id INTEGER PRIMARY KEY, elo INTEGER NOT NULL DEFAULT 1000 CHECK (elo >= 100),
     ranked INTEGER NOT NULL DEFAULT 0, races INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0,
     xp_earned INTEGER NOT NULL DEFAULT 0 CHECK (xp_earned >= 0),
     xp_paid INTEGER NOT NULL DEFAULT 0 CHECK (xp_paid >= 0 AND xp_paid <= xp_earned),
     created_at INTEGER NOT NULL
   )`,
  // ---------- очередь поиска
  `CREATE TABLE IF NOT EXISTS pvp_queue (
     user_id INTEGER PRIMARY KEY, mode TEXT NOT NULL CHECK (mode IN ('free', 'stake')), stake INTEGER NOT NULL DEFAULT 0,
     started_at INTEGER NOT NULL, seen_at INTEGER NOT NULL, background INTEGER NOT NULL DEFAULT 0, notified_at INTEGER,
     CHECK ((mode = 'stake') = (stake > 0))
   )`,
  `CREATE TRIGGER IF NOT EXISTS pvp_queue_bi BEFORE INSERT ON pvp_queue BEGIN
     SELECT RAISE(ABORT, 'STAKE_REVIEW') WHERE NEW.mode = 'stake' AND ${FROZEN('NEW.user_id')};
     SELECT RAISE(ABORT, 'BAD_STAKE') WHERE NEW.mode = 'stake' AND (NEW.stake < ${S('race_min_stake')} OR NEW.stake > ${S('race_max_stake')});
     SELECT RAISE(ABORT, 'PVP_BUSY') WHERE EXISTS (SELECT 1 FROM pvp_busy WHERE user_id = NEW.user_id);
   END`,
  // ---------- матчи
  `CREATE TABLE IF NOT EXISTS pvp_matches (
     id INTEGER PRIMARY KEY AUTOINCREMENT, op_id TEXT NOT NULL UNIQUE,
     a INTEGER NOT NULL, b INTEGER NOT NULL, lo INTEGER NOT NULL, hi INTEGER NOT NULL,
     mode TEXT NOT NULL CHECK (mode IN ('free', 'stake', 'friend')),
     stake INTEGER NOT NULL DEFAULT 0, fee_bps INTEGER NOT NULL DEFAULT 0,
     track TEXT NOT NULL CHECK (track IN ('drag', 'highway', 'city', 'mountain', 'rally')),
     weather TEXT NOT NULL CHECK (weather IN ('sun', 'rain', 'fog')),
     seed INTEGER NOT NULL,
     status TEXT NOT NULL CHECK (status IN ('confirm', 'picking', 'started', 'done', 'cancelled')),
     ok_a INTEGER NOT NULL DEFAULT 0, ok_b INTEGER NOT NULL DEFAULT 0,
     car_a INTEGER, car_b INTEGER, snap_a TEXT, snap_b TEXT, level_a INTEGER, level_b INTEGER,
     ranked INTEGER NOT NULL DEFAULT 0 CHECK (ranked IN (0, 1)), elo_a INTEGER, elo_b INTEGER,
     winner INTEGER CHECK (winner IS NULL OR winner IN (-1, 0, 1)), ms_a INTEGER, ms_b INTEGER, close INTEGER,
     d_elo_a INTEGER, d_elo_b INTEGER, xp_a INTEGER, xp_b INTEGER, cancel_reason TEXT,
     created_at INTEGER NOT NULL, deadline INTEGER NOT NULL, started_at INTEGER, finished_at INTEGER,
     CHECK (a <> b AND lo = min(a, b) AND hi = max(a, b)),
     CHECK ((mode = 'stake') = (stake > 0))
   )`,
  'CREATE INDEX IF NOT EXISTS idx_pvp_m_a ON pvp_matches (a, id)',
  'CREATE INDEX IF NOT EXISTS idx_pvp_m_b ON pvp_matches (b, id)',
  'CREATE INDEX IF NOT EXISTS idx_pvp_m_pair ON pvp_matches (lo, hi, started_at)',
  'CREATE INDEX IF NOT EXISTS idx_pvp_m_status ON pvp_matches (status, deadline)',
  // один игрок — одна активная гонка
  `CREATE TABLE IF NOT EXISTS pvp_busy (user_id INTEGER PRIMARY KEY, match_id INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS pvp_pair_slots (
     kind TEXT NOT NULL CHECK (kind IN ('stake', 'elo')), lo INTEGER NOT NULL, hi INTEGER NOT NULL,
     slot INTEGER NOT NULL CHECK (slot IN (1, 2)), match_id INTEGER, started_at INTEGER NOT NULL,
     PRIMARY KEY (kind, lo, hi, slot)
   )`,
  `CREATE TABLE IF NOT EXISTS pvp_elo_log (
     match_id INTEGER NOT NULL, user_id INTEGER NOT NULL, elo_before INTEGER NOT NULL, elo_after INTEGER NOT NULL, created_at INTEGER NOT NULL,
     PRIMARY KEY (match_id, user_id)
   )`,
  'CREATE INDEX IF NOT EXISTS idx_pvp_elo_user ON pvp_elo_log (user_id, created_at)',
  ...IMMUTABLE('pvp_elo_log'),
  // создание матча: оба свободны, ставка в пределах, ставки не заморожены; деньги замораживаются триггером
  `CREATE TRIGGER IF NOT EXISTS pvp_m_bi BEFORE INSERT ON pvp_matches BEGIN
     SELECT RAISE(ABORT, 'PVP_BAD') WHERE NEW.status NOT IN ('confirm', 'picking') OR NEW.created_at <> ${NOW} OR NEW.deadline <= ${NOW}
       OR NEW.car_a IS NOT NULL OR NEW.car_b IS NOT NULL OR NEW.winner IS NOT NULL OR NEW.started_at IS NOT NULL OR NEW.ranked <> 0;
     SELECT RAISE(ABORT, 'PVP_NO_USER') WHERE (SELECT count(*) FROM users WHERE id IN (NEW.a, NEW.b)) <> 2;
     SELECT RAISE(ABORT, 'BAD_STAKE') WHERE NEW.mode = 'stake' AND (NEW.stake < ${S('race_min_stake')} OR NEW.stake > ${S('race_max_stake')});
     SELECT RAISE(ABORT, 'PVP_BAD_FEE') WHERE NEW.fee_bps <> CASE WHEN NEW.mode = 'stake' THEN ${S('race_pvp_fee_bps')} ELSE 0 END;
     SELECT RAISE(ABORT, 'STAKE_REVIEW') WHERE NEW.mode = 'stake' AND (${FROZEN('NEW.a')} OR ${FROZEN('NEW.b')});
     SELECT RAISE(ABORT, 'PVP_BUSY') WHERE EXISTS (SELECT 1 FROM pvp_busy WHERE user_id IN (NEW.a, NEW.b));
   END`,
  `CREATE TRIGGER IF NOT EXISTS pvp_m_ai AFTER INSERT ON pvp_matches BEGIN
     INSERT INTO pvp_busy (user_id, match_id) VALUES (NEW.a, NEW.id), (NEW.b, NEW.id);
     INSERT OR IGNORE INTO pvp_profile (user_id, created_at) VALUES (NEW.a, ${NOW}), (NEW.b, ${NOW});
     ${post("'pvpst:' || NEW.id", 'NEW.a', 'pvp_stake', '-NEW.stake', 'NEW.id')}
     ${post("'pvpst:' || NEW.id", 'NEW.b', 'pvp_stake', '-NEW.stake', 'NEW.id')}
     DELETE FROM pvp_queue WHERE user_id IN (NEW.a, NEW.b);
   END`,
  // неизменяемые поля и допустимые переходы
  `CREATE TRIGGER IF NOT EXISTS pvp_m_bu BEFORE UPDATE ON pvp_matches BEGIN
     SELECT RAISE(ABORT, 'PVP_CLOSED') WHERE OLD.status IN ('done', 'cancelled');
     SELECT RAISE(ABORT, 'PVP_FIXED') WHERE NEW.a <> OLD.a OR NEW.b <> OLD.b OR NEW.mode <> OLD.mode OR NEW.stake <> OLD.stake OR NEW.fee_bps <> OLD.fee_bps
       OR NEW.track <> OLD.track OR NEW.weather <> OLD.weather OR NEW.seed <> OLD.seed OR NEW.op_id <> OLD.op_id OR NEW.created_at <> OLD.created_at;
     SELECT RAISE(ABORT, 'PVP_BAD_STATUS') WHERE NEW.status <> OLD.status AND NOT (
       (OLD.status = 'confirm' AND NEW.status IN ('picking', 'cancelled')) OR (OLD.status = 'picking' AND NEW.status IN ('started', 'cancelled'))
       OR (OLD.status = 'started' AND NEW.status = 'done'));
     SELECT RAISE(ABORT, 'PVP_STARTED') WHERE OLD.status = 'started'
       AND (NEW.car_a IS NOT OLD.car_a OR NEW.car_b IS NOT OLD.car_b OR NEW.snap_a IS NOT OLD.snap_a OR NEW.snap_b IS NOT OLD.snap_b
         OR NEW.level_a IS NOT OLD.level_a OR NEW.level_b IS NOT OLD.level_b OR NEW.ranked <> OLD.ranked OR NEW.elo_a IS NOT OLD.elo_a OR NEW.elo_b IS NOT OLD.elo_b);
   END`,
  'CREATE TRIGGER IF NOT EXISTS pvp_m_bd BEFORE DELETE ON pvp_matches BEGIN SELECT RAISE(ABORT, \'IMMUTABLE\'); END',
  // старт: машины принадлежат игрокам, снимок и уровни записаны, ELO до гонки совпадает с профилем; занимаются слоты пары
  `CREATE TRIGGER IF NOT EXISTS pvp_m_start BEFORE UPDATE OF status ON pvp_matches WHEN OLD.status = 'picking' AND NEW.status = 'started' BEGIN
     SELECT RAISE(ABORT, 'PVP_NO_CAR') WHERE NOT EXISTS (SELECT 1 FROM user_cars WHERE id = NEW.car_a AND user_id = NEW.a AND status = 'owned')
       OR NOT EXISTS (SELECT 1 FROM user_cars WHERE id = NEW.car_b AND user_id = NEW.b AND status = 'owned');
     SELECT RAISE(ABORT, 'PVP_BAD') WHERE NEW.snap_a IS NULL OR NEW.snap_b IS NULL OR NEW.level_a IS NULL OR NEW.level_b IS NULL
       OR NEW.level_a NOT BETWEEN 0 AND 30 OR NEW.level_b NOT BETWEEN 0 AND 30 OR NEW.started_at IS NOT ${NOW}
       OR NEW.elo_a IS NOT (SELECT elo FROM pvp_profile WHERE user_id = NEW.a) OR NEW.elo_b IS NOT (SELECT elo FROM pvp_profile WHERE user_id = NEW.b)
       OR (NEW.mode = 'friend' AND NEW.ranked <> 0);
     SELECT RAISE(ABORT, 'STAKE_REVIEW') WHERE NEW.mode = 'stake' AND (${FROZEN('NEW.a')} OR ${FROZEN('NEW.b')});
     ${CLAIM('stake', 'PAIR_STAKE_LIMIT', "NEW.mode = 'stake'")}
     ${CLAIM('elo', 'PVP_RANKED_LIMIT', 'NEW.ranked = 1')}
   END`,
  // итог: выплата по ставке, ELO и опыт; занятость снимается
  `CREATE TRIGGER IF NOT EXISTS pvp_m_done_bu BEFORE UPDATE OF status ON pvp_matches WHEN OLD.status = 'started' AND NEW.status = 'done' BEGIN
     SELECT RAISE(ABORT, 'PVP_BAD') WHERE NEW.winner IS NULL OR NEW.finished_at IS NOT ${NOW}
       OR NEW.xp_a NOT BETWEEN 0 AND 45 OR NEW.xp_b NOT BETWEEN 0 AND 45 OR NEW.xp_a IS NULL OR NEW.xp_b IS NULL
       OR (NEW.mode = 'friend' AND (NEW.xp_a <> 0 OR NEW.xp_b <> 0))
       OR (NEW.ranked = 0 AND (COALESCE(NEW.d_elo_a, 0) <> 0 OR COALESCE(NEW.d_elo_b, 0) <> 0))
       OR (NEW.ranked = 1 AND (NEW.d_elo_a IS NULL OR NEW.d_elo_b IS NULL OR abs(NEW.d_elo_a) > 40 OR abs(NEW.d_elo_b) > 40));
     SELECT RAISE(ABORT, 'PVP_ELO_CHANGED') WHERE NEW.ranked = 1 AND (NEW.elo_a IS NOT (SELECT elo FROM pvp_profile WHERE user_id = NEW.a)
       OR NEW.elo_b IS NOT (SELECT elo FROM pvp_profile WHERE user_id = NEW.b));
   END`,
  `CREATE TRIGGER IF NOT EXISTS pvp_m_done AFTER UPDATE OF status ON pvp_matches WHEN OLD.status = 'started' AND NEW.status = 'done' BEGIN
     ${post("'pvpwin:' || NEW.id", 'NEW.a', 'pvp_win', `CASE WHEN NEW.stake > 0 AND NEW.winner = 0 THEN ${POT} ELSE 0 END`, 'NEW.id')}
     ${post("'pvpwin:' || NEW.id", 'NEW.b', 'pvp_win', `CASE WHEN NEW.stake > 0 AND NEW.winner = 1 THEN ${POT} ELSE 0 END`, 'NEW.id')}
     ${post("'pvpref:' || NEW.id", 'NEW.a', 'pvp_refund', 'CASE WHEN NEW.winner = -1 THEN NEW.stake ELSE 0 END', 'NEW.id')}
     ${post("'pvpref:' || NEW.id", 'NEW.b', 'pvp_refund', 'CASE WHEN NEW.winner = -1 THEN NEW.stake ELSE 0 END', 'NEW.id')}
     INSERT INTO pvp_elo_log (match_id, user_id, elo_before, elo_after, created_at)
       SELECT NEW.id, NEW.a, NEW.elo_a, max(100, NEW.elo_a + NEW.d_elo_a), ${NOW} WHERE NEW.ranked = 1
       UNION ALL SELECT NEW.id, NEW.b, NEW.elo_b, max(100, NEW.elo_b + NEW.d_elo_b), ${NOW} WHERE NEW.ranked = 1;
     UPDATE pvp_profile SET
       elo = CASE WHEN NEW.ranked = 1 THEN max(100, elo + CASE user_id WHEN NEW.a THEN NEW.d_elo_a ELSE NEW.d_elo_b END) ELSE elo END,
       ranked = ranked + NEW.ranked, races = races + 1,
       wins = wins + CASE WHEN (user_id = NEW.a AND NEW.winner = 0) OR (user_id = NEW.b AND NEW.winner = 1) THEN 1 ELSE 0 END,
       xp_earned = xp_earned + CASE user_id WHEN NEW.a THEN NEW.xp_a ELSE NEW.xp_b END
     WHERE user_id IN (NEW.a, NEW.b);
     DELETE FROM pvp_busy WHERE match_id = NEW.id;
   END`,
  `CREATE TRIGGER IF NOT EXISTS pvp_m_cancel AFTER UPDATE OF status ON pvp_matches WHEN NEW.status = 'cancelled' BEGIN
     SELECT RAISE(ABORT, 'PVP_BAD') WHERE NEW.cancel_reason IS NULL OR NEW.finished_at IS NOT ${NOW};
     ${post("'pvpref:' || NEW.id", 'NEW.a', 'pvp_refund', 'NEW.stake', 'NEW.id')}
     ${post("'pvpref:' || NEW.id", 'NEW.b', 'pvp_refund', 'NEW.stake', 'NEW.id')}
     DELETE FROM pvp_busy WHERE match_id = NEW.id;
   END`,
  // ---------- покупка опыта за $: цена по таблице уровней, купленного не больше заработанного, не выше 30 уровня
  `CREATE TABLE IF NOT EXISTS pvp_xp_levels (level INTEGER PRIMARY KEY, xp_from INTEGER NOT NULL UNIQUE, unit_milli INTEGER NOT NULL, cum_milli INTEGER NOT NULL)`,
  xpLevels(),
  `CREATE TABLE IF NOT EXISTS pvp_xp_buys (
     id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, total_before INTEGER NOT NULL,
     amount INTEGER NOT NULL CHECK (amount > 0), price INTEGER NOT NULL CHECK (price > 0), created_at INTEGER NOT NULL
   )`,
  ...IMMUTABLE('pvp_xp_buys'),
  `CREATE TRIGGER IF NOT EXISTS pvp_xp_bi BEFORE INSERT ON pvp_xp_buys BEGIN
     SELECT RAISE(ABORT, 'PVP_BAD') WHERE NEW.created_at <> ${NOW};
     SELECT RAISE(ABORT, 'XP_CHANGED') WHERE NEW.total_before IS NOT (SELECT xp_earned + xp_paid FROM pvp_profile WHERE user_id = NEW.user_id);
     SELECT RAISE(ABORT, 'XP_LIMIT') WHERE (SELECT xp_paid FROM pvp_profile WHERE user_id = NEW.user_id) + NEW.amount > (SELECT xp_earned FROM pvp_profile WHERE user_id = NEW.user_id)
       OR NEW.total_before + NEW.amount > ${xpForLevel(SKILL_MAX)};
     SELECT RAISE(ABORT, 'XP_PRICE') WHERE NEW.price <> (${CUM('NEW.total_before + NEW.amount')} - ${CUM('NEW.total_before')} + 999) / 1000;
   END`,
  `CREATE TRIGGER IF NOT EXISTS pvp_xp_ai AFTER INSERT ON pvp_xp_buys BEGIN
     ${post("'pvpxp:' || NEW.id", 'NEW.user_id', 'pvp_xp', '-NEW.price', 'NEW.id')}
     UPDATE pvp_profile SET xp_paid = xp_paid + NEW.amount WHERE user_id = NEW.user_id;
   END`,
  // ---------- вызовы друзей по ссылке (без ELO, ставок и опыта)
  `CREATE TABLE IF NOT EXISTS pvp_challenges (
     id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, from_id INTEGER NOT NULL, to_id INTEGER,
     status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'cancelled', 'expired')),
     match_id INTEGER, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
   )`,
  'CREATE INDEX IF NOT EXISTS idx_pvp_ch_from ON pvp_challenges (from_id, status)',
  // ---------- отметки антиабуза: полная причина и снимок гонок; блокировка ставок — до решения администратора
  `CREATE TABLE IF NOT EXISTS pvp_flags (
     id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, rule TEXT NOT NULL, rule_version INTEGER NOT NULL,
     blocks_stakes INTEGER NOT NULL DEFAULT 0 CHECK (blocks_stakes IN (0, 1)),
     params TEXT NOT NULL, signal TEXT NOT NULL, elo_from INTEGER, elo_to INTEGER, last_match_id INTEGER NOT NULL,
     status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'cleared', 'upheld', 'info')),
     created_at INTEGER NOT NULL, decided_by INTEGER, decided_at INTEGER, note TEXT, reminded_at INTEGER,
     UNIQUE (user_id, rule, last_match_id)
   )`,
  'CREATE INDEX IF NOT EXISTS idx_pvp_flags_status ON pvp_flags (status, created_at)',
  `CREATE TRIGGER IF NOT EXISTS pvp_flags_bi BEFORE INSERT ON pvp_flags BEGIN
     SELECT RAISE(ABORT, 'PVP_BAD') WHERE NEW.created_at <> ${NOW} OR NEW.decided_by IS NOT NULL OR NEW.decided_at IS NOT NULL
       OR NEW.status <> CASE WHEN NEW.blocks_stakes = 1 THEN 'open' ELSE 'info' END;
   END`,
  `CREATE TRIGGER IF NOT EXISTS pvp_flags_bu BEFORE UPDATE ON pvp_flags BEGIN
     SELECT RAISE(ABORT, 'PVP_FIXED') WHERE NEW.user_id <> OLD.user_id OR NEW.rule <> OLD.rule OR NEW.rule_version <> OLD.rule_version
       OR NEW.blocks_stakes <> OLD.blocks_stakes OR NEW.params <> OLD.params OR NEW.signal <> OLD.signal OR NEW.elo_from IS NOT OLD.elo_from
       OR NEW.elo_to IS NOT OLD.elo_to OR NEW.last_match_id <> OLD.last_match_id OR NEW.created_at <> OLD.created_at;
     SELECT RAISE(ABORT, 'FLAG_BAD_STATUS') WHERE NEW.status <> OLD.status AND NOT (
       (OLD.status = 'open' AND NEW.status IN ('cleared', 'upheld')) OR (OLD.status = 'upheld' AND NEW.status = 'cleared'));
     SELECT RAISE(ABORT, 'NOT_ADMIN') WHERE NEW.status <> OLD.status
       AND NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.decided_by AND is_admin = 1);
     SELECT RAISE(ABORT, 'FLAG_NOTE') WHERE NEW.status <> OLD.status AND NEW.status = 'upheld' AND length(trim(COALESCE(NEW.note, ''))) < 3;
     SELECT RAISE(ABORT, 'PVP_BAD') WHERE NEW.status <> OLD.status AND NEW.decided_at IS NOT ${NOW};
   END`,
  'CREATE TRIGGER IF NOT EXISTS pvp_flags_bd BEFORE DELETE ON pvp_flags BEGIN SELECT RAISE(ABORT, \'IMMUTABLE\'); END',
  // снимок подозрительных гонок на момент отметки (сила машин в десятых долях пункта)
  `CREATE TABLE IF NOT EXISTS pvp_flag_races (
     flag_id INTEGER NOT NULL, match_id INTEGER NOT NULL, opponent_id INTEGER NOT NULL, mode TEXT NOT NULL, stake INTEGER NOT NULL,
     track TEXT NOT NULL, weather TEXT NOT NULL, car_id INTEGER, car_pts INTEGER, best_car_id INTEGER, best_pts INTEGER,
     result TEXT NOT NULL, elo_before INTEGER, elo_after INTEGER, created_at INTEGER NOT NULL,
     PRIMARY KEY (flag_id, match_id)
   )`,
  ...IMMUTABLE('pvp_flag_races'),
  // ---------- старые PvP-вызовы (races, kind = 'pvp'): новые закрыты; заезды, начатые до закрытия, досчитываются
  // (их вызов появляется), принять открытый вызов и доехать его можно, история хранится, гонки с ботами не трогаются
  `CREATE TRIGGER IF NOT EXISTS drives_pvp_legacy BEFORE INSERT ON drives WHEN NEW.mode = 'host' BEGIN
     SELECT RAISE(ABORT, 'PVP_LEGACY_CLOSED') WHERE COALESCE(${S('legacy_pvp_open')}, 0) = 0;
   END`,
  `CREATE TRIGGER IF NOT EXISTS races_pvp_legacy BEFORE INSERT ON races WHEN NEW.kind = 'pvp' AND NEW.held = 0 BEGIN
     SELECT RAISE(ABORT, 'PVP_LEGACY_CLOSED') WHERE COALESCE(${S('legacy_pvp_open')}, 0) = 0;
   END`,
];

// 72: VIP-машина BMV M5 F90 Competition (№990) — эксклюзивная легендарная, только за VIP (один раз на аккаунт).
// Реальная база F90 Competition (625 л.с., 3,3 с, 305 км/ч) поднята, чтобы по силе она была между легендарными
// и мистическими: 720 л.с., 0–100 за 2,9 с, 325 км/ч, управляемость 94, надёжность 90; цена $1 000 000.
// Редкость, эксклюзивность, неактивность в контейнерах и остальные машины не меняются.
export const VIP_CAR_990_V2 = { power: 720, accel_x100: 290, max_speed: 325, handling: 94, reliability: 90, price: 1_000_000 };
export const MIGRATION_72 = [
  `UPDATE cars SET power = ${VIP_CAR_990_V2.power}, accel_x100 = ${VIP_CAR_990_V2.accel_x100}, max_speed = ${VIP_CAR_990_V2.max_speed},
     handling = ${VIP_CAR_990_V2.handling}, reliability = ${VIP_CAR_990_V2.reliability}, price = ${VIP_CAR_990_V2.price}
   WHERE id = 990 AND exclusive = 1`,
  'CREATE INDEX IF NOT EXISTS idx_uc_car_status ON user_cars (car_id, status)',
];

// 73: PvP — данные для серверной логики. Рейтинг подбора в очереди (на ставки — с учётом пика за 14 суток),
// пропущенные подтверждения подряд и пауза поиска, сила выбранной и лучшей машины на старте (×10, для отметок),
// кто играл из фона (уведомления в боте). После старта эти поля не меняются.
export const MIGRATION_73 = [
  'ALTER TABLE pvp_queue ADD COLUMN rating INTEGER NOT NULL DEFAULT 1000',
  'ALTER TABLE pvp_profile ADD COLUMN miss_streak INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE pvp_profile ADD COLUMN lock_until INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE pvp_matches ADD COLUMN pts_a INTEGER',
  'ALTER TABLE pvp_matches ADD COLUMN pts_b INTEGER',
  'ALTER TABLE pvp_matches ADD COLUMN best_a INTEGER',
  'ALTER TABLE pvp_matches ADD COLUMN best_b INTEGER',
  'ALTER TABLE pvp_matches ADD COLUMN best_car_a INTEGER',
  'ALTER TABLE pvp_matches ADD COLUMN best_car_b INTEGER',
  'ALTER TABLE pvp_matches ADD COLUMN bg_a INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE pvp_matches ADD COLUMN bg_b INTEGER NOT NULL DEFAULT 0',
  'CREATE INDEX IF NOT EXISTS idx_pvp_q_mode ON pvp_queue (mode, stake, rating)',
  `CREATE TRIGGER IF NOT EXISTS pvp_m_start_pts BEFORE UPDATE OF status ON pvp_matches WHEN OLD.status = 'picking' AND NEW.status = 'started' BEGIN
     SELECT RAISE(ABORT, 'PVP_BAD') WHERE NEW.pts_a IS NULL OR NEW.pts_b IS NULL OR NEW.best_a IS NULL OR NEW.best_b IS NULL
       OR NEW.pts_a > NEW.best_a OR NEW.pts_b > NEW.best_b;
   END`,
  `CREATE TRIGGER IF NOT EXISTS pvp_m_fixed_pts BEFORE UPDATE ON pvp_matches WHEN OLD.status IN ('started', 'done') BEGIN
     SELECT RAISE(ABORT, 'PVP_STARTED') WHERE NEW.pts_a IS NOT OLD.pts_a OR NEW.pts_b IS NOT OLD.pts_b OR NEW.best_a IS NOT OLD.best_a
       OR NEW.best_b IS NOT OLD.best_b OR NEW.best_car_a IS NOT OLD.best_car_a OR NEW.best_car_b IS NOT OLD.best_car_b OR NEW.bg_a <> OLD.bg_a OR NEW.bg_b <> OLD.bg_b;
   END`,
];

// ---------- 74: запуск нового PvP — новые старые вызовы закрыты (открытые можно принять и доехать, история хранится)
export const MIGRATION_74 = [
  "UPDATE settings SET v = 0 WHERE k = 'legacy_pvp_open'",
];

// ---------- 75: новые трассы PvP «Шпильки» (hairpin) и «Кольцо» (circuit). У pvp_matches трасса ограничена CHECK,
// а SQLite не меняет CHECK — таблица пересобирается как в миграции 28: новая таблица → копия строк → старая удаляется →
// новая получает старое имя. Триггеры и индексы снимаются и ставятся обратно из своих определений в sqlite_master.
// Строки матчей (ставки, ELO, итоги) копируются без изменений. Шаги идемпотентны: после обрыва повторный запуск продолжает.
const TRACKS_OLD = "CHECK (track IN ('drag', 'highway', 'city', 'mountain', 'rally'))";
const TRACKS_NEW = "CHECK (track IN ('drag', 'highway', 'city', 'mountain', 'rally', 'hairpin', 'circuit'))";
export async function migration75(db) {
  const safe = async (q, p) => { try { await db.run(q, p); } catch (e) { if (!/looks like a read one/i.test(String(e?.message))) throw e; } };
  const master = await db.all('SELECT type, name, tbl_name, sql FROM sqlite_master WHERE sql IS NOT NULL');
  const has = (n) => master.some((m) => m.name === n);
  await safe('CREATE TABLE IF NOT EXISTS mig75_saved (name TEXT PRIMARY KEY, type TEXT NOT NULL, sql TEXT NOT NULL)');
  const cur = master.find((m) => m.type === 'table' && m.name === 'pvp_matches');
  if (!(cur && cur.sql.includes("'hairpin'") && !has('pvp_matches_v2'))) {
    const deps = master.filter((m) => (m.type === 'trigger' || m.type === 'view') && /\bpvp_matches\b/.test(m.sql));
    const idx = master.filter((m) => m.type === 'index' && m.tbl_name === 'pvp_matches');
    for (const d of [...deps, ...idx]) await safe('INSERT INTO mig75_saved (name, type, sql) VALUES (:n, :t, :s) ON CONFLICT (name) DO NOTHING', { ':n': d.name, ':t': d.type, ':s': d.sql });
    for (const d of deps) await safe(`DROP ${d.type === 'view' ? 'VIEW' : 'TRIGGER'} IF EXISTS ${d.name}`);
    if (!has('pvp_matches_v2')) {
      if (!cur?.sql?.includes(TRACKS_OLD)) throw new Error('mig75: unexpected pvp_matches schema');
      await db.run(cur.sql.replace(/CREATE TABLE (IF NOT EXISTS )?pvp_matches\b/, 'CREATE TABLE pvp_matches_v2').replace(TRACKS_OLD, TRACKS_NEW));
    }
    if (cur) {
      await safe('INSERT INTO pvp_matches_v2 SELECT * FROM pvp_matches WHERE id NOT IN (SELECT id FROM pvp_matches_v2)');
      const a = (await db.get('SELECT count(*) AS n FROM pvp_matches')).n, b = (await db.get('SELECT count(*) AS n FROM pvp_matches_v2')).n;
      if (a !== b) throw new Error(`mig75: copy mismatch ${a} vs ${b}`);
      await db.run('DROP TABLE pvp_matches');
    }
    await db.run('ALTER TABLE pvp_matches_v2 RENAME TO pvp_matches');
  }
  const saved = await db.all('SELECT name, type, sql FROM mig75_saved');
  const now = new Set((await db.all('SELECT name FROM sqlite_master')).map((r) => r.name));
  const order = { index: 0, view: 1, trigger: 2 };
  for (const s of saved.sort((x, y) => order[x.type] - order[y.type])) if (!now.has(s.name)) await db.run(s.sql);
  await db.run('DROP TABLE mig75_saved');
}

// 76: цвет машины в гонке = цвет кузова на фото (все машины с фото — из каталога миграций; дальше цвет меняет админ).
import { CAR_COLORS } from './car_colors.js';
export const MIGRATION_76 = Object.entries(CAR_COLORS).map(([id, c]) => `UPDATE cars SET color = '${c}' WHERE id = ${Number(id)}`);

// 77: блокировка продажи машины (user_cars.locked). Пока замок включён, машину нельзя продать государству,
// выставить на рынок, предложить игроку или вложить в апгрейдер; при включении замка открытые объявления
// и предложения по ней снимаются. Проверки — в базе (триггеры), обойти из кода нельзя.
const LOCKED = (id) => `(SELECT locked FROM user_cars WHERE id = ${id}) = 1`;
export async function migration77(db) {
  const ct = (await db.get("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'user_cars'")).sql;
  if (!/\blocked\b/.test(ct)) await db.run('ALTER TABLE user_cars ADD COLUMN locked INTEGER NOT NULL DEFAULT 0');
  // CHECK в ALTER TABLE платформа не разрешает — значение 0/1 проверяет триггер
  for (const q of [
    `CREATE TRIGGER IF NOT EXISTS user_cars_lock_val BEFORE UPDATE OF locked ON user_cars WHEN NEW.locked NOT IN (0, 1) BEGIN
       SELECT RAISE(ABORT, 'BAD_INPUT');
     END`,
    `CREATE TRIGGER IF NOT EXISTS user_cars_lock BEFORE UPDATE ON user_cars WHEN OLD.locked = 1 BEGIN
       SELECT RAISE(ABORT, 'CAR_LOCKED') WHERE NEW.status <> OLD.status OR NEW.user_id <> OLD.user_id;
     END`,
    `CREATE TRIGGER IF NOT EXISTS user_cars_lock_on AFTER UPDATE OF locked ON user_cars WHEN NEW.locked = 1 AND OLD.locked = 0 BEGIN
       UPDATE market_listings SET status = 'cancelled', resolved_at = ${NOW} WHERE user_car_id = NEW.id AND status = 'open';
       UPDATE sale_offers SET status = 'cancelled', resolved_at = ${NOW} WHERE user_car_id = NEW.id AND status = 'pending';
     END`,
    `CREATE TRIGGER IF NOT EXISTS car_sales_lock BEFORE INSERT ON car_sales BEGIN
       SELECT RAISE(ABORT, 'CAR_LOCKED') WHERE ${LOCKED('NEW.user_car_id')};
     END`,
    `CREATE TRIGGER IF NOT EXISTS listings_lock BEFORE INSERT ON market_listings BEGIN
       SELECT RAISE(ABORT, 'CAR_LOCKED') WHERE ${LOCKED('NEW.user_car_id')};
     END`,
    `CREATE TRIGGER IF NOT EXISTS offers_lock BEFORE INSERT ON sale_offers BEGIN
       SELECT RAISE(ABORT, 'CAR_LOCKED') WHERE ${LOCKED('NEW.user_car_id')};
     END`,
    `CREATE TRIGGER IF NOT EXISTS upgrades_lock BEFORE INSERT ON upgrades BEGIN
       SELECT RAISE(ABORT, 'CAR_LOCKED') WHERE EXISTS (SELECT 1 FROM user_cars WHERE locked = 1 AND id IN (SELECT value FROM json_each(NEW.items)));
     END`,
  ]) await db.run(q);
}

// 78: переоценка оформления профиля — цена по тому, как оно выглядит: лучше — дороже. Набор цен прежний
// (те же ступени в звёздах), поменялось только, какое оформление на какой ступени. Витрина — по цене.
export const COSMETIC_RESTARS = {
  drift: 25, carbon: 35, checker: 50, storm: 60, galaxy: 70, warp: 75, flames: 80, nightcity: 90, hologram: 100, neon: 120, aurora: 150, goldrush: 250,
  bolt: 25, chrome: 35, finish: 40, tire: 50, tacho: 60, holo: 75, pulse: 75, fire: 90, nitro: 100, rainbow: 120, gold: 150, legend: 250,
};
export const MIGRATION_78 = Object.entries(COSMETIC_RESTARS).flatMap(([id, stars]) => [
  `UPDATE star_products SET stars = ${stars} WHERE id = 'cos_${id}'`,
  `UPDATE cosmetics SET sort = ${stars} WHERE id = '${id}'`,
]);

// 79: утверждённая ценовая сетка оформления (звёзды; все цены оканчиваются на 4 или 9) и редкость каждого.
// Редкость показывается в магазине (lib/cosmetics.js); витрина — по цене.
export const COSMETIC_GRID = {
  // рамки
  chrome: [19, 'common'], finish: [24, 'common'], tire: [29, 'common'],
  bolt: [39, 'rare'], tacho: [44, 'rare'], pulse: [49, 'rare'],
  holo: [69, 'epic'], fire: [74, 'epic'], nitro: [79, 'epic'], rainbow: [94, 'epic'],
  gold: [124, 'mythic'], legend: [149, 'mythic'],
  // фоны
  drift: [9, 'common'], carbon: [14, 'common'], checker: [19, 'common'],
  storm: [24, 'rare'], galaxy: [29, 'rare'], warp: [34, 'rare'],
  flames: [49, 'epic'], nightcity: [54, 'epic'], hologram: [59, 'epic'], neon: [64, 'epic'],
  aurora: [84, 'mythic'], goldrush: [99, 'mythic'],
};
export const MIGRATION_79 = Object.entries(COSMETIC_GRID).flatMap(([id, [stars]]) => [
  `UPDATE star_products SET stars = ${stars}, was_stars = NULL WHERE id = 'cos_${id}'`,
  `UPDATE cosmetics SET sort = ${stars} WHERE id = '${id}'`,
]);

// 80: гонки 1 на 1 — ставки только 5 000 / 20 000 / 50 000 / 100 000 (и в поиске, и в вызове друга); вызов друга на ставку
// (матч mode = 'stake' с friend = 1: без ELO и опыта, но с комиссией, лимитом пары 2 гонки на ставку за 24 ч и проверкой
// замороженных ставок — те же триггеры, что у ставок из поиска). Навык: опыт за $1 за единицу на любом уровне, без условия
// «купленного не больше заработанного» (купленное после миграции — в xp_bought). Battle Pass: делюкс — до 3 раз за сезон
// (каждая покупка — машина делюкса и +5 уровней; лимит проверяется до оплаты, lib/stars.js).
// CHECK в ALTER TABLE ADD COLUMN платформа не разрешает — значения проверяют триггеры.
const TIERS_SQL = `(${STAKE_TIERS.join(', ')})`;
export const MIGRATION_80 = [
  'ALTER TABLE pvp_challenges ADD COLUMN stake INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE pvp_matches ADD COLUMN friend INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE pvp_profile ADD COLUMN xp_bought INTEGER NOT NULL DEFAULT 0',
  // заявки в поиске со старыми ступенями снимаются (деньги в очереди не замораживаются)
  `DELETE FROM pvp_queue WHERE mode = 'stake' AND stake NOT IN ${TIERS_SQL}`,
  `CREATE TRIGGER IF NOT EXISTS pvp_queue_tier_bi BEFORE INSERT ON pvp_queue BEGIN
     SELECT RAISE(ABORT, 'BAD_STAKE') WHERE NEW.mode = 'stake' AND NEW.stake NOT IN ${TIERS_SQL};
   END`,
  // вызов друга: ставка 0 или ступень; у вызвавшего ставки не заморожены; ставка вызова не меняется
  `CREATE TRIGGER IF NOT EXISTS pvp_ch_stake_bi BEFORE INSERT ON pvp_challenges BEGIN
     SELECT RAISE(ABORT, 'BAD_STAKE') WHERE NEW.stake IS NULL OR (NEW.stake <> 0 AND NEW.stake NOT IN ${TIERS_SQL});
     SELECT RAISE(ABORT, 'STAKE_REVIEW') WHERE NEW.stake > 0 AND ${FROZEN('NEW.from_id')};
   END`,
  `CREATE TRIGGER IF NOT EXISTS pvp_ch_stake_bu BEFORE UPDATE OF stake ON pvp_challenges WHEN NEW.stake IS NOT OLD.stake BEGIN
     SELECT RAISE(ABORT, 'PVP_FIXED');
   END`,
  // матч: friend 0/1, вызов друга со ставкой — только режим 'stake'; ставка — ступень
  `CREATE TRIGGER IF NOT EXISTS pvp_m_friend_bi BEFORE INSERT ON pvp_matches BEGIN
     SELECT RAISE(ABORT, 'PVP_BAD') WHERE NEW.friend NOT IN (0, 1) OR (NEW.friend = 1 AND NEW.mode <> 'stake');
     SELECT RAISE(ABORT, 'BAD_STAKE') WHERE NEW.mode = 'stake' AND NEW.stake NOT IN ${TIERS_SQL};
   END`,
  `CREATE TRIGGER IF NOT EXISTS pvp_m_friend_bu BEFORE UPDATE OF friend ON pvp_matches WHEN NEW.friend IS NOT OLD.friend BEGIN
     SELECT RAISE(ABORT, 'PVP_FIXED');
   END`,
  // вызов друга на ставку не меняет ELO и не даёт опыта
  `CREATE TRIGGER IF NOT EXISTS pvp_m_friend_start BEFORE UPDATE OF status ON pvp_matches
     WHEN OLD.status = 'picking' AND NEW.status = 'started' AND NEW.friend = 1 AND NEW.ranked <> 0 BEGIN
     SELECT RAISE(ABORT, 'PVP_BAD');
   END`,
  `CREATE TRIGGER IF NOT EXISTS pvp_m_friend_done BEFORE UPDATE OF status ON pvp_matches
     WHEN OLD.status = 'started' AND NEW.status = 'done' AND NEW.friend = 1 AND (NEW.xp_a <> 0 OR NEW.xp_b <> 0) BEGIN
     SELECT RAISE(ABORT, 'PVP_BAD');
   END`,
  // навык: цена — $1 за единицу опыта на любом уровне (таблица уровней пересчитывается), купить можно до 30 уровня
  `UPDATE pvp_xp_levels SET unit_milli = CASE WHEN level < ${SKILL_MAX} THEN ${XP_UNIT_MILLI} ELSE 0 END, cum_milli = xp_from * ${XP_UNIT_MILLI}`,
  `CREATE TRIGGER IF NOT EXISTS pvp_profile_xpb BEFORE UPDATE OF xp_bought ON pvp_profile WHEN NEW.xp_bought < OLD.xp_bought OR NEW.xp_bought IS NULL BEGIN
     SELECT RAISE(ABORT, 'PVP_BAD');
   END`,
  'DROP TRIGGER IF EXISTS pvp_xp_bi',
  `CREATE TRIGGER pvp_xp_bi BEFORE INSERT ON pvp_xp_buys BEGIN
     SELECT RAISE(ABORT, 'PVP_BAD') WHERE NEW.created_at <> ${NOW};
     SELECT RAISE(ABORT, 'XP_CHANGED') WHERE NEW.total_before IS NOT (SELECT xp_earned + xp_paid + xp_bought FROM pvp_profile WHERE user_id = NEW.user_id);
     SELECT RAISE(ABORT, 'XP_LIMIT') WHERE NEW.total_before + NEW.amount > ${xpForLevel(SKILL_MAX)};
     SELECT RAISE(ABORT, 'XP_PRICE') WHERE NEW.price <> (${CUM('NEW.total_before + NEW.amount')} - ${CUM('NEW.total_before')} + 999) / 1000;
   END`,
  'DROP TRIGGER IF EXISTS pvp_xp_ai',
  `CREATE TRIGGER pvp_xp_ai AFTER INSERT ON pvp_xp_buys BEGIN
     ${post("'pvpxp:' || NEW.id", 'NEW.user_id', 'pvp_xp', '-NEW.price', 'NEW.id')}
     UPDATE pvp_profile SET xp_bought = xp_bought + NEW.amount WHERE user_id = NEW.user_id;
   END`,
  // Battle Pass: делюкс — счётчик покупок за сезон (deluxe = 1, 2, 3), у каждой покупки своя выдача машины
  'DROP TRIGGER IF EXISTS star_pay_ai',
  starPay10
    .replace("SELECT 'bpdx:' || NEW.season || ':' || NEW.user_id,",
      "SELECT 'bpdx:' || NEW.season || ':' || NEW.user_id || COALESCE((SELECT CASE WHEN deluxe > 0 THEN ':' || (deluxe + 1) END FROM bp_progress WHERE user_id = NEW.user_id AND season = NEW.season), ''),")
    .replace('UPDATE bp_progress SET deluxe = 1,', 'UPDATE bp_progress SET deluxe = deluxe + 1,'),
];

// 81: подбор по классу машин (обычные / редкие и эпические / легендарные и мистические) — заявка и матч помнят класс,
// машина выше класса матча на старт не допускается (триггер). Гонки на ставку больше не меняют ELO — только режим ELO.
const CAR_CLS = (car) => `(SELECT ${CLASS_SQL('c.rarity')} FROM user_cars uc JOIN cars c ON c.id = uc.car_id WHERE uc.id = ${car})`;
export const MIGRATION_81 = [
  'ALTER TABLE pvp_queue ADD COLUMN cls INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE pvp_matches ADD COLUMN cls INTEGER',
  // заявки в поиске: класс — по самой редкой машине в гараже
  `UPDATE pvp_queue SET cls = COALESCE((SELECT max(${CLASS_SQL('c.rarity')}) FROM user_cars uc JOIN cars c ON c.id = uc.car_id
     WHERE uc.user_id = pvp_queue.user_id AND uc.status = 'owned'), 1)`,
  `CREATE TRIGGER IF NOT EXISTS pvp_queue_cls_bi BEFORE INSERT ON pvp_queue BEGIN
     SELECT RAISE(ABORT, 'BAD_INPUT') WHERE NEW.cls NOT IN (1, 2, 3);
   END`,
  `CREATE TRIGGER IF NOT EXISTS pvp_m_cls_bi BEFORE INSERT ON pvp_matches BEGIN
     SELECT RAISE(ABORT, 'PVP_BAD') WHERE NEW.cls IS NOT NULL AND NEW.cls NOT IN (1, 2, 3);
   END`,
  `CREATE TRIGGER IF NOT EXISTS pvp_m_cls_bu BEFORE UPDATE OF cls ON pvp_matches WHEN NEW.cls IS NOT OLD.cls BEGIN
     SELECT RAISE(ABORT, 'PVP_FIXED');
   END`,
  `CREATE TRIGGER IF NOT EXISTS pvp_m_cls_start BEFORE UPDATE OF status ON pvp_matches
     WHEN OLD.status = 'picking' AND NEW.status = 'started' AND NEW.cls IS NOT NULL BEGIN
     SELECT RAISE(ABORT, 'PVP_CLASS') WHERE ${CAR_CLS('NEW.car_a')} > NEW.cls OR ${CAR_CLS('NEW.car_b')} > NEW.cls;
   END`,
  // ставки — без ELO
  `CREATE TRIGGER IF NOT EXISTS pvp_m_stake_unranked BEFORE UPDATE OF status ON pvp_matches
     WHEN OLD.status = 'picking' AND NEW.status = 'started' AND NEW.mode = 'stake' AND NEW.ranked <> 0 BEGIN
     SELECT RAISE(ABORT, 'PVP_BAD');
   END`,
];

// 82: обращения в поддержку — от 5 слов, не больше 5 за день (сутки по GMT). Слова — по пробелам/переводам строк
// (точная проверка — в lib/stars.js sendFeedback, триггер — страховка).
const FB_T = `replace(replace(replace(replace(trim(replace(replace(replace(NEW.text, char(13), ' '), char(10), ' '), char(9), ' ')), '    ', ' '), '   ', ' '), '  ', ' '), '  ', ' ')`;
export const MIGRATION_82 = [
  'DROP TRIGGER IF EXISTS feedback_bi',
  `CREATE TRIGGER IF NOT EXISTS feedback_bi BEFORE INSERT ON feedback BEGIN
     SELECT RAISE(ABORT, 'FEEDBACK_SHORT') WHERE length(trim(NEW.text)) < 5 OR length(${FB_T}) - length(replace(${FB_T}, ' ', '')) + 1 < 5;
     SELECT RAISE(ABORT, 'FEEDBACK_LONG') WHERE length(NEW.text) > 1000;
     SELECT RAISE(ABORT, 'FEEDBACK_LIMIT') WHERE (SELECT count(*) FROM feedback WHERE user_id = NEW.user_id AND created_at >= (${NOW} / 86400) * 86400) >= 5;
     SELECT RAISE(ABORT, 'BAD_INPUT') WHERE NEW.created_at <> ${NOW} OR NEW.status <> 'new' OR NEW.answer IS NOT NULL;
   END`,
];

// 83: Battle Pass — награда «Навык» (старый навык гонок с ботами) заменена опытом гонок 1 на 1 (kind 'xp').
// Опыт из БП — отдельный столбец xp_bp (не уменьшается), входит в общий опыт. Старые награды: 1 покупка навыка = 200 опыта.
export const BP_XP_PER_SKILL = 200;
const XP_OF = `CASE NEW.track WHEN 'free' THEN CASE free_kind WHEN 'xp' THEN free_value END ELSE CASE prem_kind WHEN 'xp' THEN prem_value END END`;
export const MIGRATION_83 = [
  'ALTER TABLE pvp_profile ADD COLUMN xp_bp INTEGER NOT NULL DEFAULT 0',
  `CREATE TRIGGER IF NOT EXISTS pvp_profile_xpbp BEFORE UPDATE OF xp_bp ON pvp_profile WHEN NEW.xp_bp < OLD.xp_bp OR NEW.xp_bp IS NULL BEGIN
     SELECT RAISE(ABORT, 'PVP_BAD');
   END`,
  `UPDATE bp_levels SET free_kind = 'xp', free_value = free_value * ${BP_XP_PER_SKILL} WHERE free_kind = 'skill'`,
  `UPDATE bp_levels SET prem_kind = 'xp', prem_value = prem_value * ${BP_XP_PER_SKILL} WHERE prem_kind = 'skill'`,
  `CREATE TRIGGER IF NOT EXISTS bp_claim_xp AFTER INSERT ON bp_claims BEGIN
     INSERT INTO pvp_profile (user_id, created_at, xp_bp)
       SELECT NEW.user_id, ${NOW}, ${XP_OF} FROM bp_levels WHERE season = NEW.season AND level = NEW.level AND ${XP_OF} > 0
       ON CONFLICT (user_id) DO UPDATE SET xp_bp = xp_bp + excluded.xp_bp;
   END`,
  'DROP TRIGGER IF EXISTS pvp_xp_bi',
  `CREATE TRIGGER pvp_xp_bi BEFORE INSERT ON pvp_xp_buys BEGIN
     SELECT RAISE(ABORT, 'PVP_BAD') WHERE NEW.created_at <> ${NOW};
     SELECT RAISE(ABORT, 'XP_CHANGED') WHERE NEW.total_before IS NOT (SELECT xp_earned + xp_paid + xp_bought + xp_bp FROM pvp_profile WHERE user_id = NEW.user_id);
     SELECT RAISE(ABORT, 'XP_LIMIT') WHERE NEW.total_before + NEW.amount > ${xpForLevel(SKILL_MAX)};
     SELECT RAISE(ABORT, 'XP_PRICE') WHERE NEW.price <> (${CUM('NEW.total_before + NEW.amount')} - ${CUM('NEW.total_before')} + 999) / 1000;
   END`,
];

// 84: с одним соперником — до 10 гонок за сутки (ставки и ELO: 10 слотов пары вместо 2); комиссия ставки —
// по победителю: VIP 5%, без VIP 10% (fee_a / fee_b — ставка комиссии каждого игрока на момент создания матча).
export const PAIR_SLOTS = 10;
const CLAIM_N = (kind, err, when) => `
     INSERT OR IGNORE INTO pvp_pair_slots10 (kind, lo, hi, slot, match_id, started_at)
       ${Array.from({ length: PAIR_SLOTS }, (_, i) => `SELECT '${kind}', NEW.lo, NEW.hi, ${i + 1}, NULL, -1000000000 WHERE ${when}`).join('\n       UNION ALL ')};
     UPDATE pvp_pair_slots10 SET match_id = NEW.id, started_at = ${NOW}
       WHERE ${when} AND kind = '${kind}' AND lo = NEW.lo AND hi = NEW.hi AND started_at <= ${NOW} - 86400
         AND slot = (SELECT min(slot) FROM pvp_pair_slots10 WHERE kind = '${kind}' AND lo = NEW.lo AND hi = NEW.hi AND started_at <= ${NOW} - 86400);
     SELECT RAISE(ABORT, '${err}') WHERE ${when}
       AND NOT EXISTS (SELECT 1 FROM pvp_pair_slots10 WHERE kind = '${kind}' AND lo = NEW.lo AND hi = NEW.hi AND match_id = NEW.id);`;
const swap = (s, a, b) => { if (!s.includes(a)) throw new Error('migration 84: fragment not found'); return s.split(a).join(b); };
const startOld = MIGRATION_71.find((x) => x.startsWith('CREATE TRIGGER IF NOT EXISTS pvp_m_start BEFORE'));
const startNew = swap(swap(startOld, CLAIM('stake', 'PAIR_STAKE_LIMIT', "NEW.mode = 'stake'"), CLAIM_N('stake', 'PAIR_STAKE_LIMIT', "NEW.mode = 'stake'")),
  CLAIM('elo', 'PVP_RANKED_LIMIT', 'NEW.ranked = 1'), CLAIM_N('elo', 'PVP_RANKED_LIMIT', 'NEW.ranked = 1'));
const FEE_OF = (u) => `CASE WHEN (SELECT is_vip FROM users WHERE id = ${u}) = 1 THEN ${S('pvp_fee_vip_bps')} ELSE ${S('pvp_fee_bps')} END`;
const doneOld = MIGRATION_71.find((x) => x.startsWith('CREATE TRIGGER IF NOT EXISTS pvp_m_done AFTER'));
const potOf = (f) => `(NEW.stake * 2 * (10000 - COALESCE(${f}, NEW.fee_bps)) / 10000)`;
const winPost = (u, w, pot) => post("'pvpwin:' || NEW.id", u, 'pvp_win', `CASE WHEN NEW.stake > 0 AND NEW.winner = ${w} THEN ${pot} ELSE 0 END`, 'NEW.id');
const doneNew = swap(swap(doneOld, winPost('NEW.a', 0, POT), winPost('NEW.a', 0, potOf('NEW.fee_a'))), winPost('NEW.b', 1, POT), winPost('NEW.b', 1, potOf('NEW.fee_b')));
export const MIGRATION_84 = [
  `CREATE TABLE IF NOT EXISTS pvp_pair_slots10 (
     kind TEXT NOT NULL CHECK (kind IN ('stake', 'elo')), lo INTEGER NOT NULL, hi INTEGER NOT NULL,
     slot INTEGER NOT NULL CHECK (slot BETWEEN 1 AND ${PAIR_SLOTS}), match_id INTEGER, started_at INTEGER NOT NULL,
     PRIMARY KEY (kind, lo, hi, slot)
   )`,
  'INSERT OR IGNORE INTO pvp_pair_slots10 (kind, lo, hi, slot, match_id, started_at) SELECT kind, lo, hi, slot, match_id, started_at FROM pvp_pair_slots',
  'DROP TRIGGER IF EXISTS pvp_m_start',
  startNew,
  'DROP TABLE IF EXISTS pvp_pair_slots',
  // комиссия 1 на 1: без VIP 10%, VIP 5% (race_pvp_fee_bps остаётся у старых вызовов и как запасное значение fee_bps)
  "INSERT INTO settings (k, v) VALUES ('pvp_fee_bps', 1000) ON CONFLICT (k) DO UPDATE SET v = 1000",
  "INSERT INTO settings (k, v) VALUES ('pvp_fee_vip_bps', 500) ON CONFLICT (k) DO UPDATE SET v = 500",
  'ALTER TABLE pvp_matches ADD COLUMN fee_a INTEGER',
  'ALTER TABLE pvp_matches ADD COLUMN fee_b INTEGER',
  `CREATE TRIGGER IF NOT EXISTS pvp_m_fee_bi BEFORE INSERT ON pvp_matches BEGIN
     SELECT RAISE(ABORT, 'PVP_BAD_FEE') WHERE (NEW.mode = 'stake' AND (NEW.fee_a IS NOT ${FEE_OF('NEW.a')} OR NEW.fee_b IS NOT ${FEE_OF('NEW.b')}))
       OR (NEW.mode <> 'stake' AND (NEW.fee_a IS NOT NULL OR NEW.fee_b IS NOT NULL));
   END`,
  `CREATE TRIGGER IF NOT EXISTS pvp_m_fee_bu BEFORE UPDATE OF fee_a, fee_b ON pvp_matches WHEN NEW.fee_a IS NOT OLD.fee_a OR NEW.fee_b IS NOT OLD.fee_b BEGIN
     SELECT RAISE(ABORT, 'PVP_FIXED');
   END`,
  'DROP TRIGGER IF EXISTS pvp_m_done',
  doneNew,
];

// 85: гонка 1 на 1, модель версии 2 — скорость не выше максималки машины и авария. Авария — сход, машина разбита
// (только обычные, редкие и эпические): строка pvp_wrecks, машина уходит из гаража (status 'sold', сумма 0).
// Старые матчи остаются на версии 1 (sim = 1) и досчитываются/показываются по ней.
const WRECKABLE_SQL = "('common', 'rare', 'epic')";
const RARITY_OF = (uc) => `(SELECT c.rarity FROM user_cars u JOIN cars c ON c.id = u.car_id WHERE u.id = ${uc})`;
export const MIGRATION_85 = [
  'ALTER TABLE pvp_matches ADD COLUMN sim INTEGER NOT NULL DEFAULT 1',
  'ALTER TABLE pvp_matches ADD COLUMN wreck_a INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE pvp_matches ADD COLUMN wreck_b INTEGER NOT NULL DEFAULT 0',
  // новые матчи — только на текущей модели; разбитой машина бывает только по итогу гонки
  `CREATE TRIGGER IF NOT EXISTS pvp_m_sim_bi BEFORE INSERT ON pvp_matches BEGIN
     SELECT RAISE(ABORT, 'PVP_BAD') WHERE NEW.sim IS NOT 2 OR NEW.wreck_a IS NOT 0 OR NEW.wreck_b IS NOT 0;
   END`,
  `CREATE TRIGGER IF NOT EXISTS pvp_m_sim_bu BEFORE UPDATE OF sim ON pvp_matches WHEN NEW.sim IS NOT OLD.sim BEGIN
     SELECT RAISE(ABORT, 'PVP_FIXED');
   END`,
  `CREATE TRIGGER IF NOT EXISTS pvp_m_wreck_bu BEFORE UPDATE OF wreck_a, wreck_b ON pvp_matches
     WHEN NEW.wreck_a IS NOT OLD.wreck_a OR NEW.wreck_b IS NOT OLD.wreck_b BEGIN
     SELECT RAISE(ABORT, 'PVP_BAD') WHERE NOT (OLD.status = 'started' AND NEW.status = 'done') OR NEW.sim < 2
       OR NEW.wreck_a NOT IN (0, 1) OR NEW.wreck_b NOT IN (0, 1)
       OR (NEW.wreck_a = 1 AND (NEW.ms_a IS NOT NULL OR ${RARITY_OF('NEW.car_a')} NOT IN ${WRECKABLE_SQL}))
       OR (NEW.wreck_b = 1 AND (NEW.ms_b IS NOT NULL OR ${RARITY_OF('NEW.car_b')} NOT IN ${WRECKABLE_SQL}));
   END`,
  `CREATE TABLE IF NOT EXISTS pvp_wrecks (
     user_car_id INTEGER PRIMARY KEY, match_id INTEGER NOT NULL, user_id INTEGER NOT NULL, car_id INTEGER NOT NULL, created_at INTEGER NOT NULL
   )`,
  'CREATE INDEX IF NOT EXISTS idx_pvp_wrecks_user ON pvp_wrecks (user_id, created_at)',
  ...IMMUTABLE('pvp_wrecks'),
  `CREATE TRIGGER IF NOT EXISTS pvp_wrecks_bi BEFORE INSERT ON pvp_wrecks BEGIN
     SELECT RAISE(ABORT, 'PVP_BAD') WHERE NEW.created_at <> ${NOW}
       OR NOT EXISTS (SELECT 1 FROM pvp_matches WHERE id = NEW.match_id AND status = 'done'
         AND ((a = NEW.user_id AND car_a = NEW.user_car_id AND wreck_a = 1) OR (b = NEW.user_id AND car_b = NEW.user_car_id AND wreck_b = 1)))
       OR NOT EXISTS (SELECT 1 FROM user_cars WHERE id = NEW.user_car_id AND user_id = NEW.user_id AND car_id = NEW.car_id AND status = 'owned')
       OR ${RARITY_OF('NEW.user_car_id')} NOT IN ${WRECKABLE_SQL};
   END`,
  // машина уходит из гаража: замок снимается (он защищает от продажи, не от аварии), лоты и предложения отменяются
  `CREATE TRIGGER IF NOT EXISTS pvp_wrecks_ai AFTER INSERT ON pvp_wrecks BEGIN
     UPDATE user_cars SET locked = 0 WHERE id = NEW.user_car_id AND locked = 1;
     UPDATE user_cars SET status = 'sold', sold_amount = 0, sold_at = ${NOW} WHERE id = NEW.user_car_id;
     UPDATE market_listings SET status = 'cancelled', resolved_at = ${NOW} WHERE user_car_id = NEW.user_car_id AND status = 'open';
     UPDATE sale_offers SET status = 'cancelled', resolved_at = ${NOW} WHERE user_car_id = NEW.user_car_id AND status = 'pending';
   END`,
  `CREATE TRIGGER IF NOT EXISTS pvp_m_wreck AFTER UPDATE OF status ON pvp_matches
     WHEN OLD.status = 'started' AND NEW.status = 'done' AND (NEW.wreck_a = 1 OR NEW.wreck_b = 1) BEGIN
     INSERT INTO pvp_wrecks (user_car_id, match_id, user_id, car_id, created_at)
       SELECT id, NEW.id, user_id, car_id, ${NOW} FROM user_cars WHERE NEW.wreck_a = 1 AND id = NEW.car_a AND user_id = NEW.a AND status = 'owned'
       UNION ALL SELECT id, NEW.id, user_id, car_id, ${NOW} FROM user_cars WHERE NEW.wreck_b = 1 AND id = NEW.car_b AND user_id = NEW.b AND status = 'owned';
   END`,
];
