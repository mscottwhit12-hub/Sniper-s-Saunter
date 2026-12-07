// Entry point. Put this on one empty GameObject (menu: Sniper > Create Demo Scene does it).
// Builds the meadow, Sniper, lights and camera at runtime, and draws the animation picker.
using UnityEngine;
using UnityEngine.Rendering;

namespace Sniper
{
    public class SniperDemo : MonoBehaviour
    {
        [Tooltip("Sniper/VertexColorLit (assigned by the editor menu so builds include it)")]
        public Shader litShader;
        [Tooltip("Sniper/Overlay")]
        public Shader overlayShader;
        [Range(0.004f, 0.008f)] public float meshCell = 0.005f;

        CatRig rig; CatMotor motor; DemoWorld world; FollowCam follow; Camera cam;
        GameObject skeletonRoot; Transform[] plantMarks = new Transform[4];
        bool showSkeleton, showLabels, showPlants, slowMo, anatomy;
        string active = "Idle"; float demoTimer; int demoStep;
        Rect panel = new Rect(12, 12, 292, 0);
        float fps;

        static readonly string[] anims = { "Walk", "Trot", "Gallop", "Scared walk", "Excited walk", "Sad walk", "Scared run", "Happy run", "High jump", "Drop landing", "Roll" };

        void Start()
        {
            Application.targetFrameRate = 120;
            if (!litShader) litShader = Shader.Find("Sniper/VertexColorLit");
            if (!overlayShader) overlayShader = Shader.Find("Sniper/Overlay");
            var lit = new Material(litShader);
            var unlit = new Material(litShader); unlit.SetFloat("_Unlit", 1f);
            var catMat = new Material(litShader); catMat.SetFloat("_Rim", 0.35f); catMat.SetFloat("_Spec", 0.15f);
            var overlay = new Material(overlayShader);

            // light & atmosphere: soft late-afternoon meadow
            var sun = new GameObject("Sun").AddComponent<Light>();
            sun.type = LightType.Directional; sun.color = new Color(1f, 0.93f, 0.8f); sun.intensity = 1.25f;
            sun.shadows = LightShadows.Soft; sun.shadowStrength = 0.75f; sun.shadowBias = 0.02f; sun.shadowNormalBias = 0.2f;
            sun.transform.rotation = Quaternion.Euler(42f, -35f, 0f);
            RenderSettings.ambientMode = AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = new Color(0.62f, 0.72f, 0.86f);
            RenderSettings.ambientEquatorColor = new Color(0.62f, 0.66f, 0.58f);
            RenderSettings.ambientGroundColor = new Color(0.30f, 0.32f, 0.22f);
            RenderSettings.fog = true; RenderSettings.fogMode = FogMode.Linear;
            RenderSettings.fogColor = new Color(0.78f, 0.85f, 0.92f); RenderSettings.fogStartDistance = 12f; RenderSettings.fogEndDistance = 70f;

            world = new GameObject("World").AddComponent<DemoWorld>();
            world.Build(lit, unlit);

            cam = Camera.main;
            if (!cam) { cam = new GameObject("Main Camera").AddComponent<Camera>(); cam.tag = "MainCamera"; }
            cam.clearFlags = CameraClearFlags.SolidColor; cam.backgroundColor = new Color(0.72f, 0.82f, 0.93f);
            cam.nearClipPlane = 0.02f; cam.farClipPlane = 150f; cam.fieldOfView = 50f;

            rig = CatBuilder.Build(catMat, meshCell);
            motor = rig.root.gameObject.AddComponent<CatMotor>();
            motor.Init(rig, world, cam.transform);

            follow = cam.gameObject.GetComponent<FollowCam>();
            if (!follow) follow = cam.gameObject.AddComponent<FollowCam>();
            follow.motor = motor;
            follow.overUI = p => panel.Contains(new Vector2(p.x, Screen.height - p.y));

            BuildSkeletonOverlay(overlay);
            for (int i = 0; i < 4; i++)
            {
                var mk = new MeshKit();
                for (int s = 0; s < 8; s++)
                {
                    float a0 = s / 8f * Mathf.PI * 2f, a1 = (s + 1) / 8f * Mathf.PI * 2f;
                    mk.Tri(Vector3.zero, new Vector3(Mathf.Cos(a1), 0, Mathf.Sin(a1)) * 0.014f, new Vector3(Mathf.Cos(a0), 0, Mathf.Sin(a0)) * 0.014f, Color.white, Vector3.up);
                }
                var go = mk.ToObject("Plant" + i, overlay, null, false);
                plantMarks[i] = go.transform; go.SetActive(false);
            }
        }

        void BuildSkeletonOverlay(Material overlay)
        {
            skeletonRoot = new GameObject("SkeletonOverlay");
            for (int i = 0; i < (int)B.Count; i++)
            {
                var b = (B)i;
                Color c = b <= B.Head ? new Color(1f, 0.85f, 0.2f)
                        : b <= B.EarR ? Color.white
                        : (b == B.ScapulaL || b == B.ScapulaR) ? new Color(0.3f, 1f, 0.45f)
                        : b <= B.FPawR ? new Color(0.3f, 0.85f, 1f)
                        : b <= B.HPawR ? new Color(1f, 0.4f, 0.85f)
                        : new Color(1f, 0.6f, 0.25f);
                var g = new GameObject("glyph_" + b);
                g.transform.SetParent(rig[b], false);
                g.transform.localRotation = Quaternion.LookRotation(CatAnatomy.RestDir(b), Vector3.up == CatAnatomy.RestDir(b) ? Vector3.forward : Vector3.up);
                g.AddComponent<MeshFilter>().sharedMesh = MeshKit.BoneGlyph(CatAnatomy.Len(b), c);
                var mr = g.AddComponent<MeshRenderer>(); mr.sharedMaterial = overlay; mr.shadowCastingMode = ShadowCastingMode.Off;
                g.AddComponent<OverlayTag>().owner = skeletonRoot;
            }
            SetSkeleton(false);
        }

        void SetSkeleton(bool on)
        {
            showSkeleton = on;
            foreach (var t in rig.root.GetComponentsInChildren<OverlayTag>(true)) t.gameObject.SetActive(on);
        }

        // ------------------------------------------------------------------
        void Update()
        {
            if (motor == null) return;
            fps = Mathf.Lerp(fps, 1f / Mathf.Max(Time.unscaledDeltaTime, 1e-4f), 0.05f);

            Vector2 raw = Vector2.zero;
            if (InputShim.Held(InputShim.K.W) || InputShim.Held(InputShim.K.Up)) raw.y += 1;
            if (InputShim.Held(InputShim.K.S) || InputShim.Held(InputShim.K.Down)) raw.y -= 1;
            if (InputShim.Held(InputShim.K.D) || InputShim.Held(InputShim.K.Right)) raw.x += 1;
            if (InputShim.Held(InputShim.K.A) || InputShim.Held(InputShim.K.Left)) raw.x -= 1;
            if (raw != Vector2.zero && motor.autopilot) { motor.autopilot = false; active = "Manual"; }
            if (!motor.autopilot) motor.moveInput = follow.Flatten(raw);
            motor.sprintHeld = InputShim.Held(InputShim.K.Shift);
            if (InputShim.Down(InputShim.K.Space)) { motor.autopilot = false; motor.Jump(); }
            if (InputShim.Down(InputShim.K.R)) motor.StartRoll();
            if (InputShim.Down(InputShim.K.M)) motor.SetMood((Mood)(((int)motor.mood + 1) % 5));
            if (InputShim.Down(InputShim.K.Digit1)) motor.gaitTier = 0;
            if (InputShim.Down(InputShim.K.Digit2)) motor.gaitTier = 1;
            if (InputShim.Down(InputShim.K.Digit3)) motor.gaitTier = 2;
            if (InputShim.Down(InputShim.K.T)) slowMo = !slowMo;
            if (InputShim.Down(InputShim.K.K)) SetSkeleton(!showSkeleton);
            Time.timeScale = slowMo ? 0.25f : 1f;
            follow.turntable = anatomy;

            RunDemoScript();

            for (int i = 0; i < 4; i++)
            {
                plantMarks[i].gameObject.SetActive(showPlants);
                if (!showPlants) continue;
                var paw = rig[i == 0 ? B.HPawL : i == 1 ? B.HPawR : i == 2 ? B.FPawL : B.FPawR].position;
                plantMarks[i].position = new Vector3(paw.x, world.HeightAt(paw) + 0.002f, paw.z);
            }
        }

        void Play(string name)
        {
            active = name; demoStep = 0; demoTimer = 0f;
            motor.freezeRest = false; anatomy = false;
            switch (name)
            {
                case "Walk": Loco(Mood.Normal, 0); break;
                case "Trot": Loco(Mood.Normal, 1); break;
                case "Gallop": Loco(Mood.Normal, 2); break;
                case "Scared walk": Loco(Mood.Scared, 0); break;
                case "Excited walk": Loco(Mood.Excited, 0); break;
                case "Sad walk": Loco(Mood.Sad, 0); break;
                case "Scared run": Loco(Mood.Scared, 2); break;
                case "Happy run": Loco(Mood.Happy, 2); break;
                case "High jump":
                    motor.autopilot = false; motor.moveInput = Vector3.zero; motor.SetMood(Mood.Normal);
                    motor.Teleport(new Vector3(-1.8f, 0, 2.2f), 0f); break;
                case "Drop landing":
                    motor.autopilot = false; motor.moveInput = Vector3.zero; motor.SetMood(Mood.Normal); motor.gaitTier = 0;
                    motor.Teleport(new Vector3(0.4f, 0, 4.75f), Mathf.PI); break;
                case "Roll":
                    motor.autopilot = false; motor.moveInput = Vector3.zero; motor.SetMood(Mood.Happy);
                    if (motor.world.HeightAt(motor.Position) > 0.05f) motor.Teleport(new Vector3(0, 0, -2f), 0f);
                    break;
            }
        }

        void Loco(Mood m, int tier)
        {
            motor.SetMood(m); motor.gaitTier = tier; motor.autopilot = true;
            if (motor.state != CatMotor.State.Loco || motor.world.HeightAt(motor.Position) > 0.05f)
                motor.Teleport(motor.autoCenter + new Vector3(0, 0, -0.2f), Mathf.PI * 0.5f);
        }

        void RunDemoScript()
        {
            demoTimer += Time.deltaTime;
            if (active == "High jump" && demoStep == 0 && demoTimer > 0.8f) { motor.JumpTowards(Vector3.forward); demoStep = 1; }
            if (active == "Drop landing")
            {
                if (demoStep == 0 && demoTimer > 0.8f) { demoStep = 1; }
                if (demoStep == 1) { motor.moveInput = Vector3.back; if (motor.state == CatMotor.State.Air) demoStep = 2; }
                if (demoStep == 2 && motor.state == CatMotor.State.Loco) { demoStep = 3; demoTimer = 0f; }
                if (demoStep == 3) motor.moveInput = demoTimer < 0.9f ? Vector3.back : Vector3.zero;
            }
            if (active == "Roll" && demoStep == 0 && demoTimer > 0.6f) { motor.StartRoll(); demoStep = 1; }
        }

        // ------------------------------------------------------------------ UI
        GUIStyle h1, h2, small, btn, btnOn;
        void Styles()
        {
            if (h1 != null) return;
            h1 = new GUIStyle(GUI.skin.label) { fontSize = 17, fontStyle = FontStyle.Bold, normal = { textColor = new Color(0.98f, 0.96f, 0.9f) } };
            h2 = new GUIStyle(GUI.skin.label) { fontSize = 12, fontStyle = FontStyle.Bold, normal = { textColor = new Color(0.85f, 0.9f, 0.8f) } };
            small = new GUIStyle(GUI.skin.label) { fontSize = 12, wordWrap = true, normal = { textColor = new Color(0.92f, 0.92f, 0.9f) } };
            btn = new GUIStyle(GUI.skin.button) { fontSize = 12, fixedHeight = 26 };
            btnOn = new GUIStyle(btn) { fontStyle = FontStyle.Bold, normal = { textColor = new Color(1f, 0.85f, 0.4f) } };
        }

        void OnGUI()
        {
            if (motor == null) return;
            Styles();
            panel.height = 612;
            GUI.color = new Color(0.08f, 0.1f, 0.09f, 0.82f);
            GUI.DrawTexture(panel, Texture2D.whiteTexture);
            GUI.color = Color.white;
            GUILayout.BeginArea(new Rect(panel.x + 12, panel.y + 10, panel.width - 24, panel.height - 20));
            GUILayout.Label("Sniper: rig & locomotion lab", h1);
            GUILayout.Label($"{rig.triCount:N0} tris · {rig.vertCount:N0} verts · {(int)B.Count} bones · {fps:0} fps", small);

            GUILayout.Space(6); GUILayout.Label("Animations", h2);
            for (int r = 0; r < anims.Length; r += 2)
            {
                GUILayout.BeginHorizontal();
                for (int c = r; c < Mathf.Min(r + 2, anims.Length); c++)
                    if (GUILayout.Button(anims[c], active == anims[c] ? btnOn : btn)) Play(anims[c]);
                GUILayout.EndHorizontal();
            }

            GUILayout.Space(6); GUILayout.Label("Mood (M)", h2);
            int mi = GUILayout.Toolbar((int)motor.mood, new[] { "Calm", "Scared", "Excited", "Sad", "Happy" });
            if (mi != (int)motor.mood) motor.SetMood((Mood)mi);
            GUILayout.Label("Gait when moving (1 / 2 / 3, Shift = gallop)", h2);
            motor.gaitTier = GUILayout.Toolbar(motor.gaitTier, new[] { "Walk", "Trot", "Gallop" });

            GUILayout.Space(6); GUILayout.Label("Inspect", h2);
            bool sk = GUILayout.Toggle(showSkeleton, " Skeleton overlay (K)"); if (sk != showSkeleton) SetSkeleton(sk);
            showLabels = GUILayout.Toggle(showLabels, " Joint labels");
            showPlants = GUILayout.Toggle(showPlants, " Paw contact markers");
            slowMo = GUILayout.Toggle(slowMo, " Slow motion 0.25x (T)");
            bool an = GUILayout.Toggle(anatomy, " Anatomy turntable");
            if (an != anatomy) { anatomy = an; if (an) { motor.autopilot = false; motor.moveInput = Vector3.zero; active = "Anatomy"; } }
            motor.freezeRest = GUILayout.Toggle(motor.freezeRest, " Bind pose (rest skeleton)");

            GUILayout.Space(6);
            GUILayout.Label($"State: {motor.state} · {motor.gaitName} · {motor.speed:0.00} m/s", small);
            GUILayout.Label($"Planted paw drift: {motor.maxDriftMM:0.0} mm/frame", small);
            GUILayout.Space(4);
            GUILayout.Label("WASD / arrows move · Shift gallop · Space jump (aim at a ledge) · R roll · drag to orbit · wheel zoom", small);
            GUILayout.EndArea();

            if (showLabels || anatomy)
            {
                var lab = new GUIStyle(small) { fontSize = 11 };
                foreach (B b in new[] { B.Pelvis, B.Spine1, B.Spine2, B.Spine3, B.Spine4, B.Neck, B.Head, B.ScapulaR, B.HumerusR, B.ForearmR, B.CarpusR, B.FPawR, B.FemurR, B.TibiaR, B.TarsusR, B.HPawR, B.Tail0, B.Tail7, B.EarR })
                {
                    var sp = cam.WorldToScreenPoint(rig[b].position);
                    if (sp.z < 0) continue;
                    string name = b switch
                    {
                        B.ScapulaR => "scapula", B.HumerusR => "shoulder", B.ForearmR => "elbow", B.CarpusR => "wrist (carpus)", B.FPawR => "front paw",
                        B.FemurR => "hip", B.TibiaR => "stifle (knee)", B.TarsusR => "hock", B.HPawR => "hind paw", B.Tail0 => "tail 1", B.Tail7 => "tail 8",
                        B.EarR => "ear", _ => b.ToString().ToLower()
                    };
                    GUI.Label(new Rect(sp.x + 6, Screen.height - sp.y - 8, 140, 18), "· " + name, lab);
                }
            }
        }
    }

    public class OverlayTag : MonoBehaviour { public GameObject owner; }
}
