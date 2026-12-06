// handlers/message.js — личка: приветствие → выбор языка → согласие с условиями → меню; команды.
// Группы: своя комната аукциона. Все сообщения оформляются через lib/tgout.js (премиум-эмодзи, иконки кнопок).
import { api as rawApi, db, InputFile } from 'sdk';
import { ensureUser, joinRoom, leaveRoom, myRoom, bid, claimBonus, transfer, redeemPromo, toGameError, getUser, settings } from '../lib/engine.js';
import { sync, postRoom, sendCar } from '../lib/live.js';
import { carRich } from '../lib/richui.js';
import { money, esc, nick } from '../lib/views.js';
import { errText, bonusHours } from '../lib/texts.js';
import { tr, langOf, chatLang } from '../lib/bot_i18n.js';
import { hasConsent, hasLang } from '../lib/consent.js';
import { wrapApi } from '../lib/tgout.js';
import {
  greetScreen, langScreen, consentScreen, menuScreen, settingsScreen, howtoScreen, helpScreen, rulesScreen, statsScreen,
  groupsScreen, supportScreen, profileScreen, topScreen, refScreen, tasksScreen, playScreen, buttonAction,
} from '../lib/botui.js';
import { showWidget, logBot, askPrompt, takePrompt, clearPrompt } from '../lib/widget.js';
import { drive, guardLag } from '../lib/driver.js';
import { createDraft, pickScreen } from '../lib/broadcast.js';
import { parseAlias } from '../lib/aliases.js';
import { saveUserSettings } from '../lib/engine3.js';
import { ADMIN_IDS, BOT_USERNAME, MINI_APP_URL, SITE_URL } from '../lib/config.js';
import { deliver, deliveredText, sendFeedback } from '../lib/stars.js';

const api = wrapApi(rawApi);
const reply = (m, text, extra = {}) => api.sendMessage({
  chat_id: m.chat.id, text, parse_mode: 'HTML', ...(m.message_thread_id ? { message_thread_id: m.message_thread_id } : {}), ...extra,
});
// в личке раздел — карточка (прошлая удаляется), в группе — обычное сообщение
// нажатие кнопки клавиатуры (m._tap) убирается из чата вместе с прошлой карточкой — после новой
const show = (m, screen, lang = 'en') => {
  if (m.chat.type !== 'private') return reply(m, screen.text, screen.reply_markup ? { reply_markup: screen.reply_markup } : {});
  const remove = m._tap ? [m.message_id] : [];
  m._tap = false;
  return showWidget(db, api, m.chat.id, screen, lang, { remove });
};

async function registerGroup(chat) {
  await db.run(
    `INSERT INTO groups (chat_id, title, username, created_at) VALUES (:c, :t, :u, (SELECT now FROM v_now))
     ON CONFLICT (chat_id) DO UPDATE SET title = excluded.title, username = excluded.username, is_active = 1`,
    { ':c': chat.id, ':t': chat.title ?? null, ':u': chat.username ?? null });
}

async function isChatAdmin(chatId, userId) {
  try {
    const m = await api.getChatMember({ chat_id: chatId, user_id: userId });
    return ['creator', 'administrator'].includes(m.status);
  } catch { return false; }
}

// подписи кнопок старой клавиатуры (у игроков она могла остаться до нового /start)
const LEGACY = {
  '🔨 Аукцион': 'play', '🎮 Играть': 'play', '👤 Профиль': 'profile', '🎁 Бонус': 'bonus',
  '🛒 Магазин': 'shop', '🏆 Лидеры': 'top', '👥 Друзья': 'ref', '❓ Помощь': 'help',
};
// ответ на запрос бота (промокод, сообщение в поддержку): узнаём по тексту запроса на любом языке
const PROMPT = { promo: ['en', 'ru'].map((l) => tr(l, 'promo_prompt')), support: ['en', 'ru'].map((l) => tr(l, 'support_prompt')), pay: ['en', 'ru'].map((l) => tr(l, 'pay_prompt').replace(/<[^>]+>/g, '')) };
const plain = (s) => String(s ?? '').replace(/\p{Extended_Pictographic}|️|‍/gu, '').trim();
function promptKind(m) {
  const r = m.reply_to_message;
  if (!r?.from?.is_bot || !r.text) return null;
  for (const [k, list] of Object.entries(PROMPT)) if (list.some((p) => plain(p) === plain(r.text))) return k;
  return null;
}

// приветствие с превью игры: картинка Mini App и короткий рассказ (старая клавиатура убирается)
async function greet(m) {
  const g = greetScreen(m.from.first_name);
  try {
    await api.sendPhoto({ chat_id: m.chat.id, photo: `${SITE_URL}preview.jpg`, caption: g.text, parse_mode: 'HTML', reply_markup: { remove_keyboard: true } });
  } catch {
    await reply(m, g.text, { reply_markup: { remove_keyboard: true } });
  }
}

// онбординг: без выбранного языка — выбор языка, без согласия — согласие; иначе false (можно играть)
async function gate(m, uid, lang, { fresh = false } = {}) {
  const chosen = await hasLang(db, uid);
  const consent = await hasConsent(db, uid);
  if (chosen && consent) return false;
  if (fresh && !consent) await greet(m);
  if (!chosen) await show(m, langScreen(), 'en');
  else await show(m, consentScreen(lang), lang);
  return true;
}

export default async function (m) {
  const t0 = Date.now();
  let error = null;
  await guardLag(db, m?.chat?.id, m?.date);
  try { await handle(m); } catch (e) { error = e; throw e; }
  finally {
    if (m?.chat?.type === 'private' && !m.from?.is_bot) await logBot(db, { user: m.from?.id, kind: 'msg', what: m.text ?? (m.successful_payment ? 'payment' : ''), ms: Date.now() - t0, error: error ? (error.description ?? error.message ?? error) : null });
  }
  // ответ уже отправлен — ещё немного «ведём» торги, чтобы таймер шёл и новый контейнер стартовал сам
  if (m?.from && !m.from.is_bot) await drive(db, api, InputFile, { startedAt: t0, chatId: m.chat?.id ?? null }).catch((e) => console.warn('drive', String(e?.message ?? e)));
}

async function handle(m) {
  if (!m.from || m.from.is_bot) return;
  // оплата звёздами прошла — выдать товар (раньше любых команд)
  if (m.successful_payment) {
    const uid = await ensureUser(db, m.from, { admin: ADMIN_IDS.includes(Number(m.from.id)) });
    const lang = await langOf(db, uid);
    const r = await deliver(db, uid, m.successful_payment);
    if (r.refund) await api.refundStarPayment({ user_id: m.from.id, telegram_payment_charge_id: r.charge }).catch((e) => console.warn('refund', String(e?.message ?? e)));
    const markup = { inline_keyboard: [[{ text: tr(lang, 'b_play'), web_app: { url: MINI_APP_URL } }]] };
    // случайный контейнер открылся — карточка выпавшей машины с фото
    if (r.kind === 'box' && r.car && !r.duplicate) {
      const head = deliveredText(r, lang);
      await sendCar(db, api, InputFile, m.chat.id, r.car.id, head, markup, (url) => carRich(r.car, { lang, imageUrl: url, title: '🎁 ' + tr(lang, 'box_title') }));
    } else await reply(m, deliveredText(r, lang), { reply_markup: markup });
    await sync(db, api, InputFile, { limit: 3 });
    return;
  }
  const text = String(m.text ?? '').trim();
  const isPrivate = m.chat.type === 'private';
  const isGroup = m.chat.type === 'group' || m.chat.type === 'supergroup';
  let cmd = null, args = '';
  const c = /^\/(\w+)(@\w+)?(?:\s+([\s\S]*))?$/.exec(text);
  const prompt = isPrivate && !c ? promptKind(m) : null;
  if (c) {
    if (c[2] && c[2].toLowerCase() !== '@' + BOT_USERNAME.toLowerCase()) return;
    cmd = c[1].toLowerCase(); args = (c[3] ?? '').trim();
  } else if (prompt) { cmd = prompt === 'promo' ? 'promo' : prompt === 'pay' ? 'paysupport' : 'report'; args = text; }
  else if (isPrivate && buttonAction(text)) cmd = 'kb:' + buttonAction(text);
  else if (isPrivate && LEGACY[text]) cmd = LEGACY[text];
  // бот ждёт ответ (промокод, поддержка, оплата): обычный текст — это он; кнопка меню или команда запрос снимает
  // админ ждёт исходник рассылки: подходит любое сообщение (текст, фото, видео…)
  if (isPrivate && !cmd && await db.get("SELECT 1 AS x FROM bot_prompts WHERE chat_id = :c AND kind = 'broadcast'", { ':c': m.chat.id }).catch(() => null)) {
    await takePrompt(db, api, m.chat.id);
    cmd = 'bc_src';
  }
  if (isPrivate && cmd !== 'bc_src') {
    if (!cmd && text) {
      const k = await takePrompt(db, api, m.chat.id);
      if (k) { cmd = k === 'promo' ? 'promo' : k === 'pay' ? 'paysupport' : 'report'; args = text; }
    } else if (cmd) await clearPrompt(db, api, m.chat.id);
  }
  // команда словом, без «/»: «топ», «t», «ставка 7500», «перевод @alex 5000» (lib/aliases.js)
  if (!cmd && (isPrivate || isGroup)) {
    const a = parseAlias(text, { group: !isPrivate, admin: true });
    if (a) { cmd = a.cmd; args = a.args; }
  }
  if (cmd === 'bet') args = String(args).replace(/[\s$]/g, '');
  if (!cmd) return;

  const ref = /ref_(\d+)/.exec(args)?.[1] ?? null;
  const uid = await ensureUser(db, m.from, { admin: ADMIN_IDS.includes(Number(m.from.id)), ref: cmd === 'start' ? ref : null });
  const u = await getUser(db, uid);
  const lang = isPrivate ? await langOf(db, uid) : await chatLang(db, m.chat.id);
  const L = (k, v) => tr(lang, k, v);
  if (u.is_banned) { if (isPrivate) await reply(m, L('banned')); return; }
  if (isGroup) await registerGroup(m.chat);
  const scope = isGroup ? { scope: 'group', scopeId: m.chat.id } : { scope: 'global', scopeId: 0 };
  let roomTouched = null;

  try {
    // в личке без согласия с условиями — сначала онбординг
    if (isPrivate && await gate(m, uid, lang, { fresh: cmd === 'start' })) return;
    // кнопка клавиатуры: само нажатие убираем из чата, раздел открываем карточкой
    if (cmd.startsWith('kb:')) {
      m._tap = true;
      cmd = cmd.slice(3);
      if (cmd === 'lang') {
        const next = lang === 'ru' ? 'en' : 'ru';
        await saveUserSettings(db, uid, { lang: next });
        await show(m, await menuScreen(db, uid, next), next);
        return;
      }
      // старая клавиатура настроек (до инлайн-настроек): «Назад» и разделы работают, меню возвращает основную клавиатуру
    }
    switch (cmd) {
      case 'start': case 'menu':
        if (!isPrivate) break;
        await show(m, await menuScreen(db, uid, lang), lang);
        break;
      case 'settings': if (isPrivate) await show(m, settingsScreen(lang), lang); break;
      // рассылка: «broadcast» ответом на сообщение — сразу выбор аудитории, иначе бот попросит прислать сообщение
      case 'broadcast': case 'bc_src': {
        if (!isPrivate || !u.is_admin) break;
        const src = cmd === 'bc_src' ? m : m.reply_to_message;
        if (!src) { await askPrompt(db, api, m.chat.id, 'broadcast', L('bc_ask'), L('b_cancel')); break; }
        const id = await createDraft(db, uid, m.chat.id, src.message_id);
        const p = await pickScreen(db, id, lang);
        await api.sendMessage({ chat_id: m.chat.id, text: p.text, parse_mode: 'HTML', reply_markup: p.reply_markup, reply_parameters: { message_id: src.message_id, allow_sending_without_reply: true } });
        break;
      }
      case 'help': await show(m, helpScreen(lang), lang); break;
      case 'rules': await show(m, rulesScreen(lang), lang); break;
      case 'stats': if (isPrivate) await show(m, await statsScreen(db, uid, lang), lang); break;
      case 'groups': await show(m, await groupsScreen(db, lang), lang); break;
      case 'howto': await show(m, howtoScreen(lang), lang); break;
      case 'app': if (isPrivate) await show(m, playScreen(lang), lang); break;
      case 'support': if (isPrivate) await show(m, supportScreen(lang), lang); break;
      case 'play': case 'auction': case 'аукцион': {
        if (!isPrivate && !isGroup) break;
        const roomId = await joinRoom(db, uid, { ...scope, via: 'bot' });
        await sync(db, api, InputFile, { roomId });
        await postRoom(db, api, InputFile, roomId, m.chat.id, { userId: isPrivate ? uid : null, threadId: m.message_thread_id ?? null });
        roomTouched = roomId;
        break;
      }
      case 'bet': {
        const room = await myRoom(db, uid, scope)
          ?? (isGroup ? { id: await joinRoom(db, uid, { ...scope, via: 'bot' }) } : null);
        if (!room) { await reply(m, L('bet_first')); break; }
        const amount = Math.floor(Number(String(args).replace(/[\s$]/g, '')));
        const r = await bid(db, uid, room.id, { amount, opId: `m${m.chat.id}:${m.message_id}` });
        roomTouched = room.id;
        if (isPrivate) await reply(m, L('bet_ok', { m: money(r.auction.current_bid) }));
        break;
      }
      case 'leave': {
        const room = await myRoom(db, uid, scope);
        if (room) { await leaveRoom(db, uid, room.id); roomTouched = room.id; }
        await reply(m, room ? L('left') : L('not_in_room'));
        break;
      }
      case 'stop': {
        if (!isGroup) break;
        if (!(await isChatAdmin(m.chat.id, uid)) && !u.is_admin) { await reply(m, L('stop_admins')); break; }
        await db.run(`UPDATE rooms SET stop_requested = 1, rev = rev + 1 WHERE scope = 'group' AND scope_id = :c AND status = 'open'`, { ':c': m.chat.id });
        await reply(m, L('stopped'));
        break;
      }
      case 'lang': {
        if (isPrivate) { await show(m, settingsScreen(lang), lang); break; }
        if (!isGroup) break;
        if (!(await isChatAdmin(m.chat.id, uid)) && !u.is_admin) { await reply(m, L('stop_admins')); break; }
        const next = args === 'ru' || args === 'en' ? args : lang === 'ru' ? 'en' : 'ru';
        await db.run('UPDATE groups SET lang = :l WHERE chat_id = :c', { ':l': next, ':c': m.chat.id });
        await reply(m, tr(next, 'group_lang'));
        break;
      }
      case 'report': case 'idea': case 'bug': {
        if (!isPrivate) { await reply(m, L('private_only', { bot: BOT_USERNAME })); break; }
        if (!args) { await askPrompt(db, api, m.chat.id, 'support', L('support_prompt'), L('b_cancel')); break; }
        await sendFeedback(db, uid, cmd === 'idea' ? 'idea' : 'bug', args);
        await reply(m, L('support_ok'));
        break;
      }
      // помощь с оплатой (обязательна для продажи за Telegram Stars): обращение уходит разработчикам с пометкой
      case 'paysupport': {
        if (!isPrivate) { await reply(m, L('private_only', { bot: BOT_USERNAME })); break; }
        if (!args) { await askPrompt(db, api, m.chat.id, 'pay', L('pay_prompt'), L('b_cancel')); break; }
        await sendFeedback(db, uid, 'bug', '[оплата] ' + args);
        await reply(m, L('pay_ok'));
        break;
      }
      case 'promo': {
        if (!isPrivate) { await reply(m, L('private_only', { bot: BOT_USERNAME })); break; }
        if (!args) { await askPrompt(db, api, m.chat.id, 'promo', L('promo_prompt'), L('b_cancel')); break; }
        const p = await redeemPromo(db, uid, args);
        const parts = [];
        if (p.money) parts.push(money(p.money));
        if (p.container_qty) parts.push(L('promo_container', { n: p.container_qty }));
        if (p.vip) parts.push(L('promo_vip'));
        if (p.car_id) parts.push(L('promo_car'));
        await reply(m, L('promo_ok', { items: parts.join(', ') || L('promo_done') }));
        break;
      }
      case 'profile': case 'top': case 'ref': case 'friends': case 'referral': case 'bonus': case 'shop': case 'tasks': {
        if (!isPrivate) { await reply(m, L('private_only', { bot: BOT_USERNAME })); break; }
        await personal(m, uid, cmd, args, lang);
        break;
      }
      // перевод: «/transfer @ник 5000» или ответом на сообщение игрока «.пер 5000» (в личке и в группе)
      case 'transfer': {
        const r0 = m.reply_to_message;
        const target = r0 && !r0.forum_topic_created && !r0.from?.is_bot && r0.from?.id !== m.from.id ? r0.from : r0?.forward_origin?.sender_user ?? null;
        const parts = args.split(/\s+/).filter(Boolean);
        const [to, amount] = parts.length === 1 && target ? [String(target.id), parts[0]] : parts;
        if (!to || !amount || parts.length > 2) { await reply(m, L('transfer_usage')); break; }
        const r = await transfer(db, uid, to, String(amount).replace(/[$\s]/g, ''), `m${m.chat.id}:${m.message_id}`);
        await reply(m, L('transfer_ok', { m: money(r.amount), to: nick(r.to), net: money(r.net), fee: money(r.commission) }),
          isPrivate ? {} : { reply_parameters: { message_id: m.message_id, allow_sending_without_reply: true } });
        break;
      }
      default: break;
    }
  } catch (e) {
    const ge = toGameError(e);
    if (!ge) throw e;
    await reply(m, L('error', { e: esc(errText(ge, await settings(db), lang)) }));
  }
  if (m._tap) await api.deleteMessage({ chat_id: m.chat.id, message_id: m.message_id }).catch(() => {});
  await sync(db, api, InputFile, { roomId: roomTouched, limit: 3 });
}

async function personal(m, uid, cmd, args, lang) {
  const L = (k, v) => tr(lang, k, v);
  if (cmd === 'profile') return show(m, await profileScreen(db, uid, lang), lang);
  if (cmd === 'top') return show(m, await topScreen(db, lang), lang);
  if (cmd === 'ref' || cmd === 'friends' || cmd === 'referral') return show(m, await refScreen(db, uid, lang), lang);
  if (cmd === 'tasks') return show(m, await tasksScreen(db, uid, lang), lang);
  // магазин — в Mini App
  if (cmd === 'shop') return reply(m, '🛒', { reply_markup: { inline_keyboard: [[{ text: L('b_open'), web_app: { url: MINI_APP_URL + '#shop' }, style: 'primary' }]] } });
  if (cmd === 'bonus') {
    const b = await claimBonus(db, uid);
    return reply(m, L('bonus_ok', { m: money(b.amount), hours: bonusHours(await settings(db)) }));
  }
}
