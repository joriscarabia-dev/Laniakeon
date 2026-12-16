#!/usr/bin/env python3
"""Génère les icônes PNG de la PWA (fond nuit + plume stylisée) sans dépendances."""
import struct, zlib, math, os

def make_icon(size):
    px = [[None] * size for _ in range(size)]
    bg = (23, 18, 38)
    gold = (212, 169, 78, 255)
    purple = (143, 123, 216, 255)
    c = size / 2
    r = size * 0.42
    for y in range(size):
        for x in range(size):
            dx, dy = x - c, y - c
            dist = math.hypot(dx, dy)
            # fond : disque nuit avec léger dégradé
            if dist > r:
                px[y][x] = (0, 0, 0, 0)
                continue
            t = dist / r
            col = (int(23 + 8 * t), int(18 + 9 * t), int(38 + 14 * t), 255)
            px[y][x] = col

    def put(x, y, col, radius=0):
        for oy in range(-radius, radius + 1):
            for ox in range(-radius, radius + 1):
                xx, yy = int(x + ox), int(y + oy)
                if 0 <= xx < size and 0 <= yy < size and px[yy][xx][3] == 255:
                    px[yy][xx] = col

    def line(x0, y0, x1, y1, col, width):
        steps = int(max(abs(x1 - x0), abs(y1 - y0)) * 2) + 1
        for i in range(steps + 1):
            t = i / steps
            put(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, col, width)

    w = max(1, int(size * 0.012))
    # plume : grande diagonale
    line(size * 0.30, size * 0.72, size * 0.66, size * 0.24, gold, w)
    # barbe de la plume : courbe vers le bas
    n = 24
    for i in range(n + 1):
        t = i / n
        x = size * 0.30 + (size * 0.66 - size * 0.30) * t
        y = size * 0.72 + (size * 0.24 - size * 0.72) * t
        curve = math.sin(t * math.pi) * size * 0.10
        put(x + curve, y + size * 0.04, purple, w)
    # corps du stylo / porte-plume
    line(size * 0.26, size * 0.78, size * 0.36, size * 0.66, gold, w + 1)
    # encre : point
    put(size * 0.24, size * 0.82, purple, max(1, w))

    raw = b''
    for y in range(size):
        raw += b'\x00' + b''.join(bytes(p) for p in px[y])

    def chunk(typ, data):
        c = struct.pack('>I', len(data)) + typ + data
        return c + struct.pack('>I', zlib.crc32(typ + data) & 0xffffffff)

    ihdr = struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)
    png = (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr)
           + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))
    return png

here = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'icons')
os.makedirs(here, exist_ok=True)
for s in (192, 512):
    with open(os.path.join(here, f'icon-{s}.png'), 'wb') as f:
        f.write(make_icon(s))
    print(f'icon-{s}.png écrit')
