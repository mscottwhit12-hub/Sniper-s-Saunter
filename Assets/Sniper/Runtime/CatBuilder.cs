// Builds Sniper at runtime: one continuous skinned mesh + the anatomical skeleton.
// Body surface = smooth union of anatomical SDF volumes, polygonised with Surface Nets
// (one watertight shell, no detached parts), then lightly relaxed. Skin weights come from
// how close each vertex is to each bone's volume, so joints blend over 1-2 cm of skin.
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Sniper
{
    public class CatRig
    {
        public Transform root, armature;
        public Transform[] bones = new Transform[(int)B.Count];
        public SkinnedMeshRenderer smr;
        public Mesh mesh;
        public Transform this[B b] => bones[(int)b];
        public int triCount, vertCount;
        public Transform[] pupils = new Transform[2];
    }

    public static class CatBuilder
    {
        // Sniper's coat: charcoal tabby, white bib and socks, amber eyes. Swap freely.
        public static Color Base = new Color(0.30f, 0.30f, 0.33f);
        public static Color Stripe = new Color(0.12f, 0.12f, 0.14f);
        public static Color White = new Color(0.93f, 0.91f, 0.88f);
        public static Color Pink = new Color(0.86f, 0.55f, 0.58f);
        public static Color Eye = new Color(0.95f, 0.66f, 0.16f);

        public static CatRig Build(Material skinMat, float cell = 0.005f)
        {
            var rig = new CatRig();
            var go = new GameObject("Sniper");
            rig.root = go.transform;
            rig.armature = new GameObject("Armature").transform;
            rig.armature.SetParent(rig.root, false);

            // skeleton (identity rest rotations; offsets carry the anatomy)
            for (int i = 0; i < (int)B.Count; i++)
                rig.bones[i] = new GameObject(((B)i).ToString()).transform;
            for (int i = 0; i < (int)B.Count; i++)
            {
                var jt = CatAnatomy.Joints[i];
                var t = rig.bones[i];
                bool top = jt.parent == B.Count;
                t.SetParent(top ? rig.armature : rig.bones[(int)jt.parent], false);
                t.localPosition = top ? jt.pos : jt.pos - CatAnatomy.P(jt.parent);
                t.localRotation = Quaternion.identity;
            }

            var mesh = BuildMesh(cell);
            var bind = new Matrix4x4[(int)B.Count];
            for (int i = 0; i < bind.Length; i++) bind[i] = Matrix4x4.Translate(-CatAnatomy.Joints[i].pos);
            mesh.bindposes = bind;

            var skinGo = new GameObject("SniperMesh");
            skinGo.transform.SetParent(rig.root, false);
            var smr = skinGo.AddComponent<SkinnedMeshRenderer>();
            smr.sharedMesh = mesh;
            smr.bones = rig.bones;
            smr.rootBone = rig[B.Pelvis];
            smr.quality = SkinQuality.Bone4;
            smr.localBounds = new Bounds(Vector3.zero, Vector3.one * 1.4f);
            smr.sharedMaterial = skinMat;
            smr.shadowCastingMode = ShadowCastingMode.On;
            rig.smr = smr; rig.mesh = mesh;
            rig.vertCount = mesh.vertexCount; rig.triCount = (int)(mesh.GetIndexCount(0) / 3);

            AddEyes(rig, skinMat);
            return rig;
        }

        // ------------------------------------------------------------------
        static Mesh BuildMesh(float h)
        {
            var prims = CatAnatomy.Prims();
            Vector3 lo = new Vector3(-0.09f, -0.006f, -0.505f), hi = new Vector3(0.09f, 0.36f, 0.31f);
            int nx = Mathf.CeilToInt((hi.x - lo.x) / h) + 1, ny = Mathf.CeilToInt((hi.y - lo.y) / h) + 1, nz = Mathf.CeilToInt((hi.z - lo.z) / h) + 1;
            var F = new float[nx * ny * nz];
            int Idx(int x, int y, int z) => x + nx * (y + ny * z);

            const float margin = 0.04f;
            for (int z = 0; z < nz; z++)
                for (int y = 0; y < ny; y++)
                    for (int x = 0; x < nx; x++)
                    {
                        var p = lo + new Vector3(x * h, y * h, z * h);
                        F[Idx(x, y, z)] = Field(prims, p, margin);
                    }

            // ---- Surface Nets ----
            var verts = new List<Vector3>();
            var cellV = new int[(nx - 1) * (ny - 1) * (nz - 1)];
            int CIdx(int x, int y, int z) => x + (nx - 1) * (y + (ny - 1) * z);
            for (int i = 0; i < cellV.Length; i++) cellV[i] = -1;
            int[,] cornerOff = new int[8, 3];
            for (int c = 0; c < 8; c++) { cornerOff[c, 0] = c & 1; cornerOff[c, 1] = (c >> 1) & 1; cornerOff[c, 2] = (c >> 2) & 1; }
            int[,] edges = { { 0, 1 }, { 2, 3 }, { 4, 5 }, { 6, 7 }, { 0, 2 }, { 1, 3 }, { 4, 6 }, { 5, 7 }, { 0, 4 }, { 1, 5 }, { 2, 6 }, { 3, 7 } };
            var cv = new float[8];
            for (int z = 0; z < nz - 1; z++)
                for (int y = 0; y < ny - 1; y++)
                    for (int x = 0; x < nx - 1; x++)
                    {
                        int mask = 0;
                        for (int c = 0; c < 8; c++)
                        {
                            cv[c] = F[Idx(x + cornerOff[c, 0], y + cornerOff[c, 1], z + cornerOff[c, 2])];
                            if (cv[c] < 0) mask |= 1 << c;
                        }
                        if (mask == 0 || mask == 255) continue;
                        Vector3 sum = Vector3.zero; int n = 0;
                        for (int e = 0; e < 12; e++)
                        {
                            int a = edges[e, 0], b = edges[e, 1];
                            if ((cv[a] < 0) == (cv[b] < 0)) continue;
                            float t = cv[a] / (cv[a] - cv[b]);
                            var pa = new Vector3(cornerOff[a, 0], cornerOff[a, 1], cornerOff[a, 2]);
                            var pb = new Vector3(cornerOff[b, 0], cornerOff[b, 1], cornerOff[b, 2]);
                            sum += Vector3.Lerp(pa, pb, t); n++;
                        }
                        cellV[CIdx(x, y, z)] = verts.Count;
                        verts.Add(lo + (new Vector3(x, y, z) + sum / n) * h);
                    }

            var tris = new List<int>();
            void Quad(int a, int b, int c, int d, Vector3 axis, bool flip)
            {
                if (a < 0 || b < 0 || c < 0 || d < 0) return;
                var nrm = Vector3.Cross(verts[b] - verts[a], verts[c] - verts[a]);
                bool want = !flip; // outward = +axis when inside→outside along +axis
                bool has = Vector3.Dot(nrm, axis) > 0;
                if (has != want) { int tmp = b; b = d; d = tmp; }
                tris.Add(a); tris.Add(b); tris.Add(c);
                tris.Add(a); tris.Add(c); tris.Add(d);
            }
            for (int z = 1; z < nz - 1; z++)
                for (int y = 1; y < ny - 1; y++)
                    for (int x = 1; x < nx - 1; x++)
                    {
                        float f0 = F[Idx(x, y, z)];
                        bool in0 = f0 < 0;
                        // edge along +X from (x,y,z)
                        if (x < nx - 1 && in0 != (F[Idx(x + 1, y, z)] < 0))
                            Quad(cellV[CIdx(x, y - 1, z - 1)], cellV[CIdx(x, y, z - 1)], cellV[CIdx(x, y, z)], cellV[CIdx(x, y - 1, z)], Vector3.right, !in0);
                        if (y < ny - 1 && in0 != (F[Idx(x, y + 1, z)] < 0))
                            Quad(cellV[CIdx(x - 1, y, z - 1)], cellV[CIdx(x, y, z - 1)], cellV[CIdx(x, y, z)], cellV[CIdx(x - 1, y, z)], Vector3.up, !in0);
                        if (z < nz - 1 && in0 != (F[Idx(x, y, z + 1)] < 0))
                            Quad(cellV[CIdx(x - 1, y - 1, z)], cellV[CIdx(x, y - 1, z)], cellV[CIdx(x, y, z)], cellV[CIdx(x - 1, y, z)], Vector3.forward, !in0);
                    }

            Relax(verts, tris, 2, 0.5f);

            // ---- ears: thin low-poly cones with a cupped pink inner face ----
            var earStart = verts.Count;
            var earTris = new List<int>();
            for (int k = 0; k < 2; k++)
            {
                float s = k == 0 ? -1f : 1f;
                Vector3 inner = new Vector3(s * 0.012f, 0.318f, 0.216f), outer = new Vector3(s * 0.040f, 0.309f, 0.212f);
                Vector3 back = new Vector3(s * 0.028f, 0.315f, 0.193f), apex = CatAnatomy.Tip(k == 0 ? B.EarL : B.EarR);
                Vector3 cup = new Vector3(s * 0.030f, 0.332f, 0.205f);
                int b0 = verts.Count;
                verts.AddRange(new[] { inner, outer, back, apex, cup });
                int[] t = { 0, 3, 4, 4, 3, 1, 0, 4, 1, /*back*/ 0, 2, 3, 2, 1, 3, /*base*/ 0, 1, 2 };
                for (int i = 0; i < t.Length; i += 3)
                {
                    int a = b0 + t[i], b = b0 + t[i + 1], c = b0 + t[i + 2];
                    var n = Vector3.Cross(verts[b] - verts[a], verts[c] - verts[a]);
                    var mid = (verts[a] + verts[b] + verts[c]) / 3f;
                    var center = (inner + outer + back + apex) * 0.25f;
                    if (Vector3.Dot(n, mid - center) < 0) { int tmp = b; b = c; c = tmp; }
                    earTris.Add(a); earTris.Add(b); earTris.Add(c);
                }
            }
            tris.AddRange(earTris);

            // ---- skin weights ----
            int nb = (int)B.Count;
            var bw = new BoneWeight[verts.Count];
            var w = new float[nb];
            for (int i = 0; i < earStart; i++)
            {
                System.Array.Clear(w, 0, nb);
                var p = verts[i];
                foreach (var pr in prims)
                {
                    float d = CatAnatomy.Eval(pr, p);
                    float wt = Mathf.Exp(-Mathf.Max(d, 0f) / pr.tau);
                    if (wt < 1e-4f) continue;
                    if (pr.bind == CatAnatomy.Bind.Spine) CatAnatomy.SpineWeights(p.z, w, wt);
                    else w[(int)pr.bone] += wt;
                }
                bw[i] = Top4(w);
            }
            for (int i = earStart; i < verts.Count; i++)
            {
                int local = (i - earStart) % 5;
                B ear = (i - earStart) < 5 ? B.EarL : B.EarR;
                bool baseV = local == 0 || local == 1 || local == 2;
                bw[i] = baseV
                    ? new BoneWeight { boneIndex0 = (int)ear, weight0 = 0.5f, boneIndex1 = (int)B.Head, weight1 = 0.5f }
                    : new BoneWeight { boneIndex0 = (int)ear, weight0 = 1f };
            }

            // ---- coat colours ----
            var cols = new Color[verts.Count];
            for (int i = 0; i < earStart; i++) cols[i] = Coat(verts[i]);
            for (int i = earStart; i < verts.Count; i++)
            {
                int local = (i - earStart) % 5;
                cols[i] = local == 4 ? Pink : (local == 3 ? Stripe : Base);
            }

            var mesh = new Mesh { name = "SniperBody", indexFormat = IndexFormat.UInt32 };
            mesh.SetVertices(verts);
            mesh.SetTriangles(tris, 0);
            mesh.colors = cols;
            mesh.boneWeights = bw;
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
            return mesh;
        }

        static float Field(List<CatAnatomy.Prim> prims, Vector3 p, float margin)
        {
            float torso = 1e3f, limbs = 1e3f;
            foreach (var pr in prims)
            {
                float d;
                Vector3 q = Vector3.Max(pr.min - p, Vector3.Max(Vector3.zero, p - pr.max));
                float boxD = q.magnitude;
                d = boxD > margin ? boxD : CatAnatomy.Eval(pr, p);
                if (pr.torso) torso = CatAnatomy.SMin(torso, d, 0.035f);
                else limbs = CatAnatomy.SMin(limbs, d, pr.k);
            }
            return CatAnatomy.SMin(torso, limbs, 0.016f);
        }

        static BoneWeight Top4(float[] w)
        {
            int i0 = 0, i1 = 0, i2 = 0, i3 = 0; float w0 = -1, w1 = -1, w2 = -1, w3 = -1;
            for (int i = 0; i < w.Length; i++)
            {
                float v = w[i];
                if (v > w0) { i3 = i2; w3 = w2; i2 = i1; w2 = w1; i1 = i0; w1 = w0; i0 = i; w0 = v; }
                else if (v > w1) { i3 = i2; w3 = w2; i2 = i1; w2 = w1; i1 = i; w1 = v; }
                else if (v > w2) { i3 = i2; w3 = w2; i2 = i; w2 = v; }
                else if (v > w3) { i3 = i; w3 = v; }
            }
            w0 = Mathf.Max(w0, 0); w1 = Mathf.Max(w1, 0); w2 = Mathf.Max(w2, 0); w3 = Mathf.Max(w3, 0);
            float s = w0 + w1 + w2 + w3;
            if (s < 1e-6f) return new BoneWeight { boneIndex0 = (int)B.Spine2, weight0 = 1 };
            return new BoneWeight
            {
                boneIndex0 = i0, weight0 = w0 / s, boneIndex1 = i1, weight1 = w1 / s,
                boneIndex2 = i2, weight2 = w2 / s, boneIndex3 = i3, weight3 = w3 / s
            };
        }

        static void Relax(List<Vector3> v, List<int> t, int iters, float k)
        {
            var nbr = new List<int>[v.Count];
            for (int i = 0; i < v.Count; i++) nbr[i] = new List<int>(6);
            for (int i = 0; i < t.Count; i += 3)
                for (int e = 0; e < 3; e++)
                {
                    int a = t[i + e], b = t[i + (e + 1) % 3];
                    if (!nbr[a].Contains(b)) nbr[a].Add(b);
                    if (!nbr[b].Contains(a)) nbr[b].Add(a);
                }
            var tmp = new Vector3[v.Count];
            for (int it = 0; it < iters; it++)
            {
                // Taubin: smooth (k) then inflate (-k*1.04) so the cat doesn't shrink
                for (int pass = 0; pass < 2; pass++)
                {
                    float f = pass == 0 ? k : -k * 1.04f;
                    for (int i = 0; i < v.Count; i++)
                    {
                        if (nbr[i].Count == 0) { tmp[i] = v[i]; continue; }
                        Vector3 avg = Vector3.zero;
                        foreach (int j in nbr[i]) avg += v[j];
                        avg /= nbr[i].Count;
                        tmp[i] = v[i] + (avg - v[i]) * f;
                    }
                    for (int i = 0; i < v.Count; i++) v[i] = tmp[i];
                }
            }
        }

        static Color Coat(Vector3 p)
        {
            float ax = Mathf.Abs(p.x);
            // white: muzzle/chin, bib, belly, socks
            bool muzzle = p.z > 0.232f && p.y < 0.276f;
            bool bib = p.z > 0.11f && p.z < 0.2f && p.y < 0.24f && p.y > 0.13f && ax < 0.03f;
            bool belly = p.y < 0.145f && p.z > -0.13f && p.z < 0.12f && ax < 0.03f;
            bool frontSock = p.y < 0.05f && p.z > 0.05f;
            bool hindSock = p.y < 0.075f && p.z < -0.12f && p.z > -0.25f;
            if (p.z > 0.262f && p.y > 0.270f && ax < 0.008f) return Pink; // nose leather
            if (muzzle || bib || belly || frontSock || hindSock) return White;

            float n = 0f;
            if (p.z < -0.215f) // tail rings, dark tip
            {
                float along = -(p.z + 0.215f);
                n = Mathf.Sin(along * 85f) > 0.25f ? 1f : 0f;
                if (along > 0.23f) n = 1f;
            }
            else if (p.z > 0.18f && p.y > 0.25f) // forehead "M" and cheek lines
            {
                n = (p.y > 0.305f && Mathf.Sin(ax * 260f) > 0.2f) ? 1f : 0f;
                if (p.y < 0.292f && p.y > 0.276f && ax > 0.032f && Mathf.Sin(p.y * 500f) > 0.3f) n = 1f;
            }
            else
            {
                // mackerel tabby: dorsal stripe + side bars that thin out toward the belly
                float dorsal = (ax < 0.012f && p.y > 0.24f) ? 1f : 0f;
                float bars = Mathf.Sin(p.z * 95f + p.y * 30f + Mathf.Sin(p.y * 40f) * 0.6f);
                float fade = Mathf.InverseLerp(0.14f, 0.24f, p.y);
                if (p.y < 0.13f) { bars = Mathf.Sin(p.y * 160f); fade = 0.8f; } // leg bands
                n = Mathf.Max(dorsal, bars > 0.45f ? fade : 0f);
            }
            var c = Color.Lerp(Base, Stripe, n * 0.85f);
            float shade = Mathf.Lerp(0.85f, 1.05f, Mathf.InverseLerp(0.0f, 0.3f, p.y)); // slightly darker underside
            return c * shade;
        }

        static void AddEyes(CatRig rig, Material mat)
        {
            for (int k = 0; k < 2; k++)
            {
                float s = k == 0 ? -1f : 1f;
                var eye = MeshKit.Sphere("Eye", 0.0085f, 10, 8, Eye);
                eye.transform.SetParent(rig[B.Head], false);
                eye.transform.localPosition = new Vector3(s * 0.020f, 0.291f, 0.247f) - CatAnatomy.P(B.Head);
                eye.transform.localRotation = Quaternion.Euler(0, s * 28f, 0);
                eye.GetComponent<MeshRenderer>().sharedMaterial = mat;
                var pupil = MeshKit.Sphere("Pupil", 0.0045f, 8, 6, new Color(0.03f, 0.03f, 0.03f));
                pupil.transform.SetParent(eye.transform, false);
                pupil.transform.localPosition = new Vector3(0, 0, 0.0062f);
                pupil.transform.localScale = new Vector3(0.45f, 1.5f, 0.6f);
                pupil.GetComponent<MeshRenderer>().sharedMaterial = mat;
                rig.pupils[k] = pupil.transform;
            }
        }
    }
}
