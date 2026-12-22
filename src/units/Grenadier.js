import { Soldier, seg, limb, hand, boot } from './Soldier.js';
import { solve2 } from '../anim/IK.js';
import { clamp, lerp } from '../anim/Ease.js';

const OUT = '#1a1a1a';
const OW = 3.2;
const TAU = Math.PI * 2;

// 외형 시안: 모자·폭탄 모양·색
export const LOOKS = {
  beret: {
    hat: 'beret', bomb: 'stick',
    c: { uniform: '#6f7f8f', uniformFar: '#55636f', pants: '#4d5661', pantsFar: '#3b434c', strap: '#4a3a2a', hat: '#b23a35', bomb: '#4a4f45', stick: '#b07a48' },
  },
  bearskin: {
    hat: 'bearskin', bomb: 'round',
    c: { uniform: '#b8403a', uniformFar: '#8f302c', pants: '#e6dfcf', pantsFar: '#c4bca9', strap: '#f3eee0', hat: '#33302f', bomb: '#3a3b42', stick: '#d8c08a' },
  },
  goggle: {
    hat: 'goggle', bomb: 'pine',
    c: { uniform: '#a88f5c', uniformFar: '#857046', pants: '#6e5f42', pantsFar: '#554932', strap: '#4a3a2a', hat: '#7d6a42', bomb: '#4f6040', stick: '#b9bcc2' },
  },
};
const BASE = { skin: '#efc49c', skinFar: '#d2a77f', boot: '#3a3330' };

// 던지기 자세 열쇠: [시각 0~1, 손 x, 손 y (어깨 기준 ×H), 몸 기울기, 앞손 x, 앞손 y]
const KEYS = [
  [0.0, 0.13, 0.10, 0.02, 0.17, 0.12],    // 들고 있기
  [0.45, -0.25, -0.10, -0.24, 0.27, -0.13], // 뒤로 젖히고 앞손으로 겨눔
  [0.6, 0.24, -0.19, 0.16, 0.10, 0.12],   // 놓는 순간
  [0.75, 0.22, 0.14, 0.30, -0.10, 0.18],  // 휘두른 뒤
  [1.0, 0.13, 0.10, 0.02, 0.17, 0.12],
];
export function throwKey(q) {
  let i = 0; while (i < KEYS.length - 2 && q > KEYS[i + 1][0]) i++;
  const a = KEYS[i], b = KEYS[i + 1], t = clamp((q - a[0]) / (b[0] - a[0]), 0, 1), e = t * t * (3 - 2 * t);
  return a.map((v, j) => lerp(v, b[j], e));
}

export class Grenadier extends Soldier {
  constructor(world, x, y, look = 'beret') {
    super(world, x, y);
    this.look = LOOKS[look];
    this.throwQ = 0;
    this.computePose(1 / 60);
  }
  computePose(dt) {
    super.computePose(dt);
    if (!this.look) return;
    const H = this.H, P = this.P, L = this.L, q = this.throwQ;
    const [, hx, hy, ln, fx, fy] = throwKey(q);
    // 몸통을 던지기 기울기만큼 엉덩이 기준으로 돌림
    const add = ln, c = Math.cos(add), s = Math.sin(add);
    const rot = (p) => { const x = p.x - P.hip.x, y = p.y - P.hip.y; return { x: P.hip.x + x * c - y * s, y: P.hip.y + x * s + y * c }; };
    P.neck = rot(P.neck); P.S = rot(P.S); P.head = rot(P.head); P.headA += add * 0.5;
    const S = P.S, F = { x: S.x - 0.025 * H, y: S.y };
    const n = solve2(S.x, S.y, S.x + hx * H, S.y + hy * H, L.a1, L.a2, hx < 0 ? -1 : 1, {});
    const f = solve2(F.x, F.y, F.x + fx * H, F.y + fy * H, L.a1, L.a2, 1, {});
    P.armN = { s: S, e: { x: n.jx, y: n.jy }, h: { x: n.ex, y: n.ey } };
    P.armF = { s: F, e: { x: f.jx, y: f.jy }, h: { x: f.ex, y: f.ey } };
    P.bombA = q > 0.05 && q < 0.6 ? Math.atan2(n.ey - n.jy, n.ex - n.jx) + Math.PI / 2 : 0.25;
    for (const k of ['legN', 'legF']) { const l = P[k]; l.a = { x: l.f.x, y: l.f.y - 0.045 * H }; }
    P.hold = q < 0.6 || q > 0.92;
  }

  draw(ctx, a) {
    const { ox, oy } = this.interp(a);
    const P = this.P, H = this.H, K = this.look, c = { ...BASE, ...K.c };
    const W = this.flash > 0, col = (k) => (W ? '#fff' : c[k]);
    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.translate(this.x + ox, this.y + oy); ctx.scale(this.facing, 1);
    if (this.deathA) ctx.rotate(-this.deathA);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const legW = 0.105 * H, armW = 0.082 * H, torsoW = 0.225 * H, headR = 0.105 * H;
    limb(ctx, { h: P.legF.h, k: P.legF.k, f: P.legF.a }, legW, col('pantsFar')); boot(ctx, P.legF, H, col('boot'));
    limb(ctx, { h: P.armF.s, k: P.armF.e, f: P.armF.h }, armW, col('uniformFar')); hand(ctx, P.armF.h, H, col('skinFar'));
    for (const pass of [0, 1]) {
      const ow = pass ? 0 : OW;
      ctx.strokeStyle = pass ? col('pants') : OUT;
      seg(ctx, P.legN.h, P.legN.k, legW + ow); seg(ctx, P.legN.k, P.legN.a, legW + ow);
      ctx.strokeStyle = pass ? col('uniform') : OUT;
      seg(ctx, P.hip, P.neck, torsoW + ow);
      ctx.beginPath(); ctx.arc(P.head.x, P.head.y, headR + ow / 2, 0, TAU); ctx.fillStyle = pass ? col('skin') : OUT; ctx.fill();
    }
    boot(ctx, P.legN, H, col('boot'));
    // 몸통 장식: 어깨끈 + 허리의 폭탄 주머니 (몸통 축 기준)
    ctx.save();
    ctx.translate(P.hip.x, P.hip.y); ctx.rotate(Math.atan2(P.neck.x - P.hip.x, P.hip.y - P.neck.y));
    ctx.lineCap = 'butt'; ctx.strokeStyle = col('strap'); ctx.lineWidth = 0.042 * H;
    ctx.beginPath(); ctx.moveTo(0.085 * H, -0.27 * H); ctx.lineTo(-0.1 * H, -0.06 * H); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-0.112 * H, -0.02 * H); ctx.lineTo(0.112 * H, -0.02 * H); ctx.stroke();
    ctx.beginPath(); ctx.roundRect(-0.15 * H, -0.05 * H, 0.13 * H, 0.12 * H, 0.025 * H);
    ctx.fillStyle = W ? '#fff' : '#7a5a3a'; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = OW * 0.65; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-0.15 * H, -0.005 * H); ctx.lineTo(-0.02 * H, -0.005 * H); ctx.stroke();
    ctx.restore();
    // 머리: 눈 + 모자
    ctx.save(); ctx.translate(P.head.x, P.head.y); ctx.rotate(P.headA);
    ctx.fillStyle = OUT; ctx.beginPath(); ctx.arc(0.055 * H, 0.016 * H, 0.022 * H, 0, TAU); ctx.fill();
    ctx.translate(-0.005 * H, -0.022 * H);
    HATS[K.hat](ctx, H, col, W);
    ctx.restore();
    // 폭탄 → 팔 → 손
    if (P.hold) { ctx.save(); ctx.translate(P.armN.h.x, P.armN.h.y); ctx.rotate(P.bombA); drawBomb(ctx, H, K.bomb, col, true); ctx.restore(); }
    limb(ctx, { h: P.armN.s, k: P.armN.e, f: P.armN.h }, armW, col('uniform')); hand(ctx, P.armN.h, H, col('skin'));
    ctx.restore();
  }
}

function fillOut(ctx, color, w = OW * 0.8) { ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = w; ctx.stroke(); }
const HATS = {
  // 베레모: 뒤로 처진 납작한 모자 + 띠
  beret(ctx, H, col) {
    ctx.beginPath(); ctx.moveTo(0.115 * H, -0.045 * H);
    ctx.bezierCurveTo(0.13 * H, -0.15 * H, -0.02 * H, -0.175 * H, -0.12 * H, -0.12 * H);
    ctx.bezierCurveTo(-0.19 * H, -0.08 * H, -0.17 * H, -0.02 * H, -0.11 * H, -0.035 * H);
    ctx.closePath(); fillOut(ctx, col('hat'));
    ctx.lineCap = 'butt'; ctx.strokeStyle = OUT; ctx.lineWidth = 0.035 * H; ctx.beginPath(); ctx.moveTo(-0.11 * H, -0.035 * H); ctx.lineTo(0.115 * H, -0.045 * H); ctx.stroke();
  },
  // 척탄병 털모자: 높고 둥근 검은 모자 + 앞의 놋쇠 판
  bearskin(ctx, H, col, W) {
    ctx.beginPath(); ctx.moveTo(0.115 * H, -0.03 * H);
    ctx.bezierCurveTo(0.15 * H, -0.2 * H, 0.1 * H, -0.33 * H, -0.01 * H, -0.33 * H);
    ctx.bezierCurveTo(-0.13 * H, -0.33 * H, -0.16 * H, -0.18 * H, -0.12 * H, -0.02 * H);
    ctx.closePath(); fillOut(ctx, col('hat'));
    ctx.beginPath(); ctx.moveTo(0.112 * H, -0.045 * H); ctx.lineTo(0.12 * H, -0.16 * H); ctx.lineTo(0.05 * H, -0.05 * H); ctx.closePath(); fillOut(ctx, W ? '#fff' : '#d9ac4a', OW * 0.5);
  },
  // 고글 헬멧: 둥근 헬멧 + 이마에 올린 고글
  goggle(ctx, H, col, W) {
    ctx.beginPath(); ctx.arc(-0.005 * H, -0.02 * H, 0.135 * H, Math.PI, 0); ctx.lineTo(0.13 * H, -0.01 * H); ctx.lineTo(-0.14 * H, 0.035 * H); ctx.closePath(); fillOut(ctx, col('hat'));
    ctx.lineCap = 'butt'; ctx.strokeStyle = OUT; ctx.lineWidth = 0.035 * H; ctx.beginPath(); ctx.moveTo(-0.135 * H, -0.055 * H); ctx.lineTo(0.1 * H, -0.07 * H); ctx.stroke();
    ctx.beginPath(); ctx.roundRect(0.045 * H, -0.112 * H, 0.09 * H, 0.075 * H, 0.03 * H); fillOut(ctx, W ? '#fff' : '#9fd0dc', OW * 0.65);
  },
};
// 폭탄: 손 위치가 원점, 위(-y)로 솟음
export function drawBomb(ctx, H, kind, col, lit) {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (kind === 'stick') {
    ctx.beginPath(); ctx.roundRect(-0.018 * H, -0.12 * H, 0.036 * H, 0.18 * H, 0.012 * H); fillOut(ctx, col('stick'), OW * 0.6);
    ctx.beginPath(); ctx.roundRect(-0.05 * H, -0.22 * H, 0.1 * H, 0.115 * H, 0.018 * H); fillOut(ctx, col('bomb'), OW * 0.7);
  } else if (kind === 'round') {
    ctx.beginPath(); ctx.arc(0, -0.085 * H, 0.078 * H, 0, TAU); fillOut(ctx, col('bomb'), OW * 0.75);
    ctx.strokeStyle = OUT; ctx.lineWidth = 0.045 * H; ctx.beginPath(); ctx.moveTo(0, -0.165 * H); ctx.quadraticCurveTo(0.01 * H, -0.21 * H, 0.05 * H, -0.215 * H); ctx.stroke();
    ctx.strokeStyle = col('stick'); ctx.lineWidth = 0.022 * H; ctx.stroke();
    if (lit) { ctx.beginPath(); ctx.arc(0.06 * H, -0.218 * H, 0.03 * H, 0, TAU); fillOut(ctx, '#ffb43a', OW * 0.4); }
  } else {
    ctx.beginPath(); ctx.ellipse(0, -0.075 * H, 0.06 * H, 0.075 * H, 0, 0, TAU); fillOut(ctx, col('bomb'), OW * 0.7);
    ctx.beginPath(); ctx.roundRect(-0.025 * H, -0.175 * H, 0.05 * H, 0.035 * H, 0.008 * H); fillOut(ctx, col('stick'), OW * 0.5);
  }
}
