// Menu: Sniper > Create Demo Scene   (makes Assets/Sniper/SniperDemo.unity, adds it to Build Profiles)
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

        [MenuItem("Sniper/Create Demo Scene")]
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
            var demo = new GameObject("SniperDemo").AddComponent<SniperDemo>();
            demo.litShader = AssetDatabase.LoadAssetAtPath<Shader>("Assets/Sniper/Shaders/SniperVertexColorLit.shader");
            demo.overlayShader = AssetDatabase.LoadAssetAtPath<Shader>("Assets/Sniper/Shaders/SniperOverlay.shader");
            if (!demo.litShader || !demo.overlayShader)
                Debug.LogError("Sniper: shaders not found under Assets/Sniper/Shaders. Did the folder import fully?");
            EditorSceneManager.SaveScene(scene, ScenePath);

            var list = EditorBuildSettings.scenes.Where(s => s.path != ScenePath).ToList();
            list.Insert(0, new EditorBuildSettingsScene(ScenePath, true));
            EditorBuildSettings.scenes = list.ToArray();

            if (GraphicsSettings.defaultRenderPipeline == null)
                Debug.LogWarning("Sniper: no URP asset is active. Create the project from the Universal 3D template, or assign a URP asset in Project Settings > Graphics.");
            Debug.Log("Sniper: demo scene created at " + ScenePath + ". Press Play.");
        }

        [MenuItem("Sniper/Configure Web Build (WebGPU + WebGL 2 fallback)")]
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
            Debug.Log("Sniper: Web graphics APIs set to " + string.Join(", ", apis) + ". Switch platform to Web in Build Profiles, then Build.");
        }
    }
}
