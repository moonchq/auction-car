# deploy/tools — генераторы графики и служебные скрипты

Готовые результаты уже лежат в репозитории (`web/public/art`, `web/public/cargoo`). Эти скрипты нужны,
чтобы пересобрать их или сделать новые. Пути к рабочей папке в скриптах заданы абсолютными
(временная папка сессии) — перед запуском поправь их под себя или передай аргументами.

## art/ — картинки машин по 3D-моделям (Sketchfab, CC BY)
1. `search.mjs` — поиск моделей по списку `cars.json` (только скачиваемые, CC BY / CC0) → `cands.json`.
2. `dl.mjs uid,uid,…` — скачать GLB (Sketchfab API; лимит запросов — скрипт ждёт сам).
3. `render.sh <uid> <имя> <yaw> '<опции>'` — перевод материалов (`npx gltf-transform metalrough`) и рендер
   `render.mjs` + `page.html` (three.js в headless Chromium) в PNG с прозрачным фоном.
   Опции: `vivid` (покраска чёрного/белого кузова), `paintAuto` (цвет кузова), `hide` (скрыть детали), yaw 180 — развернуть.
4. `final.py` — карточка игры: `comp.py` + `stylize.py` (подложка по редкости, тень, отражение) → `out/car-<id>.jpg`.
5. `sheet.py out.jpg a.png b.png …` — лист превью для проверки глазами.
Затем картинки копируются в `web/public/art/`, хэши — в `web/src/photos.ts` и `tgcloud/lib/photo_manifest.js`, авторы — в `CREDITS`.
Зависимости: `npm i three @gltf-transform/cli` рядом с `render.mjs`; Python: Pillow, numpy, opencv-python.

## brand/ — аватар, превью, баннеры карточек бота
- `make.py <папка>` — превью игры 1280×720 (`web/public/cargoo/preview.jpg`) из скриншотов и аватар бота 640×640.
- `banners.py <папка> <куда>` — баннеры карточек разделов бота `<раздел>-<en|ru>.jpg` (`web/public/cargoo/w/`).
- `fonts/` — Exo 2 (Google Fonts, лицензия SIL OFL).
Аватар ставится командой `ops set_avatar` (картинка в base64), см. `tgcloud/endpoints/ops.js`.

## shots/ — скриншоты Mini App и проверки
- `seed.mjs` — демо-база (вымышленные игроки, машины, комната аукциона) для локального сервера `server/main.js`.
- `shoot.mjs <куда> '<список кадров>'` — скриншоты Mini App с подписанным initData (тестовый токен).
- `splash.mjs`, `site.mjs` — кадры экрана загрузки и страниц сайта.
- `flow.mjs` — прогон сценария бота с поддельным Telegram API (то же проверяет `test/botflow.test.js`).
- `i18n_scan.mjs` — строки Mini App без английского перевода; `emocheck.mjs` — эмодзи без премиум-версии.
- `schema.mjs` — таблицы базы и колонки с игроками.

## catalog/
- `mkxlsx.py <папка> <файл.xlsx>` — Excel со всеми машинами и контейнерами из выгрузки `ops catalog`.

## tg.sh
`tg.sh <метод> '<параметры>'` — вызов Bot API через `ops tg` (только оператор, токен подставляет прокси платформы).
