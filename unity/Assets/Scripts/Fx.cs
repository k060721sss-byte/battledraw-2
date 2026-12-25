// 먼지·불꽃·총알·충격파·유령·체력바·소리 (proto3d/src/fx.js, sfx.js 요약판)
using System.Collections.Generic;
using UnityEngine;
namespace Wiw {
  public class Fx : IFx {
    struct P { public Vector3 p, v; public float s, t, life, g, grow; public Color c; }
    static Color H(string s) { ColorUtility.TryParseHtmlString(s, out var c); return c.linear; }
    static readonly Color DUST = H("#e9dcbc"), DIRT = H("#b79a68"), FIRE = H("#ffd84d"), HOT = H("#fff6c8"), STAR = H("#ffe27a"), CRACK = H("#5a4630"), INK = H("#1a1a1a"), GREEN = H("#58c26a");
    readonly P[] ps = new P[4000]; int n; readonly Batch<Bit> ball, cube, ring; readonly Material mat; public float shake; public Transform cam; public bool sound = true;
    readonly List<(Unit u, float t, float w, float s)> ghosts = new(); readonly List<(Vector3 p, float t)> rings = new(); readonly List<Bit> cracks = new(); readonly Dictionary<string, AudioClip> clips = new(); readonly Dictionary<string, float> last = new(); readonly AudioSource[] src; int si;
    static float R(float a, float b) => Random.Range(a, b);
    public static Vector3 W(float x, float y, float z) => new(-x, y, z);   // 규칙 좌표 → 유니티 화면 좌표
    public Fx(GameObject host) {
      mat = new Material(Resources.Load<Shader>("WiwBit")); ball = new(Prim(PrimitiveType.Sphere), "_Bits", 80, 1024); cube = new(Prim(PrimitiveType.Cube), "_Bits", 80, 1024); ring = new(RingMesh(), "_Bits", 80, 32);
      foreach (var k in new[] { "ape_rage", "ape_slam", "ape_step", "gun", "fall", "fall_heavy", "bash" }) clips[k] = Resources.Load<AudioClip>("sfx/" + k); src = new AudioSource[24]; for (int i = 0; i < 24; i++) { src[i] = host.AddComponent<AudioSource>(); src[i].playOnAwake = false; }
    }
    public static Mesh Prim(PrimitiveType t) { var g = GameObject.CreatePrimitive(t); var m = g.GetComponent<MeshFilter>().sharedMesh; Object.Destroy(g); return m; }
    static Mesh RingMesh() { var v = new List<Vector3>(); var q = new List<int>(); for (int i = 0; i <= 48; i++) { float a = i / 48f * Mathf.PI * 2; var d = new Vector3(Mathf.Cos(a), 0, Mathf.Sin(a)); v.Add(d * .84f); v.Add(d); if (i < 48) { int k = i * 2; q.AddRange(new[] { k, k + 1, k + 2, k + 1, k + 3, k + 2 }); } } var m = new Mesh(); m.SetVertices(v); m.SetTriangles(q, 0); m.RecalculateNormals(); return m; }
    void Play(string k, float x, float z, float vol, float gap) {
      if (!sound || cam == null || !clips.TryGetValue(k, out var c) || c == null) return; float t = Time.unscaledTime; if (last.TryGetValue(k, out var l) && t - l < gap) return; var d = W(x, 0, z) - cam.position; float v = vol / (1 + Mathf.Pow(d.magnitude / 16, 1.6f)); if (v < .02f) return;
      last[k] = t; var s = src[si++ % src.Length]; s.clip = c; s.volume = v * .7f; s.pitch = R(.92f, 1.08f); s.panStereo = Mathf.Clamp(Vector3.Dot(d, cam.right) / (d.magnitude + 4), -.8f, .8f); s.Play();
    }
    void Add(float x, float y, float z, float vx, float vy, float vz, float s, float life, Color c, float g = 0, float grow = 0) { if (n < ps.Length) ps[n++] = new P { p = new(x, y, z), v = new(vx, vy, vz), s = s, life = life, c = c, g = g, grow = grow }; }
    void Dust(float x, float y, float z, float s, int k, float sp, Color c) { for (int i = 0; i < k; i++) { float a = R(0, 6.28f), v = R(.3f, 1) * sp; Add(x + Mathf.Cos(a) * s * .6f, y + s * .5f, z + Mathf.Sin(a) * s * .6f, Mathf.Cos(a) * v, R(.2f, 1) * sp * .6f, Mathf.Sin(a) * v, s * R(.6f, 1.2f), R(.35f, .75f), c, 0, .7f); } }
    void Jolt(float x, float z, float k) { if (cam) shake = Mathf.Max(shake, k / (1 + (W(x, 0, z) - cam.position).magnitude / 14)); }
    public void Step(Unit u) { float f = Mathf.Sin(u.yaw), g = Mathf.Cos(u.yaw); Dust(u.x + f, 0, u.z + g, .24f, 4, 1.6f, DUST); Play("ape_step", u.x, u.z, .8f, .05f); Jolt(u.x, u.z, .06f); }
    public void Roar(Unit u) => Play("ape_rage", u.x, u.z, 1, .5f);
    public void Slam(float x, float z) {
      Dust(x, 0, z, .42f, 14, 5.5f, DUST); Dust(x, 0, z, .3f, 8, 2.5f, DIRT); for (int i = 0; i < 12; i++) { float a = R(0, 6.28f), v = R(1.5f, 5); Add(x, .1f, z, Mathf.Cos(a) * v, R(4, 9), Mathf.Sin(a) * v, R(.05f, .13f), R(.6f, 1.1f), DUST, -20); }
      rings.Add((new(x, .07f, z), 0)); float a0 = R(0, 6.28f); for (int i = 0; i < 9; i++) { float a = a0 + i * .7f + R(-.2f, .2f), r = .3f; for (int k = 0; k < 3; k++) { float l = R(.4f, .75f); var d = new Vector3(Mathf.Cos(a), 0, Mathf.Sin(a)); cracks.Add(Box(new Vector3(x, .015f, z) + d * (r + l / 2), d * l * 1.1f, Vector3.up * .01f, Vector3.Cross(d, Vector3.up) * (.1f - k * .025f), CRACK)); r += l; a += R(-.25f, .25f); } } if (cracks.Count > 2400) cracks.RemoveRange(0, 270);
      Play("ape_slam", x, z, 1.1f, .04f); Jolt(x, z, .55f);
    }
    public void Bash(Unit o, float k) { for (int i = 0; i < 6 * k + 2; i++) { float a = R(0, 6.28f), v = R(3, 7); Add(o.x, 1.2f, o.z, Mathf.Cos(a) * v, R(-1, 4), Mathf.Sin(a) * v, R(.05f, .11f), R(.15f, .3f), STAR); } Add(o.x, 1.2f, o.z, 0, 0, 0, .4f * k + .2f, .09f, HOT, 0, 1); Play("bash", o.x, o.z, .5f + k * .5f, .04f); Jolt(o.x, o.z, .14f * k); }
    public void Gun(float x, float y, float z, float dx, float dz) { Add(x + dx * .12f, y, z + dz * .12f, dx * 2, 0, dz * 2, .17f, .06f, HOT, 0, .6f); Add(x + dx * .3f, y, z + dz * .3f, dx * 3, 0, dz * 3, .1f, .06f, FIRE, 0, .6f); Add(x + dx * .3f, y, z + dz * .3f, dx * 1.2f, .6f, dz * 1.2f, .1f, .5f, DUST, 0, 1); Play("gun", x, z, .6f, .045f); }
    public void Spark(float x, float y, float z) { for (int i = 0; i < 3; i++) Add(x, y + R(-.3f, .3f), z, R(-3, 3), R(0, 3), R(-3, 3), R(.03f, .07f), R(.12f, .3f), STAR, -8); }
    public void Puff(float x, float y, float z, float s, int k) => Dust(x, y, z, s, k, 1.2f, DUST);
    public void Land(Unit u, float h) { bool b = u.ape; Dust(u.x, 0, u.z, b ? .5f : .2f, b ? 14 : 4, b ? 4 : 1.8f, DUST); Play(b ? "fall_heavy" : "fall", u.x, u.z, b ? 1 : .35f, .06f); if (b) Jolt(u.x, u.z, .35f); }
    public void Die(Unit u) { if (ghosts.Count < 160) ghosts.Add((u, -1.1f, R(0, 6), u.ape ? 1.35f : .8f)); u.dropped = !u.ape; }
    public void Clear() { n = 0; ghosts.Clear(); rings.Clear(); cracks.Clear(); }
    static Bit Box(Vector3 p, Vector3 x, Vector3 y, Vector3 z, Color c, float lit = 0) { p.x = -p.x; x.x = -x.x; y.x = -y.x; z.x = -z.x; return new Bit { p = new(p.x, p.y, p.z, lit), x = x, y = y, z = z, c = c }; }
    static Bit Ball(Vector3 p, float s, Color c, float lit = 1, float sy = 1) => Box(p, new(s * 2, 0, 0), new(0, s * 2 * sy, 0), new(0, 0, s * 2), c, lit);
    public void Update(float dt, Sim sim) {
      shake *= Mathf.Exp(-7 * dt); ball.n = cube.n = ring.n = 0; int k = 0;
      for (int i = 0; i < n; i++) { var p = ps[i]; p.t += dt; if (p.t >= p.life) continue; p.v.y += p.g * dt; if (p.g == 0) p.v *= Mathf.Exp(-4 * dt); p.p += p.v * dt; if (p.p.y < 0) { p.p.y = 0; p.v.y *= -.3f; } float q = p.t / p.life; ball.Add(Ball(p.p, p.s * (1 + p.grow * q) * (1 - q * q * q), p.c)); ps[k++] = p; } n = k;
      foreach (var b in sim.bullets) { var d = new Vector3(b.dx, b.dy, b.dz).normalized; var s = Vector3.Cross(d, Vector3.up).normalized; cube.Add(Box(new(b.x, b.y, b.z), s * .055f, Vector3.Cross(s, d) * .055f, d * 1.5f, STAR)); }
      foreach (var c in cracks) cube.Add(c);
      for (int i = ghosts.Count - 1; i >= 0; i--) { var g = ghosts[i]; g.t += dt; if (g.t > 3) { ghosts.RemoveAt(i); continue; } ghosts[i] = g; if (g.t < 0) continue; float q = g.t / 3, s = g.s * Mathf.Min(1, g.t * 4) * (1 - q * q * q); var p = new Vector3(g.u.x + Mathf.Sin(g.t * 3 + g.w) * .25f, .5f + g.t * 1.7f, g.u.z); ball.Add(Ball(p + Vector3.up * .62f * s, .32f * s, Color.white, 1, 1.15f)); ball.Add(Ball(p + Vector3.up * .3f * s, .2f * s, Color.white, 1, 1.5f)); var cp = cam.position; var f = new Vector3(-cp.x - p.x, 0, cp.z - p.z).normalized; var r = Vector3.Cross(f, Vector3.up); foreach (var e in new[] { -.1f, .1f }) ball.Add(Ball(p + (Vector3.up * .7f + f * .29f + r * e) * s, .04f * s, INK, 0, 1.5f)); }
      for (int i = rings.Count - 1; i >= 0; i--) { var g = rings[i]; g.t += dt; if (g.t > .45f) { rings.RemoveAt(i); continue; } rings[i] = g; float q = g.t / .45f, s = .6f + 4.2f * (1 - Mathf.Pow(1 - q, 3)); ring.Add(Box(g.p, new(s, 0, 0), Vector3.up, new(0, 0, s), Color.Lerp(Color.white, new(.45f, .62f, .2f), q))); }
      Vector3 cr = cam.right, cu = cam.up, cf = cam.forward; cr.x = -cr.x; cu.x = -cu.x; cf.x = -cf.x;
      foreach (var u in sim.units) if (u.ape && u.alive && u.hpT > 0) { var p = new Vector3(u.x, 2.75f * u.scale, u.z); float cd = (W(p.x, p.y, p.z) - cam.position).magnitude, s = Mathf.Min(1, cd / 13), h = Mathf.Max(0, u.hp / u.max); if (cd < 5) continue; cube.Add(Box(p, cr * 1.5f * s, cu * .17f * s, cf * .02f, INK)); cube.Add(Box(p + cr * (h - 1) * .71f * s - cf * .05f, cr * 1.42f * h * s, cu * .09f * s, cf * .02f, GREEN)); }
      ball.Draw(mat, false); cube.Draw(mat, false); ring.Draw(mat, false);
    }
    public void Free() { ball.Free(); cube.Free(); ring.Free(); }
  }
}
