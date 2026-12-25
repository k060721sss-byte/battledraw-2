// proto3d/src/pose.js 의 앞부분: 관절 13개 → 뼈 행렬 13개 (3x4). 유니티에 의존하지 않는 순수 계산.
using System;
namespace Wiw {
  public static class J { public const int SA = 0, SB = 1, HA = 2, HB = 3, HD = 4, EA = 5, EB = 6, WA = 7, WB = 8, KA = 9, KB = 10, FA = 11, FB = 12, N = 13; }
  public static class M {
    public static float Clamp(float v, float a, float b) => v < a ? a : v > b ? b : v;
    public static float Lerp(float a, float b, float t) => a + (b - a) * t;
    public static float Smooth(float t) { t = Clamp(t, 0, 1); return t * t * (3 - 2 * t); }
    public static float Hyp(float x, float z) => MathF.Sqrt(x * x + z * z);
    public static float Hyp(float x, float y, float z) => MathF.Sqrt(x * x + y * y + z * z);
  }
  // 애니메이션일 때 머리·발 방향 (래그돌이면 관절에서 추정)
  public struct Ex { public float hx, hy, hz, ax, ay, az, bx, by, bz, rx, ry, rz; }

  public class RigDef {
    public float[] j = new float[39], rest = new float[13 * 12];
    public float a1, a2, l1, l2, spine, th0, sw, hw, neckUp, neckFw, headL;
    static readonly int[,] LIMB = { { 0, 5, 3 }, { 1, 6, 4 }, { 5, 7, 5 }, { 6, 8, 6 }, { 2, 9, 7 }, { 3, 10, 8 }, { 9, 11, 9 }, { 10, 12, 10 } };
    public float Len(int a, int b) => M.Hyp(j[a * 3] - j[b * 3], j[a * 3 + 1] - j[b * 3 + 1], j[a * 3 + 2] - j[b * 3 + 2]);

    public RigDef(float[] sh, float[] hip, float[] neck, float[] head, float[] el, float[] ha, float[] kn, float[] ft) {
      void Set(int i, float[] v, float s) { j[i * 3] = v[0] * s; j[i * 3 + 1] = v[1]; j[i * 3 + 2] = v[2]; }
      var ps = new[] { (sh, 0), (hip, 2), (el, 5), (ha, 7), (kn, 9), (ft, 11) };
      foreach (var (v, i) in ps) { Set(i, v, 1); Set(i + 1, v, -1); }
      Set(4, head, 1);
      float sy = sh[1] - hip[1], sz = sh[2] - hip[2]; spine = M.Hyp(sy, sz); float uy = sy / spine, uz = sz / spine;
      a1 = Len(0, 5); a2 = Len(5, 7); l1 = Len(2, 9); l2 = Len(9, 11); th0 = MathF.Atan2(sy, sz); sw = sh[0]; hw = hip[0];
      float n0 = neck[1] - sh[1], n1 = neck[2] - sh[2]; neckUp = n0 * uy + n1 * uz; neckFw = -n0 * uz + n1 * uy; headL = M.Hyp(head[1] - neck[1], head[2] - neck[2]);
      var ex = new Ex { hy = head[1] - neck[1], hz = head[2] - neck[2], az = 1, bz = 1, rx = 1 };
      Frames(j, true, ref ex, 1, null, 0, rest);
    }

    // 원점 o, 주축 a, 힌트 h → 직교 좌표계(9) + 원점(3)
    public static void Frame(Span<float> f, float ox, float oy, float oz, float ax, float ay, float az, float hx, float hy, float hz) {
      float l = M.Hyp(ax, ay, az); if (l == 0) l = 1; ax /= l; ay /= l; az /= l;
      float zx = ay * hz - az * hy, zy = az * hx - ax * hz, zz = ax * hy - ay * hx; l = M.Hyp(zx, zy, zz);
      if (l < 0.12f) { zx = ay * 0.31f - az * 0.9f; zy = az * 0.3f - ax * 0.31f; zz = ax * 0.9f - ay * 0.3f; l = M.Hyp(zx, zy, zz); if (l == 0) l = 1; }
      zx /= l; zy /= l; zz /= l;
      f[0] = ax; f[1] = ay; f[2] = az; f[3] = zy * az - zz * ay; f[4] = zz * ax - zx * az; f[5] = zx * ay - zy * ax; f[6] = zx; f[7] = zy; f[8] = zz; f[9] = ox; f[10] = oy; f[11] = oz;
    }
    // 쉬는 자세 대비 변환 (3x4, 행 우선)
    public static void Put(float[] d, int o, ReadOnlySpan<float> a, ReadOnlySpan<float> r, float s) {
      for (int i = 0; i < 3; i++) {
        float x = a[i], y = a[3 + i], z = a[6 + i];
        float m0 = (x * r[0] + y * r[3] + z * r[6]) * s, m1 = (x * r[1] + y * r[4] + z * r[7]) * s, m2 = (x * r[2] + y * r[5] + z * r[8]) * s;
        d[o + i * 4] = m0; d[o + i * 4 + 1] = m1; d[o + i * 4 + 2] = m2; d[o + i * 4 + 3] = a[9 + i] - (m0 * r[9] + m1 * r[10] + m2 * r[11]);
      }
    }
    public void Frames(float[] p, bool anim, ref Ex ex, float s, float[] data, int off, float[] raw = null) {
      Span<float> F = stackalloc float[12];
      float cx = (p[0] + p[3]) / 2, cy = (p[1] + p[4]) / 2, cz = (p[2] + p[5]) / 2, px = (p[6] + p[9]) / 2, py = (p[7] + p[10]) / 2, pz = (p[8] + p[11]) / 2;
      float ux = cx - px, uy = cy - py, uz = cz - pz, X = p[0] - p[3], Y = p[1] - p[4], Z = p[2] - p[5], hx = p[6] - p[9], hy = p[7] - p[10], hz = p[8] - p[11];
      Frame(F, px, py, pz, hx, hy, hz, ux, uy, uz); Out(F, 0, s, data, off, raw);
      Frame(F, cx, cy, cz, X, Y, Z, ux, uy, uz);
      float nx = cx + (F[3] * neckUp + F[6] * neckFw) * s, ny = cy + (F[4] * neckUp + F[7] * neckFw) * s, nz = cz + (F[5] * neckUp + F[8] * neckFw) * s;
      Out(F, 1, s, data, off, raw);
      if (anim) {
        float l = M.Hyp(ex.hx, ex.hy, ex.hz); l = headL * s / (l == 0 ? 1 : l);
        p[12] = nx + ex.hx * l; p[13] = ny + ex.hy * l; p[14] = nz + ex.hz * l;
        Frame(F, nx, ny, nz, ex.hx, ex.hy, ex.hz, ex.rx, ex.ry, ex.rz);
      } else Frame(F, nx, ny, nz, p[12] - nx, p[13] - ny, p[14] - nz, X, Y, Z);
      Out(F, 2, s, data, off, raw);
      for (int q = 0; q < 8; q++) {
        int a = LIMB[q, 0] * 3, b = LIMB[q, 1] * 3, n = LIMB[q, 2]; bool leg = n > 6;
        Frame(F, p[a], p[a + 1], p[a + 2], p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2], leg ? hx : X, leg ? hy : Y, leg ? hz : Z); Out(F, n, s, data, off, raw);
        if (n > 8 && !anim) Array.Copy(data, off + n * 12, data, off + (n + 2) * 12, 12);
      }
      if (anim) {
        Frame(F, p[33], p[34], p[35], ex.ax, ex.ay, ex.az, ex.rx, ex.ry, ex.rz); Out(F, 11, s, data, off, raw);
        Frame(F, p[36], p[37], p[38], ex.bx, ex.by, ex.bz, ex.rx, ex.ry, ex.rz); Out(F, 12, s, data, off, raw);
      }
    }
    void Out(Span<float> F, int b, float s, float[] data, int off, float[] raw) { if (raw != null) F.CopyTo(raw.AsSpan(b * 12)); else Put(data, off + b * 12, F, rest.AsSpan(b * 12, 12), s); }

    public static readonly RigDef Ape = new(new[] { .52f, 1.42f, .38f }, new[] { .3f, .92f, -.58f }, new[] { 0, 1.56f, .66f }, new[] { 0, 1.62f, 1.06f }, new[] { .72f, .86f, .22f }, new[] { .6f, .17f, .42f }, new[] { .42f, .53f, -.32f }, new[] { .4f, .1f, -.56f });
    public static readonly RigDef Man = new(new[] { .25f, 1.27f, 0 }, new[] { .12f, .82f, 0 }, new[] { 0, 1.34f, 0 }, new[] { 0, 1.6f, 0 }, new[] { .33f, 1f, -.03f }, new[] { .35f, .74f, .05f }, new[] { .13f, .46f, .03f }, new[] { .13f, .09f, 0 });
  }
}
