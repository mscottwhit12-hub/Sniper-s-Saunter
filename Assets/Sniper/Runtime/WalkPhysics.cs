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
        [Range(0.02f, 3f)] public float tailDamping = 0.8f;
        [Header("Ears and belly")]
        public float earStiffness = 900; [Range(0.02f, 3f)] public float earDamping = 0.45f;
        public float bellyStiffness = 400; [Range(0.02f, 3f)] public float bellyDamping = 0.4f;
        [Header("Spine wave: pelvis leads, loin/chest/neck/head follow on springs")]
        public bool spineWave = true;
        public float[] spineStiffness = { 300, 260, 230, 200 };     // loin, chest, neck base, head stages
        [Range(0.02f, 3f)] public float spineDamping = 0.45f;
        public float[] spineGain = { 1.4f, 1.5f, 0.7f, 0.35f };
        public float waveYaw = 1f, wavePitch = 0.6f, waveRoll = 0.9f;
        [Tooltip("Front legs keep their keyed paths while the chest sways (IK).")]
        public bool legLock = true;
        [Header("Head")]
        [Range(0, 1)] public float headSteady = 0.35f;
        public float headSmooth = 0.10f;
        [Header("In-game tuning multipliers (pose editor sliders; 1 = as authored)")]
        public float spineStrength = 1f;   // scales spineGain (how far the wave bends the body)
        public float spineLag = 1f;        // > 1 = more lag (softer spine springs)
        public float tailFlop = 1f;        // > 1 = floppier tail (softer tail springs)
        [HideInInspector] public string[] simBones;
        [HideInInspector] public Vector3[] simTips;   // bone-local tip offsets (rest)

        class Sim { public Transform t; public Vector3 tip; public int kind, j; public Vector3 p, v, tPrev; public bool init; public Quaternion newW; }
        readonly List<Sim> sims = new List<Sim>();
        Transform head; Quaternion headF; bool headInit; bool ready;
        static readonly string[] SpineNames = { "Lumbar6", "Lumbar5", "Lumbar4", "Lumbar3", "Lumbar2", "Lumbar1", "Thoracic5", "Thoracic4", "Thoracic3", "Thoracic2", "Thoracic1", "Neck4", "Neck3", "Neck2", "Neck1", "Head" };
        static readonly int[] Anchors = { -1, 3, 8, 11, 15 };
        Transform pelvis; Transform[] spineT; Transform[] hum = new Transform[2], fore = new Transform[2], carp = new Transform[2];
        float[] lenA = new float[2], lenB = new float[2];
        readonly Vector3[] wave = new Vector3[4], waveV = new Vector3[4]; Vector3 drvPrev; bool waveInit;

        void Awake() { Setup(); }

        public void Setup()
        {
            sims.Clear(); ready = false; headInit = false;
            var map = new Dictionary<string, Transform>();
            foreach (var t in GetComponentsInChildren<Transform>(true)) map[t.name] = t;
            map.TryGetValue("Head", out head);
            map.TryGetValue("Pelvis", out pelvis);
            spineT = new Transform[SpineNames.Length];
            bool spineOk = pelvis != null;
            for (int i = 0; i < SpineNames.Length; i++) { map.TryGetValue(SpineNames[i], out spineT[i]); spineOk &= spineT[i] != null; }
            if (!spineOk) spineT = null;
            for (int s = 0; s < 2; s++)
            {
                string side = s == 0 ? "L" : "R";
                map.TryGetValue("Humerus" + side, out hum[s]); map.TryGetValue("Forearm" + side, out fore[s]); map.TryGetValue("Carpal" + side, out carp[s]);
                map.TryGetValue("ForearmTwist" + side, out var tw);
                if (fore[s] != null) lenA[s] = fore[s].localPosition.magnitude;
                if (tw != null && carp[s] != null) lenB[s] = (tw.localPosition + carp[s].localPosition).magnitude;
            }
            if (simBones == null || simTips == null) return;
            for (int i = 0; i < simBones.Length; i++)
            {
                if (!map.TryGetValue(simBones[i], out var t)) continue;
                // tail: the full rig's Tail01..Tail14 or skeleton 2's t0..t13 (j = 0 at the base)
                string n = simBones[i];
                bool t2 = n.Length >= 2 && n[0] == 't' && char.IsDigit(n[1]);
                int kind = n.StartsWith("Tail") || t2 ? 0 : n.StartsWith("Ear") ? 1 : 2;
                int j = kind == 0 ? (t2 ? int.Parse(n.Substring(1)) : int.Parse(n.Substring(4)) - 1) : 0;
                sims.Add(new Sim { t = t, tip = simTips[i], kind = kind, j = j });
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
            if (spineWave && spineT != null) SpineWave(dt);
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
                float sk, sz;   // read live so the in-game sliders act immediately
                if (s.kind == 0) { sk = tailStiffness[Mathf.Clamp(s.j, 0, tailStiffness.Length - 1)] / Mathf.Max(0.05f, tailFlop * tailFlop); sz = tailDamping; }
                else if (s.kind == 1) { sk = earStiffness; sz = earDamping; }
                else { sk = bellyStiffness; sz = bellyDamping; }
                Vector3 P = root.InverseTransformPoint(s.t.position);
                Vector3 T = root.InverseTransformPoint(s.t.TransformPoint(s.tip));
                if (!s.init) { s.p = T; s.v = Vector3.zero; s.tPrev = T; s.init = true; }
                Vector3 vT = (T - s.tPrev) / dt;
                float c = 2f * sz * Mathf.Sqrt(sk);
                for (int i = 0; i < n; i++)
                {
                    Vector3 Ts = Vector3.Lerp(s.tPrev, T, (i + 1f) / n);
                    Vector3 a = sk * (Ts - s.p) + c * (vT - s.v);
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

        public void ResetState() { foreach (var s in sims) s.init = false; headInit = false; waveInit = false; }

        static Vector3 YPR(Quaternion q)   // (yaw, pitch [+ = nose down], roll) in degrees, root space
        {
            var F = q * Vector3.forward; var X = q * Vector3.right;
            return new Vector3(Mathf.Atan2(F.x, F.z) * Mathf.Rad2Deg, -Mathf.Asin(Mathf.Clamp(F.y, -1f, 1f)) * Mathf.Rad2Deg, Mathf.Asin(Mathf.Clamp(X.y, -1f, 1f)) * Mathf.Rad2Deg);
        }

        // Pelvis leads; four spring-damped stages (loin, chest, neck base, head) each chase the one behind,
        // so yaw / pitch / roll travel forward along the body as a lagging wave. Legs are then re-aimed (IK).
        void SpineWave(float dt)
        {
            var root = transform; var rInv = Quaternion.Inverse(root.rotation);
            Vector3 drv = YPR(rInv * pelvis.rotation);
            var W0 = new Vector3[2]; var R0 = new Quaternion[2]; var E0 = new Vector3[2];
            for (int s = 0; s < 2; s++)
            {
                if (carp[s] == null) continue;
                W0[s] = root.InverseTransformPoint(carp[s].position); R0[s] = rInv * carp[s].rotation; E0[s] = root.InverseTransformPoint(fore[s].position);
            }
            if (!waveInit) { for (int k = 0; k < 4; k++) { wave[k] = drv; waveV[k] = Vector3.zero; } drvPrev = drv; waveInit = true; }
            int n = Mathf.Max(1, Mathf.CeilToInt(dt * 120f - 1e-4f)); float h = dt / n;
            for (int i = 0; i < n; i++)
            {
                Vector3 target = Vector3.Lerp(drvPrev, drv, (i + 1f) / n);
                for (int k = 0; k < 4; k++)
                {
                    Vector3 tgt = k == 0 ? target : wave[k - 1];
                    float kk = spineStiffness[k] / Mathf.Max(0.05f, spineLag * spineLag), cc = 2f * spineDamping * Mathf.Sqrt(kk);
                    Vector3 a = kk * (tgt - wave[k]) - cc * waveV[k];
                    waveV[k] += a * h; wave[k] += waveV[k] * h;
                }
            }
            drvPrev = drv;
            var ch = new Vector3(waveYaw, wavePitch, waveRoll);
            var A = new Vector3[5];
            for (int k = 0; k < 4; k++) A[k + 1] = spineGain[k] * spineStrength * Vector3.Scale(ch, wave[k] - drv);
            Vector3 prev = Vector3.zero;
            for (int j = 0; j < spineT.Length; j++)
            {
                Vector3 cur = Vector3.zero;
                for (int q = 0; q < 4; q++)
                    if (Anchors[q] <= j && j <= Anchors[q + 1]) { float f = (j - Anchors[q]) / (float)(Anchors[q + 1] - Anchors[q]); cur = Vector3.Lerp(A[q], A[q + 1], f); break; }
                Vector3 d = cur - prev; prev = cur;
                spineT[j].localRotation = spineT[j].localRotation * Quaternion.Euler(d.y, d.x, d.z);
            }
            if (!legLock) return;
            for (int s = 0; s < 2; s++)
            {
                if (hum[s] == null || fore[s] == null || carp[s] == null) continue;
                Vector3 S = root.InverseTransformPoint(hum[s].position);
                float a = lenA[s], b = lenB[s];
                Vector3 dv = W0[s] - S; float dist = dv.magnitude;
                float dc = Mathf.Clamp(dist, Mathf.Abs(a - b) + 1e-4f, a + b - 1e-4f); Vector3 u = dv / dist;
                Vector3 pole = E0[s] - S; Vector3 pp = pole - Vector3.Dot(pole, u) * u;
                pp = pp.sqrMagnitude > 1e-18f ? pp.normalized : new Vector3(0, 0, -1);
                float ca = (a * a + dc * dc - b * b) / (2f * a * dc);
                Vector3 E = S + a * (ca * u + Mathf.Sqrt(Mathf.Max(0f, 1f - ca * ca)) * pp);
                Vector3 Pf = root.InverseTransformPoint(fore[s].position);
                hum[s].rotation = root.rotation * (Quaternion.FromToRotation(Pf - S, E - S) * (rInv * hum[s].rotation));
                Pf = root.InverseTransformPoint(fore[s].position);
                Vector3 Pc = root.InverseTransformPoint(carp[s].position);
                fore[s].rotation = root.rotation * (Quaternion.FromToRotation(Pc - Pf, W0[s] - Pf) * (rInv * fore[s].rotation));
                carp[s].rotation = root.rotation * R0[s];
            }
        }
    }
}
