// lib/driver.js — «ведущий» комнат. На платформе нет cron и таймеров, а время в игре идёт лениво (tick при каждом
// обращении). Если в боте никто ничего не нажимает, торги «замирают»: таймер не тикает, контейнер не закрывается,
// следующий не начинается. Поэтому обработчик бота, ответив игроку, ещё до driver_ms (≈23 с, лимит функции ~30 с)
// раз в секунду вызывает sync(): таймер в карточке идёт, торги закрываются, через паузу сам стартует новый контейнер.
// Ведёт один обработчик — самый свежий (аренда в room_driver): новый перехватывает, старый выходит.
// Пауза — Atomics.wait: не грузит базу и не мешает другим запросам (часы платформы двигаются только после ввода-вывода,
// поэтому время меряем после запроса к базе).
import { sync } from './live.js';
import { settings } from './engine.js';

const NOW = '(SELECT now FROM v_now)';
const STEP_MS = 1000;

function pause(ms) {
  try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); return true; } catch { return false; }
}

// есть ли что вести: открытая комната с живой карточкой в Telegram и идущими торгами или игроками, ждущими контейнер
export async function hasWork(db) {
  const r = await db.get(
    `SELECT 1 AS x FROM rooms r WHERE r.status = 'open' AND r.stop_requested = 0
       AND EXISTS (SELECT 1 FROM room_msgs m WHERE m.room_id = r.id AND m.active = 1)
       AND (EXISTS (SELECT 1 FROM auctions a WHERE a.room_id = r.id AND a.status = 'active')
         OR EXISTS (SELECT 1 FROM room_members x WHERE x.room_id = r.id AND x.left_at IS NULL)) LIMIT 1`);
  return !!r;
}

// Вести комнаты до конца бюджета. startedAt — начало обработчика (Date.now()), chatId — чат, чьё обновление обрабатываем.
// В Node (свой сервер, тесты) не нужен: там свой тикер; force — для тестов.
export async function drive(db, api, InputFile, { startedAt = Date.now(), chatId = null, force = false, stepMs = STEP_MS, budgetMs = null } = {}) {
  if (!force && typeof process !== 'undefined') return 0;
  let budget;
  try { budget = Number((await settings(db)).driver_ms ?? 0); } catch { return 0; }
  if (budget > 0 && budgetMs != null) budget = budgetMs;
  if (!(budget > 0) || !(await hasWork(db).catch(() => false))) return 0;
  const token = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  try {
    await db.run(`INSERT INTO room_driver (k, token, chat_id, until) VALUES (1, :t, :c, ${NOW} + :s)
      ON CONFLICT(k) DO UPDATE SET token = excluded.token, chat_id = excluded.chat_id, until = excluded.until`,
    { ':t': token, ':c': chatId, ':s': Math.ceil(budget / 1000) });
  } catch { return 0; }
  let steps = 0;
  while (Date.now() - startedAt + stepMs < budget) {
    if (!pause(stepMs)) break;
    const lease = await db.get('SELECT token FROM room_driver WHERE k = 1').catch(() => null);
    if (lease?.token !== token) break; // перехватил более свежий обработчик
    await sync(db, api, InputFile, { limit: 4 });
    steps++;
    if (!(await hasWork(db).catch(() => false))) break;
  }
  await db.run(`UPDATE room_driver SET until = ${NOW} WHERE k = 1 AND token = :t`, { ':t': token }).catch(() => {});
  return steps;
}

// Защита: если сообщение игрока пришло с опозданием, пока его же чат «вёл» обработчик, значит Telegram ждёт
// окончания обработчика перед следующим обновлением этого чата — ведущего выключаем (driver_ms = 0), нажатия важнее.
export async function guardLag(db, chatId, sentAt) {
  if (!sentAt || !chatId) return;
  try {
    const t = (await db.get(`SELECT ${NOW} AS now`)).now;
    const lag = t - Number(sentAt);
    if (lag < 5) return;
    const d = await db.get('SELECT chat_id, until FROM room_driver WHERE k = 1');
    if (d && d.chat_id === chatId && d.until >= t - 2) {
      await db.run("UPDATE settings SET v = 0 WHERE k = 'driver_ms'");
      console.warn('driver off: update lag', lag);
    }
  } catch { /* таблицы ещё нет — миграция не применена */ }
}
