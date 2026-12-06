// lib/progress.js — прогрессия игрока: уровень, опыт, достижения, коллекция, история.
// Опыт считается из уже записанных действий (ставки, победы, контейнеры, гонки, тюнинг, апгрейды) —
// поэтому он одинаков для бота и Mini App, не требует новых начислений и не создаёт денег:
// достижения дают значок и опыт, но не валюту (защита от инфляции).

// опыт за действие
export const XP_RULES = { bid: 2, win: 60, open: 25, car: 10, race: 15, race_win: 25, tune: 12, upgrade: 10, sale: 5 };
// уровень: на уровень n нужно 120 × n^1,5 опыта сверх предыдущего
export function levelOf(xp) {
  let lvl = 1, need = 120, base = 0;
  while (xp >= base + need && lvl < 200) { base += need; lvl++; need = Math.round(120 * lvl ** 1.5); }
  return { level: lvl, xp, from: base, to: base + need, into: xp - base, need };
}

// [id, название, описание, значок, статистика, пороги (бронза/серебро/золото)]
export const ACHIEVEMENTS = [
  ['bidder', 'Торговец', 'Сделайте ставки на аукционе', '🔨', 'bids', [10, 100, 1000]],
  ['winner', 'Победитель торгов', 'Выиграйте контейнеры', '🏆', 'wins', [1, 25, 250]],
  ['opener', 'Распаковщик', 'Откройте контейнеры', '📦', 'opens', [1, 20, 200]],
  ['collector', 'Коллекционер', 'Соберите разные модели машин', '🗂️', 'unique', [10, 60, 200]],
  ['racer', 'Гонщик', 'Проведите заезды', '🏁', 'races', [5, 50, 500]],
  ['champion', 'Чемпион', 'Выиграйте заезды', '🥇', 'race_wins', [3, 30, 300]],
  ['tuner', 'Тюнер', 'Купите уровни тюнинга', '🔧', 'tunes', [1, 20, 120]],
  ['maxed', 'Предел', 'Доведите узел тюнинга до 5 уровня', '⚙️', 'maxed', [1, 8, 40]],
  ['gambler', 'Апгрейдер', 'Сделайте апгрейды', '✨', 'upgrades', [1, 20, 200]],
  ['lucky', 'Везунчик', 'Выиграйте апгрейд с шансом меньше 20%', '🍀', 'lucky', [1, 5, 25]],
  ['rare', 'Редкая находка', 'Получите эпическую машину или выше', '💎', 'epics', [1, 10, 50]],
  ['legend', 'Легенда', 'Получите легендарную или мистическую машину', '👑', 'legends', [1, 3, 10]],
  ['trader', 'Перекупщик', 'Продайте машины', '💸', 'sales', [5, 50, 500]],
  ['storm', 'Всепогодный', 'Выиграйте заезд в ливень, снег или гололёд', '⛈️', 'bad_wins', [1, 10, 50]],
];

export async function playerStats(db, uid) {
  const u = await db.get('SELECT * FROM users WHERE id = :u', { ':u': uid });
  if (!u) return null;
  const one = async (q) => (await db.get(q, { ':u': uid }))?.n ?? 0;
  const races = await db.all(`SELECT track, seed, winner_id FROM races WHERE status = 'done' AND (host_id = :u OR guest_id = :u)`, { ':u': uid });
  const bad = new Set(['storm', 'snow', 'ice']);
  // погода зашита в seed заезда (lib/drive.js): бит 31 — заезд 2.0, биты 26–28 — погода
  const wOf = (seed) => { const s = seed >>> 0; return s >= 0x80000000 ? ['sun', 'rain', 'storm', 'fog', 'snow', 'ice', 'wind'][(s >>> 26) & 7] : 'sun'; };
  return {
    user: u,
    bids: u.bids_made, wins: u.wins, opens: u.containers_opened, sales: u.cars_sold, cars: u.cars_obtained,
    unique: await one(`SELECT count(DISTINCT car_id) AS n FROM user_cars WHERE user_id = :u`),
    races: races.length, race_wins: races.filter((r) => r.winner_id === uid).length,
    bad_wins: races.filter((r) => r.winner_id === uid && bad.has(wOf(r.seed))).length,
    tunes: await one('SELECT count(*) AS n FROM tuning_buys WHERE user_id = :u'),
    maxed: await one(`SELECT count(*) AS n FROM car_tuning t JOIN user_cars uc ON uc.id = t.user_car_id WHERE uc.user_id = :u AND t.level >= 5`),
    upgrades: await one('SELECT count(*) AS n FROM upgrades WHERE user_id = :u'),
    lucky: await one('SELECT count(*) AS n FROM upgrades WHERE user_id = :u AND won = 1 AND chance_ppm < 200000'),
    epics: await one(`SELECT count(*) AS n FROM user_cars uc JOIN cars c ON c.id = uc.car_id WHERE uc.user_id = :u AND c.rarity IN ('epic', 'mythic', 'mystic')`),
    legends: await one(`SELECT count(*) AS n FROM user_cars uc JOIN cars c ON c.id = uc.car_id WHERE uc.user_id = :u AND c.rarity IN ('mythic', 'mystic')`),
  };
}

export function xpOf(s) {
  const R = XP_RULES;
  return s.bids * R.bid + s.wins * R.win + s.opens * R.open + s.cars * R.car + s.races * R.race + s.race_wins * R.race_win
    + s.tunes * R.tune + s.upgrades * R.upgrade + s.sales * R.sale + achievementsOf(s).reduce((t, a) => t + a.xp, 0);
}
// достижение: ступень 0–3 по порогам; каждая ступень — опыт (100 / 300 / 900)
export function achievementsOf(s) {
  return ACHIEVEMENTS.map(([id, name, desc, icon, key, goals]) => {
    const v = s[key] ?? 0, tier = goals.filter((g) => v >= g).length;
    return { id, name, desc, icon, value: v, tier, goals, next: goals[tier] ?? null, xp: [0, 100, 400, 1300][tier] };
  });
}

export async function progressView(db, uid, { full = true } = {}) {
  const s = await playerStats(db, uid);
  if (!s) return null;
  const lv = levelOf(xpOf(s));
  if (!full) return { ...lv };
  const total = (await db.get('SELECT count(*) AS n FROM cars WHERE is_active = 1')).n;
  // коллекция по контейнерам: два простых списка и подсчёт здесь — соединение таблиц друг с другом
  // упиралось в лимит прочитанных строк платформы
  const mine = new Set((await db.all('SELECT DISTINCT car_id FROM user_cars WHERE user_id = :u', { ':u': uid })).map((r) => r.car_id));
  const pool = await db.all(`SELECT ct.id, ct.name, ct.emoji, cc.car_id FROM containers ct
    JOIN container_cars cc ON cc.container_id = ct.id JOIN cars c ON c.id = cc.car_id
    WHERE ct.is_enabled = 1 AND c.is_active = 1 ORDER BY ct.id`);
  const byId = new Map();
  for (const r of pool) {
    const x = byId.get(r.id) ?? { id: r.id, name: r.name, emoji: r.emoji, cars: new Set() };
    x.cars.add(r.car_id); byId.set(r.id, x);
  }
  const byContainer = [...byId.values()].map(({ cars, ...x }) => ({ ...x, total: cars.size, got: [...cars].filter((c) => mine.has(c)).length }));
  const auctions = await db.all(`SELECT a.id, a.current_bid, a.ended_at, c.name AS car, c.rarity, ct.name AS container FROM auctions a
    LEFT JOIN cars c ON c.id = a.car_id LEFT JOIN containers ct ON ct.id = a.container_id
    WHERE a.leader_id = :u AND a.status = 'won' ORDER BY a.id DESC LIMIT 10`, { ':u': uid });
  return {
    ...lv, achievements: achievementsOf(s), stats: { bids: s.bids, wins: s.wins, opens: s.opens, races: s.races, race_wins: s.race_wins, tunes: s.tunes, upgrades: s.upgrades, sales: s.sales },
    collection: { got: s.unique, total, by_container: byContainer }, auctions,
  };
}
