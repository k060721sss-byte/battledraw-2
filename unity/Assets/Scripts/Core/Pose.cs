// proto3d/src/pose.js 의 자세 계산 (발 고정 걸음, 2관절 IK, 공격 동작). 스레드마다 따로 쓰는 임시 배열이라 여러 코어에서 동시에 돌려도 됨.
using System;
using static Wiw.M;
namespace Wiw {
  public enum Act { None, Slam, Swipe, Grab, Roar }
  public static class Pose {
    const float PI = MathF.PI, TAU = PI * 2;
    static float Sin(float a) => MathF.Sin(a); static float Cos(float a) => MathF.Cos(a);
    public static readonly float[][] T = { new[] { 0f, 0, 0 }, new[] { .4f, .1f, .42f }, new[] { .26f, .14f, .32f }, new[] { .24f, .62f, .35f }, new[] { .25f, 1.15f, .25f } };

    static void Ik(Span<float> L, int a, int m, int e, float tx, float ty, float tz, float l1, float l2, float px, float py, float pz) {
      a *= 3; m *= 3; e *= 3; float ax = L[a], ay = L[a + 1], az = L[a + 2], dx = tx - ax, dy = ty - ay, dz = tz - az, d = MathF.Max(Hyp(dx, dy, dz), 1e-4f);
      dx /= d; dy /= d; dz /= d; d = Clamp(d, MathF.Abs(l1 - l2) + .05f, (l1 + l2) * .995f);
      float c = (l1 * l1 + d * d - l2 * l2) / (2 * d), h = MathF.Sqrt(MathF.Max(0, l1 * l1 - c * c)), q = px * dx + py * dy + pz * dz;
      px -= dx * q; py -= dy * q; pz -= dz * q; float pl = Hyp(px, py, pz); if (pl == 0) pl = 1;
      L[m] = ax + dx * c + px / pl * h; L[m + 1] = ay + dy * c + py / pl * h; L[m + 2] = az + dz * c + pz / pl * h; L[e] = ax + dx * d; L[e + 1] = ay + dy * d; L[e + 2] = az + dz * d;
    }
    static (float z, float y) Step(float p, float duty, float S, float lift) {
      p -= MathF.Floor(p); if (p < duty) return (S * (.5f - p / duty), 0); float u = (p - duty) / (1 - duty); return (S * (Smooth(u) - .5f), lift * Sin(PI * u));
    }
    static void Torso(Span<float> L, RigDef r, float py, float pz, float th, float tw, float roll) {
      float c = Cos(tw), s = Sin(tw), cy = py + Sin(th) * r.spine, cz = pz + Cos(th) * r.spine;
      L[0] = c * r.sw; L[1] = cy + roll * r.sw; L[2] = cz - s * r.sw; L[3] = -c * r.sw; L[4] = cy - roll * r.sw; L[5] = cz + s * r.sw;
      L[6] = r.hw; L[7] = py - roll * r.hw * .7f; L[8] = pz + s * .3f * r.hw; L[9] = -r.hw; L[10] = py + roll * r.hw * .7f; L[11] = pz - s * .3f * r.hw;
    }

    static void Ape(Unit u, Span<float> L, ref Ex ex) {
      var R = RigDef.Ape; float m = u.mv, g = u.gal, ph = u.ph, t = u.time; const float wS = 1.9f * .6f, gS = 4 * .29f;
      float th = R.th0 + (.03f * Sin(ph * TAU * 2) - .02f) * m * (1 - g) + (-.2f + .24f * Cos(TAU * (ph - .8f))) * g + u.lean + Sin(t * 1.7f) * .015f;
      float py = .92f - .03f * m + .03f * Sin(ph * TAU * 2) * m * (1 - g) + (-.05f + .13f * Cos(TAU * (ph - .9f))) * g + Sin(t * 1.7f) * .012f + u.bob;
      float pz = -.58f + .08f * g, tw = .09f * Sin(ph * TAU) * m * (1 - g), roll = .05f * Sin(ph * TAU) * m * (1 - g), hp = .06f + .1f * g * Cos(TAU * (ph - .3f)), amp = m * (1 - g);
      Span<float> H = stackalloc float[6];
      for (int i = 0; i < 2; i++) {
        var a = Step(ph + i * .5f, .6f, wS, .22f); float z = a.z * amp, y = a.y * amp; a = Step(ph + i * .05f, .36f, gS, .62f); z += (a.z + .2f) * g; y += a.y * g;
        H[i * 3] = (i == 1 ? -1 : 1) * (.6f - .08f * g); H[i * 3 + 1] = .17f + y; H[i * 3 + 2] = .42f + z;
      }
      float w = 0; int hands = 0;
      if (u.act != Act.None) {
        var T3 = T[(int)u.act]; float a = T3[0], b = T3[1], c = T3[2], q = u.actT, sd = u.hand;
        w = q < a ? Smooth(q / (a * .7f)) : q < a + b + c * .35f ? 1 : 1 - Smooth((q - a - b - c * .35f) / (c * .65f)); float k = Clamp((q - a) / b, 0, 1);
        if (u.act == Act.Slam) {
          float e = k * k, zz = Lerp(.05f, 1.62f, Sin(e * PI / 2)); hands = 1;
          th = Lerp(th, Lerp(1.32f, .22f, e), w); py = Lerp(py, Lerp(.95f, .78f, e), w); pz = Lerp(pz, Lerp(-.3f, -.35f, e), w); hp = Lerp(hp, Lerp(-.25f, .35f, e), w);
          A(H, 0, w, Lerp(.42f, .24f, e), Lerp(3, .2f, e), zz); A(H, 1, w, Lerp(-.42f, -.24f, e), Lerp(3, .2f, e), zz);
        } else if (u.act == Act.Swipe) {
          float e = Smooth(k), an = Lerp(2.1f, -.9f, e); int i = sd > 0 ? 0 : 1; hands = i + 2;
          th = Lerp(th, .8f, w); py = Lerp(py, .86f, w); pz = Lerp(pz, -.4f, w); tw = Lerp(tw, sd * Lerp(.85f, -.75f, e), w); hp = Lerp(hp, .15f, w);
          A(H, i, w, sd * Sin(an) * 1.35f, Lerp(1.45f, .95f, Sin(e * PI)), .25f + Cos(an) * 1.35f);
        } else if (u.act == Act.Grab) {
          int i = sd > 0 ? 0 : 1; float up = Smooth(k / .5f), t2 = Smooth((k - .68f) / .14f); hands = i + 2;
          th = Lerp(th, Lerp(Lerp(.55f, 1.3f, up), .7f, t2), w); pz = Lerp(pz, -.32f, w); tw = Lerp(tw, sd * Lerp(Lerp(-.4f, .75f, up), -.6f, t2), w); hp = Lerp(hp, Lerp(.2f, -.15f, up), w);
          A(H, i, w, sd * Lerp(Lerp(.2f, .75f, up), .1f, t2), Lerp(Lerp(.95f, 2.85f, up), 1.7f, t2), Lerp(Lerp(1.35f, -.25f, up), 1.6f, t2));
        } else {
          th = Lerp(th, 1.28f, w); py = Lerp(py, .95f, w); pz = Lerp(pz, -.25f, w); hp = Lerp(hp, -.4f + .08f * Sin(q * 40), w); hands = 1;
          float b0 = MathF.Max(0, Sin(q * 21)), b1 = MathF.Max(0, -Sin(q * 21));
          A(H, 0, w, .34f, 1.55f + b0 * .12f, .72f + b0 * .42f); A(H, 1, w, -.34f, 1.55f + b1 * .12f, .72f + b1 * .42f); tw += (b1 - b0) * .12f * w;
        }
      }
      Torso(L, R, py, pz, th, tw, roll);
      for (int i = 0; i < 2; i++) {
        float s = i == 1 ? -1 : 1, up = w * (hands == 1 || hands == i + 2 ? 1 : 0);
        Ik(L, i, J.EA + i, J.WA + i, H[i * 3], H[i * 3 + 1], H[i * 3 + 2], R.a1, R.a2, s * .9f, -.1f * up, -.55f - .3f * up);
        var a = Step(ph + .5f + i * .5f, .6f, wS, .15f); float z = a.z * amp, y = a.y * amp; a = Step(ph + .53f + i * .05f, .3f, gS, .3f); z += (a.z + .32f) * g; y += a.y * g;
        Ik(L, J.HA + i, J.KA + i, J.FA + i, s * .4f, .1f + y, -.56f + z * (1 - w) + .1f * w, R.l1, R.l2, s * .45f, .1f, 1);
        Foot(ref ex, i, s * .12f, -y * 1.4f, 1);
      }
      ex.hx = Sin(u.look); ex.hy = .12f - hp; ex.hz = Cos(u.look); ex.rx = Cos(u.look); ex.ry = 0; ex.rz = -Sin(u.look);
    }
    static void A(Span<float> H, int i, float w, float x, float y, float z) { i *= 3; H[i] = Lerp(H[i], x, w); H[i + 1] = Lerp(H[i + 1], y, w); H[i + 2] = Lerp(H[i + 2], z, w); }
    static void Foot(ref Ex ex, int i, float x, float y, float z) { if (i == 0) { ex.ax = x; ex.ay = y; ex.az = z; } else { ex.bx = x; ex.by = y; ex.bz = z; } }

    static void Man(Unit u, Span<float> L, ref Ex ex, Span<float> gun) {
      var R = RigDef.Man; float m = u.mv, r = u.gal, ph = u.ph, t = u.time, aim = u.aim, fl = u.pan, duty = Lerp(.6f, .36f, r), S = Lerp(1.35f, 2.5f, r) * duty;
      float py = .795f - .02f * aim + MathF.Abs(Sin(ph * TAU)) * Lerp(.03f, .09f, r) * m + Sin(t * 2.2f) * .004f + u.bob, th = PI / 2 - Lerp(.03f, .26f, r) * m - .07f * aim + u.lean, tw = -.55f * aim + .16f * Sin(ph * TAU) * m;
      Torso(L, R, py, 0, th, tw, 0);
      for (int i = 0; i < 2; i++) {
        float s = i == 1 ? -1 : 1; var a = Step(ph + i * .5f, duty, S, Lerp(.14f, .34f, r)); float sz = aim * (1 - m) * (i == 1 ? -.2f : .2f);
        Ik(L, J.HA + i, J.KA + i, J.FA + i, s * Lerp(.13f, .15f, aim), .09f + a.y * m, a.z * m + sz, R.l1, R.l2, s * .12f, 0, 1); Foot(ref ex, i, s * .2f, -a.y * m * 2.2f, 1);
      }
      float cz = (L[2] + L[5]) / 2, cy = (L[1] + L[4]) / 2, rc = u.recoil, sw = Sin(ph * TAU) * m;
      float gx = Lerp(-.2f, -.1f, aim), gy = cy + Lerp(-.33f, .03f, aim) + rc * .03f, gz = cz + Lerp(.17f, .3f, aim) - rc * .1f, dx = Lerp(.72f, .03f, aim), dy = Lerp(.62f, rc * .25f + u.pump * .25f, aim), dz = Lerp(.42f, 1, aim);
      gx = Lerp(gx, -.34f, fl); gy = Lerp(gy, cy - .42f + MathF.Abs(sw) * .1f, fl); gz = Lerp(gz, cz + .1f + sw * .3f, fl); dx = Lerp(dx, 0, fl); dy = Lerp(dy, -.1f, fl); dz = Lerp(dz, 1, fl);
      float dl = Hyp(dx, dy, dz), f = .36f - u.pump * .14f; dx /= dl; dy /= dl; dz /= dl;
      Ik(L, J.SB, J.EB, J.WB, gx, gy, gz, R.a1, R.a2, -.8f, -.8f, -.3f);
      Ik(L, J.SA, J.EA, J.WA, Lerp(gx + dx * f, .36f + .12f * Sin(t * 17 + u.id), fl), Lerp(gy + dy * f - .05f, cy + .5f, fl), Lerp(gz + dz * f, cz + .1f + .12f * Cos(t * 17 + u.id), fl), R.a1, R.a2, .8f, -.8f, -.2f);
      gun[0] = L[24]; gun[1] = L[25] + .02f; gun[2] = L[26]; gun[3] = dx; gun[4] = dy; gun[5] = dz;
      ex.hx = -.12f * aim; ex.hy = 1; ex.hz = .05f + .1f * aim + .12f * m * r - u.lean * .5f; ex.rx = Cos(u.look); ex.ry = 0; ex.rz = -Sin(u.look);
    }

    // 자세를 월드 관절 배열 p에 씀. gun(6): 총 위치·방향
    public static void Animate(Unit u, float[] p, out Ex ex, Span<float> gun) {
      Span<float> L = stackalloc float[39]; ex = default; if (u.ape) Ape(u, L, ref ex); else Man(u, L, ref ex, gun);
      float c = Cos(u.yaw), s = Sin(u.yaw), k = u.scale;
      for (int i = 0; i < 39; i += 3) { float x = L[i], z = L[i + 2]; p[i] = u.x + k * (x * c + z * s); p[i + 1] = L[i + 1] * k; p[i + 2] = u.z + k * (-x * s + z * c); }
      Rot(ref ex.hx, ref ex.hz, c, s); Rot(ref ex.ax, ref ex.az, c, s); Rot(ref ex.bx, ref ex.bz, c, s); Rot(ref ex.rx, ref ex.rz, c, s);
      if (!u.ape) { Rot(ref gun[0], ref gun[2], c, s); Rot(ref gun[3], ref gun[5], c, s); gun[0] = gun[0] * k + u.x; gun[1] *= k; gun[2] = gun[2] * k + u.z; }
    }
    static void Rot(ref float x, ref float z, float c, float s) { float a = x; x = a * c + z * s; z = -a * s + z * c; }
    static readonly float[] GR = MakeGR(); static float[] MakeGR() { var f = new float[12]; RigDef.Frame(f, 0, 0, 0, 0, 0, 1, 0, 1, 0); return f; }
    public static void GunMatrix(ReadOnlySpan<float> g, float[] d, int o, float s) { Span<float> F = stackalloc float[12]; RigDef.Frame(F, g[0], g[1], g[2], g[3], g[4], g[5], 0, 1, 0); RigDef.Put(d, o, F, GR, s); }
  }
}
