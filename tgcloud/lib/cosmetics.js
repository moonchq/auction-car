// cosmetics.js — фоны и рамки профиля: каталог с ценами в звёздах, надеть / снять.
// Покупка — только за Telegram Stars (lib/stars.js, товар cos_<id>; выдаёт триггер star_pay_cos, миграция 49).
import { GameError, getUser, toGameError } from './engine.js';
import { COSMETIC_GRID } from './ddl13.js';

async function exec(db, q, p) { try { return await db.run(q, p); } catch (e) { throw toGameError(e) ?? e; } }

export async function cosmeticsView(db, uid) {
  const u = await getUser(db, uid);
  // цена — в звёздах (товар cos_<id>); без товара за звёзды оформление не продаётся
  const list = await db.all(`SELECT c.*, (uc.user_id IS NOT NULL) AS owned, sp.id AS product, sp.stars FROM cosmetics c
    LEFT JOIN user_cosmetics uc ON uc.cosmetic_id = c.id AND uc.user_id = :u
    LEFT JOIN star_products sp ON sp.id = 'cos_' || c.id AND sp.is_active = 1
    WHERE (c.is_active = 1 AND sp.id IS NOT NULL) OR uc.user_id IS NOT NULL ORDER BY c.kind, c.sort`, { ':u': uid });
  return {
    balance: u.balance, bg: u.profile_bg ?? null, frame: u.profile_frame ?? null,
    items: list.map((c) => ({ ...c, rarity: COSMETIC_GRID[c.id]?.[1] ?? 'common', owned: !!c.owned, equipped: c.id === u.profile_bg || c.id === u.profile_frame })),
  };
}

// за игровые деньги оформление больше не продаётся — только за звёзды (счёт: app_shop invoice cos_<id>)
export async function buyCosmetic() {
  throw new GameError('STARS_ONLY');
}

// id = null снимает фон или рамку (kind).
export async function equipCosmetic(db, uid, id, kind) {
  const c = id ? await db.get('SELECT * FROM cosmetics WHERE id = :i', { ':i': String(id) }) : null;
  const k = c?.kind ?? (kind === 'frame' ? 'frame' : 'bg');
  await exec(db, `UPDATE users SET ${k === 'bg' ? 'profile_bg' : 'profile_frame'} = :i WHERE id = :u`, { ':i': c?.id ?? null, ':u': uid });
  return cosmeticsView(db, uid);
}
