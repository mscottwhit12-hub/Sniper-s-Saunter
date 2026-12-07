// Test meadow: flat field for gait review, a rolling patch for uneven-ground paw IK,
// mossy ruin ledges at 0.10 / 0.28 / 0.50 / 0.85 / 1.25 m for jumps and drops.
// HeightAt() is the paw ground probe; it matches the rendered triangles exactly.
using System.Collections.Generic;
using UnityEngine;

namespace Sniper
{
    public class DemoWorld : MonoBehaviour
    {
        public struct Block { public Vector2 c, size; public float h, yaw; }
        public readonly List<Block> blocks = new List<Block>();

        const float Half = 24f, Cell = 0.4f;
        int n;
        float[] hgt;

        public static readonly Color Grass = new Color(0.50f, 0.62f, 0.32f);
        public static readonly Color GrassB = new Color(0.62f, 0.70f, 0.36f);
        public static readonly Color Stone = new Color(0.62f, 0.60f, 0.56f);
        public static readonly Color Moss = new Color(0.40f, 0.52f, 0.28f);

        public void Build(Material mat, Material unlit)
        {
            // ledges: (x, z), size, height, yaw(deg)
            AddBlock(-1.2f, 1.5f, 0.5f, 0.5f, 0.10f, 10);
            AddBlock(0.0f, 2.2f, 1.2f, 0.6f, 0.28f, 0);
            AddBlock(1.6f, 2.8f, 0.8f, 0.8f, 0.50f, -8);
            AddBlock(-1.8f, 3.4f, 1.0f, 1.2f, 0.85f, 0);
            AddBlock(0.4f, 4.7f, 0.7f, 0.7f, 1.25f, 4);
            AddBlock(2.9f, 1.0f, 2.0f, 0.35f, 0.20f, 30);

            // terrain heights
            n = Mathf.RoundToInt(Half * 2f / Cell);
            hgt = new float[(n + 1) * (n + 1)];
            for (int j = 0; j <= n; j++)
                for (int i = 0; i <= n; i++)
                {
                    float x = -Half + i * Cell, z = -Half + j * Cell;
                    hgt[i + j * (n + 1)] = Terrain(x, z);
                }

            var k = new MeshKit();
            var rnd = new System.Random(7);
            for (int j = 0; j < n; j++)
                for (int i = 0; i < n; i++)
                {
                    Vector3 V(int a, int b) => new Vector3(-Half + a * Cell, hgt[a + b * (n + 1)], -Half + b * Cell);
                    var p00 = V(i, j); var p10 = V(i + 1, j); var p01 = V(i, j + 1); var p11 = V(i + 1, j + 1);
                    float r = (float)rnd.NextDouble();
                    var c = Color.Lerp(Grass, GrassB, r * 0.6f + Mathf.PerlinNoise(p00.x * 0.15f, p00.z * 0.15f) * 0.4f);
                    // split along p00-p11 (must match HeightAt)
                    k.Tri(p00, p01, p11, c, Vector3.up);
                    k.Tri(p00, p11, p10, c * 0.97f, Vector3.up);
                }
            k.ToObject("Ground", mat, transform, false).GetComponent<MeshRenderer>().receiveShadows = true;

            // ruins
            var ruins = new MeshKit();
            int seed = 1;
            foreach (var b in blocks)
            {
                var rot = Quaternion.Euler(0, b.yaw, 0);
                float baseY = Terrain(b.c.x, b.c.y) - 0.2f;
                float height = b.h - baseY;
                var center = new Vector3(b.c.x, baseY + height * 0.5f, b.c.y);
                var stone = Stone * (0.92f + 0.08f * Mathf.Sin(seed * 3.1f));
                ruins.Box(center, new Vector3(b.size.x, height, b.size.y), rot, stone, Moss);
                // moss lip on top edge
                ruins.Box(new Vector3(b.c.x, b.h - 0.012f, b.c.y), new Vector3(b.size.x + 0.02f, 0.024f, b.size.y + 0.02f), rot, Moss * 0.9f, Moss);
                seed++;
            }
            // broken arch and columns in the distance (decor, not walkable)
            ruins.Prism(new Vector3(-4.5f, 0, 6.5f), Vector3.up, 8, 0.32f, 0.3f, 2.6f, Stone, Moss, 0, 0.08f, 3);
            ruins.Prism(new Vector3(-2.3f, 0, 7.2f), Vector3.up, 8, 0.32f, 0.3f, 1.7f, Stone, Moss, 0.2f, 0.08f, 4);
            ruins.Box(new Vector3(-3.6f, 2.75f, 6.75f), new Vector3(2.0f, 0.3f, 0.55f), Quaternion.Euler(0, -18, 6), Stone, Moss);
            ruins.Prism(new Vector3(5.5f, 0, -6f), Vector3.up, 6, 0.28f, 0.26f, 1.1f, Stone, Moss, 0, 0.1f, 5);
            ruins.ToObject("Ruins", mat, transform);

            // trees, rocks, grass, flowers
            var flora = new MeshKit();
            var fr = new System.Random(11);
            for (int t = 0; t < 46; t++)
            {
                float a = (float)fr.NextDouble() * Mathf.PI * 2f, d = 9f + (float)fr.NextDouble() * 12f;
                var p = new Vector3(Mathf.Cos(a) * d, 0, Mathf.Sin(a) * d); p.y = Terrain(p.x, p.z) - 0.05f;
                float s = 0.8f + (float)fr.NextDouble() * 0.7f;
                var bark = new Color(0.42f, 0.32f, 0.25f);
                flora.Prism(p, Vector3.up, 6, 0.16f * s, 0.1f * s, 1.6f * s, bark, bark, 0, 0.1f, t);
                bool birch = t % 3 == 0;
                var leaf = birch ? new Color(0.86f, 0.70f, 0.30f) : new Color(0.33f, 0.52f, 0.30f);
                var leafB = birch ? new Color(0.92f, 0.56f, 0.28f) : new Color(0.42f, 0.60f, 0.32f);
                flora.Blob(p + Vector3.up * 2.1f * s, new Vector3(1.1f, 1.2f, 1.1f) * s, 7, 5, leaf, 0.35f, t * 7, leafB);
                flora.Blob(p + new Vector3(0.5f, 1.6f, 0.3f) * s, new Vector3(0.7f, 0.65f, 0.7f) * s, 6, 4, leafB, 0.35f, t * 9, leaf);
            }
            for (int r = 0; r < 40; r++)
            {
                float a = (float)fr.NextDouble() * Mathf.PI * 2f, d = 3.5f + (float)fr.NextDouble() * 14f;
                var p = new Vector3(Mathf.Cos(a) * d, 0, Mathf.Sin(a) * d); p.y = Terrain(p.x, p.z);
                if (InsideAnyBlock(p.x, p.z, 0.6f) || Mathf.Abs(p.x) < 3.5f && p.z < -0.5f && p.z > -6f) continue;
                float s = 0.1f + (float)fr.NextDouble() * 0.35f;
                flora.Blob(p, new Vector3(1.2f, 0.7f, 1f) * s, 6, 4, Stone * 0.9f, 0.45f, r * 13, Moss);
            }
            var grassMk = new MeshKit();
            for (int g = 0; g < 2600; g++)
            {
                float x = ((float)fr.NextDouble() * 2f - 1f) * 16f, z = ((float)fr.NextDouble() * 2f - 1f) * 16f;
                if (InsideAnyBlock(x, z, 0.05f)) continue;
                var p = new Vector3(x, Terrain(x, z), z);
                float hgtG = 0.06f + (float)fr.NextDouble() * 0.12f, a = (float)fr.NextDouble() * 6.28f;
                var c = Color.Lerp(GrassB, new Color(0.75f, 0.80f, 0.42f), (float)fr.NextDouble());
                for (int b = 0; b < 3; b++)
                {
                    float aa = a + b * 2.1f;
                    var dir = new Vector3(Mathf.Cos(aa), 0, Mathf.Sin(aa));
                    var side = new Vector3(-dir.z, 0, dir.x) * 0.012f;
                    var tip = p + Vector3.up * hgtG + dir * hgtG * 0.35f;
                    grassMk.Tri(p - side, tip, p + side, c, Vector3.Cross(tip - p, side));
                    grassMk.Tri(p + side, tip, p - side, c * 0.9f, -Vector3.Cross(tip - p, side));
                }
                if (g % 9 == 0) // flower
                {
                    var fc = g % 2 == 0 ? new Color(0.95f, 0.93f, 0.85f) : new Color(0.62f, 0.66f, 0.95f);
                    var top = p + Vector3.up * (hgtG + 0.03f);
                    grassMk.Blob(top, Vector3.one * 0.014f, 5, 3, fc, 0.2f, g);
                }
            }
            flora.ToObject("Flora", mat, transform);
            grassMk.ToObject("Grass", mat, transform, false);

            // distant mountains + sky band (unlit)
            var far = new MeshKit();
            for (int m = 0; m < 28; m++)
            {
                float a0 = m / 28f * Mathf.PI * 2f, a1 = (m + 1) / 28f * Mathf.PI * 2f;
                float h = 6f + 5f * Mathf.PerlinNoise(m * 0.7f, 0.3f);
                var b0 = new Vector3(Mathf.Cos(a0), 0, Mathf.Sin(a0)) * 60f; var b1 = new Vector3(Mathf.Cos(a1), 0, Mathf.Sin(a1)) * 60f;
                var top = (b0 + b1) * 0.5f * 0.97f + Vector3.up * h;
                var c = Color.Lerp(new Color(0.55f, 0.66f, 0.78f), new Color(0.68f, 0.76f, 0.86f), (m % 3) / 3f);
                far.Tri(b0 - Vector3.up, top, b1 - Vector3.up, c, -(b0 + b1));
            }
            far.ToObject("Mountains", unlit, transform, false);
        }

        void AddBlock(float x, float z, float sx, float sz, float h, float yaw)
        {
            float g = Terrain(x, z);
            blocks.Add(new Block { c = new Vector2(x, z), size = new Vector2(sx, sz), h = g + h, yaw = yaw });
        }

        // gentle hills east of the start and around the edges; flat meadow in the middle
        static float Terrain(float x, float z)
        {
            float r = Mathf.Sqrt(x * x + z * z);
            float mask = Mathf.Max(Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(3.8f, 6.5f, x)), Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(9f, 16f, r)));
            float h = 0.16f * Mathf.Sin(0.9f * x + 0.3f) * Mathf.Cos(0.7f * z) + 0.09f * Mathf.Sin(1.7f * x + 2.1f * z) + 0.045f * Mathf.Sin(3.1f * x - 2.3f * z);
            return (h + 0.12f) * mask + (r > 14f ? (r - 14f) * 0.12f : 0f);
        }

        bool InsideAnyBlock(float x, float z, float pad)
        {
            foreach (var b in blocks) if (Inside(b, x, z, pad)) return true;
            return false;
        }

        static bool Inside(Block b, float x, float z, float pad)
        {
            float a = -b.yaw * Mathf.Deg2Rad;
            float dx = x - b.c.x, dz = z - b.c.y;
            float lx = dx * Mathf.Cos(a) + dz * Mathf.Sin(a);
            float lz = -dx * Mathf.Sin(a) + dz * Mathf.Cos(a);
            return Mathf.Abs(lx) <= b.size.x * 0.5f + pad && Mathf.Abs(lz) <= b.size.y * 0.5f + pad;
        }

        // vertical ground probe ("raycast down"): exact triangle height + ledge tops
        public float HeightAt(Vector3 p) => HeightAt(p.x, p.z);
        public float HeightAt(float x, float z)
        {
            float h = 0f;
            if (hgt != null)
            {
                float fx = (x + Half) / Cell, fz = (z + Half) / Cell;
                int i = Mathf.Clamp(Mathf.FloorToInt(fx), 0, n - 1), j = Mathf.Clamp(Mathf.FloorToInt(fz), 0, n - 1);
                float u = Mathf.Clamp01(fx - i), v = Mathf.Clamp01(fz - j);
                float h00 = hgt[i + j * (n + 1)], h10 = hgt[i + 1 + j * (n + 1)], h01 = hgt[i + (j + 1) * (n + 1)], h11 = hgt[i + 1 + (j + 1) * (n + 1)];
                // triangles (00,01,11) when v>=u, (00,11,10) when u>v
                h = v >= u ? h00 + (h11 - h01) * u + (h01 - h00) * v : h00 + (h10 - h00) * u + (h11 - h10) * v;
            }
            foreach (var b in blocks) if (Inside(b, x, z, 0f)) h = Mathf.Max(h, b.h);
            return h;
        }

        public Block Get(int i) => blocks[i];
    }
}
