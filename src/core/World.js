import { Particles } from '../fx/Particles.js';
import { drawParticle } from '../fx/effects.js';
import { Camera } from './Camera.js';
import { SpatialHash, faction } from '../ai/Steering.js';
import { Ape } from '../units/Ape.js';
import { Dummy } from '../units/Dummy.js';
import { Soldier } from '../units/Soldier.js';
import { Ballista } from '../units/Ballista.js';
import { Grenadier } from '../units/Grenadier.js';
import { Tanker } from '../units/Tanker.js';
import { Viking } from '../units/Viking.js';
import { Rhino } from '../units/Rhino.js';
import { Dragon } from '../units/Dragon.js';
import { Dog } from '../units/Dog.js';
import { Chicken, CHICK_MANY, drawChickShadows, drawChickRings } from '../units/Chicken.js';
import { Soulmage } from '../units/Soulmage.js';
import { Eagle } from '../units/Eagle.js';
import { Unit } from '../units/Unit.js';
import { Bullets } from './Bullets.js';
import { Bolts } from './Bolts.js';
import { Grenades } from './Grenades.js';
import { Souls } from './Souls.js';
import { liftStep, drawLifted, clearLift } from './Lift.js';
import { prepareWraiths, drawWraith } from '../fx/wraith.js';
import { DEFS } from '../units/defs.js';
import { burnTick, fireRush } from '../ai/Burn.js';
import { tr } from '../lang.js';

// 팀전: 0 = 파랑(왼쪽), 1 = 빨강(오른쪽)
export const TEAMS = [
  { name: tr('파랑팀'), color: '#4c6ef5', ground: '#e3e9ff' },
  { name: tr('빨강팀'), color: '#f03e3e', ground: '#ffe3e3' },
];

const NONE = [];
const byId = (a, b) => a.id - b.id;
const TYPES = { ape: Ape, dummy: Dummy, soldier: Soldier, tanker: Tanker, viking: Viking, rhino: Rhino, dog: Dog, chicken: Chicken, dragon: Dragon, ballista: Ballista, grenadier: Grenadier, soulmage: Soulmage, eagle: Eagle };

// 겹친 두 유닛을 질량에 따라 밀어냄 (World.resolveOverlap)
function pushApart(u, o) {
  if ((u.alt || 0) > 14 || (o.alt || 0) > 14) return;   // 공중에 뜬 유닛은 지상 유닛과 부딪히지 않음
  const base = (u.radius + o.radius) * 0.85;
  let rr = base, soft = false, fy = 1.6;
  if (u.type === o.type && u.def.personal) {
    // 닭끼리 간격: 평소엔 넉넉히(위아래도 거의 같은 거리), 싸우는 중엔 조금 좁게. 넘친 만큼은 프레임마다 조금씩 밀어서 스르륵 밀려나게
    const pr = u.def.personal * u.def.height * (u.target || o.target ? 0.7 : 1);
    if (pr > rr) { rr = pr; soft = true; fy = 1.2; }
  }
  const sx = u.type !== o.type ? Math.max(u.def.stretchX || 1, o.def.stretchX || 1) : 1;   // 몸이 긴 유닛(드래곤)은 가로로 길쭉한 타원으로 충돌
  const dx = (o.x - u.x) / sx, dy = (o.y - u.y) * fy;
  if (dx >= rr || dx <= -rr || dy >= rr || dy <= -rr) return;
  const d = Math.hypot(dx, dy);
  if (d >= rr) return;
  const nx = d > 0.001 ? dx / d : 1, ny = d > 0.001 ? dy / d : 0;
  let push = rr - d;
  if (soft) push = Math.min(push, Math.max(0, base - d) + 1.2);
  const mu = u.def.mass ?? 1, mo = o.def.mass ?? 1;
  let wu = mo / (mu + mo), wo = mu / (mu + mo);
  if (mu >= mo * 3) { wu = 0; wo = 1; } else if (mo >= mu * 3) { wu = 1; wo = 0; }   // 훨씬 무거운 쪽은 안 밀림 (닭 떼가 고릴라를 밀어내는 현상 방지)
  u.x -= nx * push * wu * sx; u.y -= (ny * push * wu) / fy;
  o.x += nx * push * wo * sx; o.y += (ny * push * wo) / fy;
}

const HP_SHOW = 1.6, HP_FADE = 0.4;   // 체력바 보이는 시간 / 사라지는 시간 (초)

export class World {
  constructor() {
    this.units = [];
    this.clock = 0;
    this.particles = new Particles();
    this.camera = new Camera();
    this.grid = new SpatialHash(64);
    this.bounds = { x0: 0, y0: 0, x1: 800, y1: 600 };
    this.sorted = [];
    this.bullets = new Bullets(this);
    this.bolts = new Bolts(this);
    this.grenades = new Grenades(this);
    this.souls = new Souls(this);   // 영혼 주술사: 날아가는 영혼·악령
    this.wraiths = [];
    this.midX = 400;          // 팀 경계선 (main에서 화면 가운데로 갱신)
    this.battle = false;      // 양팀 모두 살아있는 상태를 한 번이라도 거쳤는지
    this.groundA = 1;         // 팀 바닥색 투명도
    this.teamMode = false;    // false면 팀 없이 종류별 난전
    this.phase = 'fight';     // 팀전: 'prep'(배치 중, 시작 버튼 대기) → 'fight'
    this.autoStart = false;   // 개발 모드: 시작 버튼 없이 바로 전투
    this.time = 0;            // 전투 시간(초)
    this.byType = {};         // 이번 프레임 시작 때 살아있던 유닛, 종류별
  }
  ofType(t) { return this.byType[t] || NONE; }
  // 반경 r 안팎(격자 칸 단위)의 살아있는 유닛 목록, 원래 유닛 순서(id순)로. out 배열을 재사용
  near(x, y, r, out) {
    out.length = 0;
    this.grid.query(x, y, r, (o) => { out.push(o); });
    return out.sort(byId);
  }
  spawn(type, x, y, team = this.teamMode ? (x < this.midX ? 0 : 1) : null) {
    Unit.nextFacing = team == null ? 0 : team === 0 ? 1 : -1;
    const u = new TYPES[type](this, x, y);
    Unit.nextFacing = 0;
    u.team = team;
    this.faceTeam(u);
    this.units.push(u);
    return u;
  }
  // 배치: 들개는 한 번에 색 다른 3마리 (작은 삼각형 대형)
  place(type, x, y) {
    if (type !== 'dog' && type !== 'chicken') return [this.spawn(type, x, y)];
    const H = type === 'dog' ? 31 : 19, out = [];
    const slots = type === 'dog' ? [[0.5, 0], [-0.6, -0.55], [-0.6, 0.55]] : [[0, 0], [1.4, 0], [0.7, -1.2], [0.7, 1.2], [-0.7, -1.2], [-0.7, 1.2], [-1.4, 0]];
    const j = DEFS[type].personal ? 0.15 * H : 0;   // 닭: 살짝 흩뿌림 (겹친 닭은 resolveOverlap이 옆으로 밀어냄)
    for (const [dx, dy] of slots) {
      const px = x + dx * H + (Math.random() - 0.5) * 2 * j, py = Math.max(this.bounds.y0, Math.min(this.bounds.y1, y + dy * H + (Math.random() - 0.5) * 2 * j));
      out.push(this.spawn(type, px, py, this.teamMode ? (x < this.midX ? 0 : 1) : null));
    }
    return out;
  }
  // 팀전: 파랑은 오른쪽, 빨강은 왼쪽(상대 진영)을 바라봄
  faceTeam(u) {
    if (u.team == null) return;
    u.facing = u.team === 0 ? 1 : -1;
    if (u.heading !== undefined) u.heading = u.facing > 0 ? 0 : Math.PI;
  }
  // 팀전 on/off: 기존 유닛도 위치 기준으로 팀 재지정 (off면 팀 없음)
  setTeamMode(on) {
    this.teamMode = on; this.battle = false; this.time = 0;
    this.phase = on && !this.autoStart ? 'prep' : 'fight';
    // 방향이 바뀌는 유닛은 새로 만들어 자세를 새 방향에 맞춤 (배치 중엔 update가 없어 자세가 안 갱신됨)
    this.souls.clear();
    for (const u of this.units) if (u.heldBy || u.lifted > 0 || u.holding) clearLift(u);
    this.units = this.units.filter((u) => !u.wraith).map((u) => {
      const team = on ? (u.x < this.midX ? 0 : 1) : null;
      if (team == null || !u.alive || u.facing === (team === 0 ? 1 : -1)) { u.team = team; this.faceTeam(u); return u; }
      Unit.nextFacing = team === 0 ? 1 : -1;
      const n = new TYPES[u.type](this, u.x, u.y);
      Unit.nextFacing = 0;
      n.team = team; this.faceTeam(n);
      if (n.popT !== undefined) n.popT = 9;   // 팀 전환으로 다시 만든 유닛은 등장 연출 생략
      return n;
    });
  }
  start() { this.phase = 'fight'; this.time = 0; }
  get canStart() { return this.teamMode && this.phase === 'prep' && this.teamCount(0) > 0 && this.teamCount(1) > 0; }
  clear() { this.battle = false; this.time = 0; if (this.teamMode && !this.autoStart) this.phase = 'prep'; this.units.length = 0; this.particles.clear(); this.bullets.clear(); this.bolts.clear(); this.grenades.clear(); this.souls.clear(); }
  // 마릿수엔 악령을 넣지 않음 (주인 영혼 주술사가 죽으면 함께 사라지므로 승패는 본체로 판정)
  teamCount(team, type) { let n = 0; for (const u of this.units) if (u.team === team && u.alive && !u.wraith && (!type || u.type === type)) n++; return n; }
  count(type) { let n = 0; for (const u of this.units) if (u.type === type && u.alive && !u.wraith) n++; return n; }

  update(dt) {
    this.clock += dt;   // 항상 흐르는 시계 (체력바 표시 시간 등)
    // 살아있는 유닛 종류별 목록 (특정 종류만 찾는 AI가 전체 유닛을 돌지 않게)
    const bt = this.byType; for (const k in bt) bt[k].length = 0;
    let cn = 0;
    this.grid.setBounds(this.bounds);
    this.grid.clear();
    for (const u of this.units) {
      if (u.type === 'chicken' && !u.remove) cn++;
      if (!u.alive) continue;
      // 안전장치: 계산 오류로 위치가 NaN이 되면 직전 위치로 되돌림 (그대로 두면 예외로 게임 루프가 멈춤)
      if (!Number.isFinite(u.x) || !Number.isFinite(u.y) || !Number.isFinite(u.vx) || !Number.isFinite(u.vy)) {
        const b = this.bounds;
        u.x = Number.isFinite(u.prevX) ? u.prevX : (b.x0 + b.x1) / 2; u.y = Number.isFinite(u.prevY) ? u.prevY : (b.y0 + b.y1) / 2;
        u.vx = 0; u.vy = 0; u.kx = 0; u.ky = 0;
      }
      this.grid.insert(u);
      (bt[u.type] ||= []).push(u);
    }
    this.chickN = cn;   // 닭 수 (많으면 닭 그림을 캐시해서 찍음)
    const prep = this.teamMode && this.phase === 'prep';   // 배치 중엔 유닛이 움직이지 않음
    if (prep) this.resolveOverlap();   // 배치 중에도 겹친 유닛은 밀어서 벌림
    if (prep) for (const u of this.units) u.idleTick?.(dt);   // 배치 중에도 대기 동작·등장 연출은 움직임
    if (!prep) {
      for (const u of this.units) { if ((u.heldBy || u.lifted > 0 || u.liftRot) && liftStep(u, dt)) continue; if (u.wraith && this.souls.tick(u, dt)) continue; u.update(dt); if (u.burnT > 0 || u.heat > 0) burnTick(u, dt); if (u.alive && (u.burnT > 0 || u.fireScareT > this.clock)) fireRush(u); }
      this.resolveOverlap();
      this.bullets.update(dt);
      this.bolts.update(dt);
      this.grenades.update(dt);
      for (const u of this.units) if (!u.alive && !u.soulOut) { u.soulOut = true; this.souls.onDeath(u); }
      this.souls.update(dt);
    }
    this.particles.update(dt);
    this.camera.update(dt);
    // 양팀이 맞붙으면 전투 중, 한쪽이 전멸하면 그냥 평상시 상태
    const a = this.teamCount(0), b = this.teamCount(1);
    if (prep) this.battle = false;
    else if (a && b) { this.battle = true; this.time += dt; }
    else this.battle = false;   // 한쪽 전멸 → 승리 표시 없이 평상시 상태로
    if (!prep && !this.teamMode) { const ts = new Set(); for (const u of this.units) if (u.alive) ts.add(faction(u)); if (ts.size >= 2) this.time += dt; }
    const pre = !this.battle;   // 시작 전
    this.groundA += ((pre ? 1 : 0) - this.groundA) * Math.min(1, dt * 4);
    if (this.units.some((u) => u.remove)) this.units = this.units.filter((u) => !u.remove);
  }

  // 하드 충돌: 살아있는 유닛끼리 겹치지 않게 위치를 직접 밀어냄 (질량 큰 쪽이 덜 밀림)
  resolveOverlap() {
    const us = this.units, bd = this.bounds;
    let maxR = 0; for (const u of us) if (u.alive && u.radius > maxR) maxR = u.radius;
    for (let it = 0; it < 2; it++) {
      this.grid.clear();
      for (const u of us) if (u.alive) this.grid.insert(u);
      for (const u of us) {
        if (!u.alive) continue;
        const far = Math.max((u.radius + maxR) * 0.85 * 2.4, (u.def.personal || 0) * u.def.height), uid = u.id;   // 겹칠 수 있는 최대 거리만 검사
        // 격자를 직접 훑음 (닭 수백 마리일 때 가장 무거운 곳이라 함수 호출 없이). 같은 칸이어도 먼 유닛은 바로 넘김
        const g = this.grid, i0 = g.cx(u.x - far), i1 = g.cx(u.x + far), j0 = g.cy(u.y - far), j1 = g.cy(u.y + far);
        if (g.cols) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const cell = g.cells[j * g.cols + i];
          for (let n = 0; n < cell.length; n++) {
            const o = cell[n];
            if (o.id <= uid) continue;
            const ax = o.x - u.x, ay = o.y - u.y;
            if (ax > far || ax < -far || ay > far || ay < -far) continue;
            pushApart(u, o);
          }
        }
      }
    }
    for (const u of us) {
      u.x = Math.max(bd.x0, Math.min(bd.x1, u.x));
      u.y = Math.max(bd.y0, Math.min(bd.y1, u.y));
    }
  }

  // 가운데 점선 (팀 경계)
  drawMidLine(ctx) {
    const b = this.bounds;
    ctx.save();
    // 팀 영역 바닥: 아주 옅은 팀색
    // 시작 전에만 보이고 전투가 시작되면 서서히 사라짐
    if (this.groundA > 0.01) {
      ctx.globalAlpha = this.groundA * 0.45;
      ctx.fillStyle = TEAMS[0].ground; ctx.fillRect(this.midX - 1e4, -1e4, 1e4, 2e4);
      ctx.fillStyle = TEAMS[1].ground; ctx.fillRect(this.midX, -1e4, 1e4, 2e4);
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = 1.5; ctx.setLineDash([6, 8]);
    ctx.beginPath(); ctx.moveTo(this.midX, b.y0 - 60); ctx.lineTo(this.midX, b.y1 + 40); ctx.stroke();
    ctx.restore();
  }
  get manyChick() { return (this.chickN || 0) >= CHICK_MANY; }
  // 닭이 많으면 닭 링은 미리 그린 이미지로 찍음 (한 마리씩 선을 그리면 폰에서 느림)
  drawTeamRings(ctx, a) {
    const many = this.manyChick;
    for (const u of this.units) if (!many || u.type !== 'chicken') this.drawTeamRing(ctx, u, a);
    if (many) drawChickRings(ctx, this.units, a, TEAMS);
  }
  // 발밑 팀 링: 얇은 선 + 옅은 채움
  drawTeamRing(ctx, u, a) {
    if (u.team == null || !u.alive || u.heldBy) return;
    const { ox, oy } = u.interp(a);
    const r = u.def.ring ? u.def.ring * u.H : Math.max(u.radius * 1.25, 12), c = TEAMS[u.team].color;
    ctx.save();
    ctx.beginPath(); ctx.ellipse(u.x + ox, u.y + oy, r, r * 0.32, 0, 0, Math.PI * 2);
    ctx.globalAlpha = 0.14; ctx.fillStyle = c; ctx.fill();
    ctx.globalAlpha = 0.85; ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
  }

  // 빅유닛 체력바: 숫자 없는 얇은 바, 피격(회복) 후 HP_SHOW초 보였다가 사라짐
  drawHpBar(ctx, u, a) {
    const t = this.clock - u.hpShowAt;
    if (!u.alive || t > HP_SHOW + HP_FADE) { u.hpLag = u.hp; return; }
    const k = Math.max(0, Math.min(1, u.hp / u.maxHp));
    // 깎인 부분은 잠깐 남았다가 따라 줄어듦
    if (u.hpLag == null || u.hpLag < u.hp) u.hpLag = u.hp;
    if (t > 0.35) u.hpLag += (u.hp - u.hpLag) * 0.12;
    const lag = Math.max(k, Math.min(1, u.hpLag / u.maxHp));
    const { ox, oy } = u.interp(a);
    const H = u.def.height * u.variance.scale;
    const w = Math.max(30, H * (u.def.bigUnit.w ?? 0.7)), h = 4;
    const x = u.x + ox - w / 2, y = u.y + oy - H * u.def.bigUnit.y - (u.alt || 0);
    ctx.save();
    ctx.globalAlpha = (t < HP_SHOW ? 1 : 1 - (t - HP_SHOW) / HP_FADE) * u.alpha;
    ctx.fillStyle = 'rgba(30,30,36,0.55)'; ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = '#fff'; ctx.fillRect(x, y, w * lag, h);
    ctx.fillStyle = k > 0.5 ? '#5cc46a' : k > 0.25 ? '#e8b23a' : '#e0503c';
    ctx.fillRect(x, y, w * k, h);
    ctx.restore();
  }

  render(ctx, a, debug) {
    ctx.save();
    ctx.translate(this.camera.ox, this.camera.oy);
    const pool = this.particles.pool;
    if (this.teamMode) this.drawMidLine(ctx);
    for (const p of pool) if (p.on && p.layer === 'ground') drawParticle(ctx, p);
    const wr = this.wraiths; wr.length = 0;
    for (const u of this.units) if (u.wraith) wr.push(u); else if ((!this.manyChick || u.type !== 'chicken') && !u.heldBy) u.drawShadow(ctx, a);
    if (this.manyChick) drawChickShadows(ctx, this.units, a);
    if (wr.length) prepareWraiths(ctx, wr, a);
    this.drawTeamRings(ctx, a);
    // y 정렬: 아래쪽이 앞
    const s = this.sorted; s.length = 0;
    for (const u of this.units) { s.push(u); if (u.looseCart) s.push(u.looseCart); }   // 두고 내린 석궁은 제 위치 순서로 그림
    s.sort((p, q) => p.y - q.y);
    for (const u of s) {
      if (u.lifted > 0 || u.liftRot) drawLifted(ctx, u, a, () => (u.wraith ? drawWraith(ctx, u) : u.draw(ctx, a)));
      else if (u.wraith) { const up = u.drawAlt ? u.drawAlt(a) : 0; if (up) { ctx.save(); ctx.translate(0, -up); } drawWraith(ctx, u); if (up) ctx.restore(); }
      else u.draw(ctx, a);
    }
    if (debug) for (const u of this.units) u.drawDebug(ctx);
    this.bullets.draw(ctx);
    this.bolts.draw(ctx);
    this.grenades.draw(ctx);
    this.souls.draw(ctx, a);
    for (const p of pool) if (p.on && p.layer !== 'ground') drawParticle(ctx, p);
    for (const u of this.units) if (u.def.bigUnit && u.hpShowAt != null) this.drawHpBar(ctx, u, a);
    ctx.restore();
  }
}
