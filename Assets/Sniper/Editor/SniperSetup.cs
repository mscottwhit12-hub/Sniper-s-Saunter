// Menu: Sniper > Create Web Demo Scene   (makes Assets/Sniper/SniperDemo.unity, adds it to Build Profiles)
//       Sniper > Configure Web Build (WebGPU + WebGL 2 fallback)
using System;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;

namespace Sniper.EditorTools
{
    public static class SniperSetup
    {
        public const string ScenePath = "Assets/Sniper/SniperDemo.unity";

        [MenuItem("Sniper/Create Web Demo Scene", priority = 40)]
        public static void CreateScene()
        {
            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return;
            CreateSceneHeadless();
        }

        public static void CreateSceneHeadless()
        {
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            var camGo = new GameObject("Main Camera") { tag = "MainCamera" };
            camGo.AddComponent<Camera>();
            camGo.AddComponent<AudioListener>();
            camGo.transform.position = new Vector3(0, 0.5f, -1.5f);
            if (!System.IO.File.Exists(SniperAssets.PrefabPath)) SniperAssets.RebuildAll();
            var demo = new GameObject("WalkDemo").AddComponent<WalkDemo>();
            demo.sniperPrefab = AssetDatabase.LoadAssetAtPath<GameObject>(SniperAssets.PrefabPath);
            demo.lowPolyPrefab = AssetDatabase.LoadAssetAtPath<GameObject>(SniperAssets.LowPolyPrefabPath);
            demo.polyPrefab = AssetDatabase.LoadAssetAtPath<GameObject>(SniperAssets.PolyPrefabPath);
            demo.skel2Prefab = AssetDatabase.LoadAssetAtPath<GameObject>(SniperAssets.Skel2PrefabPath);
            demo.worldMat = AssetDatabase.LoadAssetAtPath<Material>(SniperAssets.WorldMatPath);
            demo.refAtlas = AssetDatabase.LoadAssetAtPath<Texture2D>("Assets/Sniper/Reference/walk_ref_atlas.jpg");
            if (!demo.sniperPrefab || !demo.worldMat) Debug.LogError("Sniper: generated prefab/material missing. Run Sniper > Rebuild Sniper.");
            EditorSceneManager.SaveScene(scene, ScenePath);

            var list = EditorBuildSettings.scenes.Where(s => s.path != ScenePath).ToList();
            list.Insert(0, new EditorBuildSettingsScene(ScenePath, true));
            EditorBuildSettings.scenes = list.ToArray();

            if (GraphicsSettings.defaultRenderPipeline == null)
                Debug.LogWarning("Sniper: no URP asset is active. Create the project from the Universal 3D template, or assign a URP asset in Project Settings > Graphics.");
            Debug.Log("Sniper: demo scene created at " + ScenePath + ". Press Play.");
        }

        [MenuItem("Sniper/Configure Web Build (WebGPU + WebGL 2 fallback)", priority = 41)]
        public static void ConfigureWeb()
        {
            var apis = new System.Collections.Generic.List<GraphicsDeviceType>();
            // GraphicsDeviceType.WebGPU only exists on Unity 6.1+; resolve by name so this compiles everywhere.
            if (Enum.TryParse("WebGPU", out GraphicsDeviceType webgpu)) apis.Add(webgpu);
            else Debug.LogWarning("Sniper: this editor has no WebGPU backend (needs Unity 6.1 or newer). Using WebGL 2 only.");
            apis.Add(GraphicsDeviceType.OpenGLES3); // = WebGL 2
            PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.WebGL, false);
            PlayerSettings.SetGraphicsAPIs(BuildTarget.WebGL, apis.ToArray());
            PlayerSettings.colorSpace = ColorSpace.Linear;
            PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Brotli;
            PlayerSettings.WebGL.decompressionFallback = true; // works on static hosts that don't send Content-Encoding
            PlayerSettings.runInBackground = true;
            PlayerSettings.WebGL.dataCaching = true;            // repeat visits load the data file from the browser cache
            PlayerSettings.WebGL.template = "PROJECT:Sniper";      // Assets/WebGLTemplates/Sniper: canvas fills the window, real fullscreen
            PlayerSettings.SplashScreen.show = false;           // Unity 6: no mandatory splash; saves its 2.8 MB logo + the splash time
            Debug.Log("Sniper: Web graphics APIs set to " + string.Join(", ", apis) + ". Switch platform to Web in Build Profiles, then Build.");
        }
    }
}
