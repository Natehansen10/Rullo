"""Joins the day and night frames from shoot.cjs: at 2.9 s a ring of light leaves the rider and turns day to night.
python3 scripts/share/pack.py <folder with the frames>  ->  <folder>/share-card.mp4 (needs numpy, Pillow, ffmpeg)
"""
import subprocess,sys
import math,os
from PIL import Image
import numpy as np
from concurrent.futures import ProcessPoolExecutor
V=sys.argv[1]; W,H=1200,630; cx,cy=560,400; t0,t1=2.9,4.25
yy,xx=np.mgrid[0:H,0:W]; r=np.hypot(xx-cx,(yy-cy)*1.25).astype('f4')
def one(i):
    t=i/30; d=f'{V}/day{i:03d}.jpg'; n=f'{V}/night{i:03d}.jpg'
    if t<t0: im=Image.open(d)
    elif t>=t1: im=Image.open(n)
    else:
        D=np.asarray(Image.open(d)).astype('f4');N=np.asarray(Image.open(n)).astype('f4')
        k=(t-t0)/(t1-t0); R=k**1.7*980-20
        m=np.clip((R-r)/26+.5,0,1)[...,None]
        ring=(np.exp(-((r-R)/9)**2)*1.0+np.exp(-((r-R)/34)**2)*.45)[...,None]*min(1,k*6)
        o=D*(1-m)+N*m; o=255-(255-o)*(1-np.clip(ring*np.array([1,.55,.25]),0,1)); im=Image.fromarray(o.clip(0,255).astype('u1'))
    im.save(f'{V}/c/{i:03d}.jpg',quality=95)
if __name__=='__main__':
    os.makedirs(f'{V}/c',exist_ok=True)
    with ProcessPoolExecutor(4) as e: list(e.map(one,range(210)))
    subprocess.run(['ffmpeg','-y','-loglevel','error','-framerate','30','-i',f'{V}/c/%03d.jpg','-c:v','libx264','-crf','24','-preset','slow','-pix_fmt','yuv420p','-movflags','+faststart',f'{V}/share-card.mp4'],check=True)
