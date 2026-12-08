import { Unit } from './Unit.js';
import { Spring } from '../anim/Spring.js';
import { lerp } from '../anim/Ease.js';
import * as FX from '../fx/effects.js';

const OUT = '#1a1a1a';
// 테스트용 허수아비: 움직이지 않고 맞기만 함. 사망 시 모자를 떨어뜨림
export class Dummy extends Unit {
  constructor(world, x, y) {
    super(world, 'dummy', x, y);
    this.H = this.def.height * this.variance.scale;
    this.wob = new Spring(2.6, 0.18);
    this.deathA = 0; this.deathV = 0; this.dir = 1; this.ghosted = false; this.hasHat = true;
  }
  update(dt) {
    this.prevX = this.x; this.prevY = this.y;
    if (this.freeze > 0) { this.freeze--; return; }
    if (this.flash > 0) this.flash--;
    this.time += dt; this.stateTime += dt;
    this.integrate(dt);
    this.wob.update(dt, 0, 0);
    if (this.state === 'dying') {
      const t = this.stateTime;
      this.deathV += (3 + 12 * Math.sin(this.deathA)) * dt;
      this.deathA += this.deathV * dt;
      if (this.deathA >= 1.5) { this.deathA = 1.5; this.deathV = this.deathV > 0.8 ? -this.deathV * 0.25 : 0; }
      if (!this.ghosted && t > 0.4) {
        this.ghosted = true;
        FX.ghost(this.world.particles, this.x + this.dir * 0.5 * this.H, this.y, 0.2 * this.H, this.def.hat, this.variance.scale);
      }
      if (t > 2.4) this.alpha = Math.max(0, 1 - (t - 2.4) / 0.8);
      if (t > 3.2) this.remove = true;
    }
  }
  onHit(dx, dy, k) {
    this.wob.impulse(dx * k * 0.025);
    FX.straw(this.world.particles, this.x, this.y, this.H * 0.6, 3);
    if (this.hp > 0) FX.stars(this.world.particles, this, this.H * 1.15);
  }
  onDie(dx, k) {
    this.dir = Math.sign(dx) || 1;
    this.deathV = 1.2 + k / 300;
    this.hasHat = false;
    const hx = this.x + this.dir * 0.1 * this.H;
    FX.hatProp(this.world.particles, hx, this.y, this.H * 1.0, this.dir * k * 0.35, this.def.hat);
    FX.straw(this.world.particles, this.x, this.y, this.H * 0.6, 8);
  }
  interp(a) {
    this.drawX = lerp(this.prevX, this.x, a); this.drawY = lerp(this.prevY, this.y, a);
    return { ox: this.drawX - this.x, oy: this.drawY - this.y };
  }
  drawShadow(ctx, a) {
    const { ox, oy } = this.interp(a);
    const lie = this.deathA / 1.5;
    ctx.globalAlpha = 0.16 * this.alpha; ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(this.x + ox + this.dir * lie * 0.45 * this.H, this.y + oy, (0.25 + lie * 0.3) * this.H, 0.08 * this.H, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.globalAlpha = 1;
  }
  draw(ctx, a) {
    const { ox, oy } = this.interp(a);
    const H = this.H, white = this.flash > 0;
    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.translate(this.x + ox, this.y + oy);
    ctx.rotate(this.wob.y * 0.02 + this.dir * this.deathA);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const pole = white ? '#fff' : '#8a6239';
    stick(ctx, 0, 0, 0, -0.95 * H, 0.07 * H, pole);
    stick(ctx, -0.34 * H, -0.6 * H, 0.34 * H, -0.6 * H, 0.06 * H, pole);
    // 셔츠
    ctx.beginPath();
    ctx.roundRect(-0.2 * H, -0.7 * H, 0.4 * H, 0.38 * H, 0.06 * H);
    ctx.fillStyle = white ? '#fff' : '#7aa0c8'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = OUT; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-0.08 * H, -0.48 * H); ctx.lineTo(0.08 * H, -0.42 * H); ctx.lineWidth = 2; ctx.stroke();
    // 짚 머리
    ctx.beginPath(); ctx.arc(0, -0.86 * H, 0.14 * H, 0, Math.PI * 2);
    ctx.fillStyle = white ? '#fff' : '#e8d38c'; ctx.fill(); ctx.lineWidth = 3; ctx.stroke();
    ctx.lineWidth = 2;
    for (const s of [-1, 1]) {
      const ex = s * 0.05 * H, ey = -0.88 * H, r = 0.022 * H;
      if (this.state === 'dying') {
        ctx.beginPath(); ctx.moveTo(ex - r, ey - r); ctx.lineTo(ex + r, ey + r); ctx.moveTo(ex + r, ey - r); ctx.lineTo(ex - r, ey + r); ctx.stroke();
      } else { ctx.fillStyle = OUT; ctx.beginPath(); ctx.arc(ex, ey, r * 0.8, 0, 7); ctx.fill(); }
    }
    ctx.beginPath(); ctx.moveTo(-0.05 * H, -0.8 * H); ctx.lineTo(0.05 * H, -0.8 * H); ctx.stroke();
    if (this.hasHat) FX.drawStrawHat(ctx, 0, -0.96 * H, H / 60, white ? '#fff' : this.def.hat);
    ctx.restore();
  }
  drawDebug(ctx) {
    ctx.fillStyle = '#333'; ctx.font = '10px system-ui';
    ctx.fillText(`${Math.ceil(this.hp)}`, this.x - 8, this.y + 14);
  }
}
function stick(ctx, ax, ay, bx, by, w, color) {
  ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by);
  ctx.strokeStyle = OUT; ctx.lineWidth = w + 6; ctx.stroke();
  ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke();
}
