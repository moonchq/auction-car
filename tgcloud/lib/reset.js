// lib/reset.js — сброс игры: удаляются данные игроков (деньги, машины, история, прогресс),
// каталог (машины, контейнеры, шансы, цены), настройки, сезон Battle Pass и товары остаются.
// Аккаунты игроков и их настройки (язык, звук) сохраняются: каждый начинает как новый игрок —
// стартовый баланс одной записью в журнале и стартовые места в гараже. Права админа сохраняются.
// keep — машины игроков, которые остаются (id из user_cars), вместе с их тюнингом.
// Платежи Telegram Stars не удаляются: это записи о настоящих деньгах.
//
// Журнал и история защищены триггерами от удаления, поэтому на время сброса триггеры этих таблиц
// снимаются и затем восстанавливаются из их же текста (sqlite_master) — ровно такими, какими были.

// таблицы, которые очищаются полностью
export const PLAYER_TABLES = [
  'admin_adjusts', 'admin_log', 'auctions', 'bids', 'bonus4', 'bonus_claims', 'bp_claims', 'bp_progress', 'bp_purchases',
  'car_grants', 'car_sales', 'container_opens', 'container_prices', 'drives', 'feedback', 'friends', 'garage_upgrades',
  'market_listings', 'outbox', 'promo_uses', 'racer_skill', 'races', 'referrals', 'room_members', 'room_msgs', 'rooms',
  'sale_offers', 'shop_purchases', 'skill_buys', 'transfers', 'tuning_buys', 'upgrades', 'user_containers', 'user_cosmetics',
  'vip_grants', 'ledger',
];
// таблицы, где остаётся часть строк (машины из keep) или строки сбрасываются (users)
const PARTIAL = ['user_cars', 'car_tuning', 'users'];

export async function resetPlayers(db, { keep = [], dropUsers = [] } = {}) {
  const keepIds = [...new Set(keep.map((x) => Math.floor(Number(x))).filter((x) => x > 0))];
  const drop = [...new Set(dropUsers.map((x) => Math.floor(Number(x))).filter(Number.isSafeInteger))];
  const existing = new Set((await db.all(`SELECT name FROM sqlite_master WHERE type = 'table'`)).map((r) => r.name));
  const tables = [...PLAYER_TABLES, ...PARTIAL].filter((t) => existing.has(t));
  const inList = tables.map((t) => `'${t}'`).join(', ');
  const triggers = await db.all(`SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND tbl_name IN (${inList}) AND sql IS NOT NULL`);
  const before = (await db.get(`SELECT count(*) AS n FROM sqlite_master WHERE type = 'trigger'`)).n;
  const st = Object.fromEntries((await db.all(`SELECT k, v FROM settings WHERE k IN ('start_balance', 'garage_start')`)).map((r) => [r.k, r.v]));
  const kept = keepIds.length ? await db.all(`SELECT id, user_id, car_id FROM user_cars WHERE id IN (${keepIds.join(',')})`) : [];
  if (kept.length !== keepIds.length) throw new Error('KEEP_NOT_FOUND');
  const counts = {};
  for (const t of triggers) await db.run(`DROP TRIGGER IF EXISTS "${t.name}"`);
  try {
    for (const t of PLAYER_TABLES.filter((x) => existing.has(x))) {
      counts[t] = (await db.get(`SELECT count(*) AS n FROM "${t}"`)).n;
      await db.run(`DELETE FROM "${t}"`);
    }
    const keepSql = keepIds.length ? keepIds.join(',') : '0';
    counts.user_cars = (await db.get(`SELECT count(*) AS n FROM user_cars WHERE id NOT IN (${keepSql})`)).n;
    await db.run(`DELETE FROM user_cars WHERE id NOT IN (${keepSql})`);
    // ссылку на источник (выдача, апгрейд, аукцион) у оставленной машины убираем: тех записей больше нет,
    // а их номера могут снова встретиться у новых выдач (уникальный индекс source + source_ref)
    await db.run(`UPDATE user_cars SET status = 'owned', source_ref = NULL, sold_amount = NULL, sold_at = NULL, sold_to = NULL WHERE id IN (${keepSql})`);
    await db.run(`DELETE FROM car_tuning WHERE user_car_id NOT IN (${keepSql})`);
    if (drop.length) {
      await db.run(`DELETE FROM user_settings WHERE user_id IN (${drop.join(',')})`).catch(() => {});
      counts.users_dropped = (await db.run(`DELETE FROM users WHERE id IN (${drop.join(',')})`)).changes ?? drop.length;
    }
    // каждый игрок — как новый: стартовый баланс, места в гараже, пустая статистика; админ и бан не трогаются
    await db.run(`UPDATE users SET balance = :b, is_vip = 0, vip_since = NULL, referred_by = NULL, garage_capacity = :g,
        last_bonus_day = 0, containers_opened = 0, wins = 0, bids_made = 0, cars_obtained = 0, cars_sold = 0,
        spent_total = 0, earned_total = 0, referrals_count = 0, first_purchase_done = 0, profile_bg = NULL, profile_frame = NULL`,
    { ':b': st.start_balance ?? 0, ':g': st.garage_start ?? 15 });
    // оставленная машина — первая в «Получено машин»
    for (const k of kept) await db.run('UPDATE users SET cars_obtained = cars_obtained + 1 WHERE id = :u', { ':u': k.user_id });
    await db.run(`INSERT INTO ledger (op_id, user_id, kind, delta, balance_after, created_at)
      SELECT 'start:' || id, id, 'start', balance, balance, (SELECT now FROM v_now) FROM users WHERE balance <> 0`);
    // нумерацию записей (sqlite_sequence) не обнуляем: номера комнат и так снова с 1 (считаются по самим комнатам)
  } finally {
    for (const t of triggers) await db.run(t.sql);
  }
  const after = (await db.get(`SELECT count(*) AS n FROM sqlite_master WHERE type = 'trigger'`)).n;
  if (after !== before) throw new Error(`TRIGGERS_NOT_RESTORED ${before} → ${after}`);
  return { cleared: counts, kept, triggers: after };
}
