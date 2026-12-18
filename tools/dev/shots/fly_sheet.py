"""Contact sheets from tools/dev/shots/fly_film.cjs frames: the whole flight (every frame scaled down, in rows) and a
close strip of the wing beats (each frame cropped round the unicorn's body).
Usage: python3 fly_sheet.py <frames prefix, e.g. /tmp/fly/after/fly> <out prefix> [label] [cols] [crop w] [crop h]
Writes <out prefix>-flight.jpg and <out prefix>-beats.jpg."""
import glob, json, sys
from PIL import Image, ImageDraw

prefix, out = sys.argv[1], sys.argv[2]
label = sys.argv[3] if len(sys.argv) > 3 else prefix.split('/')[-1]
cols = int(sys.argv[4]) if len(sys.argv) > 4 else 6
cw = int(sys.argv[5]) if len(sys.argv) > 5 else 320
ch = int(sys.argv[6]) if len(sys.argv) > 6 else 220
meta = json.load(open(prefix + '.json'))

files = sorted(glob.glob(f'{prefix}-fly-*.jpg'))
im0 = Image.open(files[0])
tw, th = im0.width // 2, im0.height // 2
rows = (len(files) + cols - 1) // cols
sheet = Image.new('RGB', (cols * tw, rows * (th + 16) + 22), (255, 255, 255))
d = ImageDraw.Draw(sheet)
d.text((4, 4), f'{label}: whole flight, {len(files)} frames, frame numbers at 60 a second from the start (flight ends at {meta["end"]})', fill=(0, 0, 0))
for i, f in enumerate(files):
    im = Image.open(f).convert('RGB').resize((tw, th))
    x, y = (i % cols) * tw, 22 + (i // cols) * (th + 16)
    sheet.paste(im, (x, y + 16))
    p = meta['fly'][i]
    k = meta['flyFrames'][i]
    d.text((x + 4, y + 2), f'{k}' + (f'  scale {p["s"]:.2f}' if p else ''), fill=(0, 0, 0))
sheet.save(out + '-flight.jpg', quality=85)
print(out + '-flight.jpg', sheet.size)

files = sorted(glob.glob(f'{prefix}-beat-*.jpg'))
if files:
    bc = min(len(files), 8)
    rows = (len(files) + bc - 1) // bc
    sheet = Image.new('RGB', (bc * cw, rows * (ch + 16) + 22), (255, 255, 255))
    d = ImageDraw.Draw(sheet)
    d.text((4, 4), f'{label}: wing beats, {len(files)} frames, cropped round the body', fill=(0, 0, 0))
    for i, f in enumerate(files):
        im = Image.open(f).convert('RGB')
        p = meta['beat'][i] or {'x': im.width / 2, 'y': im.height / 2}
        x0 = int(p['x'] - cw / 2); y0 = int(p['y'] - ch * 0.7)
        tile = im.crop((x0, y0, x0 + cw, y0 + ch))
        x, y = (i % bc) * cw, 22 + (i // bc) * (ch + 16)
        sheet.paste(tile, (x, y + 16))
        d.text((x + 4, y + 2), str(i), fill=(0, 0, 0))
    sheet.save(out + '-beats.jpg', quality=88)
    print(out + '-beats.jpg', sheet.size)
