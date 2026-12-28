# python3 scripts/riders/pack.py shots-dir : the shots as WebP in public/riders.
# The road is kept whole, once. Of every jersey only the rider is kept: BOX, in pixels of the shot.
# src/styles/profile.css lays it back in the same place (.pg-me-rider), so change both.
import glob, os, sys
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

BOX = {'wide': (2208, 360, 3168, 2136), 'tall': (416, 390, 1066, 1628)}

def save(im, path, q):
    im.save(f'public/riders/{path}.webp', quality=q, method=6)

def one(f):
    kind, name = os.path.basename(f)[:-4].split('-', 1)
    im = Image.open(f).convert('RGB')
    if kind == 'face':
        return save(im.resize((288, 288), Image.LANCZOS), f'faces/{name}', 84)
    view = 'tall' if name.endswith('-tall') else 'wide'
    if not name.startswith('road'):
        im = im.crop(BOX[view])
    if view == 'tall':
        return save(im, f'{kind}/{name}', 76)
    save(im, f'{kind}/{name}-4k', 74)
    save(im.resize((im.width // 2, im.height // 2), Image.LANCZOS), f'{kind}/{name}', 78)

with ThreadPoolExecutor(4) as ex:
    list(ex.map(one, glob.glob(sys.argv[1] + '/*.jpg')))
