import json, sys
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
S = sys.argv[1]; out = sys.argv[2]
d = json.load(open(S + '/catalog.json'))
RU = {'common': 'Обычная', 'rare': 'Редкая', 'epic': 'Эпическая', 'mythic': 'Легендарная', 'mystic': 'Мистическая'}
COL = {'common': 'E7E9EE', 'rare': 'DCEBFF', 'epic': 'EFE3FF', 'mythic': 'FFF1D1', 'mystic': 'FFDCE0'}
cont = {c['id']: c for c in d['containers']}
cars = {}
for r in d['cars']:
    if r['container_id'] not in cont: continue  # выключенный контейнер (Россия): эти машины выпадают в «Неизвестном»
    x = cars.setdefault(r['id'], {**r, 'conts': []})
    x['conts'].append(cont[r['container_id']]['name'])
F = 'Arial'
hdr_font = Font(name=F, bold=True, color='FFFFFF'); hdr_fill = PatternFill('solid', fgColor='FF6A2B')
base = Font(name=F); bold = Font(name=F, bold=True); thin = Side(style='thin', color='D0D0D5'); note = Font(name=F, italic=True, color='777777')
def header(ws, ncol, h=30, dark=()):
    for col in range(1, ncol + 1):
        c = ws.cell(1, col); c.font = hdr_font; c.fill = PatternFill('solid', fgColor='C24E1C' if col in dark else 'FF6A2B')
        c.alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)
    ws.row_dimensions[1].height = h
wb = Workbook()
ws = wb.active; ws.title = 'Машины'
ws.append(['№', 'Машина', 'Страна', 'Редкость', 'Цена ($)', 'Мощность (л.с.)', 'Макс. скорость (км/ч)', '0–100 (с)', 'Контейнер'])
rows = sorted(cars.values(), key=lambda c: (-c['price'], c['name']))
for c in rows:
    ws.append([c['code'], c['name'], c['country'], RU[c['rarity']], c['price'], c['power'], c['max_speed'], c['accel_x100'] / 100, ', '.join(dict.fromkeys(c['conts']))])
n = len(rows) + 1
for i, c in enumerate(rows, start=2):
    for col in range(1, 10): ws.cell(i, col).font = base; ws.cell(i, col).border = Border(bottom=thin)
    ws.cell(i, 4).fill = PatternFill('solid', fgColor=COL[c['rarity']])
    ws.cell(i, 5).number_format = '$#,##0'; ws.cell(i, 8).number_format = '0.0'
for col, w in zip(range(1, 10), [7, 34, 18, 14, 14, 15, 20, 10, 30]): ws.column_dimensions[get_column_letter(col)].width = w
header(ws, 9); ws.freeze_panes = 'A2'; ws.auto_filter.ref = f'A1:I{n}'
ws.cell(n + 2, 1, 'Итого машин:').font = bold; ws.cell(n + 2, 2, f'=COUNTA(B2:B{n})').font = bold
ws.cell(n + 3, 1, 'Источник: каталог игры на сервере (машины, которые выпадают из контейнеров), выгрузка 02.12.2026. № — номер машины в игре, названия — игровые.').font = note
wc = wb.create_sheet('Контейнеры')
wc.append(['Контейнер', 'Страна', 'Цена сейчас ($)', 'Мин. цена ($)', 'Макс. цена ($)', 'Шанс: обычная', 'редкая', 'эпическая', 'легендарная', 'мистическая',
           'Машин всего', 'Обычных', 'Редких', 'Эпических', 'Легендарных', 'Мистических'])
order = ['common', 'rare', 'epic', 'mythic', 'mystic']
cs = sorted(d['containers'], key=lambda c: c['id'])
rng, rar_rng, pr_rng = f'Машины!$I$2:$I${n}', f'Машины!$D$2:$D${n}', f'Машины!$E$2:$E${n}'
for i, c in enumerate(cs, start=2):
    ch = c['chances']
    wc.append([c['name'], c['country'], c['price'], c['min_price'], c['max_price']] + [ch[k] / 1000 for k in order])
    wc.cell(i, 11, f'=COUNTIF({rng},"*"&A{i}&"*")')
    for j, k in enumerate(order): wc.cell(i, 12 + j, f'=COUNTIFS({rng},"*"&A{i}&"*",{rar_rng},"{RU[k]}")')
    for col in range(1, 17): wc.cell(i, col).font = base; wc.cell(i, col).border = Border(bottom=thin)
    for col in (3, 4, 5): wc.cell(i, col).number_format = '$#,##0'; wc.cell(i, col).font = Font(name=F, color='0000FF')
    for col in range(6, 11): wc.cell(i, col).number_format = '0.0%'; wc.cell(i, col).font = Font(name=F, color='0000FF')
header(wc, 16, 32, dark=set(range(6, 11)) | set(range(12, 17)))
for col, w in zip(range(1, 17), [28, 16, 13, 12, 12, 11, 10, 11, 12, 12, 11, 10, 9, 11, 12, 12]): wc.column_dimensions[get_column_letter(col)].width = w
wc.freeze_panes = 'B2'
r = len(cs) + 3
wc.cell(r, 1, 'Шансы — при текущей цене контейнера (сервер, 02.12.2026). Цена ходит внутри вилки «мин–макс»: чем дороже контейнер, тем выше шансы редких машин.').font = note
wc.cell(r + 1, 1, 'Синие числа — значения с сервера, чёрные — формулы по листу «Машины». Российские машины выпадают в контейнере «Неизвестный».').font = note
r += 3
for j, t in enumerate(['Редкость', 'Машин', 'Мин. цена ($)', 'Макс. цена ($)', 'Средняя цена ($)']):
    cell = wc.cell(r, 1 + j, t); cell.font = hdr_font; cell.fill = hdr_fill; cell.alignment = Alignment(horizontal='center')
for j, k in enumerate(order):
    rr = r + 1 + j
    wc.cell(rr, 1, RU[k]).fill = PatternFill('solid', fgColor=COL[k])
    wc.cell(rr, 2, f'=COUNTIF({rar_rng},A{rr})')
    wc.cell(rr, 3, f'=_xlfn.MINIFS({pr_rng},{rar_rng},A{rr})')
    wc.cell(rr, 4, f'=_xlfn.MAXIFS({pr_rng},{rar_rng},A{rr})')
    wc.cell(rr, 5, f'=IFERROR(AVERAGEIF({rar_rng},A{rr},{pr_rng}),0)')
    for col in range(1, 6): wc.cell(rr, col).font = base
    for col in (3, 4, 5): wc.cell(rr, col).number_format = '$#,##0'
wc.cell(r + 6, 1, 'Всего').font = bold; wc.cell(r + 6, 2, f'=SUM(B{r + 1}:B{r + 5})').font = bold
wb.save(out); print(len(rows), 'cars', len(cs), 'containers')
