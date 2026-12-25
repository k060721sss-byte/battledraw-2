// 실행하면 스스로 무대를 만들고 시작. 명령줄: -bench 결과.json (자동 측정 후 종료), -shot 폴더 (장면 사진 후 종료)
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using UnityEngine;
using UnityEngine.Rendering;
namespace Wiw {
  public class Game : MonoBehaviour {
    struct Loose { public Rig rig; public int row; public Vector3 c, x, v, w; public Quaternion q; public float s, r; public bool rest; }
    Sim sim; Fx fx; Rig ape, man, hat, gun; Rig[] rigs; readonly List<Rig> stage = new(); Batch<Bit> grass; Material bitMat; readonly List<Loose> loose = new(); Light sun; Camera cam; readonly List<Unit> work = new(); float[][] guns = new float[0][];
    int nA = 12, nM = 125; bool slow, pause, auto = true; float cx, cz, yaw = .3f, pit = .4f, dist = 40, tx, tz, tyaw = .3f, tpit = .4f, td = 40, autoT, fpsT, fps; int fpsN, autoW; Unit focus; Vector3 mouse; bool drag; GUIStyle big, lab;
    static readonly int[] STEPS = { 200, 400, 800, 1200, 1600, 2400, 3200, 4800, 6400, 9600, 12800, 16000 }; int bi = -1, bn; float bt; readonly List<(int n, float fps, float cpu)> res = new(); string benchOut, shotDir; float cpuMs, cpuSum; int shotI; float shotT;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)] static void Boot() => new GameObject("Game").AddComponent<Game>();
    static Color C(string s) { ColorUtility.TryParseHtmlString(s, out var c); return c; }
    void Start() {
      QualitySettings.vSyncCount = 1; QualitySettings.shadows = ShadowQuality.HardOnly; QualitySettings.shadowResolution = ShadowResolution.VeryHigh; QualitySettings.shadowCascades = 2; QualitySettings.antiAliasing = 4; Application.runInBackground = true;
      foreach (var c in Camera.allCameras) Destroy(c.gameObject); foreach (var l in FindObjectsByType<Light>(FindObjectsSortMode.None)) Destroy(l.gameObject);
      cam = new GameObject("Cam").AddComponent<Camera>(); cam.gameObject.AddComponent<AudioListener>(); cam.fieldOfView = 42; cam.nearClipPlane = .3f; cam.farClipPlane = 900; cam.clearFlags = CameraClearFlags.SolidColor; cam.backgroundColor = C("#cfe8ec"); cam.allowHDR = false;
      sun = new GameObject("Sun").AddComponent<Light>(); sun.type = LightType.Directional; sun.color = C("#fff3d8"); sun.intensity = 1; sun.shadows = LightShadows.Hard; sun.shadowBias = .03f; sun.shadowNormalBias = 0; sun.transform.rotation = Quaternion.LookRotation(new Vector3(-55, -90, -38));
      RenderSettings.ambientMode = AmbientMode.Flat; RenderSettings.ambientLight = new Color(.62f, .64f, .6f); RenderSettings.fog = true; RenderSettings.fogMode = FogMode.Linear; RenderSettings.fogColor = C("#dff0ea"); RenderSettings.fogStartDistance = 95; RenderSettings.fogEndDistance = 330;
      fx = new Fx(gameObject) { cam = cam.transform }; sim = new Sim(fx, 7); var mix = C("#5d5b66").linear;
      ape = new Rig("ape", 3, 13, 64, mix); man = new Rig("man", 3, 13, 256, mix); hat = new Rig("hat", 3, 1, 256, mix); gun = new Rig("gun", 3, 1, 256, mix); rigs = new[] { ape, man, hat, gun }; Stage();
      var a = Environment.GetCommandLineArgs(); for (int i = 0; i < a.Length - 1; i++) { if (a[i] == "-bench") benchOut = a[i + 1]; if (a[i] == "-shot") shotDir = a[i + 1]; }
      Setup(); if (benchOut != null) { fx.sound = false; BenchNext(); } else if (shotDir != null) { Directory.CreateDirectory(shotDir); fx.sound = false; }
    }
    void Stage() {
      var gm = new Material(Resources.Load<Shader>("WiwGround")); gm.mainTexture = Resources.Load<Texture2D>("ground"); GameObject O(PrimitiveType t, Material m, Vector3 p, Vector3 s) { var g = GameObject.CreatePrimitive(t); Destroy(g.GetComponent<Collider>()); g.transform.position = p; g.transform.localScale = s; var r = g.GetComponent<Renderer>(); r.sharedMaterial = m; r.shadowCastingMode = ShadowCastingMode.Off; return g; }
      O(PrimitiveType.Plane, gm, Vector3.zero, new(42, 1, 42)); var q = new System.Random(7); float R(float a, float b) => a + (float)q.NextDouble() * (b - a); Material Flat(string c) => new(gm) { mainTexture = null, color = C(c) }; O(PrimitiveType.Plane, Flat("#a5c66d"), new(0, -.3f, 0), new(180, 1, 180));
      var hm = new[] { Flat("#93b765"), Flat("#86ad66"), Flat("#a3c274") }; for (int i = 0; i < 26; i++) { float a = i / 26f * 6.283f + R(-.1f, .1f), d = R(190, 280); O(PrimitiveType.Sphere, hm[i % 3], new(Mathf.Cos(a) * d, -4, Mathf.Sin(a) * d), new(R(80, 140), R(28, 68), R(80, 140))); }
      void Ring(string n, int k, float a, float b, float s0, float s1) { var r = new Rig(n, 2, 1, k, Color.white) { still = true }; for (int i = 0; i < k; i++) { float t = R(0, 6.283f), d = R(a, b) / Mathf.Max(Mathf.Abs(Mathf.Cos(t)), Mathf.Abs(Mathf.Sin(t))) * .93f, x = Mathf.Cos(t) * d, z = Mathf.Sin(t) * d, s = R(s0, s1), y = R(0, 6.28f), c = Mathf.Cos(y) * s, e = Mathf.Sin(y) * s; int w = r.Alloc(); new[] { c, 0, e, x, 0, s, 0, 0, -e, 0, c, z }.CopyTo(r.data, w * 12); r.Add(w, Mathf.Sqrt(x * x + z * z) > 100 ? 1 : 0, 0, R(.93f, 1.06f)); } foreach (var l in r.lod) l.still = true; stage.Add(r); }
      Ring("tree", 90, Sim.B + 9, Sim.B + 52, 1.1f, 2.1f); Ring("pine", 90, Sim.B + 12, Sim.B + 60, 1.2f, 2.4f); Ring("rock", 46, Sim.B + 4, Sim.B + 26, .7f, 2);
      var v = new List<Vector3>(); var ix = new List<int>(); for (int i = 0; i < 6; i++) { float a = R(0, 6.28f), r = R(0, .12f), h = R(.1f, .24f), b = R(0, 3.14f); var p = new Vector3(Mathf.Cos(a) * r, 0, Mathf.Sin(a) * r); var s = new Vector3(Mathf.Cos(b), 0, Mathf.Sin(b)) * .028f; ix.AddRange(new[] { v.Count, v.Count + 1, v.Count + 2 }); v.Add(p - s); v.Add(p + s); v.Add(p + new Vector3(Mathf.Cos(a) * .12f, h, Mathf.Sin(a) * .12f)); }
      var gmesh = new Mesh(); gmesh.SetVertices(v); gmesh.SetTriangles(ix, 0); gmesh.RecalculateNormals(); grass = new Batch<Bit>(gmesh, "_Bits", 80, 13000) { still = true }; bitMat = new Material(Resources.Load<Shader>("WiwBit")); var gc = new[] { C("#93bb5b").linear, C("#8ab256").linear, C("#bcd983").linear };
      for (int i = 0; i < 13000; i++) { float a = R(0, 6.283f), d = Mathf.Sqrt(R(0, 1)) * 105, y = R(0, 6.28f), s = R(.7f, 1.5f); grass.Add(new Bit { p = new(Mathf.Cos(a) * d, 0, Mathf.Sin(a) * d, 0), x = new(Mathf.Cos(y) * s, 0, Mathf.Sin(y) * s), y = new(0, s, 0), z = new(-Mathf.Sin(y) * s, 0, Mathf.Cos(y) * s), c = gc[i % 3] }); }
    }
    void Setup() {
      sim.Clear(); fx.Clear(); loose.Clear(); foreach (var r in rigs) r.Clear(); focus = null; pause = false;
      void Block(bool k, int n, float gap, float x0, int dir) { if (n == 0) return; int rows = Mathf.Max(1, Mathf.RoundToInt(Mathf.Sqrt(n * (k ? 2.2f : 3.2f)))), per = Mathf.Min(rows, (int)(Sim.B * 1.85f / gap)); for (int i = 0; i < n; i++) { int r = i % per, c = i / per, last = Mathf.Min(per, n - c * per); sim.Add(k, x0 + dir * c * gap + sim.Rnd(-.15f, .15f) * gap, (r - (last - 1) / 2f) * gap + sim.Rnd(-.15f, .15f) * gap, (dir < 0 ? 1 : -1) * Mathf.PI / 2); } }
      Block(true, nA, 3.4f, -14, -1); Block(false, nM, 1.45f, 12, 1); float x0 = 0, x1 = 0, z1 = 6; foreach (var u in sim.units) { x0 = Mathf.Min(x0, u.x); x1 = Mathf.Max(x1, u.x); z1 = Mathf.Max(z1, Mathf.Abs(u.z)); }
      tx = (x0 + x1) / 2; tz = z1 * .25f; tyaw = .3f; tpit = .4f; td = Mathf.Clamp((x1 - x0) * .8f + z1 * .75f, 16, 115);
    }
    void Begin() { if (nA > 0 && nM > 0) { sim.on = true; auto = true; autoT = 0; autoW = 0; } }

    // --- 측정: 웹판과 같은 수·같은 카메라. 화면 주사율에 막히지 않게 수직동기를 끔 ---
    void BenchNext() { bi++; int n = STEPS[bi]; nA = Mathf.RoundToInt(n * .08f); nM = Mathf.RoundToInt(n * .92f); QualitySettings.vSyncCount = 0; Application.targetFrameRate = -1; Setup(); cx = cz = tx = tz = 0; yaw = tyaw = .4f; pit = tpit = .5f; dist = td = 60; sim.on = true; auto = slow = false; bt = 0; bn = 0; cpuSum = 0; }
    void BenchTick(float dt) {
      bt += dt; if (bt < 1.5f) return; bn++; cpuSum += cpuMs; if (bt < 5) return; float f = bn / (bt - 1.5f); res.Add((STEPS[bi], f, cpuSum / bn)); if (f > 22 && bi < STEPS.Length - 1) { BenchNext(); return; }
      var s = new StringBuilder($"{{\"gpu\":\"{SystemInfo.graphicsDeviceName}\",\"cpu\":\"{SystemInfo.processorType}\",\"api\":\"{SystemInfo.graphicsDeviceType}\",\"w\":{Screen.width},\"h\":{Screen.height},\"unity\":\"{Application.unityVersion}\",\"res\":["); for (int i = 0; i < res.Count; i++) s.Append(i > 0 ? "," : "").Append(FormattableString.Invariant($"[{res[i].n},{res[i].fps:0.0},{res[i].cpu:0.00}]")); s.Append("]}"); if (benchOut != null) { File.WriteAllText(benchOut, s.ToString()); Application.Quit(); } Debug.Log("BENCH " + s);
      bi = -1; nA = 12; nM = 125; QualitySettings.vSyncCount = 1; Setup();
    }

    void Update() {
      float real = Time.unscaledDeltaTime; if (shotDir != null) real = 1 / 30f; if (real > 1) return; var sw = System.Diagnostics.Stopwatch.StartNew(); Keys();
      float dt = Mathf.Min(real, .05f) * (slow ? .22f : 1) * (pause ? 0 : 1); if (dt > 0) { int n = Mathf.CeilToInt(dt * 58); for (int i = 0; i < n; i++) sim.Step(dt / n); }
      View(Mathf.Min(real, .05f)); Sync(dt); fx.Update(dt, sim); foreach (var r in stage) r.End(); grass.Draw(bitMat, false); cpuMs = (float)sw.Elapsed.TotalMilliseconds;
      fpsT += real; fpsN++; if (fpsT > .4f) { fps = fpsN / fpsT; fpsT = fpsN = 0; } if (bi >= 0) BenchTick(real);
      if (shotDir != null) { if (shotI == 0) Begin(); shotT += real; float[] at = { .1f, 2, 4, 5, 6, 7, 8, 10, 13 }; if (shotI < at.Length && shotT >= at[shotI]) ScreenCapture.CaptureScreenshot(Path.Combine(shotDir, $"shot{shotI++}.png")); else if (shotI >= at.Length && shotT > at[^1] + 1) Application.Quit(); }
    }

    void Sync(float dt) {
      foreach (var r in rigs) r.Begin(); LooseStep(dt); int total = sim.units.Count; float lk = total > 1200 ? 1.5f : 1, sink = total > 1500 ? 4 : total > 500 ? 12 : 40; var pl = GeometryUtility.CalculateFrustumPlanes(cam); var cp = cam.transform.position; work.Clear();
      foreach (var u in sim.units) {
        if (u.row < 0) { u.row = (u.ape ? ape : man).Alloc(); if (!u.ape) { u.hrow = hat.Alloc(); u.grow = gun.Alloc(); } }
        if (!u.alive && u.dead > sink) { if (u.dead > sink + 1.5f) { (u.ape ? ape : man).Release(u.row); u.gone = sim.dirty = true; continue; } if (u.asleep) for (int i = 1; i < 39; i += 3) u.J[i] -= dt * (u.ape ? 1 : .5f); u.frozen = false; }
        float r = u.ape ? 3.4f : 2.2f; var p = Fx.W(u.x, u.rag ? u.J[1] : 1, u.z); bool vis = true; for (int i = 0; i < 6 && vis; i++) if (pl[i].GetDistanceToPoint(p) < -r) vis = false; if (!vis && !(u.dropped && u.hat)) { u.frozen &= u.asleep; continue; }
        work.Add(u); if (!vis) continue; float d = Vector3.Distance(p, cp); if (d < (u.ape ? 2.6f : 1.5f)) continue; d *= lk; int lv = d < (u.ape ? 20 : 13) ? 0 : d < (u.ape ? 48 : 32) ? 1 : 2; (u.ape ? ape : man).Add(u.row, lv, u.flash * .75f, u.shade); if (!u.ape && u.hat && !u.dropped) { hat.Add(u.hrow, lv, 0, u.shade); gun.Add(u.grow, lv, 0, 1); }
      }
      float[] A = ape.data, Mn = man.data, Ht = hat.data, Gn = gun.data;
      Parallel.For(0, work.Count, i => {   // 자세·뼈 행렬은 유닛끼리 독립이라 모든 코어로
        var u = work[i]; if (u.frozen) return; Span<float> g = stackalloc float[6]; bool anim = !u.rag; if (anim) { Pose.Animate(u, u.J, out u.ex, g); if (u.getup > 0) { float k = M.Smooth(1 - u.getup); for (int q = 0; q < 39; q++) u.J[q] = M.Lerp(u.JP[q], u.J[q], k); } }
        var D = u.ape ? A : Mn; int o = u.row * 156; (u.ape ? RigDef.Ape : RigDef.Man).Frames(u.J, anim, ref u.ex, u.scale, D, o); u.frozen = u.asleep; if (u.ape || !u.hat) return;
        Array.Copy(D, o + 24, Ht, u.hrow * 12, 12); if (!(anim && u.getup <= 0)) { var J = u.J; float x = J[24] - J[18], y = J[25] - J[19], z = J[26] - J[20], l = MathF.Max(M.Hyp(x, y, z), 1e-4f); g[0] = J[24]; g[1] = J[25]; g[2] = J[26]; g[3] = x / l; g[4] = y / l; g[5] = z / l; } Pose.GunMatrix(g, Gn, u.grow * 12, u.scale);
      });
      foreach (var u in work) if (u.dropped && u.hat) { u.hat = false; Drop(hat, u.hrow, new(0, 1.67f, 0), u, .12f); Drop(gun, u.grow, new(0, 0, .25f), u, .06f); }
      foreach (var p in loose) p.rig.Add(p.row, Vector3.Distance(Fx.W(p.x.x, p.x.y, p.x.z), cp) * lk is var d && d < 13 ? 0 : d < 32 ? 1 : 2, 0, 1);
      if (loose.Count > 1200) { int k = loose.Count - 1200; for (int i = 0; i < k; i++) loose[i].rig.Release(loose[i].row); loose.RemoveRange(0, k); } foreach (var r in rigs) r.End();
    }
    void Drop(Rig r, int row, Vector3 c, Unit u, float rad) {
      var d = r.data; int o = row * 12; Vector3 Col(int i) => new(d[o + i], d[o + 4 + i], d[o + 8 + i]); var f = Col(2); var up = Col(1); float s = f.magnitude; R3(d, o, c, out var x); if (s < .01f) { f = Vector3.forward; up = Vector3.up; s = 1; }
      loose.Add(new Loose { rig = r, row = row, c = c, x = x, q = Quaternion.LookRotation(f, up), s = s, r = rad, v = new(u.dvx * .6f + UnityEngine.Random.Range(-1.5f, 1.5f), Mathf.Max(u.dvy, 1) * .8f + UnityEngine.Random.Range(1.5f, 4), u.dvz * .6f + UnityEngine.Random.Range(-1.5f, 1.5f)), w = UnityEngine.Random.insideUnitSphere * 9 });
    }
    static void R3(float[] d, int o, Vector3 c, out Vector3 x) => x = new(d[o] * c.x + d[o + 1] * c.y + d[o + 2] * c.z + d[o + 3], d[o + 4] * c.x + d[o + 5] * c.y + d[o + 6] * c.z + d[o + 7], d[o + 8] * c.x + d[o + 9] * c.y + d[o + 10] * c.z + d[o + 11]);
    void LooseStep(float dt) {
      for (int i = 0; i < loose.Count; i++) {
        var p = loose[i]; if (p.rest) continue; p.v.y -= 17 * dt; p.x += p.v * dt; bool down = p.x.y < p.r;
        if (down) { p.x.y = p.r; if (p.v.y < -1.2f) { p.v.y *= -.38f; p.w *= .6f; } else p.v.y = 0; float f = Mathf.Exp(-5 * dt); p.v.x *= f; p.v.z *= f; p.w *= f; if (p.v.sqrMagnitude < .02f && p.w.sqrMagnitude < .1f) p.rest = true; }
        p.q = Quaternion.AngleAxis(p.w.magnitude * dt * Mathf.Rad2Deg, p.w.sqrMagnitude > 0 ? p.w.normalized : Vector3.up) * p.q; if (down) { bool g = p.rig == gun; var a = p.q * (g ? Vector3.forward : Vector3.up); var b = g ? new Vector3(a.x, 0, a.z).normalized : Vector3.up; p.q = Quaternion.Slerp(Quaternion.identity, Quaternion.FromToRotation(a, b), Mathf.Min(1, dt * 8)) * p.q; }
        var m = Matrix4x4.TRS(p.x - p.q * p.c * p.s, p.q, Vector3.one * p.s); var d = p.rig.data; int o = p.row * 12; for (int r = 0; r < 3; r++) for (int c = 0; c < 4; c++) d[o + r * 4 + c] = m[r, c]; loose[i] = p;
      }
    }

    void Keys() {
      if (bi >= 0 || shotDir != null) return; if (Input.GetKeyDown(KeyCode.Space)) { if (sim.on) pause = !pause; else Begin(); } if (Input.GetKeyDown(KeyCode.F)) slow = !slow; if (Input.GetKeyDown(KeyCode.C)) auto = !auto; if (Input.GetKeyDown(KeyCode.R)) Setup(); if (Input.GetKeyDown(KeyCode.Escape)) Application.Quit();
      var m = Input.mousePosition; bool ui = m.y < 90; if ((Input.GetMouseButtonDown(0) || Input.GetMouseButtonDown(1)) && !ui) { drag = true; mouse = m; } if (!Input.GetMouseButton(0) && !Input.GetMouseButton(1)) drag = false;
      if (drag) { var d = m - mouse; mouse = m; if (d.sqrMagnitude > 0) { if (sim.on) auto = false; if (Input.GetMouseButton(1)) { float k = td * .0016f, c = Mathf.Cos(tyaw), s = Mathf.Sin(tyaw); tx -= (d.x * c - d.y * s) * k; tz -= (-d.x * s - d.y * c) * k; } else { tyaw -= d.x * .005f; tpit = Mathf.Clamp(tpit - d.y * .004f, .05f, 1.45f); } } }
      float w = Input.mouseScrollDelta.y; if (w != 0) { if (sim.on) auto = false; td = Mathf.Clamp(td * Mathf.Exp(-w * .1f), 4, 130); } float h = Input.GetAxisRaw("Horizontal"), v = Input.GetAxisRaw("Vertical"); if (h != 0 || v != 0) { if (sim.on) auto = false; float k = td * .9f * Time.unscaledDeltaTime, c = Mathf.Cos(tyaw), s = Mathf.Sin(tyaw); tx += (h * c - v * s) * k; tz += (-h * s - v * c) * k; }
    }
    void View(float dt) {
      if (sim.on && auto && bi < 0) {
        autoT -= dt; if (autoT <= 0 || focus is { alive: false }) { autoW++; Unit b = null; float bs = -1; int n = 0; float sx = 0, sz = 0; foreach (var u in sim.units) if (u.alive) { n++; sx += u.x; sz += u.z; if (!u.ape) continue; float s = (u.act != Act.None ? 3 : 0) + (u.running ? 2 : 0) + UnityEngine.Random.Range(0, 5f) - (u == focus ? 5 : 0) - Mathf.Abs(u.x) * .1f; if (s > bs) { bs = s; b = u; } }
          bool wide = b == null || autoW % 4 == 0; focus = wide ? null : b; autoT = wide ? 3.5f : 6; td = wide ? Mathf.Clamp(16 + Mathf.Sqrt(n) * 1.3f, 20, 70) : UnityEngine.Random.Range(9, 13f); tpit = wide ? .42f : UnityEngine.Random.Range(.13f, .3f); tyaw = wide ? yaw + .4f : b.yaw + (UnityEngine.Random.value < .5f ? 1 : -1) * UnityEngine.Random.Range(1.9f, 2.6f); if (wide && n > 0) { tx = sx / n; tz = sz / n; } if (autoW > 1) { yaw = tyaw - .15f; pit = tpit; dist = td; if (!wide) { cx = b.x; cz = b.z; } else { cx = tx; cz = tz; } } }
        tyaw += dt * .07f; if (focus != null) { tx = focus.x; tz = focus.z; }
      } else if (!sim.on && !drag) tyaw += dt * .03f;
      tx = Mathf.Clamp(tx, -90, 90); tz = Mathf.Clamp(tz, -90, 90); float a = 1 - Mathf.Exp(-dt * 7); cx += (tx - cx) * a; cz += (tz - cz) * a; yaw += (tyaw - yaw) * a; pit += (tpit - pit) * a; dist += (td - dist) * a;
      var sh = UnityEngine.Random.insideUnitSphere * fx.shake; float cpi = Mathf.Cos(pit); cam.transform.position = Fx.W(cx + Mathf.Sin(yaw) * cpi * dist, Mathf.Max(.5f, 1.25f + Mathf.Sin(pit) * dist), cz + Mathf.Cos(yaw) * cpi * dist) + sh; cam.transform.LookAt(Fx.W(cx, 1.25f, cz)); QualitySettings.shadowDistance = Mathf.Clamp(dist * 2.6f, 40, 230);
    }
    void OnGUI() {
      if (shotDir != null) return; float k = Mathf.Max(1, Screen.height / 1080f * 1.25f); GUI.matrix = Matrix4x4.Scale(Vector3.one * k); float W = Screen.width / k, Hh = Screen.height / k; big ??= new GUIStyle(GUI.skin.box) { fontSize = 22, alignment = TextAnchor.MiddleCenter }; lab ??= new GUIStyle(GUI.skin.box) { fontSize = 14, alignment = TextAnchor.MiddleCenter };
      GUI.Box(new(W / 2 - 170, 12, 340, 38), $"고릴라 {sim.nApe}  대  {sim.nMan} 솔져", big); GUI.Box(new(W - 120, 12, 108, 28), $"{fps:0} fps", lab); if (bi >= 0) { GUI.Box(new(W / 2 - 140, Hh - 54, 280, 38), $"{STEPS[bi]:N0}마리로 재는 중", big); return; }
      if (res.Count > 0 && !sim.on) { var s = new StringBuilder(); foreach (var r in res) s.AppendLine($"{r.n:N0}마리   {r.fps:0} fps"); GUI.Box(new(W / 2 - 130, 70, 260, 30 + res.Count * 18), s.ToString(), lab); }
      GUILayout.BeginArea(new(W / 2 - 420, Hh - 60, 840, 50), GUI.skin.box); GUILayout.BeginHorizontal();
      if (!sim.on) { foreach (var (a, m) in new[] { (1, 12), (12, 125), (40, 400), (120, 1400), (400, 5000) }) if (GUILayout.Button($"{a} 대 {m}", GUILayout.Height(38))) { nA = a; nM = m; Setup(); } if (GUILayout.Button("성능 재기", GUILayout.Height(38))) { res.Clear(); BenchNext(); } if (GUILayout.Button("전투 시작", GUILayout.Height(38), GUILayout.Width(160))) Begin(); }
      else { if (sim.winner != null) GUILayout.Label(sim.winner, big, GUILayout.Height(38), GUILayout.Width(200)); auto = GUILayout.Toggle(auto, "자동 카메라", GUI.skin.button, GUILayout.Height(38)); slow = GUILayout.Toggle(slow, "느리게", GUI.skin.button, GUILayout.Height(38)); pause = GUILayout.Toggle(pause, "멈춤", GUI.skin.button, GUILayout.Height(38)); if (GUILayout.Button("다시", GUILayout.Height(38))) Setup(); }
      GUILayout.EndHorizontal(); GUILayout.EndArea();
    }
    void OnDestroy() { if (rigs == null) return; foreach (var r in rigs) r.Free(); foreach (var r in stage) r.Free(); grass?.Free(); fx.Free(); }
  }
}
