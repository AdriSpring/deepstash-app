"""
One-off icon generator (no Pillow needed) for the Deepstash Learning PWA.
Writes plain PNGs by hand using zlib + struct. Draws a simple blocky
letter "D" on a dark slate background. Run with: python gen_icons.py
Safe to delete after icons/*.png exist; kept in repo for easy regeneration
if the color scheme ever changes.
"""
import struct
import zlib
import os

BG = (30, 41, 59)      # slate-800
FG = (56, 189, 248)    # sky-400 accent

# 5x7 bitmap for a blocky "D" (1 = foreground)
D_GLYPH = [
    "11110",
    "11011",
    "10011",
    "10011",
    "10011",
    "11011",
    "11110",
]

def make_png(path, size):
    glyph_rows = len(D_GLYPH)
    glyph_cols = len(D_GLYPH[0])
    # scale glyph to ~60% of icon height, centered
    scale = max(1, int((size * 0.6) / glyph_rows))
    gw, gh = glyph_cols * scale, glyph_rows * scale
    ox, oy = (size - gw) // 2, (size - gh) // 2

    rows = []
    for y in range(size):
        row = bytearray()
        for x in range(size):
            r, g, b = BG
            if ox <= x < ox + gw and oy <= y < oy + gh:
                gx, gy = (x - ox) // scale, (y - oy) // scale
                if D_GLYPH[gy][gx] == "1":
                    r, g, b = FG
            row += bytes((r, g, b, 255))
        rows.append(bytes(row))

    def chunk(tag, data):
        return (struct.pack(">I", len(data)) + tag + data +
                struct.pack(">I", zlib.crc32(tag + data) & 0xffffffff))

    sig = b"\x89PNG\r\n\x1a\n"
    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    raw = b"".join(b"\x00" + r for r in rows)
    idat = zlib.compress(raw, 9)

    with open(path, "wb") as f:
        f.write(sig)
        f.write(chunk(b"IHDR", ihdr))
        f.write(chunk(b"IDAT", idat))
        f.write(chunk(b"IEND", b""))

if __name__ == "__main__":
    here = os.path.dirname(os.path.abspath(__file__))
    for size in (192, 512, 32, 180):
        make_png(os.path.join(here, f"icon-{size}.png"), size)
        print(f"wrote icon-{size}.png")
