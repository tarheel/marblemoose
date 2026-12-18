"""Contact sheets from tools/dev/shots/life_film.cjs frames: one row per sheet (stride, stop, go), frames left to right,
cropped round the middle, with thin fixed vertical lines so a planted foot shows as standing still against them.
Usage: python3 life_sheet.py <frames prefix, e.g. /tmp/film/after/yeti> <out.jpg> [label] [crop w] [crop h]"""
import glob, sys
from PIL import Image, ImageDraw

prefix, out = sys.argv[1], sys.argv[2]
label = sys.argv[3] if len(sys.argv) > 3 else prefix.split('/')[-1]
cw = int(sys.argv[4]) if len(sys.argv) > 4 else 300
ch = int(sys.argv[5]) if len(sys.argv) > 5 else 300
rows = []
for name in ('stride', 'stop', 'go'):
    files = sorted(glob.glob(f'{prefix}-{name}-*.png'))
    if files: rows.append((name, files))
cols = max(len(f) for _, f in rows)
W, H = cols * cw, len(rows) * (ch + 18) + 22
sheet = Image.new('RGB', (W, H), (255, 255, 255))
d = ImageDraw.Draw(sheet)
d.text((4, 4), label, fill=(0, 0, 0))
for r, (name, files) in enumerate(rows):
    y0 = 22 + r * (ch + 18)
    d.text((4, y0), name, fill=(0, 0, 0))
    for c, f in enumerate(files):
        im = Image.open(f).convert('RGB')
        x = (im.width - cw) // 2; y = (im.height - ch) // 2
        tile = im.crop((x, y, x + cw, y + ch))
        td = ImageDraw.Draw(tile)
        for gx in range(0, cw, 25): td.line([(gx, ch - 60), (gx, ch)], fill=(255, 0, 0) if gx % 100 == 0 else (200, 120, 120))
        sheet.paste(tile, (c * cw, y0 + 14))
sheet.save(out, quality=88)
print(out, sheet.size)
