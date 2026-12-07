// Small helpers for building flat-shaded, vertex-coloured low-poly meshes.
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Sniper
{
    public class MeshKit
    {
        public readonly List<Vector3> v = new List<Vector3>();
        public readonly List<Color> c = new List<Color>();
        public readonly List<int> t = new List<int>();

        // flat triangle (own vertices so it gets a facet normal); front face is clockwise in Unity
        // 'outward' (optional) flips the winding so the facet faces that direction
        public void Tri(Vector3 a, Vector3 b, Vector3 cc, Color col, Vector3 outward = default)
        {
            if (outward != Vector3.zero && Vector3.Dot(Vector3.Cross(b - a, cc - a), outward) < 0) { var tmp = b; b = cc; cc = tmp; }
            int i = v.Count;
            v.Add(a); v.Add(b); v.Add(cc);
            c.Add(col); c.Add(col); c.Add(col);
            t.Add(i); t.Add(i + 1); t.Add(i + 2);
        }
        public void Quad(Vector3 a, Vector3 b, Vector3 cc, Vector3 d, Color col, Vector3 outward = default) { Tri(a, b, cc, col, outward); Tri(a, cc, d, col, outward); }

        // n-sided tapered prism (trunks, pillars). Base at 'basePos', up along 'up'.
        public void Prism(Vector3 basePos, Vector3 up, int n, float r0, float r1, float h, Color side, Color top, float twist = 0f, float jitter = 0f, int seed = 0)
        {
            var rnd = new System.Random(seed);
            var rot = Quaternion.FromToRotation(Vector3.up, up.normalized);
            var lo = new Vector3[n]; var hi = new Vector3[n];
            for (int i = 0; i < n; i++)
            {
                float a = (i / (float)n) * Mathf.PI * 2f + twist;
                float j0 = 1f + (float)(rnd.NextDouble() - 0.5) * jitter, j1 = 1f + (float)(rnd.NextDouble() - 0.5) * jitter;
                lo[i] = basePos + rot * new Vector3(Mathf.Cos(a) * r0 * j0, 0, Mathf.Sin(a) * r0 * j0);
                hi[i] = basePos + rot * new Vector3(Mathf.Cos(a) * r1 * j1, h, Mathf.Sin(a) * r1 * j1);
            }
            var cTop = basePos + rot * new Vector3(0, h, 0);
            for (int i = 0; i < n; i++)
            {
                int k = (i + 1) % n;
                float shade = 0.88f + 0.12f * Mathf.Cos(i * 2.3f);
                var axisPt = basePos + rot * new Vector3(0, h * 0.5f, 0);
                Quad(lo[i], hi[i], hi[k], lo[k], side * shade, (lo[i] + hi[k]) * 0.5f - axisPt);
                if (r1 > 0.0001f) Tri(cTop, hi[k], hi[i], top, up);
            }
        }

        // faceted blob (rocks, canopies): low-res sphere with radial noise
        public void Blob(Vector3 center, Vector3 scale, int seg, int rings, Color col, float noise, int seed, Color? colB = null)
        {
            var rnd = new System.Random(seed);
            var pts = new Vector3[(rings + 1) * seg];
            for (int r = 0; r <= rings; r++)
                for (int s = 0; s < seg; s++)
                {
                    float th = Mathf.PI * r / rings, ph = Mathf.PI * 2f * s / seg + (r % 2) * Mathf.PI / seg;
                    var d = new Vector3(Mathf.Sin(th) * Mathf.Cos(ph), Mathf.Cos(th), Mathf.Sin(th) * Mathf.Sin(ph));
                    float k = (r == 0 || r == rings) ? 1f : 1f + (float)(rnd.NextDouble() - 0.5) * noise;
                    pts[r * seg + s] = center + Vector3.Scale(d * k, scale);
                }
            for (int r = 0; r < rings; r++)
                for (int s = 0; s < seg; s++)
                {
                    int s1 = (s + 1) % seg;
                    var a = pts[r * seg + s]; var b = pts[r * seg + s1]; var cc = pts[(r + 1) * seg + s1]; var d = pts[(r + 1) * seg + s];
                    float lum = Mathf.Lerp(1.08f, 0.8f, r / (float)rings);
                    var col2 = colB.HasValue && ((s + r) % 3 == 0) ? colB.Value : col;
                    if (r != 0) Tri(a, b, d, col2 * lum, (a + b + d) / 3f - center);
                    if (r != rings - 1) Tri(b, cc, d, col2 * lum, (b + cc + d) / 3f - center);
                }
        }

        public void Box(Vector3 center, Vector3 size, Quaternion rot, Color side, Color top)
        {
            var h = size * 0.5f;
            Vector3 P(float x, float y, float z) => center + rot * Vector3.Scale(h, new Vector3(x, y, z));
            Quad(P(-1, 1, -1), P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), top, rot * Vector3.up);
            Quad(P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1), side * 0.6f, rot * Vector3.down);
            Quad(P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), P(1, -1, -1), side * 0.95f, rot * Vector3.back);
            Quad(P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), P(-1, -1, 1), side * 0.85f, rot * Vector3.forward);
            Quad(P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), P(-1, -1, -1), side * 0.78f, rot * Vector3.left);
            Quad(P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), P(1, -1, 1), side, rot * Vector3.right);
        }

        public Mesh ToMesh(string name)
        {
            var m = new Mesh { name = name, indexFormat = v.Count > 65000 ? IndexFormat.UInt32 : IndexFormat.UInt16 };
            m.SetVertices(v); m.SetColors(c); m.SetTriangles(t, 0);
            m.RecalculateNormals(); m.RecalculateBounds();
            return m;
        }

        public GameObject ToObject(string name, Material mat, Transform parent = null, bool shadows = true)
        {
            var go = new GameObject(name);
            if (parent) go.transform.SetParent(parent, false);
            go.AddComponent<MeshFilter>().sharedMesh = ToMesh(name);
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = mat;
            mr.shadowCastingMode = shadows ? ShadowCastingMode.On : ShadowCastingMode.Off;
            return go;
        }

        // smooth UV sphere (eyes)
        public static GameObject Sphere(string name, float r, int seg, int rings, Color col)
        {
            var v = new List<Vector3>(); var c = new List<Color>(); var t = new List<int>();
            for (int i = 0; i <= rings; i++)
                for (int j = 0; j <= seg; j++)
                {
                    float th = Mathf.PI * i / rings, ph = 2f * Mathf.PI * j / seg;
                    v.Add(new Vector3(Mathf.Sin(th) * Mathf.Cos(ph), Mathf.Cos(th), Mathf.Sin(th) * Mathf.Sin(ph)) * r);
                    c.Add(col);
                }
            for (int i = 0; i < rings; i++)
                for (int j = 0; j < seg; j++)
                {
                    int a = i * (seg + 1) + j, b = a + seg + 1;
                    t.Add(a); t.Add(a + 1); t.Add(b);
                    t.Add(a + 1); t.Add(b + 1); t.Add(b);
                }
            var m = new Mesh { name = name };
            m.SetVertices(v); m.SetColors(c); m.SetTriangles(t, 0);
            m.RecalculateNormals();
            var go = new GameObject(name);
            go.AddComponent<MeshFilter>().sharedMesh = m;
            var mr = go.AddComponent<MeshRenderer>();
            mr.shadowCastingMode = ShadowCastingMode.Off;
            return go;
        }

        // bone glyph: octahedron from origin to (0,0,len) along +Z
        public static Mesh BoneGlyph(float len, Color col)
        {
            var k = new MeshKit();
            float w = Mathf.Min(0.006f, len * 0.18f);
            Vector3 a = Vector3.zero, b = new Vector3(0, 0, len);
            Vector3 m = new Vector3(0, 0, len * 0.2f);
            Vector3[] ring = { m + new Vector3(w, 0, 0), m + new Vector3(0, w, 0), m + new Vector3(-w, 0, 0), m + new Vector3(0, -w, 0) };
            for (int i = 0; i < 4; i++)
            {
                var r0 = ring[i]; var r1 = ring[(i + 1) % 4];
                float sh = 0.75f + 0.25f * (i % 2);
                var mid = (r0 + r1) * 0.5f; var outw = new Vector3(mid.x, mid.y, 0);
                k.Tri(a, r1, r0, col * sh, outw);
                k.Tri(b, r0, r1, col * sh, outw);
            }
            return k.ToMesh("BoneGlyph");
        }
    }
}
