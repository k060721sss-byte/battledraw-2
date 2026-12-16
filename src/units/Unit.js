import { DEFS } from './defs.js';
import * as SFX from '../audio/Sfx.js';
import * as FX from '../fx/effects.js';

let NEXT_ID = 1;
const rnd = (a, b) => a + Math.random() * (b - a);

// 공통: 위치·속도·넉백·체력·상태·개체 편차
export class Unit {
  constructor(world, type, x, y) {
    this.id = NEXT_ID++;
    this.world = world;
    this.type = type;
    this.def = DEFS[type];
    this.x = x; this.y = y; this.prevX = x; this.prevY = y;
    this.vx = 0; this.vy = 0;
    this.kx = 0; this.ky = 0;            // 넉백 속도(따로 감쇠)
    this.facing = Unit.nextFacing || (Math.random() < 0.5 ? -1 : 1);   // 팀 방향을 알면 처음부터 그 방향으로 (자세 계산이 방향에 묶여 있음)
    this.hp = this.maxHp = this.def.hp;
    this.state = 'idle';
    this.stateTime = 0;
    this.target = null;
    this.retarget = Math.random() * 0.3;
    this.freeze = 0;                    // 히트스톱 남은 프레임
    this.flash = 0;                     // 흰색 깜빡임 남은 프레임
    this.alpha = 1;
    this.remove = false;
    this.variance = {
      scale: rnd(0.95, 1.05),
      speed: rnd(0.92, 1.08),
      phase: Math.random() * Math.PI * 2,
      cooldown: rnd(0.9, 1.1),
    };
    this.time = this.variance.phase;
  }
  get alive() { return this.state !== 'dying' && this.state !== 'dead'; }
  get radius() { return (this.def.radius ?? 0.3) * this.def.height * this.variance.scale; }
  setState(s) { this.state = s; this.stateTime = 0; }
  // 기절: 'hit' 상태를 sec초 동안 유지 (각 유닛의 hit 종료 조건이 stunDur를 봄)
  stun(sec) {
    if (!this.alive) return;
    this.stunDur = Math.max(this.stunDur || 0, sec);
    this.setState('hit');
    this.target = null;
  }

  // 넉백은 질량에 반비례
  takeHit(dmg, dirx, diry, force, light = false) {
    if (!this.alive) return;
    const n = Math.hypot(dirx, diry) || 1;
    const k = force / (this.def.mass ?? 1);
    this.kx += (dirx / n) * k; this.ky += (diry / n) * k * 0.5;
    this.hp -= dmg;
    this.flash = 2;
    this.showHp();
    // light: 총알 같은 가벼운 피격 → 경직(onHit) 없이 onLightHit만
    if (light) this.onLightHit?.(dirx / n, diry / n, k); else this.onHit?.(dirx / n, diry / n, k);
    if (!this.blocked) (light ? SFX.bulletHit : SFX.hit)(this.x);
    if (this.hp <= 0) { this.hp = 0; this.setState('dying'); this.onDie?.(dirx / n, k); }
  }

  // 빅유닛 체력바: 체력이 바뀌면 잠깐 보임 (World.drawHpBar)
  showHp() { if (this.def.bigUnit) this.hpShowAt = this.world.clock; }

  // 공중으로 튕겨 오름 (코뿔소 돌진 등): 높이 airZ, 회전 airRot. 그림만 들어 올리고 위치는 넉백으로 이동
  launch(vz, spin, maxKnock = 700) {
    this.airVz = vz; this.airZ = this.airZ || 0.01; this.airSpin = spin; this.airRot = this.airRot || 0; this.airBounce = 1;
    const k = Math.hypot(this.kx, this.ky);
    if (k > maxKnock) { this.kx *= maxKnock / k; this.ky *= maxKnock / k; }
  }
  tickAir(dt) {
    if (this.airVz == null) { if (this.airRot) { this.airRot *= Math.exp(-18 * dt); if (Math.abs(this.airRot) < 0.01) this.airRot = 0; } return; }
    this.airVz -= AIR_G * dt; this.airZ += this.airVz * dt; this.airRot += this.airSpin * dt;
    if (this.airZ <= 0) {
      this.airZ = 0;
      if (this.airBounce-- > 0 && this.airVz < -250) {
        this.airVz *= -0.28; this.airSpin *= 0.35;
        FX.dust(this.world.particles, this.x, this.y, 5, 0.9);
      } else { this.airVz = null; this.airSpin = 0; this.airRot = Math.atan2(Math.sin(this.airRot), Math.cos(this.airRot)) * 0.5; }
    }
  }
  get airborne() { return this.airZ > 0; }

  integrate(dt) {
    this.x += (this.vx + this.kx) * dt;
    this.y += (this.vy + this.ky) * dt;
    const f = Math.exp((this.airZ > 0 ? -1.2 : -7) * dt);   // 공중에선 넉백이 거의 안 줄어듦
    this.kx *= f; this.ky *= f;
    const b = this.world.bounds;
    this.x = Math.max(b.x0, Math.min(b.x1, this.x));
    this.y = Math.max(b.y0, Math.min(b.y1, this.y));
  }
}
Unit.nextFacing = 0;
const AIR_G = 1500;   // 월드 px/s², 튕겨 오른 유닛 중력
