// URP shader: vertex-colour albedo, wrapped diffuse from the main light with soft shadows,
// SH ambient, a soft rim (reads as fur against the sky) and optional spec. _Unlit for sky props, _Flat for faceted bodies.
Shader "Sniper/VertexColorLit"
{
    Properties
    {
        _Tint ("Tint", Color) = (1,1,1,1)
        _Unlit ("Unlit", Float) = 0
        _Spec ("Specular", Float) = 0
        _Rim ("Rim", Float) = 0.12
        _Flat ("Flat facets (normal from the triangle)", Float) = 0
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" "Queue"="Geometry" }

        Pass
        {
            Name "ForwardLit"
            Tags { "LightMode"="UniversalForward" }
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE _MAIN_LIGHT_SHADOWS_SCREEN
            #pragma multi_compile_fragment _ _SHADOWS_SOFT _SHADOWS_SOFT_LOW _SHADOWS_SOFT_MEDIUM _SHADOWS_SOFT_HIGH
            #pragma multi_compile_fog
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"

            CBUFFER_START(UnityPerMaterial)
                half4 _Tint; half _Unlit; half _Spec; half _Rim; half _Flat;
            CBUFFER_END

            struct Attributes { float4 positionOS : POSITION; float3 normalOS : NORMAL; half4 color : COLOR; };
            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float3 positionWS : TEXCOORD0;
                float3 normalWS : TEXCOORD1;
                half4 color : COLOR;
                float fog : TEXCOORD2;
            };

            Varyings vert (Attributes i)
            {
                Varyings o;
                VertexPositionInputs p = GetVertexPositionInputs(i.positionOS.xyz);
                o.positionCS = p.positionCS;
                o.positionWS = p.positionWS;
                o.normalWS = TransformObjectToWorldNormal(i.normalOS);
                o.color = half4(pow(max(i.color.rgb, 0.0h), 2.2h), i.color.a) * _Tint;   // vertex colours are authored in sRGB; project is Linear
                o.fog = ComputeFogFactor(p.positionCS.z);
                return o;
            }

            half4 frag (Varyings i) : SV_Target
            {
                half3 albedo = i.color.rgb;
                if (_Unlit > 0.5h) return half4(MixFog(albedo, i.fog), 1);
                float3 n = normalize(i.normalWS);
                if (_Flat > 0.5h)
                {
                    // low-poly look: light each triangle with its own plane normal. The mesh carries smooth normals so
                    // the shadow pass's normal bias moves shared corners together (no light leaking between facets)
                    float3 fn = normalize(cross(ddy(i.positionWS), ddx(i.positionWS)));
                    n = dot(fn, n) < 0 ? -fn : fn;
                }
                Light L = GetMainLight(TransformWorldToShadowCoord(i.positionWS));
                half ndl = dot(n, L.direction);
                half wrap = saturate((ndl + 0.3h) / 1.3h);
                // shadows only count on faces turned well toward the light: on grazing faces (the cat's flank under a high
                // sun) the body's own bulges throw long hard-edged shadows that read as dark stains, and the wrapped
                // diffuse already darkens those faces smoothly. The ground (ndl ~.67) keeps its full shadows.
                half sh = lerp(1.0h, L.shadowAttenuation, smoothstep(0.25h, 0.55h, ndl));
                half3 direct = L.color * wrap * sh * L.distanceAttenuation;
                half3 ambient = SampleSH(n);
                float3 v = normalize(GetWorldSpaceViewDir(i.positionWS));
                half rim = pow(1.0h - saturate(dot(n, v)), 3.0h) * _Rim * (0.4h + 0.6h * sh);
                half3 hv = normalize(L.direction + v);
                half spec = pow(saturate(dot(n, hv)), 40.0h) * _Spec * sh;
                half3 c = albedo * (direct + ambient) + (rim + spec) * L.color;
                return half4(MixFog(c, i.fog), 1);
            }
            ENDHLSL
        }

        Pass
        {
            Name "ShadowCaster"
            Tags { "LightMode"="ShadowCaster" }
            ZWrite On ZTest LEqual ColorMask 0
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_vertex _ _CASTING_PUNCTUAL_LIGHT_SHADOW
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Shadows.hlsl"

            CBUFFER_START(UnityPerMaterial)
                half4 _Tint; half _Unlit; half _Spec; half _Rim; half _Flat;
            CBUFFER_END
            float3 _LightDirection;
            float3 _LightPosition;

            struct Attributes { float4 positionOS : POSITION; float3 normalOS : NORMAL; };
            struct Varyings { float4 positionCS : SV_POSITION; };

            Varyings vert (Attributes i)
            {
                Varyings o;
                float3 ws = TransformObjectToWorld(i.positionOS.xyz);
                float3 nws = TransformObjectToWorldNormal(i.normalOS);
            #if _CASTING_PUNCTUAL_LIGHT_SHADOW
                float3 ld = normalize(_LightPosition - ws);
            #else
                float3 ld = _LightDirection;
            #endif
                float4 cs = TransformWorldToHClip(ApplyShadowBias(ws, nws, ld));
            #if UNITY_REVERSED_Z
                cs.z = min(cs.z, UNITY_NEAR_CLIP_VALUE);
            #else
                cs.z = max(cs.z, UNITY_NEAR_CLIP_VALUE);
            #endif
                o.positionCS = cs;
                return o;
            }
            half4 frag (Varyings i) : SV_Target { return 0; }
            ENDHLSL
        }

        Pass
        {
            Name "DepthOnly"
            Tags { "LightMode"="DepthOnly" }
            ZWrite On ColorMask R
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            CBUFFER_START(UnityPerMaterial)
                half4 _Tint; half _Unlit; half _Spec; half _Rim; half _Flat;
            CBUFFER_END
            struct Attributes { float4 positionOS : POSITION; };
            struct Varyings { float4 positionCS : SV_POSITION; };
            Varyings vert (Attributes i) { Varyings o; o.positionCS = TransformObjectToHClip(i.positionOS.xyz); return o; }
            half4 frag (Varyings i) : SV_Target { return 0; }
            ENDHLSL
        }
    }
    FallBack Off
}
