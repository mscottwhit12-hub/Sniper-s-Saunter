// Sniper: anatomical reference for a domestic cat (~4 kg adult), in metres, model space.
// Cat faces +Z, +Y is up, +X is the cat's right. Ground is y = 0.
//
// Proportions follow feline osteology: front limb = scapula 7 cm, humerus 9.5 cm,
// radius/ulna 9 cm, metacarpus 2.8 cm; hind limb = femur 9 cm, tibia 9.3 cm,
// metatarsus 5.5 cm. Stance is digitigrade (only the toe pads touch the ground),
// elbows point back and sit at the bottom of the ribcage, stifles (knees) point
// forward, hocks sit ~6.5 cm off the ground. Withers ~26 cm, hips ~20 cm.
using System.Collections.Generic;
using UnityEngine;

namespace Sniper
{
    public enum B
    {
        Pelvis, Spine1, Spine2, Spine3, Spine4, Neck, Head, EarL, EarR,
        ScapulaL, HumerusL, ForearmL, CarpusL, FPawL,
        ScapulaR, HumerusR, ForearmR, CarpusR, FPawR,
        FemurL, TibiaL, TarsusL, HPawL,
        FemurR, TibiaR, TarsusR, HPawR,
        Tail0, Tail1, Tail2, Tail3, Tail4, Tail5, Tail6, Tail7,
        Count
    }

    public static class CatAnatomy
    {
        public const int TailCount = 8;
        public const float TailSegLen = 0.034f;
        public static readonly Vector3 TailDir = new Vector3(0f, -0.3f, -1f).normalized;

        // side: -1 = left, +1 = right
        static Vector3 S(float s, float x, float y, float z) => new Vector3(s * x, y, z);

        public struct Joint { public B bone; public B parent; public Vector3 pos; public Vector3 tip; }

        public static Joint[] Joints;
        public static Vector3 NoseTip = new Vector3(0f, 0.272f, 0.272f);

        static CatAnatomy() { Build(); }

        static void Build()
        {
            var j = new Joint[(int)B.Count];
            void Set(B b, B parent, Vector3 p) { j[(int)b] = new Joint { bone = b, parent = parent, pos = p }; }

            Set(B.Pelvis, B.Count, new Vector3(0f, 0.205f, -0.165f));
            Set(B.Spine1, B.Pelvis, new Vector3(0f, 0.222f, -0.105f)); // lumbar
            Set(B.Spine2, B.Spine1, new Vector3(0f, 0.232f, -0.040f)); // lumbar
            Set(B.Spine3, B.Spine2, new Vector3(0f, 0.236f, 0.025f));  // thoracic
            Set(B.Spine4, B.Spine3, new Vector3(0f, 0.232f, 0.090f));  // withers / chest
            Set(B.Neck, B.Spine4, new Vector3(0f, 0.238f, 0.145f));    // cervical
            Set(B.Head, B.Neck, new Vector3(0f, 0.283f, 0.195f));      // atlas / skull
            Set(B.EarL, B.Head, S(-1, 0.027f, 0.322f, 0.208f));
            Set(B.EarR, B.Head, S(1, 0.027f, 0.322f, 0.208f));

            for (int k = 0; k < 2; k++)
            {
                float s = k == 0 ? -1f : 1f;
                B sc = k == 0 ? B.ScapulaL : B.ScapulaR;
                Set(sc, B.Spine4, S(s, 0.030f, 0.250f, 0.114f));           // dorsal border of scapula
                Set(sc + 1, sc, S(s, 0.046f, 0.200f, 0.150f));             // shoulder joint
                Set(sc + 2, sc + 1, S(s, 0.046f, 0.127f, 0.092f));         // elbow (points back)
                Set(sc + 3, sc + 2, S(s, 0.040f, 0.037f, 0.104f));         // carpus (wrist)
                Set(sc + 4, sc + 3, S(s, 0.038f, 0.012f, 0.117f));         // front paw pads
                B fe = k == 0 ? B.FemurL : B.FemurR;
                Set(fe, B.Pelvis, S(s, 0.045f, 0.195f, -0.165f));          // hip (acetabulum)
                Set(fe + 1, fe, S(s, 0.050f, 0.120f, -0.115f));            // stifle (knee, points forward)
                Set(fe + 2, fe + 1, S(s, 0.043f, 0.065f, -0.190f));        // hock (tarsus)
                Set(fe + 3, fe + 2, S(s, 0.040f, 0.012f, -0.175f));        // hind paw pads
            }

            var tb = new Vector3(0f, 0.212f, -0.215f);
            for (int t = 0; t < TailCount; t++)
                Set(B.Tail0 + t, t == 0 ? B.Pelvis : B.Tail0 + t - 1, tb + TailDir * (TailSegLen * t));

            // tips: where each bone "points" in rest pose (used for aiming and lengths)
            for (int i = 0; i < j.Length; i++) j[i].tip = j[i].pos + Vector3.forward * 0.03f;
            void SetTip(B b, Vector3 t) { j[(int)b].tip = t; }
            SetTip(B.Pelvis, j[(int)B.Spine1].pos);
            SetTip(B.Spine1, j[(int)B.Spine2].pos);
            SetTip(B.Spine2, j[(int)B.Spine3].pos);
            SetTip(B.Spine3, j[(int)B.Spine4].pos);
            SetTip(B.Spine4, j[(int)B.Neck].pos);
            SetTip(B.Neck, j[(int)B.Head].pos);
            SetTip(B.Head, NoseTip);
            SetTip(B.EarL, S(-1, 0.039f, 0.370f, 0.203f));
            SetTip(B.EarR, S(1, 0.039f, 0.370f, 0.203f));
            for (int k = 0; k < 2; k++)
            {
                float s = k == 0 ? -1f : 1f;
                B sc = k == 0 ? B.ScapulaL : B.ScapulaR;
                for (int q = 0; q < 4; q++) SetTip(sc + q, j[(int)(sc + q + 1)].pos);
                SetTip(sc + 4, S(s, 0.038f, 0.005f, 0.140f));
                B fe = k == 0 ? B.FemurL : B.FemurR;
                for (int q = 0; q < 3; q++) SetTip(fe + q, j[(int)(fe + q + 1)].pos);
                SetTip(fe + 3, S(s, 0.040f, 0.005f, -0.150f));
            }
            for (int t = 0; t < TailCount; t++) SetTip(B.Tail0 + t, tb + TailDir * (TailSegLen * (t + 1)));
            Joints = j;
        }

        public static Vector3 P(B b) => Joints[(int)b].pos;
        public static Vector3 Tip(B b) => Joints[(int)b].tip;
        public static float Len(B b) => (Joints[(int)b].tip - Joints[(int)b].pos).magnitude;
        public static Vector3 RestDir(B b) => (Joints[(int)b].tip - Joints[(int)b].pos).normalized;

        // ---------------- Signed-distance "sculpt" of the body ----------------
        public enum Kind { Ellipsoid, RoundCone }
        public enum Bind { Bone, Spine }

        public class Prim
        {
            public Kind kind; public Vector3 a, b, radii; public float r1, r2;
            public Bind bind; public B bone; public bool torso; public float tau = 0.006f; public float k = 0.010f;
            public Vector3 min, max;
            public void Bounds()
            {
                if (kind == Kind.Ellipsoid) { min = a - radii; max = a + radii; }
                else
                {
                    float r = Mathf.Max(r1, r2);
                    min = Vector3.Min(a, b) - Vector3.one * r; max = Vector3.Max(a, b) + Vector3.one * r;
                }
            }
        }

        public static List<Prim> Prims()
        {
            var L = new List<Prim>();
            Prim E(Vector3 c, Vector3 r, Bind bind, B bone, bool torso = false)
            { var p = new Prim { kind = Kind.Ellipsoid, a = c, radii = r, bind = bind, bone = bone, torso = torso }; L.Add(p); return p; }
            Prim C(Vector3 a, Vector3 b, float r1, float r2, B bone)
            { var p = new Prim { kind = Kind.RoundCone, a = a, b = b, r1 = r1, r2 = r2, bind = Bind.Bone, bone = bone }; L.Add(p); return p; }

            // trunk: deep, laterally narrow ribcage; long flexible loin; muscular haunch; primordial pouch
            E(new Vector3(0, 0.188f, 0.080f), new Vector3(0.056f, 0.070f, 0.092f), Bind.Spine, B.Spine4, true).tau = 0.01f;
            E(new Vector3(0, 0.190f, -0.040f), new Vector3(0.054f, 0.060f, 0.098f), Bind.Spine, B.Spine2, true).tau = 0.01f;
            E(new Vector3(0, 0.185f, -0.160f), new Vector3(0.058f, 0.060f, 0.062f), Bind.Spine, B.Pelvis, true).tau = 0.01f;
            E(new Vector3(0, 0.148f, -0.100f), new Vector3(0.042f, 0.034f, 0.060f), Bind.Spine, B.Spine1, true).tau = 0.01f;
            // neck and head
            C(new Vector3(0, 0.222f, 0.120f), new Vector3(0, 0.272f, 0.180f), 0.042f, 0.036f, B.Neck).tau = 0.009f;
            E(new Vector3(0, 0.293f, 0.215f), new Vector3(0.044f, 0.040f, 0.043f), Bind.Bone, B.Head);
            E(new Vector3(0, 0.277f, 0.226f), new Vector3(0.047f, 0.028f, 0.032f), Bind.Bone, B.Head);
            E(new Vector3(0, 0.271f, 0.253f), new Vector3(0.021f, 0.017f, 0.017f), Bind.Bone, B.Head);
            E(new Vector3(0, 0.257f, 0.244f), new Vector3(0.014f, 0.011f, 0.014f), Bind.Bone, B.Head);

            for (int k = 0; k < 2; k++)
            {
                float s = k == 0 ? -1f : 1f;
                B sc = k == 0 ? B.ScapulaL : B.ScapulaR;
                C(P(sc), P(sc + 1), 0.013f, 0.024f, sc);
                C(P(sc + 1), P(sc + 2), 0.024f, 0.017f, sc + 1);
                C(P(sc + 2), P(sc + 3), 0.016f, 0.011f, sc + 2);
                C(P(sc + 3), P(sc + 4), 0.011f, 0.0115f, sc + 3);
                E(S(s, 0.038f, 0.012f, 0.124f), new Vector3(0.014f, 0.011f, 0.018f), Bind.Bone, sc + 4);

                B fe = k == 0 ? B.FemurL : B.FemurR;
                C(P(fe), P(fe + 1), 0.036f, 0.019f, fe);
                E(S(s, 0.048f, 0.162f, -0.145f), new Vector3(0.030f, 0.045f, 0.045f), Bind.Bone, fe);
                C(P(fe + 1), P(fe + 2), 0.018f, 0.0095f, fe + 1);
                E(S(s, 0.043f, 0.066f, -0.203f), Vector3.one * 0.009f, Bind.Bone, fe + 2); // calcaneus (point of hock)
                C(P(fe + 2), P(fe + 3), 0.0095f, 0.0105f, fe + 2);
                E(S(s, 0.040f, 0.012f, -0.168f), new Vector3(0.014f, 0.011f, 0.019f), Bind.Bone, fe + 3);
            }
            for (int t = 0; t < TailCount; t++)
            {
                float r0 = Mathf.Lerp(0.014f, 0.0075f, t / (float)TailCount);
                float r1 = Mathf.Lerp(0.014f, 0.0075f, (t + 1) / (float)TailCount);
                C(Tip(B.Tail0 + t) - TailDir * TailSegLen, Tip(B.Tail0 + t), r0, t == TailCount - 1 ? 0.005f : r1, B.Tail0 + t).k = 0.002f; // near-hard union: no beading at joints
            }
            foreach (var p in L) p.Bounds();
            return L;
        }

        // spine "ownership" along z for torso primitives
        static readonly B[] spineChain = { B.Pelvis, B.Spine1, B.Spine2, B.Spine3, B.Spine4, B.Neck };
        public static void SpineWeights(float z, float[] w, float scale)
        {
            for (int i = 0; i < spineChain.Length; i++)
            {
                var b = spineChain[i];
                float c = (P(b).z + Tip(b).z) * 0.5f;
                float d = z - c;
                if (i == 0 && d < 0) d = 0;
                if (i == spineChain.Length - 1 && d > 0) d = 0;
                d /= 0.035f;
                w[(int)b] += scale * Mathf.Exp(-d * d);
            }
        }

        // ---------------- SDF helpers ----------------
        public static float SdEllipsoid(Vector3 p, Vector3 c, Vector3 r)
        {
            p -= c;
            float k0 = new Vector3(p.x / r.x, p.y / r.y, p.z / r.z).magnitude;
            float k1 = new Vector3(p.x / (r.x * r.x), p.y / (r.y * r.y), p.z / (r.z * r.z)).magnitude;
            return k1 < 1e-7f ? -Mathf.Min(r.x, Mathf.Min(r.y, r.z)) : k0 * (k0 - 1f) / k1;
        }

        public static float SdRoundCone(Vector3 p, Vector3 a, Vector3 b, float r1, float r2)
        {
            Vector3 ba = b - a; float l2 = Vector3.Dot(ba, ba);
            float rr = r1 - r2; float a2 = l2 - rr * rr; float il2 = 1f / l2;
            Vector3 pa = p - a; float y = Vector3.Dot(pa, ba); float z = y - l2;
            Vector3 xv = pa * l2 - ba * y; float x2 = Vector3.Dot(xv, xv);
            float y2 = y * y * l2, z2 = z * z * l2;
            float k = Mathf.Sign(rr) * rr * rr * x2;
            if (rr == 0f) k = 0f;
            if (Mathf.Sign(z) * a2 * z2 > k) return Mathf.Sqrt(x2 + z2) * il2 - r2;
            if (Mathf.Sign(y) * a2 * y2 < k) return Mathf.Sqrt(x2 + y2) * il2 - r1;
            return (Mathf.Sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
        }

        public static float Eval(Prim p, Vector3 x) =>
            p.kind == Kind.Ellipsoid ? SdEllipsoid(x, p.a, p.radii) : SdRoundCone(x, p.a, p.b, p.r1, p.r2);

        public static float SMin(float a, float b, float k)
        {
            float h = Mathf.Max(k - Mathf.Abs(a - b), 0f) / k;
            return Mathf.Min(a, b) - h * h * k * 0.25f;
        }
    }
}
