# python3 scripts/fitness/pack.py shots-dir : the shots as WebP in public/fitness. Their names say where they go.
import glob, os, sys
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

def save(im, path, q):
    path = f'public/fitness/{path}.webp'
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, quality=q, method=6)

def one(f):
    light, name = os.path.basename(f)[:-4].split('-', 1)
    im = Image.open(f).convert('RGB')
    if name.startswith('rider-'):
        # Three quarters of the shot: sharp on a dense laptop screen at a third less to load.
        return save(im if name.endswith('-tall') else im.resize((round(im.width * 0.75), round(im.height * 0.75)), Image.LANCZOS), f'{light}/{name}', 80)
    if name.endswith('-tall'):
        return save(im, f'{light}/{name}', 78)
    save(im, f'{light}/{name}-large', 72)
    save(im.resize((im.width // 2, im.height // 2), Image.LANCZOS), f'{light}/{name}', 80)

with ThreadPoolExecutor(4) as ex:
    list(ex.map(one, glob.glob(sys.argv[1] + '/*.jpg')))
