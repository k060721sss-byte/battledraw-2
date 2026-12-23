# 내레이션 다듬기: 문장 사이 쉼을 줄이고, 실제 길이(d)와 자막 시작 시각(at)을 recruit.json에 기록. python3 recruit_vo.py <원본 wav 폴더(<id>.wav)>
import json, subprocess, sys, numpy as np
SR = 48000; P = 'tools/shorts/recruit.json'; J = json.load(open(P)); TEMPO = 1.06
GAP = {'ape': [.2, .3], 'rhino': [.2, .32], 'dog': [.2, .3], 'chicken': [.12, .2, .55], 'one': [.22, .5], 'cta': [.3, .16, .1], 'need': [.18]}   # 쉼 길이(초)
START = {'ape': [0, 1], 'rhino': [0, 1], 'dog': [0, 1], 'chicken': [2], 'one': [0, 1], 'cta': [0]}   # 새 자막이 시작되는 쉼 번호
for l in J['lines']:
    k = l['id']; a = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{sys.argv[1]}/{k}.wav', '-af', f'atempo={TEMPO}', '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32)
    h = SR // 100; e = np.array([np.abs(a[i:i + h]).max() for i in range(0, len(a), h)]); q = e < 10 ** (-36 / 20); gaps = []; s = None
    for i, z in enumerate(list(q) + [False]):
        if z and s is None: s = i
        elif not z and s is not None:
            if i - s >= 12 and s > 0 and i < len(q): gaps.append([s, i])
            s = None
    m = []
    for g in gaps:
        if m and g[0] - m[-1][1] < 4: m[-1][1] = g[1]
        else: m.append(g)
    want = GAP.get(k, []); out = []; at = [0.0]; pos = 0; n = 0; f = int(.012 * SR)
    for i, (s, x) in enumerate(m):
        w = want[i] if i < len(want) else (x - s) / 100; w = min(w, (x - s) / 100); mid = int(w * SR / 2); out += [a[pos:s * h + mid]]; pos = x * h - mid; n = sum(map(len, out)); out[-1] = out[-1].copy(); out[-1][-f:] *= np.linspace(1, 0, f); 
        if i in START.get(k, []): at.append(round(n / SR + mid / SR, 3))
    out.append(a[pos:]); b = np.concatenate(out); l['d'] = round(len(b) / SR, 3); l['at'] = at
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', '160k', f'tools/shorts/recruit_vo/{k}.mp3'], input=b.astype(np.float32).tobytes(), check=True)
    print(k, l['d'], '쉼', [round((x - s) / 100, 2) for s, x in m], '자막', at, '/', len(l['caps']))
open(P, 'w').write(json.dumps(J, ensure_ascii=False, indent=2) + '\n')
