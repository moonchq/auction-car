// lib/pvp.js — PvP 1 на 1 (утверждённый план v3): поиск по ELO, подтверждение из фона, выбор машин, гонка на сервере,
// итог (ставки, ELO, опыт), вызовы друзей, покупка опыта, отметки антиабуза и отчёт администратора.
//
// Деньги, лимиты пары, ELO и опыт проверяют триггеры базы (миграции 71, 73) — здесь только решения «что сделать»:
//   очередь → матч (picking, или confirm, если кто-то ищет из фона) → выбор машин (20 с, иначе лучшая под трассу и погоду)
//   → старт (машины, сила и зерно зафиксированы, слоты пары заняты) → итог сразу же, тем же вызовом.
// Матч, оставшийся в started после сбоя, досчитывается при следующем обращении из сохранённых машин и зерна — итог тот же,
// выплата одна (журнал денег не принимает вторую проводку с тем же op).
import { NOW } from './sql.js';
import { GameError, toGameError, getUser } from './engine.js';
import { applyTune } from './tune.js';
import * as R from './pvp_race.js';
import * as U from './pvp_rules.js';
import { friendsView } from './engine3.js';

async function exec(db, q, p) { try { return await db.run(q, p); } catch (e) { throw toGameError(e) ?? e; } }
const now = async (db) => (await db.get('SELECT now FROM v_now')).now;
const rnd32 = () => Math.floor(Math.random() * 0x7fffffff);
const intOf = (v) => { const n = Math.floor(Number(v)); return Number.isSafeInteger(n) ? n : null; };

// ---------- профиль, навык, рейтинг подбора на ставки
export async function profile(db, uid) {
  await db.run(`INSERT OR IGNORE INTO pvp_profile (user_id, created_at) VALUES (:u, ${NOW})`, { ':u': uid });
  const p = await db.get('SELECT * FROM pvp_profile WHERE user_id = :u', { ':u': uid });
  // купленный опыт: xp_paid — до миграции 80 (не больше заработанного), xp_bought — после (до 30 уровня); xp_bp — награды Battle Pass
  const xp = p.xp_earned + p.xp_paid + (p.xp_bought ?? 0) + (p.xp_bp ?? 0), level = U.levelOf(xp);
  return { ...p, xp, bought: p.xp_paid + (p.xp_bought ?? 0), level, next: level < U.SKILL_MAX ? U.xpForLevel(level + 1) : null, from: U.xpForLevel(level), buyable: U.xpBuyable(xp) };
}
// лучший ELO за 14 суток — из неизменяемого журнала (значения до и после каждой рейтинговой гонки в окне)
export async function peak14(db, uid) {
  const r = await db.get(`SELECT max(max(elo_before, elo_after)) AS p FROM pvp_elo_log WHERE user_id = :u AND created_at > ${NOW} - ${U.PEAK_WINDOW_S}`, { ':u': uid });
  return r?.p ?? null;
}
export async function ratingFor(db, uid, mode) {
  const p = await profile(db, uid);
  return mode === 'stake' ? U.stakeRating(p.elo, await peak14(db, uid)) : p.elo;
}
// открытая отметка (или «оставить») — ставки закрыты до решения администратора
async function review(db, uid) {
  return db.get("SELECT id, status, created_at FROM pvp_flags WHERE user_id = :u AND status IN ('open', 'upheld') ORDER BY id DESC LIMIT 1", { ':u': uid });
}

// ---------- гараж игрока с тюнингом и силой на трассе
async function garage(db, uid) {
  const cars = await db.all(
    `SELECT uc.id AS user_car_id, c.* FROM user_cars uc JOIN cars c ON c.id = uc.car_id WHERE uc.user_id = :u AND uc.status = 'owned'`, { ':u': uid });
  if (!cars.length) return [];
  const tunes = await db.all(
    `SELECT t.user_car_id, t.part, t.level FROM car_tuning t JOIN user_cars uc ON uc.id = t.user_car_id WHERE uc.user_id = :u AND uc.status = 'owned'`, { ':u': uid });
  const by = new Map();
  for (const t of tunes) { if (!by.has(t.user_car_id)) by.set(t.user_car_id, {}); by.get(t.user_car_id)[t.part] = t.level; }
  return cars.map((c) => applyTune(c, by.get(c.user_car_id) ?? {}));
}
const pts10 = (car, track, weather) => Math.round(R.points(car, track, weather) * 10);
// снимок машины для гонки: только то, что нужно модели и показу (без служебных полей)
const SNAP = ['user_car_id', 'id', 'code', 'name', 'rarity', 'color', 'body', 'country', 'price', 'max_speed', 'accel_x100', 'power', 'handling', 'reliability',
  'tireK', 'brakeK', 'aeroAdd', 'massK', 'power0', 'tune'];
const snap = (c) => Object.fromEntries(SNAP.filter((k) => c[k] !== undefined).map((k) => [k, c[k]]));

// класс игрока для подбора — по самой редкой машине в гараже (1 — обычные, 2 — редкие и эпические, 3 — легендарные и мистические)
export async function garageClass(db, uid) {
  const r = await db.get(`SELECT max(${U.CLASS_SQL('c.rarity')}) AS k FROM user_cars uc JOIN cars c ON c.id = uc.car_id WHERE uc.user_id = :u AND uc.status = 'owned'`, { ':u': uid });
  return r?.k ?? 1;
}
const inClass = (cls) => (c) => cls == null || U.classOf(c.rarity) <= cls;

// машины для выбора: только не выше класса матча; сила на трассе и в погоде матча, лучшие сверху
export async function carsFor(db, uid, track, weather, cls = null) {
  return (await garage(db, uid)).filter(inClass(cls)).map((c) => ({ ...snap(c), pts: pts10(c, track, weather) / 10 })).sort((a, b) => b.pts - a.pts);
}

// ---------- очередь
export async function join(db, uid, { mode, stake = 0 }) {
  if (!['free', 'stake'].includes(mode)) throw new GameError('BAD_INPUT');
  const s = mode === 'stake' ? intOf(stake) : 0;
  if (mode === 'stake' && !U.STAKE_TIERS.includes(s)) throw new GameError('BAD_STAKE');
  const p = await profile(db, uid);
  const t = await now(db);
  if (p.lock_until > t) throw new GameError('PVP_SEARCH_LOCKED');
  if (await db.get('SELECT 1 AS x FROM pvp_busy WHERE user_id = :u', { ':u': uid })) throw new GameError('PVP_BUSY');
  if (!(await db.get("SELECT 1 AS x FROM user_cars WHERE user_id = :u AND status = 'owned' LIMIT 1", { ':u': uid }))) throw new GameError('NO_CARS');
  if (mode === 'stake' && (await getUser(db, uid)).balance < s) throw new GameError('INSUFFICIENT_FUNDS');
  const rating = await ratingFor(db, uid, mode);
  const cls = await garageClass(db, uid);
  // повторный поиск заменяет старую заявку; лимиты пары и ELO от этого не зависят (они в слотах пары)
  await exec(db, 'DELETE FROM pvp_queue WHERE user_id = :u', { ':u': uid });
  await exec(db, `INSERT INTO pvp_queue (user_id, mode, stake, rating, cls, started_at, seen_at, background) VALUES (:u, :m, :s, :r, :c, ${NOW}, ${NOW}, 0)`,
    { ':u': uid, ':m': mode, ':s': s, ':r': rating, ':c': cls });
  await matchQueue(db);
  return state(db, uid);
}
export async function leave(db, uid) {
  await db.run('DELETE FROM pvp_queue WHERE user_id = :u', { ':u': uid });
  return state(db, uid);
}

// подбор по всей очереди: окно растёт со временем ожидания (±50 … ±300), пара — с наименьшей разницей рейтинга
export async function matchQueue(db) {
  const t = await now(db);
  const rows = await db.all('SELECT * FROM pvp_queue ORDER BY started_at, user_id');
  if (!rows.length) return 0;
  const used = new Set(); let made = 0;
  for (const q of rows) {
    const wait = t - q.started_at;
    // активный поиск 2 мин, дальше — фоновый до 15 мин; закрыл приложение — тоже фон
    const bg = wait >= U.ACTIVE_SEARCH_S || t - q.seen_at > U.SEEN_S ? 1 : 0;
    if (bg !== q.background) { await db.run('UPDATE pvp_queue SET background = :b WHERE user_id = :u', { ':b': bg, ':u': q.user_id }); q.background = bg; }
    if (wait > U.BACKGROUND_S) {
      const r = await db.run('DELETE FROM pvp_queue WHERE user_id = :u AND started_at = :s', { ':u': q.user_id, ':s': q.started_at });
      if (r.rowsAffected) await db.run(`INSERT INTO outbox (chat_id, kind, ref, created_at) VALUES (:u, 'pvp_nomatch', NULL, ${NOW})`, { ':u': q.user_id });
      used.add(q.user_id);
    }
  }
  for (const q of rows) {
    if (used.has(q.user_id)) continue;
    const wq = U.windowAt(t - q.started_at);
    const cands = rows.filter((v) => v.user_id !== q.user_id && !used.has(v.user_id) && v.mode === q.mode && v.stake === q.stake && v.cls === q.cls
      && t - v.started_at <= U.BACKGROUND_S && Math.abs(v.rating - q.rating) <= Math.max(wq, U.windowAt(t - v.started_at)))
      .sort((x, y) => Math.abs(x.rating - q.rating) - Math.abs(y.rating - q.rating) || x.started_at - y.started_at);
    for (const v of cands) {
      const lo = Math.min(q.user_id, v.user_id), hi = Math.max(q.user_id, v.user_id);
      // лимит пары на ставки исчерпан — эту пару не сводим (старт всё равно не прошёл бы)
      if (q.mode === 'stake') {
        const busy = await db.get(`SELECT count(*) AS n FROM pvp_pair_slots10 WHERE kind = 'stake' AND lo = :lo AND hi = :hi AND started_at > ${NOW} - 86400`, { ':lo': lo, ':hi': hi });
        if (busy.n >= U.STAKE_PAIR_DAY) continue;
      } else {
        // ELO: с одним соперником — до 10 гонок за сутки
        const n = await db.get(`SELECT count(*) AS n FROM pvp_matches WHERE lo = :lo AND hi = :hi AND mode = 'free' AND started_at > ${NOW} - 86400`, { ':lo': lo, ':hi': hi });
        if (n.n >= U.ELO_PAIR_DAY) continue;
      }
      const id = await createMatch(db, { a: q, b: v, mode: q.mode, stake: q.stake, cls: q.cls }).catch(async (e) => {
        const ge = toGameError(e);
        // у кого-то не хватило денег или ставки заморожены — его заявка снимается, остальные ищут дальше
        if (ge && ['INSUFFICIENT_FUNDS', 'STAKE_REVIEW'].includes(ge.code)) {
          for (const x of [q, v]) {
            const u = await getUser(db, x.user_id);
            if ((ge.code === 'INSUFFICIENT_FUNDS' && u.balance < x.stake) || (ge.code === 'STAKE_REVIEW' && await review(db, x.user_id))) {
              await db.run('DELETE FROM pvp_queue WHERE user_id = :u', { ':u': x.user_id }); used.add(x.user_id);
            }
          }
          return null;
        }
        // уже сведён другим запросом (конфликт уникальности); любая другая ошибка схемы не глушится
        if (ge && (ge.code === 'PVP_BUSY' || (ge.code === 'CONSTRAINT' && /UNIQUE/i.test(String(e?.message))))) return null;
        throw e;
      });
      if (id) { used.add(q.user_id); used.add(v.user_id); made++; break; }
      if (used.has(q.user_id)) break;
    }
  }
  return made;
}

const FRIEND_PICK_S = 60;
// вызов друга: без ставки (mode 'friend') или на ставку (mode 'stake', friend = 1) — без ELO и опыта в обоих случаях
const isFriend = (m) => m.mode === 'friend' || m.friend === 1;
// новый матч: трасса и погода случайны и сразу видны обоим; кто искал из фона — подтверждает за 60 с
async function createMatch(db, { a, b, mode, stake, friend = null, cls = null }) {
  const track = R.TRACK_IDS[Math.floor(Math.random() * R.TRACK_IDS.length)];
  const weather = R.pickWeather(Math.random());
  const t = await now(db);
  // вызов друга: вызвавший уже согласился, когда звал, — без подтверждения, сразу выбор машин; он может быть не в игре,
  // поэтому на выбор FRIEND_PICK_S (иначе поедет лучшая под трассу и погоду), уведомление ему — с кнопкой «Открыть гонку»
  const bgA = friend ? 1 : a.background ? 1 : 0, bgB = friend ? 0 : b.background ? 1 : 0;
  const confirm = !friend && (bgA || bgB);
  const r = await exec(db,
    `INSERT INTO pvp_matches (op_id, a, b, lo, hi, mode, stake, sim, fee_bps, fee_a, fee_b, track, weather, seed, status, ok_a, ok_b, bg_a, bg_b, created_at, deadline, friend, cls)
     VALUES (:op, :a, :b, min(:a, :b), max(:a, :b), :m, :s, ${R.SIM_VER}, CASE WHEN :m = 'stake' THEN (SELECT v FROM settings WHERE k = 'race_pvp_fee_bps') ELSE 0 END,
       CASE WHEN :m = 'stake' THEN (SELECT v FROM settings WHERE k = CASE WHEN (SELECT is_vip FROM users WHERE id = :a) = 1 THEN 'pvp_fee_vip_bps' ELSE 'pvp_fee_bps' END) END, CASE WHEN :m = 'stake' THEN (SELECT v FROM settings WHERE k = CASE WHEN (SELECT is_vip FROM users WHERE id = :b) = 1 THEN 'pvp_fee_vip_bps' ELSE 'pvp_fee_bps' END) END,
       :tr, :w, :seed, :st, :oka, :okb, :bga, :bgb, ${NOW}, ${NOW} + :dl, :fr, :cls)`,
    { ':op': `pvp:${Math.min(a.user_id, b.user_id)}:${Math.max(a.user_id, b.user_id)}:${t}:${friend ? 'f' + friend : 'q'}:${rnd32()}`, ':a': a.user_id, ':b': b.user_id, ':m': mode, ':s': stake,
      ':tr': track, ':w': weather, ':seed': rnd32(), ':st': confirm ? 'confirm' : 'picking', ':oka': confirm && bgA ? 0 : 1, ':okb': confirm && bgB ? 0 : 1,
      ':bga': bgA, ':bgb': bgB, ':dl': confirm ? U.CONFIRM_S : friend ? FRIEND_PICK_S : U.PICK_S, ':fr': friend && mode === 'stake' ? 1 : 0, ':cls': friend ? null : cls });
  const id = r.lastInsertRowid;
  for (const [u, bg] of [[a.user_id, bgA], [b.user_id, bgB]]) {
    if (bg) await db.run(`INSERT INTO outbox (chat_id, kind, ref, created_at) VALUES (:u, 'pvp_found', :m, ${NOW})`, { ':u': u, ':m': id });
  }
  return id;
}

const sideOf = (m, uid) => (m.a === uid ? 0 : m.b === uid ? 1 : -1);
async function getMatch(db, id) { return db.get('SELECT * FROM pvp_matches WHERE id = :i', { ':i': id }); }
async function myMatch(db, uid, id) {
  const m = await getMatch(db, intOf(id));
  if (!m || sideOf(m, uid) < 0) throw new GameError('PVP_NOT_FOUND');
  return m;
}

// ---------- подтверждение из фона
export async function confirm(db, uid, id, yes = true) {
  const m = await myMatch(db, uid, id);
  if (m.status !== 'confirm') return matchView(db, uid, m.id);
  const s = sideOf(m, uid) === 0 ? 'a' : 'b';
  if (!yes) {
    await cancel(db, m, 'declined', [uid]);
    return matchView(db, uid, m.id);
  }
  await db.run(`UPDATE pvp_matches SET ok_${s} = 1 WHERE id = :i AND status = 'confirm'`, { ':i': m.id });
  await db.run('UPDATE pvp_profile SET miss_streak = 0 WHERE user_id = :u', { ':u': uid });
  // оба подтвердили — выбор машин, 20 с
  await db.run(`UPDATE pvp_matches SET status = 'picking', deadline = ${NOW} + ${U.PICK_S} WHERE id = :i AND status = 'confirm' AND ok_a = 1 AND ok_b = 1`, { ':i': m.id });
  return matchView(db, uid, m.id);
}

// отмена до старта: ставки возвращаются (триггер); не подтвердившие — в счёт пропусков подряд;
// подтвердивший (поиск из очереди) снова в поиске
async function cancel(db, m, reason, missed = []) {
  const r = await db.run(`UPDATE pvp_matches SET status = 'cancelled', cancel_reason = :r, finished_at = ${NOW} WHERE id = :i AND status IN ('confirm', 'picking')`,
    { ':i': m.id, ':r': reason });
  if (!r.rowsAffected) return false;
  // вызов друга: отказ или молчание друга в счёт пропусков не идёт
  for (const u of isFriend(m) ? [] : missed) {
    await db.run(`UPDATE pvp_profile SET lock_until = CASE WHEN miss_streak + 1 >= ${U.MISS_LIMIT} THEN ${NOW} + ${U.MISS_LOCK_S} ELSE lock_until END,
        miss_streak = CASE WHEN miss_streak + 1 >= ${U.MISS_LIMIT} THEN 0 ELSE miss_streak + 1 END WHERE user_id = :u`, { ':u': u });
  }
  if (!isFriend(m) && ['not_confirmed', 'declined'].includes(reason)) {
    for (const u of [m.a, m.b]) {
      if (missed.includes(u)) continue;
      try {
        await db.run(`INSERT OR IGNORE INTO pvp_queue (user_id, mode, stake, rating, cls, started_at, seen_at, background) VALUES (:u, :m, :s, :r, :c, ${NOW}, ${NOW} - 3600, 1)`,
          { ':u': u, ':m': m.mode, ':s': m.stake, ':r': await ratingFor(db, u, m.mode), ':c': await garageClass(db, u) });
      } catch { /* ставки заморожены или занят — не возвращаем в поиск */ }
    }
  }
  for (const u of [m.a, m.b]) await db.run(`INSERT INTO outbox (chat_id, kind, ref, created_at) SELECT :u, 'pvp_cancel', :m, ${NOW} WHERE :bg = 1`,
    { ':u': u, ':m': m.id, ':bg': (u === m.a ? m.bg_a : m.bg_b) ? 1 : 0 });
  return true;
}

// ---------- выбор машины
export async function pick(db, uid, id, userCarId) {
  const m = await myMatch(db, uid, id);
  if (m.status !== 'picking') throw new GameError('PVP_NOT_PICKING');
  const uc = intOf(userCarId);
  const car = await db.get("SELECT c.rarity FROM user_cars u JOIN cars c ON c.id = u.car_id WHERE u.id = :c AND u.user_id = :u AND u.status = 'owned'", { ':c': uc, ':u': uid });
  if (!car) throw new GameError('CAR_NOT_FOUND');
  if (m.cls != null && U.classOf(car.rarity) > m.cls) throw new GameError('PVP_CLASS');
  const s = sideOf(m, uid) === 0 ? 'a' : 'b';
  await exec(db, `UPDATE pvp_matches SET car_${s} = :c WHERE id = :i AND status = 'picking'`, { ':c': uc, ':i': m.id });
  const m2 = await getMatch(db, m.id);
  if (m2.status === 'picking' && m2.car_a && m2.car_b) await startMatch(db, m2);
  return matchView(db, uid, m.id);
}

// старт: невыбранная (или уже проданная) машина заменяется лучшей под трассу и погоду (не выше класса матча);
// фиксируются машины, сила, навык, ELO
async function startMatch(db, m) {
  const sides = [];
  for (const [u, chosen] of [[m.a, m.car_a], [m.b, m.car_b]]) {
    const g = (await garage(db, u)).filter(inClass(m.cls)).map((c) => ({ c, p: pts10(c, m.track, m.weather) }));
    if (!g.length) { await cancel(db, m, 'no_car'); return null; }
    const best = g.reduce((x, y) => (y.p > x.p ? y : x));
    const pick = g.find((x) => x.c.user_car_id === chosen) ?? best;
    const p = await profile(db, u);
    sides.push({ car: pick.c, pts: pick.p, best: best.p, bestCar: best.c.id, level: p.level });
  }
  const [A, B] = sides;
  const run = (ranked) => exec(db,
    `UPDATE pvp_matches SET status = 'started', car_a = :ca, car_b = :cb, snap_a = :sa, snap_b = :sb, pts_a = :pa, pts_b = :pb, best_a = :ba, best_b = :bb,
       best_car_a = :bca, best_car_b = :bcb, level_a = :la, level_b = :lb, ranked = :r, elo_a = (SELECT elo FROM pvp_profile WHERE user_id = :a), elo_b = (SELECT elo FROM pvp_profile WHERE user_id = :b),
       started_at = ${NOW} WHERE id = :i AND status = 'picking'`,
    { ':i': m.id, ':a': m.a, ':b': m.b, ':ca': A.car.user_car_id, ':cb': B.car.user_car_id, ':sa': JSON.stringify(snap(A.car)), ':sb': JSON.stringify(snap(B.car)),
      ':pa': A.pts, ':pb': B.pts, ':ba': A.best, ':bb': B.best, ':bca': A.bestCar, ':bcb': B.bestCar, ':la': A.level, ':lb': B.level, ':r': ranked });
  try {
    // ELO меняет только режим ELO (поиск онлайн без ставки); ставки и вызовы друзей — без ELO (миграция 81)
    try { await run(isFriend(m) || m.mode === 'stake' ? 0 : 1); } catch (e) {
      // рейтинг меняют только первые 10 рейтинговых гонок пары за 24 ч — дальше гонка идёт без изменения ELO
      if (e.code === 'PVP_RANKED_LIMIT') await run(0); else throw e;
    }
  } catch (e) {
    const code = e.code ?? toGameError(e)?.code;
    if (['PAIR_STAKE_LIMIT', 'STAKE_REVIEW', 'PVP_NO_CAR', 'PVP_CLASS'].includes(code)) { await cancel(db, m, code.toLowerCase()); return null; }
    throw e;
  }
  return finishMatch(db, await getMatch(db, m.id));
}

// итог: гонка пересчитывается из сохранённого (детерминированно), ELO, опыт, выплата — одним UPDATE с триггерами
async function finishMatch(db, m) {
  if (m.status !== 'started') return m;
  const res = raceOf(m);
  const s = res.winner === -1 ? 0.5 : res.winner === 0 ? 1 : 0;
  const pa = await profile(db, m.a), pb = await profile(db, m.b);
  const dA = m.ranked ? U.eloDelta(m.elo_a, m.elo_b, s, pa.ranked) : 0;
  const dB = m.ranked ? U.eloDelta(m.elo_b, m.elo_a, 1 - s, pb.ranked) : 0;
  const xpOf = async (u, side) => {
    if (isFriend(m)) return 0;
    // опыт — за первые 40 гонок в сутки и первые 10 гонок с одним соперником за сутки
    const day = await db.get(`SELECT count(*) AS n FROM pvp_matches WHERE (a = :u OR b = :u) AND status = 'done' AND mode <> 'friend' AND friend = 0 AND finished_at > ${NOW} - 86400`, { ':u': u });
    const pair = await db.get(`SELECT count(*) AS n FROM pvp_matches WHERE lo = :lo AND hi = :hi AND status = 'done' AND mode <> 'friend' AND friend = 0 AND finished_at > ${NOW} - 86400`, { ':lo': m.lo, ':hi': m.hi });
    if (day.n >= U.XP.dailyRaces || pair.n >= U.XP.pairRaces) return 0;
    return U.raceXp({ won: res.winner === side, dnf: res.dnf[side], close: res.close });
  };
  const xa = await xpOf(m.a, 0), xb = await xpOf(m.b, 1);
  const r = await exec(db,
    `UPDATE pvp_matches SET status = 'done', winner = :w, ms_a = :ma, ms_b = :mb, close = :c, d_elo_a = :da, d_elo_b = :db, xp_a = :xa, xp_b = :xb,
       wreck_a = :wa, wreck_b = :wb, finished_at = ${NOW}
     WHERE id = :i AND status = 'started'`,
    { ':i': m.id, ':w': res.winner, ':ma': res.ms[0], ':mb': res.ms[1], ':c': res.close ? 1 : 0, ':da': dA, ':db': dB, ':xa': xa, ':xb': xb,
      ':wa': res.wreck?.[0] ? 1 : 0, ':wb': res.wreck?.[1] ? 1 : 0 });
  if (r.rowsAffected) {
    for (const [u, bg] of [[m.a, m.bg_a], [m.b, m.bg_b]]) {
      if (bg) await db.run(`INSERT INTO outbox (chat_id, kind, ref, created_at) VALUES (:u, 'pvp_done', :m, ${NOW})`, { ':u': u, ':m': m.id });
    }
    if (!isFriend(m)) {
      for (const u of [m.a, m.b]) { try { await checkLossSeries(db, u); } catch (e) { console.warn('pvp flag', String(e?.message ?? e)); } }
      try { await checkPair(db, m); } catch (e) { console.warn('pvp pair', String(e?.message ?? e)); }
    }
  }
  return getMatch(db, m.id);
}
const raceOf = (m) => R.simulate({ track: m.track, weather: m.weather, seed: m.seed, ver: m.sim ?? 1,
  a: { car: JSON.parse(m.snap_a), level: m.level_a }, b: { car: JSON.parse(m.snap_b), level: m.level_b } });

// ---------- ленивое время: сроки подтверждения и выбора, досчёт после сбоя, фоновый подбор, напоминания админам
export async function pvpTick(db, { limit = 10 } = {}) {
  const due = await db.all(`SELECT * FROM pvp_matches WHERE (status IN ('confirm', 'picking') AND deadline <= ${NOW}) OR status = 'started' ORDER BY id LIMIT :n`, { ':n': limit });
  for (const m of due) {
    try {
      if (m.status === 'confirm') await cancel(db, m, 'not_confirmed', [m.ok_a ? null : m.a, m.ok_b ? null : m.b].filter(Boolean));
      else if (m.status === 'picking') await startMatch(db, m);
      else await finishMatch(db, m);
    } catch (e) { console.warn('pvp tick', m.id, String(e?.code ?? e?.message ?? e)); }
  }
  if (await db.get('SELECT 1 AS x FROM pvp_queue LIMIT 1')) await matchQueue(db);
  await remindFlags(db);
}

// лимит пары на ставки (2 начавшиеся гонки за 24 ч) — проверка заранее, чтобы не создавать матч, который отменится на старте
async function pairStakeFull(db, x, y) {
  const r = await db.get(`SELECT count(*) AS n FROM pvp_pair_slots10 WHERE kind = 'stake' AND lo = :lo AND hi = :hi AND started_at > ${NOW} - 86400`,
    { ':lo': Math.min(x, y), ':hi': Math.max(x, y) });
  return r.n >= U.STAKE_PAIR_DAY;
}
// ставка вызова: 0 (просто покататься) или ступень из STAKE_TIERS; деньги и заморозка ставок проверяются заранее,
// списываются — только при начале матча (триггеры pvp_matches), как у ставок из поиска
async function stakeFor(db, uid, stake) {
  const s = intOf(stake ?? 0) ?? -1;
  if (s === 0) return 0;
  if (!U.STAKE_TIERS.includes(s)) throw new GameError('BAD_STAKE');
  if (await review(db, uid)) throw new GameError('STAKE_REVIEW');
  if ((await getUser(db, uid)).balance < s) throw new GameError('INSUFFICIENT_FUNDS');
  return s;
}

// ---------- вызов друга по ссылке: без ELO и опыта; без ставки или на ставку из ступеней
export async function challengeCreate(db, uid, to = null, stake = 0) {
  if (await db.get('SELECT 1 AS x FROM pvp_busy WHERE user_id = :u', { ':u': uid })) throw new GameError('PVP_BUSY');
  const s = await stakeFor(db, uid, stake);
  if (s && to && await pairStakeFull(db, uid, to)) throw new GameError('PAIR_STAKE_LIMIT');
  await db.run(`UPDATE pvp_challenges SET status = 'cancelled' WHERE from_id = :u AND status = 'open'`, { ':u': uid });
  const code = Array.from({ length: 10 }, () => 'abcdefghijkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 32)]).join('');
  const r = await exec(db, `INSERT INTO pvp_challenges (code, from_id, to_id, stake, created_at, expires_at) VALUES (:c, :u, :to, :s, ${NOW}, ${NOW} + ${U.CHALLENGE_S})`,
    { ':c': code, ':u': uid, ':to': to, ':s': s });
  return { code, stake: s, expires_in: U.CHALLENGE_S, id: r.lastInsertRowid };
}
// вызов друга из списка в Mini App: тот же вызов (без ELO и опыта, ставка по желанию), но принять может только он;
// звать можно тех, кто в списке быстрого выбора (друзья, рефералы, недавние сделки и гонки) — не случайных игроков
export async function challengeFriend(db, uid, toId, stake = 0) {
  const to = intOf(toId);
  if (!to) throw new GameError('BAD_INPUT');
  if (to === uid) throw new GameError('SELF_RACE');
  if (!(await friendsView(db, uid)).pick.some((f) => f.id === to)) throw new GameError('PVP_NOT_FRIEND');
  const c = await challengeCreate(db, uid, to, stake);
  await db.run(`INSERT INTO outbox (chat_id, kind, ref, created_at) VALUES (:u, 'pvp_invite', :c, ${NOW})`, { ':u': to, ':c': c.id });
  return c;
}
// входящие вызовы игроку (из списка друзей) — показываются в разделе «Гонки»
async function invitesFor(db, uid) {
  return db.all(`SELECT c.code, c.stake, c.expires_at - ${NOW} AS expires_in, u.id, u.username, u.first_name, u.photo_url, u.is_vip, u.profile_frame
    FROM pvp_challenges c JOIN users u ON u.id = c.from_id WHERE c.to_id = :u AND c.status = 'open' AND c.expires_at > ${NOW} ORDER BY c.id DESC LIMIT 5`, { ':u': uid });
}
export async function challengeCancel(db, uid) {
  await db.run(`UPDATE pvp_challenges SET status = 'cancelled' WHERE from_id = :u AND status = 'open'`, { ':u': uid });
  return { ok: true };
}
// отклонить входящий вызов друга
export async function challengeDecline(db, uid, code) {
  await db.run(`UPDATE pvp_challenges SET status = 'cancelled' WHERE code = :c AND to_id = :u AND status = 'open'`, { ':c': String(code ?? '').slice(0, 32), ':u': uid });
  return { ok: true };
}
export async function challengeAccept(db, uid, code) {
  const ch = await db.get('SELECT * FROM pvp_challenges WHERE code = :c', { ':c': String(code ?? '').slice(0, 32) });
  if (!ch) throw new GameError('PVP_CHALLENGE_NOT_FOUND');
  if (ch.from_id === uid) throw new GameError('SELF_RACE');
  const t = await now(db);
  if (ch.status !== 'open' || ch.expires_at <= t) throw new GameError('PVP_CHALLENGE_CLOSED');
  if (ch.to_id != null && ch.to_id !== uid) throw new GameError('PVP_CHALLENGE_NOT_FOUND'); // открытый вызов другому игроку
  for (const u of [uid, ch.from_id]) if (!(await db.get("SELECT 1 AS x FROM user_cars WHERE user_id = :u AND status = 'owned' LIMIT 1", { ':u': u }))) throw new GameError('NO_CARS');
  // на ставку: у принявшего хватает денег и ставки не заморожены; у вызвавшего — тоже (иначе понятная ошибка, а не отмена)
  if (ch.stake > 0) {
    await stakeFor(db, uid, ch.stake);
    if (await review(db, ch.from_id) || (await getUser(db, ch.from_id)).balance < ch.stake) throw new GameError('PVP_CHALLENGER_STAKE');
    if (await pairStakeFull(db, uid, ch.from_id)) throw new GameError('PAIR_STAKE_LIMIT');
  }
  const r = await db.run(`UPDATE pvp_challenges SET status = 'accepted', to_id = :u WHERE id = :i AND status = 'open'`, { ':u': uid, ':i': ch.id });
  if (!r.rowsAffected) throw new GameError('PVP_CHALLENGE_CLOSED');
  let id;
  try {
    id = await createMatch(db, { a: { user_id: ch.from_id }, b: { user_id: uid }, mode: ch.stake > 0 ? 'stake' : 'friend', stake: ch.stake, friend: ch.id });
  } catch (e) {
    await db.run(`UPDATE pvp_challenges SET status = 'open', to_id = :to WHERE id = :i AND status = 'accepted' AND match_id IS NULL`, { ':i': ch.id, ':to': ch.to_id });
    throw toGameError(e) ?? e;
  }
  await db.run('UPDATE pvp_challenges SET match_id = :m WHERE id = :i', { ':m': id, ':i': ch.id });
  return matchView(db, uid, id);
}

// ---------- покупка опыта за $: $1 за единицу, до 30 уровня (деньги сгорают)
export async function buyXp(db, uid, amount) {
  const n = intOf(amount);
  if (!n || n <= 0) throw new GameError('BAD_AMOUNT');
  const p = await profile(db, uid);
  if (n > p.buyable) throw new GameError('XP_LIMIT');
  const { cost } = U.xpCost(p.xp, n);
  await exec(db, `INSERT INTO pvp_xp_buys (user_id, total_before, amount, price, created_at) VALUES (:u, :t, :n, :p, ${NOW})`, { ':u': uid, ':t': p.xp, ':n': n, ':p': cost });
  return { bought: n, price: cost, profile: await profile(db, uid) };
}
export const xpQuote = async (db, uid, amount) => {
  const p = await profile(db, uid); const n = Math.max(0, Math.min(intOf(amount) ?? 0, p.buyable));
  return { amount: n, price: U.xpCost(p.xp, n).cost, buyable: p.buyable };
};

// ---------- отметки антиабуза
// правило 1 (блокирует только ставки): подозрительная серия поражений. Гонки до прошлой отметки не учитываются —
// после снятия отметки повторно по тем же гонкам она не ставится.
export async function checkLossSeries(db, uid) {
  const F = U.FLAG_LOSS;
  const prev = await db.get("SELECT max(last_match_id) AS m FROM pvp_flags WHERE user_id = :u AND rule = 'loss_series'", { ':u': uid });
  const races = await db.all(
    `SELECT * FROM pvp_matches WHERE (a = :u OR b = :u) AND status = 'done' AND mode IN ('free', 'stake') AND id > :p ORDER BY id DESC LIMIT ${F.last}`,
    { ':u': uid, ':p': prev?.m ?? 0 });
  if (races.length < F.last) return null;
  const mine = races.map((m) => { const s = sideOf(m, uid); return { m, s, lost: m.winner === 1 - s, gap: ((s ? m.best_b : m.best_a) - (s ? m.pts_b : m.pts_a)) / 10 }; });
  const losses = mine.filter((x) => x.lost), weak = losses.filter((x) => x.gap >= F.gap);
  if (losses.length < F.losses || weak.length < F.weak) return null;
  const elo = (await profile(db, uid)).elo;
  const hist = await db.all(`SELECT elo_before, elo_after FROM pvp_elo_log WHERE user_id = :u ORDER BY created_at DESC, match_id DESC LIMIT ${F.eloWindow}`, { ':u': uid });
  const max30 = Math.max(elo, ...hist.flatMap((h) => [h.elo_before, h.elo_after]));
  if (max30 - elo < F.drop) return null;
  const last = races[0].id;
  const r = await db.run(
    `INSERT OR IGNORE INTO pvp_flags (user_id, rule, rule_version, blocks_stakes, params, signal, elo_from, elo_to, last_match_id, status, created_at, reminded_at)
     VALUES (:u, 'loss_series', :v, 1, :pa, :sg, :ef, :et, :l, 'open', ${NOW}, ${NOW})`,
    { ':u': uid, ':v': F.version, ':pa': JSON.stringify(F), ':sg': JSON.stringify({ races: races.length, losses: losses.length, weak: weak.length, elo_max: max30, elo_now: elo, drop: max30 - elo }),
      ':ef': max30, ':et': elo, ':l': last });
  if (!r.rowsAffected) return null;
  const flagId = r.lastInsertRowid;
  for (const x of mine) {
    const m = x.m, opp = x.s ? m.a : m.b, carId = JSON.parse((x.s ? m.snap_b : m.snap_a) || '{}').id ?? null;
    const log = await db.get('SELECT elo_before, elo_after FROM pvp_elo_log WHERE match_id = :m AND user_id = :u', { ':m': m.id, ':u': uid });
    await db.run(
      `INSERT INTO pvp_flag_races (flag_id, match_id, opponent_id, mode, stake, track, weather, car_id, car_pts, best_car_id, best_pts, result, elo_before, elo_after, created_at)
       VALUES (:f, :m, :o, :mo, :st, :tr, :w, :c, :cp, :bc, :bp, :res, :eb, :ea, ${NOW})`,
      { ':f': flagId, ':m': m.id, ':o': opp, ':mo': m.mode, ':st': m.stake, ':tr': m.track, ':w': m.weather, ':c': carId, ':cp': x.s ? m.pts_b : m.pts_a,
        ':bc': x.s ? m.best_car_b : m.best_car_a, ':bp': x.s ? m.best_b : m.best_a, ':res': m.winner === -1 ? 'draw' : x.lost ? 'loss' : 'win', ':eb': log?.elo_before ?? null, ':ea': log?.elo_after ?? null });
  }
  await notifyAdmins(db, flagId);
  return flagId;
}
// сигнал для отчёта (ставки не блокирует): частые встречи пары с односторонним итогом и поток денег по ставкам
async function checkPair(db, m) {
  const F = U.FLAG_PAIR;
  const rows = await db.all(`SELECT * FROM pvp_matches WHERE lo = :lo AND hi = :hi AND status = 'done' AND mode IN ('free', 'stake') AND finished_at > ${NOW} - :d`,
    { ':lo': m.lo, ':hi': m.hi, ':d': F.days * 86400 });
  if (rows.length < F.meets) return null;
  const winsOf = (u) => rows.filter((x) => (x.winner === 0 && x.a === u) || (x.winner === 1 && x.b === u)).length;
  const wl = winsOf(m.lo), wh = winsOf(m.hi);
  const [winner, loser, w] = wl >= wh ? [m.lo, m.hi, wl] : [m.hi, m.lo, wh];
  if (w / rows.length < F.share) return null;
  const flow = rows.filter((x) => x.mode === 'stake' && x.winner >= 0).reduce((s, x) => s + ((x.winner === 0 ? x.a : x.b) === winner ? U.potFor(x, x.winner) - x.stake : -x.stake), 0);
  if (await db.get(`SELECT 1 AS x FROM pvp_flags WHERE rule = 'pair_meetings' AND user_id = :u AND created_at > ${NOW} - :d AND signal LIKE :o`,
    { ':u': loser, ':d': F.days * 86400, ':o': `%"opponent":${winner},%` })) return null;
  await db.run(
    `INSERT OR IGNORE INTO pvp_flags (user_id, rule, rule_version, blocks_stakes, params, signal, last_match_id, status, created_at)
     VALUES (:u, 'pair_meetings', :v, 0, :pa, :sg, :l, 'info', ${NOW})`,
    { ':u': loser, ':v': F.version, ':pa': JSON.stringify(F), ':l': m.id,
      ':sg': JSON.stringify({ opponent: winner, meets: rows.length, opponent_wins: w, money_to_opponent: flow }) });
  return true;
}
async function notifyAdmins(db, flagId) {
  await db.run(`INSERT INTO outbox (chat_id, kind, ref, created_at) SELECT id, 'pvp_flag', :f, ${NOW} FROM users WHERE is_admin = 1 AND id > 0`, { ':f': flagId });
}
// напоминание админам раз в 24 ч, пока отметка открыта
async function remindFlags(db) {
  const due = await db.all(`SELECT id FROM pvp_flags WHERE status = 'open' AND COALESCE(reminded_at, 0) <= ${NOW} - 86400 LIMIT 5`);
  for (const f of due) {
    const r = await db.run(`UPDATE pvp_flags SET reminded_at = ${NOW} WHERE id = :i AND status = 'open' AND COALESCE(reminded_at, 0) <= ${NOW} - 86400`, { ':i': f.id });
    if (r.rowsAffected) await notifyAdmins(db, f.id);
  }
}

// ---------- отчёт и решение администратора
export async function report(db, { days = 30 } = {}) {
  const flags = await db.all(
    `SELECT f.*, u.username, u.first_name, d.username AS decided_username, d.first_name AS decided_name FROM pvp_flags f
     LEFT JOIN users u ON u.id = f.user_id LEFT JOIN users d ON d.id = f.decided_by
     WHERE f.status IN ('open', 'upheld') OR f.created_at > ${NOW} - :d ORDER BY CASE f.status WHEN 'open' THEN 0 WHEN 'upheld' THEN 1 ELSE 2 END, f.id DESC LIMIT 200`,
    { ':d': days * 86400 });
  const races = flags.length ? await db.all(`SELECT r.*, u.username, u.first_name FROM pvp_flag_races r LEFT JOIN users u ON u.id = r.opponent_id
    WHERE r.flag_id IN (${flags.map((f) => Number(f.id)).join(',')}) ORDER BY r.flag_id, r.match_id DESC`) : [];
  const t = await now(db);
  return {
    now: t,
    flags: flags.map((f) => ({ ...f, params: JSON.parse(f.params), signal: JSON.parse(f.signal), waiting_s: f.status === 'open' ? t - f.created_at : null,
      races: races.filter((r) => r.flag_id === f.id) })),
  };
}
export async function decide(db, adminId, flagId, decision, note) {
  const f = await db.get('SELECT * FROM pvp_flags WHERE id = :i', { ':i': intOf(flagId) });
  if (!f) throw new GameError('PVP_FLAG_NOT_FOUND');
  const status = decision === 'clear' ? 'cleared' : decision === 'uphold' ? 'upheld' : null;
  if (!status) throw new GameError('BAD_INPUT');
  const text = String(note ?? '').trim().slice(0, 1000) || null;
  const r = await exec(db, `UPDATE pvp_flags SET status = :s, decided_by = :a, decided_at = ${NOW}, note = :n WHERE id = :i AND status = :old`,
    { ':s': status, ':a': adminId, ':n': text, ':i': f.id, ':old': f.status });
  if (!r.rowsAffected) throw new GameError('PVP_FLAG_CHANGED');
  await db.run(`INSERT INTO admin_log (admin_id, action, details, created_at) VALUES (:a, :ac, :d, ${NOW})`,
    { ':a': adminId, ':ac': `pvp_flag_${status}`, ':d': JSON.stringify({ flag: f.id, user: f.user_id, rule: f.rule, from: f.status, note: text }) });
  return { id: f.id, status };
}

// ---------- представления для Mini App
async function userBrief(db, id) {
  const u = await db.get('SELECT id, username, first_name, photo_url, is_vip, profile_frame FROM users WHERE id = :u', { ':u': id });
  const p = await profile(db, id);
  return { ...u, elo: p.elo, level: p.level };
}
export async function matchView(db, uid, id) {
  let m = await myMatch(db, uid, id);
  if (m.status === 'started') m = await finishMatch(db, m);
  const side = sideOf(m, uid), me = side === 0 ? 'a' : 'b', op = side === 0 ? 'b' : 'a';
  const t = await now(db);
  const out = {
    id: m.id, mode: m.mode, friend: isFriend(m), cls: m.cls, stake: m.stake, fee_bps: m[`fee_${me}`] ?? m.fee_bps, track: m.track, weather: m.weather, status: m.status, side,
    sectors: R.TRACKS[m.track].sec, // участки трассы [тип, длина м] — для проигрывания гонки на карте
    deadline_in: ['confirm', 'picking'].includes(m.status) ? Math.max(0, m.deadline - t) : null,
    confirmed: { me: !!m[`ok_${me}`], opponent: !!m[`ok_${op}`] },
    opponent: await userBrief(db, m[op]), my_car: m[`car_${me}`], opponent_picked: m.status === 'picking' ? !!m[`car_${op}`] : null,
    cancel_reason: m.cancel_reason,
  };
  if (m.status === 'picking') out.cars = await carsFor(db, uid, m.track, m.weather, m.cls);
  if (m.status === 'done') {
    const res = raceOf(m);
    const pot = U.potFor(m, side);
    Object.assign(out, {
      race: R.viewFor(res, side), ranked: !!m.ranked, winner: m.winner, won: m.winner === side, draw: m.winner === -1,
      cars: [JSON.parse(m.snap_a), JSON.parse(m.snap_b)], levels: [m.level_a, m.level_b], elo: [m.elo_a, m.elo_b], d_elo: [m.d_elo_a, m.d_elo_b],
      xp: m[`xp_${me}`], payout: m.winner === side ? pot : m.winner === -1 ? m.stake : 0,
      wreck: [!!m.wreck_a, !!m.wreck_b], // авария: машина разбита и ушла из гаража
    });
  }
  return out;
}

export async function state(db, uid) {
  const p = await profile(db, uid);
  const t = await now(db);
  await db.run('UPDATE pvp_queue SET seen_at = :t, background = CASE WHEN :t - started_at >= :a THEN 1 ELSE 0 END WHERE user_id = :u', { ':t': t, ':a': U.ACTIVE_SEARCH_S, ':u': uid });
  const q = await db.get('SELECT * FROM pvp_queue WHERE user_id = :u', { ':u': uid });
  const busy = await db.get('SELECT match_id FROM pvp_busy WHERE user_id = :u', { ':u': uid });
  const rv = await review(db, uid);
  const peak = await peak14(db, uid);
  const ch = await db.get(`SELECT c.code, c.stake, c.expires_at, c.to_id, u.username AS to_username, u.first_name AS to_first_name FROM pvp_challenges c LEFT JOIN users u ON u.id = c.to_id
    WHERE c.from_id = :u AND c.status = 'open' AND c.expires_at > ${NOW} ORDER BY c.id DESC LIMIT 1`, { ':u': uid });
  // последний завершённый матч — чтобы показать итог тому, кто ждал на экране поиска
  const last = await db.get(`SELECT id FROM pvp_matches WHERE (a = :u OR b = :u) AND status IN ('done', 'cancelled') ORDER BY id DESC LIMIT 1`, { ':u': uid });
  return {
    profile: { elo: p.elo, ranked: p.ranked, races: p.races, wins: p.wins, level: p.level, xp: p.xp, xp_earned: p.xp_earned, xp_paid: p.bought,
      level_from: p.from, level_next: p.next, buyable: p.buyable, max_level: U.SKILL_MAX },
    stake_rating: U.stakeRating(p.elo, peak),
    cls: await garageClass(db, uid),
    stakes: U.STAKE_TIERS,
    queue: q ? { mode: q.mode, stake: q.stake, rating: q.rating, cls: q.cls, wait_s: t - q.started_at, window: U.windowAt(t - q.started_at), background: !!q.background,
      active_left_s: Math.max(0, U.ACTIVE_SEARCH_S - (t - q.started_at)), left_s: Math.max(0, U.BACKGROUND_S - (t - q.started_at)) } : null,
    match: busy ? await matchView(db, uid, busy.match_id) : null,
    last_match_id: last?.id ?? null,
    review: rv ? { since: rv.created_at, waiting_s: t - rv.created_at } : null,
    locked_s: Math.max(0, p.lock_until - t),
    challenge: ch ? { code: ch.code, stake: ch.stake, expires_in: ch.expires_at - t, to: ch.to_id ? { id: ch.to_id, username: ch.to_username, first_name: ch.to_first_name } : null } : null,
    invites: await invitesFor(db, uid),
  };
}

export async function history(db, uid, { limit = 20 } = {}) {
  const rows = await db.all(
    `SELECT m.*, u.username, u.first_name FROM pvp_matches m JOIN users u ON u.id = CASE WHEN m.a = :u THEN m.b ELSE m.a END
     WHERE (m.a = :u OR m.b = :u) AND m.status = 'done' ORDER BY m.id DESC LIMIT :n`, { ':u': uid, ':n': Math.min(50, limit) });
  return rows.map((m) => {
    const s = sideOf(m, uid), me = s ? 'b' : 'a';
    return { id: m.id, mode: m.mode, friend: isFriend(m), stake: m.stake, track: m.track, weather: m.weather, finished_at: m.finished_at,
      opponent: { id: s ? m.a : m.b, username: m.username, first_name: m.first_name },
      result: m.winner === -1 ? 'draw' : m.winner === s ? 'win' : 'loss', d_elo: m[`d_elo_${me}`], xp: m[`xp_${me}`], wreck: !!m[`wreck_${me}`],
      car: JSON.parse(m[`snap_${me}`] || '{}').name ?? null };
  });
}
