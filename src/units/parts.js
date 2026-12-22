// 사람 유닛이 함께 쓰는 도형 (모두 화면 좌표, 외곽선 먼저 → 채우기 나중)
export const OUT = '#1a1a1a';
export const EYE = '#1a1a1b';          // 점 눈 색: 외곽선과 눈으로는 같지만, 악령을 그릴 때(fx/wraith.js) 이 색만 빛나게 바꿈
export const OW = 3.2;                 // 외곽선 굵기 (월드 단위)

export function seg(ctx, a, b, w) {
  ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
}
// 2관절 팔다리
export function limb(ctx, L, w, color) {
  ctx.strokeStyle = OUT; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(L.h.x, L.h.y); ctx.lineTo(L.k.x, L.k.y); ctx.lineTo(L.f.x, L.f.y);
  ctx.lineWidth = w + OW; ctx.stroke();
  ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke();
}
export function hand(ctx, p, H, color) {
  ctx.beginPath(); ctx.arc(p.x, p.y, 0.045 * H, 0, Math.PI * 2);
  ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = OW * 0.7; ctx.strokeStyle = OUT; ctx.stroke();
}
// 군화: 보는 쪽으로 발끝이 나옴. 정면이면 코가 아래로, 뒷면이면 뒤꿈치만. len = 옆에서 본 길이
export function boot(ctx, v, p, H, color, len = 0.14, h = 0.07) {
  const c = Math.abs(v.c), w = (0.105 + (len - 0.105) * c) * H, hh = (h + 0.018 * Math.max(0, v.n)) * H;
  const x = p.x + v.c * (len * 0.5 - 0.05) * H;
  ctx.beginPath(); ctx.roundRect(x - w / 2, p.y - 0.055 * H, w, hh, 0.03 * H);
  ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = OW * 0.8; ctx.strokeStyle = OUT; ctx.stroke();
}
// 얼굴이 뒤로 돌면 보이는 뒤통수 머리카락 (r = 머리 반지름)
export function backHair(ctx, v, p, r, color) {
  if (v.n > -0.15) return;
  ctx.save(); ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.clip();
  ctx.beginPath(); ctx.arc(p.x - v.c * r * 0.75, p.y - r * 0.12, r * Math.min(1.05, -v.n * 1.6), 0, Math.PI * 2);
  ctx.fillStyle = color; ctx.fill(); ctx.restore();
}
// 뒤에서 본 머리: 뒤통수 머리카락은 목덜미에서 끝나 목이 보이고, 옆으로 귀가 나옴. 비스듬하면 귀 앞쪽으로 뺨이 보임
export function backHead(ctx, v, p, r, hair, skin) {
  const n = -v.n, g = Math.min(1, (n - 0.12) / 0.4);
  if (g <= 0) return;
  const X = -1.1 + (1.1 + n) * g;                               // 머리카락과 뺨의 경계 (뒤 → 귀)
  ctx.save(); ctx.translate(p.x, p.y); ctx.scale(v.f * r, r);
  if (g > 0.6) for (const s of n > 0.93 ? [-1, 1] : [1]) {      // 귀는 머리 옆으로 살짝 삐져나옴
    ctx.beginPath(); ctx.arc(s * Math.min(1.02, n + 0.14), 0.14, 0.26, 0, Math.PI * 2); ctx.lineWidth = OW / r; ctx.strokeStyle = OUT; ctx.stroke(); ctx.fillStyle = skin; ctx.fill();
  }
  ctx.save(); ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = skin; ctx.fill();
  ctx.beginPath(); ctx.moveTo(-1.2, -1.2); ctx.lineTo(X, -1.2); ctx.lineTo(X, 0.1); ctx.quadraticCurveTo(X - 0.08, 0.42, X - 0.5, 0.5); ctx.quadraticCurveTo(X - 1.2, 0.56, -1.2, 0.2); ctx.closePath();
  ctx.fillStyle = hair; ctx.fill();
  ctx.restore();
  ctx.restore();
}
// 점 눈 두 개: 보이는 쪽만. dead면 X, dizzy면 빙글 눈
export function eyes(ctx, v, p, H, mode, t = 0) {
  ctx.fillStyle = EYE; ctx.strokeStyle = OUT;
  for (const s of [-1, 1]) {
    const q = v.p(0.05 * H, 0.005 * H, s * 0.043 * H);
    if (q.d < -0.02 * H) continue;
    const x = p.x + q.x, y = p.y + 0.005 * H + (v.n > 0 ? 0.045 * H * v.n : 0), r = 0.022 * H;
    if (mode === 'dead') {
      ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r); ctx.moveTo(x + r, y - r); ctx.lineTo(x - r, y + r); ctx.stroke();
    } else if (mode === 'dizzy') {
      ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(x, y, r * 1.05, t * 9, t * 9 + 4.4); ctx.stroke();
    } else { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
  }
}
