"""人物の画像を、日本人らしい肌・髪・瞳の色に整えて webp にする
python -I build-textures.py <Rocketboxのフォルダ> <cast.json> <変換済みglbのフォルダ> <出力先>
肌の色は顔の中心の平均から測り、髪は暗い部分を黒に寄せ、瞳はこげ茶にする。高齢の人は白髪にし、しわを別の人の画像から移す"""
import sys, json, glob, os, struct
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
GREY = {'sakura': 1.0, 'yoko': .92}; WRINKLE = {'sakura': .85, 'yoko': .5, 'megumi': .4}
# 肌の目標（Lab）。年と男女で少し変える
SKINLAB = {'f': (71, 11.5, 19), 'm': (66, 12.5, 21), 'old': (66, 13, 20), 'kid': (72, 12.5, 19.5)}
KIND = {'sakura': 'old', 'yoko': 'old', 'takeshi': 'old', 'tanaka': 'old', 'mori': 'old', 'haruto': 'kid', 'satou': 'm', 'kobayashi': 'm', 'c2': 'm', 'c3': 'm'}
SKIN = {'sakura': [[(140,190),(175,190),(205,130),(235,100),(280,90),(320,88),(398,100),(422,150),(470,188),(505,200),(500,270),(530,328),(644,328),(644,392),(480,440),(320,458),(160,440),(0,392),(0,328),(110,325),(150,280)], [(0,385),(85,385),(90,535),(214,540),(214,644),(0,644)]],
        'yoko': [[(135,205),(165,195),(195,195),(235,130),(270,90),(330,80),(390,100),(430,150),(455,195),(485,195),(515,205),(505,280),(560,315),(644,345),(644,388),(480,412),(420,460),(410,505),(320,550),(230,515),(225,460),(165,408),(0,388),(0,345),(100,310),(150,275)], [(0,385),(85,385),(90,535),(232,540),(232,644),(0,644)]]}
# 金髪の人は、髪の範囲を多角形で決めて黒髪にする（1024px）
HAIR = {'hara': [[(0,0),(0,425),(60,425),(115,410),(178,335),(212,302),(262,300),(303,325),(330,245),(362,165),(425,138),(512,122),(600,138),(662,165),(692,245),(722,325),(765,300),(812,302),(850,340),(915,440),(965,425),(1024,425),(1024,0)], [(500,800),(680,792),(790,800),(785,640),(1024,620),(1024,1024),(500,1024)]]}
def lab(c):
    c = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4) @ np.array([[.4124, .2126, .0193], [.3576, .7152, .1192], [.1805, .0722, .9505]]) / [.9505, 1, 1.089]
    f = np.where(c > .008856, np.cbrt(np.maximum(c, 1e-9)), 7.787 * c + 16 / 116); return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)
def rgb(L):
    y = (L[..., 0] + 16) / 116; f = np.stack([y + L[..., 1] / 500, y, y - L[..., 2] / 200], -1); c = np.where(f > .2069, f ** 3, (f - 16 / 116) / 7.787) * [.9505, 1, 1.089] @ np.array([[3.2406, -.9689, .0557], [-1.5372, 1.8758, -.2040], [-.4986, .0415, 1.0570]])
    c = c.clip(0, 1); return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055).clip(0, 1)
def limbs(glb, s):  # 手・足・首の皮膚が出ているところ（骨の割り当てから）
    b = open(glb, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; J = json.loads(b[20:20 + n]); B = b[28 + n:]; nm = [J['nodes'][j]['name'] for j in J['skins'][0]['joints']]
    def acc(i):
        a = J['accessors'][i]; v = J['bufferViews'][a['bufferView']]; d = {5121: 'u1', 5123: '<u2', 5125: '<u4', 5126: '<f4'}[a['componentType']]; w = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0); z = np.dtype(d).itemsize * w; st = v.get('byteStride') or z
        return np.stack([np.frombuffer(B, d, w, o + k * st) for k in range(a['count'])]) if st != z else np.frombuffer(B, d, w * a['count'], o).reshape(-1, w)
    M = Image.new('L', (s, s), 0); D = ImageDraw.Draw(M)
    for p in J['meshes'][0]['primitives']:
        if 'body' not in J['materials'][p['material']]['name']: continue
        A = p['attributes']; uv = acc(A['TEXCOORD_0']) % 1.0001 * s; j = acc(A['JOINTS_0']); w = acc(A['WEIGHTS_0']); I = acc(p['indices']).reshape(-1, 3)
        ok = np.array([any(t in x for t in ('Hand', 'Finger', 'Neck', 'Head', 'Forearm', 'Calf', 'Foot', 'Thigh', 'Clavicle', 'Spine2', 'UpperArm')) for x in nm]); m = ok[j[np.arange(len(j)), w.argmax(1)]]
        for t in I:
            if m[t].all(): D.polygon([tuple(uv[k]) for k in t], fill=255)
    return np.asarray(M.filter(ImageFilter.GaussianBlur(2))) / 255.
def one(a):
    R, OUT, G, C, k = a; n = C[k]; crowd = k[0] == 'c' and k[1:].isdigit(); F = sorted(glob.glob(f'{R}/Assets/Avatars/*/{n}/Textures/*.tga'), key=lambda f: 'head' not in f); shift = None
    for f in F:
        kind = os.path.basename(f)[:-4].split('_', 1)[1]
        if 'specular' in kind or (crowd and 'normal' in kind): continue
        im = Image.open(f); part = kind.split('_')[0]; normal = 'normal' in kind; im = im.convert('RGBA' if part == 'opacity' else 'RGB'); s = 512 if (crowd and part != 'head') or part == 'opacity' or normal else 1024; im = im.resize((s, s), Image.LANCZOS)
        if not normal and part in ('head', 'opacity', 'body'):
            x = np.asarray(im).astype(float) / 255; c = x[..., :3]; Y, X = np.mgrid[0:s, 0:s] / s; lum = c @ [.3, .59, .11]
            if part == 'opacity' or part == 'head':
                hair = 1 - np.clip((lum - (.34 if part == 'head' else 2)) / .14, 0, 1); hair = hair * (Y < .6) if part == 'head' else hair
                if part == 'head':
                    hair = np.maximum(hair, 0); low = ((Y > .607) & (X < .13)) | ((Y > (.82 if k == 'hara' else .65)) & (X < .33))
                    L = lab(c); core = L[int(.30 * s):int(.44 * s), int(.40 * s):int(.60 * s)].reshape(-1, 3); m = np.median(core[core[:, 0] > 45], 0); shift = (m, np.array(SKINLAB[KIND.get(k, 'f')]) - m)
                    d = L - m; w = np.exp(-((d[..., 1] / 16) ** 2 + (d[..., 2] / 17) ** 2) ** 2) * np.clip((L[..., 0] - 22) / 16, 0, 1) * (~low); L2 = L + shift[1] * w[..., None]; L2[..., 1] = L2[..., 1] - (L2[..., 1] - (m + shift[1])[1]) * .3 * w * (np.abs(d[..., 1]) < 9)
                    if k in WRINKLE:  # しわ：たけしさんの顔の細かな陰影を移す
                        o = Image.open(glob.glob(f'{R}/Assets/Avatars/*/{C["tanaka"]}/Textures/*head_color.tga')[0]).convert('L').resize((s, s), Image.LANCZOS); hi = np.asarray(o).astype(float) - np.asarray(o.filter(ImageFilter.GaussianBlur(9))).astype(float)
                        mk = np.exp(-((X - .5) / .13) ** 4 - ((Y - .33) / .13) ** 4) * (1 - np.exp(-(((np.abs(X - .5) - .075) / .035) ** 2 + ((Y - .283) / .016) ** 2) ** 2)) * (1 - np.exp(-((X - .5) / .07) ** 4 - ((Y - .405) / .03) ** 4)); L2[..., 0] += np.clip(hi, -30, 14) * .42 * mk * WRINKLE[k]
                    c = rgb(L2); island = ((Y > .6) & (X > .33)) * (1 - np.clip(w * 1.6, 0, 1)); mouth = np.exp(-(((X - .5) / .085) ** 4 + ((Y - .405) / .034) ** 4)) + np.exp(-(((X - .5) / .05) ** 4 + ((Y - .352) / .02) ** 4)); hair = hair * (1 - np.clip(mouth * 1.5, 0, 1))
                    e = np.hypot(X - .2625, Y - .932); iris = np.clip((.0225 - e) / .003, 0, 1)[..., None]; il = c @ [.3, .59, .11]; c = c * (1 - iris) + (np.clip(il * .62, 0, 1)[..., None] * np.array([1.0, .62, .38])) * iris * (il[..., None] < .75) + c * iris * (il[..., None] >= .75)
                    if k == 'aoki': hair = np.maximum(hair, (Y < .1) * 1.)      # 髪かざりの黄色を消す
                else: hair = np.ones_like(lum) * (1 if k != 'sakura' else 0)
                if k not in GREY:
                    if part == 'head' and k in ('c4', 'c2', 'c3', 'mori'): hair = np.maximum(hair, np.clip((.62 - lum) / .15, 0, 1) * (np.maximum(np.abs(X - .5) - .13, 0) / .03).clip(0, 1) * (Y < .32) + island * .999)
                    if part == 'head': hair = np.maximum(hair, island * 1.)
                    l2 = c @ [.3, .59, .11]; dark = (l2 * ({'c4': .55, 'hara': .34}.get(k, .74)) + .018)[..., None] * np.array([1.06, .97, .9]); hair = hair[..., None] * .92; c = c * (1 - hair) + dark * hair
                else:
                    M = Image.new('L', (644, 644), 255); [ImageDraw.Draw(M).polygon(q, fill=0) for q in (SKIN[k] if part == 'head' else [])]; m = np.asarray(M.filter(ImageFilter.GaussianBlur(4)).resize((s, s))) / 255.
                    if k == 'yoko' and part == 'head': m = m * np.clip((.56 - lum) / .12, 0, 1)
                    g = np.clip((.42 if k == 'sakura' else .36) + lum * .8, 0, .95)[..., None] * np.array([1, .985, .96]); w = (m * GREY[k])[..., None]; c = c * (1 - w) + g * w
                    if part == 'head': b = np.clip((.5 - lum) / .12, 0, 1) * ((np.abs(np.abs(X - .5) - .075) < .05) & (np.abs(Y - .255) < .018)); c = c * (1 - .6 * b[..., None]) + .55 * .6 * b[..., None]
            elif shift is not None:
                L = lab(c); m, d0 = shift; d = L - m; w = np.exp(-((d[..., 1] / 13) ** 2 + (d[..., 2] / 13) ** 2) ** 2) * np.clip((L[..., 0] - 25) / 15, 0, 1) * limbs(f'{G}/{k}.glb', s); c = rgb(L + d0 * w[..., None])
            if part == 'head' and k in HAIR:
                M = Image.new('L', (1024, 1024), 0); [ImageDraw.Draw(M).polygon(q, fill=255) for q in HAIR[k]]; m = (np.asarray(M.filter(ImageFilter.GaussianBlur(9)).resize((s, s))) / 255.)[..., None]; src = np.asarray(im).astype(float)[..., :3] / 255 @ [.3, .59, .11]; c = c * (1 - m) + (src ** 1.3 * .3 + .015)[..., None] * np.array([1.06, .97, .9]) * m
            y = np.asarray(im).copy(); y[..., :3] = (c * 255).clip(0, 255).astype('uint8'); im = Image.fromarray(y, im.mode)
        if crowd and part == 'head': im = im.resize((512, 512), Image.LANCZOS)
        im.save(f'{OUT}/{k}_{part}{"_n" if normal else ""}.webp', quality=82 if not normal else 78, method=5, exact=False)
if __name__ == '__main__':
    R, CJ, G, OUT = sys.argv[1:5]; C = json.load(open(CJ))
    with ProcessPoolExecutor(4) as e: list(e.map(one, [(R, OUT, G, C, k) for k in C]))
