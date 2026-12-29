"""人物の画像を webp に縮める。高齢の人は髪を白髪にする（python build-textures.py <Rocketboxのフォルダ> <cast.json> <出力先>）"""
import sys, json, glob, os
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
R, C, OUT = sys.argv[1:4]
GREY = {'sakura': 1.0, 'yoko': .92}
# 髪以外（顔・首・目や口の部品）の範囲。画像の左上を0、右下を1とした割合
SKIN = {'sakura': [[(140,190),(175,190),(205,130),(235,100),(280,90),(320,88),(398,100),(422,150),(470,188),(505,200),(500,270),(530,328),(644,328),(644,392),(480,440),(320,458),(160,440),(0,392),(0,328),(110,325),(150,280)], [(0,385),(85,385),(90,535),(214,540),(214,644),(0,644)]],
        'yoko': [[(135,205),(165,195),(195,195),(235,130),(270,90),(330,80),(390,100),(430,150),(455,195),(485,195),(515,205),(505,280),(560,315),(644,345),(644,388),(480,412),(420,460),(410,505),(320,550),(230,515),(225,460),(165,408),(0,388),(0,345),(100,310),(150,275)], [(0,385),(85,385),(90,535),(232,540),(232,644),(0,644)]]}
def one(a):
    k, n = a; crowd = k[0] == 'c' and k[1:].isdigit()
    for f in glob.glob(f'{R}/Assets/Avatars/*/{n}/Textures/*.tga'):
        kind = os.path.basename(f)[:-4].split('_', 1)[1]
        if 'specular' in kind or (crowd and 'normal' in kind): continue
        im = Image.open(f); part = kind.split('_')[0]; normal = 'normal' in kind
        im = im.convert('RGBA' if part == 'opacity' else 'RGB')
        s = 512 if crowd or part == 'opacity' or normal else 1024; im = im.resize((s, s), Image.LANCZOS)
        if k in GREY and not normal and part in ('head', 'opacity'):
            x = np.asarray(im).astype(float) / 255; c = x[..., :3]; lum = c @ [.3, .59, .11]
            M = Image.new('L', (644, 644), 255); [ImageDraw.Draw(M).polygon(q, fill=0) for q in (SKIN[k] if part == 'head' else [])]
            m = np.asarray(M.filter(ImageFilter.GaussianBlur(4)).resize((s, s))) / 255.
            if k == 'yoko' and part == 'head': m = m * np.clip((.56 - lum) / .12, 0, 1)
            g = np.clip((.42 if k == 'sakura' else .36) + lum * .8, 0, .95)[..., None] * np.array([1, .985, .96]); w = (m * GREY[k])[..., None]; x[..., :3] = c * (1 - w) + g * w; im = Image.fromarray((x * 255).clip(0, 255).astype('uint8'), im.mode)
        im.save(f'{OUT}/{k}_{part}{"_n" if normal else ""}.webp', quality=82 if not normal else 78, method=5, exact=False)
if __name__ == '__main__':
    with ProcessPoolExecutor(4) as e: list(e.map(one, json.load(open(C)).items()))
