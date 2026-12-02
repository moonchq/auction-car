import sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont
S = sys.argv[1]
F = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
def font(n): return ImageFont.truetype(F, n)
def rounded(im, r):
    m = Image.new('L', im.size, 0); ImageDraw.Draw(m).rounded_rectangle([0, 0, im.size[0] - 1, im.size[1] - 1], r, fill=255)
    out = Image.new('RGBA', im.size); out.paste(im, (0, 0), m); return out
def bg(w, h, cx, cy, rad):
    b = Image.new('RGB', (w, h), (11, 11, 13)); g = Image.new('L', (w, h), 0)
    ImageDraw.Draw(g).ellipse([cx - rad, cy - rad * 0.7, cx + rad, cy + rad * 0.7], fill=255)
    g = g.filter(ImageFilter.GaussianBlur(rad * 0.45))
    glow = Image.new('RGB', (w, h), (120, 45, 10)); return Image.composite(glow, b, g)
def phone(name, h):
    im = Image.open(f'{S}/shots/{name}.png').convert('RGB'); w = int(im.width * h / im.height)
    im = im.resize((w, h), Image.LANCZOS)
    frame = Image.new('RGBA', (w + 16, h + 16), (0, 0, 0, 0)); ImageDraw.Draw(frame).rounded_rectangle([0, 0, w + 15, h + 15], 46, fill=(38, 38, 44, 255))
    frame.alpha_composite(rounded(im.convert('RGBA'), 40), (8, 8)); return frame
def shadowed(canvas, layer, xy):
    sh = Image.new('RGBA', canvas.size, (0, 0, 0, 0)); a = layer.split()[3].point(lambda v: 150 if v else 0)
    blk = Image.new('RGBA', layer.size, (0, 0, 0, 255)); blk.putalpha(a); sh.alpha_composite(blk, (xy[0] + 10, xy[1] + 24))
    canvas.alpha_composite(sh.filter(ImageFilter.GaussianBlur(22))); canvas.alpha_composite(layer, xy)
# ---------- превью 1280×720 ----------
W, H = 1280, 720
c = bg(W, H, 900, 380, 520).convert('RGBA')
ph = [phone(n, 560) for n in ('s_garage', 's_auction', 's_car')]
xs = [655, 820, 985]; ys = [110, 70, 110]
for p, x, y in [(ph[0], xs[0], ys[0]), (ph[2], xs[2], ys[2]), (ph[1], xs[1], ys[1])]: shadowed(c, p, (x, y))
d = ImageDraw.Draw(c)
d.rounded_rectangle([70, 150, 128, 208], 16, fill=(255, 106, 43))
car = Image.open(f'{S}/fix8/r/842-0.png').convert('RGBA'); bb = car.getbbox(); car = car.crop(bb); car.thumbnail((46, 30))
c.alpha_composite(car, (70 + (58 - car.width) // 2, 150 + (58 - car.height) // 2))
d.text((146, 152), 'CARGOO', font=font(46), fill=(245, 245, 247))
d.text((70, 250), 'Win containers.', font=font(50), fill=(245, 245, 247))
d.text((70, 312), 'Collect cars.', font=font(50), fill=(245, 245, 247))
d.text((70, 374), 'Race.', font=font(50), fill=(255, 106, 43))
for i, t in enumerate(['🔥 Live auctions', '🚗 Garage & tuning', '🏁 Races for money']):
    pass
y = 470
for t in ['Live auctions', 'Garage, tuning & market', 'Races for money']:
    d.ellipse([72, y + 9, 84, y + 21], fill=(255, 106, 43)); d.text((98, y), t, font=font(24), fill=(190, 190, 198)); y += 42
d.rounded_rectangle([70, 610, 390, 662], 14, fill=(255, 106, 43)); d.text((96, 621), 'Play in Telegram', font=font(25), fill=(255, 255, 255))
c.convert('RGB').save(f'{S}/brand/preview.jpg', quality=90)
# ---------- аватар 640×640 ----------
A = 640
av = Image.new('RGB', (A, A), (255, 106, 43)); g = Image.new('L', (A, A), 0)
ImageDraw.Draw(g).ellipse([60, 20, 580, 520], fill=255); g = g.filter(ImageFilter.GaussianBlur(120))
av = Image.composite(Image.new('RGB', (A, A), (255, 150, 70)), Image.new('RGB', (A, A), (205, 62, 18)), g).convert('RGBA')
car = Image.open(f'{S}/fix8/r/842-0.png').convert('RGBA'); car = car.crop(car.getbbox()); car.thumbnail((540, 360), Image.LANCZOS)
sh = Image.new('RGBA', (A, A), (0, 0, 0, 0)); ImageDraw.Draw(sh).ellipse([110, 430, 530, 500], fill=(60, 15, 0, 170)); av.alpha_composite(sh.filter(ImageFilter.GaussianBlur(18)))
av.alpha_composite(car, ((A - car.width) // 2, 300 - car.height // 2 + 40))
av.convert('RGB').save(f'{S}/brand/avatar.jpg', quality=92)
print('ok')
