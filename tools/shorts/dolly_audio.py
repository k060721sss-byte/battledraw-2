# 라인업 숏츠 소리: 게임 효과음 + 합성(북·저음·콧김·홀로그램·심장박동). python3 dolly_audio.py <cue.json> <out.wav>
import json, subprocess, sys, numpy as np
SR = 48000; cue = json.load(open(sys.argv[1])); N = int(cue['END'] * SR); mix = np.zeros((N, 2)); rng = np.random.default_rng(4)
SM = 'src/audio/samples/'
def load(n, rate=1.0):
    a = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{SM}{n}.mp3', '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32).astype(float)
    return a if rate == 1 else np.interp(np.arange(0, len(a) - 1, rate), np.arange(len(a)), a)
def norm(a, p=1.0): return a / (np.abs(a).max() + 1e-9) * p
def put(a, t, g=1.0, pan=0.0):
    i = int(t * SR)
    if i < 0: a = a[-i:]; i = 0
    a = a[:max(0, N - i)]; mix[i:i + len(a), 0] += a * g * min(1, 1 - pan); mix[i:i + len(a), 1] += a * g * min(1, 1 + pan)
def T(d): return np.arange(int(d * SR)) / SR
def band(x, lo, hi):
    f = np.fft.rfft(x); q = np.fft.rfftfreq(len(x), 1 / SR); f *= 1 / (1 + (lo / np.maximum(q, 1)) ** 4) / (1 + (q / hi) ** 4); return np.fft.irfft(f, len(x))
def drum(d=.9, f0=95, f1=46):   # 큰 전쟁 북
    t = T(d); f = f1 + (f0 - f1) * np.exp(-t * 22); p = 2 * np.pi * np.cumsum(f) / SR; b = np.sin(p) * np.exp(-t * 5)
    skin = (np.sin(p * 3.1) * .55 + np.sin(p * 5.3) * .35) * np.exp(-t * 11)   # 폰 스피커에서도 들리는 북 가죽 울림(150~450Hz)
    return norm(np.tanh(1.5 * (.75 * b + skin + .8 * band(rng.normal(size=len(t)), 150, 1100) * np.exp(-t * 28))))
def tick(d=.12): t = T(d); return norm(band(rng.normal(size=len(t)), 300, 1500) * np.exp(-t * 45) + .6 * np.sin(2 * np.pi * 190 * t) * np.exp(-t * 35))
def snort(d=.75): t = T(d); return norm(band(rng.normal(size=len(t)), 180, 1700) * np.minimum(1, t / .04) * np.exp(-t * 5) * (1 + .5 * np.sin(2 * np.pi * 27 * t)))
def whoosh(d): t = T(d); return norm(band(rng.normal(size=len(t)), 120, 900) * np.sin(np.pi * t / d) ** 2)
def holo():  # 부드럽게 켜지는 소리 (높은 쇳소리 없음)
    t = T(.34); f = 300 + 330 * np.minimum(1, t / .16); return norm(np.sin(2 * np.pi * np.cumsum(f) / SR) * np.minimum(1, t / .015) * np.exp(-t * 9) + .25 * band(rng.normal(size=len(t)), 300, 1200) * np.exp(-t * 16))
def blip(f): t = T(.09); return norm(np.sin(2 * np.pi * f * t) * np.minimum(1, t / .006) * np.exp(-t * 38))
def growl(d=.9): t = T(d); s = np.sign(np.sin(2 * np.pi * np.cumsum(72 + 8 * np.sin(2 * np.pi * 3 * t)) / SR)) + .8 * rng.normal(size=len(t)); return norm(band(s, 80, 650) * (1 + .7 * np.sin(2 * np.pi * 31 * t)) * np.sin(np.pi * t / d))
def bark():  # 컹
    t = T(.2); f = 330 * np.exp(-t * 6) + 150; p = np.cumsum(f) / SR; s = 2 * (p % 1) - 1; return norm(band(s + .7 * rng.normal(size=len(t)), 220, 1700) * np.minimum(1, t / .012) * np.exp(-t * 17))
def cluck(f=520, d=.11): t = T(d); p = np.cumsum(f * (1 + .35 * np.sin(np.pi * t / d))) / SR; return norm(band((2 * (p % 1) - 1), 350, 1900) * np.sin(np.pi * t / d) ** 1.5)
def boing(): t = T(.42); return norm(np.sin(2 * np.pi * np.cumsum(260 + 300 * t / .42 + 24 * np.sin(2 * np.pi * 11 * t)) / SR) * np.minimum(1, t / .01) * np.exp(-t * 6))

def clang():   # 셔터: 낮고 묵직한 철문 (높은 쇳소리 없음)
    t = T(.9); return norm(sum(np.sin(2 * np.pi * f * t) * np.exp(-t * d) * k for f, d, k in [(88, 6, 1), (143, 8, .7), (231, 11, .5), (377, 16, .3)]) + band(rng.normal(size=len(t)), 150, 1100) * np.exp(-t * 20) * 1.6)
def pop(f=420): t = T(.12); return norm(np.sin(2 * np.pi * np.cumsum(f + 380 * t / .12) / SR) * np.minimum(1, t / .005) * np.exp(-t * 26))

T0, B, TI, SH, SHUT, S1, STAMP, G1, JOIN, LOOP, VO, D = (cue[k] for k in 'T0 B TI SH SHUT S1 STAMP G1 JOIN LOOP VO D'.split())
def bed(a, b, g):
    t = T(b - a); w = 1 + .25 * np.sin(2 * np.pi * .5 * t); s = sum(np.sin(2 * np.pi * f * t + p) * k for f, k, p in [(55, 1, 0), (82.4, .5, 1), (110.3, .35, 2), (109.6, .3, 0), (164.8, .4, 1), (220, .4, 0), (221.2, .35, 2), (329.6, .22, 1), (440, .08, 0)])
    put(norm(np.tanh(s * .8) * w * np.minimum(1, t / .4) * np.minimum(1, (b - a - t) / .05)), a, g)
BEAT = .68; CQ = VO['chicken'] + (cue['AT']['chicken'] + [D['chicken'] * .5])[1]; stop = CQ - .42   # "얘는, 왜 왔죠?" 앞에서 음악이 뚝 끊김
g0 = T0 - .12; bed(0, stop, .12); put(drum(1.2), 0, .75)
for t in np.arange(g0, .3, -BEAT)[1:]: put(drum(), t, .4)
for n in range(4):   # 동물이 바뀔 때마다 박자를 새로 맞춤
    t = (g0 if n == 0 else B[n]) + BEAT; e = min(stop, B[n + 1] - .5) if n < 3 else stop; i = 0
    while t < e: put(drum(), t, .36 if i % 4 else .42); put(tick(), t + BEAT / 2, .12); t += BEAT; i += 1
put(whoosh(1.9), 1.5, .3); put(whoosh(1.3), T0 - 1.35, .34)
put(drum(1.4, 120, 38), g0, .95); put(norm(load('ape_slam')), g0, .5)
for i in range(4):
    a = B[i] + (.1 if i else .02); put(holo(), a, .2)
    for j in range(3): put(blip(360 + 60 * j), a + .2 + j * .16, .07)
put(norm(load('ape_rage', .8)), TI[0] + .5, .4); put(snort(.8), TI[0] + 1.9, .28)
put(norm(load('ape_rage', 1.05)), B[1] - 1.0, .4); put(drum(1.2, 130, 38), B[1] - .42, 1.0); put(norm(load('ape_slam', .9)), B[1] - .42, .7); put(whoosh(.5), B[1] - .3, .6)
put(snort(.9), TI[1] - .05, .5); put(snort(.9), TI[1] + 1.15, .4)
for k in range(5): put(norm(load('rhino_step')), B[2] - .55 + k * .1, .35 + k * .1)
put(whoosh(.6), B[2] - .45, .6); put(norm(load('rhino_ram')), B[2] - .02, .8); put(drum(1.2, 120, 40), B[2] - .02, .9)
put(growl(.9), B[2] + .15, .28)
for k in (-.1, .2, .5): put(bark(), TI[2] + k, .5)
put(bark(), B[3] - .48, .6); put(whoosh(.5), B[3] - .3, .55)
put(drum(.7, 110, 50), B[3] + .3, .7); put(cluck(480), B[3] + .36, .35); put(cluck(600, .16), B[3] + .5, .35)
put(boing(), VO['chicken'] + D['chicken'] + .02, .22); put(cluck(500, .1), SH - .3, .28)
# 셔터 → 모집
put(whoosh(.3), SH - .05, .5); put(clang(), SH + SHUT, 1.1); put(drum(1.4, 120, 38), SH + SHUT, .9); put(drum(.8), VO['need'] + .02, .5); put(whoosh(.45), S1, .5)
t = S1 + .35
while t < STAMP - .2: put(drum(.3, 78, 55), t, .4); put(drum(.3, 72, 52), t + .16, .28); t += .62
put(whoosh(.35), S1 + .25, .25); put(clang(), STAMP + .08, .55); put(drum(1, 130, 45), STAMP + .08, .9)
put(whoosh(.55), G1 - .1, .5); bed(G1, cue['END'], .13)
for k in range(9): put(pop(300 + 26 * k), G1 + .1 + k * .045, .16)
t = VO['cta']; i = 0
while t < LOOP - .1: put(drum(), t, .4); put(tick(), t + .25, .14); t += .5; i += 1
for k, a in enumerate(JOIN): put(pop(420 + 70 * k), a, .4)
put(whoosh(.5), LOOP - .08, .5)
# 내레이션: tts/<id>.wav 가 있으면 넣고, 말하는 동안 다른 소리를 줄임
import os; vd = sys.argv[3] if len(sys.argv) > 3 else None
if vd:
    fx = np.tanh(mix); mix = np.zeros((N, 2)); duck = np.ones(N)
    for k, a in VO.items():
        v = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(vd, k + '.mp3'), '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32).astype(float)
        put(v / (np.sqrt((v ** 2).mean()) + 1e-9) * .16, a); duck[int(max(0, a - .05) * SR):int((a + len(v) / SR + .05) * SR)] = .4
    w = int(.08 * SR); duck = np.convolve(duck, np.ones(w) / w, 'same'); mix += fx * duck[:, None]
mix = np.tanh(mix * 1.05); f = int(.03 * SR); mix[-f:] *= np.linspace(1, 0, f)[:, None]
import wave
w = wave.open(sys.argv[2], 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(mix, -1, 1) * 32000).astype('<i2').tobytes()); w.close()
for a, b, n in [(0, T0, '도입'), (T0, B[1], '고릴라'), (B[1], B[2], '코뿔소'), (B[2], B[3], '들개'), (stop, SH, '정적'), (SH, S1, '셔터'), (S1, G1, '지원서'), (G1, LOOP, '모집')]:
    x = mix[int(a * SR):int(b * SR)]; print(n, 'RMS %.1f dB, peak %.2f' % (20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9), np.abs(x).max()))
ph = np.stack([band(mix[:, c], 220, 9000) for c in (0, 1)], 1); print('폰 스피커 대역(220Hz+) RMS %.1f dB / 전체 %.1f dB' % tuple(20 * np.log10(np.sqrt((x ** 2).mean())) for x in (ph, mix)))
