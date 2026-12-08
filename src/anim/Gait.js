import { Ease, lerp } from './Ease.js';
// 절차적 걸음: 발은 월드 좌표에 고정, 멀어지면 같은 그룹(대각선 쌍)이 함께 한 걸음
export class Gait {
  constructor(limbs) {
    this.limbs = limbs.map((l) => ({ ...l, px: 0, py: 0, x: 0, y: 0, lift: 0, stepping: false, t: 0, dur: 0.25, fx: 0, fy: 0, tx: 0, ty: 0 }));
    this.lastGroup = 1;
    this.idleTime = 0;
  }
  reset(idealFn) {
    for (const l of this.limbs) {
      const p = idealFn(l, 0);
      l.px = l.x = l.tx = p.x; l.py = l.y = l.ty = p.y; l.stepping = false; l.lift = 0;
    }
  }
  plant(id, x, y) {
    const l = this.limbs.find((m) => m.id === id);
    l.px = l.x = x; l.py = l.y = y; l.stepping = false; l.lift = 0;
  }
  // o: { enabled, stride, vx, vy, speed, liftH, onLand(limb), gallop }
  // gallop이면 limb.ggroup(양팔 / 양다리)으로 묶어서 딛음
  update(dt, idealFn, o) {
    let any = false;
    for (const l of this.limbs) {
      if (!l.stepping) { l.x = l.px; l.y = l.py; l.lift = 0; continue; }
      l.t += dt;
      const k = Math.min(1, l.t / l.dur);
      const e = Ease.inOutSine(k);
      l.x = lerp(l.fx, l.tx, e);
      l.y = lerp(l.fy, l.ty, e);
      l.lift = Math.sin(Math.PI * k) * o.liftH * (l.kind === 'arm' ? 1 : 0.4);
      if (k >= 1) { l.stepping = false; l.px = l.tx; l.py = l.ty; l.lift = 0; o.onLand?.(l); }
      else any = true;
    }
    if (!o.enabled || any) return;

    this.idleTime = o.speed < 4 ? this.idleTime + dt : 0;
    const grp = (l) => (o.gallop ? l.ggroup : l.group);
    const need = [0, 0];
    for (const l of this.limbs) {
      const p = idealFn(l, 0);
      const n = Math.hypot(l.px - p.x, l.py - p.y) / (o.stride * 0.5);
      need[grp(l)] = Math.max(need[grp(l)], n);
    }
    // 멈춰 있으면 어긋난 발을 정리하는 "자세 정리" 걸음
    const thr = this.idleTime > 0.25 ? 0.3 : 1;
    let g = -1;
    const other = 1 - this.lastGroup;
    if (o.gallop && o.gate) {
      // 갤럽: 정해진 순서(팔 → 다리 → 팔 …)로, 타이밍은 gate가 결정
      if (!o.gate(other, need[other])) return;
      g = other;
    } else if (need[other] >= thr) g = other;
    else if (need[this.lastGroup] >= thr * 1.3) g = this.lastGroup;
    if (g < 0) return;

    const dur = Math.max(o.gallop ? 0.15 : 0.17, Math.min(0.34, (o.stride / Math.max(o.speed, 1)) * 0.45));
    for (const l of this.limbs) {
      if (grp(l) !== g) continue;
      const p = idealFn(l, 0);
      l.stepping = true; l.t = 0; l.dur = (o.gallop && l.kind === 'leg' && o.legDur) ? o.legDur() : dur;
      l.fx = l.px; l.fy = l.py;
      // 착지점을 속도만큼 앞으로 예측
      const lead = o.gallop ? (l.kind === 'arm' ? 1.1 : 0.5) : 0.9;
      l.tx = p.x + o.vx * l.dur * lead;
      l.ty = p.y + o.vy * l.dur * lead;
    }
    this.lastGroup = g;
  }
}
