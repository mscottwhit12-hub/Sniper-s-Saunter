// Loads Sniper's skeleton + skinned body from Assets/Sniper/Data/SniperMesh.bytes (tools/build_tripo_mesh.py;
// the low-poly cat's from Assets/Sniper/Data/LowPoly). SNPR v2 colours, v3 + normals/UVs, v4/v5 = v2/v3 + bind poses.
// and builds the GameObject: Sniper > Armature > Pelvis > ... (61 bones) + SniperMesh (SkinnedMeshRenderer).
// Rest pose: every bone has identity rotation; offsets carry the anatomy. Cat faces +Z, metres.
using System.IO;
using System.Text;
using UnityEngine;
using UnityEngine.Rendering;

namespace Sniper
{
    public static class SniperRig
    {
        public class Data
        {
            public string[] names; public int[] parents; public Vector3[] pos, tips;
            public Mesh mesh; public bool textured, flat;
            public int IndexOf(string n) { for (int i = 0; i < names.Length; i++) if (names[i] == n) return i; return -1; }
            public string PathOf(int i)
            {
                string p = names[i];
                for (int q = parents[i]; q >= 0; q = parents[q]) p = names[q] + "/" + p;
                return "Armature/" + p;
            }
        }

        public static Data Load(byte[] bytes)
        {
            var d = new Data();
            using (var br = new BinaryReader(new MemoryStream(bytes)))
            {
                var magic = Encoding.ASCII.GetString(br.ReadBytes(4));
                if (magic != "SNPR") throw new IOException("SniperMesh.bytes: bad header");
                int ver = br.ReadInt32(), nb = br.ReadInt32();
                d.names = new string[nb]; d.parents = new int[nb]; d.pos = new Vector3[nb]; d.tips = new Vector3[nb];
                for (int i = 0; i < nb; i++)
                {
                    int len = br.ReadByte();
                    d.names[i] = Encoding.UTF8.GetString(br.ReadBytes(len));
                    d.parents[i] = br.ReadInt32();
                    d.pos[i] = new Vector3(br.ReadSingle(), br.ReadSingle(), br.ReadSingle());
                    d.tips[i] = ver >= 2 ? new Vector3(br.ReadSingle(), br.ReadSingle(), br.ReadSingle()) : d.pos[i];
                }
                int nv = br.ReadInt32();
                var v = new Vector3[nv];
                for (int i = 0; i < nv; i++) v[i] = new Vector3(br.ReadSingle(), br.ReadSingle(), br.ReadSingle());
                var c = new Color32[nv];
                for (int i = 0; i < nv; i++) { var b = br.ReadBytes(4); c[i] = new Color32(b[0], b[1], b[2], b[3]); }
                var bi = br.ReadBytes(nv * 4);
                var bw = new BoneWeight[nv];
                for (int i = 0; i < nv; i++)
                {
                    float w0 = br.ReadSingle(), w1 = br.ReadSingle(), w2 = br.ReadSingle(), w3 = br.ReadSingle();
                    bw[i] = new BoneWeight
                    {
                        boneIndex0 = bi[i * 4], boneIndex1 = bi[i * 4 + 1], boneIndex2 = bi[i * 4 + 2], boneIndex3 = bi[i * 4 + 3],
                        weight0 = w0, weight1 = w1, weight2 = w2, weight3 = w3
                    };
                }
                int ni = br.ReadInt32();
                var tris = new int[ni];
                for (int i = 0; i < ni; i++) tris[i] = br.ReadInt32();

                var m = new Mesh { name = "SniperBody", indexFormat = nv < 65535 ? IndexFormat.UInt16 : IndexFormat.UInt32 };   // 16-bit indices: smaller download
                m.vertices = v; m.colors32 = c; m.triangles = tris; m.boneWeights = bw;
                if (ver == 3 || ver == 5)
                {
                    // textured (Tripo) body: normals smoothed across UV seams + UVs for the texture
                    var n = new Vector3[nv]; var uv = new Vector2[nv];
                    for (int i = 0; i < nv; i++) n[i] = new Vector3(br.ReadSingle(), br.ReadSingle(), br.ReadSingle());
                    for (int i = 0; i < nv; i++) uv[i] = new Vector2(br.ReadSingle(), br.ReadSingle());
                    m.normals = n; m.uv = uv; m.RecalculateTangents();
                    d.textured = true;
                }
                else
                {
                    m.RecalculateNormals();
                    // faceted body (every face has its own corners): store smooth normals (averaged over corners at the
                    // same spot) so shadows have no cracks; the shader's _Flat lights each face with its plane normal
                    if (ver >= 4 && ni == nv)
                    {
                        var n = m.normals; var sum = new System.Collections.Generic.Dictionary<Vector3, Vector3>();
                        for (int i = 0; i < nv; i++) { sum.TryGetValue(v[i], out var a); sum[v[i]] = a + n[i]; }
                        for (int i = 0; i < nv; i++) n[i] = sum[v[i]].normalized;
                        m.normals = n; d.flat = true;
                    }
                }
                var bind = new Matrix4x4[nb];
                if (ver >= 4)
                {
                    // v4/v5: the mesh is stored in its modelled pose; each bone's bind = inverse of its transform in that pose
                    for (int i = 0; i < nb; i++)
                    {
                        var B = Matrix4x4.identity;
                        for (int rr = 0; rr < 3; rr++) for (int cc = 0; cc < 3; cc++) B[rr, cc] = br.ReadSingle();
                        B[0, 3] = br.ReadSingle(); B[1, 3] = br.ReadSingle(); B[2, 3] = br.ReadSingle();
                        bind[i] = B.inverse;
                    }
                }
                else for (int i = 0; i < nb; i++) bind[i] = Matrix4x4.Translate(-d.pos[i]);
                m.bindposes = bind;
                m.RecalculateBounds();
                d.mesh = m;
            }
            return d;
        }

        /// Builds the hierarchy. `mesh` lets the editor pass the saved mesh asset instead of d.mesh.
        public static GameObject Build(Data d, Material mat, Mesh mesh = null, Mesh bonesMesh = null, Material bonesMat = null)
        {
            var root = new GameObject("Sniper");
            var arm = new GameObject("Armature").transform; arm.SetParent(root.transform, false);
            int nb = d.names.Length;
            var bones = new Transform[nb];
            for (int i = 0; i < nb; i++) bones[i] = new GameObject(d.names[i]).transform;
            for (int i = 0; i < nb; i++)
            {
                int p = d.parents[i];
                bones[i].SetParent(p < 0 ? arm : bones[p], false);
                bones[i].localPosition = p < 0 ? d.pos[i] : d.pos[i] - d.pos[p];
                bones[i].localRotation = Quaternion.identity;
            }
            var skin = new GameObject("SniperMesh");
            skin.transform.SetParent(root.transform, false);
            var smr = skin.AddComponent<SkinnedMeshRenderer>();
            smr.sharedMesh = mesh != null ? mesh : d.mesh;
            smr.bones = bones;
            smr.rootBone = bones[0];
            smr.quality = SkinQuality.Bone4;
            smr.localBounds = new Bounds(new Vector3(0, 0, -0.05f), new Vector3(0.6f, 0.9f, 1.2f));
            smr.sharedMaterial = mat;
            smr.shadowCastingMode = ShadowCastingMode.On;
            if (bonesMesh != null)
            {
                // real cat skeleton (each bone rigid on its rig bone), shown by SkeletonView
                var bgo = new GameObject("SniperBones");
                bgo.transform.SetParent(root.transform, false);
                var b = bgo.AddComponent<SkinnedMeshRenderer>();
                // the skeleton mesh binds the rig's bones only (the body may add helper bones after them)
                var bb = bones;
                if (bonesMesh.bindposes.Length < bones.Length) { bb = new Transform[bonesMesh.bindposes.Length]; System.Array.Copy(bones, bb, bb.Length); }
                b.sharedMesh = bonesMesh; b.bones = bb; b.rootBone = bones[0];
                b.quality = SkinQuality.Bone1; b.localBounds = smr.localBounds;
                b.sharedMaterial = bonesMat != null ? bonesMat : mat;
                b.shadowCastingMode = ShadowCastingMode.On;
                b.enabled = false;
            }
            return root;
        }
    }
}
