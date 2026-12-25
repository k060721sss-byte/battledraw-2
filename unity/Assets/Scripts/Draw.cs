// 대량 그리기: 뼈 행렬 버퍼 하나 + 종류·거리 단계마다 간접 그리기 한 번
using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
namespace Wiw {
  public class Batch<T> where T : struct {
    public T[] a; public int n; GraphicsBuffer buf, cmd; readonly GraphicsBuffer.IndirectDrawIndexedArgs[] args = new GraphicsBuffer.IndirectDrawIndexedArgs[1]; readonly Mesh mesh; readonly string name; readonly int stride; public MaterialPropertyBlock mp = new(); public bool still;
    public Batch(Mesh m, string buffer, int stride, int cap) { mesh = m; name = buffer; this.stride = stride; a = new T[cap]; cmd = new GraphicsBuffer(GraphicsBuffer.Target.IndirectArguments, 1, GraphicsBuffer.IndirectDrawIndexedArgs.size); }
    public void Add(in T v) { if (n == a.Length) Array.Resize(ref a, n * 2); a[n++] = v; }
    bool sent;
    public void Draw(Material mat, bool shadow) {
      if (n == 0) return;
      if (buf == null || buf.count < a.Length) { buf?.Release(); buf = new GraphicsBuffer(GraphicsBuffer.Target.Structured, a.Length, stride); sent = false; }
      if (!still || !sent) { buf.SetData(a, 0, 0, n); args[0].indexCountPerInstance = mesh.GetIndexCount(0); args[0].instanceCount = (uint)n; cmd.SetData(args); sent = true; }
      mp.SetBuffer(name, buf);
      var rp = new RenderParams(mat) { worldBounds = new Bounds(Vector3.zero, Vector3.one * 2000), matProps = mp, shadowCastingMode = shadow ? ShadowCastingMode.On : ShadowCastingMode.Off, receiveShadows = true };
      Graphics.RenderMeshIndirect(rp, mesh, cmd, 1);
    }
    public void Free() { buf?.Release(); cmd?.Release(); }
  }
  public struct Inst { public float row, flash, shade, pad; }
  public struct Bit { public Vector4 p, x, y, z, c; }

  public class Rig {
    public float[] data; public readonly int w; public Batch<Inst>[] lod; GraphicsBuffer bones; readonly Material mat; readonly Stack<int> free = new(); int top; public bool still; bool sent;
    public Rig(string name, int lods, int bonesN, int cap, Color mix) {
      w = bonesN * 12; data = new float[cap * w]; mat = new Material(Resources.Load<Shader>("WiwUnit")); mat.SetFloat("_Stride", bonesN * 3); mat.SetFloat("_OutK", .0021f); mat.SetColor("_Mix", mix);
      lod = new Batch<Inst>[lods]; for (int i = 0; i < lods; i++) lod[i] = new Batch<Inst>(Load(name + i), "_Inst", 16, 256);
    }
    static Mesh Load(string n) {   // 웹판에서 뽑은 모델
      var b = Resources.Load<TextAsset>(n).bytes; var f = new float[b.Length / 4]; Buffer.BlockCopy(b, 0, f, 0, b.Length); int vn = BitConverter.ToInt32(b, 0), In = BitConverter.ToInt32(b, 4);
      var p = new Vector3[vn]; var q = new Vector3[vn]; var c = new Color[vn]; var s = new List<Vector4>(vn); var m = new List<Vector2>(vn);
      for (int i = 0, o = 2; i < vn; i++, o += 15) { p[i] = new(f[o], f[o + 1], f[o + 2]); q[i] = new(f[o + 3], f[o + 4], f[o + 5]); c[i] = new(f[o + 6], f[o + 7], f[o + 8], 1); s.Add(new(f[o + 9], f[o + 10], f[o + 11], f[o + 12])); m.Add(new(f[o + 13], 0)); }
      var idx = new int[In]; int k = 8 + vn * 60; for (int i = 0; i < In; i += 3) { idx[i] = BitConverter.ToInt32(b, k + i * 4); idx[i + 1] = BitConverter.ToInt32(b, k + i * 4 + 8); idx[i + 2] = BitConverter.ToInt32(b, k + i * 4 + 4); }
      var M = new Mesh { name = n, indexFormat = IndexFormat.UInt32 }; M.SetVertices(p); M.SetNormals(q); M.SetColors(c); M.SetUVs(0, s); M.SetUVs(1, m); M.SetIndices(idx, MeshTopology.Triangles, 0); return M;
    }
    public int Alloc() { if (free.Count > 0) return free.Pop(); if ((top + 1) * w > data.Length) Array.Resize(ref data, data.Length * 2); return top++; }
    public void Release(int r) => free.Push(r);
    public void Clear() { free.Clear(); top = 0; }
    public void Begin() { foreach (var l in lod) l.n = 0; }
    public void Add(int row, int lv, float flash, float shade) => lod[Math.Min(lv, lod.Length - 1)].Add(new Inst { row = row, flash = flash, shade = shade });
    public void End() {
      if (top == 0) return; int cap = data.Length / 4;
      if (bones == null || bones.count < cap) { bones?.Release(); bones = new GraphicsBuffer(GraphicsBuffer.Target.Structured, cap, 16); sent = false; }
      if (!still || !sent) { bones.SetData(data, 0, 0, top * w); sent = true; }
      foreach (var l in lod) { l.mp.SetBuffer("_Bones", bones); l.Draw(mat, true); }
    }
    public void Free() { bones?.Release(); foreach (var l in lod) l.Free(); }
  }
}
