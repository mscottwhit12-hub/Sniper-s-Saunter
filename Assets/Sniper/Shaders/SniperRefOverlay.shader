// See-through reference video frame (one cell of an atlas), drawn on top of everything.
Shader "Sniper/RefOverlay"
{
    Properties
    {
        _MainTex ("Atlas", 2D) = "white" {}
        _Rect ("Cell (x, y, w, h)", Vector) = (0, 0, 1, 1)
        _Opacity ("Opacity", Float) = 0.45
    }
    SubShader
    {
        Tags { "RenderType"="Transparent" "Queue"="Overlay" "RenderPipeline"="UniversalPipeline" }
        Pass
        {
            Name "RefOverlay"
            Tags { "LightMode"="UniversalForward" }
            ZTest Always ZWrite Off Cull Off
            Blend SrcAlpha OneMinusSrcAlpha
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            TEXTURE2D(_MainTex); SAMPLER(sampler_MainTex);
            CBUFFER_START(UnityPerMaterial) float4 _MainTex_ST; float4 _Rect; half _Opacity; CBUFFER_END
            struct Attributes { float4 positionOS : POSITION; float2 uv : TEXCOORD0; };
            struct Varyings { float4 positionCS : SV_POSITION; float2 uv : TEXCOORD0; };
            Varyings vert (Attributes i) { Varyings o; o.positionCS = TransformObjectToHClip(i.positionOS.xyz); o.uv = _Rect.xy + i.uv * _Rect.zw; return o; }
            half4 frag (Varyings i) : SV_Target { half3 c = SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv).rgb; return half4(c, _Opacity); }
            ENDHLSL
        }
    }
}
