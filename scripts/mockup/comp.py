from PIL import Image,ImageDraw;import os
os.makedirs('out',exist_ok=True)
ui=Image.open('homeui.png').convert('RGBA');hud=[Image.open(f'hud{i}.png').convert('RGBA') for i in range(4)]
def fade(im,a):
  im=im.copy();im.putalpha(im.getchannel('A').point(lambda v:int(v*a)));return im
cl=lambda x:max(0,min(1,x))
for i in range(132):
  t=i/24;f=Image.open(f'fr/{i:03d}.jpg').convert('RGBA')
  a=1-cl((t-1.15)/.5);b=cl((t-3.1)/.5)
  if a>0:
    f.alpha_composite(fade(ui,a))
  if b>0:f.alpha_composite(fade(hud[min(3,int((t-3.1)/.6))],b))
  f.convert('RGB').save(f'out/{i:03d}.png')
