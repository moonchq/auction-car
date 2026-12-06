// Тема Mini App: как в Telegram (по умолчанию), светлая или тёмная. Выбор хранится на устройстве.
import { tg } from './tg';

export type ThemePref = 'auto' | 'light' | 'dark';
const KEY = 'theme';
const BG = { light: '#f2f3f7', dark: '#0b0b0d' };

export function themePref(): ThemePref {
  try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'auto'; } catch { return 'auto'; }
}
export function themeNow(): 'light' | 'dark' {
  const p = themePref();
  if (p !== 'auto') return p;
  if (tg?.colorScheme === 'light' || tg?.colorScheme === 'dark') return tg.colorScheme;
  return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}
export function applyTheme() {
  const th = themeNow();
  document.documentElement.dataset.theme = th;
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', th);
  try { tg?.setHeaderColor?.(BG[th]); tg?.setBackgroundColor?.(BG[th]); tg?.setBottomBarColor?.(BG[th]); } catch { /* старый клиент */ }
}
export function setThemePref(p: ThemePref) {
  try { if (p === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, p); } catch { /* приватный режим */ }
  applyTheme();
}
let started = false;
export function initTheme() {
  applyTheme();
  if (started) return;
  started = true;
  tg?.onEvent?.('themeChanged', () => { if (themePref() === 'auto') applyTheme(); });
}
