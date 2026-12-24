import { DEFS } from './defs.js';
import * as SFX from '../audio/Sfx.js';

let NEXT_ID = 1;
export function resetUnitIds() { NEXT_ID = 1; }   // 온라인 대전: 양쪽 유닛 번호를 똑같이 맞춤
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
    this.burnT = 0; this.char = 0; this.heat = 0; this.fireExp = 0;   // 불: 타는 남은 시간 / 그을림 0~1 / 열 게이지 (ai/Burn.js)
    this.remove = false;
    this.variance = {
      scale: rnd(0.95, 1.05),
      speed: rnd(0.92, 1.08),
      phase: Math.random() * Math.PI * 2,
      cooldown: rnd(0.9, 1.1),
    };
    this.time = this.variance.phase;
  }
  get airborne() { return !!this.heldBy || this.lifted > 0; }   // 낚아채여 하늘에 있음 (core/Lift.js). 근접 유닛이 다른 적을 먼저 노림
  get alive() { return this.state !== 'dying' && this.state !== 'dead'; }
  get radius() { return this._r ??= (this.def.radius ?? 0.3) * this.def.height * this.variance.scale; }   // 자주 불려서 한 번만 계산
  setState(s) { this.state = s; this.stateTime = 0; }
  // 기절: 'hit' 상태를 sec초 동안 유지 (각 유닛의 hit 종료 조건이 stunDur를 봄)
  stun(sec) {
    if (!this.alive || this.airborne) return;
    this.stunDur = Math.max(this.stunDur || 0, sec);
    this.setState('hit');
    this.target = null;
  }

  // 넉백은 질량에 반비례
  takeHit(dmg, dirx, diry, force, light = false) {
    if (!this.alive || (!light && this.lifted > 40)) return;   // 하늘로 끌려간 유닛엔 휘두르는 무기가 안 닿음
    const n = Math.hypot(dirx, diry) || 1;
    const k = force / (this.def.mass ?? 1);
    this.kx += (dirx / n) * k; this.ky += (diry / n) * k * 0.5;
    this.hp -= dmg;
    this.flash = 2;
    this.showHp();
    // light: 총알 같은 가벼운 피격 → 경직(onHit) 없이 onLightHit만
    if (light) this.onLightHit?.(dirx / n, diry / n, k); else this.onHit?.(dirx / n, diry / n, k);
    if (!this.blocked) (light ? SFX.bulletHit : SFX.hit)(this.x);
    if (this.hp <= 0) this.die(dirx / n, k);
  }
  // 악령은 쓰러지지 않고 흩어짐 (core/Souls.js)
  die(dx, k) { this.hp = 0; this.setState('dying'); if (!this.wraith) this.onDie?.(dx, k); }

  // 빅유닛 체력바: 체력이 바뀌면 잠깐 보임 (World.drawHpBar)
  showHp() { if (this.def.bigUnit) this.hpShowAt = this.world.clock; }

  integrate(dt) {
    this.x += (this.vx + this.kx) * dt;
    this.y += (this.vy + this.ky) * dt;
    const f = Math.exp(-7 * dt);
    this.kx *= f; this.ky *= f;
    const b = this.world.bounds;
    this.x = Math.max(b.x0, Math.min(b.x1, this.x));
    this.y = Math.max(b.y0, Math.min(b.y1, this.y));
  }
}
Unit.nextFacing = 0;
