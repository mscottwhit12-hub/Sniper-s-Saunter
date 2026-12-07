// See-through fur for the skeleton view: vertex colour, faint face-on, stronger at the silhouette (fresnel).
Shader "Sniper/Ghost"
{
    Properties
    {
        _Alpha ("Face-on opacity", Float) = 0.10
        _Edge ("Edge opacity", Float) = 0.55
    }
    SubShader
    {
        Tags { "RenderType"="Transparent" "RenderPipeline"="UniversalPipeline" "Queue"="Transparent" }
        Pass
        {
            Name "Ghost"
            Tags { "LightMode"="UniversalForward" }
            Blend SrcAlpha OneMinusSrcAlpha
            ZWrite Off
            Cull Back
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            CBUFFER_START(UnityPerMaterial)
                half _Alpha; half _Edge;
            CBUFFER_END
            struct Attributes { float4 positionOS : POSITION; float3 normalOS : NORMAL; half4 color : COLOR; };
            struct Varyings { float4 positionCS : SV_POSITION; float3 positionWS : TEXCOORD0; float3 normalWS : TEXCOORD1; half4 color : COLOR; };
            Varyings vert (Attributes i)
            {
                Varyings o;
                VertexPositionInputs p = GetVertexPositionInputs(i.positionOS.xyz);
                o.positionCS = p.positionCS; o.positionWS = p.positionWS;
                o.normalWS = TransformObjectToWorldNormal(i.normalOS);
                o.color = half4(pow(max(i.color.rgb, 0.0h), 2.2h), 1);
                return o;
            }
            half4 frag (Varyings i) : SV_Target
            {
                float3 n = normalize(i.normalWS); float3 v = normalize(GetWorldSpaceViewDir(i.positionWS));
                half f = pow(1.0h - saturate(abs(dot(n, v))), 2.0h);
                return half4(i.color.rgb, lerp(_Alpha, _Edge, f));
            }
            ENDHLSL
        }
    }
}
