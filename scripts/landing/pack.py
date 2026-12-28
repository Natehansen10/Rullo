"""Turn the 4K frames from shoot.cjs into the landing page's WebP sets.

python3 scripts/landing/pack.py <folder with the .jpg frames and logs>

wide: every frame at 1920 px, to scroll through on a computer. tall: every second frame, cropped to a phone.
wide4k, tall4k: every second frame at full size, shown once the scroll rests.
With a second folder (pictures from scripts/covers/cam.cjs), also packs the power slider's 4K pictures.
Also writes src/landing/ride.json: one row per frame, and the course profile.
"""
import json, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image

src = Path(sys.argv[1])
out = Path(__file__).resolve().parents[2] / 'src/landing'
# Clip, first frame used.
CLIPS = [('drop', 18), ('steep', 0), ('climb', 0), ('night', 0), ('finish', 0)]
seq, starts, log = [], [], []
for clip, first in CLIPS:
    rows = json.loads((src / f'{clip}-log.json').read_text())
    starts.append(len(seq))
    for r in rows[first:]:
        seq.append(src / f'{clip}-{int(r[0]):03d}.jpg')
        log.append([round(r[1]), round(r[2]), round(r[3], 1)])

def pack(job):
    i, f = job
    im = Image.open(f).convert('RGB')
    im.resize((1920, 1080), Image.LANCZOS).save(out / f'wide/{i:03d}.webp', quality=60, method=6)
    if i % 2 == 0:
        im.save(out / f'wide4k/{i:03d}.webp', quality=60, method=6)
        x = round(3840 * 0.64) - 672
        tall = im.crop((x, 0, x + 1344, 2160))
        tall.save(out / f'tall4k/{i:03d}.webp', quality=58, method=6)
        tall.resize((840, 1350), Image.LANCZOS).save(out / f'tall/{i:03d}.webp', quality=56, method=6)

for d in ('wide', 'tall', 'wide4k', 'tall4k', 'zones'):
    (out / d).mkdir(parents=True, exist_ok=True)
with ThreadPoolExecutor(4) as ex:
    list(ex.map(pack, enumerate(seq)))
road = json.loads((src / 'finish-road.json').read_text())
(out / 'ride.json').write_text(json.dumps({'starts': starts, 'log': log, 'road': road}, separators=(',', ':')))
for f in Path(sys.argv[2]).glob('*-night.jpg') if len(sys.argv) > 2 else []:
    Image.open(f).convert('RGB').save(out / f"zones/{f.name.split('-')[0]}.webp", quality=62, method=6)
print(len(seq), starts)
