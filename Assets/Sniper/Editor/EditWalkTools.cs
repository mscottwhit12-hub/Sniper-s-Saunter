// "Sniper > Open Edit Walk Scene": Sniper looping in place, seen from the same low front angle as the
// reference video, with that video overlaid (see-through) and synced to the Animation window's time line.
// Coloured dots on the key bones: click one to select that bone, then rotate it (E) while the Animation
// window is recording. "Save walk for Claude" writes your keys to Assets/Sniper/Data/walk.json.
using System;
using System.IO;
using System.Reflection;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace Sniper.EditorTools
{
    [InitializeOnLoad]
    public static class EditWalkTools
    {
        public const string ScenePath = SniperAssets.Gen + "/EditWalk.unity";
        const string AtlasPath = "Assets/Sniper/Reference/walk_ref_atlas.jpg";
        const string OverlayMatPath = SniperAssets.Gen + "/RefOverlay.mat";

        static EditWalkTools()
        {
            SceneView.duringSceneGui += OnSceneGUI;
            EditorApplication.update += SyncTime;
        }

        [MenuItem("Sniper/Open Edit Walk Scene", priority = 1)]
        public static void Open()
        {
            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return;
            if (!File.Exists(SniperAssets.PrefabPath)) SniperAssets.RebuildAll();
            if (File.Exists(ScenePath)) EditorSceneManager.OpenScene(ScenePath);
            else CreateScene();
            var phys = UnityEngine.Object.FindFirstObjectByType<WalkPhysics>();
            if (phys != null) Selection.activeGameObject = phys.gameObject;
            EditorApplication.ExecuteMenuItem("Window/Animation/Animation");
            var sv = SceneView.lastActiveSceneView;
            if (sv != null) { sv.pivot = new Vector3(0, 0.16f, 0); sv.rotation = Quaternion.Euler(8, 140, 0); sv.size = 0.45f; sv.Repaint(); }
        }

        static void CreateScene()
        {
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            var walk = SniperAssets.LoadWalk();

            var sun = new GameObject("Sun").AddComponent<Light>();
            sun.type = LightType.Directional; sun.intensity = 1.2f; sun.shadows = LightShadows.Soft;
            sun.transform.rotation = Quaternion.Euler(48f, -35f, 0f);
            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = new Color(0.62f, 0.68f, 0.78f);
            RenderSettings.ambientEquatorColor = new Color(0.55f, 0.56f, 0.50f);
            RenderSettings.ambientGroundColor = new Color(0.32f, 0.30f, 0.24f);

            var floor = GameObject.CreatePrimitive(PrimitiveType.Plane);
            floor.name = "Floor"; floor.transform.localScale = Vector3.one * 0.4f;
            var floorMat = new Material(Shader.Find("Universal Render Pipeline/Lit")) { name = "Floor" };
            floorMat.SetColor("_BaseColor", new Color(0.50f, 0.56f, 0.45f));
            AssetDatabase.CreateAsset(floorMat, SniperAssets.Gen + "/Floor.mat");
            floor.GetComponent<MeshRenderer>().sharedMaterial = floorMat;
            UnityEngine.Object.DestroyImmediate(floor.GetComponent<Collider>());

            var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(SniperAssets.PrefabPath);
            var cat = (GameObject)PrefabUtility.InstantiatePrefab(prefab);
            cat.name = "Sniper";

            // camera estimated from the reference video: lens ~8 cm off the floor, level, face ~0.95 m away (frames used)
            var camGo = new GameObject("Reference Camera") { tag = "MainCamera" };
            var cam = camGo.AddComponent<Camera>();
            cam.fieldOfView = 42f; cam.nearClipPlane = 0.02f;
            cam.clearFlags = CameraClearFlags.SolidColor; cam.backgroundColor = new Color(0.70f, 0.78f, 0.86f);
            camGo.transform.position = new Vector3(0, 0.08f, 1.15f);
            camGo.transform.rotation = Quaternion.Euler(0, 180, 0);

            // overlay quad: the atlas cells are crops of the 640x360 video (x 240-440, y 20-280)
            var quad = GameObject.CreatePrimitive(PrimitiveType.Quad);
            quad.name = "Reference Video (overlay)";
            UnityEngine.Object.DestroyImmediate(quad.GetComponent<Collider>());
            quad.transform.SetParent(camGo.transform, false);
            float d = 0.5f, H = 2f * d * Mathf.Tan(cam.fieldOfView * 0.5f * Mathf.Deg2Rad);
            float qh = H * 260f / 360f, qw = qh * 200f / 260f;
            quad.transform.localPosition = new Vector3(0, H * (0.5f - 150f / 360f), d);
            quad.transform.localScale = new Vector3(qw, qh, 1);
            var om = new Material(Shader.Find("Sniper/RefOverlay")) { name = "RefOverlay" };
            AssetDatabase.CreateAsset(om, OverlayMatPath);
            quad.GetComponent<MeshRenderer>().sharedMaterial = om;
            var ov = quad.AddComponent<RefOverlay>();
            ov.atlas = AssetDatabase.LoadAssetAtPath<Texture2D>(AtlasPath);
            ov.clipPeriod = walk.period;
            ov.source = cat.GetComponent<Animator>();

            EditorSceneManager.SaveScene(scene, ScenePath);
        }

        // ---- keep the reference video on the Animation window's time line
        static Type animWinType; static PropertyInfo timeProp;
        static void SyncTime()
        {
            if (Application.isPlaying) return;
            if (animWinType == null)
            {
                animWinType = typeof(EditorWindow).Assembly.GetType("UnityEditor.AnimationWindow");
                if (animWinType != null) timeProp = animWinType.GetProperty("time", BindingFlags.Public | BindingFlags.Instance);
            }
            if (animWinType == null || timeProp == null) return;
            var wins = Resources.FindObjectsOfTypeAll(animWinType);
            if (wins.Length == 0) return;
            float t;
            try { t = (float)timeProp.GetValue(wins[0]); } catch { return; }
            if (Mathf.Abs(t - RefOverlay.EditorTime) > 1e-4f)
            {
                RefOverlay.EditorTime = t;
                foreach (var o in UnityEngine.Object.FindObjectsByType<RefOverlay>(FindObjectsSortMode.None)) EditorUtility.SetDirty(o);
                SceneView.RepaintAll();
                UnityEditorInternal.InternalEditorUtility.RepaintAllViews();
            }
        }

        // ---- bone handles + save button
        static readonly (string bone, Color col)[] Handles_ =
        {
            ("Pelvis", new Color(1f, 0.85f, 0.1f)), ("Lumbar3", new Color(0.2f, 0.9f, 1f)), ("Thoracic2", new Color(0.2f, 0.9f, 1f)),
            ("Lumbar6", new Color(0.2f, 0.9f, 1f)), ("Thoracic5", new Color(0.2f, 0.9f, 1f)),
            ("Neck4", new Color(1f, 0.3f, 0.9f)), ("Neck2", new Color(1f, 0.3f, 0.9f)), ("Head", new Color(1f, 0.3f, 0.9f)),
            ("ScapulaL", new Color(1f, 0.25f, 0.2f)), ("HumerusL", new Color(1f, 0.25f, 0.2f)), ("ForearmL", new Color(1f, 0.25f, 0.2f)), ("CarpalL", new Color(1f, 0.25f, 0.2f)), ("ToesFL", new Color(1f, 0.25f, 0.2f)),
            ("ScapulaR", new Color(0.25f, 0.45f, 1f)), ("HumerusR", new Color(0.25f, 0.45f, 1f)), ("ForearmR", new Color(0.25f, 0.45f, 1f)), ("CarpalR", new Color(0.25f, 0.45f, 1f)), ("ToesFR", new Color(0.25f, 0.45f, 1f)),
            ("FemurL", new Color(1f, 0.55f, 0.1f)), ("TibiaL", new Color(1f, 0.55f, 0.1f)), ("HockL", new Color(1f, 0.55f, 0.1f)), ("ToesHL", new Color(1f, 0.55f, 0.1f)),
            ("FemurR", new Color(0.2f, 0.85f, 0.3f)), ("TibiaR", new Color(0.2f, 0.85f, 0.3f)), ("HockR", new Color(0.2f, 0.85f, 0.3f)), ("ToesHR", new Color(0.2f, 0.85f, 0.3f)),
            ("Tail01", Color.white), ("Tail04", Color.white), ("Tail08", Color.white), ("Tail12", Color.white),
            ("Ear1L", new Color(0.8f, 0.6f, 1f)), ("Ear1R", new Color(0.8f, 0.6f, 1f)), ("Jaw", new Color(1f, 0.6f, 0.6f)),
        };

        static void OnSceneGUI(SceneView sv)
        {
            if (!EditorSceneManager.GetActiveScene().path.Equals(ScenePath, StringComparison.OrdinalIgnoreCase)) return;
            var phys = UnityEngine.Object.FindFirstObjectByType<WalkPhysics>();
            if (phys == null) return;
            var zt = Handles.zTest; Handles.zTest = UnityEngine.Rendering.CompareFunction.Always;
            foreach (var (bone, col) in Handles_)
            {
                var t = Find(phys.transform, bone); if (t == null) continue;
                bool sel = Selection.activeTransform == t;
                Handles.color = sel ? Color.white : col;
                float size = HandleUtility.GetHandleSize(t.position) * (sel ? 0.09f : 0.06f);
                if (Handles.Button(t.position, Quaternion.identity, size, size * 1.3f, Handles.SphereHandleCap))
                {
                    Selection.activeTransform = t;
                    Tools.current = Tool.Rotate;
                }
                if (t.parent != null && t.parent.name != "Armature")
                {
                    Handles.color = new Color(col.r, col.g, col.b, 0.5f);
                    Handles.DrawLine(t.parent.position, t.position);
                }
            }
            Handles.zTest = zt;

            Handles.BeginGUI();
            GUILayout.BeginArea(new Rect(10, 10, 260, 150), EditorStyles.helpBox);
            GUILayout.Label("Sniper walk", EditorStyles.boldLabel);
            GUILayout.Label("Click a dot, press record in the Animation\nwindow, rotate the bone. Then:", EditorStyles.miniLabel);
            if (GUILayout.Button("Save walk for Claude", GUILayout.Height(28))) Save();
            if (GUILayout.Button("Reset to Claude's latest walk.json")) { if (EditorUtility.DisplayDialog("Reset walk", "Throw away unsaved key edits and reload walk.json?", "Reload", "Cancel")) SniperAssets.ImportWalk(); }
            GUILayout.EndArea();
            Handles.EndGUI();
        }

        static Transform Find(Transform root, string name)
        {
            foreach (var t in root.GetComponentsInChildren<Transform>(true)) if (t.name == name) return t;
            return null;
        }

        [MenuItem("Sniper/Save Walk For Claude", priority = 2)]
        public static void Save()
        {
            AssetDatabase.SaveAssets();
            SniperAssets.ExportWalk();
            EditorSceneManager.SaveOpenScenes();
            Debug.Log("Sniper: walk saved to " + SniperAssets.WalkJson + ". Commit + push it (GitHub Desktop) and tell Claude.");
            EditorUtility.DisplayDialog("Saved", "Your walk is saved to Assets/Sniper/Data/walk.json.\n\nIn GitHub Desktop: Commit to main, then Push origin. Then tell Claude.", "OK");
        }
    }
}
