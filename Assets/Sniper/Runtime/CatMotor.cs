// Sniper's procedural locomotion. No keyframed clips: every pose is solved each frame from
// the gait phase, the body's motion and the ground, so speed, turning and mood blend
// continuously (a 2D speed x turn blend space by construction).
//
// Layers, in the order they run each frame:
//   1. Movement: input -> speed / heading with eased turning; ledge, step and drop checks.
//   2. Sequential turning: head yaw leads, then chest, then hips (critically damped springs);
//      hips trail by the path curvature so the spine bends along the arc.
//   3. Gait clock: walk (lateral sequence) -> trot (diagonal) -> rotary gallop, blended by speed.
//   4. Paws: each paw is either PLANTED (fixed world point = zero sliding) or SWINGING to a
//      predicted landing spot found by a ground probe. Emergency steps if reach is exceeded.
//   5. Body: hips/chest heights from the paws under them, spine flex from fore/hind paw span
//      (compress as hind paws gather, extend as front paws reach), lean into turns.
//   6. Head stabilised in world space; neck absorbs the bob.
//   7. Scapulae slide up and rotate with the humerus while a front paw bears weight.
//   8. Analytic 2-bone IK per leg + procedural wrist/hock angle + toe curl (digitigrade).
//   9. Tail: damped spring chain (stiff base, whippy tip). Ears: per-ear springs + twitches.
using UnityEngine;

namespace Sniper
{
    public enum Mood { Normal, Scared, Excited, Sad, Happy }

    public struct Style
    {
        public float height, lean, headPitch, neck, stepH, cadence, duty, arch, bounce;
        public float tailBase, tailCurl, tailStiff, tailWave, earPitch, earOut, earRoll, pupil;
        public float vWalk, vTrot, vRun, width;

        public static Style For(Mood m)
        {
            var s = new Style
            {
                height = 1f, lean = 0f, headPitch = -0.06f, neck = 0f, stepH = 0.03f, cadence = 1f, duty = 0f, arch = 0f, bounce = 0f,
                tailBase = 0.12f, tailCurl = 0.14f, tailStiff = 1f, tailWave = 0.08f, earPitch = 0.12f, earOut = 0.12f, earRoll = 0.05f, pupil = 0.45f,
                vWalk = 0.5f, vTrot = 1.2f, vRun = 3.0f, width = 0f
            };
            switch (m)
            {
                case Mood.Scared: // low slink, ears flat, tail tucked, long careful strides
                    s.height = 0.74f; s.lean = -0.02f; s.headPitch = -0.12f; s.neck = -0.3f; s.stepH = 0.02f; s.cadence = 0.85f; s.duty = 0.06f;
                    s.arch = 0.04f; s.tailBase = -0.85f; s.tailCurl = -0.1f; s.tailStiff = 1.4f; s.tailWave = 0.02f;
                    s.earPitch = -1.0f; s.earOut = 0.9f; s.earRoll = 0.8f; s.pupil = 1.1f; s.vWalk = 0.38f; s.vTrot = 1.0f; s.vRun = 3.3f; s.width = 0.008f;
                    break;
                case Mood.Excited: // tall, bouncy, tail straight up with a hooked tip
                    s.height = 1.03f; s.headPitch = 0.16f; s.neck = 0.15f; s.stepH = 0.045f; s.cadence = 1.18f; s.duty = -0.03f; s.arch = -0.02f; s.bounce = 0.006f;
                    s.tailBase = 1.75f; s.tailCurl = 0.38f; s.tailStiff = 1.25f; s.tailWave = 0.05f;
                    s.earPitch = 0.4f; s.earOut = -0.12f; s.earRoll = -0.05f; s.pupil = 0.95f; s.vWalk = 0.62f; s.vTrot = 1.3f; s.vRun = 3.0f;
                    break;
                case Mood.Sad: // head low, ears drooped sideways, tail dragging, heavy slow steps
                    s.height = 0.88f; s.lean = -0.05f; s.headPitch = -0.5f; s.neck = -0.38f; s.stepH = 0.017f; s.cadence = 0.8f; s.duty = 0.08f; s.arch = 0.07f;
                    s.tailBase = -0.95f; s.tailCurl = 0.06f; s.tailStiff = 0.7f; s.tailWave = 0.03f;
                    s.earPitch = -0.25f; s.earOut = 0.85f; s.earRoll = 0.95f; s.pupil = 0.55f; s.vWalk = 0.32f; s.vTrot = 0.8f; s.vRun = 2.2f;
                    break;
                case Mood.Happy: // springy, tail high, ears forward
                    s.height = 1.02f; s.headPitch = 0.1f; s.neck = 0.1f; s.stepH = 0.05f; s.cadence = 1.08f; s.bounce = 0.012f;
                    s.tailBase = 1.5f; s.tailCurl = 0.26f; s.tailStiff = 1f; s.tailWave = 0.1f;
                    s.earPitch = 0.3f; s.earOut = -0.05f; s.pupil = 0.8f; s.vWalk = 0.6f; s.vTrot = 1.4f; s.vRun = 2.7f;
                    break;
            }
            return s;
        }

        public static Style Lerp(Style a, Style b, float t)
        {
            float L(float x, float y) => x + (y - x) * t;
            return new Style
            {
                height = L(a.height, b.height), lean = L(a.lean, b.lean), headPitch = L(a.headPitch, b.headPitch), neck = L(a.neck, b.neck),
                stepH = L(a.stepH, b.stepH), cadence = L(a.cadence, b.cadence), duty = L(a.duty, b.duty), arch = L(a.arch, b.arch), bounce = L(a.bounce, b.bounce),
                tailBase = L(a.tailBase, b.tailBase), tailCurl = L(a.tailCurl, b.tailCurl), tailStiff = L(a.tailStiff, b.tailStiff), tailWave = L(a.tailWave, b.tailWave),
                earPitch = L(a.earPitch, b.earPitch), earOut = L(a.earOut, b.earOut), earRoll = L(a.earRoll, b.earRoll), pupil = L(a.pupil, b.pupil),
                vWalk = L(a.vWalk, b.vWalk), vTrot = L(a.vTrot, b.vTrot), vRun = L(a.vRun, b.vRun), width = L(a.width, b.width)
            };
        }
    }

    public class CatMotor : MonoBehaviour
    {
        public enum State { Loco, Crouch, Air, Roll }

        // ---------- public controls (UI / input) ----------
        public CatRig rig;
        public DemoWorld world;
        public Transform cam;
        public Mood mood = Mood.Normal;
        public int gaitTier = 0;          // 0 walk, 1 trot, 2 gallop
        public bool sprintHeld;
        public Vector3 moveInput;          // world-space desired direction (xz), magnitude 0..1
        public bool autopilot;
        public Vector3 autoCenter = new Vector3(0, 0, -3.6f);
        public bool freezeRest;

        // ---------- readouts ----------
        public State state = State.Loco;
        public float speed, gaitBlend, maxDriftMM;
        public string gaitName = "idle";
        public Vector3 Position => pos;

        // ---------- internal state ----------
        Style st;
        Vector3 pos, vel; float yaw, yawRate;
        float chestYaw, chestYawV, hipYaw, hipYawV, headYaw, headYawV;
        float phase, pelvisY, pelvisYV, pitch, pitchV, flex, flexV, landTimer, landImpact, time;
        float targetYaw, gallopWf, curDt = 1f / 60f;
        bool resync = true;   // after teleport/landing: re-read leg phases without triggering steps
        const float G = 9.81f;

        class Leg
        {
            public bool front; public float side; public int index;
            public B girdle, upper, lower, meta, paw;
            public float l1, l2, l3, restMeta; public Vector3 neutralLocal;
            public bool swing, planted = true; public float swingT, swingDur, lastU = 1f, stanceT, load, metaS, metaV, metaLift, curlS, curlV;
            public Vector3 plant, from, target, foot, lastPawPos;
        }
        Leg[] legs;
        static readonly float[] offWalk = { 0f, 0.5f, 0.25f, 0.75f };
        static readonly float[] offTrot = { 0f, 0.5f, 0.5f, 1.0f };
        static readonly float[] offGallop = { 0f, 0.1f, 0.6f, 0.7f };
        const float PawH = 0.012f;

        Quaternion[] restLook;
        Vector3[] restLocal;

        // tail spring chain
        Vector3[] tDir, tVel;
        // ears: yaw/pitch springs per ear
        float[] earYaw = new float[2], earYawV = new float[2], earPitchS = new float[2], earPitchV = new float[2], earTwitchAt = new float[2];

        // jump / air
        Vector3 jumpTarget; float crouchT, crouchDur, airT, vy; Vector3 vh; bool jumpPlanned, wiggle;
        // roll
        float rollT; const float RollDur = 5.4f; float rollYaw;

        // ==================================================================
        public void Init(CatRig r, DemoWorld w, Transform camera)
        {
            rig = r; world = w; cam = camera;
            int n = (int)B.Count;
            restLook = new Quaternion[n]; restLocal = new Vector3[n];
            for (int i = 0; i < n; i++)
            {
                var rd = CatAnatomy.RestDir((B)i);
                restLook[i] = Quaternion.Inverse(Quaternion.LookRotation(rd, Vector3.Cross(rd, Vector3.right)));
                restLocal[i] = rig.bones[i].localPosition;
            }
            legs = new Leg[4];
            legs[0] = MakeLeg(0, false, -1); legs[1] = MakeLeg(1, false, 1);
            legs[2] = MakeLeg(2, true, -1); legs[3] = MakeLeg(3, true, 1);
            tDir = new Vector3[CatAnatomy.TailCount]; tVel = new Vector3[CatAnatomy.TailCount];
            st = Style.For(mood);
            Teleport(Vector3.zero, 0f);
        }

        Leg MakeLeg(int i, bool front, float side)
        {
            var L = new Leg { index = i, front = front, side = side };
            if (front)
            {
                L.girdle = side < 0 ? B.ScapulaL : B.ScapulaR;
                L.upper = L.girdle + 1; L.lower = L.girdle + 2; L.meta = L.girdle + 3; L.paw = L.girdle + 4;
            }
            else
            {
                L.upper = side < 0 ? B.FemurL : B.FemurR; L.girdle = L.upper;
                L.lower = L.upper + 1; L.meta = L.upper + 2; L.paw = L.upper + 3;
            }
            L.l1 = CatAnatomy.Len(L.upper); L.l2 = CatAnatomy.Len(L.lower); L.l3 = CatAnatomy.Len(L.meta);
            var m = CatAnatomy.P(L.meta) - CatAnatomy.P(L.paw);
            L.restMeta = Mathf.Atan2(-m.z, m.y); L.metaS = L.restMeta;
            var p = CatAnatomy.P(L.paw) - CatAnatomy.P(L.upper);
            // standing paw position relative to its girdle joint: front paws straight under the
            // shoulder (column-like forelimbs), hind paws just behind the hip
            L.neutralLocal = new Vector3(p.x, 0, front ? 0f : p.z);
            return L;
        }

        public void Teleport(Vector3 p, float yawRad)
        {
            pos = p; pos.y = world ? world.HeightAt(p) : 0f;
            yaw = chestYaw = hipYaw = headYaw = targetYaw = yawRad;
            yawRate = chestYawV = hipYawV = headYawV = 0; speed = 0; vel = Vector3.zero;
            state = State.Loco; resync = true; landTimer = 0; pelvisY = pos.y + 0.205f; pelvisYV = 0; pitch = 0; flex = 0;
            var q = Yaw(yawRad);
            var center = new Vector3(0, 0, -0.04f);
            foreach (var L in legs)
            {
                var g = CatAnatomy.P(L.upper);
                var rest = new Vector3(g.x, 0, g.z) - center + L.neutralLocal;
                var w = pos + q * rest; w.y = Ground(w);
                L.plant = L.target = L.from = w; L.swing = false; L.planted = true; L.foot = w; L.lastPawPos = w;
            }
            for (int i = 0; i < tDir.Length; i++) { tDir[i] = q * CatAnatomy.TailDir; tVel[i] = Vector3.zero; }
            // pose the skeleton at the new spot right away so girdle-relative queries are valid
            ApplySpine(new Vector3(pos.x, pelvisY, pos.z) + q * new Vector3(0, 0, -0.125f), yawRad, yawRad, 0f, 0f, 0f, 0f, 0f, 0f);
        }

        float Ground(Vector3 p) => world ? world.HeightAt(p) : 0f;

        // ---------- quaternion helpers (radians) ----------
        static Quaternion Yaw(float a) => Quaternion.AngleAxis(a * Mathf.Rad2Deg, Vector3.up);
        static Quaternion Pitch(float a) => Quaternion.AngleAxis(-a * Mathf.Rad2Deg, Vector3.right); // + = nose up
        static Quaternion Roll(float a) => Quaternion.AngleAxis(a * Mathf.Rad2Deg, Vector3.forward);
        static Vector3 Fwd(float a) => new Vector3(Mathf.Sin(a), 0, Mathf.Cos(a));
        static float DAng(float from, float to) => Mathf.DeltaAngle(from * Mathf.Rad2Deg, to * Mathf.Rad2Deg) * Mathf.Deg2Rad;
        static void Spring(ref float x, ref float v, float target, float omega, float dt)
        {
            float a = omega * omega * (target - x) - 2f * omega * v;
            v += a * dt; x += v * dt;
        }
        static void SpringAngle(ref float x, ref float v, float target, float omega, float dt)
        {
            float a = omega * omega * DAng(x, target) - 2f * omega * v;
            v += a * dt; x += v * dt;
        }
        static float Smooth(float t) { t = Mathf.Clamp01(t); return t * t * (3f - 2f * t); }
        static float Key4(float s, float a, float b, float c, float d)
        {
            if (s < 0.3f) return Mathf.Lerp(a, b, Smooth(s / 0.3f));
            if (s < 0.7f) return Mathf.Lerp(b, c, Smooth((s - 0.3f) / 0.4f));
            return Mathf.Lerp(c, d, Smooth((s - 0.7f) / 0.3f));
        }

        // ---------- commands ----------
        public void SetMood(Mood m) { mood = m; }
        public void Jump()
        {
            if (state != State.Loco || landTimer > 0.15f) return;
            PlanJump(Fwd(yaw));
        }
        public void JumpTowards(Vector3 dir) { if (state == State.Loco) PlanJump(dir.normalized); }
        public void StartRoll()
        {
            if (state != State.Loco) return;
            state = State.Roll; rollT = 0; rollYaw = yaw; autopilot = false;
        }

        void PlanJump(Vector3 dir)
        {
            float ground0 = pos.y;
            jumpPlanned = false;
            Vector3 tgt = pos + dir * (0.45f + speed * 0.35f);
            float bestRise = 0f;
            for (float d = 0.2f; d <= 1.3f; d += 0.04f)
            {
                var p = pos + dir * d;
                float h = Ground(p) - ground0;
                if (h > 0.1f && h < 1.35f)
                {
                    var land = pos + dir * (d + 0.18f);
                    if (Ground(land) - ground0 > 0.1f) { tgt = land; bestRise = Ground(land) - ground0; }
                    break;
                }
                if (h >= 1.35f) break;
            }
            tgt.y = Ground(tgt);
            jumpTarget = tgt;
            targetYaw = Mathf.Atan2(dir.x, dir.z);
            float running = Mathf.InverseLerp(0.8f, 2.5f, speed);
            crouchDur = Mathf.Lerp(0.2f + 0.3f * Mathf.Clamp01(bestRise / 0.9f), 0.07f, running);
            wiggle = bestRise > 0.45f && running < 0.1f;
            if (wiggle) crouchDur += 0.45f;
            crouchT = 0; state = State.Crouch; jumpPlanned = true;
        }

        void Launch()
        {
            Vector3 d = jumpTarget - pos; float rise = d.y; d.y = 0;
            float dist = d.magnitude;
            float apex = Mathf.Max(rise, 0f) + 0.1f + 0.08f * dist;
            float vy0 = Mathf.Sqrt(2f * G * apex);
            float T = vy0 / G + Mathf.Sqrt(2f * Mathf.Max(apex - rise, 0.01f) / G);
            vh = dist > 0.001f ? d / T : Vector3.zero; vy = vy0;
            state = State.Air; airT = 0;
            foreach (var L in legs) { L.planted = false; L.swing = false; }
            for (int i = 0; i < tVel.Length; i++) tVel[i] += Vector3.down * 2.5f; // tail kicks down on push-off
        }

        void StartFall()
        {
            vh = vel; vy = 0.5f; state = State.Air; airT = 0;
            foreach (var L in legs) { L.planted = false; L.swing = false; }
        }

        // ==================================================================
        void Update()
        {
            if (rig == null) return;
            if (freezeRest) { PoseRest(); return; }
            float dt = Mathf.Min(Time.deltaTime, 1f / 30f);
            if (dt <= 0f) return;
            time += dt; curDt = dt;
            st = Style.Lerp(st, Style.For(mood), 1f - Mathf.Exp(-3f * dt));

            switch (state)
            {
                case State.Loco: UpdateLoco(dt); break;
                case State.Crouch: UpdateCrouch(dt); break;
                case State.Air: UpdateAir(dt); break;
                case State.Roll: UpdateRoll(dt); break;
            }
            UpdateTail(dt);
            UpdateEars(dt);
            UpdateDrift();
            if (rig.pupils[0])
                foreach (var p in rig.pupils) p.localScale = new Vector3(Mathf.Lerp(p.localScale.x, st.pupil, dt * 4f), 1.5f, 0.6f);
        }

        void PoseRest()
        {
            for (int i = 0; i < rig.bones.Length; i++)
            {
                rig.bones[i].localRotation = Quaternion.identity;
                rig.bones[i].localPosition = restLocal[i];
            }
            var p = rig[B.Pelvis];
            p.position = pos + Vector3.up * 0.205f + Yaw(yaw) * new Vector3(0, 0, -0.125f);
            p.rotation = Yaw(yaw);
        }

        // ------------------------------------------------------------------ locomotion
        void UpdateLoco(float dt)
        {
            // ---- 1. movement ----
            if (autopilot) moveInput = AutopilotDir();
            int tier = sprintHeld ? 2 : gaitTier;
            float want = tier == 0 ? st.vWalk : tier == 1 ? st.vTrot : st.vRun;
            bool hasInput = moveInput.sqrMagnitude > 0.01f;
            if (hasInput) targetYaw = Mathf.Atan2(moveInput.x, moveInput.z);
            float dyaw = DAng(yaw, targetYaw);
            float speedTarget = hasInput ? want * Mathf.Clamp01(moveInput.magnitude) * Mathf.Lerp(0.2f, 1f, Smooth((1f + Mathf.Cos(dyaw)) * 0.5f)) : 0f;
            float accel = speedTarget > speed ? 1.6f + speed * 0.8f : 3.2f;
            speed = Mathf.MoveTowards(speed, speedTarget, accel * dt);

            float maxRate = Mathf.Lerp(3.4f, 1.5f, Mathf.Clamp01(speed / 3.2f));
            float rateTarget = Mathf.Clamp(dyaw * 5f, -maxRate, maxRate);
            if (!hasInput && speed < 0.05f) rateTarget = 0f;
            yawRate = Mathf.Lerp(yawRate, rateTarget, 1f - Mathf.Exp(-7f * dt));
            yaw += yawRate * dt;
            vel = Fwd(yaw) * speed;

            var next = pos + vel * dt;
            float gNow = Ground(pos);
            float ahead = Ground(next + Fwd(yaw) * 0.2f);
            if (ahead - gNow > 0.11f) { next = pos; speed *= 0.5f; vel = Fwd(yaw) * speed; } // ledge too tall to step: jump it
            else if (Ground(next + Fwd(yaw) * 0.16f) < gNow - 0.17f && speed > 0.05f) { pos = next; StartFall(); return; }
            pos = next; pos.y = Mathf.Lerp(pos.y, Ground(pos), 1f - Mathf.Exp(-20f * dt));

            // ---- 2. sequential turning: head leads, chest follows, hips trail along the arc ----
            float L = 0.26f, sp = Mathf.Max(speed, 0.4f);
            float arc = Mathf.Clamp(yawRate * L / sp, -0.75f, 0.75f);
            SpringAngle(ref chestYaw, ref chestYawV, yaw + arc * 0.5f, 11f, dt);
            SpringAngle(ref hipYaw, ref hipYawV, yaw - arc * 0.5f, 8f, dt);
            float look = hasInput ? Mathf.Clamp(DAng(chestYaw, targetYaw) * 0.85f, -1.0f, 1.0f)
                                  : 0.35f * Mathf.Sin(time * 0.37f) * Mathf.Sin(time * 0.11f + 1f);
            SpringAngle(ref headYaw, ref headYawV, chestYaw + look, 15f, dt);

            // ---- 3. gait clock ----
            float w2t0 = st.vWalk * 1.2f, w2t1 = st.vTrot * 0.85f, t2g0 = st.vTrot * 1.3f, t2g1 = st.vRun * 0.75f;
            gaitBlend = speed < w2t1 ? Smooth(Mathf.InverseLerp(w2t0, w2t1, speed)) : 1f + Smooth(Mathf.InverseLerp(t2g0, t2g1, speed));
            float gallopW = Mathf.Clamp01(gaitBlend - 1f);
            float duty = (gaitBlend < 1f ? Mathf.Lerp(0.60f, 0.46f, gaitBlend) : Mathf.Lerp(0.46f, 0.30f, gallopW)) + st.duty;
            bool moving = speed > 0.04f || Mathf.Abs(yawRate) > 0.35f;
            gallopWf = gallopW;
            float f = Cadence(Mathf.Max(speed, 0.15f)) * Mathf.Lerp(st.cadence, 1f, gallopW); // mood cadence fades out at a gallop
            float maxErr = 0f;
            foreach (var Lg in legs) if (!Lg.swing) maxErr = Mathf.Max(maxErr, Flat(Lg.plant - Neutral(Lg, 0f)).magnitude);
            if (!moving) f = maxErr > 0.025f ? 1.8f : 0f;
            float dPhase = f * dt;
            phase += dPhase;
            gaitName = speed < 0.04f ? (maxErr > 0.025f ? "settling" : "idle") : gaitBlend < 0.5f ? "walk" : gaitBlend < 1.5f ? "trot" : "gallop";

            // ---- 4. paws ----
            int swinging = 0; foreach (var Lg in legs) if (Lg.swing) swinging++;
            for (int i = 0; i < 4; i++)
            {
                var Lg = legs[i];
                float off = Offset(i, gaitBlend);
                float pl = Frac(phase + off);
                float u = Frac(pl - duty);
                bool crossed = !resync && dPhase > 0f && dPhase < 0.5f && u < Lg.lastU;
                Lg.lastU = u;
                if (!Lg.swing)
                {
                    Lg.stanceT = moving ? Mathf.Clamp01(pl / Mathf.Max(duty, 0.05f)) : 0.5f;
                    float err = Flat(Lg.plant - Neutral(Lg, 0f)).magnitude;
                    float reach = Lg.front ? 0.11f : 0.13f;
                    bool emergency = err > reach + 0.5f * speed / Mathf.Max(f, 0.5f) && swinging < 2;
                    if ((crossed && (moving || err > 0.025f)) || emergency)
                    {
                        Lg.swing = true; Lg.swingT = 0f; Lg.from = Lg.plant; Lg.metaLift = Lg.metaS; swinging++;
                        Lg.swingDur = Mathf.Clamp((1f - duty) / Mathf.Max(f, 0.5f), 0.09f, 0.42f);
                        if (emergency) Lg.swingDur = Mathf.Min(Lg.swingDur, 0.2f);
                    }
                }
                if (Lg.swing)
                {
                    Lg.swingT += dt / Lg.swingDur;
                    float remain = Mathf.Max(0f, 1f - Lg.swingT) * Lg.swingDur;
                    float lead = remain + (moving ? duty / Mathf.Max(f, 0.5f) * 0.5f : 0f);
                    Lg.target = Neutral(Lg, lead) + vel * lead;
                    Lg.target.y = Ground(Lg.target);
                    if (Lg.swingT >= 1f)
                    {
                        Lg.swing = false; Lg.plant = Lg.target; Lg.foot = Lg.plant; Lg.stanceT = 0f;
                    }
                    else
                    {
                        float s = Lg.swingT, e = Smooth(s);
                        var p = Vector3.Lerp(Lg.from, Lg.target, e);
                        float lift = (st.stepH + 0.02f * gallopW + (Lg.front ? 0.006f : 0f)) * Mathf.Sin(Mathf.PI * Mathf.Pow(s, 0.8f));
                        lift += Mathf.Max(0f, Lg.target.y - Lg.from.y) * Mathf.Sin(Mathf.PI * Mathf.Min(1f, s * 1.4f) * 0.5f);
                        p.y += lift;
                        Lg.foot = p;
                    }
                }
                else Lg.foot = Lg.plant;
                Lg.load = Lg.swing ? 0f : (moving ? Mathf.Sin(Mathf.PI * Lg.stanceT) : 0.5f);
            }

            resync = false;

            // ---- 5. body ----
            float hindG = (GroundOf(legs[0]) + GroundOf(legs[1])) * 0.5f, frontG = (GroundOf(legs[2]) + GroundOf(legs[3])) * 0.5f;
            // body sinks a little at speed so extended limbs can still reach (cats run low)
            float hindH = 0.205f * st.height - 0.010f * gallopW, frontH = 0.232f * Mathf.Min(st.height, 1f) - 0.012f - 0.014f * gallopW;
            float tau = phase * Mathf.PI * 2f;
            float bob = Mathf.Lerp(-0.003f, -0.006f, Mathf.Clamp01(gaitBlend)) * Mathf.Cos(2f * tau) * (moving ? 1f : 0f);
            bob = Mathf.Lerp(bob, 0.016f * Mathf.Sin(tau + 0.9f), gallopW);
            bob += st.bounce * Mathf.Abs(Mathf.Sin(tau)) * Mathf.Clamp01(speed * 3f);
            if (landTimer > 0f) { landTimer -= dt; bob -= landImpact * 0.03f * Mathf.Sin(Mathf.PI * Mathf.Clamp01(1f - landTimer / 0.4f)); }
            Spring(ref pelvisY, ref pelvisYV, hindG + hindH + bob, 22f, dt);

            float rise = (frontG - hindG) + (frontH - 0.232f) - (hindH - 0.205f);
            float pitchT = Mathf.Atan2(rise, 0.255f) + st.lean + 0.07f * gallopW * Mathf.Sin(tau + 2.2f);
            Spring(ref pitch, ref pitchV, pitchT, 16f, dt);

            Vector3 fA = (legs[2].foot + legs[3].foot) * 0.5f, hA = (legs[0].foot + legs[1].foot) * 0.5f;
            float span = Vector3.Dot(Flat(fA - hA), Fwd(chestYaw));
            float flexDyn = Mathf.Clamp((0.292f - span) * 2.2f, -0.35f, 0.5f) * Mathf.Lerp(0.25f, 1f, gallopW);
            float breathe = 0.012f * Mathf.Sin(time * Mathf.PI * 2f * 0.33f);
            float landFlex = landTimer > 0f ? landImpact * 0.12f * Mathf.Sin(Mathf.PI * Mathf.Clamp01(1f - landTimer / 0.4f)) : 0f;
            Spring(ref flex, ref flexV, st.arch + flexDyn + breathe + landFlex, 14f, dt);
            float stretch = Mathf.Clamp(-flexDyn * 0.15f, -0.08f, 0.1f);
            float lean = Mathf.Clamp(-yawRate * speed * 0.12f, -0.25f, 0.25f);

            var pelvisPos = new Vector3(pos.x, pelvisY, pos.z) + Yaw(hipYaw) * new Vector3(0, 0, -0.125f);
            ApplySpine(pelvisPos, hipYaw, chestYaw, pitch, lean, lean * 1.2f, flex, stretch, 0f);
            ApplyHead(st.headPitch, 0f, -yawRate * 0.05f, dt);

            // ---- 7/8. scapulae + IK ----
            float amp = Mathf.Lerp(0.7f, 1.15f, Mathf.Clamp01(speed / 2.5f)) * (st.stepH < 0.02f ? 0.75f : 1f);
            for (int i = 0; i < 4; i++)
            {
                var Lg = legs[i];
                float meta, curl;
                if (Lg.swing)
                {
                    float s = Lg.swingT;
                    // wrist/hock folds hard mid-swing, then opens to reach for the next contact
                    meta = Lg.front ? Key4(s, Lg.metaLift, -0.95f * amp, -0.15f * amp, Lg.restMeta + 0.1f)
                                    : Key4(s, Lg.metaLift, -0.55f * amp, 0.0f, Lg.restMeta + 0.08f);
                    curl = (Lg.front ? 1.2f : 0.85f) * amp * Mathf.Pow(Mathf.Sin(Mathf.PI * s), 0.6f);
                }
                else
                {
                    // metacarpus / metatarsus follows the leg line: wrist/hock trail the paw at
                    // touchdown, then rise over and ahead of it at push-off (heel lift)
                    var gj = rig[Lg.upper].position; var dv = Lg.foot - gj;
                    float beta = Mathf.Atan2(Vector3.Dot(Flat(dv), Fwd(Lg.front ? chestYaw : hipYaw)), Mathf.Max(-dv.y, 0.05f));
                    meta = Lg.restMeta + (beta < 0f ? 1.1f : 0.3f) * beta;
                    curl = 0f;
                }
                float gy = Lg.front ? chestYaw : hipYaw;
                SolveLeg(Lg, Lg.foot + Vector3.up * PawH, meta, curl, Yaw(gy), Lg.load);
            }
        }

        float GroundOf(Leg L) => L.swing ? L.target.y : L.plant.y;
        static Vector3 Flat(Vector3 v) { v.y = 0; return v; }
        static float Frac(float x) => x - Mathf.Floor(x);

        float Offset(int i, float g)
        {
            if (g <= 1f) return Mathf.Lerp(offWalk[i], offTrot[i], g);
            return Mathf.Lerp(offTrot[i], offGallop[i], g - 1f);
        }

        // strides per second as a function of speed (cat: ~1.7 Hz walk, ~3 Hz trot, ~4 Hz gallop)
        static float Cadence(float v)
        {
            if (v < 0.5f) return Mathf.Lerp(1.2f, 1.7f, v / 0.5f);
            if (v < 1.2f) return Mathf.Lerp(1.7f, 3.0f, (v - 0.5f) / 0.7f);
            return Mathf.Min(Mathf.Lerp(3.0f, 4.2f, (v - 1.2f) / 1.8f), 4.6f);
        }

        // where this paw "wants" to be: under its girdle joint, predicted 'lead' seconds ahead
        Vector3 Neutral(Leg L, float lead)
        {
            // girdle joint as if the scapula were at rest (so the scapula's own swing can't feed back)
            var g = L.front ? rig[B.Spine4].TransformPoint(CatAnatomy.P(L.upper) - CatAnatomy.P(B.Spine4)) : rig[L.upper].position;
            float gy = L.front ? chestYaw : hipYaw;
            var local = L.neutralLocal + new Vector3(L.side * st.width, 0, L.front ? 0.012f + 0.023f * gallopWf : 0f);
            var p = Flat(g) + Yaw(gy) * local;
            if (lead > 0f)
            {
                var c = Flat(pos);
                p = c + Yaw(yawRate * lead) * (p - c);
            }
            p.y = Ground(p);
            return p;
        }

        // ------------------------------------------------------------------ spine / head
        static readonly float[] bendW = { 0.15f, 0.25f, 0.3f, 0.3f };
        static readonly float[] flexW = { 1f, 0.35f, -0.6f, -0.75f };

        void ApplySpine(Vector3 pelvisPos, float hipY, float chestY, float pitchA, float hipRoll, float chestRoll, float flexA, float stretch, float extraPitchChest)
        {
            var pel = rig[B.Pelvis];
            pel.position = pelvisPos;
            pel.rotation = Yaw(hipY) * Pitch(pitchA) * Roll(hipRoll);
            float bend = Mathf.Clamp(DAng(hipY, chestY), -1.1f, 1.1f);
            float twist = chestRoll - hipRoll;
            for (int k = 0; k < 4; k++)
            {
                var b = rig[B.Spine1 + k];
                b.localRotation = Yaw(bend * bendW[k]) * Pitch(flexW[k] * flexA + (k == 3 ? extraPitchChest : 0f)) * Roll(twist * bendW[k]);
                if (k >= 1) b.localPosition = restLocal[(int)(B.Spine1 + k)] * (1f + stretch);
            }
            rig[B.Neck].localPosition = restLocal[(int)B.Neck] * (1f + stretch * 0.5f);
        }

        void ApplyHead(float headPitch, float headRollExtra, float tilt, float dt)
        {
            var chest = rig[B.Spine4];
            // neck carries part of the turn and absorbs body pitch so the head stays level
            float chestPitch = Mathf.Asin(Mathf.Clamp((chest.rotation * Vector3.forward).y, -1f, 1f));
            rig[B.Neck].localRotation = Yaw(DAng(chestYaw, headYaw) * 0.45f) * Pitch(st.neck - chestPitch * 0.4f);
            rig[B.Head].rotation = Yaw(headYaw) * Pitch(headPitch) * Roll(headRollExtra + tilt);
        }

        // ------------------------------------------------------------------ legs
        void SolveLeg(Leg L, Vector3 pawPos, float metaAngle, float curl, Quaternion frame, float load)
        {
            Vector3 up = frame * Vector3.up, fwd = frame * Vector3.forward, right = frame * Vector3.right;
            // critically damped smoothing of the wrist/hock and toe angles: no pops when a paw
            // switches between stance, swing, crouch, flight or roll targets
            Spring(ref L.metaS, ref L.metaV, metaAngle, 40f, curDt); metaAngle = L.metaS;
            Spring(ref L.curlS, ref L.curlV, curl, 40f, curDt); curl = L.curlS;
            if (L.front)
            {
                // scapula: glides up the ribcage when loaded and rotates with the humerus
                var sc = rig[L.girdle];
                var chestRot = rig[B.Spine4].rotation;
                var d = pawPos - rig[L.upper].position;
                float alpha = Mathf.Atan2(Vector3.Dot(d, chestRot * Vector3.forward), -Vector3.Dot(d, chestRot * Vector3.up));
                sc.localRotation = Pitch(Mathf.Clamp(alpha, -1.2f, 1.2f) * 0.6f) * Roll(-L.side * 0.08f * load);
                sc.localPosition = restLocal[(int)L.girdle] + new Vector3(L.side * 0.002f * load, 0.009f * load, -0.003f * load);
            }
            Vector3 m = (up * Mathf.Cos(metaAngle) - fwd * Mathf.Sin(metaAngle)) * L.l3;
            Vector3 j = pawPos + m;
            Vector3 A = rig[L.upper].position;
            Vector3 pole = (L.front ? -fwd : fwd) + right * L.side * 0.12f;
            Vector3 knee = Knee(A, ref j, L.l1, L.l2, pole);
            var limbRight = rig[L.front ? B.Spine4 : B.Pelvis].rotation * Vector3.right;
            Aim(L.upper, knee - A, limbRight);
            Aim(L.lower, j - knee, limbRight);
            Aim(L.meta, pawPos - j, limbRight);
            var toe = Quaternion.AngleAxis(curl * Mathf.Rad2Deg, right) * fwd;
            Aim(L.paw, toe, right);
        }

        static Vector3 Knee(Vector3 a, ref Vector3 t, float l1, float l2, Vector3 pole)
        {
            Vector3 d = t - a; float len = d.magnitude;
            Vector3 dn = len > 1e-5f ? d / len : Vector3.down;
            float c = Mathf.Clamp(len, Mathf.Abs(l1 - l2) + 1e-4f, (l1 + l2) * 0.999f);
            t = a + dn * c;
            float x = (l1 * l1 - l2 * l2 + c * c) / (2f * c);
            float h = Mathf.Sqrt(Mathf.Max(l1 * l1 - x * x, 0f));
            Vector3 p = pole - dn * Vector3.Dot(pole, dn);
            if (p.sqrMagnitude < 1e-8f) p = Vector3.Cross(dn, Vector3.right);
            return a + dn * x + p.normalized * h;
        }

        void Aim(B b, Vector3 dir, Vector3 right)
        {
            if (dir.sqrMagnitude < 1e-10f) return;
            dir.Normalize();
            var upv = Vector3.Cross(dir, right);
            if (upv.sqrMagnitude < 1e-6f) upv = Vector3.up;
            rig[b].rotation = Quaternion.LookRotation(dir, upv) * restLook[(int)b];
        }

        // ------------------------------------------------------------------ jump
        void UpdateCrouch(float dt)
        {
            crouchT += dt;
            float t = crouchT / crouchDur;
            speed = Mathf.MoveTowards(speed, speed > 1f ? speed : 0f, 4f * dt);
            pos += Fwd(yaw) * speed * dt * 0.5f;
            float dy = DAng(yaw, targetYaw);
            yaw += dy * (1f - Mathf.Exp(-14f * dt));
            SpringAngle(ref chestYaw, ref chestYawV, yaw, 16f, dt);
            SpringAngle(ref hipYaw, ref hipYawV, yaw, 12f, dt);
            SpringAngle(ref headYaw, ref headYawV, targetYaw, 20f, dt);

            // re-plant any paw that drifted while turning to face the jump
            foreach (var L in legs)
            {
                var n = Neutral(L, 0f);
                if (Flat(L.plant - n).magnitude > 0.05f) L.plant = Vector3.Lerp(L.plant, n, 1f - Mathf.Exp(-18f * dt));
                L.foot = L.plant; L.swing = false;
            }

            float squat = Smooth(Mathf.Min(1f, t * 2.2f)) * (t > 0.9f ? Mathf.Lerp(1f, 0.4f, (t - 0.9f) / 0.1f) : 1f);
            float hindG = (legs[0].plant.y + legs[1].plant.y) * 0.5f, frontG = (legs[2].plant.y + legs[3].plant.y) * 0.5f;
            Spring(ref pelvisY, ref pelvisYV, hindG + 0.205f * st.height - 0.07f * squat, 30f, dt);
            float rise = jumpTarget.y - pos.y;
            float pitchT = Mathf.Atan2(frontG - hindG, 0.255f) + Mathf.Clamp(rise, 0f, 1f) * 0.12f * squat - 0.04f * squat;
            Spring(ref pitch, ref pitchV, pitchT, 18f, dt);
            Spring(ref flex, ref flexV, 0.22f * squat, 16f, dt);

            float wig = wiggle && t > 0.25f && t < 0.85f ? Mathf.Sin(crouchT * 38f) * 0.012f : 0f;
            var pelvisPos = new Vector3(pos.x, pelvisY, pos.z) + Yaw(hipYaw) * new Vector3(wig, 0, -0.125f);
            ApplySpine(pelvisPos, hipYaw + wig * 3f, chestYaw, pitch, wig * 4f, 0f, flex, -0.03f * squat, 0f);
            // eyes on the landing spot
            var head = rig[B.Head].position; var to = jumpTarget + Vector3.up * 0.05f - head;
            float look = Mathf.Atan2(to.y, Flat(to).magnitude);
            ApplyHead(Mathf.Clamp(look, -0.6f, 0.9f), 0f, 0f, dt);
            foreach (var L in legs)
                SolveLeg(L, L.plant + Vector3.up * PawH, L.restMeta + (L.front ? 0.1f : 0.35f) * squat, 0f, Yaw(L.front ? chestYaw : hipYaw), 1f);
            if (crouchT >= crouchDur) Launch();
        }

        void UpdateAir(float dt)
        {
            airT += dt;
            pos += vh * dt; vy -= G * dt; pos.y += vy * dt;
            float gUnder = Ground(pos);
            if (Flat(vh).sqrMagnitude > 0.01f) { float hy = Mathf.Atan2(vh.x, vh.z); yaw += DAng(yaw, hy) * (1f - Mathf.Exp(-6f * dt)); }
            SpringAngle(ref chestYaw, ref chestYawV, yaw, 14f, dt);
            SpringAngle(ref hipYaw, ref hipYawV, yaw, 9f, dt);
            SpringAngle(ref headYaw, ref headYawV, yaw, 18f, dt);

            float hs = Mathf.Max(Flat(vh).magnitude, 0.6f);
            float pitchT = Mathf.Clamp(Mathf.Atan2(vy, hs) * 0.55f, -0.65f, 0.7f);
            Spring(ref pitch, ref pitchV, pitchT, 12f, dt);
            float heightAbove = pos.y - gUnder;
            bool descending = vy < 0f;
            // launch: extended; apex: gathered; descent: reach for the ground
            float flexT = airT < 0.12f ? -0.35f : descending ? Mathf.Lerp(-0.1f, 0.12f, Mathf.Clamp01(heightAbove / 0.4f)) : 0.15f;
            Spring(ref flex, ref flexV, flexT, 14f, dt);
            Spring(ref pelvisY, ref pelvisYV, pos.y + 0.205f, 40f, dt);
            var pelvisPos = new Vector3(pos.x, pelvisY, pos.z) + Yaw(hipYaw) * new Vector3(0, 0, -0.125f);
            ApplySpine(pelvisPos, hipYaw, chestYaw, pitch, 0f, 0f, flex, airT < 0.12f ? 0.06f : 0f, 0f);

            // head aims at the landing point (or straight ahead/down when free-falling)
            Vector3 land = jumpPlanned ? jumpTarget : pos + Flat(vh) * 0.25f;
            var to = land - rig[B.Head].position;
            ApplyHead(Mathf.Clamp(Mathf.Atan2(to.y, Mathf.Max(Flat(to).magnitude, 0.05f)), -1.1f, 0.6f), 0f, 0f, dt);

            float reach = descending ? Smooth(1f - Mathf.Clamp01((heightAbove - 0.02f) / 0.35f)) : 0f;
            for (int i = 0; i < 4; i++)
            {
                var L = legs[i];
                var gird = rig[L.front ? B.Spine4 : B.Pelvis];
                var frame = gird.rotation;
                Vector3 local;
                if (airT < 0.12f) local = L.front ? new Vector3(0, -0.11f, 0.07f) : new Vector3(0, -0.13f, -0.12f);          // push-off
                else if (!descending) local = L.front ? new Vector3(0, -0.07f, 0.03f) : new Vector3(0, -0.09f, 0.03f);   // tuck
                else local = L.front ? Vector3.Lerp(new Vector3(0, -0.1f, 0.06f), new Vector3(0, -0.195f, 0.04f), reach)   // forelegs reach out
                                     : Vector3.Lerp(new Vector3(0, -0.10f, 0.02f), new Vector3(0, -0.165f, 0.0f), reach * 0.8f);
                local.x = L.neutralLocal.x;
                var want = rig[L.upper].position + frame * local;
                if (!L.planted)
                {
                    L.foot = Vector3.Lerp(L.foot, want, 1f - Mathf.Exp(-25f * dt));
                    float g = Ground(L.foot);
                    // front paws touch first and absorb; hind paws follow
                    if (descending && L.foot.y <= g + 0.002f && (L.front || legs[2].planted || legs[3].planted || heightAbove < 0.01f))
                    { L.planted = true; L.plant = new Vector3(L.foot.x, g, L.foot.z); }
                    L.foot.y = Mathf.Max(L.foot.y, g);
                }
                else L.foot = L.plant;
                float meta = L.planted ? L.restMeta + 0.2f : (airT < 0.12f ? L.restMeta + 0.7f : (L.front ? -0.4f + 0.6f * reach : -0.3f + 0.4f * reach));
                float curl = L.planted ? 0f : (descending ? 0.3f * (1f - reach) : 0.9f);
                SolveLeg(L, L.foot + Vector3.up * PawH, meta, curl, L.planted ? Yaw(L.front ? chestYaw : hipYaw) : frame, L.planted ? 1f : 0f);
            }

            // touchdown: forepaws first (body still ~5 cm up, then sinks into the forelegs), or body reaches ground
            if (descending && (pos.y <= gUnder || (legs[2].planted && legs[3].planted && pos.y <= gUnder + 0.06f)))
            {
                landImpact = Mathf.Clamp(-vy / 3f, 0.3f, 2.2f);
                pos.y = gUnder; landTimer = 0.4f;
                speed = Flat(vh).magnitude * 0.35f; vel = Fwd(yaw) * speed;
                pelvisYV += vy * 0.6f;
                foreach (var L in legs)
                {
                    if (!L.planted) { L.planted = true; L.plant = Flat(L.foot) + Vector3.up * Ground(L.foot); }
                    L.foot = L.plant; L.swing = false; L.lastU = 1f;
                }
                for (int i = 0; i < tVel.Length; i++) tVel[i] += Vector3.up * (1.5f + i * 0.6f) * landImpact; // tail whip
                state = State.Loco; jumpPlanned = false; resync = true;
            }
        }

        // ------------------------------------------------------------------ roll on the ground
        void UpdateRoll(float dt)
        {
            rollT += dt;
            float t = rollT;
            float RollAt(float x)
            {
                if (x < 0.8f) return 0f;
                if (x < 1.4f) return Mathf.Lerp(0f, 1.57f, Smooth((x - 0.8f) / 0.6f));
                if (x < 2.1f) return Mathf.Lerp(1.57f, 3.0f, Smooth((x - 1.4f) / 0.7f));
                if (x < 3.3f) return 3.0f + 0.4f * Mathf.Sin((x - 2.1f) * 5.2f) * Mathf.Sin(Mathf.PI * (x - 2.1f) / 1.2f);
                if (x < 3.9f) return Mathf.Lerp(3.0f, 1.57f, Smooth((x - 3.3f) / 0.6f));
                if (x < 4.4f) return 1.57f;
                if (x < 5.0f) return Mathf.Lerp(1.57f, 0f, Smooth((x - 4.4f) / 0.6f));
                return 0f;
            }
            float down = t < 0.8f ? Smooth(t / 0.8f) : t > 4.7f ? 1f - Smooth((t - 4.7f) / 0.7f) : 1f;
            float chestRoll = RollAt(t), hipRoll = RollAt(t - 0.18f);
            float onBack = Mathf.Clamp01((Mathf.Abs(chestRoll) - 0.9f) / 0.9f);
            speed = 0; vel = Vector3.zero;
            SpringAngle(ref chestYaw, ref chestYawV, rollYaw, 8f, dt);
            SpringAngle(ref hipYaw, ref hipYawV, rollYaw + 0.25f * onBack * Mathf.Sin(t * 2.4f), 6f, dt);
            SpringAngle(ref headYaw, ref headYawV, rollYaw + 0.3f * Mathf.Sin(t * 0.9f), 10f, dt);
            float sideness = Mathf.Abs(Mathf.Sin(chestRoll));
            float bodyH = Mathf.Lerp(0.205f, Mathf.Lerp(0.085f, 0.06f, Mathf.Max(sideness, onBack)), down);
            Spring(ref pelvisY, ref pelvisYV, pos.y + bodyH, 14f, dt);
            Spring(ref pitch, ref pitchV, 0f, 10f, dt);
            Spring(ref flex, ref flexV, onBack * 0.2f * Mathf.Sin(t * 5.2f) - 0.05f * down, 10f, dt);
            var pelvisPos = new Vector3(pos.x, pelvisY, pos.z) + Yaw(hipYaw) * new Vector3(0, 0, -0.125f);
            ApplySpine(pelvisPos, hipYaw, chestYaw, pitch, hipRoll, chestRoll, flex, 0f, 0f);
            // head stays more upright than the body and keeps looking around
            rig[B.Neck].localRotation = Pitch(0.1f * down);
            rig[B.Head].rotation = Yaw(headYaw) * Roll(chestRoll * 0.55f) * Pitch(-0.1f + 0.15f * onBack);

            for (int i = 0; i < 4; i++)
            {
                var L = legs[i];
                var frame = rig[L.front ? B.Spine4 : B.Pelvis].rotation;
                float ph = t * (L.front ? 5f : 3.8f) + L.side * 1.3f;
                Vector3 stand = L.front ? new Vector3(L.neutralLocal.x, -0.19f, -0.03f) : new Vector3(L.neutralLocal.x, -0.18f, -0.01f);
                Vector3 fold = L.front ? new Vector3(L.neutralLocal.x * 0.9f, -0.075f, 0.075f) : new Vector3(L.neutralLocal.x * 1.2f, -0.07f, 0.035f);
                Vector3 air = L.front ? new Vector3(L.side * 0.035f, -0.085f + 0.02f * Mathf.Sin(ph), 0.05f + 0.03f * Mathf.Cos(ph))
                                      : new Vector3(L.side * 0.055f, -0.1f + 0.015f * Mathf.Sin(ph), -0.01f + 0.035f * Mathf.Sin(ph + 1f));
                var local = Vector3.Lerp(Vector3.Lerp(stand, fold, down), air, onBack);
                var p = rig[L.upper].position + frame * local;
                float g = Ground(p);
                p.y = Mathf.Max(p.y, g + PawH);
                L.foot = p - Vector3.up * PawH;
                float meta = Mathf.Lerp(L.restMeta, L.front ? -0.6f : -0.2f, Mathf.Max(down * 0.6f, onBack));
                SolveLeg(L, p, meta, onBack * 0.9f + down * 0.3f, frame, 0.3f);
            }
            if (rollT >= RollDur)
            {
                state = State.Loco;
                foreach (var L in legs)
                {
                    var n = Neutral(L, 0f); L.plant = n; L.foot = n; L.swing = false;
                }
                resync = true;
            }
        }

        // ------------------------------------------------------------------ tail: damped spring chain
        void UpdateTail(float dt)
        {
            int n = CatAnatomy.TailCount;
            float gallopW = state == State.Loco ? Mathf.Clamp01(gaitBlend - 1f) : 0f;
            float baseUp = st.tailBase;
            bool tailHigh = st.tailBase > 1f;
            if (!tailHigh) baseUp = Mathf.Lerp(baseUp, 0.3f, gallopW * 0.7f);
            else baseUp = Mathf.Lerp(baseUp, 1.0f, gallopW * 0.5f);
            if (state == State.Crouch) baseUp = Mathf.Lerp(baseUp, -0.3f, 0.6f);
            if (state == State.Air) baseUp = vy > 0 ? -0.2f : 0.7f;      // counter-balance: down on launch, up for landing
            if (state == State.Roll) baseUp = -0.2f;
            float curl = st.tailCurl;
            float sway = st.tailWave;

            int sub = Mathf.Clamp(Mathf.CeilToInt(dt / (1f / 120f)), 1, 4);
            float h = dt / sub;
            for (int s = 0; s < sub; s++)
            {
                for (int i = 0; i < n; i++)
                {
                    var bone = rig[B.Tail0 + i];
                    var parentRot = i == 0 ? rig[B.Pelvis].rotation : rig[B.Tail0 + i - 1].rotation;
                    float k01 = i / (float)(n - 1);
                    float up = (i == 0 ? baseUp : 0f) + curl * Mathf.Clamp01((k01 - 0.35f) / 0.65f) * 0.9f
                               + (i == 1 && !tailHigh ? -baseUp * 0.25f : 0f);
                    float side = yawRate * 0.09f * (1f - k01 * 0.5f)
                               + sway * Mathf.Sin(time * 1.3f - i * 0.55f) * (state == State.Roll ? 4f : 1f);
                    var localRot = Yaw(side) * Quaternion.AngleAxis(up * Mathf.Rad2Deg, Vector3.right);
                    var target = parentRot * (localRot * CatAnatomy.TailDir);
                    float omega = Mathf.Lerp(17f, 8.5f, k01) * st.tailStiff;
                    float zeta = Mathf.Lerp(0.75f, 0.4f, k01);
                    var a = omega * omega * (target - tDir[i]) - 2f * zeta * omega * tVel[i];
                    tVel[i] += a * h;
                    tDir[i] = (tDir[i] + tVel[i] * h).normalized;
                    // don't let it bend more than 75 deg from where the muscles want it
                    if (Vector3.Angle(tDir[i], target) > 75f) tDir[i] = Vector3.RotateTowards(target, tDir[i], 75f * Mathf.Deg2Rad, 0f);
                    // keep the tail above the ground
                    var start = bone.position; var end = start + tDir[i] * CatAnatomy.TailSegLen;
                    float g = Ground(end) + 0.008f;
                    if (end.y < g) { end.y = g; tDir[i] = (end - start).normalized; tVel[i].y = Mathf.Max(tVel[i].y, 0f); }
                    var restW = parentRot * CatAnatomy.TailDir;
                    bone.rotation = Quaternion.FromToRotation(restW, tDir[i]) * parentRot;
                }
            }
        }

        // ------------------------------------------------------------------ ears
        void UpdateEars(float dt)
        {
            for (int k = 0; k < 2; k++)
            {
                float s = k == 0 ? -1f : 1f;
                if (time > earTwitchAt[k])
                {
                    earTwitchAt[k] = time + Random.Range(1.5f, 5f);
                    earYawV[k] += Random.Range(-1f, 1f) * 14f; earPitchV[k] += Random.Range(-6f, 2f);
                }
                float toward = Mathf.Clamp(yawRate * 0.18f + DAng(chestYaw, headYaw) * 0.25f, -0.5f, 0.5f);
                Spring(ref earYaw[k], ref earYawV[k], s * st.earOut + toward, 16f, dt);
                Spring(ref earPitchS[k], ref earPitchV[k], st.earPitch, 16f, dt);
                var ear = rig[k == 0 ? B.EarL : B.EarR];
                ear.localRotation = Yaw(earYaw[k]) * Quaternion.AngleAxis(earPitchS[k] * Mathf.Rad2Deg, Vector3.right) * Roll(-s * st.earRoll);
            }
        }

        // planted paws must not move: measure the worst drift of a planted paw bone (mm)
        void UpdateDrift()
        {
            float worst = 0f;
            foreach (var L in legs)
            {
                var p = rig[L.paw].position;
                bool planted = state == State.Loco ? !L.swing : (state == State.Crouch || (state == State.Air && L.planted));
                if (planted && L.planted) worst = Mathf.Max(worst, (p - L.lastPawPos).magnitude * 1000f);
                L.lastPawPos = p;
            }
            maxDriftMM = Mathf.Lerp(maxDriftMM, worst, 0.1f);
        }

        // ------------------------------------------------------------------ autopilot: figure-eight in the meadow
        float autoU;
        Vector3 AutopilotDir()
        {
            Vector3 P(float u) => autoCenter + new Vector3(2.4f * Mathf.Sin(u), 0, 1.5f * Mathf.Sin(2f * u));
            float look = 0.6f + speed * 0.35f;
            for (int i = 0; i < 400 && Flat(P(autoU) - pos).magnitude < look; i++) autoU += 0.01f;
            var d = Flat(P(autoU) - pos);
            if (d.magnitude > 3f) { // far away: re-acquire the nearest point
                float best = 1e9f;
                for (float u = 0; u < Mathf.PI * 2f; u += 0.05f) { float m = Flat(P(u) - pos).magnitude; if (m < best) { best = m; autoU = u; } }
            }
            return d.normalized;
        }
    }
}
