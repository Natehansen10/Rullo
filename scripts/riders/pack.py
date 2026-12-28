# python3 scripts/riders/pack.py shots-dir : the shots as WebP in public/riders.
import glob, os, sys
from PIL import Image

for f in glob.glob(sys.argv[1] + '/*.jpg'):
    kind, name = os.path.basename(f)[:-4].split('-', 1)
    im = Image.open(f).convert('RGB')
    if kind == 'face':
        im.resize((240, 240), Image.LANCZOS).save(f'public/riders/faces/{name}.webp', quality=82, method=6)
    else:
        if im.width > 1600:
            im = im.resize((1600, 1000), Image.LANCZOS)
        im.save(f'public/riders/{kind}/{name}.webp', quality=74, method=6)
