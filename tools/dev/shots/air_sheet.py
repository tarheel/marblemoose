"""A contact sheet (and a GIF) from tools/dev/shots/air_film.cjs frames.
Usage: python3 air_sheet.py <frames prefix, e.g. /tmp/air/upclose> <out.jpg> [label] [cols] [gif out] [scale]"""
import glob, sys
from PIL import Image, ImageDraw

prefix, out = sys.argv[1], sys.argv[2]
label = sys.argv[3] if len(sys.argv) > 3 else prefix.split('/')[-1]
cols = int(sys.argv[4]) if len(sys.argv) > 4 else 6
gif = sys.argv[5] if len(sys.argv) > 5 and sys.argv[5] != '-' else None
scale = float(sys.argv[6]) if len(sys.argv) > 6 else 0.5
files = sorted(glob.glob(f'{prefix}-[0-9][0-9].jpg'))
ims = [Image.open(f).convert('RGB') for f in files]
w, h = int(ims[0].width * scale), int(ims[0].height * scale)
rows = (len(ims) + cols - 1) // cols
sheet = Image.new('RGB', (cols * w, rows * (h + 14) + 20), (255, 255, 255))
d = ImageDraw.Draw(sheet)
d.text((4, 4), label, fill=(0, 0, 0))
for i, im in enumerate(ims):
    x, y = (i % cols) * w, 20 + (i // cols) * (h + 14)
    d.text((x + 4, y), str(i), fill=(0, 0, 0))
    sheet.paste(im.resize((w, h)), (x, y + 14))
sheet.save(out, quality=86)
if gif:
    small = [im.resize((int(im.width * 0.6), int(im.height * 0.6))) for im in ims]
    small[0].save(gif, save_all=True, append_images=small[1:], duration=160, loop=0)
print(out, sheet.size, len(ims))
