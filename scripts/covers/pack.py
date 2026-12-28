# python3 scripts/covers/pack.py shots-dir : the three sizes of every picture (3840, 1920 and 800 px wide, from shots of 3840 x 2400), as WebP in public/covers/day and /night.
import glob, os, sys
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

def one(f):
    name, light = os.path.basename(f)[:-4].rsplit('-', 1)
    im = Image.open(f).convert('RGB')
    d = f'public/covers/{light}'
    os.makedirs(d, exist_ok=True)
    im.save(f'{d}/{name}-4k.webp', quality=66, method=5)
    im.resize((1920, 1200), Image.LANCZOS).save(f'{d}/{name}-wide.webp', quality=74, method=5)
    im.resize((800, 500), Image.LANCZOS).save(f'{d}/{name}.webp', quality=76, method=5)

with ThreadPoolExecutor(4) as ex:
    list(ex.map(one, glob.glob(sys.argv[1] + '/*.jpg')))
