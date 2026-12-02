// endpoints/ops.js — служебные команды из консоли (tgcloud run, ctx user 777000):
// миграции, проверка целостности, настройка бота.
import { db, api, InputFile, EndpointError } from 'sdk';
import { migrate, audit } from '../lib/engine.js';
import { OPERATOR_ID, MINI_APP_URL, APP_NAME } from '../lib/config.js';
import { resetPlayers } from '../lib/reset.js';
import { b64 as b64bytes } from '../lib/live.js';
import { catalogView } from '../lib/views.js';

// JSON → base64 (без Buffer и btoa: в среде платформы их может не быть)
function b64json(v) {
  const bytes = new TextEncoder().encode(JSON.stringify(v));
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += A[(n >> 18) & 63] + A[(n >> 12) & 63] + (i + 1 < bytes.length ? A[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? A[n & 63] : '=');
  }
  return out;
}

export default async function (input, ctx) {
  if (Number(ctx.initData?.user?.id) !== OPERATOR_ID) throw new EndpointError('Forbidden', { code: 'FORBIDDEN' });
  switch (input?.action) {
    case 'migrate': return { applied: await migrate(db) };
    case 'audit': return { problems: await audit(db) };
    // перенос на свой сервер (только чтение): схема, размеры таблиц, строки таблицы частями (base64 JSON)
    case 'schema': return { b64: b64json(await db.all("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY rowid")) };
    case 'tables': {
      const ts = await db.all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
      const out = {};
      for (const t of ts) out[t.name] = (await db.get(`SELECT count(*) AS n FROM "${t.name}"`)).n;
      out.sqlite_sequence = (await db.all('SELECT * FROM sqlite_sequence').catch(() => [])).length;
      return out;
    }
    case 'dump': {
      const t = String(input.table ?? '');
      if (!/^[a-z_0-9]+$/i.test(t)) throw new EndpointError('Bad table', { code: 'BAD_INPUT' });
      const rows = await db.all(`SELECT * FROM "${t}" LIMIT :n OFFSET :o`, { ':n': Math.min(5000, Number(input.limit) || 1000), ':o': Number(input.offset) || 0 });
      return { b64: b64json(rows) };
    }
    // экономика (только чтение): деньги у игроков, источники и стоки по журналу, пакеты за звёзды
    case 'econ': {
      const t = (await db.get('SELECT now FROM v_now')).now;
      const users = await db.get('SELECT count(*) AS n, sum(balance) AS total, avg(balance) AS avg FROM users WHERE id > 0');
      const pct = async (p) => (await db.get('SELECT balance FROM users WHERE id > 0 ORDER BY balance LIMIT 1 OFFSET :o', { ':o': Math.floor((users.n - 1) * p) }))?.balance;
      const active7 = await db.get('SELECT count(DISTINCT user_id) AS n FROM ledger WHERE created_at > :t', { ':t': t - 7 * 86400 });
      const by = async (since) => db.all(`SELECT kind, count(*) AS n, sum(delta) AS sum FROM ledger WHERE user_id > 0 AND created_at > :s GROUP BY kind ORDER BY sum DESC`, { ':s': since });
      return {
        users: { ...users, p50: await pct(0.5), p90: await pct(0.9), p99: await pct(0.99), active7: active7.n },
        top: await db.all('SELECT id, balance FROM users WHERE id > 0 ORDER BY balance DESC LIMIT 10'),
        garage: await db.get("SELECT count(*) AS cars, sum(c.price) AS value FROM user_cars uc JOIN cars c ON c.id = uc.car_id WHERE uc.status = 'owned' AND uc.user_id > 0"),
        ledger_all: await by(0), ledger_7d: await by(t - 7 * 86400),
        stars: await db.all('SELECT * FROM star_products ORDER BY sort, id'),
        star_paid: await db.all('SELECT product_id, count(*) AS n, sum(stars) AS stars FROM star_payments GROUP BY product_id').catch((e) => String(e?.message)),
        settings: await db.all("SELECT k, v FROM settings WHERE k LIKE '%bonus%' OR k LIKE 'ref_%' OR k LIKE 'race%' OR k LIKE 'start%' OR k LIKE 'comm_%' OR k IN ('bet_step', 'vip_price', 'bp_price')"),
        containers: await db.all('SELECT id, name, price, is_enabled FROM containers ORDER BY id'),
        auctions_7d: await db.get("SELECT count(*) AS n, avg(current_bid) AS avg_win, sum(current_bid) AS spent FROM auctions WHERE status = 'won' AND ended_at > :t", { ':t': t - 7 * 86400 }),
      };
    }
    case 'setup_bot': {
      // основной язык — английский; для русскоязычного Telegram — русские команды и описание
      const cmds = {
        en: [['start', 'Menu'], ['play', 'Auction — join a room'], ['bet', 'Bid: /bet 7500'], ['profile', 'Profile'], ['top', 'Leaderboard'],
          ['bonus', 'Bonus'], ['promo', 'Promo code'], ['settings', 'Settings'], ['help', 'Help'], ['paysupport', 'Payment support']],
        ru: [['start', 'Меню'], ['play', 'Аукцион — войти в комнату'], ['bet', 'Ставка: /bet 7500'], ['profile', 'Профиль'], ['top', 'Топ игроков'],
          ['bonus', 'Бонус'], ['promo', 'Промокод'], ['settings', 'Настройки'], ['help', 'Помощь'], ['paysupport', 'Помощь с оплатой']],
      };
      const desc = {
        en: [`${APP_NAME} — cars from containers. Bid at live auctions, collect and tune your garage, race for money. The bot and the Mini App are one game.`,
          `${APP_NAME} — car auctions, garage, tuning and races`],
        ru: [`${APP_NAME} — машины из контейнеров. Торгуйся на живых аукционах, собирай и тюнингуй гараж, выигрывай гонки. Бот и приложение — одна игра.`,
          `${APP_NAME} — аукционы машин, гараж, тюнинг и гонки`],
      };
      for (const l of ['en', 'ru']) {
        const lc = l === 'en' ? {} : { language_code: l };
        await api.setMyCommands({ commands: cmds[l].map(([command, description]) => ({ command, description })), ...lc });
        await api.setMyDescription({ description: desc[l][0], ...lc });
        await api.setMyShortDescription({ short_description: desc[l][1], ...lc });
        await api.setMyName({ name: APP_NAME, ...lc });
      }
      await api.setChatMenuButton({ menu_button: { type: 'web_app', text: 'Play', web_app: { url: MINI_APP_URL } } });
      return { ok: true };
    }
    // Переезд с Bina Play на этом же боте: резервная копия и удаление старых таблиц.
    // Запускается только явно (confirm) и только пока таблиц аукциона ещё нет.
    case 'legacy_dump': {
      const out = {};
      for (const t of ['users', 'wallets', 'star_payments', 'tokens', 'token_holders', 'vip_purchases']) {
        out[t] = await db.all(`SELECT * FROM ${t} LIMIT 5000`).catch((e) => ({ error: String(e?.message ?? e) }));
      }
      return out;
    }
    case 'wipe_legacy': {
      if (input.confirm !== 'WIPE_BINA') throw new EndpointError('Confirm required', { code: 'CONFIRM' });
      const has = async (name) => !!(await db.get(`SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = :n`, { ':n': name }).catch(() => null));
      if (await has('auctions')) throw new EndpointError('Auction tables already exist', { code: 'ALREADY_MIGRATED' });
      if (!(await has('tokens'))) throw new EndpointError('Not a Bina database', { code: 'NOT_BINA' });
      const objs = await db.all(`SELECT type, name FROM sqlite_master WHERE type IN ('view', 'table') AND name NOT LIKE 'sqlite_%'`);
      const dropped = [];
      for (const o of objs.filter((x) => x.type === 'view')) { await db.run(`DROP VIEW IF EXISTS "${o.name}"`); dropped.push(o.name); }
      for (const o of objs.filter((x) => x.type === 'table')) { await db.run(`DROP TABLE IF EXISTS "${o.name}"`); dropped.push(o.name); }
      return { dropped };
    }
    // Полный сброс игры: удаляются все таблицы, затем база создаётся заново миграциями.
    case 'dump_users':
      return { users: await db.all('SELECT id, username, first_name, balance, is_vip, created_at FROM users ORDER BY id') };
    case 'reset_all': {
      if (input.confirm !== 'RESET_ALL') throw new EndpointError('Confirm required', { code: 'CONFIRM' });
      const objs = await db.all(`SELECT type, name FROM sqlite_master WHERE type IN ('view', 'table') AND name NOT LIKE 'sqlite_%'`);
      for (const o of objs.filter((x) => x.type === 'view')) await db.run(`DROP VIEW IF EXISTS "${o.name}"`);
      for (const o of objs.filter((x) => x.type === 'table')) await db.run(`DROP TABLE IF EXISTS "${o.name}"`);
      return { dropped: objs.length, applied: await migrate(db) };
    }
    // сброс игры: данные игроков удаляются, каталог и настройки остаются (lib/reset.js).
    // keep — id машин игроков (user_cars), которые остаются с тюнингом; drop — id аккаунтов, которые удаляются целиком.
    case 'reset_players': {
      if (input.confirm !== 'RESET_PLAYERS') throw new EndpointError('Confirm required', { code: 'CONFIRM' });
      return resetPlayers(db, { keep: Array.isArray(input.keep) ? input.keep : [], dropUsers: Array.isArray(input.drop) ? input.drop : [] });
    }
    case 'stats':
      return {
        users: (await db.get('SELECT count(*) AS n FROM users WHERE id > 0')).n,
        rooms: await db.all(`SELECT id, scope, scope_id, number, status, rev FROM rooms ORDER BY id DESC LIMIT 5`),
        msgs: await db.all('SELECT * FROM room_msgs ORDER BY shown_at DESC LIMIT 5'),
      };
    // аватар бота (Bot API 9.4): JPEG в base64 (input.b64; файл — web/public/cargoo/avatar.jpg)
    case 'set_avatar': {
      const bytes = b64bytes(String(input.b64 ?? ''));
      if (bytes.length < 1000) throw new EndpointError('No avatar', { code: 'NO_AVATAR' });
      try { return { ok: await api.setMyProfilePhoto({ photo: { type: 'static', photo: new InputFile(bytes, 'avatar.jpg', { type: 'image/jpeg' }) } }) }; }
      catch (e) { return { error: String(e?.description ?? e?.message ?? e) }; }
    }
    // каталог как в Mini App: контейнеры с шансами, машины с контейнерами (только чтение)
    case 'catalog':
      return { b64: b64json(await catalogView(db)) };
    // журнал нажатий бота: последние записи (что нажали, за сколько ответили, ошибки)
    case 'bot_log':
      return { rows: await db.all('SELECT * FROM bot_log ORDER BY id DESC LIMIT :n', { ':n': Math.min(200, Number(input.limit) || 40) }) };
    // вызов метода Bot API (только оператор): проверка возможностей бота, наборы эмодзи и т. п.
    case 'tg': {
      const m = String(input.method ?? '');
      if (!/^[a-zA-Z]+$/.test(m)) throw new EndpointError('Bad method', { code: 'BAD_INPUT' });
      try { return { b64: b64json(await api[m](input.params ?? {})) }; } catch (e) { return { error: String(e?.description ?? e?.message ?? e) }; }
    }
    default: throw new EndpointError('Unknown action', { code: 'BAD_INPUT' });
  }
}
