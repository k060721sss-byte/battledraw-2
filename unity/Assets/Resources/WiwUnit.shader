// 웹판 rig.js의 재질: 두 톤 명암 + 굵은 외곽선. 뼈 행렬은 버퍼에서 읽음.
Shader "Wiw/Unit" {
  CGINCLUDE
  #include "UnityCG.cginc"
  #define UNITY_INDIRECT_DRAW_ARGS IndirectDrawIndexedArgs
  #include "UnityIndirect.cginc"
  struct Inst { float row, flash, shade, pad; };
  StructuredBuffer<float4> _Bones; StructuredBuffer<Inst> _Inst; float _Stride; float4 _Mix; float _OutK;
  struct A { float3 p:POSITION; float3 n:NORMAL; float4 c:COLOR; float4 s:TEXCOORD0; float2 m:TEXCOORD1; uint id:SV_InstanceID; };
  void Skin(A v, Inst q, out float3 p, out float3 n) {
    uint b = (uint)(q.row + .5) * (uint)_Stride, a = b + (uint)(v.s.x + .5) * 3, c = b + (uint)(v.s.y + .5) * 3; float w = v.s.z;
    float4 x = lerp(_Bones[c], _Bones[a], w), y = lerp(_Bones[c + 1], _Bones[a + 1], w), z = lerp(_Bones[c + 2], _Bones[a + 2], w), P = float4(v.p, 1);
    p = float3(-dot(x, P), dot(y, P), dot(z, P)); n = normalize(float3(-dot(x.xyz, v.n), dot(y.xyz, v.n), dot(z.xyz, v.n)));   // x 뒤집기: 웹(오른손 좌표) → 유니티(왼손 좌표)
  }
  Inst Get(uint id) { InitIndirectDrawArgs(0); return _Inst[GetIndirectInstanceID(id)]; }
  ENDCG
  SubShader {
    Tags { "RenderType"="Opaque" "Queue"="Geometry" }
    Pass { Name "LINE" Cull Front
      CGPROGRAM
      #pragma vertex vert
      #pragma fragment frag
      #pragma target 4.5
      #pragma multi_compile_fog
      struct O { float4 pos:SV_POSITION; UNITY_FOG_COORDS(0) };
      O vert(A i) { O o; Inst q = Get(i.id); float3 p, n; Skin(i, q, p, n); p += n * clamp(distance(_WorldSpaceCameraPos, p) * _OutK, .008, .075); o.pos = i.s.w < .5 ? float4(2, 2, 2, 1) : UnityWorldToClipPos(p); UNITY_TRANSFER_FOG(o, o.pos); return o; }
      fixed4 frag(O i) : SV_Target { fixed4 c = fixed4(.0103, .0103, .0103, 1); UNITY_APPLY_FOG(i.fogCoord, c); return c; }
      ENDCG
    }
    Pass { Tags { "LightMode"="ForwardBase" } Cull Back
      CGPROGRAM
      #pragma vertex vert
      #pragma fragment frag
      #pragma target 4.5
      #pragma multi_compile_fwdbase nolightmap nodirlightmap nodynlightmap novertexlight
      #pragma multi_compile_fog
      #include "Lighting.cginc"
      #include "AutoLight.cginc"
      struct O { float4 pos:SV_POSITION; float3 c:TEXCOORD0; float3 n:TEXCOORD1; float3 fx:TEXCOORD2; float3 w:TEXCOORD5; SHADOW_COORDS(3) UNITY_FOG_COORDS(4) };
      struct V { float4 vertex; };
      O vert(A i) { O o; Inst q = Get(i.id); Skin(i, q, o.w, o.n); o.pos = UnityWorldToClipPos(o.w); o.c = i.c.rgb; o.fx = float3(q.flash, q.shade, i.m.x); V v; v.vertex = float4(o.w, 1); TRANSFER_SHADOW(o); UNITY_TRANSFER_FOG(o, o.pos); return o; }
      fixed4 frag(O i) : SV_Target {
        float3 n = normalize(i.n), a = lerp(i.c, _Mix.rgb, smoothstep(.47, .53, i.fx.z)) * i.fx.y; float d = dot(n, _WorldSpaceLightPos0.xyz) * .5 + .5, t = d < .334 ? .588 : d < .5 ? .804 : 1;
        UNITY_LIGHT_ATTENUATION(s, i, i.w);
        float3 sky = lerp(float3(.62, .57, .33), float3(.9, .98, 1), n.y * .5 + .5) * .49, col = a * (sky + _LightColor0.rgb * t * s * .80); col = lerp(col, 1, i.fx.x); fixed4 c = fixed4(col, 1); UNITY_APPLY_FOG(i.fogCoord, c); return c; }
      ENDCG
    }
    Pass { Tags { "LightMode"="ShadowCaster" } Cull Back
      CGPROGRAM
      #pragma vertex vert
      #pragma fragment frag
      #pragma target 4.5
      #pragma multi_compile_shadowcaster
      float4 vert(A i) : SV_POSITION { Inst q = Get(i.id); float3 p, n; Skin(i, q, p, n); p -= n * .02; return UnityApplyLinearShadowBias(UnityWorldToClipPos(p)); }
      fixed4 frag() : SV_Target { return 0; }
      ENDCG
    }
  }
}
