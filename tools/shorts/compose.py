# 렌더된 세그먼트 프레임 + 자막/칩/승리카드/로고 합성 → mp4 (효과음 믹스 포함)
# 사용: python3 compose.py <출력.mp4> [--clean]   (--clean: 자막·제목 없이 칩만)
import json, os, sys, subprocess, math
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageOps

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.environ.get('SRC', '/tmp/shorts')
TTS = os.environ.get('TTS', '/mnt/project-files/shorts/tts')
TMP = os.environ.get('TMP_OUT', '/tmp/shorts'); os.makedirs(TMP, exist_ok=True)
W, H, FPS, SR = 1080, 1920, 60, 48000
OUT = sys.argv[1]
CLEAN = '--clean' in sys.argv
LANG = os.environ.get('LANG_OUT', 'ko')
tr = lambda v: v.get(LANG, v.get('en')) if isinstance(v, dict) else v
VO = os.environ.get('VO', LANG if LANG != 'intl' else 'ko')
F = lambda w, s: ImageFont.truetype(f'{HERE}/fonts/Pretendard-{w}.otf', s)
SAMPLES = os.path.join(HERE, '../../src/audio/samples')

_e = json.load(open(f'{SRC}/edl.json'))
edl, CFG = (_e['segments'], _e.get('config', {})) if isinstance(_e, dict) else (_e, {})
CFG.setdefault('win', ['고릴라 승리', '남은 체력 8%', '닭 100마리 전멸'])
CFG.setdefault('cta', ['닭 몇 마리면\n고릴라를 이길까요?', '이 싸움, 직접 붙여보세요'])
icons = {k: Image.open(f'{SRC}/icon_{k}.png').convert('RGBA') for k in ('chicken', 'ape')}

def text_img(txt, font, fill=(255, 255, 255), stroke=(20, 20, 24), sw=10, spacing=10, shadow=False):
    sw = int(sw)
    d = ImageDraw.Draw(Image.new('RGBA', (1, 1)))
    bb = d.multiline_textbbox((0, 0), txt, font=font, stroke_width=sw, spacing=spacing, align='center')
    im = Image.new("RGBA", (int(bb[2] - bb[0] + 20), int(bb[3] - bb[1] + 20)), (0, 0, 0, 0))
    ImageDraw.Draw(im).multiline_text((10 - bb[0], 10 - bb[1]), txt, font=font, fill=fill, stroke_width=sw, stroke_fill=stroke, spacing=spacing, align='center')
    if shadow:
        sh = Image.new('RGBA', (im.width + 30, im.height + 30), (0, 0, 0, 0))
        a = im.getchannel('A').point(lambda v: int(v * 0.45))
        blk = Image.new('RGBA', im.size, (20, 15, 5, 255)); blk.putalpha(a)
        sh.alpha_composite(blk, (15, 21)); sh = sh.filter(ImageFilter.GaussianBlur(7))
        sh.alpha_composite(im, (15, 15)); im = sh
    return im

STYLES = {
    'cap': dict(font=F('ExtraBold', 76), y=1330),
    'big': dict(font=F('Black', 132), y=1310, fill=(255, 196, 40)),
    'title': dict(font=F('Black', 116), y=420),
}
_cache = {}
def cap_img(txt, style):
    k = (txt, style)
    if k not in _cache:
        st = STYLES[style]
        if txt.startswith('@'):
            im = special_img(txt)
            if im.width > 980: im = im.resize((980, int(im.height * 980 / im.width)), Image.LANCZOS)
            _cache[k] = im; return _cache[k]
        thin = CFG.get('thin')
        im = text_img(txt, st['font'], fill=st.get('fill', (255, 255, 255)), sw=(6 if style != 'cap' else 5) if thin else (12 if style != 'cap' else 10), shadow=bool(thin))
        if im.width > 1010: im = im.resize((1010, int(im.height * 1010 / im.width)), Image.LANCZOS)   # 화면 폭 넘으면 줄임
        _cache[k] = im
    return _cache[k]

def mark_img(kind, sz):
    im = Image.new('RGBA', (sz, sz), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    col = (63, 185, 80) if kind == 'win' else (229, 72, 58)
    d.ellipse((4, 4, sz - 4, sz - 4), fill=col, outline=(255, 255, 255), width=max(4, sz // 14))
    w = max(6, sz // 9); c = sz / 2; r = sz * 0.24
    if kind == 'win': d.line([(c - r, c + 0.02 * sz), (c - 0.06 * sz, c + r * 0.8), (c + r, c - r * 0.7)], fill=(255, 255, 255), width=w, joint='curve')
    else:
        d.line([(c - r, c - r), (c + r, c + r)], fill=(255, 255, 255), width=w); d.line([(c - r, c + r), (c + r, c - r)], fill=(255, 255, 255), width=w)
    return im

def row_img(parts, h):
    # parts: ('t', text, font, fill) | ('i', img) ; 가로로 이어 붙임
    ims = []
    for p in parts:
        if p[0] == 't': ims.append(text_img(p[1], p[2], fill=p[3] if len(p) > 3 else (255, 255, 255), sw=6, shadow=True))
        else: ims.append(p[1])
    W_ = sum(i.width for i in ims) + 14 * (len(ims) - 1); H_ = max(i.height for i in ims)
    out = Image.new('RGBA', (W_, H_), (0, 0, 0, 0)); x = 0
    for i in ims: out.alpha_composite(i, (x, (H_ - i.height) // 2)); x += i.width + 14
    return out

def special_img(txt):
    big = lambda im, s: im.resize((s, s), Image.LANCZOS)
    if txt == '@title':   # 닭 ? vs 고릴라 1
        f = F('Black', 190)
        return row_img([('i', big(icons['chicken'], 230)), ('t', '?', f, (255, 196, 40)), ('t', 'vs', F('Black', 90), (230, 225, 215)), ('i', big(icons['ape'], 250)), ('t', '1', f)], 260)
    if txt == '@hist':    # 100 ✓  200 ✗  140 ?
        f = F('Black', 110); m = 104
        return row_img([('t', '100', f), ('i', mark_img('win', m)), ('t', ' 200', f), ('i', mark_img('lose', m)), ('t', ' 140', f), ('t', '?', f, (255, 196, 40))], 140)
    if txt == '@who':
        return text_img('?', F('Black', 360), fill=(255, 196, 40), sw=8, shadow=True)
    raise ValueError(txt)

def paste_center(base, im, cx, cy, scale=1.0, alpha=1.0):
    if scale != 1.0:
        im = im.resize((max(1, int(im.width * scale)), max(1, int(im.height * scale))), Image.BILINEAR)
    if alpha < 1.0:
        im = im.copy(); a = im.getchannel('A').point(lambda v: int(v * alpha)); im.putalpha(a)
    base.alpha_composite(im, (int(cx - im.width / 2), int(cy - im.height / 2)))

def pop(t, dur=0.14):  # 자막 등장 튀는 배율
    if t >= dur: return 1.0
    u = t / dur
    return 1.18 - 0.18 * (1 - (1 - u) ** 3)

# 남은 닭 칩
chip_font = F('ExtraBold', 54)
chick_icon = icons['chicken'].resize((92, 92), Image.LANCZOS)
_chip = {}
def chip(n):
    if n not in _chip:
        txt = f'남은 닭 {n}'
        d = ImageDraw.Draw(Image.new('RGBA', (1, 1)))
        tw = d.textlength(txt, font=chip_font)
        w, h = int(tw + 92 + 70), 104
        im = Image.new('RGBA', (w + 16, h + 16), (0, 0, 0, 0))
        sh = Image.new('RGBA', im.size, (0, 0, 0, 0))
        ImageDraw.Draw(sh).rounded_rectangle((8, 12, w + 8, h + 12), radius=52, fill=(60, 45, 20, 70))
        im.alpha_composite(sh.filter(ImageFilter.GaussianBlur(5)))
        dd = ImageDraw.Draw(im)
        dd.rounded_rectangle((8, 8, w + 8, h + 8), radius=52, fill=(255, 255, 255, 245), outline=(28, 28, 31), width=4)
        im.alpha_composite(chick_icon, (28, 8 + (h - 92) // 2 - 4))
        dd.text((28 + 92 + 12, 8 + h / 2), txt, font=chip_font, fill=(28, 28, 31), anchor='lm')
        _chip[n] = im
    return _chip[n]

ape_icon = icons['ape'].resize((92, 92), Image.LANCZOS)
_chip2 = {}
def chip2(na, n):
    k = (na, n)
    if k not in _chip2:
        d = ImageDraw.Draw(Image.new('RGBA', (1, 1)))
        ta, tc = f'{na}', f'{n:,}'
        wa, wc = d.textlength(ta, font=chip_font), d.textlength(tc, font=chip_font)
        w, h = int(92 + 10 + wa + 50 + 92 + 10 + wc + 56), 104
        im = Image.new('RGBA', (w + 16, h + 16), (0, 0, 0, 0))
        sh = Image.new('RGBA', im.size, (0, 0, 0, 0))
        ImageDraw.Draw(sh).rounded_rectangle((8, 12, w + 8, h + 12), radius=52, fill=(60, 45, 20, 70))
        im.alpha_composite(sh.filter(ImageFilter.GaussianBlur(5)))
        dd = ImageDraw.Draw(im)
        dd.rounded_rectangle((8, 8, w + 8, h + 8), radius=52, fill=(255, 255, 255, 245), outline=(28, 28, 31), width=4)
        x = 30
        im.alpha_composite(ape_icon, (x, 8 + (h - 92) // 2 - 4)); x += 102
        dd.text((x, 8 + h / 2), ta, font=chip_font, fill=(28, 28, 31), anchor='lm'); x += wa + 22
        dd.text((x, 8 + h / 2), 'vs', font=F('Bold', 36), fill=(150, 140, 130), anchor='lm'); x += 28
        im.alpha_composite(chick_icon, (int(x), 8 + (h - 92) // 2 - 4)); x += 102
        dd.text((x, 8 + h / 2), tc, font=chip_font, fill=(28, 28, 31), anchor='lm')
        _chip2[k] = im
    return _chip2[k]

def card_img(txt):
    k = ('card', txt)
    if k not in _cache:
        num = ''.join(ch for ch in txt if ch.isdigit() or ch == ','); rest = txt[len(num):]
        a = text_img(num, F('Black', 300 if len(num) < 4 else 230), fill=(255, 255, 255), sw=9, shadow=True)
        if rest:
            b = text_img(rest, F('Black', 120), fill=(255, 255, 255), sw=6, shadow=True)
            im = Image.new('RGBA', (a.width + b.width, a.height), (0, 0, 0, 0))
            im.alpha_composite(a, (0, 0)); im.alpha_composite(b, (a.width - 30, a.height - b.height - 40))
        else: im = a
        _cache[k] = im
    return _cache[k]
def stamp_img(txt, kind):
    k = ('stamp', txt, kind)
    if k not in _cache:
        col = (63, 185, 80) if kind == 'win' else (229, 72, 58)
        if txt == '@icon':
            ic = icons['ape'].resize((150, 150), Image.LANCZOS); mk = mark_img(kind, 120)
            w, h = 150 + 120 + 70, 170
            im = Image.new('RGBA', (w + 20, h + 20), (0, 0, 0, 0)); dd = ImageDraw.Draw(im)
            dd.rounded_rectangle((10, 10, w + 10, h + 10), radius=34, fill=(255, 255, 255, 245), outline=col, width=9)
            im.alpha_composite(ic, (34, 20)); im.alpha_composite(mk, (34 + 150 + 10, 35))
            _cache[k] = im.rotate(-6, resample=Image.BICUBIC, expand=True); return _cache[k]
        f = F('Black', 92)
        d = ImageDraw.Draw(Image.new('RGBA', (1, 1))); tw = d.textlength(txt, font=f)
        w, h = int(tw + 90), 150
        im = Image.new('RGBA', (w + 20, h + 20), (0, 0, 0, 0)); dd = ImageDraw.Draw(im)
        dd.rounded_rectangle((10, 10, w + 10, h + 10), radius=28, fill=col + (235,), outline=(255, 255, 255), width=7)
        dd.text((w / 2 + 10, h / 2 + 12), txt, font=f, fill=(255, 255, 255), anchor='mm')
        _cache[k] = im.rotate(-6, resample=Image.BICUBIC, expand=True)
    return _cache[k]
def _ff():
    im = Image.new('RGBA', (120, 70), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    d.rounded_rectangle((0, 0, 119, 69), radius=20, fill=(28, 28, 31, 200))
    for x0 in (28, 60): d.polygon([(x0, 18), (x0, 52), (x0 + 30, 35)], fill=(255, 255, 255))
    return im
FF = _ff()

def win_card(t):
    im = Image.new('RGBA', (820, 560), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((10, 10, 810, 550), radius=44, fill=(255, 255, 255, 250), outline=(28, 28, 31), width=5)
    ic = icons['ape'].resize((220, 220), Image.LANCZOS)
    im.alpha_composite(ic, (410 - 110, 40))
    w = CFG['win']
    d.text((410, 330), w[0], font=F('Black', 104), fill=(204, 74, 5), anchor='mm')
    if len(w) == 2: d.text((410, 460), w[1], font=F('ExtraBold', 52), fill=(28, 28, 31), anchor='mm')
    else:
        d.text((410, 430), w[1], font=F('ExtraBold', 58), fill=(28, 28, 31), anchor='mm')
        d.text((410, 500), w[2], font=F('Bold', 44), fill=(110, 105, 100), anchor='mm')
    return im
WIN = win_card(0)

def paper():
    im = Image.new('RGB', (W, H), (244, 240, 230))
    d = ImageDraw.Draw(im)
    for x in range(0, W + 1, 96): d.line((x, 0, x, H), fill=(227, 220, 203), width=2)
    for y in range(0, H + 1, 96): d.line((0, y, W, y), fill=(227, 220, 203), width=2)
    return im.convert('RGBA')

def logo_frame(t, base):
    im = base.copy()
    # What If Wars (게임 타이틀 시안 L 배치: What + 기울어진 작은 If, 아래 큰 Wars)
    a = min(1, t / 0.25)
    s = pop(t, 0.25)
    what = text_img('What', F('Black', 190), fill=(28, 28, 31), stroke=(28, 28, 31), sw=0)
    iff = text_img('If', F('Black', 120), fill=(28, 28, 31), stroke=(28, 28, 31), sw=0).rotate(14, resample=Image.BICUBIC, expand=True)
    wars = text_img('Wars', F('Black', 300), fill=(204, 74, 5), stroke=(204, 74, 5), sw=0)
    paste_center(im, what, 470, 640, s, a)
    paste_center(im, iff, 800, 600, s, a)
    paste_center(im, wars, 540, 860, s, a)
    if not CLEAN:
        if t > 0.35:
            q = text_img(CFG['cta'][0], F('Black', 84), fill=(255, 255, 255), sw=12)
            paste_center(im, q, 540, 1230, pop(t - 0.35))
        if t > 1.2:
            c = text_img(CFG['cta'][1], F('ExtraBold', 58), fill=(255, 196, 40), sw=9)
            paste_center(im, c, 540, 1420, pop(t - 1.2))
    return im

def rewind_fx(im, t):
    g = ImageOps.grayscale(im.convert('RGB')).convert('RGB')
    blend = Image.blend(im.convert('RGB'), g, 0.7)
    tint = Image.new('RGB', (W, H), (40, 60, 110))
    blend = Image.blend(blend, tint, 0.18).convert('RGBA')
    d = ImageDraw.Draw(blend)
    # 가로 노이즈 줄
    rng = np.random.default_rng(int(t * 1000))
    for _ in range(4):
        y = int(rng.integers(0, H)); d.rectangle((0, y, W, y + int(rng.integers(2, 8))), fill=(255, 255, 255, 60))
    # ◀◀ 아이콘
    cx, cy = 540, 960
    for k in (0, 1):
        x0 = cx + 10 - k * 110
        d.polygon([(x0 + 50, cy - 70), (x0 + 50, cy + 70), (x0 - 60, cy)], fill=(255, 255, 255, 220))
    return blend

def load_sample(name):
    p = os.path.join(SAMPLES, name + '.mp3')
    if not os.path.exists(p): return None
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout
    return np.frombuffer(raw, np.float32).copy()
_samples = {}
def synth(name):   # 영상 전용 효과음 (낮고 단순하게, 쇳소리 없음)
    if name == 'fx_boing':   # 띠용
        t = np.arange(int(0.55 * SR)) / SR; f = 170 + 90 * np.exp(-t * 5) + 28 * np.sin(2 * np.pi * 13 * t) * np.exp(-t * 3)
        return (0.55 * np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 6) * np.minimum(1, t * 200)).astype(np.float32)
    if name == 'fx_pop':     # 뽁 (카드 등장)
        t = np.arange(int(0.12 * SR)) / SR; f = 260 + 380 * t / 0.12
        return (0.5 * np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 28) * np.minimum(1, t * 400)).astype(np.float32)
    if name == 'fx_thud':    # 쿵 (도장)
        t = np.arange(int(0.3 * SR)) / SR; f = 60 + 90 * np.exp(-t * 30)
        return (0.9 * np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 12) * np.minimum(1, t * 500)).astype(np.float32)
    if name == 'fx_wah':     # 빠밤.. 처지는 소리
        t = np.arange(int(0.9 * SR)) / SR; f = np.where(t < 0.3, 196, np.where(t < 0.55, 175, 147 - 30 * np.maximum(0, t - 0.55)))
        ph = 2 * np.pi * np.cumsum(f) / SR
        return (0.3 * (np.sin(ph) + 0.4 * np.sin(2 * ph) + 0.2 * np.sin(3 * ph)) * np.minimum(1, t * 60) * np.minimum(1, (0.9 - t) * 5)).astype(np.float32)
    return None

def smp(name):
    if name.startswith('fx_') and name not in _samples: _samples[name] = synth(name)
    if name not in _samples: _samples[name] = load_sample(name)
    return _samples[name]

GATES = {'chicken_peck': (1, 0.14), 'fall': (2, 0.1), 'dragon_fire': (1, 0.5)}

def main():
    total = sum((s['nf'] if s.get('nf') else round(s['dur'] * FPS)) for s in edl)
    audio = np.zeros(int(total / FPS * SR) + SR, np.float32)
    ff = subprocess.Popen(['ffmpeg', '-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                           '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', TMP + '/video_only.mp4'], stdin=subprocess.PIPE)
    vf = 0
    vo = []
    gate_hist = {}
    pbase = paper()
    prev_n = None; pulse = 0
    for seg in edl:
        sid = seg['id']
        for (vt, vid) in seg.get('vo', []):
            vo.append((vf / FPS + vt, f"{TTS}/{VO}_{vid}.wav"))
        fx = [[t0, nm, g] for t0, nm, g in seg.get('fx_at', [])]
        if seg.get('card'): fx.append([0, 'fx_pop', 1])
        if seg.get('stamp'): fx.append([seg['stamp'][0], 'fx_thud', 1])
        for t0, nm, g in fx:
            q = smp(nm)
            if q is not None:
                a = int((vf / FPS + t0) * SR); q = q[:max(0, len(audio) - a)]; audio[a:a + len(q)] += q * g
        if seg.get('nf'):
            md = json.load(open(f'{SRC}/{sid}/meta.json'))
            meta, sfx = md['meta'], md['sfx']
            n = len(meta)
            order = list(range(n))[::-1] if seg.get('reverse') else list(range(n))
            # 효과음: 게임시간 → 이 세그먼트의 첫 해당 프레임
            if not seg.get('reverse'):
                gs = [m['g'] for m in meta]
                for e in sfx:
                    i = next((k for k, g in enumerate(gs) if g >= e['t'] - 1e-6), None)
                    if i is None or (i > 0 and gs[i] == gs[i - 1]): continue
                    name = e['name']
                    tv = (vf + i) / FPS
                    mx, win = GATES.get(name, (3, 0.08))
                    h = [x for x in gate_hist.get(name, []) if tv - x < win]
                    if len(h) >= mx: continue
                    h.append(tv); gate_hist[name] = h
                    s = smp(name)
                    if s is None: continue
                    gain = e.get('gain', 1) * (0.6 if name == 'fall' else 1)
                    a = int(tv * SR); audio[a:a + len(s)] += s[:len(audio) - a] * gain
            else:
                # 되감기 소리: 아래로 내려가는 스윕 잡음
                L = n / FPS; t = np.arange(int(L * SR)) / SR
                rng = np.random.default_rng(1)
                f = 2400 * np.exp(-t * 2.5) + 300
                ph = np.cumsum(2 * np.pi * f / SR)
                sw = (0.25 * np.sin(ph) * np.sin(ph * 0.5) + 0.15 * rng.standard_normal(len(t))) * np.minimum(1, t * 20) * np.minimum(1, (L - t) * 10)
                a = int(vf / FPS * SR); audio[a:a + len(sw)] += sw.astype(np.float32)
            caps = seg.get('caps', [])
            shakes = seg.get('shake', [])
            punches = seg.get('punch', [])
            for j, idx in enumerate(order):
                t = j / FPS
                im = Image.open(f'{SRC}/{sid}/{idx:05d}.jpg').convert('RGBA')
                # 디지털 펀치 줌 / 흔들림
                z, ox, oy = 1.0, 0, 0
                for p in punches:
                    if 0 <= t - p < 0.3: z = 1 + 0.09 * (1 - (t - p) / 0.3) ** 2
                for (st, du) in shakes:
                    if 0 <= t - st < du:
                        k = 1 - (t - st) / du; ox = math.sin(t * 90) * 18 * k; oy = math.cos(t * 77) * 14 * k
                if ox or oy: z = max(z, 1.045)   # 흔들릴 때 화면 밖(검은 테두리)이 안 보이게
                if z != 1 or ox or oy:
                    w2, h2 = int(W / z), int(H / z)
                    x0, y0 = int((W - w2) / 2 - ox), int((H - h2) / 2 - oy)
                    im = im.crop((x0, y0, x0 + w2, y0 + h2)).resize((W, H), Image.BILINEAR)
                if seg.get('fx') == 'rewind': im = rewind_fx(im, t)
                # 칩
                cn = meta[idx]['n']
                if prev_n is not None and cn != prev_n: pulse = 1.0
                prev_n = cn
                if CFG.get('chip') == 'both':
                    if not seg.get('nochip'): paste_center(im, chip2(meta[idx].get('na', 1), cn), 540, 250, 1 + 0.1 * pulse)
                elif sid not in ('01_hook', '02_rewind', '03_ape'):
                    paste_center(im, chip(cn), 540, 250, 1 + 0.14 * pulse)
                pulse = max(0, pulse - 1 / (0.18 * FPS))
                if seg.get('win') is not None and t >= seg['win']:
                    u = t - seg['win']
                    dim = Image.new('RGBA', (W, H), (20, 16, 10, int(min(1, u / 0.25) * 110)))
                    im.alpha_composite(dim)
                    paste_center(im, WIN, 540, 980, pop(u, 0.2))
                if seg.get('card') and t < 0.75:
                    paste_center(im, card_img(tr(seg['card'])), 540, 960, pop(t, 0.18), min(1, (0.75 - t) / 0.15))
                if seg.get('stamp') and t >= seg['stamp'][0]:
                    st = seg['stamp']; paste_center(im, stamp_img(tr(st[1]), st[2]), 540, 1250, pop(t - st[0], 0.12) * 1.0)
                if j > 0 and not seg.get('reverse') and meta[idx]['g'] - meta[order[j - 1]]['g'] > 2.2 / 60:
                    paste_center(im, FF, 940, 250)
                if not CLEAN:
                    for (c0, c1, txt, style) in caps:
                        if c0 <= t < c1:
                            txt = tr(txt)
                            if txt is None: continue
                            if txt in ('T0', 'T1'): txt = CFG['title'][int(txt[1])]
                            paste_center(im, cap_img(txt, style), 540, STYLES[style]['y'] + (180 if style == 'title' else 0) * 0, pop(t - c0))
                ff.stdin.write(im.convert('RGB').tobytes())
            vf += n
        else:
            n = round(seg['dur'] * FPS)
            s = smp('place_ape')
            if s is not None:
                a = int(vf / FPS * SR); audio[a:a + len(s)] += s * 0.8
            for j in range(n):
                ff.stdin.write(logo_frame(j / FPS, pbase).convert('RGB').tobytes())
            vf += n
    ff.stdin.close(); ff.wait()
    audio = audio[:int(vf / FPS * SR)]
    pk = np.max(np.abs(audio)) or 1
    audio = (audio / pk * 0.89).astype(np.float32)
    if CFG.get('bgm') or vo:
        raw = b'' if not CFG.get('bgm') else subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(CFG.get('bgmOffset', 0)), '-i', CFG['bgm'], '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout
        b = np.frombuffer(raw, np.float32)[:len(audio)].copy()
        L = len(audio); fo = int((0.08 if CFG.get('loop') else 1.2) * SR)
        if len(b) >= L: b[L - fo:L] *= np.linspace(1, 0, fo)
        mix = np.zeros(L, np.float32); mix[:len(b)] = b * 0.62
        audio = audio * 0.75
        if vo:
            L = len(audio); voice = np.zeros(L, np.float32); act = np.zeros(L, np.float32)
            vo.sort()
            for k, (vt, path) in enumerate(vo):
                lim = (vo[k + 1][0] - 0.08) if k + 1 < len(vo) else (L / SR - vt - 0.05 + vt)
                lim -= vt
                trim = 'silenceremove=start_periods=1:start_threshold=-40dB,areverse,silenceremove=start_periods=1:start_threshold=-40dB,areverse'
                raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-af', trim, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout
                dur = len(raw) / 4 / SR
                tempo = min(1.4, max(1.0, dur / lim))
                if tempo > 1.01:
                    raw = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-af', f'atempo={tempo:.3f}', '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], input=raw, capture_output=True).stdout
                v = np.frombuffer(raw, np.float32)
                a = int(vt * SR); v = v[:max(0, L - a)]
                voice[a:a + len(v)] += v; act[a:a + len(v)] = 1
                if tempo > 1.01: print('vo tempo', path.split('/')[-1], round(tempo, 2))
            vp = np.max(np.abs(voice)) or 1
            voice = voice / vp * 0.95
            w = int(0.15 * SR); env = np.convolve(act, np.ones(w) / w, 'same')
            mix = mix * (1 - 0.6 * env); audio = audio * (1 - 0.35 * env)
            audio = audio + voice
        audio = mix + audio
    audio.astype(np.float32).tofile(TMP + '/sfx.f32')
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', TMP + '/video_only.mp4', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', TMP + '/sfx.f32',
                    '-af', 'lowpass=f=6000,alimiter=limit=0.9', '-ac', '2', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', OUT], check=True)
    print('frames', vf, 'sec', vf / FPS)

main()
