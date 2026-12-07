// Web build test scene: Sniper walks in a straight line at constant speed across a meadow.
// Keys: 1 front-on (reference angle)  2 side  3 three-quarter  4 close front  5 top
//       Space pause   S slow motion (1x / 0.5x / 0.25x)   P physics layer on/off
using UnityEngine;

namespace Sniper
{
    public class WalkDemo : MonoBehaviour
    {
        public GameObject sniperPrefab;
        public Material worldMat;
        GameObject cat; WalkPhysics phys; Camera cam;
        int view = 1; bool paused; int slow; float speed = 0.287f;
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
            sun.shadows = LightShadows.Soft; sun.transform.rotation = Quaternion.Euler(48f, -35f, 0f);

            BuildWorld();
            if (sniperPrefab != null)
            {
                cat = Instantiate(sniperPrefab, Vector3.zero, Quaternion.identity);
                cat.name = "Sniper";
                phys = cat.GetComponent<WalkPhysics>();
                if (phys != null) speed = phys.walkSpeed;
            }
        }

        void Update()
        {
            if (InputShim.Down(InputShim.K.Digit1)) view = 1;
            if (InputShim.Down(InputShim.K.Digit2)) view = 2;
            if (InputShim.Down(InputShim.K.Digit3)) view = 3;
            if (InputShim.Down(InputShim.K.Digit4)) view = 4;
            if (InputShim.Down(InputShim.K.Digit5)) view = 5;
            if (InputShim.Down(InputShim.K.Space)) paused = !paused;
            if (InputShim.Down(InputShim.K.S)) slow = (slow + 1) % slowSteps.Length;
            if (InputShim.Down(InputShim.K.P)) { if (phys != null) { phys.simulate = !phys.simulate; phys.ResetState(); } }
            Time.timeScale = paused ? 0f : slowSteps[slow];
            if (cat == null) return;
            var p = cat.transform.position;
            p.z += speed * Time.deltaTime;
            if (p.z > Wrap) { p.z -= 2 * Wrap; if (phys != null) phys.ResetState(); }
            cat.transform.position = p;
        }

        void LateUpdate()
        {
            if (cat == null || cam == null) return;
            Vector3 c = cat.transform.position;
            switch (view)
            {
                case 1: Place(c + new Vector3(0, 0.08f, 1.5f), c + new Vector3(0, 0.13f, 0), 42f); break;   // matches the reference video
                case 2: Place(c + new Vector3(-1.1f, 0.18f, -0.02f), c + new Vector3(0, 0.16f, -0.02f), 30f); break;
                case 3: Place(c + new Vector3(0.8f, 0.45f, -0.9f), c + new Vector3(0, 0.14f, -0.03f), 32f); break;
                case 4: Place(c + new Vector3(0.0f, 0.14f, 0.8f), c + new Vector3(0, 0.16f, 0), 32f); break;
                default: Place(c + new Vector3(0.0f, 1.4f, -0.05f), c + new Vector3(0, 0, -0.05f), 30f); break;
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
            GUI.color = new Color(1, 1, 1, 0.85f);
            GUI.Box(new Rect(10, 10, 330, 92),
                "Sniper's Saunter: walk test\n" +
                "1 front (reference)  2 side  3 three-quarter  4 close  5 top\n" +
                "Space pause   S slow-mo (" + slowSteps[slow] + "x)\n" +
                "P physics layer: " + (phys != null && phys.simulate ? "on" : "off"));
        }
    }
}
