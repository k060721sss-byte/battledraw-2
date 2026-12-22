# 촬영한 프레임 + 자막·로고 + BGM·효과음 → mp4
# 사용: SRC=/tmp/reel LANG_OUT=ko|en BGM=<mp3> python3 tools/showreel/compose.py out.mp4 [--clean] [--still 1.2,5.0]
import json, os, sys, subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
HERE = os.path.dirname(os.path.abspath(__file__)); SRC = os.environ.get('SRC', '/tmp/reel'); L = os.environ.get('LANG_OUT', 'ko')
BGM = os.environ.get('BGM', '/mnt/project-files/shorts/bgm/battle-after-battle-48s.mp3')
W, H, FPS, SR = 1080, 1920, 60, 48000
OUT, CLEAN = sys.argv[1], '--clean' in sys.argv
plan = json.load(open(f'{SRC}/reel.json')); N = plan[-1]['f0'] + plan[-1]['n']; P = {p['id']: p for p in plan}
F = lambda w, s: ImageFont.truetype(f'{HERE}/fonts/Pretendard-{w}.otf', s)
WHITE, ORANGE, YEL, INK = (255, 255, 255), (255, 122, 40), (255, 200, 45), (24, 22, 24)

# 장면별 자막: [작은 줄, 큰 줄]. 큰 줄의 [ ] 안은 노란색
TXT = {
 'ko': {'rhino': ['만약에', '[코뿔소 3] vs 군인 68'], 'dogs': ['만약에', '[들개 60] vs 바이킹 30'], 'dragon': ['만약에', '[드래곤 3] vs 바이킹 150'], 'ape': ['만약에', '[고릴라 1] vs 닭 200'],
        'ballista': ['만약에', '[대형 석궁 5] vs 닭 150'], 'grenade': ['만약에', '[수류탄병 33] vs 바이킹 119'], 'soul': ['만약에', '죽은 아군이 [악령으로?]'], 'war': ['만약에', '[전부 다] 붙으면?'], 'last': ['최후의 승자', '[닭 1마리]'], 'cta': '설치 없이 바로 플레이'},
 'en': {'rhino': ['WHAT IF', '[3 RHINOS] vs 68 SOLDIERS'], 'dogs': ['WHAT IF', '[60 WILD DOGS] vs 30 VIKINGS'], 'dragon': ['WHAT IF', '[3 DRAGONS] vs 150 VIKINGS'], 'ape': ['WHAT IF', '[1 GORILLA] vs 200 CHICKENS'],
        'ballista': ['WHAT IF', '[5 BALLISTAS] vs 150 CHICKENS'], 'grenade': ['WHAT IF', '[33 GRENADIERS] vs 119 VIKINGS'], 'soul': ['WHAT IF', 'THE DEAD [FOUGHT BACK?]'], 'war': ['WHAT IF', '[EVERYONE] FIGHTS?'], 'last': ['LAST ONE STANDING', '[1 CHICKEN]'], 'cta': 'Play now in your browser'},
}[L]
URL = 'what-ifwars.5bunman.kr'

def line(parts, font, sw):
    d = ImageDraw.Draw(Image.new('L', (1, 1))); xs, x = [], 0
    for t, _ in parts: xs.append(x); x += d.textlength(t, font=font)
    asc, desc = font.getmetrics(); im = Image.new('RGBA', (int(x) + 60, asc + desc + 40), (0, 0, 0, 0)); g = ImageDraw.Draw(im)
    for (t, c), x in zip(parts, xs): g.text((30 + x, 20), t, font=font, fill=INK, stroke_width=sw, stroke_fill=INK)
    for (t, c), x in zip(parts, xs): g.text((30 + x, 20), t, font=font, fill=c)
    return im
def big(s, size, sw=7, maxw=1000):
    parts, c = [], WHITE
    for seg in s.replace('[', '\0[').replace(']', ']\0').split('\0'):
        if seg: parts.append((seg.strip('[]'), YEL if seg[0] == '[' else WHITE))
    im = line(parts, F('Black', size), sw)
    return im if im.width <= maxw + 60 else im.resize((maxw + 60, round(im.height * (maxw + 60) / im.width)), Image.LANCZOS)
def label(k):
    a, b = TXT[k]; f = F('Black', 50); w = ImageDraw.Draw(Image.new('L', (1, 1))).textlength(a, font=f)
    tag = Image.new('RGBA', (int(w) + 60, 82), (0, 0, 0, 0)); ImageDraw.Draw(tag).rounded_rectangle((0, 0, tag.width - 1, 81), 41, fill=(204, 74, 5, 255))

    g = ImageDraw.Draw(tag); bb = g.textbbox((0, 0), a, font=f); g.text(((tag.width - bb[2] - bb[0]) / 2, (82 - bb[3] - bb[1]) / 2), a, font=f, fill=WHITE)
    m = big(b, 140 if k in ('war', 'last') else 112); im = Image.new('RGBA', (max(tag.width, m.width), 70 + m.height), (0, 0, 0, 0))
    im.alpha_composite(m, ((im.width - m.width) // 2, 70)); im.alpha_composite(tag, ((im.width - tag.width) // 2, 0)); return im
LAB = {k: label(k) for k in P}
logo = Image.open(f'{SRC}/logo.png'); logo = logo.crop(logo.getbbox()); logo = logo.resize((860, round(logo.height * 860 / logo.width)), Image.LANCZOS)
def pill(s, size, bg):
    f = F('Black', size); bb = ImageDraw.Draw(Image.new('L', (1, 1))).textbbox((0, 0), s, font=f); h = round(size * 1.75)
    im = Image.new('RGBA', (bb[2] + size * 2, h), (0, 0, 0, 0)); g = ImageDraw.Draw(im); g.rounded_rectangle((0, 0, im.width - 1, h - 1), h // 2, fill=bg + (255,)); g.text((size, (h - bb[3] - bb[1]) / 2), s, font=f, fill=WHITE); return im
cta = pill(TXT['cta'], 52, INK); url = pill(URL, 60, (204, 74, 5))

def put(fr, im, cx, cy, s=1.0, a=1.0):
    if s != 1: im = im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.BILINEAR)
    if a < 1: im = im.copy(); im.putalpha(im.getchannel('A').point(lambda v: int(v * a)))
    fr.paste(im, (round(cx - im.width / 2), round(cy - im.height / 2)), im)
pop = lambda i: 1 - 0.3 * np.exp(-i / 2.4) * np.cos(i / 1.9)   # 등장: 작게 시작해 살짝 튕기며 자리 잡음
HIT = 60   # last 장면에서 로고가 꽂히는 프레임 (정적 1초 뒤)

def frame(n):
    p = next(p for p in reversed(plan) if n >= p['f0']); i = n - p['f0']; k = p['id']
    fr = Image.open(f"{SRC}/{k}/{i:05d}.jpg").convert('RGB')
    if k != 'last' and i < 3: fr = Image.blend(fr, Image.new('RGB', fr.size, (255, 250, 238)), [0.55, 0.3, 0.12][i]) if n else fr   # 컷마다 짧은 번쩍임
    if CLEAN and k != 'last': return fr
    if k == 'last':
        if i < HIT:
            if i >= 12 and not CLEAN: put(fr, LAB['last'], W / 2, 430, pop(i - 12))
        else:
            j = i - HIT; put(fr, logo, W / 2 + (np.sin(j * 2.1) * 14 * np.exp(-j / 6)), 600, 1 + 1.1 * np.exp(-j / 2.2))
            if j < 4: fr = Image.blend(fr, Image.new('RGB', fr.size, (255, 250, 238)), [0.7, 0.45, 0.2, 0.08][j])
            if j >= 24: put(fr, cta, W / 2, 1440, pop(j - 24))
            if j >= 36: put(fr, url, W / 2, 1550, pop(j - 36))
    else: put(fr, LAB[k], W / 2, 400, pop(i) if n else 1)
    return fr

if '--still' in sys.argv:
    ts = [float(x) for x in sys.argv[sys.argv.index('--still') + 1].split(',')]; ims = [frame(min(N - 1, round(t * FPS))).resize((360, 640), Image.LANCZOS) for t in ts]
    c = min(6, len(ims)); sh = Image.new('RGB', (360 * c, 640 * -(-len(ims) // c)))
    for q, im in enumerate(ims): sh.paste(im, (360 * (q % c), 640 * (q // c)))
    sh.save(OUT); sys.exit()

# 소리: BGM 14.13초(마디 첫 박)부터. 36.0초에 음악이 끊기는 자리가 '닭 한 마리' 정적, 로고에서 마지막 타격(39.60초~)으로 점프
def load(path): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout, 'f4').reshape(-1, 2)
mix = np.zeros((round(N / FPS * SR) + SR * 4, 2), 'f4'); b = load(BGM)
def add(x, t, g):
    i = max(0, round(t * SR)); e = min(len(mix), i + len(x)); mix[i:e] += x[:e - i] * np.float32(g)
def cut(a, z, fi=0.004, fo=0.03):
    x = b[round(a * SR):round(z * SR)].copy(); k = round(fi * SR); x[:k] *= np.linspace(0, 1, k, dtype='f4')[:, None]; k = round(fo * SR); x[-k:] *= np.linspace(1, 0, k, dtype='f4')[:, None]; return x
MG = 0.62; tl = P['last']['f0'] / FPS
add(cut(14.13, 14.13 + tl + 0.12, fo=0.12), 0, MG)
seg = b[round(39.3 * SR):round(40.3 * SR)]; e = np.abs(seg).max(1); on = 39.3 + np.argmax(e > 0.35 * e.max()) / SR
add(cut(on - 0.01, min(on + 4.2, len(b) / SR), fo=1.2), tl + HIT / FPS - 0.01, MG * 1.15)
S = {}; SAMP = f'{HERE}/../../src/audio/samples'
G = {'gun': .3, 'grenade_boom': .75, 'ape_slam': 1.0, 'rhino_ram': 1.0, 'dragon_fire': .9, 'soul_raise': .7, 'chicken_peck': .3, 'bow_shot': .5, 'axe_swing': .35, 'axe_chop': .4, 'bite': .5}
sfx = np.zeros_like(mix); music, mix = mix, sfx
for p in plan:
    for ev in json.load(open(f"{SRC}/{p['id']}/meta.json"))['sfx']:
        f = f"{SAMP}/{ev['name']}.mp3"
        if not os.path.exists(f): continue
        if f not in S: S[f] = load(f)
        x = S[f]; m = round(((p['f0'] + p['n']) / FPS - p['f0'] / FPS - ev['t'] + 0.35) * SR)   # 장면이 바뀌면 여운만 남기고 자름
        if len(x) > m > 2000: x = x[:m].copy(); q = min(m, SR // 4); x[-q:] *= np.linspace(1, 0, q, dtype='f4')[:, None]
        add(x, p['f0'] / FPS + ev['t'], ev['gain'] * G.get(ev['name'], .5) * (0.5 if p['id'] == 'war' else 1))
pk = np.abs(mix).max(); print('sfx peak', pk); mix = np.tanh(mix * 0.8) * 0.8
out = music + mix; out = np.tanh(out * 0.95)[:round(N / FPS * SR)].astype('f4'); out[-SR // 2:] *= np.linspace(1, 0, SR // 2, dtype='f4')[:, None]
wav = OUT + '.f32'; out.tofile(wav)
ff = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-i', wav,
  '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', '-shortest', OUT], stdin=subprocess.PIPE)
from concurrent.futures import ThreadPoolExecutor
with ThreadPoolExecutor(4) as ex:
    for s in range(0, N, 32):
        for fr in ex.map(lambda n: frame(n).tobytes(), range(s, min(N, s + 32))): ff.stdin.write(fr)
ff.stdin.close(); assert ff.wait() == 0; os.remove(wav); print(OUT, N / FPS, 's')
