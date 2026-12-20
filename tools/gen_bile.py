#!/usr/bin/env python3
# 生成 bile（胆汁）配图
from PIL import Image, ImageDraw, ImageFilter
import math, random, os

W, H = 800, 458
OUT = "/root/.openclaw/workspace/scripts/src/main/resources/static/images"

def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))

def bg(top, bot):
    img = Image.new("RGB", (W, H), top)
    d = ImageDraw.Draw(img)
    for y in range(H):
        d.line([(0, y), (W, y)], fill=lerp(top, bot, y / H))
    return img

def glow(img, blobs):
    g = Image.new("L", (W, H), 0)
    gd = ImageDraw.Draw(g)
    for (box, v) in blobs:
        gd.ellipse(box, fill=v)
    g = g.filter(ImageFilter.GaussianBlur(60))
    warm = Image.new("RGB", (W, H), (255, 252, 244))
    return Image.composite(warm, img, g.point(lambda v: int(v * 0.6)))

def shadow(img, box, alpha=38, blur=14):
    sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    sd.ellipse(box, fill=(30, 40, 60, alpha))
    sh = sh.filter(ImageFilter.GaussianBlur(blur))
    return Image.alpha_composite(img.convert("RGBA"), sh).convert("RGB")

img = bg((238, 244, 240), (205, 220, 214))
img = glow(img, [((W * 0.45, -H * 0.3, W * 1.05, H * 0.85), 90), ((-W * 0.2, H * 0.4, W * 0.38, H * 1.2), 50)])
img = shadow(img, [200, 380, 620, 426])
d = ImageDraw.Draw(img)

# ---- 肝脏（左侧，扁平色块） ----
LIVER = (168, 96, 92); LIVER_L = (196, 124, 116); LIVER_D = (128, 68, 68)
d.ellipse([170, 130, 470, 372], fill=LIVER_D)
d.ellipse([182, 132, 456, 356], fill=LIVER)
d.arc([196, 152, 430, 320], 200, 340, fill=LIVER_L, width=10)
# 肝叶分界
d.arc([286, 140, 470, 372], 100, 260, fill=LIVER_D, width=5)

# ---- 胆管 + 胆囊 ----
DUCT = (108, 140, 96); DUCT_L = (150, 180, 130)
d.line([(250, 250), (250, 320)], fill=DUCT, width=12)
d.line([(250, 250), (330, 250)], fill=DUCT, width=12)
d.ellipse([212, 300, 290, 372], fill=DUCT, outline=(70, 96, 62), width=4)
d.ellipse([222, 310, 280, 360], fill=DUCT_L)

# ---- 胆汁液滴（金黄色） ----
BIL = (226, 182, 62); BIL_L = (248, 222, 130); BIL_D = (176, 132, 30)
def drop(cx, cy, r, col=BIL, light=BIL_L, dark=BIL_D):
    pts = []
    for t in range(0, 360, 8):
        a = math.radians(t)
        rr = r * (0.82 if t < 60 or t > 300 else 1.0)
        pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
    d.polygon(pts, fill=col, outline=dark)
    d.ellipse([cx - r * .38, cy - r * .42, cx - r * .04, cy - r * .06], fill=light)

# 从胆管滴下的三滴
drop(300, 360, 22)
drop(352, 344, 16)
drop(398, 372, 12)
# 胆囊内的液面
d.ellipse([232, 322, 276, 352], fill=BIL)
d.ellipse([240, 328, 258, 340], fill=BIL_L)

# ---- 液滴飞溅高光 ----
for (x, y, s) in [(444, 300, 9), (486, 340, 6), (420, 392, 5)]:
    d.ellipse([x - s, y - s, x + s, y + s], fill=BIL_L, outline=BIL_D)

# ---- 说明线：指向胆囊 ----
d.line([(292, 336), (352, 300)], fill=(196, 210, 200), width=3)

img = img.filter(ImageFilter.SMOOTH)
img.save(os.path.join(OUT, "bile.webp"), "WEBP", quality=82)
print("bile.webp", os.path.getsize(os.path.join(OUT, "bile.webp")), Image.open(os.path.join(OUT, "bile.webp")).size)
