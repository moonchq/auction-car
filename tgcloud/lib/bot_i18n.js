// lib/bot_i18n.js — тексты бота на двух языках. Основной язык — английский:
// пока игрок не выбрал язык, бот пишет по-английски. В тексте только эмодзи, у которых есть
// премиум-версия (lib/premium_emoji.js) — при отправке они заменяются анимированными.
import { fill } from './texts.js';

export const LANGS = ['en', 'ru'];
export const normLang = (l) => (l === 'ru' ? 'ru' : 'en');

const T = {
  en: {
    // ---------- онбординг ----------
    greet: '👋 Hi{name}!\n\n<b>Cargoo</b> is a game about cars from containers.\n\n🔥 <b>Auction</b> — bid on containers in live rooms, a random car hides inside.\n🚗 <b>Garage</b> — collect, tune, sell and trade your cars.\n🏁 <b>Races</b> — race for money, specs and tuning decide.\n\nThe bot and the Mini App are one game.',
    choose_lang: '🌎 <b>Choose your language</b>\nВыберите язык',
    consent: '📝 <b>One last step</b>\n\nPlease read the <a href="{terms}">Terms of Use</a> and the <a href="{privacy}">Privacy Policy</a> of the Cargoo bot and Mini App.\n\nTap «Accept» to confirm you agree with them.',
    consent_ok: '✅ Thanks! Welcome to <b>Cargoo</b>.',
    need_consent: 'First open @{bot} and accept the Terms of Use',
    b_terms: '📝 Terms of Use', b_privacy: '🔐 Privacy Policy', b_accept: '✅ Accept',
    // ---------- меню ----------
    menu: '🏎 <b>Cargoo</b> — cars from containers\n<blockquote>💰 Balance · <b>{balance}</b>\n🚗 Garage · <b>{owned}/{cap}</b>\n🏆 Rank · <b>#{place}</b></blockquote>{bonus}',
    menu_bonus: '\n🎁 Bonus <b>{amount}</b> is ready — /bonus',
    b_play: '🎮 Play', b_auction: '🔥 Auction', b_top: '🏆 Top', b_profile: '👤 Profile', b_ref: '🤝 Referral',
    b_settings: '🧰 Settings', b_back: '👈 Back', b_menu: '🏠 Menu', b_open: '🎮 Open in game', b_bonus: '🎁 Claim {amount}',
    // ---------- настройки ----------
    settings: '🧰 <b>Settings</b>\n<blockquote>🌎 Language · <b>English</b></blockquote>Choose a section on the keyboard below.',
    b_lang: '🌎 Language: English', b_howto: '📖 How to play?', b_promo: '🎫 Promo code', b_help: '💡 Help',
    b_rules: '📝 Rules', b_stats: '📊 Statistics', b_groups: '👥 Groups', b_support: '💬 Support',
    lang_set: '🌎 Language: English',
    howto: '📖 <b>How to play</b>\n\n<b>1. Auction.</b> Join a room and bid. The last bid takes the container, a random car is inside. A bid in the last seconds extends the timer.\n<b>2. Garage.</b> Cars go to your garage: tune them, sell them to the state, list them on the market or trade with players.\n<b>3. Upgrader.</b> Put cheaper cars in and try your luck for a more expensive one.\n<b>4. Races.</b> Pick a track, a car and a stake — the car drives itself, specs and tuning decide.\n<b>5. Battle Pass.</b> Earn points for playing and claim rewards level by level.\n\n💸 A bid is charged at once; if someone outbids you, the money comes back.',
    help: '💡 <b>Help</b>\n\n<b>Commands</b>\n/start — menu\n/play — join the auction\n/bet 7500 — place a bid\n/leave — leave the room\n/profile · /top · /bonus\n/promo CODE — activate a promo code\n/transfer @player 5000 — send money\n/report text — report a problem\n/paysupport — help with a payment\n\nIn a group: add the bot and send /play — the group gets its own room.',
    rules: '📝 <b>Rules</b>\n\n1. Several Telegram accounts are allowed — but not for abuse, manipulation or fraud.\n2. No bots, scripts or exploiting bugs. Found a bug — report it in Support.\n3. Game money and cars have no real value and cannot be exchanged for real money.\n4. Purchases with Telegram Stars are final, except where the law or Telegram rules require a refund. Payment problem — /paysupport.\n5. Be polite in groups: no spam, scams or insults.\n6. Breaking the rules may lead to restrictions, removal of unfair rewards or a ban.\n\nFull text: <a href="{terms}">Terms of Use</a> · <a href="{privacy}">Privacy Policy</a>',
    stats: '📊 <b>Statistics</b>\n<blockquote><b>You</b>\n🔥 Bids <b>{bids}</b> · 🏆 Wins <b>{wins}</b>\n🎁 Containers opened <b>{opened}</b>\n🚗 Cars got <b>{got}</b> · sold <b>{sold}</b>\n💰 Earned <b>{earned}</b> · spent <b>{spent}</b>\n🤝 Friends invited <b>{refs}</b></blockquote><blockquote><b>Game</b>\n👥 Players <b>{players}</b>\n🚗 Cars in garages <b>{cars}</b>\n🔥 Auctions played <b>{auctions}</b>\n🏁 Races <b>{races}</b></blockquote>',
    groups: '👥 <b>Groups</b>\n\nAdd the bot to your group and send /play — the group gets its own auction room. Bids are placed with buttons under the message.\n\nGroup admins: /stop — stop after the current container, /lang — switch the bot language in the group.{list}',
    groups_list: '\n\n<b>Groups playing now</b>\n{items}',
    b_add_group: '➕ Add to group',
    support: '💬 <b>Support</b>\n\nTap the button and describe your problem or idea in one message — the developers will reply right here.',
    b_write: '✍️ Write to support',
    support_prompt: '💬 Describe your problem or idea in one message:',
    support_ok: '📨 Thanks! Your message has been sent to the developers — the reply will come here.',
    promo_prompt: '🎫 Send the promo code in reply to this message:',
    promo_ok: '🎉 Promo code activated: {items}.',
    promo_money: '{m}', promo_container: '🎁 container ×{n}', promo_vip: '👑 VIP', promo_car: '🚗 car', promo_done: 'done',
    // ---------- профиль, топ, рефералы ----------
    profile: '👤 <b>{nick}</b>{vip}\n<blockquote>💰 Balance · <b>{balance}</b>\n🏆 Rank · <b>#{place}</b>\n🚗 Garage · <b>{owned}/{cap}</b> · {value}</blockquote>{best}\n🔥 Wins <b>{wins}</b> · 🎁 Containers <b>{opened}</b>',
    profile_best: '\n⭐️ Best car: {icon} <b>{name}</b> · {price}\n',
    top_balance: '💰 <b>Richest players</b>', top_garage: '🚗 <b>Most expensive garages</b>', top_wins: '🏆 <b>Most auction wins</b>',
    top_empty: 'Nobody here yet', b_t_balance: '💰 Balance', b_t_garage: '🚗 Garage', b_t_wins: '🏆 Wins',
    ref: '🤝 <b>Invite friends</b>\n<blockquote>🎁 You get <b>{inviter}</b>, your friend gets <b>{invited}</b>\n💰 Friend\'s first purchase — <b>+{first}</b> to you\n💜 Every {every} friends — an epic car</blockquote>Invited: <b>{count}</b>\n<code>{link}</code>',
    b_share: '📤 Share', share_text: 'Join the car auction in Cargoo!',
    // ---------- сообщения ----------
    banned: '❌ Your account is blocked.',
    private_only: 'This works in a private chat: @{bot}',
    bet_ok: '✅ Bid <b>{m}</b> accepted.',
    bet_first: 'Join a room first: /play',
    left: '👋 You left the room.', not_in_room: 'You are not in a room.',
    stop_admins: 'Only group admins can stop the auction.',
    stopped: '🚩 The auction will stop after the current container. Start again — /play',
    group_added: '🔥 <b>Cargoo</b> is now in this group!\n\nSend /play to open the group room. Bids are placed with buttons — the last bid takes the container with a car.',
    group_lang: '🌎 Bot language in this group: English',
    bonus_ok: '🎁 Bonus <b>{m}</b> received! The next one — at 00:00 or 12:00 Moscow time.',
    transfer_usage: 'Transfer: <code>/transfer @player 5000</code>',
    transfer_ok: '💸 Sent {m} to {to}. They get {net} (fee {fee}).',
    report_usage: 'Describe the problem or idea in one message:\n<code>/report the garage does not open</code>',
    error: '❗️ {e}',
    cb_bid: '✅ Your bid {m}', cb_joined: '🎮 You are in! Bid with the buttons under the message.', cb_left: '👋 You left the room',
    cb_sold: '💰 Sold for {m}', car_sold: '✅ The car is sold for <b>{m}</b> (fee {fee}%).', not_found: 'Car not found',
    cb_garage: '🚗 Garage expanded to {n} slots for {m}', cb_offer_ok: '✅ The car is yours for {m}', cb_offer_no: 'Offer declined',
    cb_vip: '👑 VIP activated forever!', cb_lot: '🎁 «{t}» bought!', cb_error: 'Error, please try again', cont_open: '🎁 <b>Container opened!</b>',
    b_sell: '💰 Sell', b_sell_for: '💰 Sell for {m}', b_garage: '🚗 Garage', b_to_garage: '🚗 To garage', b_buy: '✅ Buy', b_decline: '❌ Decline', b_races: '🏁 Races',
    // ---------- аукцион ----------
    room_head: '🔥 <b>AUCTION</b> · room #{n} · 👥 {count}/{max}',
    room_wait: '<blockquote>⏳ Waiting for players…</blockquote>',
    room_bid: '💰 <b>{m}</b> — {nick}', room_start: '💰 Start price <b>{m}</b> · no bids yet',
    room_left: '⏳ <b>{s}s</b> · next bid from {m}',
    room_hint_group: '<i>⚡️ Tap a button to join and bid · a bid in the last seconds extends the timer</i>',
    room_hint: '<i>⚡️ A bid in the last seconds extends the timer · {k} containers without a bid — you leave the room</i>',
    room_sold: '<blockquote>🏆 <b>Sold!</b> {nick} · <b>{m}</b>\n{icon} Inside: <b>{car}</b>\n{rarity} · value <b>{price}</b></blockquote>',
    room_nobids: '<blockquote>😴 <b>No bids</b> — nobody took it</blockquote>', room_nobids_car: '<blockquote>😴 <b>No bids</b> — nobody took it\n{icon} It had: <b>{car}</b>\n{rarity} · value <b>{price}</b></blockquote>', room_cancel: '<blockquote>Cancelled</blockquote>',
    room_next: '⏳ Next container in <b>{s}s</b>…', room_closed: '🚩 The room is closed.',
    b_join: '🎮 Play', b_leave: '👋 Leave', b_app: '🎮 Open game',
    // ---------- машина ----------
    car_exclusive: ' · 💎 EXCLUSIVE', car_speed: '🏁 {v} km/h · 0–100 in {a}s', car_power: '⚡️ {p} hp · 🎯 handling {h} · 💪 reliability {r}',
    car_price: '💰 Value: <b>{m}</b>', car_autosold: '💸 Garage is full — the car was sold at once for <b>{m}</b>',
    car_quick: '⚡️ Quick sale', car_state: '🏛 Sale to the state', car_sale: '{k}: <b>{m}</b> (fee {fee}%)',
    // ---------- уведомления ----------
    n_won: '🏆 <b>The container is yours for {m}!</b>\n{icon} Inside:',
    n_kicked: '😴 You missed several containers in a row and left the room. Send /play to come back.',
    n_offer: '🤝 {nick} offers to sell you a car:\n{icon} <b>{car}</b> (value {value})\nPrice: <b>{m}</b>\n\nThe offer is valid for 15 minutes.',
    n_offer_ok: '✅ {car} is sold for {m}. You received <b>{net}</b> (fee {fee}%).', n_offer_no: '❌ The buyer declined {car}.',
    n_race: '🏁 {nick} accepted your challenge!\n{res}: {a}s vs {b}s. Stake {m}.', n_race_won: '🏆 You won', n_race_lost: '😔 You lost',
    n_market: '🛒 {car} was bought on the market for {m}. You received <b>{net}</b>.',
    n_reply: '📬 <b>Reply to your message #{id}</b>\n<i>{q}</i>\n\n{a}',
    n_transfer: '💸 {nick} sent you <b>{m}</b>.',
    // ---------- оплата ----------
    pay_dup: '✅ This purchase is already credited.', pay_refund: '🔄 You already have this item or it is unavailable — the Stars are refunded.',
    pay_vip: '👑 <b>VIP forever is active!</b>{car} More garage slots, lower fees and a bigger bonus.', pay_vip_car: ' <b>{car}</b> is already in your garage.',
    pay_bp: '🏆 <b>Premium Battle Pass unlocked!</b>{car} Claim premium rewards in the Battle Pass section.', pay_bp_car: ' <b>{car}</b> is already in your garage.',
    pay_bpdx: '💎 <b>Deluxe unlocked:</b> +{n} Battle Pass levels!{car}', pay_bpdx_car: ' Legendary <b>{car}</b> is already in your garage.',
    pay_bplvl: '🆙 <b>Battle Pass level unlocked!</b> Claim the reward.',
    pay_cos: '✨ <b>{kind} «{name}»</b> is yours and already equipped — all players see it.', pay_frame: 'Frame', pay_bg: 'Background',
    pay_money: '💰 <b>+{m}</b> to your balance. Thanks for the purchase!',
    pay_prompt: '⭐️ <b>Payment support</b>\nDescribe the problem with your purchase in one message (what you bought and when) — reply to this message:',
    pay_ok: '📨 Thanks! Your payment request has been sent — we will reply here. You can also write to moonchq@proton.me.',
    room_box: '<blockquote>🎁 <b>{name}</b>\n{chances}</blockquote>',
    room_live: '<blockquote>💰 Bid · <b>{m}</b>\n👤 Leader · {nick}\n⏳ Left · <b>{s}s</b>\n🆙 Next bid · from <b>{next}</b></blockquote>',
    room_live_none: '<blockquote>💰 Start price · <b>{m}</b>\n👤 No bids yet — be the first!\n⏳ Left · <b>{s}s</b></blockquote>',
    room_bids: '<b>Last bids</b>\n{items}',
  },
  ru: {
    greet: '👋 Привет{name}!\n\n<b>Cargoo</b> — игра про машины из контейнеров.\n\n🔥 <b>Аукцион</b> — торгуйся за контейнеры в живых комнатах, внутри случайная машина.\n🚗 <b>Гараж</b> — собирай, тюнингуй, продавай и меняйся машинами.\n🏁 <b>Гонки</b> — заезды на деньги, решают характеристики и тюнинг.\n\nБот и приложение — одна игра.',
    choose_lang: '🌎 <b>Choose your language</b>\nВыберите язык',
    consent: '📝 <b>Последний шаг</b>\n\nОзнакомься с <a href="{terms}">Условиями использования</a> и <a href="{privacy}">Политикой конфиденциальности</a> бота и Mini App Cargoo.\n\nНажми «Принять», чтобы подтвердить согласие с ними.',
    consent_ok: '✅ Спасибо! Добро пожаловать в <b>Cargoo</b>.',
    need_consent: 'Сначала открой @{bot} и прими условия использования',
    b_terms: '📝 Условия', b_privacy: '🔐 Конфиденциальность', b_accept: '✅ Принять',
    menu: '🏎 <b>Cargoo</b> — машины из контейнеров\n<blockquote>💰 Баланс · <b>{balance}</b>\n🚗 Гараж · <b>{owned}/{cap}</b>\n🏆 Рейтинг · <b>#{place}</b></blockquote>{bonus}',
    menu_bonus: '\n🎁 Бонус <b>{amount}</b> готов — /bonus',
    b_play: '🎮 Играть', b_auction: '🔥 Аукцион', b_top: '🏆 Топ', b_profile: '👤 Профиль', b_ref: '🤝 Рефералы',
    b_settings: '🧰 Настройки', b_back: '👈 Назад', b_menu: '🏠 Меню', b_open: '🎮 Открыть в игре', b_bonus: '🎁 Забрать {amount}',
    settings: '🧰 <b>Настройки</b>\n<blockquote>🌎 Язык · <b>Русский</b></blockquote>Выбери раздел на клавиатуре ниже.',
    b_lang: '🌎 Язык: Русский', b_howto: '📖 Как играть?', b_promo: '🎫 Промокод', b_help: '💡 Помощь',
    b_rules: '📝 Правила', b_stats: '📊 Статистика', b_groups: '👥 Группы', b_support: '💬 Поддержка',
    lang_set: '🌎 Язык: Русский',
    howto: '📖 <b>Как играть</b>\n\n<b>1. Аукцион.</b> Войди в комнату и ставь. Последняя ставка забирает контейнер, внутри случайная машина. Ставка в последние секунды продлевает торги.\n<b>2. Гараж.</b> Машины попадают в гараж: тюнингуй, продавай государству, выставляй на рынок или меняйся с игроками.\n<b>3. Апгрейдер.</b> Отдай машины подешевле и попробуй получить дорогую.\n<b>4. Гонки.</b> Выбери трассу, машину и ставку — машина едет сама, решают характеристики и тюнинг.\n<b>5. Battle Pass.</b> Получай очки за игру и забирай награды по уровням.\n\n💸 Ставка списывается сразу; перебили — деньги возвращаются.',
    help: '💡 <b>Помощь</b>\n\n<b>Команды</b>\n/start — меню\n/play — войти в аукцион\n/bet 7500 — ставка\n/leave — выйти из комнаты\n/profile · /top · /bonus\n/promo КОД — промокод\n/transfer @игрок 5000 — перевод\n/report текст — сообщить о проблеме\n/paysupport — помощь с оплатой\n\nВ группе: добавь бота и напиши /play — у группы будет своя комната.',
    rules: '📝 <b>Правила</b>\n\n1. Несколько аккаунтов Telegram можно — но не для злоупотреблений, манипуляций и мошенничества.\n2. Нельзя ботов, скрипты и баги. Нашёл баг — напиши в поддержку.\n3. Игровые деньги и машины не имеют реальной ценности и не обмениваются на настоящие деньги.\n4. Покупки за Telegram Stars окончательны, кроме случаев, когда возврат требуют закон или правила Telegram. Проблема с оплатой — /paysupport.\n5. В группах — без спама, мошенничества и оскорблений.\n6. За нарушения — ограничения, изъятие нечестных наград или блокировка.\n\nПолный текст: <a href="{terms}">Условия использования</a> · <a href="{privacy}">Политика конфиденциальности</a>',
    stats: '📊 <b>Статистика</b>\n<blockquote><b>Ты</b>\n🔥 Ставок <b>{bids}</b> · 🏆 Побед <b>{wins}</b>\n🎁 Открыто контейнеров <b>{opened}</b>\n🚗 Машин получено <b>{got}</b> · продано <b>{sold}</b>\n💰 Заработано <b>{earned}</b> · потрачено <b>{spent}</b>\n🤝 Приглашено друзей <b>{refs}</b></blockquote><blockquote><b>Игра</b>\n👥 Игроков <b>{players}</b>\n🚗 Машин в гаражах <b>{cars}</b>\n🔥 Разыграно контейнеров <b>{auctions}</b>\n🏁 Гонок <b>{races}</b></blockquote>',
    groups: '👥 <b>Группы</b>\n\nДобавь бота в свою группу и напиши /play — у группы будет своя комната аукциона. Ставки — кнопками под сообщением.\n\nАдминам группы: /stop — остановить после текущего контейнера, /lang — сменить язык бота в группе.{list}',
    groups_list: '\n\n<b>Где сейчас играют</b>\n{items}',
    b_add_group: '➕ Добавить в группу',
    support: '💬 <b>Поддержка</b>\n\nНажми кнопку и опиши проблему или идею одним сообщением — разработчики ответят прямо здесь.',
    b_write: '✍️ Написать в поддержку',
    support_prompt: '💬 Опиши проблему или идею одним сообщением:',
    support_ok: '📨 Спасибо! Сообщение отправлено разработчикам — ответ придёт сюда.',
    promo_prompt: '🎫 Отправь промокод ответом на это сообщение:',
    promo_ok: '🎉 Промокод активирован: {items}.',
    promo_money: '{m}', promo_container: '🎁 контейнер ×{n}', promo_vip: '👑 VIP', promo_car: '🚗 машина', promo_done: 'готово',
    profile: '👤 <b>{nick}</b>{vip}\n<blockquote>💰 Баланс · <b>{balance}</b>\n🏆 Рейтинг · <b>#{place}</b>\n🚗 Гараж · <b>{owned}/{cap}</b> · {value}</blockquote>{best}\n🔥 Побед <b>{wins}</b> · 🎁 Контейнеров <b>{opened}</b>',
    profile_best: '\n⭐️ Лучшая машина: {icon} <b>{name}</b> · {price}\n',
    top_balance: '💰 <b>Самые богатые</b>', top_garage: '🚗 <b>Самые дорогие гаражи</b>', top_wins: '🏆 <b>Больше всех побед</b>',
    top_empty: 'Пока пусто', b_t_balance: '💰 Баланс', b_t_garage: '🚗 Гараж', b_t_wins: '🏆 Победы',
    ref: '🤝 <b>Приглашай друзей</b>\n<blockquote>🎁 Тебе <b>{inviter}</b>, другу <b>{invited}</b>\n💰 Первая покупка друга — ещё <b>+{first}</b> тебе\n💜 Каждые {every} друзей — эпическая машина</blockquote>Приглашено: <b>{count}</b>\n<code>{link}</code>',
    b_share: '📤 Поделиться', share_text: 'Залетай на аукцион машин в Cargoo!',
    banned: '❌ Аккаунт заблокирован.',
    private_only: 'Это работает в личке: @{bot}',
    bet_ok: '✅ Ставка <b>{m}</b> принята.',
    bet_first: 'Сначала войди в комнату: /play',
    left: '👋 Ты вышел из комнаты.', not_in_room: 'Ты не в комнате.',
    stop_admins: 'Останавливать аукцион могут только админы группы.',
    stopped: '🚩 Аукцион остановится после текущего контейнера. Запустить снова — /play',
    group_added: '🔥 <b>Cargoo</b> теперь в этой группе!\n\nНапиши /play — откроется комната группы. Ставки — кнопками под сообщением, последняя ставка забирает контейнер с машиной.',
    group_lang: '🌎 Язык бота в этой группе: русский',
    bonus_ok: '🎁 Бонус <b>{m}</b> зачислен! Следующий — в 00:00 или 12:00 по Москве.',
    transfer_usage: 'Перевод: <code>/transfer @игрок 5000</code>',
    transfer_ok: '💸 Переведено {m} игроку {to}. Получит {net} (комиссия {fee}).',
    report_usage: 'Опиши проблему или идею одним сообщением:\n<code>/report не открывается гараж</code>',
    error: '❗️ {e}',
    cb_bid: '✅ Твоя ставка {m}', cb_joined: '🎮 Ты в игре! Ставь кнопками под сообщением.', cb_left: '👋 Ты вышел из комнаты',
    cb_sold: '💰 Продано за {m}', car_sold: '✅ Машина продана за <b>{m}</b> (комиссия {fee}%).', not_found: 'Машина не найдена',
    cb_garage: '🚗 Гараж расширен до {n} мест за {m}', cb_offer_ok: '✅ Машина твоя за {m}', cb_offer_no: 'Предложение отклонено',
    cb_vip: '👑 VIP активирован навсегда!', cb_lot: '🎁 «{t}» куплено!', cb_error: 'Ошибка, попробуй ещё раз', cont_open: '🎁 <b>Контейнер открыт!</b>',
    b_sell: '💰 Продать', b_sell_for: '💰 Продать за {m}', b_garage: '🚗 Гараж', b_to_garage: '🚗 В гараж', b_buy: '✅ Купить', b_decline: '❌ Отказаться', b_races: '🏁 Гонки',
    room_head: '🔥 <b>АУКЦИОН</b> · комната №{n} · 👥 {count}/{max}',
    room_wait: '<blockquote>⏳ Ждём игроков…</blockquote>',
    room_bid: '💰 <b>{m}</b> — {nick}', room_start: '💰 Стартовая цена <b>{m}</b> · ставок нет',
    room_left: '⏳ <b>{s} с</b> · следующая ставка от {m}',
    room_hint_group: '<i>⚡️ Нажми кнопку, чтобы войти и поставить · ставка в последние секунды продлевает торги</i>',
    room_hint: '<i>⚡️ Ставка в последние секунды продлевает торги · {k} контейнера без ставки — выход из комнаты</i>',
    room_sold: '<blockquote>🏆 <b>Продано!</b> {nick} · <b>{m}</b>\n{icon} Внутри: <b>{car}</b>\n{rarity} · стоимость <b>{price}</b></blockquote>',
    room_nobids: '<blockquote>😴 <b>Без ставок</b> — никто не забрал</blockquote>', room_nobids_car: '<blockquote>😴 <b>Без ставок</b> — никто не забрал\n{icon} Внутри было: <b>{car}</b>\n{rarity} · стоимость <b>{price}</b></blockquote>', room_cancel: '<blockquote>Отменён</blockquote>',
    room_next: '⏳ Следующий контейнер через <b>{s} с</b>…', room_closed: '🚩 Комната закрыта.',
    b_join: '🎮 Играть', b_leave: '👋 Выйти', b_app: '🎮 Открыть игру',
    car_exclusive: ' · 💎 ЭКСКЛЮЗИВ', car_speed: '🏁 {v} км/ч · 0–100 за {a} с', car_power: '⚡️ {p} л.с. · 🎯 управляемость {h} · 💪 надёжность {r}',
    car_price: '💰 Стоимость: <b>{m}</b>', car_autosold: '💸 Гараж полон — машина сразу продана за <b>{m}</b>',
    car_quick: '⚡️ Быстрая продажа', car_state: '🏛 Продажа государству', car_sale: '{k}: <b>{m}</b> (комиссия {fee}%)',
    n_won: '🏆 <b>Контейнер твой за {m}!</b>\n{icon} Внутри:',
    n_kicked: '😴 Ты пропустил несколько контейнеров подряд и вышел из комнаты. Напиши /play, чтобы вернуться.',
    n_offer: '🤝 {nick} предлагает купить машину:\n{icon} <b>{car}</b> (стоимость {value})\nЦена: <b>{m}</b>\n\nПредложение действует 15 минут.',
    n_offer_ok: '✅ {car} продана за {m}. Тебе зачислено <b>{net}</b> (комиссия {fee}%).', n_offer_no: '❌ Покупатель отказался от {car}.',
    n_race: '🏁 {nick} принял твой вызов!\n{res}: {a} с против {b} с. Ставка {m}.', n_race_won: '🏆 Ты победил', n_race_lost: '😔 Ты проиграл',
    n_market: '🛒 На рынке купили {car} за {m}. Тебе зачислено <b>{net}</b>.',
    n_reply: '📬 <b>Ответ на твоё сообщение №{id}</b>\n<i>{q}</i>\n\n{a}',
    n_transfer: '💸 {nick} перевёл тебе <b>{m}</b>.',
    pay_dup: '✅ Эта покупка уже зачислена.', pay_refund: '🔄 Этот товар у тебя уже есть или стал недоступен — звёзды возвращены.',
    pay_vip: '👑 <b>VIP навсегда активирован!</b>{car} Больше мест в гараже, ниже комиссии и бонус побольше.', pay_vip_car: ' <b>{car}</b> уже в гараже.',
    pay_bp: '🏆 <b>Премиум Battle Pass открыт!</b>{car} Забирай премиум-награды в разделе Battle Pass.', pay_bp_car: ' Машина <b>{car}</b> уже в гараже.',
    pay_bpdx: '💎 <b>Делюкс открыт:</b> +{n} уровней Battle Pass!{car}', pay_bpdx_car: ' Легендарная <b>{car}</b> уже в гараже.',
    pay_bplvl: '🆙 <b>Уровень Battle Pass открыт!</b> Забери награду.',
    pay_cos: '✨ <b>{kind} «{name}»</b> твой и уже надет — его видят все игроки.', pay_frame: 'Рамка', pay_bg: 'Фон',
    pay_money: '💰 <b>+{m}</b> на баланс. Спасибо за покупку!',
    pay_prompt: '⭐️ <b>Помощь с оплатой</b>\nОпиши проблему с покупкой одним сообщением (что купил и когда) — ответом на это сообщение:',
    pay_ok: '📨 Спасибо! Обращение по оплате отправлено — ответ придёт сюда. Можно также написать на moonchq@proton.me.',
    room_box: '<blockquote>🎁 <b>{name}</b>\n{chances}</blockquote>',
    room_live: '<blockquote>💰 Ставка · <b>{m}</b>\n👤 Лидер · {nick}\n⏳ Осталось · <b>{s} с</b>\n🆙 Следующая · от <b>{next}</b></blockquote>',
    room_live_none: '<blockquote>💰 Стартовая цена · <b>{m}</b>\n👤 Ставок нет — будь первым!\n⏳ Осталось · <b>{s} с</b></blockquote>',
    room_bids: '<b>Последние ставки</b>\n{items}',
  },
};

// tr(lang, key, vars) — текст на языке игрока (нет перевода — английский)
export const tr = (lang, key, vars = {}) => fill(T[normLang(lang)][key] ?? T.en[key] ?? key, vars);

// названия из базы (контейнеры, страны) хранятся по-русски — для английского переводим
const NAMES_EN = {"Японский контейнер": "Japanese container", "Немецкий контейнер": "German container", "Американский контейнер": "American container", "Итальянский контейнер": "Italian container", "Российский контейнер": "Russian container", "Китайский контейнер": "Chinese container", "Французский контейнер": "French container", "Контейнер «Весь мир»": "“Whole world” container", "Контейнер «Неизвестный»": "“Unknown” container", "Британский контейнер": "British container", "Япония": "Japan", "Германия": "Germany", "США": "USA", "Италия": "Italy", "Россия": "Russia", "Китай": "China", "Франция": "France", "Другие страны": "Other countries", "Великобритания": "United Kingdom", "Неизвестный": "Unknown"};
export const nameL = (lang, s) => (normLang(lang) === 'en' ? NAMES_EN[s] ?? s : s);

export const RARITY_NAME = {
  en: { common: 'Common', rare: 'Rare', epic: 'Epic', mythic: 'Legendary', mystic: 'Mystic' },
  ru: { common: 'Обычная', rare: 'Редкая', epic: 'Эпическая', mythic: 'Легендарная', mystic: 'Мистическая' },
};
export const rarityName = (lang, r) => RARITY_NAME[normLang(lang)][r] ?? r;

// язык игрока: выбранный в боте или в Mini App, иначе английский
export async function langOf(db, uid) {
  const r = await db.get('SELECT lang FROM user_settings WHERE user_id = :u', { ':u': uid }).catch(() => null);
  return normLang(r?.lang ?? 'en');
}
// язык чата: личка — язык игрока, группа — язык группы (по умолчанию английский)
export async function chatLang(db, chatId) {
  if (Number(chatId) > 0) return langOf(db, Number(chatId));
  const g = await db.get('SELECT lang FROM groups WHERE chat_id = :c', { ':c': chatId }).catch(() => null);
  return normLang(g?.lang ?? 'en');
}
