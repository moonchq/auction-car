// Скриншоты Mini App на локальном демо-сервере: подписанный initData, телефонный экран.
import { createRequire } from 'node:module';
import { createHmac } from 'node:crypto';
const { chromium } = createRequire(import.meta.url)('/opt/node-tools/node_modules/playwright/index.js');
const OUT = process.argv[2];
const user = { id: 1001, first_name: 'Alex', username: 'Alex_Drift', language_code: 'en' };
const p = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), query_id: 'demo', user: JSON.stringify(user) });
const check = [...p.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join('\n');
const secret = createHmac('sha256', 'WebAppData').update('123:fake').digest();
p.set('hash', createHmac('sha256', secret).update(check).digest('hex'));
const initData = p.toString();
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await ctx.addInitScript((init) => {
  const noop = () => {};
  window.Telegram = { WebApp: { initData: init, initDataUnsafe: {}, platform: 'ios', version: '9.4', colorScheme: 'dark', themeParams: {}, isExpanded: true,
    viewportHeight: 844, viewportStableHeight: 844, safeAreaInset: { top: 0, bottom: 0 }, contentSafeAreaInset: { top: 0, bottom: 0 },
    ready: noop, expand: noop, close: noop, onEvent: noop, offEvent: noop, setHeaderColor: noop, setBackgroundColor: noop, setBottomBarColor: noop,
    disableVerticalSwipes: noop, enableClosingConfirmation: noop, isVersionAtLeast: () => true, openLink: noop, openTelegramLink: noop, showAlert: noop, showConfirm: (m, cb) => cb && cb(true),
    HapticFeedback: { impactOccurred: noop, notificationOccurred: noop, selectionChanged: noop },
    BackButton: { show: noop, hide: noop, onClick: noop, offClick: noop }, MainButton: { show: noop, hide: noop, setText: noop, onClick: noop, offClick: noop, setParams: noop },
    SettingsButton: { show: noop, hide: noop, onClick: noop, offClick: noop }, CloudStorage: { getItem: (k, cb) => cb(null, ''), setItem: (k, v, cb) => cb && cb(null, true) } } };
  try { localStorage.setItem('lang', 'en'); } catch {}
}, initData);
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
const shots = JSON.parse(process.argv[3]);
for (const [name, hash, wait, click] of shots) {
  await page.goto('http://127.0.0.1:8099/' + (hash ? '#' + hash : ''), { waitUntil: 'networkidle' }).catch(() => {});
  await page.waitForTimeout(wait ?? 2500);
  if (click) { for (const c of click) { await page.locator(c).first().click().catch((e) => console.log('click', c, e.message.slice(0, 80))); await page.waitForTimeout(1500); } await page.waitForTimeout(2600); }
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log('shot', name);
}
await b.close();
