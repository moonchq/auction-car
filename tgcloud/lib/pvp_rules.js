// lib/pvp_rules.js — числа PvP по утверждённому плану v3: навык (опыт + покупка опыта за $), ELO, окно подбора.
// Чистые функции без базы: их же повторяют триггеры (цены опыта — таблица pvp_xp_prices).

// ---------- навык: один уровень 0…30 из суммы заработанного и купленного опыта
export const SKILL_MAX = 30;
export const xpForLevel = (L) => 50 * L * L;                 // 30 уровень — 45 000 опыта
export const levelOf = (xp) => Math.min(SKILL_MAX, Math.floor(Math.sqrt(Math.max(0, xp) / 50)));
export const XP = { win: 40, loss: 15, close: 5, dnf: 5, dailyRaces: 40, pairRaces: 10 };
// опыт за гонку: победа 40, поражение 15, близкий финиш (< 0,5 с) +5, сход 5
export const raceXp = ({ won, dnf, close }) => (dnf ? XP.dnf : (won ? XP.win : XP.loss) + (close ? XP.close : 0));
// цена опыта (миграция 80): 1 единица опыта = $1 на любом уровне — уровень стоит столько $, сколько опыта в нём
// (1 → 2 уровень: 150 опыта = $150; весь путь до 30 уровня — $45 000). В тысячных доллара, как в базе (pvp_xp_levels).
export const XP_UNIT_MILLI = 1000;
export const xpUnitMilli = () => XP_UNIT_MILLI;
export const xpUnitPrice = (L) => xpUnitMilli(L) / 1000;
// накопленная цена (тысячные $) первых x единиц опыта — то же, что таблица pvp_xp_levels в базе
export function xpCumMilli(x) {
  let c = 0;
  for (let L = 0; L < SKILL_MAX; L++) { const a = xpForLevel(L), b = xpForLevel(L + 1); if (x <= a) break; c += (Math.min(x, b) - a) * xpUnitMilli(L); }
  return c;
}
// стоимость покупки n опыта при текущей сумме опыта total (заработанный + купленный), целые $ с округлением вверх
export function xpCost(total, n) {
  const bought = Math.max(0, Math.min(n, xpForLevel(SKILL_MAX) - total));
  return { cost: Math.ceil((xpCumMilli(total + bought) - xpCumMilli(total)) / 1000), bought };
}
// сколько опыта можно купить: до 30 уровня (с миграции 80 без условия «купленного не больше заработанного»)
export const xpBuyable = (total) => Math.max(0, xpForLevel(SKILL_MAX) - total);

// ---------- ELO: старт 1000; K плавно 40 → 24 за первые 15 рейтинговых гонок; без множителей
export const ELO_START = 1000, ELO_MIN = 100;
export const expected = (ra, rb) => 1 / (1 + 10 ** ((rb - ra) / 400));
export const kFactor = (games) => 40 - (16 * Math.min(Math.max(0, games), 15)) / 15;
// s: 1 победа, 0 поражение, 0,5 ничья (сошли оба)
export const eloDelta = (ra, rb, s, games) => Math.round(kFactor(games) * (s - expected(ra, rb)));
export const ELO_PAIR_DAY = 10; // с одним соперником — до 10 гонок ELO за 24 ч (миграция 84)

// ---------- подбор: окно по времени ожидания (с), не больше ±300; после 120 с — фоновый поиск до 15 мин
export const WINDOW = [[0, 50], [10, 100], [20, 150], [40, 200], [60, 250], [90, 300]];
export const windowAt = (waitS) => { let w = WINDOW[0][1]; for (const [t, v] of WINDOW) if (waitS >= t) w = v; return w; };
export const ACTIVE_SEARCH_S = 120, BACKGROUND_S = 900, CONFIRM_S = 60, PICK_S = 20;
// рейтинг подбора на ставки: max(ELO, лучший ELO за 14 суток − 50); только режим со ставкой
export const PEAK_WINDOW_S = 14 * 86400, PEAK_MARGIN = 50;
export const stakeRating = (elo, peak14) => Math.max(elo, (peak14 ?? elo) - PEAK_MARGIN);
// класс подбора (миграция 81): соперник онлайн — только из своего класса; класс — по самой редкой машине в гараже,
// в гонке участвуют машины не выше класса матча. 1 — обычные, 2 — редкие и эпические, 3 — легендарные и мистические
export const classOf = (rarity) => (rarity === 'common' ? 1 : rarity === 'rare' || rarity === 'epic' ? 2 : 3);
export const CLASS_SQL = (r) => `CASE ${r} WHEN 'common' THEN 1 WHEN 'rare' THEN 2 WHEN 'epic' THEN 2 ELSE 3 END`;
export const STAKE_PAIR_DAY = 10; // не больше 10 начавшихся гонок на ставки одной пары за скользящие 24 ч (миграция 84)
// ставки — фиксированные ступени (равные ставки: соперник подбирается с той же ступенью); те же — в вызове друга
export const STAKE_TIERS = [5000, 20000, 50000, 100000];
export const MISS_LIMIT = 3, MISS_LOCK_S = 600; // 3 неподтверждённых матча подряд — поиск на паузе 10 мин
export const SEEN_S = 10;                       // игрок «в приложении», если опрашивал поиск не дольше 10 с назад
export const CHALLENGE_S = 3600;                // ссылка-вызов другу действует 1 час
// отметка «подозрительная серия поражений» (правило 1): 7+ поражений из последних 10, из них 5+ на машине,
// которая на этой трассе слабее лучшей машины игрока на 8+ пунктов, и ELO упал на 150+ от максимума последних 30 гонок
export const FLAG_LOSS = { version: 1, last: 10, losses: 7, weak: 5, gap: 8, drop: 150, eloWindow: 30 };
// сигналы только для отчёта: частые встречи пары (4+ за 7 дней, 80%+ побед одной стороны) и односторонний поток денег
export const FLAG_PAIR = { version: 1, days: 7, meets: 4, share: 0.8 };

// выигрыш по ставке для стороны side (0 — a, 1 — b): банк минус комиссия этого игрока (VIP 5%, без VIP 10%; до миграции 84 — fee_bps)
export const potFor = (m, side) => (m.stake ? Math.floor((m.stake * 2 * (10000 - (m[side ? 'fee_b' : 'fee_a'] ?? m.fee_bps))) / 10000) : 0);
