import { OUT, EYE } from './parts.js';
import { K } from '../anim/View.js';
import { clamp, lerp } from '../anim/Ease.js';

// 독수리 그림 (H = 서 있을 때 키). 몸 기준 좌표: u = 부리 쪽, w = 등 쪽, s = 오른쪽 날개 쪽
//  몸을 앞뒤로 숙이고(pitch) 옆으로 기울인(roll) 뒤 보는 방향(View)으로 돌려 화면에 눌러 그림 → 어느 쪽으로 날아도 두 날개가 제자리에 보임
const TAU = Math.PI * 2;
const D = Math.PI / 180;

// 자세 숫자: pitch 몸 세움(도), roll 기울기(도), h 몸 가운데 높이(×H), open 날개 폄 0~1, sweep 날개 끝을 뒤로 젖힘(도), up1·up2 안쪽·바깥쪽 날개 올림(도),
//  neck 목 내밈(×H), head 고개(도, 수평 기준), fan 꼬리 폄 0~1, legX·legH 발 위치(몸 가운데 기준 앞·아래 ×H), grip 발톱 오므림 0~1, jaw 부리 벌림(도)
export const STAND = { pitch: 52, roll: 0, h: 0.46, open: 0, sweep: 0, up1: 0, up2: 0, neck: 0, head: -4, fan: 0.15, legX: 0.04, legH: -0.46, grip: 0, jaw: 0 };
export const GLIDE = { pitch: 4, roll: 0, h: 0.4, open: 1, sweep: 0, up1: 10, up2: 16, neck: 0.03, head: -10, fan: 0.6, legX: -0.32, legH: -0.17, grip: 0.8, jaw: 0 };

// 편 날개: [몸에서 바깥으로, 앞(+)뒤(-)]. 손목(WR)을 지나면 바깥쪽 날개
const WR = 0.62;
const OPEN = [[0, .1], [.32, .17], [WR, .21], [1.0, .15], [1.36, .04], [1.66, -.1], [1.37, -.13], [1.6, -.31], [1.3, -.27], [1.46, -.49], [1.17, -.37], [1.27, -.61], [1.0, -.42], [1.04, -.64], [.82, -.5], [.62, -.56], [.41, -.51], [.2, -.5], [0, -.36]];
// 접은 날개: [u, w] (몸 옆면)
const FOLD = [[.24, .16], [.32, .08], [.33, -.04], [.27, -.12], [.18, -.17], [.05, -.2], [.02, -.19], [-.12, -.2], [-.14, -.18], [-.3, -.18], [-.32, -.15], [-.52, -.13], [-.53, -.1], [-.78, -.04], [-.6, .03], [-.42, .09], [-.24, .14], [-.05, .17], [.1, .18]];
// 어깨 쪽 덮깃 (밝은 깃): 편 모양 / 접은 모양
const COV_O = [[0, .1], [.32, .17], [WR, .21], [.94, .16], [1.14, .06], [1.0, -.1], [.84, -.09], [.74, -.2], [.58, -.17], [.46, -.26], [.32, -.2], [.18, -.26], [0, -.2]];
const COV_F = [[.24, .16], [.32, .08], [.33, -.04], [.27, -.12], [.18, -.16], [.08, -.15], [.05, -.09], [-.06, -.11], [-.08, -.04], [-.2, -.04], [-.18, .04], [-.08, .1], [.1, .17]];
const QUILL = [[[.72, .1], [1.37, -.13]], [[.7, .06], [1.3, -.27]], [[.66, 0], [1.17, -.37]], [[.62, -.04], [1.0, -.42]], [[.52, -.12], [.82, -.5]], [[.32, -.12], [.41, -.51]]];

export function eagleRig(P, v, H) {
  const cp = Math.cos(P.pitch * D), sp = Math.sin(P.pitch * D), cr = Math.cos(P.roll * D), sr = Math.sin(P.roll * D);
  const o3 = (u, w, s) => { const w1 = w * cr + s * sr, s1 = s * cr - w * sr; return [u * cp - w1 * sp, u * sp + w1 * cp + P.h, s1]; };   // → 앞, 높이, 옆
  const put = (x, h, s) => { const q = v.p(x * H, -h * H, s * H); return [q.x, q.y]; };
  const at = (u, w, s = 0) => { const q = o3(u, w, s); return put(q[0], q[1], q[2]); };
  // 편 날개 위의 점 → 몸 좌표
  const c1 = Math.cos(P.up1 * D), s1 = Math.sin(P.up1 * D), c2 = Math.cos(P.up2 * D), s2 = Math.sin(P.up2 * D), cs = Math.cos(P.sweep * D), ss = Math.sin(P.sweep * D);
  const cs1 = Math.cos(P.sweep * -0.35 * D), ss1 = Math.sin(P.sweep * -0.35 * D);   // 안쪽 날개는 반대로 살짝 앞으로 → 급강하 때 W 모양
  const wingO = (a, b) => {
    let ai = Math.min(a, WR), ao = a - ai, bi = b, bo = 0;
    if (ao > 0) { bi = 0.1; const y = b - 0.1; const t = ao * cs + y * ss; bo = -ao * ss + y * cs; ao = t; }
    const x = ai * cs1 + (bi - .1) * ss1, y = -ai * ss1 + (bi - .1) * cs1 + .1;
    return [y + bo + .1, .13 + x * s1 + ao * s2, .06 + x * c1 + ao * c2];
  };
  const wing = (sd, open, fold) => open.map((q, i) => {
    const o = wingO(q[0], q[1]), f = fold[i], k = P.open;
    return at(lerp(f[0], o[0], k), lerp(f[1], o[1], k), sd * lerp(.205 - .1 * Math.max(0, f[1]) - Math.max(0, -f[0] - .3) * .25, o[2], k));
  });
  return { o3, put, at, wing, wingO };
}

function path(ctx, q) { ctx.beginPath(); ctx.moveTo(q[0][0], q[0][1]); for (let i = 1; i < q.length; i++) ctx.lineTo(q[i][0], q[i][1]); ctx.closePath(); }
function shape(ctx, q, col, lw) { path(ctx, q); ctx.fillStyle = col; ctx.fill(); if (lw) { ctx.lineWidth = lw; ctx.strokeStyle = OUT; ctx.stroke(); } }
const area = (q) => { let a = 0; for (let i = 0; i < q.length; i++) { const p = q[i], n = q[(i + 1) % q.length]; a += p[0] * n[1] - n[0] * p[1]; } return a; };
// 굵기가 변하는 마디 (두 원을 잇는 도형)
function capsule(ctx, a, b, r0, r1) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
  if (L <= Math.abs(r0 - r1) + 0.01) { const p = r0 > r1 ? a : b, r = Math.max(r0, r1); ctx.moveTo(p[0] + r, p[1]); ctx.arc(p[0], p[1], r, 0, TAU); return; }
  const an = Math.atan2(dy, dx), k = Math.acos(clamp((r0 - r1) / L, -1, 1));
  ctx.moveTo(a[0] + Math.cos(an + k) * r0, a[1] + Math.sin(an + k) * r0);
  ctx.arc(a[0], a[1], r0, an + k, an + TAU - k); ctx.arc(b[0], b[1], r1, an - k, an + k); ctx.closePath();
}

// P: 자세, C: 색, W: 흰 깜빡임, mode: '' | 'dead' | 'dizzy', spin: 어지러운 눈 회전
export function drawEagle(ctx, P, v, H, C, W, mode = '', spin = 0) {
  const R = eagleRig(P, v, H), { at, put } = R, n = v.n, lw = 2.1, col = (k) => (W ? '#fff' : C[k]), flat = P.open < 0.5;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';

  // --- 부위별 그리기 ---
  const wing = (sd) => {
    const q = R.wing(sd, OPEN, FOLD), under = area(q) * sd < 0 && P.open > 0.5;   // 아랫면이 보이면 어두운 색
    shape(ctx, q, col(under ? 'under' : 'quill'), lw);
    if (W) return;
    if (P.open > 0.9) {
      ctx.lineWidth = 1.1; ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.beginPath();
      for (const [a, b] of QUILL) { const A = R.wingO(a[0], a[1]), B = R.wingO(b[0], b[1]), p = at(A[0], A[1], A[2] * sd), r = at(B[0], B[1], B[2] * sd); ctx.moveTo(p[0], p[1]); ctx.lineTo(r[0], r[1]); }
      ctx.stroke();
    }
    const cv = R.wing(sd, COV_O, COV_F);
    ctx.save(); path(ctx, q); ctx.clip();
    shape(ctx, cv, col(under ? 'underCov' : 'wing'), 1.3);
    ctx.restore();
    path(ctx, q); ctx.lineWidth = lw * 0.6; ctx.strokeStyle = OUT; ctx.stroke();
  };
  const tail = () => {
    const f = lerp(.09, .34, P.fan), L = -.86, q = [at(-.3, .06, -.09), at(-.3, .06, .09)], m = 5;
    for (let i = 0; i <= m; i++) {
      const t = 1 - (i / m) * 2, e = L - .05 * (1 - t * t);
      q.push(at(e, .02, t * f));
      if (i < m) { const t2 = 1 - ((i + .5) / m) * 2; q.push(at(e + .05, .02, t2 * f)); }
    }
    shape(ctx, q, col('tail'), lw);
    if (W) return;
    if (C.band) { const b = [at(-.64, .03, -f * .82), at(-.64, .03, f * .82), at(-.71, .03, f * .9), at(-.71, .03, -f * .9)]; ctx.fillStyle = C.band; path(ctx, b); ctx.fill(); }
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.beginPath();
    for (let i = 1; i < m; i++) { const t = 1 - (i / m) * 2, a = at(-.5, .03, t * f * .6), b = at(L + .03, .02, t * f); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
    ctx.stroke();
  };
  const hip = R.o3(-.06, -.12, 0);
  const leg = (sd) => {
    const h0 = put(hip[0], hip[1], .11 * sd), fx = hip[0] + P.legX, fh = Math.max(P.h + P.legH, P.h > .55 ? -9 : 0), F = put(fx, fh, .12 * sd), kn = put(lerp(hip[0], fx, .5) + .05 * (1 - P.grip), lerp(hip[1], fh, .52), .125 * sd);
    // 발가락
    const g = P.grip, toe = (a, len) => {
      const x = Math.cos(a) * len, s = Math.sin(a) * len, m = put(fx + x * .75, fh - .02 - .05 * g, .12 * sd + s * .8), e = put(fx + x * lerp(1, .8, g), fh - .02 - .13 * g, .12 * sd + s * lerp(1, .8, g)), t = put(fx + x * lerp(1.35, .62, g), fh + lerp(.0, -.2, g), .12 * sd + s * lerp(1.35, .6, g));
      return [F, m, e, t];
    };
    const T = [toe(0, .15), toe(.6, .14), toe(-.6, .14), toe(Math.PI, .1)];
    ctx.beginPath(); for (const q of T) { ctx.moveTo(q[2][0], q[2][1]); ctx.lineTo(q[3][0], q[3][1]); }
    ctx.strokeStyle = OUT; ctx.lineWidth = .075 * H; ctx.stroke();
    ctx.beginPath(); for (const q of T) { ctx.moveTo(q[0][0], q[0][1]); ctx.lineTo(q[1][0], q[1][1]); ctx.lineTo(q[2][0], q[2][1]); } ctx.moveTo(kn[0], kn[1]); ctx.lineTo(F[0], F[1]);
    ctx.strokeStyle = OUT; ctx.lineWidth = .085 * H + 1.6; ctx.stroke(); ctx.strokeStyle = col('leg'); ctx.lineWidth = .085 * H - 1.4; ctx.stroke();
    // 깃털 바지
    ctx.beginPath(); capsule(ctx, h0, kn, .13 * H, .07 * H); ctx.lineWidth = lw * 1.7; ctx.strokeStyle = OUT; ctx.stroke(); ctx.fillStyle = col('thigh'); ctx.fill();
  };
  const nk = .39 + P.neck, N = at(nk, .06), B = [[at(-.34, .0), .1], [at(-.16, .0), .19], [at(.08, .0), .245], [at(.26, .02), .2]];
  // 머리: 고개는 몸이 숙여져도 앞을 봄
  const nb = R.o3(nk, .06, 0), ha = P.head * D, hc = Math.cos(ha), hs = Math.sin(ha), hx = nb[0] + .06, hh = nb[1] + .09;
  const hd = (x, y, s = 0) => put(hx + x * hc - y * hs, hh + x * hs + y * hc, nb[2] + s), HC = hd(0, 0);
  const body = () => {
    ctx.beginPath(); for (let i = 0; i < B.length - 1; i++) capsule(ctx, B[i][0], B[i + 1][0], B[i][1] * H, B[i + 1][1] * H);
    ctx.lineWidth = lw * 1.7; ctx.strokeStyle = OUT; ctx.stroke(); ctx.fillStyle = col('body'); ctx.fill('nonzero');
    if (W || !C.belly) return;
    // 배 (밝은 색): 앞·아래에서 보이는 만큼
    ctx.save(); ctx.clip('nonzero');
    ctx.beginPath(); capsule(ctx, at(-.16, -.12), at(.22, -.1), .14 * H, .17 * H); ctx.fillStyle = C.belly; ctx.fill(); ctx.restore();
  };
  const head = () => {
    const r = .185 * H, back = n < -.55;
    if (back) beak();
    // 목 깃 (끝이 삐죽삐죽)
    const ax = N[0] - HC[0], ay = N[1] - HC[1], bx = B[3][0][0] - HC[0], by = B[3][0][1] - HC[1], l = Math.hypot(bx, by) || 1, ux = bx / l, uy = by / l, len = Math.min(l * .95, .34 * H), q = [];
    const e = Math.max(len, .16 * H), wd = .2 * H;
    q.push([-uy * r * .92, ux * r * .92]);
    for (let i = 0; i <= 6; i++) { const t = 1 - i / 3, k = e * (i % 2 ? .78 : 1.06) * (1 - .22 * t * t); q.push([ux * k - uy * wd * t, uy * k + ux * wd * t]); }
    q.push([uy * r * .92, -ux * r * .92]);
    ctx.save(); ctx.translate(HC[0], HC[1]);
    if (C.crest) {   // 하피: 뒤로 솟은 두 갈래 볏
      for (const sd of [-1, 1]) for (const [a, L] of [[2.2, .3], [2.6, .33], [3.0, .27]]) {
        const p0 = hd(-.05, .06, sd * .06), p1 = hd(Math.cos(a) * L, Math.sin(a) * L + .04, sd * .16), wx = -(p1[1] - p0[1]) * .22, wy = (p1[0] - p0[0]) * .22, m = [(p0[0] + p1[0]) / 2 - HC[0], (p0[1] + p1[1]) / 2 - HC[1]];
        shape(ctx, [[p0[0] - HC[0], p0[1] - HC[1]], [m[0] + wx, m[1] + wy], [p1[0] - HC[0], p1[1] - HC[1]], [m[0] - wx, m[1] - wy]], col('crest'), 1.6);
      }
    }
    path(ctx, q); ctx.moveTo(r, 0); ctx.arc(0, 0, r, 0, TAU); ctx.lineWidth = lw * 1.7; ctx.strokeStyle = OUT; ctx.stroke();
    ctx.fillStyle = col('head'); path(ctx, q); ctx.fill(); ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();   // 따로 칠함 (도는 방향이 반대면 겹친 곳이 비어서)
    ctx.restore();
    if (!back) beak();
    if (n > -.6) eyes();
  };
  const beak = () => {
    const f = Math.max(0, Math.abs(n) - .35) * 1.3, J = P.jaw * D, wb = .075;
    // 아랫부리
    const lj = (x, y, s = 0) => hd(.1 + (x - .1) * Math.cos(J) + (y + .05) * Math.sin(J), -.05 - (x - .1) * Math.sin(J) + (y + .05) * Math.cos(J), s);
    if (n > -.85) shape(ctx, [lj(.1, -.03, -wb * f), lj(.1, -.03, wb * f), lj(.25, -.07), lj(.1, -.1, wb * f), lj(.1, -.1, -wb * f)], col('beakD'), 1.6);
    // 윗부리: 끝이 갈고리처럼 아래로 휨
    const S = [[.13, .07], [.22, .08], [.32, .045], [.385, -.03], [.38, -.135], [.32, -.07], [.23, -.045], [.12, -.055]];
    const side = S.map(([x, y]) => hd(x, y));
    // 정면에 가까우면 폭이 있는 앞모습, 비스듬하면 옆모습 윤곽과 합침
    const fr = f > .12 && [hd(.14, .09, 0), hd(.15, .05, wb * f * 1.1), hd(.2, -.03, wb * f), hd(.25, -.05, wb * f * .5), hd(.29, -.13, 0), hd(.25, -.05, -wb * f * .5), hd(.2, -.03, -wb * f), hd(.15, .05, -wb * f * 1.1)];
    const parts = !fr ? [side] : Math.abs(v.c) > .3 ? [side, fr] : [fr];
    ctx.lineWidth = 3.2; ctx.strokeStyle = OUT; for (const q of parts) { path(ctx, q); ctx.stroke(); }
    ctx.fillStyle = col('beak'); for (const q of parts) { path(ctx, q); ctx.fill(); }
    if (!fr && !W) { ctx.fillStyle = C.cere; path(ctx, [hd(.135, .06), hd(.19, .065), hd(.18, -.04), hd(.125, -.045)]); ctx.fill(); }
  };
  const eyes = () => {
    for (const sd of [-1, 1]) {
      if (n < .45 && sd * v.c < (n < 0 ? .35 : 0)) continue;   // 이쪽 눈만 (정면에 가까우면 둘 다)
      const e = hd(.07, .03, .13 * sd), r = .048 * H, tl = Math.atan2(hd(.16, -.01, .1 * sd)[1] - hd(0, .1, .13 * sd)[1], hd(.16, -.01, .1 * sd)[0] - hd(0, .1, .13 * sd)[0]);
      ctx.strokeStyle = OUT;
      if (mode === 'dead') { const k = r * .75; ctx.lineWidth = 1.7; ctx.beginPath(); ctx.moveTo(e[0] - k, e[1] - k); ctx.lineTo(e[0] + k, e[1] + k); ctx.moveTo(e[0] + k, e[1] - k); ctx.lineTo(e[0] - k, e[1] + k); ctx.stroke(); continue; }
      if (mode === 'dizzy') { ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(e[0], e[1], r * .8, spin * 9, spin * 9 + 4.4); ctx.stroke(); continue; }
      ctx.beginPath(); ctx.arc(e[0], e[1], r, 0, TAU); ctx.fillStyle = W ? '#fff' : C.iris; ctx.fill(); ctx.lineWidth = 1.2; ctx.stroke();
      const pu = hd(.088, .026, .13 * sd); ctx.beginPath(); ctx.arc(pu[0], pu[1], r * .5, 0, TAU); ctx.fillStyle = EYE; ctx.fill();
      // 매서운 눈썹뼈
      const a = hd(.0, .098, .14 * sd), b = hd(.15, .05, .1 * sd); ctx.lineWidth = .036 * H; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    }
  };

  // --- 순서: 먼 것부터 ---
  const near = v.c >= 0 ? 1 : -1, front = n > .3, back = n < -.3;
  const legs = () => { leg(-near); leg(near); };
  if (flat) {
    if (front) { tail(); wing(-near); legs(); body(); wing(near); head(); }
    else if (back) { legs(); body(); head(); wing(-near); wing(near); tail(); }
    else { wing(-near); leg(-near); tail(); leg(near); body(); head(); wing(near); }
  } else if (front) { tail(); if (P.legX > 0) { wing(-near); wing(near); body(); legs(); } else { legs(); wing(-near); wing(near); body(); } head(); }
  else if (back) { legs(); if (P.pitch < -15) { head(); body(); } else { body(); head(); } wing(-near); wing(near); tail(); }
  else { wing(-near); legs(); tail(); body(); head(); wing(near); }
}
