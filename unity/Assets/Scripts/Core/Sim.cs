// proto3d/src/sim.js: 전투 규칙. 수치를 바꿀 땐 웹판과 같이 바꿔야 비교가 공정함.
using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using static Wiw.M;
namespace Wiw {
  public class Def { public float hp, walk, run, acc, r, mass; }
  public class Unit {
    public int id; public bool ape, alive = true, rag, flee, running, did, hat = true, asleep, gone, missile, hasLast, frozen, dropped; public Def d;
    public float x, z, yaw, vx, vz, kx, kz, hp, max, scale, ph, mv, gal, time, lean, leanV, bob, bobV, look, flash, shade, actT, hand = 1, cool, scan, getup, aim, pan, recoil, pump, fear, limit, sp, intro, hpT, dead, rangeK, trT, sx, sz, wx, wz, wy, shot, ragT, still, landed, rdt, lx, ly, lz, rage, hit, dvx, dvy, dvz;
    public bool hasWy, pin; public int load, row = -1, hrow = -1, grow = -1; public Act act; public Unit target, prey, held, thrown; public float[] J = new float[39], JP = new float[39]; public Ex ex;
  }
  public struct Bullet { public float x, y, z, dx, dy, dz, ox, oy, oz, life; public Unit t; public bool hit, past; }
  public interface IFx { void Step(Unit u); void Roar(Unit u); void Slam(float x, float z); void Bash(Unit o, float k); void Gun(float x, float y, float z, float dx, float dz); void Spark(float x, float y, float z); void Puff(float x, float y, float z, float s, int n); void Land(Unit u, float h); void Die(Unit u); }

  public class Sim {
    public static readonly Def APE = new() { hp = 230, walk = 3.2f, run = 7.6f, acc = 9, r = .95f, mass = 3 }, MAN = new() { hp = 60, walk = 1.9f, run = 4.1f, acc = 11, r = .36f, mass = 1 };
    const float RUND = 6, RANGE = 17, DMG = 7, ACC = .8f, WIND = .35f, RECOV = .53f, COOL = .7f, BULLET = 48, CELL = 2.5f; public const float B = 74;
    public List<Unit> units = new(); public List<Bullet> bullets = new(); public float t; public bool on, dirty; public string winner; public int nApe, nMan;
    readonly List<Unit>[] grid = new List<Unit>[128 * 128]; readonly List<List<Unit>> used = new(); readonly List<Unit> buf = new(), rags = new(); readonly IFx fx; public Random rng; int nid = 1, tick;
    public Sim(IFx f, int seed = 0) { fx = f; rng = seed == 0 ? new Random() : new Random(seed); }
    public float Rnd(float a, float b) => a + (float)rng.NextDouble() * (b - a);
    public void Clear() { units.Clear(); bullets.Clear(); t = 0; on = false; winner = null; nApe = nMan = 0; Rebuild(); }
    public Unit Add(bool ape, float x, float z, float yaw) {
      var d = ape ? APE : MAN; var u = new Unit { id = nid++, ape = ape, d = d, x = x, z = z, yaw = yaw, hp = d.hp, max = d.hp, scale = Rnd(.93f, 1.08f) * (ape ? 1.06f : 1), ph = Rnd(0, 1), time = Rnd(0, 9), shade = Rnd(.93f, 1.07f), cool = Rnd(0, .8f), scan = Rnd(0, .3f), limit = Rnd(0, 1) < .1f ? 1e9f : Rnd(45, 85), sp = Rnd(.92f, 1.1f), intro = ape && Rnd(0, 1) < .35f ? Rnd(0, .4f) : -1, rangeK = Rnd(.88f, 1.08f) };
      units.Add(u); if (ape) nApe++; else nMan++; Span<float> g = stackalloc float[6]; Pose.Animate(u, u.J, out u.ex, g); return u;
    }
    static int Cell(float v) => (int)MathF.Floor(v / CELL);
    // 결과를 buf에 담아 돌려줌 (안에서 또 부르면 덮어쓰므로 필요한 곳은 배열로 복사)
    List<Unit> Near(float x, float z, float r) {
      buf.Clear(); int a = Cell(x - r), b = Cell(x + r), c = Cell(z - r), d = Cell(z + r);
      for (int i = a; i <= b; i++) for (int j = c; j <= d; j++) { var l = grid[(i & 127) * 128 + (j & 127)]; if (l != null) buf.AddRange(l); } return buf;
    }
    void Rebuild() { foreach (var l in used) l.Clear(); used.Clear(); foreach (var u in units) if (u.alive && !u.rag) { int k = (Cell(u.x) & 127) * 128 + (Cell(u.z) & 127); var l = grid[k] ??= new(); if (l.Count == 0) used.Add(l); l.Add(u); } }
    void Find(Unit u) {
      Unit best = null; float bd = 1e9f;
      foreach (var o in units) if (o.alive && o.ape != u.ape && o.held == null) { float d = Hyp(o.x - u.x, o.z - u.z); if (u.ape) d += o.load * 2.5f + (o.rag ? 5 : 0); if (d < bd) { bd = d; best = o; } }
      if (u.target != null) u.target.load--; if (best != null) best.load++; u.target = best;
    }
    public void Step(float dt) {
      t += dt; tick++; Rebuild();
      // 여러 코어로: 서로 안 겹치게 밀기, 날아가는 몸 물리
      Parallel.For(0, units.Count, i => { var u = units[i]; if (u.asleep || u.rag || ((tick + u.id) & 1) != 0 && on) return; Separate(u); });
      rags.Clear(); foreach (var u in units) if (u.rag && !u.asleep) { rags.Add(u); if (u.held != null && (!u.held.alive || u.held.rag)) u.held = null; u.pin = u.held != null; }
      Parallel.For(0, rags.Count, i => { var u = rags[i]; float a = 0, b = 0, c = 0; if (u.pin) { int h = (J.WA + (u.held.hand > 0 ? 0 : 1)) * 3; a = u.held.J[h]; b = u.held.J[h + 1]; c = u.held.J[h + 2]; } u.hit = Ragdoll.Step(u, dt, u.pin, a, b, c); });
      foreach (var u in rags) { u.time += dt; Cool(u, dt); Rag(u, dt); }
      for (int i = 0; i < units.Count; i++) { var u = units[i]; if (u.asleep) u.dead += dt; else if (!u.rag) One(u, dt); }
      Shots(dt);
      if (on && winner == null && (nApe == 0 || nMan == 0)) { winner = nApe > 0 ? "고릴라 승리" : nMan > 0 ? "솔져 승리" : "무승부"; foreach (var u in units) if (u.ape && u.alive && !u.rag) Begin(u, Act.Roar); }
      if (dirty) { units.RemoveAll(u => u.gone); dirty = false; }
    }
    void Separate(Unit u) {
      float sx = 0, sz = 0, r = u.d.r + .95f; int a = Cell(u.x - r), b = Cell(u.x + r), c = Cell(u.z - r), e = Cell(u.z + r);
      for (int i = a; i <= b; i++) for (int j = c; j <= e; j++) { var l = grid[(i & 127) * 128 + (j & 127)]; if (l == null) continue; for (int k = 0; k < l.Count; k++) { var o = l[k]; if (o == u) continue; float dx = u.x - o.x, dz = u.z - o.z, q = u.d.r + o.d.r, d2 = dx * dx + dz * dz; if (d2 < q * q) { float d = MathF.Max(MathF.Sqrt(d2), .01f), f = (q - d) / q * (o.d.mass / u.d.mass); sx += dx / d * f; sz += dz / d * f; } } }
      u.sx = sx; u.sz = sz;
    }
    static void Cool(Unit u, float dt) { u.flash = MathF.Max(0, u.flash - dt * 9); u.hpT -= dt; u.trT -= dt; }
    void One(Unit u, float dt) {
      u.time += dt; Cool(u, dt); u.leanV += (-u.lean * 160 - u.leanV * 14) * dt; u.lean += u.leanV * dt; u.bobV += (-u.bob * 260 - u.bobV * 18) * dt; u.bob += u.bobV * dt; if (u.getup > 0) u.getup -= dt * 1.7f;
      u.wx = u.wz = 0; u.hasWy = false;
      if (on) { u.cool -= dt; u.scan -= dt; if (u.scan <= 0 || u.target is { alive: false }) { u.scan = u.ape ? .3f : .5f; Find(u); } if (u.getup <= .3f) { if (u.ape) Ape(u, dt); else Man(u, dt); } }
      u.wx += u.sx * 6; u.wz += u.sz * 6; float ex = u.wx - u.vx, ez = u.wz - u.vz, l = Hyp(ex, ez), a = u.d.acc * (u.act != Act.None ? 1.4f : 1) * dt;
      if (l <= a) { u.vx = u.wx; u.vz = u.wz; } else { u.vx += ex / l * a; u.vz += ez / l * a; }
      float f = MathF.Exp(-6 * dt); u.kx *= f; u.kz *= f; u.x = Clamp(u.x + (u.vx + u.kx) * dt, -B, B); u.z = Clamp(u.z + (u.vz + u.kz) * dt, -B, B);
      float sp = Hyp(u.vx, u.vz), want = u.hasWy ? u.wy : sp > .4f ? MathF.Atan2(u.vx, u.vz) : u.yaw, dy = want - u.yaw; dy -= MathF.Round(dy / (MathF.PI * 2)) * MathF.PI * 2; u.yaw += Clamp(dy, -1, 1) * MathF.Min(1, dt * (u.ape ? 7 : 10));
      float gal = u.ape ? (u.running && sp > 3.6f && u.act == Act.None ? 1 : 0) : Clamp((sp - 2.2f) / 1.2f, 0, 1); u.gal += Clamp(gal - u.gal, -dt * 5, dt * 5); u.mv += (Clamp(sp / (u.d.walk * .6f), 0, 1) - u.mv) * MathF.Min(1, dt * 10);
      float p0 = u.ph; u.ph += sp * dt / ((u.ape ? Lerp(1.9f, 4, u.gal) : Lerp(1.35f, 2.5f, u.gal)) * u.scale); if (u.ape && u.gal > .7f && MathF.Floor(u.ph) != MathF.Floor(p0)) { u.bobV -= .9f; fx.Step(u); }
      if (u.act != Act.None) Acting(u, dt);
    }
    void Begin(Unit u, Act k) { u.act = k; u.actT = 0; u.did = false; u.hand = Rnd(0, 1) < .5f ? 1 : -1; }
    void Ape(Unit u, float dt) {
      var q = u.target; if (q == null) { u.running = false; return; } if (u.intro >= 0) { u.intro -= dt; if (u.intro < 0) { Begin(u, Act.Roar); fx.Roar(u); } return; }
      float dx = q.x - u.x, dz = q.z - u.z, d = MathF.Max(Hyp(dx, dz), .01f); dx /= d; dz /= d;
      if (u.act != Act.None) { if (u.act != Act.Roar) { u.wy = MathF.Atan2(dx, dz); u.hasWy = true; if (u.actT < Pose.T[(int)u.act][0] && d > 1.7f) { float s0 = MathF.Min(u.d.run, 3 + Hyp(q.vx, q.vz) * 1.3f); u.wx = dx * s0; u.wz = dz * s0; } } return; }
      if (d > RUND || q.flee) u.running = true; float v = Hyp(u.vx, u.vz);
      if (d < 2.1f * u.scale + v * .16f && u.cool <= 0 && !q.rag) {
        int c = 0; foreach (var o in Near(u.x + dx * 1.7f, u.z + dz * 1.7f, 1.8f)) if (!o.ape && Hyp(o.x - u.x - dx * 1.7f, o.z - u.z - dz * 1.7f) < 1.8f) c++;
        float k = Rnd(0, 1); Begin(u, c > 2 ? (k < .5f ? Act.Slam : Act.Swipe) : k < .34f ? Act.Grab : k < .7f ? Act.Swipe : Act.Slam); u.wy = MathF.Atan2(dx, dz); u.hasWy = true; u.running = false; return;
      }
      float s = (u.running ? u.d.run : u.d.walk) * u.sp; if (d > 1.4f) { u.wx = dx * s; u.wz = dz * s; } else { u.wy = MathF.Atan2(dx, dz); u.hasWy = true; }
      if (u.gal > .6f && v > 5) foreach (var o in Near(u.x + dx * .7f, u.z + dz * .7f, 1.3f).ToArray()) if (!o.ape && !o.rag && o.trT <= 0 && Hyp(o.x - u.x - dx * .7f, o.z - u.z - dz * .7f) < 1.15f) {
        o.trT = 1; float sd = (o.x - u.x) * dz - (o.z - u.z) * dx < 0 ? -1 : 1; Hurt(o, 26, u.vx * .9f + dz * sd * 3.5f, Rnd(4, 6.5f), u.vz * .9f - dx * sd * 3.5f, u, true); fx.Bash(o, .6f); u.vx *= .93f; u.vz *= .93f; }
    }
    void Acting(Unit u, float dt) {
      var T = Pose.T[(int)u.act]; float a = T[0], b = T[1], c = T[2]; u.actT += dt; float q = u.actT, fX = MathF.Sin(u.yaw), fZ = MathF.Cos(u.yaw), rage = u.rage > t ? 1.3f : 1;
      if (u.act == Act.Slam && !u.did && q >= a + b) {
        u.did = true; float x = u.x + fX * 1.6f * u.scale, z = u.z + fZ * 1.6f * u.scale; u.bobV -= 2; fx.Slam(x, z);
        foreach (var o in Near(x, z, 3.6f).ToArray()) { if (o.ape) continue; float dx = o.x - x, dz = o.z - z, d = MathF.Max(Hyp(dx, dz), .1f); if (d > 3.4f) continue;
          if (d < 1.8f) { float k = 1 - d / 2.4f, p = Lerp(3, 7.5f, k); Hurt(o, Lerp(38, 85, k) * rage, dx / d * p + fX * 2, Rnd(7, 10.5f) * Lerp(.7f, 1, k), dz / d * p + fZ * 2, u, true); } else { o.kx += dx / d * 5; o.kz += dz / d * 5; o.leanV -= 3; Scare(o, 22); } }
      } else if (u.act == Act.Swipe && !u.did && q >= a + b * .5f) {
        u.did = true; int n = 0; float s = -u.hand;
        foreach (var o in Near(u.x + fX, u.z + fZ, 2.6f).ToArray()) { if (o.ape) continue; float dx = o.x - u.x, dz = o.z - u.z; if (Hyp(dx, dz) > 2.7f * u.scale || dx * fX + dz * fZ < -.3f) continue; float p = Rnd(9, 14); Hurt(o, 46 * rage, fZ * s * p + fX * 5, Rnd(4, 7.5f), -fX * s * p + fZ * 5, u, true, .9f); if (n++ == 0) fx.Bash(o, 1); }
      } else if (u.act == Act.Grab) {
        if (!u.did && q >= a) { u.did = true; var o = u.target; if (o != null && o.alive && !o.rag && Hyp(o.x - u.x, o.z - u.z) < 2.6f * u.scale) { u.prey = o; o.held = u; Down(o); Ragdoll.Start(o, rng, 0, 1, 0, 0); fx.Bash(o, .5f); } else { u.act = Act.Swipe; u.actT = 0; u.did = false; } }
        if (u.prey != null && q >= a + b * .8f) {
          var o = u.prey; float x = u.x + fX * 9, z = u.z + fZ * 9, ax = fX, az = fZ, bd = 1e9f;
          for (int i = 0; i < 24; i++) { var e = units[rng.Next(units.Count)]; if (!e.alive || e.ape || e.rag) continue; float d = Hyp(e.x - x, e.z - z), dd = Hyp(e.x - u.x, e.z - u.z); if (d < bd && dd > 4 && (e.x - u.x) * fX + (e.z - u.z) * fZ > .6f * dd) { bd = d; ax = (e.x - u.x) / dd; az = (e.z - u.z) / dd; } }
          o.held = null; u.prey = null; o.missile = true; Ragdoll.Start(o, rng, ax * 17, 5, az * 17, .3f); o.thrown = u;
        }
      }
      if (q >= a + b + c) { u.act = Act.None; u.cool = Rnd(.25f, .5f); }
    }
    static void Scare(Unit u, float v) { if (!u.ape && u.alive) u.fear = MathF.Min(100, u.fear + v); }
    static float To(float c, float v, float k) => c + Clamp(v - c, -k, k);
    void Man(Unit u, float dt) {
      var q = u.target; u.recoil *= MathF.Exp(-14 * dt); u.pump = MathF.Max(0, u.pump - dt * 3.5f); if (q == null) { u.aim = To(u.aim, 0, 3 * dt); u.pan = To(u.pan, 0, 4 * dt); u.flee = false; return; }
      float dx = q.x - u.x, dz = q.z - u.z, l = MathF.Max(Hyp(dx, dz), .01f); dx /= l; dz /= l;
      if (q.running && l < 11) u.fear += 26 * dt; if (l < 4.5f) u.fear += 30 * dt; u.fear = MathF.Max(0, u.fear - (l > 12 ? 14 : 5) * dt);
      if (!u.flee && u.fear > u.limit && l < 14) u.flee = true; else if (u.flee && u.fear < 30 && l > 10) u.flee = false;
      if (u.flee) {
        float fX = -dx, fZ = -dz; const float E = B - 5; if (MathF.Abs(u.x) > E && fX * u.x > 0) { fX = 0; if (fZ == 0) fZ = 1; } if (MathF.Abs(u.z) > E && fZ * u.z > 0) { fZ = 0; if (fX == 0) fX = 1; }
        float w = MathF.Sin(u.time * 1.3f + u.id) * .5f, m = Hyp(fX, fZ); if (m == 0) m = 1; fX /= m; fZ /= m; u.wx = (fX - fZ * w) * u.d.run * u.sp; u.wz = (fZ + fX * w) * u.d.run * u.sp; u.shot = 0; u.aim = To(u.aim, 0, 6 * dt); u.pan = To(u.pan, 1, 5 * dt); return;
      }
      u.pan = To(u.pan, 0, 5 * dt); if (l > RANGE * u.rangeK) { u.wx = dx * u.d.walk * u.sp; u.wz = dz * u.d.walk * u.sp; u.aim = To(u.aim, 0, 4 * dt); u.shot = 0; return; }
      u.wy = MathF.Atan2(dx, dz); u.hasWy = true; u.aim = To(u.aim, 1, 4 * dt);
      if (u.aim > .95f && u.cool <= 0) { u.shot += dt; if (u.shot > WIND) { u.shot = 0; u.cool = RECOV + COOL * Rnd(.85f, 1.2f); u.recoil = 1; u.pump = 1; u.leanV += 1.4f; float x = u.x + dx * 1.15f * u.scale + dz * .05f, z = u.z + dz * 1.15f * u.scale, y = 1.33f * u.scale; fx.Gun(x, y, z, dx, dz); bullets.Add(new Bullet { x = x, y = y, z = z, t = q, hit = Rnd(0, 1) < ACC, ox = Rnd(-1.3f, 1.3f), oy = Rnd(-.6f, 1.1f), oz = Rnd(-1.3f, 1.3f), life = 1.6f, dx = dx, dz = dz }); } }
    }
    void Shots(float dt) {
      int n = 0; float s = BULLET * dt;
      for (int i = 0; i < bullets.Count; i++) {
        var b = bullets[i]; b.life -= dt;
        if (b.t.alive && !b.past) {
          float m = b.hit ? 0 : 1, x = b.t.x + b.ox * 1.6f * m - b.x, y = 1.3f + b.oy * m - b.y, z = b.t.z + b.oz * 1.6f * m - b.z, l = MathF.Max(Hyp(x, y, z), 1e-3f); b.dx = x / l; b.dy = y / l; b.dz = z / l;
          if (l < s + .6f) { if (b.hit) { fx.Spark(b.x + b.dx * (l - .7f), b.y, b.z + b.dz * (l - .7f)); Hurt(b.t, DMG * Rnd(.85f, 1.15f), b.dx * 1.2f, 0, b.dz * 1.2f, null, false); continue; } b.past = true; b.life = .5f; b.dy = -.12f; }
        } else b.past = true;
        b.x += b.dx * s; b.y += b.dy * s; b.z += b.dz * s; if (b.y < .02f) { fx.Puff(b.x, .05f, b.z, .12f, 2); continue; } if (b.life > 0) bullets[n++] = b;
      }
      bullets.RemoveRange(n, bullets.Count - n);
    }
    static void Down(Unit u) { u.act = Act.None; u.flee = false; u.shot = 0; if (u.prey != null) { u.prey.held = null; u.prey = null; } }
    void Hurt(Unit o, float dmg, float vx, float vy, float vz, Unit by, bool fling, float spin = .5f) {
      if (!o.alive) return; o.hp -= dmg; o.flash = MathF.Max(o.flash, o.ape ? .2f : 1); o.hpT = 1.6f; if (o.ape) { o.leanV += .25f; o.kx += vx * .3f; o.kz += vz * .3f; }
      if (o.hp <= 0) { Kill(o, vx, vy, vz, by, spin); return; } if (fling) { Down(o); Ragdoll.Start(o, rng, vx, vy, vz, spin); }
    }
    void Kill(Unit o, float vx, float vy, float vz, Unit by, float spin) {
      o.alive = false; o.hp = 0; if (o.ape) nApe--; else nMan--; Down(o); if (o.target != null) { o.target.load--; o.target = null; } if (by != null) { by.hp = MathF.Min(by.max, by.hp + by.max * .04f); by.rage = t + 3; }
      if (!o.ape) foreach (var a in Near(o.x, o.z, 5)) Scare(a, 9); if (!o.rag) Ragdoll.Start(o, rng, vx + o.vx, o.ape ? 2.2f : MathF.Max(vy, 2), vz + o.vz, spin); o.dvx = vx; o.dvy = vy; o.dvz = vz; fx.Die(o);
    }
    void Rag(Unit u, float dt) {
      if (!u.rag) return; var p = u.J; u.x = (p[0] + p[3] + p[6] + p[9]) / 4; u.z = (p[2] + p[5] + p[8] + p[11]) / 4; if (u.pin && u.held != null) { u.ragT = 0; return; }
      float y = (p[1] + p[4] + p[7] + p[10]) / 4, sp = u.hasLast ? Hyp(u.x - u.lx, y - u.ly, u.z - u.lz) / dt : 0; u.lx = u.x; u.ly = y; u.lz = u.z; u.hasLast = true;
      if (u.hit > 4 && u.ragT - u.landed > .35f) { u.landed = u.ragT; fx.Land(u, u.hit); if (u.missile && u.alive) { u.missile = false; Hurt(u, 60, 0, 0, 0, u.thrown, false); } }
      if (sp > 6 && sp < 60 && !u.ape && y < 2.2f) foreach (var o in Near(u.x, u.z, .9f).ToArray()) { if (o == u || o.ape || o.rag || o.trT > 0 || Hyp(o.x - u.x, o.z - u.z) > .85f) continue; o.trT = .8f; Hurt(o, u.missile ? 40 : 12, (p[0] - u.JP[0]) / dt * .55f, Rnd(2.5f, 4.5f), (p[2] - u.JP[2]) / dt * .55f, u.missile ? u.thrown : null, true); fx.Bash(o, .4f); }
      if (u.alive) { if (u.ragT > 1.1f && (u.still > .15f || u.ragT > 3) && y < .9f) { u.rag = false; u.getup = 1; Array.Copy(p, u.JP, 39); u.missile = false; u.vx = u.vz = u.kx = u.kz = u.gal = u.aim = 0; u.fear += 25; u.yaw = MathF.Atan2(p[0] + p[3] - p[6] - p[9], p[2] + p[5] - p[8] - p[11]); } }
      else { u.dead += dt; if (u.still > .4f || u.ragT > 6) u.asleep = true; }
    }
  }
}
