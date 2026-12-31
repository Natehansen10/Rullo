# python3 scripts/riders/pack.py shots-dir : the shots as WebP in public/riders. Their names say where they go.
# Of every jersey there is only the rider: the box in SHOTS (src/world/studio.ts), which profile.css lays back over the road.
import glob, os, sys
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

def save(im, path, q):
    path = f'public/riders/{path}.webp'
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, quality=q, method=6)

def small(im, w):
    return im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)

def one(f):
    kind, name = os.path.basename(f)[:-4].split('-', 1)
    im = Image.open(f).convert('RGB')
    if kind == 'face':
        return save(small(im, 288), f'faces/{name}', 84)
    if kind == 'part':
        return save(small(im, 192), f'parts/{name}', 82)
    if name.endswith('-tall'):
        return save(im, f'{kind}/{name}', 76)
    save(im, f'{kind}/{name}-4k', 74)
    save(small(im, im.width // 2), f'{kind}/{name}', 78)

with ThreadPoolExecutor(4) as ex:
    list(ex.map(one, glob.glob(sys.argv[1] + '/*.png')))
