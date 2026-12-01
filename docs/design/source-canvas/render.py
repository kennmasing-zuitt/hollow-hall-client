"""Amplified Hollow — canvas. Pillow only."""
import math, random
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops

import os
# Fonts: the Hermes canvas-design skill font folder (Big Shoulders, Jura, DM Mono). Override with $CANVAS_FONTS.
FONTS = os.environ.get("CANVAS_FONTS", os.path.expanduser("~/.hermes/profiles/cloud/skills/creative/canvas-design/canvas-fonts/"))
HERE = os.path.dirname(os.path.abspath(__file__))
W, H = 3000, 4200
M = 240  # outer margin
BG = (20, 18, 18)
BONE = (236, 230, 220)
RED = (226, 22, 56)
random.seed(322)

def font(name, size):
    return ImageFont.truetype(FONTS + name, size)

def spaced(draw, xy, text, f, fill, track):
    x, y = xy
    for ch in text:
        draw.text((x, y), ch, font=f, fill=fill)
        x += draw.textlength(ch, font=f) + track
    return x

def spaced_len(draw, text, f, track):
    return sum(draw.textlength(c, font=f) + track for c in text) - track

def grain(img, amount, sigma=1.0):
    n = Image.effect_noise(img.size, 64).filter(ImageFilter.GaussianBlur(sigma))
    n = n.point(lambda v: 128 + (v - 128) * amount / 64)
    rgb = Image.merge("RGB", (n, n, n))
    return ImageChops.add(ImageChops.subtract(img, Image.new("RGB", img.size, (128,) * 3).point(lambda v: 0)), rgb, 1, -128)

# ---------- ground ----------
img = Image.new("RGB", (W, H), BG)
# warm radial lift (stage haze), off-centre upper-left
haze = Image.new("L", (W, H), 0)
hd = ImageDraw.Draw(haze)
cx, cy = 1050, 1250
for r in range(2600, 0, -20):
    v = int(26 * (1 - r / 2600) ** 1.8)
    hd.ellipse((cx - r, cy - r * 1.15, cx + r, cy + r * 1.15), fill=v)
haze = haze.filter(ImageFilter.GaussianBlur(60))
img = Image.composite(Image.new("RGB", (W, H), (58, 46, 44)), img, haze)
d = ImageDraw.Draw(img)

# ---------- the red field (stage light) ----------
RX0, RY0, RX1, RY1 = M, 520, 2010, 2620
red = Image.new("RGB", (RX1 - RX0, RY1 - RY0), RED)
# inner falloff: hot core, darker edges, like a flooded follow-spot
fall = Image.new("L", red.size, 0)
fd = ImageDraw.Draw(fall)
fw, fh = red.size
for r in range(1700, 0, -12):
    v = int(255 * (1 - r / 1700) ** 0.45)
    fd.ellipse((fw * 0.42 - r, fh * 0.38 - r * 1.2, fw * 0.42 + r, fh * 0.38 + r * 1.2), fill=v)
fall = fall.filter(ImageFilter.GaussianBlur(80))
red = Image.composite(red, Image.new("RGB", red.size, (150, 10, 34)), fall)

# 322 hairline observations: a struck chord decaying into silence
rd = ImageDraw.Draw(red)
N = 322
pad_x = 120
span = fw - 2 * pad_x
mid = fh * 0.36
for i in range(N):
    t = i / (N - 1)
    x = pad_x + t * span
    env = math.exp(-3.1 * t) * (1 - math.exp(-60 * t))  # sharp attack, long decay
    wave = abs(math.sin(t * 46.0) * 0.62 + math.sin(t * 117.0 + 0.6) * 0.38)
    a = (0.04 + 0.96 * env * (0.35 + 0.65 * wave)) * fh * 0.27
    a = max(a, 6)
    col = (18, 6, 10) if i % 23 else (245, 238, 228)
    rd.line((x, mid - a, x, mid + a), fill=col, width=2)
# baseline hairline through the field
rd.line((pad_x - 40, mid, fw - pad_x + 40, mid), fill=(18, 6, 10), width=2)
red = grain(red, 22, 0.8)
img.paste(red, (RX0, RY0))
d = ImageDraw.Draw(img)

# ---------- monumental hollow word ----------
word = "LOUD"
fB = font("BigShoulders-Bold.ttf", 1100)
bbox = fB.getbbox(word)
lw, lh = bbox[2] - bbox[0] + 40, bbox[3] - bbox[1] + 40
layer = Image.new("L", (lw, lh), 0)
ld = ImageDraw.Draw(layer)
ld.text((20 - bbox[0], 20 - bbox[1]), word, font=fB, fill=255)
STRETCH = 1.42
layer = layer.resize((lw, int(lh * STRETCH)), Image.LANCZOS)
# hairline contour = dilate - erode
edge = ImageChops.subtract(layer.filter(ImageFilter.MaxFilter(7)), layer.filter(ImageFilter.MinFilter(3)))
edge = edge.point(lambda v: 255 if v > 90 else 0).filter(ImageFilter.GaussianBlur(0.6))
WX = M - 10
WY = RY1 - int(layer.size[1] * 0.46)  # crosses out of the light into the dark
img.paste(Image.new("RGB", edge.size, BONE), (WX, WY), edge)
word_bottom = WY + layer.size[1]
d = ImageDraw.Draw(img)

# ---------- right column: tempo ticks ----------
TX = 2290
mono = font("DMMono-Regular.ttf", 30)
for k in range(5):
    y = 640 + k * 92
    ln = 150 if k == 0 else 70
    d.line((TX, y, TX + ln, y), fill=RED if k == 0 else (120, 112, 106), width=3)
    d.text((TX + ln + 26, y - 18), f"0{k+1}", font=mono, fill=BONE if k == 0 else (120, 112, 106))

# right column: brightest solid
fS = font("BigShoulders-Bold.ttf", 420)
num = "322"
nb = fS.getbbox(num)
nx = W - M - (nb[2] - nb[0]) - nb[0]
ny = 1380
d.text((nx, ny - nb[1]), num, font=fS, fill=BONE)
# label above the solid
lab = font("Jura-Medium.ttf", 30)
t1 = "OBSERVATIONS AT REST"
spaced(d, (W - M - spaced_len(d, t1, lab, 10), ny - 90), t1, lab, (150, 142, 134), 10)
# red chip
d.rectangle((W - M - 64, ny + (nb[3] - nb[1]) + 60, W - M, ny + (nb[3] - nb[1]) + 76), fill=RED)

# ---------- lower register ----------
base_y = max(word_bottom + 200, 3700)
d.line((M, base_y, W - M, base_y), fill=(70, 64, 60), width=2)
small = font("Jura-Medium.ttf", 32)
spaced(d, (M, base_y + 50), "FIG. 01  —  AMPLITUDE, IMPLIED", small, BONE, 12)
coord = "41.5085° N   81.6954° W"
spaced(d, (W - M - spaced_len(d, coord, small, 12), base_y + 50), coord, small, (150, 142, 134), 12)
mono2 = font("DMMono-Regular.ttf", 26)
spaced(d, (M, base_y + 120), "AMPLIFIED HOLLOW", mono2, (140, 132, 124), 14)
ser = "N° 0322 / 1983"
spaced(d, (W - M - spaced_len(d, ser, mono2, 14), base_y + 120), ser, mono2, (140, 132, 124), 14)

# ---------- whole-surface grain + vignette ----------
img = grain(img, 14, 0.7)
vig = Image.new("L", (W, H), 0)
vd = ImageDraw.Draw(vig)
for r in range(0, 900, 6):
    vd.rectangle((r, r * 1.4, W - r, H - r * 1.4), outline=int(255 * (r / 900) ** 0.5))
vig = vig.filter(ImageFilter.GaussianBlur(120))
img = Image.composite(img, Image.new("RGB", (W, H), (8, 7, 7)), vig.point(lambda v: 150 + v * 105 // 255))

print("word box", WX, WY, lw, word_bottom, "base", base_y)
img.save(os.path.join(HERE, "amplified-hollow.png"), optimize=True)
img.save(os.path.join(HERE, "amplified-hollow.pdf"), resolution=300)
