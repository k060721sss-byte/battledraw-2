# 소리 합성 + mp4: python3 tools/shorts/payday/mix.py <프레임폴더> <출력.mp4>
# 음악은 코드로 만든 저음 위주 행진풍(외부 음원 없음), 효과음은 게임 샘플
import json, os, subprocess, sys
import numpy as np
SRC, OUT = sys.argv[1], sys.argv[2]
HERE = os.path.dirname(os.path.abspath(__file__)); SMP = f'{HERE}/../../../src/audio/samples'
SR = 48000; M = json.load(open(f'{SRC}/meta.json')); D = M['frames'] / 60; N = int(D * SR); mk = M['marks']
rng = np.random.default_rng(3)
def load(n):
    p = f'{SMP}/{n}.mp3'
    if not os.path.exists(p): return None
    return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout, np.float32)
def add(buf, t, s, g=1):
    a = int(t * SR)
    if 0 <= a < N: s = s[:N - a]; buf[a:a + len(s)] += s * g
def pluck(f, d, dec=6, h=(1, .35, .12)):
    t = np.arange(int(d * SR)) / SR
    return sum(a * np.sin(2 * np.pi * f * (i + 1) * t) for i, a in enumerate(h)) * np.exp(-dec * t) * np.minimum(1, t * 300)
def kick():
    t = np.arange(int(.28 * SR)) / SR
    return np.sin(2 * np.pi * (45 * t + 5 * (1 - np.exp(-t * 28)))) * np.exp(-11 * t)
def brush():
    x = rng.standard_normal(int(.09 * SR)); x = np.convolve(x, np.ones(9) / 9, 'same')
    return x * np.exp(-np.arange(len(x)) / SR * 45)
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
music = np.zeros(N); beat = 60 / 116
quiet = mk['dead']
def bar(t0, root, big, minor):
    third = 3 if minor else 4
    for i in range(4):
        t = t0 + i * beat
        if t >= quiet: return
        add(music, t, pluck(hz(root + (0 if i % 2 == 0 else 7) - 12), .5), .5)
        add(music, t + beat / 2, pluck(hz(root + 12 + third), .22, 14) + pluck(hz(root + 19), .22, 14), .13)
        add(music, t, kick(), .55 if i % 2 == 0 or big else .3); add(music, t + beat / 2, brush(), .5 if not big else .8)
        if big: add(music, t + beat / 2, kick(), .35)
i = 0; t = .2
while t < quiet:
    danger = t > mk['rhino'] - .1
    prog = [38, 38, 34, 33] if danger else [41, 41, 46, 36]   # 앞: 밝게 / 카드값부터: 어둡게
    bar(t, prog[i % 4], danger, danger); t += 4 * beat; i += 1
# 음악이 멈추고: 낮게 떨어지는 세 음
for k, m in enumerate((45, 44, 38)): add(music, quiet + .25 + k * .33, pluck(hz(m), .9, 3.5), .5)
# 결말 자막: 짧은 두 음
add(music, mk['end'], pluck(hz(46), .5), .5); add(music, mk['end'] + .26, pluck(hz(53), .7, 5), .5); add(music, mk['end'], kick(), .5)
fx = np.zeros(N); cache = {}; hist = {}
GATE = {'chicken_peck': (1, .14), 'fall': (2, .1), 'dragon_fire': (1, .5), 'ape_step': (3, .1), 'rhino_step': (3, .1)}
for e in M['sfx']:
    n, t = e['name'], e['t']
    if n == '@note':
        add(fx, t, pluck(660, .22, 16, (1, .2)), .3); add(fx, t + .08, pluck(880, .25, 14, (1, .2)), .26); continue
    mx, win = GATE.get(n, (3, .08)); h = [x for x in hist.get(n, []) if t - x < win]
    if len(h) >= mx: continue
    hist[n] = h + [t]
    if n not in cache: cache[n] = load(n)
    if cache[n] is not None: add(fx, t, cache[n], e['gain'] * .8)
# 정적 속 닭 등장: 울음 한 번 + 종종걸음 (완전 무음이면 재생 오류처럼 느껴짐)
cl = load('place_chicken')
if cl is not None: add(fx, mk['sub'] + .35, cl, .7)
for k in range(9): add(fx, mk['sub'] + .1 + k * .16, brush(), .5)
g = lambda x, p: x / (np.max(np.abs(x)) or 1) * p
fx = np.tanh(fx * 1.1); mix = g(music, .42) + g(fx, .62)
f = int(.05 * SR); mix[-f:] *= np.linspace(1, 0, f)
raw = f'{SRC}/mix.f32'; mix.astype(np.float32).tofile(raw)
subprocess.run(['ffmpeg', '-y', '-v', 'error', '-r', '60', '-i', f'{SRC}/%05d.jpg', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', raw,
  '-af', 'lowpass=f=6500,loudnorm=I=-15:TP=-1.5:LRA=9', '-ar', '48000', '-ac', '2', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p',
  '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-shortest', OUT], check=True)
print('ok', round(D, 2), 's')
