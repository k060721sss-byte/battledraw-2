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

T0, TI, E3, ST = cue['T0'], cue['TI'], cue['E3'], cue['STOMP']; CH, ME = TI[5], TI[6]
# 음악: 북 + 낮은 지속음. 닭 앞에서 뚝 끊겨 정적(웃음 포인트), 마지막에 다시 들어옴
def bed(a, b, g):
    t = T(b - a); w = 1 + .25 * np.sin(2 * np.pi * .5 * t); s = sum(np.sin(2 * np.pi * f * t + p) * k for f, k, p in [(55, 1, 0), (82.4, .5, 1), (110.3, .35, 2), (109.6, .3, 0), (164.8, .4, 1), (220, .4, 0), (221.2, .35, 2), (329.6, .22, 1), (440, .08, 0)])
    s = np.tanh(s * .8) * w * np.minimum(1, t / .4) * np.minimum(1, (b - a - t) / .05); put(norm(s), a, g)
BEAT = .7125   # 한 마리(2.85초) = 북 4번
stop = CH - .62
bed(0, stop, .13); bed(E3, cue['END'], .15)
g0 = T0 - .12
put(drum(1.2), 0.0, .75)
for i, t in enumerate(np.arange(g0, 0.3, -BEAT)[1:]): put(drum(), t, .5)
i = 0; t = g0 + BEAT
while t < stop - .05:
    k = i % 4; put(drum(), t, .34 if k else .46); put(tick(), t + BEAT / 2, .12); put(tick(), t + BEAT * .75, .09) if k == 3 else None; t += BEAT; i += 1
t = E3 + .1
while t < ST - .3: put(drum(), t, .42 + .1 * (t - E3)); put(tick(), t + .25, .14); t += .5
# 카메라
put(whoosh(2.0), 1.3, .3); put(whoosh(1.4), 2.4, .34)
for i in range(1, len(TI)): put(whoosh(1.3), TI[i] - cue['PER'] / 2 - .65, .13, .2)
put(blip(420), 1.7, .1); put(blip(520), 2.2, .1); put(blip(420), 2.7, .1); put(blip(520), 3.2, .1)
# 도착 쿵 + 동물
put(drum(1.4, 120, 38), g0, .95); put(norm(load('ape_slam')), g0, .5)
for i, a in enumerate(TI):
    s = T0 + .02 if i == 0 else a - .85; put(holo(), s, .2)
    for j in range(3): put(blip(360 + 60 * j), (a + .25 if i == 0 else a - .75) + j * .16, .09)
put(norm(load('ape_rage', .8)), T0 + .35, .42)
put(norm(load('ape_rage', .95)), TI[1] - .3, .5); put(snort(.8), TI[1] - .15, .3)
put(snort(.9), TI[2] - .25, .55); put(norm(load('rhino_step')), TI[2] - .7, .5)
for k in range(5): put(norm(load('rhino_step')), TI[3] - .5 + k * .285, .42)
put(snort(.9), TI[3] + .05, .5)
put(growl(1.0), TI[4] - 1.0, .3)
for k in (-.1, .2, .5): put(bark(), TI[4] + k, .5)
put(growl(.8), TI[4] + .7, .22)
put(cluck(480), CH - .25, .3); put(cluck(560, .09), CH - .08, .25); put(boing(), CH + .12, .22); put(cluck(500, .1), CH + .75, .28); put(cluck(620, .2), CH + .9, .3)
# 지원자: 심장 박동 + 떨리는 총
t = ME - .7
while t < E3 - .1: put(drum(.3, 70, 50), t, .5); put(drum(.3, 64, 48), t + .16, .34); t += .56
for k in np.arange(ME - .5, E3 - .1, .075): put(tick(.05), k, .05 + .02 * rng.random())
# 마지막 쿵
put(drum(1.6, 130, 36), ST, 1.1); put(norm(load('ape_slam', .85)), ST, .7); put(norm(load('rhino_step', .8)), ST + .02, .6); put(boing(), ST + .08, .14)
put(whoosh(.6), ST + .4, .2); put(whoosh(1.4), E3 + .7, .3)
mix = np.tanh(mix * 1.05); f = int(.03 * SR); mix[-f:] *= np.linspace(1, 0, f)[:, None]
import wave
w = wave.open(sys.argv[2], 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(mix, -1, 1) * 32000).astype('<i2').tobytes()); w.close()
for a, b, n in [(0, 3.6, '도입'), (T0, TI[1] - .9, '고릴라'), (TI[2] - 1, TI[4] - 1, '코뿔소'), (stop + .1, CH - .3, '정적'), (CH, CH + 1, '닭'), (E3, ST, '모집'), (ST, ST + .4, '쿵')]:
    x = mix[int(a * SR):int(b * SR)]; print(n, 'RMS %.1f dB, peak %.2f' % (20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9), np.abs(x).max()))
ph = np.stack([band(mix[:, c], 220, 9000) for c in (0, 1)], 1); print('폰 스피커 대역(220Hz+) RMS %.1f dB / 전체 %.1f dB' % tuple(20 * np.log10(np.sqrt((x ** 2).mean())) for x in (ph, mix)))
