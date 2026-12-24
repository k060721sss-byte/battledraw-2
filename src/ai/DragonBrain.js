import { isFoe } from './Steering.js';
import { burnLeft, igniteK } from './Burn.js';
import { clamp } from '../anim/Ease.js';

// 드래곤의 판단 (units/Dragon.js가 씀). 전장 전체를 훑어 적마다 "지금 처리할 가치"를 매기고,
//  1) 어디로 날아갈지 (pickMission): 멀리서 나를 쏘는 무리, 다친 적 → 코앞의 근접 적을 두고도 날아감
//  2) 어디에 내려앉을지 (landSpot): 충격으로 많이 쓸어버릴 곳 / 힘센 근접 무리한테서 떨어진 곳
//  3) 불을 언제·어디에 뿜을지 (fan, aimBest): 많이 태울 수 있을 때만, 아직 안 탄 적부터 차례로
// 수치는 이 파일과 defs.dragon에만 있음. 거리 단위는 드래곤의 H
export const THINK = 0.2;            // 초, 다시 판단하는 간격
export const MOUTH_X = 1.65;         // 몸 중심에서 입까지 앞쪽 거리 (불 뿜는 자세)
const YK = 1.4;                      // 위아래 거리 보정
const MAX_SLOPE = 0.85;              // 불을 비스듬히 뿜을 수 있는 최대 기울기

// 처리할 가치: 드래곤에게 주는 피해와 잡기 쉬운 정도를 함께 본 값 (솔져 2 기준)
const WORTH = { soldier: 2, grenadier: 2.6, ballista: 8, soulmage: 4, ape: 5, rhino: 5, viking: 3, dog: 1.2, tanker: 0.8, chicken: 0.25, eagle: 2, dragon: 8 };
// 코앞에 있을 때의 위험 (근접 피해). 둘러싸였는지·어디에 내려앉을지 볼 때 씀
const DANGER = { ape: 5, rhino: 4.5, viking: 3, dog: 1.5, dragon: 5, tanker: 0.7, chicken: 0.2, eagle: 0.8 };
export const danger = (o) => (o.airborne || o.burnT > 0 && o.fleeing ? 0 : DANGER[o.type] ?? 0.3);

// 붙은 불만으로도 곧 쓰러질 적 → 더 건드릴 필요 없음
export const doomed = (o) => o.burnT > 0 && o.hp <= burnLeft(o) * 0.92;
export const wounded = (o) => o.hp < o.maxHp * 0.45 && !doomed(o);
const shooter = (o) => !!o.def.ranged;

function worth(u, o) {
  const w = WORTH[o.type] ?? 2;
  if (doomed(o)) return w * 0.06;
  let k = 1 + 0.7 * (1 - o.hp / o.maxHp);
  if (wounded(o)) k *= 1.5;                      // 아픈 놈은 놓치지 않고 마무리
  if (o.target === u) k *= shooter(o) ? 1.7 : 1.35;   // 나를 노리는 적 먼저 (멀리서 쏘는 적은 아무도 안 말리니 더)
  else if (o.fleeing && !wounded(o)) k *= 0.7;
  if (o.burnT > 0) k *= 0.6;                     // 이미 타는 중 (겁먹고 도망다님)
  if (o.wraith) k *= 0.5;                        // 악령은 때가 되면 사라짐
  if (o.riseT > 0) k *= 0.3;
  return w * k;
}

// 적 목록과 가치 (판단할 때마다 한 번)
export function scan(u) {
  const B = (u.brain ||= { list: [], v: [], m: [], cells: new Map() });
  B.list.length = B.v.length = B.m.length = 0; B.cells.clear();
  const cs = 2.2 * u.H;
  for (const o of u.world.units) {
    if (o === u || !o.alive || !isFoe(u, o)) continue;
    const v = worth(u, o);
    // 날아가서 칠 가치(m): 내게 달려드는 근접 적은 가만있어도 오니 낮게 → 멀리서 쏘는 적·달아난 다친 적이 먼저
    const m = !shooter(o) && o.target === u && !o.fleeing && gap(u, o) < 9 * u.H ? v * 0.28 : v;
    B.list.push(o); B.v.push(v); B.m.push(m);
    if (o.airborne) continue;                    // 하늘의 적은 쫓아다니지 않음
    const k = Math.floor(o.x / cs) * 4096 + Math.floor((o.y * YK) / cs);
    B.cells.set(k, (B.cells.get(k) || 0) + m);
  }
  return B;
}
const cellSum = (u, x, y) => {
  const cs = 2.2 * u.H, cx = Math.floor(x / cs), cy = Math.floor((y * YK) / cs), C = u.brain.cells; let n = 0;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) n += C.get((cx + a) * 4096 + cy + b) || 0;
  return n;
};
export const gap = (u, o) => Math.hypot(o.x - u.x, (o.y - u.y) * YK);

// 날아갈 곳: 떨어져 있는 적 무리 가운데 가장 가치가 큰 곳. min ×H보다 가까운 적은 빼고 봄
//  반환 { o: 중심이 된 적, x, y: 무리 한가운데, v: 가치 합, shoot: 그중 나를 쏘고 있는 적, hurt: 다친 적 }
export function pickMission(u, min, keep = null, stick = 1.35) {
  const B = u.brain, H = u.H; let best = null, bs = 0;
  const pals = u.world.ofType('dragon');
  for (let i = 0; i < B.list.length; i++) {
    const o = B.list[i]; if (o.airborne) continue;
    const g = gap(u, o) / H; if (g < min) continue;
    let s = (cellSum(u, o.x, o.y) + B.m[i] * 0.8) / (1 + g / 24);
    if (o === keep) s *= stick;                   // 한 번 정한 목표는 웬만하면 바꾸지 않음
    for (const p of pals) if (p !== u && p.alive && !isFoe(u, p) && p.goal && Math.hypot(p.goal.x - o.x, p.goal.y - o.y) < 4 * H) s *= 0.5;   // 다른 드래곤이 맡은 무리는 양보
    if (s > bs) { bs = s; best = o; }
  }
  return best && group(u, best);
}
export function group(u, a) {
  const B = u.brain, R = 2.6 * u.H; let x = 0, y = 0, n = 0, v = 0, shoot = 0, hurt = 0;
  for (let i = 0; i < B.list.length; i++) {
    const o = B.list[i]; if (o.airborne || Math.hypot(o.x - a.x, (o.y - a.y) * YK) > R) continue;
    const w = B.m[i]; x += o.x * w; y += o.y * w; n += w; v += w;
    if (shooter(o) && o.target === u) shoot += w;
    if (wounded(o) && (shooter(o) || o.fleeing || o.target !== u)) hurt += w;
  }
  return n > 0 ? { o: a, x: x / n, y: y / n, v, shoot, hurt } : { o: a, x: a.x, y: a.y, v: 0, shoot: 0, hurt: 0 };
}
// 반경 r(×H) 안의 가치 합 / 위험 합 / 적 수
export function around(u, x, y, r) {
  const B = u.brain, R = r * u.H; let v = 0, d = 0, n = 0;
  for (let i = 0; i < B.list.length; i++) {
    const o = B.list[i]; if (!o.alive || Math.hypot(o.x - x, (o.y - y) * YK) > R + o.radius) continue;
    if (!o.airborne) { v += B.v[i]; n++; } d += danger(o);
  }
  return { v, d, n };
}

// ---- 불 ----
// 불이 그 적에게 얼마나 통하는지. f = 불이 날아가는 쪽
function fireK(o, f) {
  if (o.shieldOn) return o.facing * f < 0 ? 0.45 : 1;    // 방패로 막는 방패병 (방패만 달궈짐. 뒤에서 쏘면 그대로 탐)
  if (o.type === 'dragon') return 0.3;
  return o.airborne ? 0.6 : 1;
}
const FL = [];
// (x, y)에서 f쪽으로 뿜으면 닿는 적들을 FL에 담음: s = 기울기, w = 불줄기가 그 거리에서 덮는 기울기 폭, k = 가치
function collect(u, x, y, f, lead) {
  const B = u.brain, H = u.H, far = u.def.fireMax * H; FL.length = 0;
  let wall = null;
  for (let i = 0; i < B.list.length; i++) {
    const o = B.list[i]; if (!o.alive) continue;
    const px = o.x + (o.vx + o.kx) * lead, py = o.y + (o.vy + o.ky) * lead;
    const ax = (px - x) * f - MOUTH_X * H; if (ax < 0.15 * H || ax > far - MOUTH_X * H) continue;
    const L = Math.max(0.9 * H, ax), s = (py - y) / L; if (s > MAX_SLOPE || s < -MAX_SLOPE) continue;
    const run = Math.max(-(o.vx - u.vx) * f, o.target === u && !shooter(o) && !o.fleeing && (o.burnT || 0) <= 0 && !o.airborne ? (o.def.runSpeed || o.def.speed || 0) * 0.8 : 0), stay = run > 40 && !o.airborne ? clamp(ax / run - 0.1, 0.08, 1) : 1;   // 달려들어 곧 불줄기 안쪽(입 밑)으로 파고들 적은 태울 수 있는 시간만큼만 침
    const e = { o, s, w: (0.42 * H + o.radius * 0.7) / L, k: B.v[i] * fireK(o, f) * stay, ax };
    FL.push(e);
    if (o.shieldOn && o.facing * f < 0) (wall ||= []).push(e);
  }
  if (wall) for (const e of FL) for (const t of wall) if (e !== t && e.ax > t.ax && Math.abs(e.s - t.s) < t.w * 0.8) { e.k *= 0.25; break; }   // 방패병 뒤에 숨은 적
  return FL;
}
// 한 번 뿜어서 태울 수 있는 가치 (불줄기를 lanes곳에 차례로 겨눈다고 봄). s = 가장 좋은 첫 방향
export function fan(u, x, y, f, lanes, lead = 0.5) {
  const E = collect(u, x, y, f, lead); let v = 0, s0 = 0, o0 = null, n = 0;
  for (let l = 0, c = 1; l < lanes; l++, c *= 0.85) {
    let bv = 0, be = null; const st = Math.max(1, Math.floor(E.length / 14));
    for (let i = 0; i < E.length; i += st) {
      const a = E[i]; if (a.k <= 0) continue; let q = 0;
      for (const e of E) if (e.k > 0 && Math.abs(e.s - a.s) < e.w) q += e.k;
      if (q > bv) { bv = q; be = a; }
    }
    if (!be) break;
    v += bv * c; if (!l) { s0 = be.s; o0 = be.o; }
    for (const e of E) if (e.k > 0 && Math.abs(e.s - be.s) < e.w) { e.k = 0; n++; }
  }
  return { v, s: s0, o: o0, n, f };
}
// 무리 g를 태우러 갈 자리: 왼쪽·오른쪽 중 불이 더 많이 통하는 쪽 (방패병은 등 쪽, 벽 밖은 제외)
export function fireSide(u, g, r) {
  const b = u.world.bounds, H = u.H; let best = Math.sign(u.x - g.x) || -u.facing, bs = -1;
  for (const s of [best, -best]) {
    const x = clamp(g.x + s * r * H, b.x0, b.x1); if (Math.abs(x - g.x) < 2.7 * H) continue;
    const v = fan(u, x, g.y, -s, 2, 0.2).v / (1 + Math.abs(x - u.x) / (9 * H)) + 0.01;
    if (v > bs * 1.1) { bs = v; best = s; }
  }
  return best;
}
// 뿜는 동안 지금 겨눌 적: 아직 안 타는 적을 불붙을 때까지 지지고, 다 붙으면 다음 적으로
//  반환 { o, v, near, far }: near~far = 같은 줄에 선 적들의 거리 (앞뒤로 훑음)
export function aimBest(u, cur, slope) {
  const f = u.facing, E = collect(u, u.x, u.y, f, 0.3); let best = null, bs = 0;
  for (const e of E) {
    const o = e.o, ig = o.shieldOn ? o.heat * 2 : igniteK(o);   // 방패병은 방패가 얼마나 달궈졌는지로 (놓칠 때까지 한 명씩)
    e.k *= o.burnT > 0 ? 0.55 : 1 + 0.9 * ig;    // 거의 다 붙은 적은 마저 붙임
  }
  for (const a of E) {
    let q = 0; for (const e of E) if (Math.abs(e.s - a.s) < e.w) q += e.k;
    q = (q + a.k * 0.5) * (a.o === cur ? 1.3 : 1) / (1 + 0.8 * Math.abs(a.s - slope));
    if (q > bs) { bs = q; best = a; }
  }
  if (!best) return null;
  let near = best.ax, far = best.ax;
  for (const e of E) if (Math.abs(e.s - best.s) < e.w * 0.8 && e.k > 0.3 * best.k) { near = Math.min(near, e.ax); far = Math.max(far, e.ax); }
  return { o: best.o, v: bs, near, far };
}

// ---- 내려앉을 곳 ----
// 충격(반경 land.r)으로 쓸어버릴 가치가 크고, 힘센 근접 적이 적은 곳. reach = 남은 비행으로 갈 수 있는 거리(px)
export function landSpot(u, reach) {
  const B = u.brain, H = u.H, b = u.world.bounds, L = u.def.land, fear = u.hp < u.maxHp * 0.35 ? 1 : 0.55;
  let best = null, bs = -1e9;
  const score = (x, y) => {
    let q = 0, D = 0;
    for (let i = 0; i < B.list.length; i++) {
      const o = B.list[i]; if (!o.alive || o.airborne) continue;
      const g = Math.hypot(o.x - x, (o.y - y) * 1.6);
      if (g < L.r * H) q += B.v[i] * (0.35 + 0.65 * Math.min(1, L.damage * 0.75 / Math.max(1, o.hp)));
      if (g < 3.2 * H) D += danger(o) * (o.type === 'ape' || o.type === 'rhino' ? 1.2 : 0.7);
    }
    q -= D * fear + D * D * fear / 50;             // 근접 적이 떼로 몰려 있으면 그 한가운데로는 안 내려감
    return q - Math.hypot(x - u.x, y - u.y) / H * 0.12;
  };
  const st = Math.max(1, Math.floor(B.list.length / 24));
  for (let i = 0; i < B.list.length; i += st) {
    const o = B.list[i]; if (o.airborne || Math.hypot(o.x - u.x, o.y - u.y) > reach) continue;
    const q = score(o.x, o.y); if (q > bs) { bs = q; best = o; }
  }
  if (best && bs > 0.4) return { x: best.x, y: best.y, o: best, v: bs };
  // 덮칠 만한 곳이 없으면: 근접 적한테서 떨어져, 다음 불을 뿜기 좋은 자리
  let sx = u.x, sy = u.y; bs = -1e9;
  for (let i = 0; i < 9; i++) {
    const a = i * Math.PI / 4, r = i === 8 ? 0 : Math.min(reach, 3.6 * H);
    const x = u.x + Math.cos(a) * r, y = u.y + Math.sin(a) * r * 0.7;
    if (x < b.x0 + H || x > b.x1 - H || y < b.y0 + 20 || y > b.y1 - 20) continue;
    let q = i === 8 ? 0.3 : 0;
    if (u.goal) q += (Math.hypot(u.goal.x - u.x, u.goal.y - u.y) - Math.hypot(u.goal.x - x, u.goal.y - y)) / H * 0.25;   // 날아가던 쪽으로 조금이라도 더
    for (const o of B.list) { if (!o.alive) continue; const g = Math.hypot(o.x - x, (o.y - y) * YK) / H; q -= danger(o) / (0.6 + g * g * 0.25); }
    if (q > bs) { bs = q; sx = x; sy = y; }
  }
  return { x: clamp(sx, b.x0, b.x1), y: clamp(sy, b.y0, b.y1), o: null, v: bs };
}

// 코뿔소가 나를 받으러 달려오는 중이면 닿기까지 남은 시간 (없으면 Infinity)
export function chargeEta(u) {
  let best = Infinity;
  for (const o of u.world.ofType('rhino')) {
    if (!o.alive || o.state !== 'charge' || !isFoe(u, o)) continue;
    const dx = u.x - o.x, dy = u.y - o.y, sp = Math.hypot(o.vx, o.vy); if (sp < 60) continue;
    const al = (dx * o.vx + dy * o.vy) / sp, lat = Math.abs(dx * o.vy - dy * o.vx) / sp;
    if (al > 0 && lat < 1.2 * u.H) best = Math.min(best, Math.max(0, al - 1.6 * u.H) / sp);
  }
  return best;
}
