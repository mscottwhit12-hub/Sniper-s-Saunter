// Web build test scene: Sniper walks in a straight line at constant speed across a meadow.
// Keys: 1 front-on (same angle and distance as the reference video)  2 side  3 three-quarter  4 close front  5 top
//       right-drag orbit, wheel zoom   Space pause   S slow motion   P physics layer on/off
//       E pose editor (click bones, rotate, export corrections)   O reference video overlay   M switch cat (Tripo / low poly / Poly)
//       H scene: walk / hesitating at the edge of a box (15 s keyframed clip from the reference video, no physics)
using UnityEngine;

namespace Sniper
{
    public class WalkDemo : MonoBehaviour
    {
        public GameObject sniperPrefab;
        public GameObject lowPolyPrefab;    // the faceted low-poly Sniper (own fitted skeleton and walk)
        public GameObject polyPrefab;       // "Cat" by Poly by Google (CC-BY 3.0): own fitted rig, linkage skeleton view
        public GameObject skel2Prefab;      // basic skeleton 2 (ring-model layout) with a stand-in ring body, retargeted clips
        public Material worldMat;
        public Texture2D refAtlas;          // 9x9 frames cropped from "cat walking towards" (x 240-440, y 20-280 of 640x360)
        GameObject cat; WalkPhysics phys; Camera cam; PoseEditor pe; SkeletonView sv;
        float orbitYaw = 150f, orbitPitch = 12f, orbitDist = 1.0f;
        int view = 1; bool paused; int catIdx; int slow; float speed = 0.287f;
        bool hesitate; HesitateScene hs; GameObject box; float hTime;
        static readonly float[] slowSteps = { 1f, 0.5f, 0.25f };
        const float Wrap = 30f;

        void Start()
        {
            Application.targetFrameRate = 60;
            cam = Camera.main;
            if (cam == null) { var g = new GameObject("Main Camera") { tag = "MainCamera" }; cam = g.AddComponent<Camera>(); }
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = new Color(0.70f, 0.80f, 0.90f);
            cam.nearClipPlane = 0.02f; cam.farClipPlane = 200f;
            RenderSettings.fog = true; RenderSettings.fogMode = FogMode.Linear;
            RenderSettings.fogColor = cam.backgroundColor; RenderSettings.fogStartDistance = 12f; RenderSettings.fogEndDistance = 45f;
            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = new Color(0.62f, 0.68f, 0.78f);
            RenderSettings.ambientEquatorColor = new Color(0.55f, 0.56f, 0.50f);
            RenderSettings.ambientGroundColor = new Color(0.32f, 0.30f, 0.24f);
            var sun = new GameObject("Sun").AddComponent<Light>();
            sun.type = LightType.Directional; sun.color = new Color(1f, 0.95f, 0.85f); sun.intensity = 1.25f;
            sun.shadows = LightShadows.Soft; sun.transform.rotation = Quaternion.Euler(42f, 155f, 0f);   // from in front and to the side: the face is lit in the front view

            BuildWorld();
            SpawnCat();
        }

        /// (Re)creates the current cat where the old one was walking (or on the box, in the hesitate scene).
        void SpawnCat()
        {
            var prefab = CatPrefab(catIdx) ?? sniperPrefab;
            if (prefab == null) return;
            Vector3 at = Vector3.zero; bool overlay = false;
            if (cat != null) { at = cat.transform.position; overlay = pe != null && pe.overlay.on; Destroy(cat); }
            if (box != null) { Destroy(box); box = null; }
            hs = prefab.GetComponent<HesitateScene>();
            if (hesitate && (hs == null || hs.clip == null)) hesitate = false;
            if (hesitate) at = new Vector3(0, hs.boxHeight, 0);
            else at.y = 0;
            cat = Instantiate(prefab, at, Quaternion.identity);
            cat.name = "Sniper";
            phys = cat.GetComponent<WalkPhysics>();
            if (phys != null) speed = phys.walkSpeed;
            sv = cat.GetComponent<SkeletonView>();
            hs = cat.GetComponent<HesitateScene>();
            pe = null;
            if (hesitate)
            {
                // keyframed only: no Animator (walk clip), no physics layer, no pose editor; the clip is sampled each frame
                var anim = cat.GetComponent<Animator>(); if (anim != null) anim.enabled = false;
                if (phys != null) phys.enabled = false;
                box = hs.BuildBox(worldMat, new Vector3(0, hs.boxHeight, 0));
                hTime = 0f;
            }
            else if (cat.transform.Find("Armature/Pelvis") != null)   // the pose editor drives the full 61-bone rig's names
            {
                pe = cat.AddComponent<PoseEditor>();
                pe.cam = cam; pe.overlay.on = overlay;
            }
        }

        void ToggleScene()
        {
            if (pe != null && pe.editing) pe.editing = false;
            hesitate = !hesitate; paused = false;
            if (hesitate) view = 2;
            if (cat != null) { Destroy(cat); cat = null; }
            SpawnCat();
        }

        static readonly string[] CatNames = { "Tripo", "low poly", "Poly", "skeleton 2" };
        GameObject CatPrefab(int i) => i == 1 ? lowPolyPrefab : i == 2 ? polyPrefab : i == 3 ? skel2Prefab : sniperPrefab;

        /// next cat that exists: Tripo -> low poly -> Poly -> skeleton 2 -> Tripo
        void ToggleCat()
        {
            int n = catIdx;
            for (int k = 0; k < CatNames.Length; k++) { n = (n + 1) % CatNames.Length; if (CatPrefab(n) != null) break; }
            if (n == catIdx) return;
            if (pe != null && pe.editing) pe.editing = false;
            catIdx = n; SpawnCat();
        }

        void Update()
        {
            if (InputShim.Down(InputShim.K.Digit1)) view = 1;
            if (InputShim.Down(InputShim.K.Digit2)) view = 2;
            if (InputShim.Down(InputShim.K.Digit3)) view = 3;
            if (InputShim.Down(InputShim.K.Digit4)) view = 4;
            if (InputShim.Down(InputShim.K.Digit5)) view = 5;
            if (InputShim.Down(InputShim.K.M)) ToggleCat();
            if (InputShim.Down(InputShim.K.H)) ToggleScene();
            if (InputShim.Down(InputShim.K.E) && pe != null) { pe.editing = !pe.editing; paused = false; if (pe.editing && !pe.overlay.on) view = 2; }
            if (InputShim.Down(InputShim.K.O) && pe != null) { pe.overlay.on = !pe.overlay.on; if (pe.overlay.on) view = 1; }
            bool editing = pe != null && pe.editing;
            if (InputShim.Down(InputShim.K.Space) && !editing) paused = !paused;
            if (InputShim.Down(InputShim.K.S)) slow = (slow + 1) % slowSteps.Length;
            if (InputShim.Down(InputShim.K.X) && sv != null) sv.Cycle();
            if (InputShim.Down(InputShim.K.P) && !hesitate) { if (phys != null) { phys.simulate = !phys.simulate; phys.ResetState(); if (pe != null) pe.SyncSimulateFromGame(); } }
            Time.timeScale = paused ? 0f : slowSteps[slow];
            if (cat == null || editing) return;
            if (hesitate) { hTime += Time.deltaTime; return; }
            var p = cat.transform.position;
            p.z += speed * Time.deltaTime;
            if (p.z > Wrap) { p.z -= 2 * Wrap; if (phys != null) phys.ResetState(); }
            cat.transform.position = p;
        }

        void LateUpdate()
        {
            if (cat == null || cam == null) return;
            if (hesitate && hs != null && hs.clip != null)
            {
                // 15 s clip, then a one-second hold on the last pose before it starts again
                float L = hs.clip.length, t = Mathf.Repeat(hTime, L + 1f);
                hs.clip.SampleAnimation(cat, Mathf.Min(t, L));
            }
            Vector3 c = cat.transform.position;
            switch (view)
            {
                case 1: Place(c + new Vector3(0, 0.08f, 1.15f), c + new Vector3(0, 0.08f, 0), 42f); break;   // reference video: lens 8 cm up, level, face ~0.95 m away, 42 deg
                case 2: Place(c + new Vector3(-1.1f, 0.18f, -0.02f), c + new Vector3(0, 0.16f, -0.02f), 30f); break;
                case 3: Place(c + new Vector3(0.8f, 0.45f, -0.9f), c + new Vector3(0, 0.14f, -0.03f), 32f); break;
                case 4: Place(c + new Vector3(0.0f, 0.14f, 0.8f), c + new Vector3(0, 0.16f, 0), 32f); break;
                case 5: Place(c + new Vector3(0.0f, 1.4f, -0.05f), c + new Vector3(0, 0, -0.05f), 30f); break;
                default:
                    var dir = Quaternion.Euler(orbitPitch, orbitYaw, 0) * Vector3.forward;
                    Place(c + new Vector3(0, 0.15f, -0.03f) - dir * orbitDist, c + new Vector3(0, 0.15f, -0.03f), 35f); break;
            }
        }

        void Place(Vector3 eye, Vector3 target, float fov)
        {
            cam.transform.position = eye;
            var fwd = target - eye;
            cam.transform.rotation = Quaternion.LookRotation(fwd, Mathf.Abs(fwd.normalized.y) > 0.95f ? Vector3.forward : Vector3.up);
            cam.fieldOfView = fov;
        }

        void BuildWorld()
        {
            // meadow strip: soft green noise, a pale worn path down the middle, tufts and stones for speed reference
            var k = new MeshKit();
            var rnd = new System.Random(7);
            float cell = 0.5f; int nx = 24, nz = 160; float x0 = -nx * cell / 2, z0 = -nz * cell / 2;
            for (int iz = 0; iz < nz; iz++)
                for (int ix = 0; ix < nx; ix++)
                {
                    float x = x0 + ix * cell, z = z0 + iz * cell;
                    float n = (float)rnd.NextDouble();
                    bool path = Mathf.Abs(x + cell / 2) < 0.6f;
                    var col = path ? Color.Lerp(new Color(0.62f, 0.60f, 0.44f), new Color(0.56f, 0.58f, 0.40f), n)
                                   : Color.Lerp(new Color(0.36f, 0.50f, 0.25f), new Color(0.44f, 0.58f, 0.30f), n);
                    k.Quad(new Vector3(x, 0, z), new Vector3(x, 0, z + cell), new Vector3(x + cell, 0, z + cell), new Vector3(x + cell, 0, z), col, Vector3.up);
                }
            var ground = k.ToObject("Ground", worldMat, transform, false);
            ground.GetComponent<MeshRenderer>().receiveShadows = true;

            var props = new MeshKit();
            for (int i = 0; i < 900; i++)
            {
                float x = (float)(rnd.NextDouble() - 0.5) * nx * cell, z = (float)(rnd.NextDouble() - 0.5) * nz * cell;
                if (Mathf.Abs(x) < 0.35f) continue;
                if (i % 9 == 0)
                    props.Blob(new Vector3(x, 0.02f, z), new Vector3(0.12f, 0.07f, 0.1f) * (0.6f + (float)rnd.NextDouble()), 6, 4,
                               new Color(0.55f, 0.55f, 0.52f), 0.25f, i);
                else
                {
                    float h = 0.06f + 0.1f * (float)rnd.NextDouble();
                    var c = Color.Lerp(new Color(0.30f, 0.48f, 0.20f), new Color(0.52f, 0.64f, 0.28f), (float)rnd.NextDouble());
                    for (int b = 0; b < 3; b++)
                    {
                        float a = (float)rnd.NextDouble() * 6.28f;
                        var d = new Vector3(Mathf.Cos(a), 0, Mathf.Sin(a)) * 0.025f;
                        var side = new Vector3(-d.z, 0, d.x);
                        props.Tri(new Vector3(x, 0, z) - side, new Vector3(x, 0, z) + side, new Vector3(x, h, z) + d * 1.5f, c);
                        props.Tri(new Vector3(x, 0, z) + side, new Vector3(x, 0, z) - side, new Vector3(x, h, z) + d * 1.5f, c * 0.9f);
                    }
                }
            }
            props.ToObject("Props", worldMat, transform, true);
        }

        void OnGUI()
        {
            GUI.depth = 10;   // drawn under the pose editor
            var e = Event.current;
            if (e.type == EventType.MouseDrag && e.button == 1) { view = 6; orbitYaw += e.delta.x * 0.4f; orbitPitch = Mathf.Clamp(orbitPitch + e.delta.y * 0.3f, -5f, 80f); e.Use(); }
            if (e.type == EventType.ScrollWheel && view == 6) { orbitDist = Mathf.Clamp(orbitDist * (1f + e.delta.y * 0.05f), 0.3f, 4f); e.Use(); }

            if (pe != null && pe.overlay.on && refAtlas != null) DrawOverlay(pe.overlay);

            float ui = Mathf.Max(1f, Screen.height / 800f);
            var old = GUI.matrix; GUI.matrix = Matrix4x4.Scale(new Vector3(ui, ui, 1));
            GUI.color = new Color(1, 1, 1, 0.92f);
            GUILayout.BeginArea(new Rect(10, 10, 380, 204), GUI.skin.box);
            GUILayout.Label(hesitate && hs != null && hs.clip != null ? "Sniper's Saunter: hesitating on a box  " + Mathf.Min(Mathf.Repeat(hTime, hs.clip.length + 1f), hs.clip.length).ToString("0.0") + " / " + hs.clip.length.ToString("0.0") + " s" : "Sniper's Saunter: walk test");
            GUILayout.Label("1 front (video angle)  2 side  3 three-quarter  4 close  5 top\nright-drag orbit, wheel zoom   Space pause   S slow-mo (" + slowSteps[slow] + "x)");
            GUILayout.BeginHorizontal();
            if (GUILayout.Button(pe != null && pe.editing ? "Close editor (E)" : "Edit pose (E)") && pe != null) { pe.editing = !pe.editing; paused = false; if (pe.editing && !pe.overlay.on) view = 2; }
            if (GUILayout.Button("Video overlay (O)") && pe != null) { pe.overlay.on = !pe.overlay.on; if (pe.overlay.on) view = 1; }
            if (GUILayout.Button("Physics (P): " + (hesitate ? "off (keyframed)" : phys != null && phys.simulate ? "on" : "off")) && phys != null && !hesitate) { phys.simulate = !phys.simulate; phys.ResetState(); if (pe != null) pe.SyncSimulateFromGame(); }
            GUILayout.EndHorizontal();
            if (sv != null && GUILayout.Button("View (X): " + SkeletonView.Names[sv.mode])) sv.Cycle();
            if ((lowPolyPrefab != null || polyPrefab != null || skel2Prefab != null) && GUILayout.Button("Cat (M): " + CatNames[catIdx])) ToggleCat();
            if (GUILayout.Button("Scene (H): " + (hesitate ? "hesitating on a box (keyframed, no physics)" : "walk"))) ToggleScene();
            if (catIdx == 2) GUILayout.Label("Model: \"Cat\" by Poly by Google, CC-BY 3.0" + (sv != null && sv.mode != 0 ? "   (linkage skeleton)" : ""));
            else if (catIdx == 3) GUILayout.Label("Basic skeleton 2: ring-model bone layout, stand-in ring body (clips retargeted)");
            else if (sv != null && sv.mode != 0) GUILayout.Label("Skeleton: \"Feline Skeleton Dec\" by westerly, CC-BY-4.0");
            GUILayout.EndArea();
            GUI.matrix = old; GUI.color = Color.white;
        }

        void DrawOverlay(OverlaySettings o)
        {
            // map Sniper's clip time onto the video's stride and loop the 81 reference frames
            const int cols = 9, rows = 9, frames = 81; const float fps = 29.97f;
            float t = pe.ClipTime, T = Mathf.Max(0.05f, pe.Period);
            float cyc = Mathf.Max(0.1f, o.cycle), seg = frames / fps;
            float loop = Mathf.Max(cyc, Mathf.Floor(seg / cyc) * cyc);
            float rt = Mathf.Repeat(t / T * cyc + o.offset, loop);
            int f = Mathf.Clamp((int)(rt * fps), 0, frames - 1);
            var uv = new Rect((f % cols) / (float)cols, 1f - (f / cols + 1f) / rows, 1f / cols, 1f / rows);
            // the crop is rows 20-280 of the 360-px video, so at the same 42 deg lens it spans 260/360 of the screen height
            float h = Screen.height * 260f / 360f * o.scale, w = h * 200f / 260f;
            float cx = Screen.width * 0.5f + o.x * Screen.height, cy = Screen.height * (150f / 360f) + o.y * Screen.height;
            GUI.color = new Color(1, 1, 1, o.opacity);
            GUI.DrawTextureWithTexCoords(new Rect(cx - w / 2, cy - h / 2, w, h), refAtlas, uv);
            GUI.color = Color.white;
        }
    }
}
