// lib/economy.js — мониторинг экономики для админки (только чтение).
// Каждое изменение баланса записано в ledger, поэтому сумма всех delta за период = изменение денежной массы.
// Операции сгруппированы: эмиссия (деньги из ничего), стоки (деньги уходят из игры), торговля между игроками
// (в сумме — только комиссии), аукционы и гонки (нетто: ставки минус возвраты и выигрыши).
export const GROUPS = {
  'Бонусы и старт': ['start', 'daily_bonus', 'ref_inviter', 'ref_invited', 'ref_first_purchase', 'bp_reward', 'promo'],
  'Продажа государству': ['sell_state', 'auto_sell'],
  'Покупки за Stars': ['stars', 'shop_money', 'shop'],
  'Админ': ['admin_adjust', 'econ_rescale'],
  'Аукционы (нетто)': ['bid', 'bid_refund'],
  'Гонки (нетто)': ['race_hold', 'race', 'race_win', 'race_refund'],
  'PvP 1 на 1 (нетто: комиссия)': ['pvp_stake', 'pvp_win', 'pvp_refund'],
  'Навык PvP (опыт за $)': ['pvp_xp'],
  'Тюнинг': ['tuning'],
  'Апгрейдер (доплата)': ['upgrade_cash'],
  'Гараж, навык, оформление, VIP, BP': ['garage_upgrade', 'skill', 'cosmetic', 'vip', 'bp', 'buy_car'],
  'Между игроками (комиссии)': ['transfer_in', 'transfer_out', 'sell_player', 'market_buy', 'market_sell'],
};
const groupOf = (k) => Object.entries(GROUPS).find(([, l]) => l.includes(k))?.[0] ?? 'Прочее';

export async function economyReport(db) {
  const t = (await db.get('SELECT now FROM v_now')).now;
  const users = await db.get('SELECT count(*) AS n, COALESCE(sum(balance), 0) AS total, COALESCE(avg(balance), 0) AS avg FROM users WHERE id > 0');
  const at = async (p) => (users.n ? (await db.get('SELECT balance FROM users WHERE id > 0 ORDER BY balance LIMIT 1 OFFSET :o', { ':o': Math.floor((users.n - 1) * p) }))?.balance ?? 0 : 0);
  const period = async (since) => {
    const rows = await db.all('SELECT kind, count(*) AS n, COALESCE(sum(delta), 0) AS sum FROM ledger WHERE user_id > 0 AND created_at > :s GROUP BY kind', { ':s': since });
    const g = {};
    for (const r of rows) { const k = groupOf(r.kind); (g[k] ??= { group: k, sum: 0, n: 0, kinds: [] }); g[k].sum += r.sum; g[k].n += r.n; g[k].kinds.push({ kind: r.kind, sum: r.sum, n: r.n }); }
    const list = Object.values(g).sort((a, b) => b.sum - a.sum);
    const created = list.filter((x) => x.sum > 0).reduce((s, x) => s + x.sum, 0), removed = -list.filter((x) => x.sum < 0).reduce((s, x) => s + x.sum, 0);
    return { created, removed, net: created - removed, groups: list };
  };
  const active7 = (await db.get('SELECT count(DISTINCT user_id) AS n FROM ledger WHERE user_id > 0 AND created_at > :t', { ':t': t - 7 * 86400 })).n;
  const garage = await db.get("SELECT count(*) AS cars, COALESCE(sum(c.price), 0) AS value, COALESCE(avg(c.price), 0) AS avg FROM user_cars uc JOIN cars c ON c.id = uc.car_id WHERE uc.status = 'owned' AND uc.user_id > 0");
  const auctions = await db.get("SELECT count(*) AS n, COALESCE(avg(current_bid), 0) AS avg, COALESCE(sum(current_bid), 0) AS sum FROM auctions WHERE status = 'won' AND ended_at > :t", { ':t': t - 7 * 86400 });
  const d1 = await period(t - 86400), d7 = await period(t - 7 * 86400), all = await period(0);
  const top = await db.all('SELECT id, username, first_name, balance FROM users WHERE id > 0 ORDER BY balance DESC LIMIT 5');
  return {
    now: t,
    supply: { players: users.n, total: users.total, avg: Math.round(users.avg), median: await at(0.5), p90: await at(0.9), active7 },
    garage: { cars: garage.cars, value: garage.value, avg: Math.round(garage.avg) },
    auctions7: { n: auctions.n, avg: Math.round(auctions.avg), sum: auctions.sum },
    // скорость накопления: прирост денег за неделю на активного игрока в день
    per_player_day: active7 ? Math.round(d7.net / active7 / 7) : 0,
    day: d1, week: d7, all, top,
  };
}
