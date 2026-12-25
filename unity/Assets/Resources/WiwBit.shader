// 먼지·총알·체력바·유령처럼 단순한 것들: 위치·방향·크기·색만 버퍼로
Shader "Wiw/Bit" {
  SubShader { Tags { "Queue"="Geometry+10" } Cull Off
    Pass { CGPROGRAM
      #pragma vertex vert
      #pragma fragment frag
      #pragma target 4.5
      #include "UnityCG.cginc"
      #define UNITY_INDIRECT_DRAW_ARGS IndirectDrawIndexedArgs
      #include "UnityIndirect.cginc"
      struct B { float4 p, x, y, z, c; }; StructuredBuffer<B> _Bits;
      struct O { float4 pos:SV_POSITION; float4 c:COLOR; };
      O vert(float3 p:POSITION, float3 n:NORMAL, uint id:SV_InstanceID) { InitIndirectDrawArgs(0); B b = _Bits[GetIndirectInstanceID(id)]; O o; float3 w = b.p.xyz + b.x.xyz * p.x + b.y.xyz * p.y + b.z.xyz * p.z; o.pos = UnityWorldToClipPos(w); o.c = b.c; o.c.rgb *= lerp(1, .78 + .22 * saturate(n.y + .5), b.p.w); return o; }
      fixed4 frag(O i) : SV_Target { return i.c; }
      ENDCG }
  }
}
