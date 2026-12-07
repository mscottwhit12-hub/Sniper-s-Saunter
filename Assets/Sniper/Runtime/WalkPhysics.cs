// Physics layer on top of the hand-keyed walk (runs after the Animator, in LateUpdate):
//  - head steadying: the head's orientation is low-pass filtered, so the eyes stay level while the body bobs
//  - spring tips on the tail (14 bones), ears and belly: each lags its animated pose with a damped spring,
//    so momentum from the pelvis and spine carries out to the tail tip and ears.
// Python mirror (identical maths) lives in tools/sniperlib.py Physics, used for preview renders.
using System.Collections.Generic;
using UnityEngine;

namespace Sniper
{
    [DisallowMultipleComponent, DefaultExecutionOrder(100)]   // after the Animator and the pose editor
    public class WalkPhysics : MonoBehaviour
    {
        [Tooltip("Turn the physics layer off to see the raw keyframes.")]
        public bool simulate = true;
        [Tooltip("Walking speed the clip was keyed for (m/s). The demo moves Sniper at this speed so paws don't slide.")]
        public float walkSpeed = 0.287f;
        [Header("Tail springs (base -> tip)")]
        public float[] tailStiffness = { 1500, 1350, 1200, 1080, 970, 870, 780, 700, 630, 570, 520, 480, 450, 420 };
        [Range(0.1f, 2f)] public float tailDamping = 0.8f;
        [Header("Ears and belly")]
        public float earStiffness = 900; [Range(0.1f, 2f)] public float earDamping = 0.45f;
        public float bellyStiffness = 400; [Range(0.1f, 2f)] public float bellyDamping = 0.4f;
        [Header("Head")]
        [Range(0, 1)] public float headSteady = 0.35f;
        public float headSmooth = 0.10f;
        [HideInInspector] public string[] simBones;
        [HideInInspector] public Vector3[] simTips;   // bone-local tip offsets (rest)

        class Sim { public Transform t; public Vector3 tip; public float k, z; public Vector3 p, v, tPrev; public bool init; public Quaternion newW; }
        readonly List<Sim> sims = new List<Sim>();
        Transform head; Quaternion headF; bool headInit; bool ready;

        void Awake() { Setup(); }

        public void Setup()
        {
            sims.Clear(); ready = false; headInit = false;
            var map = new Dictionary<string, Transform>();
            foreach (var t in GetComponentsInChildren<Transform>(true)) map[t.name] = t;
            map.TryGetValue("Head", out head);
            if (simBones == null || simTips == null) return;
            for (int i = 0; i < simBones.Length; i++)
            {
                if (!map.TryGetValue(simBones[i], out var t)) continue;
                float k, z; string n = simBones[i];
                if (n.StartsWith("Tail")) { int j = int.Parse(n.Substring(4)) - 1; k = tailStiffness[Mathf.Clamp(j, 0, tailStiffness.Length - 1)]; z = tailDamping; }
                else if (n.StartsWith("Ear")) { k = earStiffness; z = earDamping; }
                else { k = bellyStiffness; z = bellyDamping; }
                sims.Add(new Sim { t = t, tip = simTips[i], k = k, z = z });
            }
            ready = true;
        }

        void LateUpdate()
        {
            if (!simulate || !Application.isPlaying) return;
            Step(Time.deltaTime);
        }

        public void Step(float dt)
        {
            if (!ready) Setup();
            if (dt <= 0f) return;
            dt = Mathf.Min(dt, 0.05f);
            var root = transform; var rInv = Quaternion.Inverse(root.rotation);
            if (head != null)
            {
                var ha = rInv * head.rotation;
                if (!headInit) { headF = ha; headInit = true; }
                headF = Quaternion.Slerp(headF, ha, 1f - Mathf.Exp(-dt / Mathf.Max(1e-3f, headSmooth)));
                head.rotation = root.rotation * Quaternion.Slerp(ha, headF, headSteady);
            }
            int n = Mathf.Max(1, Mathf.CeilToInt(dt * 120f - 1e-4f)); float h = dt / n;
            foreach (var s in sims)
            {
                Vector3 P = root.InverseTransformPoint(s.t.position);
                Vector3 T = root.InverseTransformPoint(s.t.TransformPoint(s.tip));
                if (!s.init) { s.p = T; s.v = Vector3.zero; s.tPrev = T; s.init = true; }
                Vector3 vT = (T - s.tPrev) / dt;
                float c = 2f * s.z * Mathf.Sqrt(s.k);
                for (int i = 0; i < n; i++)
                {
                    Vector3 Ts = Vector3.Lerp(s.tPrev, T, (i + 1f) / n);
                    Vector3 a = s.k * (Ts - s.p) + c * (vT - s.v);
                    s.v += a * h; s.p += s.v * h;
                }
                float len = s.tip.magnitude;
                Vector3 d = s.p - P; if (d.sqrMagnitude < 1e-12f) d = T - P;
                s.p = P + d.normalized * len;
                s.tPrev = T;
                s.newW = Quaternion.FromToRotation(T - P, s.p - P) * (rInv * s.t.rotation);
            }
            foreach (var s in sims) s.t.rotation = root.rotation * s.newW;   // parent-first order
        }

        public void ResetState() { foreach (var s in sims) s.init = false; headInit = false; }
    }
}
