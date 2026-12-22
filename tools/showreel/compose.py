# 촬영한 프레임 + 자막·로고 + BGM·효과음 → mp4
# 사용: SRC=/tmp/reel LANG_OUT=ko|en BGM=<mp3> python3 tools/showreel/compose.py out.mp4 [--clean] [--still 1.2,5.0]
import json, os, sys, subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
HERE = os.path.dirname(os.path.abspath(__file__)); SRC = os.environ.get('SRC', '/tmp/reel'); L = os.environ.get('LANG_OUT', 'ko')
BGM = os.environ.get('BGM', '/mnt/project-files/shorts/bgm/battle-after-battle-48s.mp3')
W, H, FPS, SR = 1080, 1920, 60, 48000
OUT, CLEAN = sys.argv[1], '--clean' in sys.argv
plan = json.load(open(f'{SRC}/reel.json')); _l = plan[-1]; END = dict(id='end', f0=_l['f0'] + _l['n'], n=30 + 200); plan.append(END); N = plan[-1]['f0'] + plan[-1]['n']; P = {p['id']: p for p in plan}
F = lambda w, s: ImageFont.truetype(f'{HERE}/fonts/Pretendard-{w}.otf', s)
WHITE, ORANGE, YEL, INK = (255, 255, 255), (255, 122, 40), (255, 200, 45), (24, 22, 24)

# 장면별 자막: [작은 줄, 큰 줄]. 큰 줄의 [ ] 안은 노란색
TXT = {
 'ko': {'deck': ['만약에', '[인간 덱] vs 동물 덱'], 'charge': ['만약에', '바이킹 셋이 [난입하면?]'], 'dragon': ['만약에', '[드래곤 3] vs 바이킹 150'], 'ape': ['만약에', '[고릴라 1] vs 닭 200'],
        'soul': ['만약에', '죽은 아군이 [악령으로?]'], 'war': ['만약에', '[전부 다] 붙으면?'], 'cta': '설치 없이 바로 플레이', 'bio': '링크는 프로필에'},
 'en': {'deck': ['WHAT IF', '[HUMANS] vs ANIMALS'], 'charge': ['WHAT IF', '3 VIKINGS [CRASHED IN?]'], 'dragon': ['WHAT IF', '[3 DRAGONS] vs 150 VIKINGS'], 'ape': ['WHAT IF', '[1 GORILLA] vs 200 CHICKENS'],
        'soul': ['WHAT IF', 'THE DEAD [FOUGHT BACK?]'], 'war': ['WHAT IF', '[EVERYONE] FIGHTS?'], 'cta': 'Play now in your browser', 'bio': 'Link in bio'},
}[L]
URL = '5bunman.kr'

def line(parts, font, sw):
    d = ImageDraw.Draw(Image.new('L', (1, 1))); xs, x = [], 0
    for t, _ in parts: xs.append(x); x += d.textlength(t, font=font)
    asc, desc = font.getmetrics(); im = Image.new('RGBA', (int(x) + 60, asc + desc + 40), (0, 0, 0, 0)); g = ImageDraw.Draw(im)
    for (t, c), x in zip(parts, xs): g.text((30 + x, 20), t, font=font, fill=INK, stroke_width=sw, stroke_fill=INK)
    for (t, c), x in zip(parts, xs): g.text((30 + x, 20), t, font=font, fill=c)
    return im
def big(s, size, sw=7, maxw=1000):   # 색이 바뀌는 조각마다 따로 그려 하나씩 튀어나오게: [(그림, 가운데 기준 x)]
    parts = [(seg.strip('[]'), YEL if seg[0] == '[' else WHITE) for seg in s.replace('[', '\0[').replace(']', ']\0').split('\0') if seg]
    f = F('Black', size); d = ImageDraw.Draw(Image.new('L', (1, 1))); ws = [d.textlength(t, font=f) for t, _ in parts]; k = min(1, maxw / sum(ws)); x = -sum(ws) / 2; out = []
    for (t, c), w in zip(parts, ws):
        im = line([(t, c)], f, sw); out.append((im if k == 1 else im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS), (x + w / 2) * k)); x += w
    return out
def label(k):
    a, b = TXT[k]; f = F('Black', 50); w = ImageDraw.Draw(Image.new('L', (1, 1))).textlength(a, font=f)
    tag = Image.new('RGBA', (int(w) + 60, 82), (0, 0, 0, 0)); ImageDraw.Draw(tag).rounded_rectangle((0, 0, tag.width - 1, 81), 41, fill=(204, 74, 5, 255))

    g = ImageDraw.Draw(tag); bb = g.textbbox((0, 0), a, font=f); g.text(((tag.width - bb[2] - bb[0]) / 2, (82 - bb[3] - bb[1]) / 2), a, font=f, fill=WHITE)
    return tag, big(b, 140 if k == 'war' else 112)
LAB = {k: label(k) for k in P if k != 'end'}
# 로고: 낱말별 그림 + 유리 코팅(윗면 광택·모서리 빛). 빛줄기가 지나간 자리부터 유리로 바뀜
LW = 880; _full = Image.open(f'{SRC}/logo.png'); _bb = _full.getbbox(); LH = round((_bb[3] - _bb[1]) * LW / (_bb[2] - _bb[0]))
sm = lambda x: np.clip(x, 0, 1) ** 2 * (3 - 2 * np.clip(x, 0, 1))
class Word:
    def __init__(self, id):
        im = Image.open(f'{SRC}/logo_{id}.png').crop(_bb).resize((LW, LH), Image.LANCZOS); x0, y0, x1, y1 = im.getbbox(); self.im = im = im.crop((x0, y0, x1, y1)); self.cx, self.cy = (x0 + x1) / 2 - LW / 2, (y0 + y1) / 2 - LH / 2
        a = np.asarray(im).astype('f4'); self.rgb, self.a = a[..., :3], a[..., 3:]; ink = np.array([28, 28, 31] if id == 'what' else [204, 74, 5], 'f4')
        m = np.clip(1.25 - np.abs(self.rgb - ink).sum(-1) / 220, 0, 1) * (self.a[..., 0] / 255); self.m = m   # 글자 속만 (크림색 테두리 제외)
        B = lambda v, r: np.asarray(Image.fromarray((v * 255).astype('u1')).filter(ImageFilter.GaussianBlur(r))).astype('f4') / 255
        sh = lambda v, d: np.roll(v, (d, d), (0, 1)); hi = np.clip(m - sh(B(m, 1.2), 5), 0, 1) * m; lo = np.clip(m - sh(B(m, 1.5), -6), 0, 1) * m
        h, w = m.shape; Y, X = np.mgrid[0:h, 0:w].astype('f4'); self.u = X + 0.45 * (h - Y); self.span = w + 0.45 * h
        top = sm((0.47 + 0.05 * np.sin(X / w * 3.1) - Y / h) * 26) * (0.25 - 0.16 * Y / h) * m   # 윗면 광택 (아래 경계가 또렷한 반사)
        self.white = np.clip(top + 0.75 * hi, 0, 1)[..., None]; self.dark = (0.32 * lo)[..., None]
    def at(self, g, coated=False):   # g: 빛줄기 진행 0~1 (0 이하면 유리 전, 1 이상이면 다 지나감)
        if g <= 0:
            if not coated: return self.im
            g = 1
        c = -90 + (self.span + 180) * min(g, 1.0); d = self.u - c; on = sm((-d + 20) / 60)[..., None] if g < 1 and not coated else 1.0   # coated: 이미 유리라 빛만 지나감
        x = self.rgb * (1 - self.dark * on); x = x + (255 - x) * self.white * on
        if g < 1: s = (np.exp(-(d / 34) ** 2) * 0.85 + np.exp(-((d + 78) / 9) ** 2) * 0.5) * (0.25 + 0.75 * self.m); x = x + (255 - x) * np.clip(s, 0, 1)[..., None]
        return Image.fromarray(np.concatenate([x, self.a], -1).clip(0, 255).astype('u1'), 'RGBA')
WORDS = [Word(i) for i in ('what', 'if', 'wars')]
def pill(s, size, bg):
    f = F('Black', size); bb = ImageDraw.Draw(Image.new('L', (1, 1))).textbbox((0, 0), s, font=f); h = round(size * 1.75)
    im = Image.new('RGBA', (bb[2] + size * 2, h), (0, 0, 0, 0)); g = ImageDraw.Draw(im); g.rounded_rectangle((0, 0, im.width - 1, h - 1), h // 2, fill=bg + (255,)); g.text((size, (h - bb[3] - bb[1]) / 2), s, font=f, fill=WHITE); return im
def sheen(im, g):   # 알약 버튼 위로 지나가는 빛
    if not 0 < g < 1: return im
    a = np.asarray(im).astype('f4'); h, w = a.shape[:2]; Y, X = np.mgrid[0:h, 0:w]; d = X + 0.5 * (h - Y) - (-60 + (w + h + 120) * g)
    a[..., :3] += (255 - a[..., :3]) * (0.6 * np.exp(-(d / 26) ** 2))[..., None]; return Image.fromarray(a.clip(0, 255).astype('u1'), 'RGBA')
cta = pill(TXT['cta'], 52, INK); url = pill(URL, 84, (204, 74, 5))
def plain(s, size):   # 테두리만 밝게 두른 글자
    f = F('Black', size); im = Image.new('RGBA', (int(ImageDraw.Draw(Image.new('L', (1, 1))).textlength(s, font=f)) + 60, size * 2), (0, 0, 0, 0)); ImageDraw.Draw(im).text((im.width / 2, size), s, font=f, fill=INK, stroke_width=8, stroke_fill=(244, 240, 230), anchor='mm'); return im
bio = plain(TXT['bio'], 62)

def put(fr, im, cx, cy, s=1.0, a=1.0):
    if s != 1: im = im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.BILINEAR)
    if a < 1: im = im.copy(); im.putalpha(im.getchannel('A').point(lambda v: int(v * a)))
    fr.paste(im, (round(cx - im.width / 2), round(cy - im.height / 2)), im)
pop = lambda i: 1 - 0.3 * np.exp(-i / 2.4) * np.cos(i / 1.9)   # 등장: 작게 시작해 살짝 튕기며 자리 잡음
HIT = 30   # 끝: 전면전이 멈추고 0.5초 뒤 로고가 꽂히는 프레임
AT = [HIT - 18, HIT - 9, HIT]   # What → If → Wars. 마지막 Wars가 음악 타격에 꽂힘
GLASS = [(HIT + 26, 20), (HIT + 40, 14), (HIT + 48, 30)]   # 낱말마다 빛줄기 (시작, 길이): 차례로 유리가 됨
AGAIN = HIT + 132   # 끝나기 전 한 번 더 전체를 훑음
_w = plan[-2]; FREEZE = Image.open(f"{SRC}/{_w['id']}/{_w['n'] - 1:05d}.jpg").convert('RGB')
SOFT = Image.blend(FREEZE.filter(ImageFilter.GaussianBlur(9)), Image.new('RGB', (W, H), (244, 240, 230)), 0.66)   # 로고 뒤 배경: 흐리고 밝게

# 카메라: 컷은 짧은 줌으로 넘기고, 큰 타격(scenes.js punch)에만 줌 펀치
PUNCH = {p['id']: p.get('punch', []) for p in plan}   # 장면표의 타격 프레임
last = lambda k, i: max((h for h in PUNCH[k] if h <= i), default=None)
def zoom(fr, z, blur=0.0, cy=0.5):   # 가운데로 확대. blur가 있으면 여러 배율을 겹쳐 줌 잔상
    def one(q):
        w, h = W / q, H / q; x, y = (W - w) / 2, (H - h) * cy; return fr.resize((W, H), Image.BILINEAR, box=(x, y, x + w, y + h))
    im = one(z)
    if blur > 0.004:
        for i in range(1, 9): im = Image.blend(im, one(z + blur * i / 8), 1 / (i + 1))
    return im
def camera(fr, p, i, n):
    z, bl, left = 1.0, 0.0, p['n'] - 1 - i
    if n and p is not plan[0] and i < 9: e = np.exp(-i / 2.2); z += 0.10 * e; bl += 0.05 * e   # 들어올 때: 당겨진 채로 시작해 제자리로
    if left < 5 and p is not plan[-2]: e = ((5 - left) / 5) ** 2; z += 0.07 * e; bl += 0.045 * e   # 나갈 때: 살짝 밀고 들어감
    h = last(p['id'], i)
    if h is not None: e = np.exp(-(i - h) / 5); z += 0.055 * e; bl += 0.03 * e if i - h < 7 else 0
    return zoom(fr, z, bl) if z > 1.001 else fr
def labels(fr, k, i, left, still):   # 만약에 → 낱말 차례로 톡톡, 컷 직전엔 살짝 떠오르며 사라짐
    tag, segs = LAB[k]; out = 1 if left >= 6 else left / 6; dy = -26 * (1 - out) ** 2; h = last(k, i); beat = 0.05 * np.exp(-(i - h) / 5) if h is not None else 0
    P_ = lambda j: 1.0 if still else (0.0 if j < 0 else pop(j)); A = lambda j: 1.0 if still else min(1, max(0, (j + 1) / 3))
    for q, (im, x) in enumerate(segs):
        j = i - 4 - 5 * q
        if still or j >= 0: put(fr, im, W / 2 + x * (1 + beat), 435 + dy + (0 if still else 34 * np.exp(-j / 2.5)), P_(j) * (1 + beat), A(j) * out)
    put(fr, tag, W / 2, 331 + dy - (0 if still else 30 * np.exp(-i / 2)), P_(i), A(i) * out)
def ending(i):
    fz = zoom(FREEZE, 1 + 0.05 * sm(i / HIT)); k = sm((i - AT[0] + 2) / 16); j = i - HIT
    fr = Image.blend(fz, zoom(SOFT, 1.05 + 0.05 * i / END['n']), float(k)) if k < 1 else zoom(SOFT, 1.05 + 0.05 * i / END['n'])
    shake = np.sin(j * 2.1) * 12 * np.exp(-j / 5) if j >= 0 else 0; fl = 5 * np.sin(max(0, j - 20) / 34) * sm((j - 20) / 30)   # 꽂힌 뒤엔 아주 천천히 떠 있음
    sq = 0.05 * np.exp(-j / 4) * np.cos(j / 1.6) if j >= 0 else 0   # Wars가 꽂힐 때 앞 낱말도 같이 눌림
    for q, w in enumerate(WORDS):
        t = i - AT[q]
        if t < 0: continue
        s0, d = GLASS[q]; g = (i - AGAIN - q * 6) / 26 if i >= AGAIN else (i - s0) / d
        s = 1 + (1.3 * np.exp(-t / 2) if q == 2 else 0.45 * np.exp(-t / 2.2) * np.cos(t / 2)) - (sq if q < 2 else 0)
        put(fr, w.at(g, i >= AGAIN), W / 2 + w.cx + shake, 790 + w.cy + fl, s, min(1, (t + 2) / 3))
    if 0 <= j < 4: fr = Image.blend(fr, Image.new('RGB', fr.size, (255, 250, 238)), [0.6, 0.38, 0.18, 0.07][j])
    if j >= 34: put(fr, cta, W / 2, 1190 + 30 * np.exp(-(j - 34) / 3), pop(j - 34), min(1, (j - 33) / 4))
    if j >= 44: put(fr, sheen(url, (j - 84) / 30), W / 2, 1325 + 30 * np.exp(-(j - 44) / 3), pop(j - 44) * (1 + 0.035 * np.exp(-((j - 84) % 63) / 7) * (j >= 84)), min(1, (j - 43) / 4))   # 주소는 두 박마다 살짝 숨쉼
    if j >= 56: put(fr, bio, W / 2, 1468 + 30 * np.exp(-(j - 56) / 3), pop(j - 56), min(1, (j - 55) / 4))
    return fr

def frame(n):
    p = next(p for p in reversed(plan) if n >= p['f0']); i = n - p['f0']; k = p['id']
    if k == 'end': return ending(i)
    fr = camera(Image.open(f"{SRC}/{k}/{i:05d}.jpg").convert('RGB'), p, i, n)
    if not CLEAN: labels(fr, k, i, p['n'] - 1 - i, p is plan[0] and i < 40)   # 첫 화면은 0초부터 글자가 다 보이게
    return fr

if '--still' in sys.argv:
    ts = [float(x) for x in sys.argv[sys.argv.index('--still') + 1].split(',')]; ims = [frame(min(N - 1, round(t * FPS))).resize((360, 640), Image.LANCZOS) for t in ts]
    c = min(6, len(ims)); sh = Image.new('RGB', (360 * c, 640 * -(-len(ims) // c)))
    for q, im in enumerate(ims): sh.paste(im, (360 * (q % c), 640 * (q // c)))
    sh.save(OUT); sys.exit()

# 소리: BGM 14.13초(마디 첫 박)부터. 36.0초에 음악이 끊기는 자리가 전면전이 멈추는 순간, 로고에서 마지막 타격(39.60초~)으로 점프
def load(path): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout, 'f4').reshape(-1, 2)
mix = np.zeros((round(N / FPS * SR) + SR * 4, 2), 'f4'); b = load(BGM)
def add(x, t, g):
    i = max(0, round(t * SR)); e = min(len(mix), i + len(x)); mix[i:e] += x[:e - i] * np.float32(g)
def cut(a, z, fi=0.004, fo=0.03):
    x = b[round(a * SR):round(z * SR)].copy(); k = round(fi * SR); x[:k] *= np.linspace(0, 1, k, dtype='f4')[:, None]; k = round(fo * SR); x[-k:] *= np.linspace(1, 0, k, dtype='f4')[:, None]; return x
MG = 0.62; tl = END['f0'] / FPS
# 전면전이 음악보다 긴 만큼(4박) 전면전 시작 직전 한 마디를 되풀이함. 이음매는 15ms 겹쳐 넘김
BEAT = 0.52232; tw = 36 * BEAT; EXT = 4 * BEAT; X = 0.015
add(cut(14.13, 14.13 + tw + X, fo=X), 0, MG); add(cut(14.13 + tw - EXT, 14.13 + tl - EXT + 0.12, fi=X, fo=0.12), tw, MG)
seg = b[round(39.3 * SR):round(40.3 * SR)]; e = np.abs(seg).max(1); on = 39.3 + np.argmax(e > 0.35 * e.max()) / SR
add(cut(on - 0.01, min(on + 4.2, len(b) / SR), fo=1.2), tl + HIT / FPS - 0.01, MG * 1.15)
S = {}; SAMP = f'{HERE}/../../src/audio/samples'
G = {'gun': .3, 'grenade_boom': .75, 'ape_slam': 1.0, 'rhino_ram': 1.0, 'dragon_fire': .9, 'soul_raise': .7, 'chicken_peck': .3, 'bow_shot': .5, 'axe_swing': .35, 'axe_chop': .4, 'bite': .5, 'place_viking': 1.1}
sfx = np.zeros_like(mix); music, mix = mix, sfx
for q in (0, 1): add(load(f'{SAMP}/place_soldier.mp3'), (END['f0'] + AT[q]) / FPS, 1.0 + 0.2 * q)   # What, If가 놓이는 소리
LEAD = {'ape_slam': 0.1, 'axe_swing': 0.13}   # 녹음 앞부분에 뜸이 있는 소리는 그만큼 당겨 화면과 맞춤
def mixk(k, ev):   # 장면마다 주인공 소리만 앞으로
    if k == 'war': return 0.5
    if k == 'charge': return {'place_viking': 1, 'axe_chop': 5.5, 'axe_swing': 1.5}.get(ev['name'], 0.25 if ev['name'] in ('ape_slam', 'bite', 'shield_clang') else 0.4)
    if k != 'deck' and ev['name'] in ('ape_slam', 'rhino_ram') and any(abs(ev['t'] - h / FPS) < 0.12 for h in PUNCH[k]): return 2.0   # 박자에 꽂히는 한 방은 크게
    if k == 'deck': return 0.6 if ev['t'] > PUNCH[k][0] / FPS + 0.5 else 0.15 if ev['name'] in ('ape_slam', 'rhino_ram', 'bash', 'shield_clang') else 0.4   # 충돌 전후로는 다른 타격음을 죽여 한 방만 남김
    return 1
for p in plan[:-1]:
    for h in PUNCH[p['id']]:   # 큰 타격: 음악을 아주 잠깐 낮추고, 도끼에는 묵직한 소리를 겹침
        t = (p['f0'] + h) / FPS; i0 = round((t - 0.02) * SR); m = round(0.3 * SR); music[i0:i0 + m] *= (0.35 + 0.65 * np.linspace(0, 1, m) ** 2).astype('f4')[:, None]
        if p['id'] == 'charge': add(load(f'{SAMP}/rhino_ram.mp3'), t - 0.03, 1.5)
        if p['id'] == 'deck': add(load(f'{SAMP}/rhino_ram.mp3'), t - 0.02, 2.4); add(load(f'{SAMP}/ape_slam.mp3'), t - 0.1, 1.6)   # 코뿔소 떼가 방패벽에 부딪히는 한 방
    for ev in json.load(open(f"{SRC}/{p['id']}/meta.json"))['sfx']:
        f = f"{SAMP}/{ev['name']}.mp3"
        if not os.path.exists(f): continue
        if f not in S: S[f] = load(f)
        x = S[f]; m = round(((p['f0'] + p['n']) / FPS - p['f0'] / FPS - ev['t'] + 0.35) * SR)   # 장면이 바뀌면 여운만 남기고 자름
        if len(x) > m > 2000: x = x[:m].copy(); q = min(m, SR // 4); x[-q:] *= np.linspace(1, 0, q, dtype='f4')[:, None]
        add(x, p['f0'] / FPS + ev['t'] - LEAD.get(ev['name'], 0), ev['gain'] * G.get(ev['name'], .5) * mixk(p['id'], ev))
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
