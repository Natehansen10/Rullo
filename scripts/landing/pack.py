"""Turn the frames from shoot.cjs into the landing page's two WebP sets.

python3 scripts/landing/pack.py <folder with the .jpg frames and logs>

wide: every frame at 1440 px, for computers. tall: every second frame, cropped to a phone.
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
    im.resize((1440, 810), Image.LANCZOS).save(out / f'wide/{i:03d}.webp', quality=58, method=6)
    if i % 2 == 0:
        x = round(1600 * 0.64) - 280
        im.crop((x, 0, x + 560, 900)).save(out / f'tall/{i:03d}.webp', quality=56, method=6)

for d in ('wide', 'tall'):
    (out / d).mkdir(parents=True, exist_ok=True)
with ThreadPoolExecutor(8) as ex:
    list(ex.map(pack, enumerate(seq)))
road = json.loads((src / 'finish-road.json').read_text())
(out / 'ride.json').write_text(json.dumps({'starts': starts, 'log': log, 'road': road}, separators=(',', ':')))
print(len(seq), starts)
