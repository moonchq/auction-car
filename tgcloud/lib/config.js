// lib/config.js — настройки бота. BOT_USERNAME и APP_SHORT_NAME нужны для ссылок
// на Mini App из групп (t.me/<бот>?startapp=…).
export const APP_NAME = 'Cargoo';
// на своём сервере адрес и имя бота задаются в deploy/server.env (на платформе process нет — берутся значения ниже)
const ENV = globalThis.process?.env ?? {};
export const BOT_USERNAME = ENV.BOT_USERNAME || 'cargooapp';
export const MINI_APP_URL = ENV.MINI_APP_URL ? ENV.MINI_APP_URL.replace(/\/?$/, '/') : 'https://app9098990437.tgcloud.ai/';
export const ADMIN_IDS = [6714200331];
export const OPERATOR_ID = 777000; // служебный id для ops-команд из консоли
export const appLink = (param = '') => `https://t.me/${BOT_USERNAME}?startapp=${encodeURIComponent(param || 'play')}`;

// сайт игры: условия использования и политика конфиденциальности (страницы лежат рядом с Mini App, web/public/cargoo/;
// те же файлы — для binateam.site/cargoo/). Редакция документов: при изменении условий — поднять, и все примут заново.
export const SITE_URL = ENV.SITE_URL ? ENV.SITE_URL.replace(/\/?$/, '/') : MINI_APP_URL + 'cargoo/';
export const LEGAL_VERSION = 2; // 2 — условия и политика от 3 декабря 2026 (мультиаккаунты разрешены, /paysupport)
export const termsUrl = (lang = 'en') => `${SITE_URL}${lang === 'ru' ? 'ru/' : ''}terms.html`;
export const privacyUrl = (lang = 'en') => `${SITE_URL}${lang === 'ru' ? 'ru/' : ''}privacy.html`;
