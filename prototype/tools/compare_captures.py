"""Compara duas pastas de capturas do Revisor de telas, pixel a pixel (usa Pillow).
Uso: node tools/screen_patrol.js --saida /tmp/antes --sem-toques --so tablet-claro   (repita por variante, antes e depois de mexer no CSS)
     python3 tools/compare_captures.py /tmp/antes /tmp/depois
Variantes de largura: computador-claro (1440), notebook-claro (1024), tablet-claro (768), celular-claro (390) e os escuros."""
import sys,os
from PIL import Image, ImageChops
import numpy as np
# A captura tem ruído de animação/antialias: só conta como diferente quem tiver mais de MIN_PIXELS pixels com mudança forte.
MIN_PIXELS, MIN_DELTA = 150, 40
a,b=sys.argv[1],sys.argv[2]
bad=0;tot=0
for v in sorted(os.listdir(a)):
    da=os.path.join(a,v,'capturas'); db=os.path.join(b,v,'capturas')
    if not os.path.isdir(da): continue
    for f in sorted(os.path.relpath(os.path.join(r,x),da) for r,_,fs in os.walk(da) for x in fs):
        tot+=1
        pb=os.path.join(db,f)
        if not os.path.exists(pb): print('MISSING',v,f); bad+=1; continue
        ia=Image.open(os.path.join(da,f)).convert('RGB'); ib=Image.open(pb).convert('RGB')
        if ia.size!=ib.size: print('SIZE',v,f,ia.size,ib.size); bad+=1; continue
        d=np.asarray(ImageChops.difference(ia,ib)).max(axis=2); n=int((d>=MIN_DELTA).sum())
        if n>=MIN_PIXELS: print('DIFF',v,f,n,'pixels'); bad+=1
print(tot,'checked',bad,'different')
