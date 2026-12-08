// Headless build entry for CI (GameCI buildMethod). Makes sure the project has a URP asset,
// the demo scene and the Web graphics APIs, then builds the Web player.
//   Unity -batchmode -executeMethod Sniper.EditorTools.SniperBuild.BuildWeb -customBuildPath build/WebGL/Sniper
using System;
using System.IO;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace Sniper.EditorTools
{
    public static class SniperBuild
    {
        const string RenderDir = "Assets/Sniper/Rendering";

        [MenuItem("Sniper/Ensure URP Asset")]
        public static void EnsureUrp()
        {
            if (GraphicsSettings.defaultRenderPipeline is UniversalRenderPipelineAsset) return;
            Directory.CreateDirectory(RenderDir);
            var rendererPath = RenderDir + "/SniperRenderer.asset";
            var pipePath = RenderDir + "/SniperURP.asset";
            var renderer = AssetDatabase.LoadAssetAtPath<UniversalRendererData>(rendererPath);
            if (!renderer)
            {
                renderer = ScriptableObject.CreateInstance<UniversalRendererData>();
                AssetDatabase.CreateAsset(renderer, rendererPath);
            }
            var pipe = AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(pipePath);
            if (!pipe)
            {
                pipe = UniversalRenderPipelineAsset.Create(renderer);
                pipe.shadowDistance = 12f;
                pipe.shadowCascadeCount = 2;
                pipe.msaaSampleCount = 4;
                pipe.supportsHDR = true;
                AssetDatabase.CreateAsset(pipe, pipePath);
            }
            AssetDatabase.SaveAssets();
            GraphicsSettings.defaultRenderPipeline = pipe;
            for (int i = 0; i < QualitySettings.names.Length; i++)
            {
                QualitySettings.SetQualityLevel(i, false);
                QualitySettings.renderPipeline = pipe;
            }
            AssetDatabase.SaveAssets();
            Debug.Log("Sniper: URP asset created and assigned.");
        }

        public static void BuildWeb()
        {
            try
            {
                EnsureUrp();
                SniperAssets.RebuildAll();
                SniperSetup.CreateSceneHeadless();
                SniperSetup.ConfigureWeb();
                PlayerSettings.productName = "Sniper's Saunter";
                PlayerSettings.companyName = "Sniper";

                string path = Arg("-customBuildPath") ?? "build/WebGL/Sniper";
                var opts = new BuildPlayerOptions
                {
                    scenes = new[] { SniperSetup.ScenePath },
                    locationPathName = path,
                    target = BuildTarget.WebGL,
                    options = BuildOptions.None
                };
                var report = BuildPipeline.BuildPlayer(opts);
                Debug.Log($"Sniper build: {report.summary.result}, {report.summary.totalErrors} errors, {report.summary.totalSize / (1024 * 1024)} MB at {path}");
                if (report.summary.result != BuildResult.Succeeded) { EditorApplication.Exit(1); return; }
                try
                {
                    SniperAssets.DumpPoses("build/preview/poses.bin");
                    if (File.Exists(SniperAssets.LowPolyCat.MeshBytes)) SniperAssets.DumpPoses("build/preview/poses_lowpoly.bin", cat: SniperAssets.LowPolyCat);
                    if (File.Exists(SniperAssets.PolyCat.MeshBytes)) SniperAssets.DumpPoses("build/preview/poses_poly.bin", cat: SniperAssets.PolyCat);
                }
                catch (Exception e) { Debug.LogError("Sniper preview dump failed (build is fine): " + e); }
            }
            catch (Exception e)
            {
                Debug.LogError("Sniper build failed: " + e);
                EditorApplication.Exit(1);
            }
        }

        static string Arg(string name)
        {
            var a = Environment.GetCommandLineArgs();
            for (int i = 0; i < a.Length - 1; i++) if (a[i] == name) return a[i + 1];
            return null;
        }
    }
}
