Shader "Wiw/Ground" { Properties { _MainTex("t", 2D) = "white" {} _Color("c", Color) = (1,1,1,1) }
  SubShader { Tags { "RenderType"="Opaque" } CGPROGRAM
    #pragma surface surf Lambert fullforwardshadows addshadow
    sampler2D _MainTex; fixed4 _Color; struct Input { float2 uv_MainTex; };
    void surf(Input i, inout SurfaceOutput o) { o.Albedo = tex2D(_MainTex, i.uv_MainTex).rgb * _Color.rgb; }
  ENDCG } }
