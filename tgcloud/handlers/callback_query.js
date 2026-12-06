// handlers/callback_query.js — кнопки бота.
//   lang:<en|ru>[:s]        язык (онбординг; :s — из настроек)
//   consent                 принять условия и политику конфиденциальности
//   m:<раздел>              меню: menu, settings, auction, top, profile, ref, howto, promo, help, rules, stats, groups, support
//   ask:support             запрос сообщения в поддержку
//   b:<комната>:<прибавка>  ставка (в группе — сразу вход в комнату)
//   j:<chat id>             войти в комнату группы
//   l:<комната>             выйти из комнаты
//   s:<машина>              продать машину
//   oc:<контейнер> открыть, oa:/od:<предложение> купить / отказаться
//   bonus, vip, buy:<лот>, top:<вид>, st:<товар за звёзды>
//   pv:/pn:<матч>           PvP 1 на 1: принять / отказаться от найденного в фоне соперника
import { COPIES } from '../lib/sql.js';
import { confirm as pvpConfirm } from '../lib/pvp.js';
import { api as rawApi, db, InputFile } from 'sdk';
import { ensureUser, joinRoom, leaveRoom, bid, sellCar, openContainer, answerOffer, claimBonus, buyVip, buyLot, toGameError, getUser, settings } from '../lib/engine.js';
import { saveUserSettings } from '../lib/engine3.js';
import { sync, sendCar, postRoom } from '../lib/live.js';
import { money, carCardText, RARITY } from '../lib/views.js';
import { errText } from '../lib/texts.js';
import { tr, langOf, chatLang } from '../lib/bot_i18n.js';
import { hasConsent, acceptConsent } from '../lib/consent.js';
import { wrapApi } from '../lib/tgout.js';
import { showWidget, logBot, askPrompt, clearPrompt } from '../lib/widget.js';
import { drive, guardLag } from '../lib/driver.js';
import { cardHtml, carRich } from '../lib/richui.js';
import {
  consentScreen, menuScreen, settingsScreen, howtoScreen, helpScreen, rulesScreen, statsScreen, groupsScreen, supportScreen,
  profileScreen, topScreen, refScreen, tasksScreen, bannerUrl, SETTINGS_SECTIONS, withBack,
} from '../lib/botui.js';
import { ADMIN_IDS, BOT_USERNAME, MINI_APP_URL } from '../lib/config.js';
import { invoiceParams } from '../lib/stars.js';
import { tasksView, openTask, claimTask } from '../lib/tasks.js';
import { AUDIENCES, getBroadcast, startBroadcast, stopBroadcast, pumpBroadcasts, pickScreen, confirmScreen, statusScreen } from '../lib/broadcast.js';

const api = wrapApi(rawApi);
// «query is too old» — нажатие ждало дольше ~15 с: если в это время этот же чат «вёл» торги, ведущего выключаем
const answer = (q, text, alert = false) => api.answerCallbackQuery({ callback_query_id: q.id, text, show_alert: alert })
  .catch((e) => { if (/too old/i.test(String(e?.description ?? e?.message ?? e))) return guardLag(db, q.message?.chat?.id ?? q.from?.id, 1); });

// карточка на месте другой: новый баннер и подпись (выбор языка → согласие)
async function editWidget(q, screen, lang) {
  const msg = q.message;
  if (!msg) return;
  if (msg.rich_message && screen.banner) {
    try {
      await api.editMessageText({ chat_id: msg.chat.id, message_id: msg.message_id, rich_message: { html: cardHtml(screen, bannerUrl(screen.banner, lang)) }, reply_markup: screen.reply_markup });
      return;
    } catch (e) { if (/not modified/i.test(String(e?.description ?? ''))) return; }
  }
  // карточка без фото (все, кроме меню) — меняется текст на месте
  if (msg.text && !msg.rich_message && !screen.photo) {
    try {
      await api.editMessageText({ chat_id: msg.chat.id, message_id: msg.message_id, text: screen.text, parse_mode: 'HTML', reply_markup: screen.reply_markup });
      return;
    } catch (e) { if (/not modified/i.test(String(e?.description ?? ''))) return; }
  }
  if (msg.photo && screen.photo) {
    try {
      await api.editMessageMedia({ chat_id: msg.chat.id, message_id: msg.message_id, media: { type: 'photo', media: bannerUrl(screen.banner, lang), caption: screen.text, parse_mode: 'HTML' }, reply_markup: screen.reply_markup });
      return;
    } catch (e) { if (/not modified/i.test(String(e?.description ?? ''))) return; }
  }
  return showWidget(db, api, msg.chat.id, screen, lang);
}

async function editScreen(q, screen, lang = 'en') {
  const msg = q.message;
  if (!msg) return;
  const params = { chat_id: msg.chat.id, message_id: msg.message_id, parse_mode: 'HTML', reply_markup: screen.reply_markup };
  try {
    // rich-карточка перерисовывается целиком (баннер, таблицы) — editMessageText с rich_message
    if (msg.rich_message) await api.editMessageText({ chat_id: msg.chat.id, message_id: msg.message_id, rich_message: { html: cardHtml(screen, bannerUrl(screen.banner ?? 'menu', lang)) }, reply_markup: screen.reply_markup });
    else if (msg.photo) await api.editMessageCaption({ ...params, caption: screen.text });
    else await api.editMessageText({ ...params, text: screen.text });
  } catch (e) {
    if (!/not modified/i.test(String(e?.description ?? ''))) {
      await api.sendMessage({ chat_id: msg.chat.id, text: screen.text, parse_mode: 'HTML', reply_markup: screen.reply_markup });
    }
  }
}

// разделы меню, которые перерисовывают сообщение на месте
async function section(name, uid, lang) {
  switch (name) {
    case 'menu': return menuScreen(db, uid, lang);
    case 'settings': return settingsScreen(lang);
    case 'top': return topScreen(db, lang);
    case 'profile': return profileScreen(db, uid, lang);
    case 'ref': return refScreen(db, uid, lang);
    case 'tasks': return tasksScreen(db, uid, lang);
    case 'howto': return howtoScreen(lang);
    case 'help': return helpScreen(lang);
    case 'rules': return rulesScreen(lang);
    case 'stats': return statsScreen(db, uid, lang, { back: true });
    case 'groups': return groupsScreen(db, lang);
    case 'support': return supportScreen(lang);
    default: return null;
  }
}

export default async function (q) {
  const t0 = Date.now();
  let error = null;
  try { await handle(q); } catch (e) { error = e; throw e; }
  finally { await logBot(db, { user: q.from?.id, kind: 'cb', what: q.data, ms: Date.now() - t0, error: error ? (error.description ?? error.message ?? error) : null }); }
  // ответ уже отправлен — ещё немного «ведём» торги, чтобы таймер шёл и новый контейнер стартовал сам
  await drive(db, api, InputFile, { startedAt: t0, chatId: q.message?.chat?.id ?? q.from?.id ?? null }).catch((e) => console.warn('drive', String(e?.message ?? e)));
}

async function handle(q) {
  const data = String(q.data ?? '');
  const [kind, x, y] = data.split(':');
  const uid = await ensureUser(db, q.from, { admin: ADMIN_IDS.includes(Number(q.from?.id)) });
  const u = await getUser(db, uid);
  const chat = q.message?.chat;
  const isGroup = chat && (chat.type === 'group' || chat.type === 'supergroup');
  let lang = isGroup ? await chatLang(db, chat.id) : await langOf(db, uid);
  const L = (k, v) => tr(lang, k, v);
  if (u.is_banned) return answer(q, L('banned'), true);
  let roomTouched = null;
  try {
    // ---------- онбординг ----------
    if (kind === 'lang') {
      lang = x === 'ru' ? 'ru' : 'en';
      await saveUserSettings(db, uid, { lang });
      await answer(q, tr(lang, 'lang_set'));
      // из настроек: клавиатура под полем ввода — на новом языке (новая карточка меню), настройки — следом
      if (y === 's') {
        await showWidget(db, api, chat.id, await menuScreen(db, uid, lang), lang);
        return showWidget(db, api, chat.id, settingsScreen(lang), lang);
      }
      if (await hasConsent(db, uid)) return showWidget(db, api, chat.id, await menuScreen(db, uid, lang), lang);
      return editWidget(q, consentScreen(lang), lang);
    }
    if (kind === 'consent') {
      await acceptConsent(db, uid);
      await answer(q, L('consent_ok').replace(/<[^>]+>/g, ''));
      // карточка согласия уходит, приходит меню с клавиатурой
      const menu = await menuScreen(db, uid, lang);
      return showWidget(db, api, chat.id, { ...menu, text: L('consent_ok') + '\n\n' + menu.text }, lang);
    }
    // без согласия с условиями играть нельзя: в личке — показать условия, в группе — подсказка
    if (!(await hasConsent(db, uid))) {
      const pl = await langOf(db, uid);
      if (isGroup) return answer(q, tr(pl, 'need_consent', { bot: BOT_USERNAME }), true);
      await answer(q);
      return editWidget(q, consentScreen(pl), pl);
    }

    // статистика: кратко ↔ подробно в той же карточке (:s — открыта из настроек, с кнопкой «Назад»)
    if (kind === 'sx') {
      const back = data.endsWith(':s');
      const sc = await statsScreen(db, uid, lang, { full: x === 'full', back });
      await answer(q);
      return editWidget(q, back ? withBack(sc, lang) : sc, lang);
    }
    if (kind === 'm') {
      if (x === 'auction') {
        await answer(q);
        const roomId = await joinRoom(db, uid, { scope: 'global', scopeId: 0, via: 'bot' });
        await sync(db, api, InputFile, { roomId });
        await postRoom(db, api, InputFile, roomId, chat.id, { userId: uid });
        roomTouched = roomId;
      } else if (x === 'promo') {
        await answer(q);
        await askPrompt(db, api, chat.id, 'promo', L('promo_prompt'), L('b_cancel'));
      } else if (x === 'settings' || SETTINGS_SECTIONS.includes(x)) {
        // настройки и их разделы — в той же карточке
        const s = await section(x, uid, lang);
        await answer(q);
        await editWidget(q, x === 'settings' ? s : withBack(s, lang), lang);
      } else {
        const s = await section(x, uid, lang);
        await answer(q);
        if (s) await showWidget(db, api, chat.id, s, lang);
      }
    } else if (kind === 'bc') {
      // рассылка: выбор аудитории → подтверждение → отправка с прогрессом в этом же сообщении
      if (!u.is_admin) return answer(q, L('bc_admin_only'), true);
      const [, , act, aud] = data.split(':');
      const b = await getBroadcast(db, x);
      if (!b || !q.message) return answer(q);
      const put = (sc) => api.editMessageText({ chat_id: chat.id, message_id: q.message.message_id, text: sc.text, parse_mode: 'HTML', reply_markup: sc.reply_markup }).catch(() => {});
      const pump = async () => {
        const t0 = Date.now();
        for (;;) {
          const n = await pumpBroadcasts(db, api, { limit: 60, budgetMs: 4000 });
          const cur = await getBroadcast(db, b.id);
          await put(statusScreen(cur, lang));
          if (!n || cur.status !== 'sending' || Date.now() - t0 > 16000) break;
        }
      };
      if (act === 'a' && AUDIENCES.includes(aud) && b.status === 'draft') { await answer(q); return put(await confirmScreen(db, b.id, aud, lang)); }
      if (act === 'p' && b.status === 'draft') { await answer(q); return put(await pickScreen(db, b.id, lang)); }
      if (act === 'x') {
        if (b.status === 'draft') await stopBroadcast(db, b.id);
        await answer(q, L('prompt_cancelled'));
        return api.deleteMessage({ chat_id: chat.id, message_id: q.message.message_id }).catch(() => {});
      }
      if (act === 'go' && AUDIENCES.includes(aud)) {
        if (b.status !== 'draft') { await answer(q); return put(statusScreen(b, lang)); }
        if (!(await confirmScreen(db, b.id, aud, lang)).n) return answer(q, L('bc_empty'), true);
        await answer(q, L('bc_sending'));
        await put(statusScreen(await startBroadcast(db, b.id, aud, chat.id, q.message.message_id), lang));
        return pump();
      }
      if (act === 'r') { await answer(q); return b.status === 'sending' ? pump() : put(statusScreen(b, lang)); }
      if (act === 's') { await answer(q, L('bc_stopped')); return put(statusScreen(await stopBroadcast(db, b.id), lang)); }
      return answer(q);
    } else if (kind === 'tk') {
      // задание: для бота и ссылки первое «Проверить» отмечает открытие, награда — после task_wait_s
      const id = Math.floor(Number(x));
      const t = await db.get('SELECT kind FROM tasks WHERE id = :i', { ':i': id });
      if (t && (t.kind === 'bot' || t.kind === 'link')) await openTask(db, uid, id).catch(() => {});
      try {
        const r = await claimTask(db, api, uid, id);
        await answer(q, L('task_ok', { m: money(r.reward) }), true);
      } catch (e) {
        if (toGameError(e)?.code !== 'TASK_WAIT') throw e;
        const w = (await tasksView(db, uid)).items.find((i) => i.id === id)?.wait_s ?? 10;
        return answer(q, L('task_wait_retry', { s: Math.max(1, w) }), true);
      }
      await editWidget(q, await tasksScreen(db, uid, lang), lang);
    } else if (kind === 'ask') {
      await answer(q);
      await askPrompt(db, api, chat.id, 'support', L('support_prompt'), L('b_cancel'));
    } else if (kind === 'cancel') {
      await answer(q, L('prompt_cancelled'));
      await clearPrompt(db, api, chat.id);
      if (q.message) await api.deleteMessage({ chat_id: chat.id, message_id: q.message.message_id }).catch(() => {});
    } else if (kind === 'b') {
      const roomId = Number(x), raise = Number(y);
      const room = await db.get('SELECT * FROM rooms WHERE id = :r', { ':r': roomId });
      if (room?.scope === 'group') {
        const mine = await db.get('SELECT 1 FROM room_members WHERE room_id = :r AND user_id = :u AND left_at IS NULL', { ':r': roomId, ':u': uid });
        if (!mine) await joinRoom(db, uid, { scope: 'group', scopeId: room.scope_id, via: 'bot' });
      }
      const r = await bid(db, uid, roomId, { raise, opId: `cb${q.id}` });
      roomTouched = roomId;
      await answer(q, L('cb_bid', { m: money(r.auction.current_bid) }));
    } else if (kind === 'j') {
      const roomId = await joinRoom(db, uid, { scope: 'group', scopeId: Number(x), via: 'bot' });
      roomTouched = roomId;
      await answer(q, L('cb_joined'));
    } else if (kind === 'l') {
      await leaveRoom(db, uid, Number(x));
      roomTouched = Number(x);
      await answer(q, L('cb_left'));
    } else if (kind === 'gp' || kind === 'c' || kind === 'gup') {
      // гараж теперь в Mini App: старые кнопки ведут туда
      await answer(q);
      await api.sendMessage({ chat_id: chat.id, text: L('b_garage'), reply_markup: { inline_keyboard: [[{ text: L('b_open'), web_app: { url: MINI_APP_URL + '#garage' }, style: 'primary' }]] } });
    } else if (kind === 's') {
      const sold = await sellCar(db, uid, Number(x));
      await answer(q, L('cb_sold', { m: money(sold.amount) }), true);
      if (q.message) {
        const caption = L('car_sold', { m: money(sold.amount), fee: sold.rate / 100 });
        if (q.message.photo) await api.editMessageCaption({ chat_id: chat.id, message_id: q.message.message_id, caption, parse_mode: 'HTML' }).catch(() => {});
        else await api.editMessageText({ chat_id: chat.id, message_id: q.message.message_id, text: caption, parse_mode: 'HTML' }).catch(() => {});
      }
    } else if (kind === 'oc') {
      const o = await openContainer(db, uid, Number(x), `cb${q.id}`);
      const car = await db.get(`SELECT c.*, ${COPIES()} FROM cars c WHERE c.id = :c`, { ':c': o.car_id });
      const uc = await db.get(`SELECT * FROM user_cars WHERE source = 'open' AND source_ref = :i`, { ':i': o.id });
      await answer(q, `${RARITY[car.rarity]?.icon ?? ''} ${car.name}!`);
      const caption = L('cont_open') + '\n\n' + carCardText(car, { lang, autoSold: uc.status === 'sold' ? uc.sold_amount : null });
      const kb = uc.status === 'owned' ? { inline_keyboard: [[{ text: L('b_sell'), callback_data: `s:${uc.id}` }, { text: L('b_garage'), web_app: { url: MINI_APP_URL + '#garage' } }]] } : undefined;
      await sendCar(db, api, InputFile, chat.id, car.id, caption, kb,
        (url) => carRich(car, { lang, imageUrl: url, title: L('cont_open').replace(/<\/?b>/g, ''), autoSold: uc.status === 'sold' ? uc.sold_amount : null }));
    } else if (kind === 'pv' || kind === 'pn') {
      // PvP: подтверждение соперника, найденного в фоне
      const v = await pvpConfirm(db, uid, Number(x), kind === 'pv');
      await answer(q, kind === 'pn' ? L('cb_pvp_no') : v.status === 'picking' ? L('cb_pvp_ok') : L('cb_pvp_wait'), kind === 'pv');
      if (q.message) await api.editMessageReplyMarkup({ chat_id: chat.id, message_id: q.message.message_id,
        reply_markup: { inline_keyboard: kind === 'pv' ? [[{ text: L('b_pvp_open'), web_app: { url: MINI_APP_URL + '#pvp' } }]] : [] } }).catch(() => {});
    } else if (kind === 'oa' || kind === 'od') {
      const o = await answerOffer(db, uid, Number(x), kind === 'oa');
      await answer(q, kind === 'oa' ? L('cb_offer_ok', { m: money(o.price) }) : L('cb_offer_no'), true);
      if (q.message) await api.editMessageReplyMarkup({ chat_id: chat.id, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
    } else if (kind === 'bonus') {
      const b = await claimBonus(db, uid);
      await answer(q, `🎁 +${money(b.amount)}`, true);
      await editScreen(q, await profileScreen(db, uid, lang), lang);
    } else if (kind === 'vip') {
      await buyVip(db, uid);
      await answer(q, L('cb_vip'), true);
    } else if (kind === 'buy') {
      const r = await buyLot(db, uid, Number(x), `cb${q.id}`);
      await answer(q, L('cb_lot', { t: r.lot.title }), true);
    } else if (kind === 'st') {
      const inv = await invoiceParams(db, uid, x);
      await answer(q);
      await api.sendInvoice({ chat_id: chat.id, ...inv });
    } else if (kind === 'top') {
      await answer(q);
      await editScreen(q, await topScreen(db, lang, x), lang);
    } else {
      await answer(q);
    }
  } catch (e) {
    const ge = toGameError(e);
    if (!ge) { await answer(q, L('cb_error'), true); throw e; }
    await answer(q, '❗️ ' + errText(ge, await settings(db), lang), true);
  }
  await sync(db, api, InputFile, { roomId: roomTouched, limit: 3 });
}
