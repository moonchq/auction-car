// lib/consent.js — согласие игрока с условиями использования и политикой конфиденциальности.
// Действует для бота и Mini App вместе; version — редакция документов (config.LEGAL_VERSION).
import { LEGAL_VERSION } from './config.js';

export async function hasConsent(db, uid) {
  const r = await db.get('SELECT version FROM consents WHERE user_id = :u', { ':u': uid }).catch(() => null);
  return !!r && r.version >= LEGAL_VERSION;
}
export async function acceptConsent(db, uid) {
  await db.run(`INSERT INTO consents (user_id, version, accepted_at) VALUES (:u, :v, (SELECT now FROM v_now))
    ON CONFLICT (user_id) DO UPDATE SET version = excluded.version, accepted_at = excluded.accepted_at`, { ':u': uid, ':v': LEGAL_VERSION });
  return true;
}
// выбрал ли игрок язык (в боте или в Mini App)
export async function hasLang(db, uid) {
  return !!(await db.get('SELECT 1 AS x FROM user_settings WHERE user_id = :u AND lang_chosen = 1', { ':u': uid }).catch(() => null));
}
