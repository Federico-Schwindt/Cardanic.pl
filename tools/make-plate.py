"""Number plate of the hero car: a European plate (520 x 110 mm, Polish EU band) that reads CARDANIC.

    python tools/make-plate.py        -> blender/assets/tex/plate.png  (used by blender/scene_build.py)
"""
import math
import os

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'blender', 'assets', 'tex', 'plate.png')
PX = 4                                   # pixels per millimetre
W, H = 520 * PX, 110 * PX
TEXT = 'CARDANIC'

img = Image.new('RGB', (W, H), (236, 236, 230))
d = ImageDraw.Draw(img)
# black rim, as pressed into the sheet
d.rounded_rectangle((2 * PX, 2 * PX, W - 2 * PX, H - 2 * PX), radius=7 * PX, outline=(16, 16, 18), width=round(1.6 * PX))
# EU band with the ring of stars and the country code
band = 44 * PX
d.rounded_rectangle((4 * PX, 4 * PX, band + 8 * PX, H - 4 * PX), radius=5 * PX, fill=(13, 52, 150))
d.rectangle((band, 4 * PX, band + 8 * PX, H - 4 * PX), fill=(236, 236, 230))
cx, cy, rr = 4 * PX + (band - 4 * PX) / 2, 36 * PX, 13.5 * PX
for k in range(12):
    a = math.radians(30 * k - 90)
    sx, sy = cx + rr * math.cos(a), cy + rr * math.sin(a)
    star = []
    for i in range(10):
        r = (2.7 if i % 2 == 0 else 1.1) * PX
        t = math.radians(36 * i - 90)
        star.append((sx + r * math.cos(t), sy + r * math.sin(t)))
    d.polygon(star, fill=(248, 204, 20))


def font(size, name='Bold Condensed'):
    f = ImageFont.truetype(r'C:\Windows\Fonts\bahnschrift.ttf', size)
    try:
        f.set_variation_by_name(name)
    except Exception:  # noqa: BLE001 - an old FreeType without variations still draws the regular cut
        pass
    return f


pl = font(22 * PX, 'Bold')
box = d.textbbox((0, 0), 'PL', font=pl)
d.text((cx - (box[2] - box[0]) / 2 - box[0], 70 * PX - box[1]), 'PL', font=pl, fill=(240, 240, 236))

# the lettering: as tall as plate letters are (80 mm), spaced to fill the field
f = font(118 * PX)
x0, x1 = band + 14 * PX, W - 12 * PX
widths = [d.textbbox((0, 0), ch, font=f) for ch in TEXT]
total = sum(b[2] - b[0] for b in widths)
gap = (x1 - x0 - total) / (len(TEXT) - 1)
gap = min(gap, 15 * PX)
x = x0 + ((x1 - x0) - (total + gap * (len(TEXT) - 1))) / 2
top = min(b[1] for b in widths)
bottom = max(b[3] for b in widths)
y = (H - (bottom - top)) / 2 - top
for ch, b in zip(TEXT, widths):
    d.text((x - b[0], y), ch, font=f, fill=(14, 14, 16))
    x += (b[2] - b[0]) + gap

os.makedirs(os.path.dirname(OUT), exist_ok=True)
img.save(OUT)
print('wrote', OUT, img.size)
