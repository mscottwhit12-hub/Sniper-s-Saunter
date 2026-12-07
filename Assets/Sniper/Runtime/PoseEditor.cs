// In-game pose editor (web build). Press E.
// Pause and scrub the walk, click a coloured dot to pick a bone, drag (left mouse) to rotate or move it
// (Rotate / Move toggle) or use the sliders. The Physics section tunes the spring layer live. Each change is a key at the current time; keys blend smoothly around the loop.
// "Download corrections" saves sniper_corrections.json for Claude, who bakes it into walk.json.
// Corrections are layered on top of the hand-keyed clip (before the physics layer) and kept in the browser.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Runtime.InteropServices;
using UnityEngine;

namespace Sniper
{
    [Serializable] public class CorrectionBone { public string bone; public float[] k; }   // v2: k = [t, rx, ry, rz, px, py, pz, ...] (deg, metres)
    [Serializable]
    public class PhysicsTuning
    {
        public bool simulate = true, spineWave = true, legLock = true;
        public float spineStrength = 1f, spineLag = 1f, spineDamping = 0.45f, waveYaw = 1f, wavePitch = 0.6f, waveRoll = 0.9f;
        public float tailFlop = 1f, tailDamping = 0.8f, earStiffness = 900f, earDamping = 0.45f, bellyStiffness = 400f, bellyDamping = 0.4f;
        public float headSteady = 0.12f, headSmooth = 0.08f;
        public bool changed;   // false = leave walk.json physics alone when baking
        public string baseline; // the build's own physics these multipliers were tuned on; a new build ignores old tuning
        public float[] spineStiffness, spineGain, tailStiffness;   // resulting absolute values (for the bake)
    }
    [Serializable] public class OverlaySettings { public bool on; public float opacity = 0.45f, cycle = 1.30f, offset, x, y, scale = 1f; }
    [Serializable]
    public class CorrectionFile
    {
        public string format = "sniper-corrections-2";
        public string clip = "walk";
        public float period;
        public string saved;
        public OverlaySettings overlay = new OverlaySettings();
        public PhysicsTuning physics = new PhysicsTuning();
        public bool limits = true;   // edits were clamped to the joints' range of motion
        public List<CorrectionBone> bones = new List<CorrectionBone>();
    }

    [DefaultExecutionOrder(50)]
    public class PoseEditor : MonoBehaviour
    {
#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] static extern void SniperShowExport(string name, string text);
#else
        static void SniperShowExport(string name, string text)
        {
            var path = System.IO.Path.Combine(Application.persistentDataPath, name);
            System.IO.File.WriteAllText(path, text); GUIUtility.systemCopyBuffer = text; Debug.Log("Saved " + path + " and copied to clipboard");
        }
#endif
        public bool editing;
        public Camera cam;
        public OverlaySettings overlay = new OverlaySettings();

        struct Key { public float t; public Vector3 e, p; }   // rotation offset (deg, bone-local), move (metres, Sniper's body space)
        public PhysicsTuning tuning = new PhysicsTuning();
        PhysicsTuning authored; WalkPhysics phys; JointLimits limits; bool limitsOn = true, clampedNow;
        bool moveMode, showPhysics = true; Vector2 scroll;
        readonly Dictionary<string, Vector3> posBase = new Dictionary<string, Vector3>(), posWritten = new Dictionary<string, Vector3>();
        readonly Dictionary<string, List<Key>> keys = new Dictionary<string, List<Key>>();
        readonly Dictionary<string, Transform> bones = new Dictionary<string, Transform>();
        readonly Dictionary<string, Quaternion> animated = new Dictionary<string, Quaternion>();
        Animator anim; int stateHash; bool haveHash; float period = 1.15f;
        float editTime; bool editPlaying; string selected; string status = "";
        bool dragging; Vector2 lastMouse; Rect panel;
        static Texture2D white;
        const string PrefsKey = "sniper_corrections";

        public static readonly (string bone, Color col)[] Dots =
        {
            ("Pelvis", new Color(1f, 0.85f, 0.1f)), ("Lumbar6", new Color(0.2f, 0.9f, 1f)), ("Lumbar3", new Color(0.2f, 0.9f, 1f)),
            ("Thoracic5", new Color(0.2f, 0.9f, 1f)), ("Thoracic2", new Color(0.2f, 0.9f, 1f)),
            ("Neck4", new Color(1f, 0.3f, 0.9f)), ("Neck2", new Color(1f, 0.3f, 0.9f)), ("Head", new Color(1f, 0.3f, 0.9f)), ("Jaw", new Color(1f, 0.6f, 0.6f)),
            ("Ear1L", new Color(0.8f, 0.6f, 1f)), ("Ear1R", new Color(0.8f, 0.6f, 1f)),
            ("ScapulaL", new Color(1f, 0.25f, 0.2f)), ("HumerusL", new Color(1f, 0.25f, 0.2f)), ("ForearmL", new Color(1f, 0.25f, 0.2f)), ("CarpalL", new Color(1f, 0.25f, 0.2f)), ("ToesFL", new Color(1f, 0.25f, 0.2f)),
            ("ScapulaR", new Color(0.25f, 0.45f, 1f)), ("HumerusR", new Color(0.25f, 0.45f, 1f)), ("ForearmR", new Color(0.25f, 0.45f, 1f)), ("CarpalR", new Color(0.25f, 0.45f, 1f)), ("ToesFR", new Color(0.25f, 0.45f, 1f)),
            ("FemurL", new Color(1f, 0.55f, 0.1f)), ("TibiaL", new Color(1f, 0.55f, 0.1f)), ("HockL", new Color(1f, 0.55f, 0.1f)), ("ToesHL", new Color(1f, 0.55f, 0.1f)),
            ("FemurR", new Color(0.2f, 0.85f, 0.3f)), ("TibiaR", new Color(0.2f, 0.85f, 0.3f)), ("HockR", new Color(0.2f, 0.85f, 0.3f)), ("ToesHR", new Color(0.2f, 0.85f, 0.3f)),
            ("Tail01", Color.white), ("Tail04", Color.white), ("Tail07", Color.white), ("Tail10", Color.white), ("Tail13", Color.white),
        };

        public float Period => period;
        public float ClipTime
        {
            get
            {
                if (editing) return editTime;
                if (anim == null) return 0f;
                return Mathf.Repeat(anim.GetCurrentAnimatorStateInfo(0).normalizedTime, 1f) * period;
            }
        }

        void Start()
        {
            anim = GetComponent<Animator>();
            if (anim != null && anim.runtimeAnimatorController != null && anim.runtimeAnimatorController.animationClips.Length > 0)
                period = anim.runtimeAnimatorController.animationClips[0].length;
            foreach (var t in GetComponentsInChildren<Transform>(true)) bones[t.name] = t;
            if (white == null) { white = new Texture2D(1, 1); white.SetPixel(0, 0, Color.white); white.Apply(); }
            phys = GetComponent<WalkPhysics>(); limits = GetComponent<JointLimits>();
            if (phys != null)
            { authored = ReadPhysics(); tuning = ReadPhysics(); }
            Load();
            ApplyPhysics();
        }

        // ---------------------------------------------------------------- apply (after Animator, before physics)
        void LateUpdate()
        {
            if (anim != null && !haveHash) { stateHash = anim.GetCurrentAnimatorStateInfo(0).fullPathHash; haveHash = stateHash != 0; }
            if (editing && anim != null)
            {
                if (editPlaying) editTime = Mathf.Repeat(editTime + Time.deltaTime, period);
                anim.speed = 0f;
                if (haveHash) anim.Play(stateHash, 0, editTime / period);
            }
            else if (anim != null) anim.speed = 1f;

            float t = ClipTime; clampedNow = false;
            animated.Clear();
            foreach (var kv in bones)
            {
                if (kv.Key == name || !IsBone(kv.Value)) continue;
                animated[kv.Key] = kv.Value.localRotation;
            }
            foreach (var kv in keys)
            {
                if (kv.Value.Count == 0 || !bones.TryGetValue(kv.Key, out var tr)) continue;
                Eval(kv.Value, t, out var er, out _);
                var q = tr.localRotation * Quaternion.Euler(er);
                if (limits != null && limitsOn && limits.Clamp(kv.Key, ref q) && kv.Key == selected) clampedNow = true;
                tr.localRotation = q;
            }
            // moves are in Sniper's body space (X side, Y up, Z forward); applied after all rotations
            foreach (var kv in keys)
            {
                if (kv.Value.Count == 0 || !bones.TryGetValue(kv.Key, out var tr)) continue;
                bool hasPos = false; foreach (var k in kv.Value) if (k.p != Vector3.zero) { hasPos = true; break; }
                if (!hasPos && !posWritten.ContainsKey(kv.Key)) continue;
                Eval(kv.Value, t, out _, out var ep);
                var local = tr.parent != null ? tr.parent.InverseTransformVector(transform.TransformVector(ep)) : ep;
                WritePos(kv.Key, tr, local);
            }
            // bones whose keys were cleared: put them back where they were
            if (posWritten.Count > 0)
                foreach (var b in new List<string>(posWritten.Keys))
                    if ((!keys.TryGetValue(b, out var ks) || ks.Count == 0) && bones.TryGetValue(b, out var tr)) { tr.localPosition = BasePos(b, tr); posWritten.Remove(b); posBase.Remove(b); }
        }

        // Only a few bones have animated positions; the rest keep whatever was last written. So remember each
        // bone's own base position, and refresh it whenever the Animator has written a new one.
        Vector3 BasePos(string b, Transform tr)
        {
            var cur = tr.localPosition;
            if (!posBase.TryGetValue(b, out var bp) || !posWritten.TryGetValue(b, out var w) || (cur - w).sqrMagnitude > 1e-14f) { posBase[b] = cur; return cur; }
            return bp;
        }
        void WritePos(string b, Transform tr, Vector3 off) { var v = BasePos(b, tr) + off; tr.localPosition = v; posWritten[b] = v; }

        bool IsBone(Transform t) { for (var p = t.parent; p != null; p = p.parent) if (p.name == "Armature") return true; return false; }

        void Eval(List<Key> ks, float t, out Vector3 e, out Vector3 p)
        {
            if (ks.Count == 1) { e = ks[0].e; p = ks[0].p; return; }
            // smooth (ease in/out) blend between neighbouring keys, wrapping around the loop
            int n = ks.Count; int i1 = 0;
            while (i1 < n && ks[i1].t <= t) i1++;
            int i0 = (i1 - 1 + n) % n; i1 %= n;
            float t0 = ks[i0].t, t1 = ks[i1].t;
            float span = t1 - t0; if (span <= 0f) span += period;
            float u = t - t0; if (u < 0f) u += period;
            float s = Mathf.Clamp01(u / Mathf.Max(1e-4f, span)); s = s * s * (3f - 2f * s);
            e = Vector3.Lerp(ks[i0].e, ks[i1].e, s); p = Vector3.Lerp(ks[i0].p, ks[i1].p, s);
        }

        Vector3 CurrentOffset(string bone)
        {
            if (!keys.TryGetValue(bone, out var ks) || ks.Count == 0) return Vector3.zero;
            Eval(ks, ClipTime, out var e, out _); return e;
        }
        Vector3 CurrentMove(string bone)
        {
            if (!keys.TryGetValue(bone, out var ks) || ks.Count == 0) return Vector3.zero;
            Eval(ks, ClipTime, out _, out var p); return p;
        }

        void SetKey(string bone, Vector3 e) => SetKey(bone, e, CurrentMove(bone));
        void SetKey(string bone, Vector3 e, Vector3 p)
        {
            if (!keys.TryGetValue(bone, out var ks)) keys[bone] = ks = new List<Key>();
            float tol = 0.5f / 30f;
            int found = ks.FindIndex(k => Mathf.Abs(k.t - editTime) < tol);
            var key = new Key { t = editTime, e = Wrap(e), p = p };
            if (found >= 0) ks[found] = key; else { ks.Add(key); ks.Sort((a, b) => a.t.CompareTo(b.t)); }
            Save();
        }
        static Vector3 Wrap(Vector3 e) => new Vector3(Mathf.DeltaAngle(0, e.x), Mathf.DeltaAngle(0, e.y), Mathf.DeltaAngle(0, e.z));

        // ---------------------------------------------------------------- persistence / export
        CorrectionFile ToFile()
        {
            var f = new CorrectionFile { period = period, saved = DateTime.UtcNow.ToString("u", CultureInfo.InvariantCulture), overlay = overlay, limits = limitsOn };
            if (phys != null)
            {
                tuning.changed = PhysicsChanged(); tuning.baseline = BaselineKey();
                tuning.spineStiffness = (float[])phys.spineStiffness.Clone(); tuning.spineGain = (float[])phys.spineGain.Clone(); tuning.tailStiffness = (float[])phys.tailStiffness.Clone();
                float lag2 = Mathf.Max(0.05f, tuning.spineLag * tuning.spineLag), flop2 = Mathf.Max(0.05f, tuning.tailFlop * tuning.tailFlop);
                for (int i = 0; i < tuning.spineStiffness.Length; i++) { tuning.spineStiffness[i] /= lag2; tuning.spineGain[i] *= tuning.spineStrength; }
                for (int i = 0; i < tuning.tailStiffness.Length; i++) tuning.tailStiffness[i] /= flop2;
                f.physics = tuning;
            }
            foreach (var kv in keys)
            {
                if (kv.Value.Count == 0) continue;
                var arr = new float[kv.Value.Count * 7];
                for (int i = 0; i < kv.Value.Count; i++)
                {
                    var k = kv.Value[i]; int o = i * 7;
                    arr[o] = k.t; arr[o + 1] = k.e.x; arr[o + 2] = k.e.y; arr[o + 3] = k.e.z; arr[o + 4] = k.p.x; arr[o + 5] = k.p.y; arr[o + 6] = k.p.z;
                }
                f.bones.Add(new CorrectionBone { bone = kv.Key, k = arr });
            }
            return f;
        }
        void Save() { PlayerPrefs.SetString(PrefsKey, JsonUtility.ToJson(ToFile())); PlayerPrefs.Save(); }
        void Load()
        {
            var s = PlayerPrefs.GetString(PrefsKey, "");
            if (string.IsNullOrEmpty(s)) return;
            try
            {
                var f = JsonUtility.FromJson<CorrectionFile>(s);
                keys.Clear();
                foreach (var b in f.bones)
                {
                    var ks = new List<Key>(); int st = f.format == "sniper-corrections-1" ? 4 : 7;
                    for (int i = 0; i + st - 1 < b.k.Length; i += st)
                        ks.Add(new Key { t = b.k[i], e = new Vector3(b.k[i + 1], b.k[i + 2], b.k[i + 3]), p = st == 7 ? new Vector3(b.k[i + 4], b.k[i + 5], b.k[i + 6]) : Vector3.zero });
                    ks.Sort((a, c) => a.t.CompareTo(c.t));
                    keys[b.bone] = ks;
                }
                if (f.overlay != null) overlay = f.overlay;
                if (f.physics != null && f.physics.changed && phys != null && f.physics.baseline == BaselineKey()) tuning = f.physics;
            }
            catch (Exception e) { Debug.LogWarning("Could not load saved corrections: " + e.Message); }
        }
        int KeyCount() { int n = 0; foreach (var kv in keys) n += kv.Value.Count; return n; }

        // ---------------------------------------------------------------- UI
        void OnGUI()
        {
            if (!editing || cam == null) return;
            float ui = Mathf.Max(1f, Screen.height / 800f);
            var e = Event.current;
            panel = new Rect(Screen.width - 330 * ui, 10 * ui, 320 * ui, Screen.height - 20 * ui);

            // bone dots (screen space)
            string hover = null; float best = 14f * ui;
            foreach (var (bone, col) in Dots)
            {
                if (!bones.TryGetValue(bone, out var tr)) continue;
                var sp = cam.WorldToScreenPoint(tr.position);
                if (sp.z <= 0) continue;
                var gp = new Vector2(sp.x, Screen.height - sp.y);
                if (panel.Contains(gp)) continue;   // don't draw or pick dots under the panel
                float d = Vector2.Distance(gp, e.mousePosition);
                if (d < best) { best = d; hover = bone; }
                bool sel = bone == selected;
                float r = (sel ? 7f : 5f) * ui;
                GUI.color = Color.black; GUI.DrawTexture(new Rect(gp.x - r - 1, gp.y - r - 1, 2 * r + 2, 2 * r + 2), white);
                GUI.color = sel ? Color.white : col; GUI.DrawTexture(new Rect(gp.x - r, gp.y - r, 2 * r, 2 * r), white);
                if (keys.TryGetValue(bone, out var kk) && kk.Count > 0) { GUI.color = Color.yellow; GUI.DrawTexture(new Rect(gp.x + r, gp.y - r - 3 * ui, 4 * ui, 4 * ui), white); }
            }
            GUI.color = Color.white;
            if (hover != null && !panel.Contains(e.mousePosition))
                GUI.Label(new Rect(e.mousePosition.x + 12, e.mousePosition.y - 10, 200, 22), hover);

            // mouse: click dot = select, left-drag = rotate selected bone
            if (!panel.Contains(e.mousePosition))
            {
                if (e.type == EventType.MouseDown && e.button == 0)
                {
                    if (hover != null) { selected = hover; dragging = false; e.Use(); }
                    else if (selected != null) { dragging = true; lastMouse = e.mousePosition; e.Use(); }
                }
                else if (e.type == EventType.MouseDrag && e.button == 0 && dragging && selected != null)
                {
                    var d = e.mousePosition - lastMouse; lastMouse = e.mousePosition;
                    bool move = moveMode ^ e.shift;   // Shift = the other mode
                    if (move) DragMove(selected, d); else DragRotate(selected, d);
                    e.Use();
                }
            }
            if (e.type == EventType.MouseUp) dragging = false;

            // panel
            var oldMatrix = GUI.matrix;
            GUI.matrix = Matrix4x4.TRS(new Vector3(panel.x, panel.y, 0), Quaternion.identity, new Vector3(ui, ui, 1));
            GUILayout.BeginArea(new Rect(0, 0, 320, panel.height / ui), GUI.skin.box);
            scroll = GUILayout.BeginScrollView(scroll, false, false, GUIStyle.none, GUI.skin.verticalScrollbar);
            GUILayout.Label("<b>Pose editor</b>  (E to close)", Rich());
            GUILayout.Label("Click a dot to pick a bone. Drag with the left mouse to rotate or move it (Shift = the other one), or use the sliders. Every change is keyed at the current time.", Small());

            GUILayout.Space(4);
            GUILayout.BeginHorizontal();
            if (GUILayout.Button(editPlaying ? "Pause" : "Play", GUILayout.Width(60))) editPlaying = !editPlaying;
            if (GUILayout.Button("< frame", GUILayout.Width(60))) { editPlaying = false; editTime = Mathf.Repeat(editTime - 1f / 30f, period); }
            if (GUILayout.Button("frame >", GUILayout.Width(60))) { editPlaying = false; editTime = Mathf.Repeat(editTime + 1f / 30f, period); }
            GUILayout.Label(string.Format(CultureInfo.InvariantCulture, " {0:0.00}s / {1:0.00}", editTime, period));
            GUILayout.EndHorizontal();
            float nt = GUILayout.HorizontalSlider(editTime, 0f, period);
            if (Mathf.Abs(nt - editTime) > 1e-5f) { editTime = nt; editPlaying = false; }
            var track = GUILayoutUtility.GetLastRect();
            if (selected != null && keys.TryGetValue(selected, out var sk))
                foreach (var k in sk) { GUI.color = Color.yellow; GUI.DrawTexture(new Rect(track.x + track.width * k.t / period - 2, track.yMax, 4, 6), white); }
            GUI.color = Color.white;
            GUILayout.Space(8);

            if (selected == null) GUILayout.Label("No bone selected.");
            else
            {
                GUILayout.BeginHorizontal();
                GUILayout.Label("<b>" + selected + "</b>", Rich(), GUILayout.Width(120));
                if (GUILayout.Toggle(!moveMode, " Rotate", GUI.skin.button)) moveMode = false;
                if (GUILayout.Toggle(moveMode, " Move", GUI.skin.button)) moveMode = true;
                GUILayout.EndHorizontal();
                var jl = limits != null ? limits.Get(selected) : null;
                if (jl != null && bones.TryGetValue(selected, out var jtr))
                {
                    var je = JointLimits.Euler(jtr.localRotation);
                    GUILayout.Label(string.Format(CultureInfo.InvariantCulture, "Joint: {0}. Bend {1:0} deg (range {2:0} to {3:0}), sideways {4:0} (+-{5:0}), twist {6:0} (+-{7:0})",
                        jl.type, je.x, jl.min.x, jl.max.x, je.y, jl.max.y, je.z, jl.max.z), Small());
                    if (clampedNow) GUILayout.Label("<color=#ffb040>At the joint's limit: a cat's joint can't go further.</color>", Rich());
                }
                limitsOn = GUILayout.Toggle(limitsOn, " Keep joints inside a cat's range of motion");
                GUILayout.Label("Rotation offset at this time (deg)", Small());
                var cur = CurrentOffset(selected);
                var nx = Slider("X (nod / bend)", cur.x); var ny = Slider("Y (turn)", cur.y); var nz = Slider("Z (tilt)", cur.z);
                var nv = new Vector3(nx, ny, nz);
                if ((nv - cur).sqrMagnitude > 1e-6f) { editPlaying = false; SetKey(selected, nv); }
                GUILayout.Label("Move offset at this time (mm: X = Sniper's right, Y = up, Z = forward)", Small());
                var cm = CurrentMove(selected) * 1000f;
                var nm = new Vector3(Slider("X (side)", cm.x, -40f, 40f), Slider("Y (up)", cm.y, -40f, 40f), Slider("Z (fwd)", cm.z, -40f, 40f));
                if ((nm - cm).sqrMagnitude > 1e-4f) { editPlaying = false; SetKey(selected, CurrentOffset(selected), nm / 1000f); }
                GUILayout.BeginHorizontal();
                if (GUILayout.Button("Key here")) { editPlaying = false; SetKey(selected, cur); }
                if (GUILayout.Button("Delete key")) DeleteKey(selected);
                if (GUILayout.Button("Clear bone")) { keys.Remove(selected); Save(); }
                GUILayout.EndHorizontal();
                GUILayout.Label("One key = whole loop. Add a zero key on either side to limit a change to one moment.", Small());
            }

            GUILayout.Space(8);
            GUILayout.Label("<b>Reference video overlay</b>  (O)", Rich());
            overlay.on = GUILayout.Toggle(overlay.on, " Show video (front camera, key 1)");
            overlay.opacity = Slider("Opacity", overlay.opacity, 0f, 1f, "0.00");
            overlay.cycle = Slider("Video stride (s)", overlay.cycle, 0.8f, 2f, "0.00");
            overlay.offset = Slider("Sync offset (s)", overlay.offset, -1.5f, 1.5f, "0.00");
            overlay.scale = Slider("Size", overlay.scale, 0.5f, 2f, "0.00");
            overlay.x = Slider("Move X", overlay.x, -0.5f, 0.5f, "0.00");
            overlay.y = Slider("Move Y", overlay.y, -0.5f, 0.5f, "0.00");
            if (GUILayout.Button("Remember overlay settings")) { Save(); status = "Overlay settings saved"; }

            GUILayout.Space(8);
            showPhysics = GUILayout.Toggle(showPhysics, " Physics strength (live, saved with corrections)");
            if (showPhysics && phys != null) PhysicsUI();

            GUILayout.Space(8);
            GUILayout.Label("<b>Send to Claude</b>  (" + KeyCount() + " keys on " + keys.Count + " bones)", Rich());
            if (GUILayout.Button("Export corrections (copy / download)", GUILayout.Height(30)))
            { Save(); SniperShowExport("sniper_corrections.json", JsonUtility.ToJson(ToFile(), true)); status = "Export window opened: click Copy, then paste into the chat"; }
            if (GUILayout.Button("Reset all corrections")) { keys.Clear(); if (authored != null) { tuning = Strip(authored); ApplyPhysics(); } Save(); status = "Cleared"; }
            if (status.Length > 0) GUILayout.Label(status, Small());
            GUILayout.EndScrollView();
            GUILayout.EndArea();
            GUI.matrix = oldMatrix;
        }

        void DeleteKey(string bone)
        {
            if (!keys.TryGetValue(bone, out var ks) || ks.Count == 0) return;
            int best = 0; float bd = float.MaxValue;
            for (int i = 0; i < ks.Count; i++) { float d = Mathf.Abs(Mathf.DeltaAngle(ks[i].t / period * 360f, editTime / period * 360f)); if (d < bd) { bd = d; best = i; } }
            ks.RemoveAt(best); Save();
        }

        void DragRotate(string bone, Vector2 d)
        {
            if (!bones.TryGetValue(bone, out var tr) || !animated.TryGetValue(bone, out var A)) return;
            editPlaying = false;
            var P = tr.parent != null ? tr.parent.rotation : Quaternion.identity;
            var O = Quaternion.Euler(CurrentOffset(bone));
            var W = P * A * O;
            var delta = Quaternion.AngleAxis(d.x * 0.4f, cam.transform.up) * Quaternion.AngleAxis(d.y * 0.4f, cam.transform.right);
            var O2 = Quaternion.Inverse(A) * Quaternion.Inverse(P) * delta * W;
            SetKey(bone, O2.eulerAngles);
        }

        void DragMove(string bone, Vector2 d)
        {
            if (!bones.TryGetValue(bone, out var tr)) return;
            editPlaying = false;
            // world metres per screen pixel at the bone's depth
            float dist = Vector3.Dot(tr.position - cam.transform.position, cam.transform.forward);
            float mpp = 2f * dist * Mathf.Tan(cam.fieldOfView * 0.5f * Mathf.Deg2Rad) / Screen.height;
            var w = (cam.transform.right * d.x - cam.transform.up * d.y) * mpp;
            SetKey(bone, CurrentOffset(bone), CurrentMove(bone) + transform.InverseTransformVector(w));
        }

        // ---------------------------------------------------------------- physics tuning
        PhysicsTuning ReadPhysics() => new PhysicsTuning
        {
            simulate = phys.simulate, spineWave = phys.spineWave, legLock = phys.legLock,
            spineStrength = phys.spineStrength, spineLag = phys.spineLag, spineDamping = phys.spineDamping,
            waveYaw = phys.waveYaw, wavePitch = phys.wavePitch, waveRoll = phys.waveRoll,
            tailFlop = phys.tailFlop, tailDamping = phys.tailDamping, earStiffness = phys.earStiffness, earDamping = phys.earDamping,
            bellyStiffness = phys.bellyStiffness, bellyDamping = phys.bellyDamping, headSteady = phys.headSteady, headSmooth = phys.headSmooth,
        };
        string BaselineKey()
        {
            if (phys == null) return "";
            return string.Format(CultureInfo.InvariantCulture, "{0}|{1}|{2}|{3}|{4}|{5}|{6}", phys.spineStiffness[0], phys.spineGain[0], phys.tailStiffness[0],
                phys.bellyStiffness, phys.earStiffness, authored != null ? authored.headSmooth : 0f, authored != null ? authored.spineDamping : 0f);
        }
        void ApplyPhysics()
        {
            if (phys == null) return;
            var t = tuning;
            if (phys.simulate != t.simulate || phys.spineWave != t.spineWave) phys.ResetState();
            phys.simulate = t.simulate; phys.spineWave = t.spineWave; phys.legLock = t.legLock;
            phys.spineStrength = t.spineStrength; phys.spineLag = t.spineLag; phys.spineDamping = t.spineDamping;
            phys.waveYaw = t.waveYaw; phys.wavePitch = t.wavePitch; phys.waveRoll = t.waveRoll;
            phys.tailFlop = t.tailFlop; phys.tailDamping = t.tailDamping; phys.earStiffness = t.earStiffness; phys.earDamping = t.earDamping;
            phys.bellyStiffness = t.bellyStiffness; phys.bellyDamping = t.bellyDamping; phys.headSteady = t.headSteady; phys.headSmooth = t.headSmooth;
        }
        bool PhysicsChanged()
        {
            if (authored == null) return false;
            var a = JsonUtility.ToJson(Strip(authored)); var b = JsonUtility.ToJson(Strip(tuning));
            return a != b;
        }
        static PhysicsTuning Strip(PhysicsTuning t) { var c = JsonUtility.FromJson<PhysicsTuning>(JsonUtility.ToJson(t)); c.changed = false; c.spineStiffness = c.spineGain = c.tailStiffness = null; return c; }

        void PhysicsUI()
        {
            var t = tuning; string before = JsonUtility.ToJson(t);
            t.simulate = GUILayout.Toggle(t.simulate, " Physics on (P)");
            GUILayout.Label("Spine wave: pelvis leads, chest, neck and head follow on springs", Small());
            t.spineWave = GUILayout.Toggle(t.spineWave, " Spine wave");
            t.spineStrength = Slider("Strength", t.spineStrength, 0f, 5f, "0.00");
            t.spineLag = Slider("Lag (follow delay)", t.spineLag, 0.2f, 6f, "0.00");
            t.spineDamping = Slider("Damping", t.spineDamping, 0.02f, 2f, "0.00");
            t.waveYaw = Slider("Side-to-side", t.waveYaw, 0f, 5f, "0.00");
            t.waveRoll = Slider("Roll", t.waveRoll, 0f, 5f, "0.00");
            t.wavePitch = Slider("Up/down", t.wavePitch, 0f, 5f, "0.00");
            t.legLock = GUILayout.Toggle(t.legLock, " Front paws stay planted while the chest sways");
            GUILayout.Label("Tail, ears, belly, head", Small());
            t.tailFlop = Slider("Tail floppiness", t.tailFlop, 0.3f, 6f, "0.00");
            t.tailDamping = Slider("Tail damping", t.tailDamping, 0.02f, 3f, "0.00");
            t.earStiffness = Slider("Ear stiffness", t.earStiffness, 10f, 5000f, "0");
            t.earDamping = Slider("Ear damping", t.earDamping, 0.02f, 3f, "0.00");
            t.bellyStiffness = Slider("Belly stiffness", t.bellyStiffness, 5f, 4000f, "0");
            t.bellyDamping = Slider("Belly damping", t.bellyDamping, 0.02f, 3f, "0.00");
            t.headSteady = Slider("Head steadying", t.headSteady, 0f, 1f, "0.00");
            t.headSmooth = Slider("Head smoothing (s)", t.headSmooth, 0.005f, 2f, "0.00");
            GUILayout.BeginHorizontal();
            if (GUILayout.Button("Reset physics") && authored != null) tuning = t = Strip(authored);
            GUILayout.EndHorizontal();
            if (JsonUtility.ToJson(t) != before) { ApplyPhysics(); Save(); }
        }

        public void SyncSimulateFromGame() { if (phys != null) tuning.simulate = phys.simulate; }

        static float Slider(string label, float v, float lo = -60f, float hi = 60f, string fmt = "0.0")
        {
            GUILayout.BeginHorizontal();
            GUILayout.Label(label, GUILayout.Width(110));
            v = GUILayout.HorizontalSlider(v, lo, hi, GUILayout.Width(124));
            GUILayout.Label(v.ToString(fmt, CultureInfo.InvariantCulture), GUILayout.Width(50));
            GUILayout.EndHorizontal();
            return v;
        }
        static GUIStyle rich, small;
        static GUIStyle Rich() { if (rich == null) rich = new GUIStyle(GUI.skin.label) { richText = true, wordWrap = true }; return rich; }
        static GUIStyle Small() { if (small == null) small = new GUIStyle(GUI.skin.label) { wordWrap = true, fontSize = 11 }; return small; }
    }
}
