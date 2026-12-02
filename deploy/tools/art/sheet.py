import sys, glob, os
from PIL import Image, ImageDraw, ImageFont
files = sys.argv[2:]; out = sys.argv[1]
W, H, C = 400, 225, 4
rows = (len(files) + C - 1) // C
im = Image.new('RGB', (W * C, rows * H), (40, 44, 52)); d = ImageDraw.Draw(im)
f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 18)
for k, p in enumerate(files):
    x, y = k % C * W, k // C * H
    t = Image.open(p).convert('RGBA'); t.thumbnail((W, H))
    bg = Image.new('RGBA', t.size, (70, 76, 88, 255)); bg.alpha_composite(t)
    im.paste(bg.convert('RGB'), (x, y)); d.text((x + 6, y + 4), os.path.basename(p)[:-4], fill='yellow', font=f)
im.save(out, quality=80)
