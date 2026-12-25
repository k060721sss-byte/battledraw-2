// proto3d/src/ragdoll.js: 관절 13개의 길이만 지키는 간단한 물리(Verlet)
using System;
using System.Collections.Generic;
namespace Wiw {
  public static class Ragdoll {
    struct Link { public int a, b; public float l; public bool min; }
    static readonly Link[] APE = Make(RigDef.Ape), MAN = Make(RigDef.Man);
    static readonly float[] RA = { .42f, .42f, .33f, .33f, .3f, .2f, .2f, .17f, .17f, .2f, .2f, .1f, .1f }, RM = { .13f, .13f, .13f, .13f, .22f, .09f, .09f, .07f, .07f, .1f, .1f, .09f, .09f };
    const float G = -17;
    static Link[] Make(RigDef R) {
      var o = new List<Link>(); void L(int a, int b, bool min = false, float f = 1) => o.Add(new Link { a = a * 3, b = b * 3, l = R.Len(a, b) * f, min = min });
      L(0, 1); L(2, 3); L(0, 2); L(1, 3); L(0, 3); L(1, 2); L(4, 0); L(4, 1); L(4, 2, true, .92f); L(4, 3, true, .92f); L(0, 5); L(1, 6); L(5, 7); L(6, 8); L(2, 9); L(3, 10); L(9, 11); L(10, 12);
      L(2, 11, true, .6f); L(3, 12, true, .6f); L(0, 7, true, .45f); L(1, 8, true, .45f); L(9, 10, true, .7f); L(11, 12, true, .5f); L(5, 4, true, .5f); L(6, 4, true, .5f); L(9, 0, true, .55f); L(10, 1, true, .55f);
      return o.ToArray();
    }
    public static void Start(Unit u, Random q, float vx, float vy, float vz, float spin = .5f) {
      var p = u.J; var o = u.JP; const float dt = 1 / 60f; float cy = (p[1] + p[4] + p[7] + p[10]) / 4; float N() => ((float)q.NextDouble() - .5f) * .8f;
      for (int i = 0; i < 39; i += 3) { float k = 1 + (p[i + 1] - cy) / u.scale * spin; o[i] = p[i] - (vx * k + N()) * dt; o[i + 1] = p[i + 1] - (vy + N()) * dt; o[i + 2] = p[i + 2] - (vz * k + N()) * dt; }
      u.rdt = dt; u.rag = true; u.ragT = 0; u.still = 0; u.landed = 0; u.hasLast = false;
    }
    public static float Step(Unit u, float dt, bool pin, float hx, float hy, float hz) {
      var p = u.J; var o = u.JP; float s = u.scale; var rad = u.ape ? RA : RM; var ln = u.ape ? APE : MAN;
      float r60 = dt * 60, sc = dt / (u.rdt > 0 ? u.rdt : dt) * MathF.Pow(.996f, r60), vmax = .6f * r60, fr = 1 - MathF.Pow(.78f, r60), hit = 0, mv = 0; u.rdt = dt; u.ragT += dt;
      for (int i = 0; i < 39; i += 3) {
        float x = p[i], y = p[i + 1], z = p[i + 2], vx = (x - o[i]) * sc, vy = (y - o[i + 1]) * sc, vz = (z - o[i + 2]) * sc, m = M.Hyp(vx, vy, vz); if (m > vmax) { float q = vmax / m; vx *= q; vy *= q; vz *= q; }
        mv += m; o[i] = x; o[i + 1] = y; o[i + 2] = z; p[i] = x + vx; p[i + 1] = y + vy + G * dt * dt; p[i + 2] = z + vz;
      }
      for (int it = 0; it < 4; it++) {
        if (pin) { float dx = hx - (p[0] + p[3]) / 2, dy = hy - (p[1] + p[4]) / 2, dz = hz - (p[2] + p[5]) / 2; for (int i = 0; i < 6; i += 3) { p[i] += dx; p[i + 1] += dy; p[i + 2] += dz; } }
        foreach (ref readonly var c in ln.AsSpan()) {
          int i = c.a, k = c.b; float l = c.l * s, x = p[k] - p[i], y = p[k + 1] - p[i + 1], z = p[k + 2] - p[i + 2], d = MathF.Max(MathF.Sqrt(x * x + y * y + z * z), 1e-4f); if (c.min && d > l) continue;
          float q = (d - l) / d * .5f; x *= q; y *= q; z *= q; p[i] += x; p[i + 1] += y; p[i + 2] += z; p[k] -= x; p[k + 1] -= y; p[k + 2] -= z;
        }
        for (int i = 0; i < 13; i++) { int k = i * 3; float r = rad[i] * s; if (p[k + 1] < r) { if (it == 0) hit = MathF.Max(hit, o[k + 1] - p[k + 1]); p[k + 1] = r; o[k] += (p[k] - o[k]) * fr; o[k + 2] += (p[k + 2] - o[k + 2]) * fr; } }
      }
      u.still = mv / 13 / dt < .35f ? u.still + dt : 0; return hit / dt;
    }
  }
}
