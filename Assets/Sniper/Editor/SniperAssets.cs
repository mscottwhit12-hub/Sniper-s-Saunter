// Builds everything Unity needs from the data files, and converts the walk clip <-> walk.json.
//   Assets/Sniper/Data/SniperMesh.bytes       (skeleton + skinned body, from tools/build_mesh.py)
//   Assets/Sniper/Data/walk.json              (walk keys, from tools/walk.py or your Save in Edit Walk)
// Generated (not in git): Assets/Sniper/Generated/{SniperMesh.asset, SniperSkin.mat, World.mat,
//   SniperWalk.anim, SniperWalk.controller, Sniper.prefab, EditWalk.unity}
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Animations;
using UnityEngine;

namespace Sniper.EditorTools
{
    [Serializable] public class WalkCurve { public string bone; public string prop; public float[] k; }
    [Serializable] public class Spring { public float[] stiff; public float damp; }
    [Serializable] public class Spring1 { public float stiff; public float damp; }
    [Serializable] public class HeadCfg { public float steady; public float smooth; }
    [Serializable] public class SpineCfg { public float[] stiff; public float damp; public float[] gain; public float yaw, pitch, roll; }
    [Serializable] public class PhysCfg { public Spring tail; public Spring1 ears; public Spring1 belly; public HeadCfg head; public SpineCfg spine; public bool legLock; }
    [Serializable] public class Phases { public float LH, LF, RH, RF; }
    [Serializable]
    public class WalkData
    {
        public string note; public float period, speed, stride, duty;
        public Phases phases; public PhysCfg physics; public WalkCurve[] curves;
    }

    [Serializable] public class HesitateBox { public float height, edge_z, length, width; }
    [Serializable] public class HesitateData { public string note; public float period; public HesitateBox box; public WalkCurve[] curves; }

    [Serializable] public class SkelJoint { public string bone, type; public float[] min, max; }

    [Serializable] public class SkelJoints { public SkelJoint[] joint_list; }

    [InitializeOnLoad]
    public static class SniperAssets
    {
        public const string Gen = "Assets/Sniper/Generated";
        public const string MeshBytes = "Assets/Sniper/Data/SniperMesh.bytes";
        public const string WalkJson = "Assets/Sniper/Data/walk.json";
        public const string PrefabPath = Gen + "/Sniper.prefab";
        public const string ClipPath = Gen + "/SniperWalk.anim";
        public const string CtrlPath = Gen + "/SniperWalk.controller";
        public const string MeshPath = Gen + "/SniperMesh.asset";
        public const string SkinMatPath = Gen + "/SniperSkin.mat";
        public const string WorldMatPath = Gen + "/World.mat";
        public const string BonesBytes = "Assets/Sniper/Data/SniperBones.bytes";
        public const string BonesMeshPath = Gen + "/SniperBones.asset";
        public const string BonesMatPath = Gen + "/SniperBones.mat";
        public const string GhostMatPath = Gen + "/SniperGhost.mat";
        const string HashFile = "Library/SniperWalkJson.hash";

        /// One cat = its data folder (mesh, skeleton, walk, bones) and its generated assets. The Tripo cat keeps the
        /// paths above; the low-poly cat lives in Data/LowPoly and Generated/LowPoly.
        public class Cat
        {
            public string name, data, gen;
            public string Prefab => gen + "/" + name + ".prefab";
            public string Clip => gen + "/SniperWalk.anim";
            public string Ctrl => gen + "/SniperWalk.controller";
            public string MeshAsset => gen + "/SniperMesh.asset";
            public string SkinMat => gen + "/SniperSkin.mat";
            public string BonesAsset => gen + "/SniperBones.asset";
            public string MeshBytes => data + "/SniperMesh.bytes";
            public string BonesBytes => data + "/SniperBones.bytes";
            public string WalkJson => data + "/walk.json";
            public string SkeletonJson => data + "/skeleton.json";
            public string HesitateJson => data + "/hesitate.json";
            public string HesitateClip => gen + "/SniperHesitate.anim";
        }
        public static readonly Cat MainCat = new Cat { name = "Sniper", data = "Assets/Sniper/Data", gen = Gen };
        public static readonly Cat LowPolyCat = new Cat { name = "SniperLowPoly", data = "Assets/Sniper/Data/LowPoly", gen = Gen + "/LowPoly" };
        public const string LowPolyPrefabPath = Gen + "/LowPoly/SniperLowPoly.prefab";
        // "Cat" by Poly by Google (CC-BY 3.0): own fitted rig; its SniperBones.bytes is a linkage (tools/build_linkage.py)
        public static readonly Cat PolyCat = new Cat { name = "SniperPoly", data = "Assets/Sniper/Data/Poly", gen = Gen + "/Poly" };
        public const string PolyPrefabPath = Gen + "/Poly/SniperPoly.prefab";
        // basic skeleton 2 (tools/skeleton2.py): ring-model bone names, stand-in ring body, clips retargeted from the full rig
        public static readonly Cat Skel2Cat = new Cat { name = "SniperSkel2", data = "Assets/Sniper/Data/Skel2", gen = Gen + "/Skel2" };
        public const string Skel2PrefabPath = Gen + "/Skel2/SniperSkel2.prefab";

        static SniperAssets()
        {
            if (Application.isBatchMode) return;
            EditorApplication.delayCall += () =>
            {
                try
                {
                    if (!File.Exists(PrefabPath) || !File.Exists(ClipPath)) RebuildAll();
                    else if (StoredHash() != JsonHash()) { ImportWalk(); Debug.Log("Sniper: walk.json changed (new keys from Claude) - clip reloaded."); }
                }
                catch (Exception e) { Debug.LogException(e); }
            };
        }

        const string TexPath = "Assets/Sniper/Data/SniperTex.jpg", NormalTexPath = "Assets/Sniper/Data/SniperNormal.png";
        static void Crunch(string path, int maxSize, bool normal)
        {
            var ti = AssetImporter.GetAtPath(path) as TextureImporter;
            if (ti == null) return;
            var type = normal ? TextureImporterType.NormalMap : TextureImporterType.Default;
            if (ti.textureType == type && ti.maxTextureSize == maxSize && ti.crunchedCompression && ti.compressionQuality == 50) return;
            ti.textureType = type; ti.maxTextureSize = maxSize;
            ti.textureCompression = TextureImporterCompression.Compressed;
            ti.crunchedCompression = true; ti.compressionQuality = 50;
            ti.SaveAndReimport();
        }
        static string JsonHash() => File.Exists(WalkJson) ? Hash128.Compute(File.ReadAllText(WalkJson)).ToString() : "";
        static string StoredHash() => File.Exists(HashFile) ? File.ReadAllText(HashFile) : "";
        static void StoreHash() { File.WriteAllText(HashFile, JsonHash()); }

        public static SniperRig.Data LoadRig(Cat c = null) => SniperRig.Load(File.ReadAllBytes((c ?? MainCat).MeshBytes));
        public static WalkData LoadWalk(Cat c = null) => JsonUtility.FromJson<WalkData>(File.ReadAllText((c ?? MainCat).WalkJson));

        static Material EnsureMat(string path, string shader, Color tint)
        {
            var m = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (m != null) return m;
            var sh = Shader.Find(shader);
            if (sh == null) throw new Exception("Shader not found: " + shader);
            m = new Material(sh) { name = Path.GetFileNameWithoutExtension(path) };
            if (m.HasProperty("_Tint")) m.SetColor("_Tint", tint);
            AssetDatabase.CreateAsset(m, path);
            return m;
        }

        [MenuItem("Sniper/Rebuild Sniper (mesh, rig, walk clip)", priority = 20)]
        public static void RebuildAll()
        {
            Directory.CreateDirectory(Gen);
            AssetDatabase.Refresh();
            RebuildCat(MainCat);
            if (File.Exists(LowPolyCat.MeshBytes)) RebuildCat(LowPolyCat);
            if (File.Exists(PolyCat.MeshBytes)) RebuildCat(PolyCat);
            if (File.Exists(Skel2Cat.MeshBytes)) RebuildCat(Skel2Cat);
            StoreHash();
        }

        public static void RebuildCat(Cat cat)
        {
            if (!Directory.Exists(cat.gen)) { Directory.CreateDirectory(cat.gen); AssetDatabase.Refresh(); }
            var rig = LoadRig(cat);
            var walk = LoadWalk(cat);
            string MeshPath = cat.MeshAsset, SkinMatPath = cat.SkinMat, CtrlPath = cat.Ctrl, BonesBytes = cat.BonesBytes,
                   BonesMeshPath = cat.BonesAsset, PrefabPath = cat.Prefab;

            // mesh asset (replaced in place so references survive)
            var mesh = AssetDatabase.LoadAssetAtPath<Mesh>(MeshPath);
            if (mesh == null) { mesh = rig.mesh; AssetDatabase.CreateAsset(mesh, MeshPath); }
            else { EditorUtility.CopySerialized(rig.mesh, mesh); mesh.name = "SniperBody"; }
            MeshUtility.SetMeshCompression(mesh, ModelImporterMeshCompression.Medium);   // smaller web download

            var skin = EnsureMat(SkinMatPath, rig.textured ? "Sniper/TexturedLit" : "Sniper/VertexColorLit", Color.white);
            if (rig.textured)
            {
                // Tripo body: its colour texture (+ normal map) from Assets/Sniper/Data
                skin.shader = Shader.Find("Sniper/TexturedLit");
                // web download size: crunched DXT, colour 2048, normal map 1024 (fine detail only)
                Crunch(TexPath, 2048, false); Crunch(NormalTexPath, 1024, true);
                var tex = AssetDatabase.LoadAssetAtPath<Texture2D>(TexPath);
                var nrm = AssetDatabase.LoadAssetAtPath<Texture2D>(NormalTexPath);
                skin.SetTexture("_BaseMap", tex);
                if (nrm != null) skin.SetTexture("_BumpMap", nrm);
                skin.SetFloat("_BumpScale", nrm != null ? 0.6f : 0f);
                skin.SetFloat("_VC", 0f);
                if (skin.HasProperty("_Spec")) skin.SetFloat("_Spec", 0.05f);
            }
            else skin.shader = Shader.Find("Sniper/VertexColorLit");
            if (skin.HasProperty("_Flat")) skin.SetFloat("_Flat", rig.flat ? 1f : 0f);
            if (skin.HasProperty("_Rim")) skin.SetFloat("_Rim", 0.18f);
            EditorUtility.SetDirty(skin);
            EnsureMat(WorldMatPath, "Sniper/VertexColorLit", Color.white);

            // clip + controller first, so the prefab can reference them
            var clip = WriteClip(rig, walk, cat.Clip);
            var ctrl = AssetDatabase.LoadAssetAtPath<AnimatorController>(CtrlPath);
            if (ctrl == null) ctrl = AnimatorController.CreateAnimatorControllerAtPathWithClip(CtrlPath, clip);

            // real skeleton for the skeleton view (X)
            Mesh bonesMesh = null; Material bonesMat = null, ghost = null;
            if (File.Exists(BonesBytes))
            {
                var bd = SniperRig.Load(File.ReadAllBytes(BonesBytes)); bd.mesh.name = "SniperBones";
                bonesMesh = AssetDatabase.LoadAssetAtPath<Mesh>(BonesMeshPath);
                if (bonesMesh == null) { bonesMesh = bd.mesh; AssetDatabase.CreateAsset(bonesMesh, BonesMeshPath); }
                else { EditorUtility.CopySerialized(bd.mesh, bonesMesh); bonesMesh.name = "SniperBones"; }
                MeshUtility.SetMeshCompression(bonesMesh, ModelImporterMeshCompression.High);
                bonesMat = EnsureMat(BonesMatPath, "Sniper/VertexColorLit", Color.white);
                if (bonesMat.HasProperty("_Spec")) bonesMat.SetFloat("_Spec", 0.25f);
                if (bonesMat.HasProperty("_Rim")) bonesMat.SetFloat("_Rim", 0.05f);
                ghost = EnsureMat(GhostMatPath, "Sniper/Ghost", Color.white);
            }
            var go = SniperRig.Build(rig, skin, mesh, bonesMesh, bonesMat);
            if (bonesMesh != null)
            {
                var sv = go.AddComponent<SkeletonView>();
                sv.fur = go.transform.Find("SniperMesh").GetComponent<SkinnedMeshRenderer>();
                sv.bones = go.transform.Find("SniperBones").GetComponent<SkinnedMeshRenderer>();
                sv.furMat = skin; sv.ghostMat = ghost;
            }
            // joint linkages (type + range of motion) from skeleton.json
            var jl = go.AddComponent<JointLimits>();
            var sj = JsonUtility.FromJson<SkelJoints>(File.ReadAllText(cat.SkeletonJson));
            if (sj != null && sj.joint_list != null)
            {
                jl.joints = new JointLimits.Joint[sj.joint_list.Length];
                for (int i = 0; i < jl.joints.Length; i++)
                {
                    var q = sj.joint_list[i];
                    jl.joints[i] = new JointLimits.Joint { bone = q.bone, type = q.type, min = new Vector3(q.min[0], q.min[1], q.min[2]), max = new Vector3(q.max[0], q.max[1], q.max[2]) };
                }
            }
            // helper bones (hip / shoulder), if the mesh has them
            var hn = new[] { "HipHelperL", "HipHelperR", "ShoulderHelperL", "ShoulderHelperR" };
            var dn = new[] { "FemurL", "FemurR", "HumerusL", "HumerusR" };
            var hs = new List<Transform>(); var ds = new List<Transform>();
            var all = go.GetComponentsInChildren<Transform>(true);
            for (int k = 0; k < hn.Length; k++)
            {
                var h = all.FirstOrDefault(t => t.name == hn[k]); var d = all.FirstOrDefault(t => t.name == dn[k]);
                if (h != null && d != null) { hs.Add(h); ds.Add(d); }
            }
            if (hs.Count > 0) { var hb = go.AddComponent<HelperBones>(); hb.helpers = hs.ToArray(); hb.drivers = ds.ToArray(); }
            var anim = go.AddComponent<Animator>();
            anim.runtimeAnimatorController = ctrl;
            anim.applyRootMotion = false;
            anim.cullingMode = AnimatorCullingMode.AlwaysAnimate;
            var phys = go.AddComponent<WalkPhysics>();
            ApplyPhysics(phys, rig, walk);
            // keyframed "hesitates at the box edge" clip (tools/hesitate.py), played without physics by the test scene
            if (File.Exists(cat.HesitateJson))
            {
                var hj = JsonUtility.FromJson<HesitateData>(File.ReadAllText(cat.HesitateJson));
                var hc = WriteClip(rig, new WalkData { curves = hj.curves }, cat.HesitateClip, false, "SniperHesitate");
                var hz = go.AddComponent<HesitateScene>();
                hz.clip = hc; hz.length = hj.period;
                if (hj.box != null) { hz.boxHeight = hj.box.height; hz.boxEdgeZ = hj.box.edge_z; hz.boxLength = hj.box.length; hz.boxWidth = hj.box.width; }
            }
            go.name = cat.name;
            PrefabUtility.SaveAsPrefabAsset(go, PrefabPath);
            UnityEngine.Object.DestroyImmediate(go);
            AssetDatabase.SaveAssets();
            Debug.Log($"{cat.name} rebuilt: {rig.names.Length} bones, {mesh.vertexCount} verts, walk {walk.period:0.00}s @ {walk.speed:0.000} m/s");
        }

        public static void ApplyPhysics(WalkPhysics phys, SniperRig.Data rig, WalkData walk)
        {
            // springy bones, by whichever names this rig uses: the full rig's Tail01..14 / Ear2L/R / Belly, or
            // skeleton 2's Tail_01..Tail_14 / Ear_L/R
            var names = new List<string>();
            for (int i = 1; i <= 14; i++) names.Add("Tail" + i.ToString("00"));
            for (int i = 1; i <= 14; i++) names.Add("Tail_" + i.ToString("00"));
            names.Add("Ear2L"); names.Add("Ear2R"); names.Add("Ear_L"); names.Add("Ear_R"); names.Add("Belly");
            names = names.Where(n => rig.IndexOf(n) >= 0).ToList();
            phys.simBones = names.ToArray();
            phys.simTips = names.Select(n => { int i = rig.IndexOf(n); return rig.tips[i] - rig.pos[i]; }).ToArray();
            phys.walkSpeed = walk.speed;
            var p = walk.physics;
            if (p != null)
            {
                if (p.tail != null) { phys.tailStiffness = p.tail.stiff; phys.tailDamping = p.tail.damp; }
                if (p.ears != null) { phys.earStiffness = p.ears.stiff; phys.earDamping = p.ears.damp; }
                if (p.belly != null) { phys.bellyStiffness = p.belly.stiff; phys.bellyDamping = p.belly.damp; }
                if (p.head != null) { phys.headSteady = p.head.steady; phys.headSmooth = p.head.smooth; }
                if (p.spine != null && p.spine.stiff != null && p.spine.stiff.Length == 4)
                {
                    phys.spineWave = true; phys.spineStiffness = p.spine.stiff; phys.spineDamping = p.spine.damp; phys.spineGain = p.spine.gain;
                    phys.waveYaw = p.spine.yaw; phys.wavePitch = p.spine.pitch; phys.waveRoll = p.spine.roll;
                }
                else phys.spineWave = false;
                phys.legLock = p.legLock;
            }
        }

        static AnimationClip WriteClip(SniperRig.Data rig, WalkData walk, string clipPath = null, bool loop = true, string clipName = "SniperWalk")
        {
            var fresh = new AnimationClip { name = clipName, frameRate = 60 };
            foreach (var c in walk.curves)
            {
                int bi = rig.IndexOf(c.bone);
                if (bi < 0) { Debug.LogWarning("walk.json: unknown bone " + c.bone); continue; }
                int n = c.k.Length / 4;
                var keys = new Keyframe[n];
                for (int i = 0; i < n; i++)
                    keys[i] = new Keyframe(c.k[i * 4], c.k[i * 4 + 1], c.k[i * 4 + 2], c.k[i * 4 + 3]) { weightedMode = WeightedMode.None };
                var curve = new AnimationCurve(keys);
                for (int i = 0; i < n; i++)
                {
                    AnimationUtility.SetKeyLeftTangentMode(curve, i, AnimationUtility.TangentMode.Free);
                    AnimationUtility.SetKeyRightTangentMode(curve, i, AnimationUtility.TangentMode.Free);
                    AnimationUtility.SetKeyBroken(curve, i, false);
                }
                AnimationUtility.SetEditorCurve(fresh, EditorCurveBinding.FloatCurve(rig.PathOf(bi), typeof(Transform), c.prop), curve);
            }
            var settings = AnimationUtility.GetAnimationClipSettings(fresh);
            settings.loopTime = loop;
            AnimationUtility.SetAnimationClipSettings(fresh, settings);

            clipPath = clipPath ?? ClipPath;
            var clip = AssetDatabase.LoadAssetAtPath<AnimationClip>(clipPath);
            if (clip == null) { AssetDatabase.CreateAsset(fresh, clipPath); clip = fresh; }
            else { EditorUtility.CopySerialized(fresh, clip); clip.name = clipName; EditorUtility.SetDirty(clip); }
            return clip;
        }

        [MenuItem("Sniper/Reload Walk From walk.json", priority = 21)]
        public static void ImportWalk()
        {
            if (!File.Exists(PrefabPath)) { RebuildAll(); return; }
            var rig = LoadRig(); var walk = LoadWalk();
            WriteClip(rig, walk);
            var root = PrefabUtility.LoadPrefabContents(PrefabPath);
            var phys = root.GetComponent<WalkPhysics>();
            if (phys != null) ApplyPhysics(phys, rig, walk);
            PrefabUtility.SaveAsPrefabAsset(root, PrefabPath);
            PrefabUtility.UnloadPrefabContents(root);
            AssetDatabase.SaveAssets();
            StoreHash();
        }

        /// Writes the clip (with your Animation-window edits) and the physics settings back into walk.json.
        public static void ExportWalk()
        {
            var clip = AssetDatabase.LoadAssetAtPath<AnimationClip>(ClipPath);
            if (clip == null) throw new Exception("No walk clip at " + ClipPath);
            var walk = LoadWalk();
            var list = new List<WalkCurve>();
            foreach (var b in AnimationUtility.GetCurveBindings(clip))
            {
                if (b.type != typeof(Transform)) continue;
                var curve = AnimationUtility.GetEditorCurve(clip, b);
                var bone = b.path.Substring(b.path.LastIndexOf('/') + 1);
                var k = new float[curve.length * 4];
                for (int i = 0; i < curve.length; i++)
                {
                    var key = curve[i];
                    k[i * 4] = key.time; k[i * 4 + 1] = key.value; k[i * 4 + 2] = key.inTangent; k[i * 4 + 3] = key.outTangent;
                }
                list.Add(new WalkCurve { bone = bone, prop = b.propertyName, k = k });
            }
            walk.curves = list.ToArray();
            walk.period = clip.length;
            // physics values tweaked on the prefab / scene instance
            var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(PrefabPath);
            var phys = UnityEngine.Object.FindFirstObjectByType<WalkPhysics>() ?? (prefab != null ? prefab.GetComponent<WalkPhysics>() : null);
            if (phys != null)
            {
                walk.physics = new PhysCfg
                {
                    tail = new Spring { stiff = phys.tailStiffness, damp = phys.tailDamping },
                    ears = new Spring1 { stiff = phys.earStiffness, damp = phys.earDamping },
                    belly = new Spring1 { stiff = phys.bellyStiffness, damp = phys.bellyDamping },
                    head = new HeadCfg { steady = phys.headSteady, smooth = phys.headSmooth },
                    spine = phys.spineWave ? new SpineCfg { stiff = phys.spineStiffness, damp = phys.spineDamping, gain = phys.spineGain, yaw = phys.waveYaw, pitch = phys.wavePitch, roll = phys.waveRoll } : null,
                    legLock = phys.legLock
                };
            }
            walk.note = "Saved from Unity Edit Walk scene " + DateTime.Now.ToString("yyyy-MM-dd HH:mm");
            File.WriteAllText(WalkJson, JsonUtility.ToJson(walk, false));
            StoreHash();
            AssetDatabase.ImportAsset(WalkJson);
        }

        /// CI: sample the clip + physics exactly as Play mode would, dump bone poses for the preview renderer.
        public static void DumpPoses(string path, float fps = 30f, int cycles = 2, Cat cat = null)
        {
            cat = cat ?? MainCat;
            var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(cat.Prefab);
            var clip = AssetDatabase.LoadAssetAtPath<AnimationClip>(cat.Clip);
            var go = (GameObject)PrefabUtility.InstantiatePrefab(prefab);
            try
            {
                var phys = go.GetComponent<WalkPhysics>(); phys.Setup();
                var helpers = go.GetComponent<HelperBones>();
                var bones = go.GetComponentInChildren<SkinnedMeshRenderer>().bones;
                float T = clip.length; int warm = Mathf.RoundToInt(T * fps), nf = Mathf.RoundToInt(cycles * T * fps);
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                using (var bw = new BinaryWriter(File.Create(path)))
                {
                    bw.Write(nf); bw.Write(bones.Length);
                    var root = go.transform; var rInv = Quaternion.Inverse(root.rotation);
                    for (int f = -warm; f < nf; f++)
                    {
                        float t = Mathf.Repeat(f / fps, T);
                        clip.SampleAnimation(go, t);
                        phys.Step(1f / fps);
                        if (helpers != null) helpers.Apply();
                        if (f < 0) continue;
                        foreach (var b in bones)
                        {
                            var m = Matrix4x4.Rotate(rInv * b.rotation);
                            for (int r = 0; r < 3; r++) for (int c = 0; c < 3; c++) bw.Write(m[r, c]);
                            var p = root.InverseTransformPoint(b.position);
                            bw.Write(p.x); bw.Write(p.y); bw.Write(p.z);
                        }
                    }
                }
                Debug.Log("Sniper: pose dump " + path);
            }
            finally { UnityEngine.Object.DestroyImmediate(go); }
        }
    }
}
