// Гараж: машины, продажа, предложения игрокам, контейнеры из инвентаря, расширение.
import { COPIES } from '../lib/sql.js';
import { endpoint } from '../lib/endpoint.js';
import { sellCar, lockCar, offerCar, answerOffer, openContainer, upgradeGarage, GameError, idOf } from '../lib/engine.js';
import { garageView, carView } from '../lib/views.js';
import { upgradeTargets, upgradeSpin, upgradeHistory } from '../lib/upgrade.js';
import { tuneView, tuneBuy } from '../lib/tuning.js';

export default endpoint(async (db, uid, input) => {
  const a = input.action ?? 'list';
  // Mini App фильтрует и сортирует гараж у себя — отдаём его целиком (гараж не больше нескольких сотен мест)
  if (a === 'list') return garageView(db, uid, { page: Number(input.page) || 1, size: Math.min(500, Number(input.size) || 500), rarity: input.rarity || null });
  if (a === 'car') {
    const c = await carView(db, uid, idOf(input.id));
    if (!c) throw new GameError('CAR_NOT_FOUND');
    return c;
  }
  if (a === 'lock') return lockCar(db, uid, idOf(input.id), !!input.locked);
  if (a === 'sell') return { sold: await sellCar(db, uid, idOf(input.id)) };
  if (a === 'offer') return { offer: await offerCar(db, uid, idOf(input.id), input.to, input.price) };
  if (a === 'answer') return { offer: await answerOffer(db, uid, idOf(input.id), !!input.accept) };
  if (a === 'open') {
    const o = await openContainer(db, uid, idOf(input.id), String(input.clientId ?? ''));
    const uc = await db.get(`SELECT id, status, sold_amount FROM user_cars WHERE source = 'open' AND source_ref = :i`, { ':i': o.id });
    const car = await db.get(`SELECT c.*, ${COPIES()} FROM cars c WHERE c.id = :c`, { ':c': o.car_id });
    return { car, user_car_id: uc?.id, auto_sold: uc?.status === 'sold' ? uc.sold_amount : null };
  }
  if (a === 'upgrade') return { tier: await upgradeGarage(db, uid) };
  // апгрейдер машин
  if (a === 'up_targets') return upgradeTargets(db, uid, input.items, input.cash);
  if (a === 'up_spin') return upgradeSpin(db, uid, input.items, input.target, input.clientId, input.cash);
  if (a === 'up_history') return { history: await upgradeHistory(db, uid) };
  // тюнинг
  if (a === 'tune') return tuneView(db, uid, idOf(input.id));
  if (a === 'tune_buy') return tuneBuy(db, uid, input.id, String(input.part ?? ''), input.clientId);
  throw new GameError('BAD_INPUT');
});
