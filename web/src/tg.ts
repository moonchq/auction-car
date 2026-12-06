// Связь с Telegram и серверными функциями (endpoints) — те же данные, что у бота.
import { t } from './i18n';
import { fx } from './sound';
declare global {
  interface Window { Telegram?: any }
}

export const tg: any = window.Telegram?.WebApp;

export class ApiError extends Error {
  vars?: Record<string, string>;
  code: string;
  constructor(code: string, message?: string) { super(message || code); this.code = code; }
}

const MESSAGES: Record<string, string> = {
  INSUFFICIENT_FUNDS: 'Не хватает денег',
  BID_TOO_LOW: 'Ставка — от {min_bid} и выше текущей хотя бы на {bet_step}',
  AUCTION_OVER: 'Контейнер уже закрыт — ждём следующий',
  NOT_IN_ROOM: 'Сначала войдите в комнату',
  ROOM_BUSY: 'Комнаты переполнены, попробуйте ещё раз',
  GROUP_AUCTION_OFF: 'В этой группе аукцион выключен',
  USER_BANNED: 'Аккаунт заблокирован',
  CAR_NOT_FOUND: 'Машина не найдена или уже продана',
  CAR_SOLD: 'Машина уже продана',
  CAR_LOCKED: 'Машина закреплена замком — сначала снимите замок',
  TUNE_MAX: 'Этот узел уже на максимуме',
  BAD_TUNE: 'Не получилось улучшить, попробуйте ещё раз',
  BAD_ITEMS: 'Выберите от 1 до {upgrade_max_items} своих машин',
  BAD_TARGET: 'Эту машину нельзя выбрать',
  TARGET_TOO_CHEAP: 'Цель должна быть дороже ставки',
  CHANCE_TOO_LOW: 'Слишком низкий шанс — добавьте машин или выберите цель дешевле',
  BAD_UPGRADE: 'Апгрейд не удался, попробуйте ещё раз',
  GARAGE_FULL: 'Гараж покупателя полон',
  GARAGE_MAX: 'Гараж уже максимального размера',
  BAD_TIER: 'Это расширение уже куплено',
  NO_CONTAINER: 'Такого контейнера нет',
  CONTAINER_EMPTY: 'В контейнере нет машин',
  RECIPIENT_NOT_FOUND: 'Игрок не найден — он должен хотя бы раз зайти в игру',
  SELF_TRANSFER: 'Нельзя переводить самому себе',
  BAD_AMOUNT: 'Неверная сумма',
  BONUS_TAKEN: 'Бонус уже получен',
  BONUS_TOO_EARLY: 'Бонус выдаётся в {hours}',
  BONUS_RICH: 'Бонус только при балансе меньше {bonus_cap} (VIP — {bonus_cap_vip})',
  MARKET_RARITY: 'На рынке продаются только эпические и легендарные машины',
  BP_NO_SEASON: 'Сезон Battle Pass сейчас не идёт',
  BP_LOCKED: 'Этот уровень ещё не открыт',
  BP_NOT_PREMIUM: 'Нужен премиум Battle Pass',
  SKILL_MAX: 'Навык уже максимальный',
  BAD_STAKE: 'Ставка в гонке — от {race_min_stake} до {race_max_stake}',
  RACE_CLOSED: 'Вызов уже закрыт',
  SELF_RACE: 'Нельзя принять свой вызов',
  HOST_CAR_GONE: 'У соперника больше нет этой машины — вызов отменён',
  TOO_MANY_RACES: 'Не больше 3 открытых вызовов',
  DRIVE_CLOSED: 'Этот заезд уже закрыт',
  DRIVE_ACTIVE: 'Сначала закончите текущий заезд',
  PVP_BUSY: "У вас уже идёт гонка 1 на 1",
  PVP_SEARCH_LOCKED: "Поиск на паузе 10 минут: три найденных соперника подряд не были подтверждены",
  NO_CARS: "Для гонки нужна хотя бы одна машина в гараже",
  STAKE_REVIEW: "Гонки на ставку временно недоступны — идёт проверка. Гонки в режиме ELO доступны",
  PVP_NOT_FOUND: "Гонка не найдена",
  PVP_NOT_PICKING: "Выбор машины уже закончился",
  PVP_CHALLENGE_NOT_FOUND: "Вызов не найден",
  PVP_NOT_FRIEND: "Позвать можно только друга из списка",
  PVP_CLASS: "Эта машина выше класса гонки — выберите машину своего класса",
  PVP_CHALLENGER_STAKE: "У вызвавшего сейчас не хватает денег на ставку или его ставки временно недоступны",
  PVP_CHALLENGE_CLOSED: "Вызов уже принят или истёк",
  XP_LIMIT: "Опыт можно купить только до 30 уровня",
  XP_PRICE: "Цена изменилась — попробуйте ещё раз",
  XP_CHANGED: "Опыт изменился — попробуйте ещё раз",
  PVP_LEGACY_CLOSED: "Старые вызовы закрыты — играйте в гонки 1 на 1",
  PAIR_STAKE_LIMIT: "С этим соперником сегодня уже было 10 гонок на ставку",
  PVP_FLAG_CHANGED: "Отметку уже решил другой админ",
  FLAG_NOTE: "Чтобы оставить ограничение, напишите комментарий",
  FLAG_BAD_STATUS: "Это решение для отметки уже недоступно",
  PVP_FLAG_NOT_FOUND: "Отметка не найдена",
  TOO_FAST: 'Заезд не прошёл проверку',
  NO_REPLAY: 'Повтора этого заезда нет',
  LISTING_CLOSED: 'Лот уже продан или снят',
  SELF_BUY: 'Это ваш лот',
  SELF_FRIEND: 'Нельзя добавить себя',
  ALREADY_VIP: 'VIP у вас уже есть',
  BUYER_NOT_FOUND: 'Покупатель не найден — он должен хотя бы раз зайти в игру',
  OFFER_EXISTS: 'На эту машину уже есть активное предложение',
  OFFER_NOT_FOUND: 'Предложение не найдено',
  OFFER_CLOSED: 'Предложение уже закрыто',
  OFFER_EXPIRED: 'Предложение истекло',
  PROMO_NOT_FOUND: 'Промокод не найден',
  PROMO_EXPIRED: 'Промокод истёк',
  PROMO_LIMIT: 'Промокод больше не действует',
  PROMO_USED: 'Вы уже активировали этот промокод',
  ITEM_UNAVAILABLE: 'Товар недоступен',
  ALREADY_OWNED: 'Это уже есть у вас',
  NOT_OWNED: 'Сначала купите это оформление',
  BP_NO_LEGENDARY: 'Легендарные машины — только за делюкс',
  BP_NO_MYSTIC: 'Мистические машины выпадают только из контейнеров',
  STARS_ONLY: 'Покупается только за Telegram Stars — в магазине',
  BP_NEED_PREMIUM: 'Сначала купите премиум Battle Pass',
  BP_DELUXE_ALREADY: 'Делюкс в этом сезоне уже куплен 3 раза',
  BP_MAX_LEVEL: 'Все уровни Battle Pass уже открыты',
  BP_ALREADY: 'Премиум этого сезона у вас уже есть',
  FEEDBACK_SHORT: 'Опишите подробнее — хотя бы 5 слов',
  FEEDBACK_LONG: 'Слишком длинно — до 1000 символов',
  FEEDBACK_LIMIT: 'Не больше 5 обращений в день — следующее после 00:00 GMT',
  STARS_UNAVAILABLE: 'Оплата звёздами здесь недоступна — откройте игру в Telegram',
  LIMIT_REACHED: 'Лимит покупок исчерпан',
  SHOP_CLOSED: 'Магазин закрыт',
  NOT_ADMIN: 'Нужны права администратора',
  TASK_UNAVAILABLE: 'Задание больше недоступно',
  TASK_DONE: 'Награда за это задание уже получена',
  TASK_LIMIT: 'Награды за это задание закончились',
  TASK_NOT_DONE: 'Задание ещё не выполнено',
  TASK_WAIT: 'Сначала откройте задание и выполните его — проверка через несколько секунд',
  TASK_NOT_SUBSCRIBED: 'Подписка не найдена — подпишитесь и нажмите «Проверить» ещё раз',
  TASK_CHECK_FAILED: 'Не получилось проверить — попробуйте позже',
  TASK_BOT_NOT_ADMIN: 'Добавьте бота админом в этот канал — иначе подписку не проверить',
  BAD_URL: 'Ссылка должна начинаться с https:// или @',
  BAD_IMAGE: 'Нужна картинка JPEG, PNG или WebP',
  BAD_CHAT: 'Канал — @username или числовой id',
  OWNER_ONLY: 'Только для владельца',
  BAD_INPUT: 'Проверьте заполненные поля',
  BAD_SETTING: 'Эту настройку нельзя изменить',
  IMAGE_TOO_BIG: 'Фото слишком большое',
  BAD_CODE: 'Код: 3–32 латинские буквы или цифры',
  CANNOT_TARGET_OWNER: 'Нельзя применить к владельцу',
  USER_NOT_FOUND: 'Игрок не найден',
  NO_TELEGRAM: 'Откройте игру внутри Telegram',
};

export function errorText(e: any): string {
  // числа (лимиты, суммы) приходят с сервера из текущих настроек — те же, что он проверяет
  if (e && typeof e.code === 'string') return t(MESSAGES[e.code] ?? 'Не получилось, попробуйте ещё раз', e.vars ?? undefined);
  return t('Ошибка соединения. Попробуйте ещё раз.');
}

// после любого действия, которое может изменить деньги, шапка перечитывает баланс (App.tsx слушает событие)
const READ_ONLY = new Set(['ping', 'start', 'list', 'get', 'state', 'catalog', 'top', 'history', 'progress', 'balance', 'tune', 'car', 'up_targets', 'up_history', 'replay', 'referrals', 'friends']);
export function call<T = any>(name: string, input: Record<string, unknown> = {}): Promise<T> {
  const p = rawCall<T>(name, input);
  const act = String(input.action ?? 'get');
  if (!READ_ONLY.has(act)) p.then(() => window.dispatchEvent(new Event('money-changed')), () => {});
  return p;
}
function rawCall<T = any>(name: string, input: Record<string, unknown> = {}): Promise<T> {
  return new Promise((resolve, reject) => {
    const s = tg?.Serverless;
    // свой сервер: тот же вызов — POST /api/<имя>, initData в заголовке (сервер проверяет подпись бота)
    if (!s?.call) {
      if (!tg?.initData) return reject(new ApiError('NO_TELEGRAM'));
      fetch('/api/' + name, { method: 'POST', headers: { 'content-type': 'application/json', 'x-telegram-init-data': tg.initData }, body: JSON.stringify(input) })
        .then(async (r) => {
          const j = await r.json().catch(() => ({}));
          if (r.ok && j.ok) resolve(j.result as T);
          else { const er = new ApiError(j.parameters?.code ?? (r.status === 401 ? 'NO_TELEGRAM' : 'ERROR'), j.description); er.vars = j.parameters?.vars; reject(er); }
        }, () => reject(new ApiError('ERROR')));
      return;
    }
    s.call(name, input, (err: any, result: T) => {
      if (err) { const er = new ApiError(err.parameters?.code ?? err.type ?? 'ERROR', err.message); er.vars = err.parameters?.vars; reject(er); }
      else resolve(result);
    });
  });
}

export function clientId(): string {
  const c: any = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

// Отклик на действие: звук и вибрация (их можно выключить в настройках).
export function haptic(kind: 'success' | 'error' | 'light' | 'heavy' = 'light') {
  if (kind === 'success') fx.coin();
  else if (kind === 'error') fx.error();
  else fx.tap();
}

export function toast(text: string) {
  window.dispatchEvent(new CustomEvent('toast', { detail: text }));
}

export function share(url: string, text: string) {
  tg?.openTelegramLink?.(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`);
}
