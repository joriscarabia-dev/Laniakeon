#!/usr/bin/env python3
"""Génère les icônes de l'app sans dépendances : « Aube stellaire » —
lever d'étoile radieuse sur l'horizon incurvé d'une planète, ciel de nuit
profonde étoilé (clin d'œil à Laniakeon, le superamas de galaxies).
Produit les icônes PWA (cercle + maskable) et les icônes Android (mipmap)."""
import struct, zlib, math, os, random

def mix(c1, c2, t):
    t = max(0.0, min(1.0, t))
    return (int(round(c1[0] + (c2[0]-c1[0])*t)),
            int(round(c1[1] + (c2[1]-c1[1])*t)),
            int(round(c1[2] + (c2[2]-c1[2])*t)))

HORIZON = (0.5, 1.45, 0.98)          # centre et rayon du cercle-horizon
STAR = (0.5, 0.40)                   # étoile de l'aube
BG_TOP, BG_MID, BG_BOT = (8, 10, 38), (24, 20, 52), (46, 30, 66)

def newbuf(S):
    return [[[0, 0, 0, 0] for _ in range(S)] for _ in range(S)]

def blend(buf, S, x, y, col, alpha):
    if 0 <= x < S and 0 <= y < S:
        p = buf[y][x]
        if p[3] == 0 and alpha > 0:
            p[0], p[1], p[2] = col
        else:
            p[0] = int(round(p[0] + (col[0]-p[0])*alpha))
            p[1] = int(round(p[1] + (col[1]-p[1])*alpha))
            p[2] = int(round(p[2] + (col[2]-p[2])*alpha))
        p[3] = 255

def circle_alpha(S, x, y):
    dp = math.hypot(x - S/2, y - S/2)
    return max(0, min(255, int((S/2 - dp) * 2.5)))

def base_sky(buf, S):
    for y in range(S):
        for x in range(S):
            dp = math.hypot(x - S/2, y - S/2)
            a = max(0, min(255, int((S/2 - dp) * 2.5)))
            if a == 0:
                continue
            t = y / S
            if t < 0.55:
                col = mix(BG_TOP, BG_MID, t/0.55)
            else:
                col = mix(BG_MID, BG_BOT, (t-0.55)/0.45)
            buf[y][x] = [col[0], col[1], col[2], a]

def nebula(buf, S, gx, gy, rad, gcol, strength):
    for y in range(S):
        for x in range(S):
            if buf[y][x][3] == 0:
                continue
            d = math.hypot(x/S - gx, y/S - gy) / rad
            if d < 1:
                c = mix(buf[y][x], gcol, (1-d)**2 * strength)
                buf[y][x][0], buf[y][x][1], buf[y][x][2] = c

def scene(buf, S):
    hx, hy, hr = HORIZON
    sx, sy = STAR
    for y in range(S):
        for x in range(S):
            if buf[y][x][3] == 0:
                continue
            nx, ny = x/S, y/S
            d = math.hypot(nx-hx, ny-hy)
            if d < hr:
                lit = max(0.0, 1 - (hr - d)/hr * 2.2)
                col = mix((26,20,52), (94,70,130), lit)
                rim = (hr - d)/hr
                if rim > 0.965:
                    t = (rim - 0.965)/0.035
                    col = mix(col, (255,208,120), t*t)
                near = math.exp(-abs(d - (hr - 0.05))/0.03)
                if ny < hy:
                    col = mix(col, (255,190,110), near*0.35)
                buf[y][x][0], buf[y][x][1], buf[y][x][2] = col
    for y in range(S):
        for x in range(S):
            if buf[y][x][3] == 0:
                continue
            nx, ny = x/S, y/S
            d = math.hypot(nx-sx, ny-sy)
            glow = math.exp(-d/0.30)
            if glow > 0.02:
                c = mix(buf[y][x], (255,222,150), glow*0.8)
                buf[y][x][0], buf[y][x][1], buf[y][x][2] = c
            core = math.exp(-d/0.045)
            if core > 0.02:
                c = mix(buf[y][x], (255,248,225), min(1.0, core*1.2))
                buf[y][x][0], buf[y][x][1], buf[y][x][2] = c
    L = S * 0.30
    for g in range(1, int(L)):
        a = (1 - g/L)**2 * 0.75
        for dx, dy in ((1,0),(-1,0),(0,1),(0,-1)):
            blend(buf, S, int(sx*S)+g*dx, int(sy*S)+g*dy, (255,236,190), a)
    L2 = S * 0.10
    for g in range(1, int(L2)):
        a = (1 - g/L2)**2 * 0.5
        for dx, dy in ((1,1),(1,-1),(-1,1),(-1,-1)):
            blend(buf, S, int(sx*S)+int(g*0.9)*dx, int(sy*S)+int(g*0.9)*dy, (255,220,160), a)

def stars(buf, S, n, seed):
    def avoid(sx, sy):
        return (math.hypot(sx-HORIZON[0], sy-HORIZON[1]) < HORIZON[2]
                or math.hypot(sx-STAR[0], sy-STAR[1]) < 0.16)
    rng = random.Random(seed)
    placed = 0
    while placed < n:
        sx, sy = rng.uniform(0.02, 0.98), rng.uniform(0.02, 0.98)
        if avoid(sx, sy):
            continue
        placed += 1
        big = rng.random() < 0.2
        rad = S * rng.uniform(0.004, 0.008)
        tint = mix((255,255,255), (255,214,160), rng.random()*0.7)
        x, y = sx*S, sy*S
        for oy in range(-int(rad*2)-1, int(rad*2)+2):
            for ox in range(-int(rad*2)-1, int(rad*2)+2):
                dd = math.hypot(ox, oy) / rad
                if dd <= 1:
                    blend(buf, S, int(x)+ox, int(y)+oy, tint,
                          1.0 if dd < 0.55 else (1-dd)*1.8)
        if big:
            L = S * 0.012
            for g in range(1, int(L)):
                a = (1 - g/L)**2 * 0.55
                blend(buf, S, int(x)+g, int(y), tint, a)
                blend(buf, S, int(x)-g, int(y), tint, a)
                blend(buf, S, int(x), int(y)+g, tint, a)
                blend(buf, S, int(x), int(y)-g, tint, a)

def encode_png(S, buf, alpha):
    raw = b''
    for y in range(S):
        raw += b'\x00'
        for x in range(S):
            r, g, b, _ = buf[y][x]
            raw += bytes((r, g, b, alpha(S, x, y)))
    def chunk(typ, data):
        c = struct.pack('>I', len(data)) + typ + data
        return c + struct.pack('>I', zlib.crc32(typ + data) & 0xffffffff)
    ihdr = struct.pack('>IIBBBBB', S, S, 8, 6, 0, 0, 0)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr)
            + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))

def write(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as f:
        f.write(data)
    print(path, f'écrit ({len(data)} o)')

def render(S):
    buf = newbuf(S)
    base_sky(buf, S)
    nebula(buf, S, 0.25, 0.30, 0.34, (80,60,140), 0.45)
    scene(buf, S)
    stars(buf, S, 40, 424242)
    return buf

here = os.path.dirname(os.path.abspath(__file__))
icons = os.path.join(here, 'icons')
appicon = os.path.join(os.path.dirname(here), '.github', 'appicon')

buf = render(512)
write(os.path.join(icons, 'icon-512.png'),
      encode_png(512, buf, lambda S, x, y: circle_alpha(S, x, y)))
write(os.path.join(icons, 'icon-512-maskable.png'),
      encode_png(512, buf, lambda S, x, y: 255))
buf = render(192)
write(os.path.join(icons, 'icon-192.png'),
      encode_png(192, buf, lambda S, x, y: circle_alpha(S, x, y)))

densities = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
for name, size in densities.items():
    buf = render(size)
    png = encode_png(size, buf, lambda S, x, y: circle_alpha(S, x, y))
    d = os.path.join(appicon, f'mipmap-{name}')
    write(os.path.join(d, 'ic_launcher.png'), png)
    write(os.path.join(d, 'ic_launcher_round.png'), png)
    fg = int(size * 2.25)
    buffg = render(fg)
    write(os.path.join(d, 'ic_launcher_foreground.png'),
          encode_png(fg, buffg, lambda S, x, y: 255))

with open(os.path.join(appicon, 'ic_launcher_background.xml'), 'w') as f:
    f.write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n'
            '    <color name="ic_launcher_background">#080A26</color>\n</resources>\n')
print('ic_launcher_background.xml écrit')
