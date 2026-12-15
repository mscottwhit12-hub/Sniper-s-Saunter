"""Designs Sniper's straight-line walk and writes data/walk.json (the clip's keys).
Unity turns walk.json into the AnimationClip; the Edit Walk scene's Save button writes it back.

Method: per key, body motion is set by hand-tuned phase curves (pelvis bob/roll/yaw, spine S-wave,
scapula slide, head carriage, tail wave), then each leg is solved: paw path on the ground at exactly the
walking speed during stance, wrist/hock arc in swing, 2-bone IK for the upper leg (elbow back, knee forward).
Every joint angle is then written as Unity Euler keys with looping Catmull-Rom tangents.
Run:  python3 tools/walk.py
"""
import json, math, os
import numpy as np
from sniperlib import *

sk, names, idx, parent, pos, tip = load_skeleton()
NB = len(names)

# ------------------------------------------------------------------ gait parameters
# timing from the reference walk video + cat gait studies (Galvez-Lopez 2011: stride frequency 1.898*v^0.628,
# lateral-sequence walk only; fore stance ~7% longer than hind)
T = 0.88          # cycle period (s)
STRIDE = 0.38     # metres per cycle
SPEED = STRIDE / T
DUTY_H = 0.60     # fraction of cycle each hind paw is on the ground
DUTY_F = 0.64     # fore paws stay down a little longer
DUTY = DUTY_H
K = 32            # keys per cycle
PHASE = dict(LH=0.00, LF=0.25, RH=0.50, RF=0.75)   # lateral-sequence walk; phase 0 = touchdown
EXC_H, EXC_F = STRIDE * DUTY_H, STRIDE * DUTY_F     # paw travel during stance
EXC = EXC_H
# neutral paw positions (under shoulder / hip), relative to the skeleton so a resized body (Tripo fit) keeps them
_hu, _fe = pos[idx["HumerusR"]], pos[idx["FemurR"]]
FRONT_Z, HIND_Z = _hu[2] - 0.008, _fe[2] + 0.004
FRONT_X, HIND_X = _hu[0] + 0.001, _fe[0] + 0.006                       # front paws under the outer edges of the chest, legs parallel (front video)
# spine (Lumbar6..Thoracic1, + = nose down): slight lumbar arch, then the column dips between the shoulder blades
# toward the cervicothoracic junction (Macpherson 1998 X-rays; reference video); the neck rises steeply from there
SPINE_PITCH = [0, -1, -1, 0, 0, 1, 1, 2, 3, 4, 5]
NECK_PITCH = [0, 0, 1, 1]                             # neck reaches forward, head carried near the withers' height (video); bend spread evenly so the withers and nape do not fold
HEAD_PITCH = 22                                      # head world pitch (+ = nose down)
# body heights vs the rest skeleton (m): the Tripo-fitted cat carries its hips/chest a little lower than its rest
_tr = sk.get("tripo", {})
HIP_DY = float(os.environ.get("HIP_DY", _tr.get("walk_hip_dy", 0.0)))
# chest 2 cm higher than the Tripo fit for the main cat (edited4, Dec 2026): with the lower neck and head it matches the
# reference video's level back line
CHEST_DY = float(os.environ.get("CHEST_DY", _tr.get("walk_chest_dy", 0.0) + (0.02 if not os.environ.get("SNIPER_CAT") else 0.0)))
PAW_Y_F, PAW_Y_H = 0.0155, 0.0155                    # toe joint height above the ground when the pad is down (Tripo paws: ~15 mm)
LIFT_F, LIFT_H = 0.028, 0.012                        # wrist / hock lift in swing (m)
FRONT_REACH = 0.02                                   # wrist reaches forward just before touchdown (m)
HOCK_PUSH = 44.0                                     # hock lifts off the planted hind paw late in stance (deg)
FLEX_F, FLEX_H = 95.0, 32.0                          # peak paw fold in swing (deg)

SCAP_ROT, SCAP_PIVOT = 22.0, 0.12                    # scapula swing (deg each way) and its fulcrum (fraction top->shoulder joint)
SCAP_GLIDE, SCAP_RISE, SCAP_SINK = 0.009, 0.014, 0.004   # glide over the ribs (m each way), lift under load, rest sink
SCAP_YIELD = 0.004 
# blade height over the cycle (reference video, frame by frame): low on the ribs through early/mid stance, climbing
# above the spine late in stance and highest just after lift-off as the leg swings (shoulder blades jut above the back)
def scap_lift(p): return 0.5 * (1 - math.cos(2 * math.pi * (p - 0.22)))                                  # brief sink as the paw takes weight

def mj(s): return s * s * s * (10 - 15 * s + 6 * s * s)            # min-jerk 0..1
def bump(s, peak=0.4):                                               # 0 at ends, 1 at `peak`
    s = min(max(s, 0), 1); a = math.log(.5) / math.log(peak); x = s ** a
    return math.sin(math.pi * x)
def ph(u, off): return (u - off) % 1.0

def paw_track(u, off, zN, front=False):
    """Ground-contact point of a paw in root space (z) and whether it is planted. u = cycle phase."""
    p = ph(u, off); D = DUTY_F if front else DUTY_H; X = STRIDE * D
    if p < D: return zN + X / 2 - X * p / D, True, p / D
    s = (p - D) / (1 - D)
    return zN - X / 2 + X * mj(s), False, s

def side_sign(leg): return -1.0 if leg[0] == "L" else 1.0      # leg = "LF", "RH", ...; L = -x
def deg(x): return math.radians(x)

# ------------------------------------------------------------------ body curves (phase u in [0,1))
def wave(u, *terms):
    return sum(a * math.sin(2 * math.pi * (n * u + p)) for a, n, p in terms)

def body(u):
    zLH = paw_track(u, PHASE["LH"], HIND_Z)[0]; zRH = paw_track(u, PHASE["RH"], HIND_Z)[0]
    zLF = paw_track(u, PHASE["LF"], FRONT_Z, True)[0]; zRF = paw_track(u, PHASE["RF"], FRONT_Z, True)[0]
    hind_yaw = (zLH - zRH) / EXC      # +1 when left hind is forward
    front_yaw = (zLF - zRF) / EXC_F
    # pelvis: highest at each hind mid-stance (inverted pendulum), drops on the swing side, yaws with the hind legs
    mid_h = DUTY / 2
    bob_p = 0.0040 * math.cos(2 * math.pi * 2 * (u - mid_h))
    bob_c = 0.0035 * math.cos(2 * math.pi * 2 * (u - PHASE["LF"] - mid_h))
    roll_p = 4.0 * math.sin(2 * math.pi * (u - 0.32 + 0.25))          # left hip drops during left swing
    sway_p = 0.0070 * math.sin(2 * math.pi * (u - 0.32))
    return dict(
        pel_pos=np.array([sway_p, pos[idx["Pelvis"]][1] + bob_p - 0.004 + HIP_DY, pos[idx["Pelvis"]][2] + 0.002 * math.cos(2 * math.pi * 2 * u)]),
        pel_rot=np.array([-1.2 + 0.8 * math.sin(2 * math.pi * 2 * (u - 0.1)), 6.0 * hind_yaw, roll_p]),
        chest_yaw=-3.2 * front_yaw * 0.5 + 0.0, chest_yaw_abs=3.0 * front_yaw,
        chest_roll=1.8 * math.sin(2 * math.pi * (u - 0.57 + 0.25)),
        chest_bob=bob_c - bob_p, hind_yaw=hind_yaw, front_yaw=front_yaw)

SPINE = ["Lumbar6", "Lumbar5", "Lumbar4", "Lumbar3", "Lumbar2", "Lumbar1", "Thoracic5", "Thoracic4", "Thoracic3", "Thoracic2", "Thoracic1"]
NECK = ["Neck4", "Neck3", "Neck2", "Neck1", "Head"]
TAIL = ["Tail%02d" % i for i in range(1, 15)]
TAIL_PITCH = [16, 3, 0, -2, -6, -9, -10, -9, -6, -2, 6, 14, 20, 24]   # level for the first third, curves down, tip hooks up (reference video)
TAIL_SWAY = [1.0, 1.2, 1.4, 1.6, 1.8, 2.0, 2.2, 2.4, 2.6, 2.8, 3.0, 3.0, 3.0, 3.0]

def unit_x(a): return Rx(deg(a))

def pose(u):
    """Returns local rotations (NB,3,3) and local-position overrides {bone: offset} for phase u."""
    L = np.tile(np.eye(3), (NB, 1, 1)); off = {}
    b = body(u)
    # ---- pelvis (top bone: local == root space)
    off[idx["Pelvis"]] = b["pel_pos"]
    L[idx["Pelvis"]] = euler_to_R(b["pel_rot"])
    # ---- spine: pelvis->chest yaw/roll handed over smoothly (lateral S-wave), pitch keeps the chest level
    Pyaw, Proll, Ppitch = b["pel_rot"][1], b["pel_rot"][2], b["pel_rot"][0]
    Cyaw = b["chest_yaw_abs"]; Croll = b["chest_roll"]
    dy = (Cyaw - Pyaw); dr = (Croll - Proll); dp = -Ppitch + math.degrees(math.atan2(b["chest_bob"] + CHEST_DY - HIP_DY, 0.29))
    wts = np.array([0.6, 0.9, 1.1, 1.2, 1.2, 1.1, 1.0, 0.9, 0.8, 0.7, 0.5]); wts /= wts.sum()
    # S-bend: lumbar bends one way while the thorax bends back (lateral wave travelling forward)
    sbend = 2.0 * math.sin(2 * math.pi * (u - 0.1))
    sshape = np.array([1, 1, .8, .4, 0, -.4, -.8, -1, -1, -.8, -.5])
    for i, n in enumerate(SPINE):
        L[idx[n]] = euler_to_R([-dp * wts[i] * -1 + SPINE_PITCH[i], dy * wts[i] + sbend * sshape[i] * 0.25, dr * wts[i]])
    # ---- neck & head: neck a little lower when walking, head held steady (counter-rotation)
    L[idx["Neck4"]] = euler_to_R([NECK_PITCH[0], 0, 0]); L[idx["Neck3"]] = euler_to_R([NECK_PITCH[1], 0, 0])
    L[idx["Neck2"]] = euler_to_R([NECK_PITCH[2], 0, 0]); L[idx["Neck1"]] = euler_to_R([NECK_PITCH[3], 0, 0])
    Rw, Pw = fk(parent, pos, L, off)
    # desired head world: level-ish, slight downward look, small yaw toward the chest heading
    headW = euler_to_R([HEAD_PITCH, 0.35 * Cyaw, 0])
    Rpar = Rw[idx["Neck1"]]
    rel = Rpar.T @ headW
    e = R_to_euler(rel)
    # spread the correction: 60% in the head, 40% across the neck
    for n, f in (("Neck4", 0), ("Neck3", 0), ("Neck2", 0), ("Neck1", 0)):
        L[idx[n]] = L[idx[n]] @ euler_to_R(e * f)
    Rw, Pw = fk(parent, pos, L, off)
    L[idx["Head"]] = Rw[idx["Neck1"]].T @ headW
    # ---- ears pricked slightly forward, tail up with a slow travelling sway
    for s in "LR":
        L[idx["Ear1" + s]] = euler_to_R([6, side_sign(s) * -4, 0])
    rest_t = tip[idx["Tail01"]] - pos[idx["Tail01"]]; rest_t /= np.linalg.norm(rest_t)
    side_ax = np.cross(rest_t, [1, 0, 0]); side_ax /= np.linalg.norm(side_ax)
    for i, n in enumerate(TAIL):
        sw = TAIL_SWAY[i] * math.sin(2 * math.pi * (u - 0.05 * i) )
        L[idx[n]] = Rx(deg(TAIL_PITCH[i])) @ axis_angle(side_ax, deg(sw))
    # ---- scapulae: rotate with the humerus and glide up when the leg is under load
    Rw, Pw = fk(parent, pos, L, off)
    for leg in ("LF", "RF"):
        s = leg[0]; z, planted, q = paw_track(u, PHASE[leg], FRONT_Z, True)
        prot = (z - FRONT_Z) / (EXC_F / 2)             # -1..1, + = paw forward
        load = math.sin(math.pi * q) if planted else 0.0
        # X-ray (cat shoulder girdle): the blade yields under the body's weight just after touchdown, then
        # its fulcrum rises to the highest point at mid-stance and is lowest in mid-swing
        yld = math.sin(math.pi * q / 0.25) if planted and q < 0.25 else 0.0
        sc = idx["Scapula" + s]; hu = idx["Humerus" + s]
        # the blade is not a limb segment hung off the spine: it pivots about a fulcrum near its dorsal (vertebral)
        # border (X-ray: flexes in swing, extends in stance), glides forward/back over the ribs, and rides up
        # above the spine while the leg carries weight (the thorax hangs between the blades)
        Rs = unit_x(-SCAP_ROT * prot)
        pv = pos[sc] + SCAP_PIVOT * (pos[hu] - pos[sc])
        o = pv + Rs @ (pos[sc] - pv)
        L[sc] = Rs
        off[sc] = (o - pos[idx["Thoracic2"]]) + np.array([0, SCAP_RISE * (scap_lift(ph(u, PHASE[leg])) - 0.5) - SCAP_YIELD * yld - SCAP_SINK, SCAP_GLIDE * prot])
    Rw, Pw = fk(parent, pos, L, off)
    # ---- legs
    for leg in ("LF", "RF", "LH", "RH"):
        solve_leg(leg, u, L, off)
    return L, off

def two_bone(S, W, a, b, pole):
    d = W - S; dist = np.linalg.norm(d)
    dist_c = min(max(dist, abs(a - b) + 1e-4), a + b - 1e-4)
    u = d / dist
    pp = pole - np.dot(pole, u) * u; pp /= np.linalg.norm(pp)
    ca = (a * a + dist_c * dist_c - b * b) / (2 * a * dist_c)
    E = S + a * (ca * u + math.sqrt(max(0, 1 - ca * ca)) * pp)
    return E, dist - (a + b)

def hinge_frames(top, mid, end, S, E, W):
    """world rotations for a 2-bone limb where the middle joint is a true hinge (elbow / stifle): both bones keep their
    rest bend plane, so the lower bone only turns about the hinge axis relative to the upper one."""
    def nz(v): return v / np.linalg.norm(v)
    u0, l0, u1, l1 = nz(mid - top), nz(end - mid), nz(E - S), nz(W - E)
    n0 = np.cross(u0, l0); n0 = nz(n0) if np.linalg.norm(n0) > 1e-6 else np.array([1.0, 0, 0])
    n1 = np.cross(u1, l1); n1 = nz(n1) if np.linalg.norm(n1) > 1e-6 else n0
    if n1 @ n0 < 0: n1 = -n1
    def fr(a, n): n = nz(n - (n @ a) * a); return np.stack([a, n, np.cross(a, n)], 1)
    return fr(u1, n1) @ fr(u0, n0).T, fr(l1, n1) @ fr(l0, n0).T

REACH = {}
def solve_leg(leg, u, L, off):
    s = leg[0]; front = leg[1] == "F"; sg = side_sign(leg)
    Rw, Pw = fk(parent, pos, L, off)
    if front:
        up, lo, h1, h2, toe = "Humerus" + s, "Forearm" + s, "Carpal" + s, "Metacarpal" + s, "ToesF" + s
        twist = "ForearmTwist" + s
        zN, px, py, lift, flex = FRONT_Z, FRONT_X, PAW_Y_F, LIFT_F, FLEX_F
        pole = np.array([sg * 0.15, 0.0, -1.0])
        top, mid, end = pos[idx[up]], pos[idx[lo]], pos[idx[h1]]     # shoulder, elbow, wrist (rest)
        hand_rest = pos[idx[toe]] - pos[idx[h1]]                      # wrist -> paw pad
    else:
        up, lo, h1, h2, toe = "Femur" + s, "Tibia" + s, "Hock" + s, "Metatarsal" + s, "ToesH" + s
        twist = None
        zN, px, py, lift, flex = HIND_Z, HIND_X, PAW_Y_H, LIFT_H, FLEX_H
        pole = np.array([sg * 0.25, 0.0, 1.0])
        top, mid, end = pos[idx[up]], pos[idx[lo]], pos[idx[h1]]     # hip, stifle, hock
        hand_rest = pos[idx[toe]] - pos[idx[h1]]
    a = np.linalg.norm(mid - top); bl = np.linalg.norm(end - mid)
    S = Pw[idx[up]]
    p = ph(u, PHASE[leg])
    DUTY = DUTY_F if front else DUTY_H; EXC = STRIDE * DUTY

    def stance_hand(q):
        # front: carpus stays near rest, extends a little as the leg trails; hind: hock lifts as the leg drives back
        ang = (-6 + 48 * q ** 2.4) if front else (-8 + HOCK_PUSH * q ** 2.0)
        return Rx(deg(ang))
    def stance_W(q):
        z = zN + EXC / 2 - EXC * q
        P = np.array([sg * px, py, z])
        return P - stance_hand(q) @ hand_rest, P

    if p < DUTY:
        q = p / DUTY
        W, P = stance_W(q); Rh = stance_hand(q)
        E, over = two_bone(S, W, a, bl, pole)
        REACH[leg] = max(REACH.get(leg, -1), over)
        Rup, Rlo = hinge_frames(top, mid, end, S, E, W)
        toe_rel_world = np.eye(3)
    else:
        sw = (p - DUTY) / (1 - DUTY)
        W0, _ = stance_W(1.0); W1, _ = stance_W(0.0)
        # the wrist/hock leads: it arcs forward and up, the paw dangles behind it then reaches
        W = W0 + (W1 - W0) * mj(sw) + np.array([0, lift * bump(sw, 0.42), 0])
        if front: W = W + np.array([0, 0, FRONT_REACH * bump(sw, 0.72)])   # reach just before touchdown
        W = W + np.array([sg * 0.008 * bump(sw, 0.5), 0, 0])          # swing paw clears the standing one
        E, over = two_bone(S, W, a, bl, pole)
        Rup, Rlo = hinge_frames(top, mid, end, S, E, W)
        # relative hand angle at lift-off / touchdown, then fold in between
        def rel_angle(WW, Rh_):
            EE, _ = two_bone(S, WW, a, bl, pole)  # approximate (S fixed within the frame)
            Rlo_ = hinge_frames(top, mid, end, S, EE, WW)[1]
            return R_to_euler(Rlo_.T @ Rh_)[0]
        r0 = rel_angle(W0, stance_hand(1.0)); r1 = rel_angle(W1, stance_hand(0.0))
        fold = flex * bump(sw, 0.30 if front else 0.33)   # front: sharp wrist fold right after lift-off (video)
        rel = r0 + (r1 - r0) * mj(sw) + fold
        Rh = Rlo @ Rx(deg(rel))
        curl = (25 * bump(sw, 0.35) + 14 * bump(sw, 0.85)) if front else (18 * bump(sw, 0.35) + 10 * bump(sw, 0.85))   # toes point down before touchdown (video)
        toe_rel_world = None
        # ground clearance: the swinging paw's pad must stay above the floor (long Tripo toes would scuff/dip in);
        # unfold the paw toward its touchdown angle, then lift the wrist/hock if that is still not enough
        tv = tip[idx[toe]] - pos[idx[toe]]
        def pad_low(W_, Rh_, c_):
            tj = W_ + Rh_ @ hand_rest; tt = tj + Rh_ @ Rx(deg(c_)) @ tv
            return min(tj[1], tt[1]) - py
        CLEAR = 0.007
        if pad_low(W, Rh, curl) < CLEAR:
            Rflat = stance_hand(0.0)
            for k in range(1, 11):
                f = k / 10; Rh2 = slerpR(Rh, Rflat, f); c2 = curl * (1 - f)
                if pad_low(W, Rh2, c2) >= CLEAR: break
            Rh, curl = Rh2, c2
            lack = CLEAR - pad_low(W, Rh, curl)
            if lack > 0:
                W = W + np.array([0, lack, 0])
                E, over = two_bone(S, W, a, bl, pole)
                Rup, Rlo = hinge_frames(top, mid, end, S, E, W)
    # write locals: parent world of `up` is Rw[parent]
    Rpar = Rw[parent[idx[up]]]
    L[idx[up]] = Rpar.T @ Rup
    if front:
        L[idx[lo]] = Rup.T @ Rlo
        L[idx[twist]] = np.eye(3)
    else:
        L[idx[lo]] = Rup.T @ Rlo
    L[idx[h1]] = Rlo.T @ Rh
    L[idx[h2]] = np.eye(3)
    if toe_rel_world is not None:
        L[idx[toe]] = Rh.T @ toe_rel_world               # toes flat on the ground
    else:
        # toes: curl relative to the hand; lerp from the flat angle at lift-off to flat at touchdown
        L[idx[toe]] = Rx(deg(curl))

# ------------------------------------------------------------------ sample keys
times = np.arange(K) * T / K
locals_, offs = [], []
for t in times:
    Lk, ok = pose(t / T); locals_.append(Lk); offs.append(ok)
for leg, v in REACH.items():
    if v > -0.002: print("WARNING reach", leg, round(v, 4))

curves = []
def continuous_euler(Rs):
    """Euler (deg) per frame with no branch flips: of the two equivalent (x, y, z) / (180-x, y+180, z+180)
    solutions, take the one nearest the previous frame, then unwrap 360s (a flip near x = 90 makes the keys spike)."""
    out = []
    for R in Rs:
        e = np.array(R_to_euler(R), float); alt = np.array([180 - e[0], e[1] + 180, e[2] + 180])
        if out:
            p = out[-1]; d = lambda q: np.abs((q - p + 180) % 360 - 180).sum()
            if d(alt) < d(e): e = alt
            e = p + (e - p + 180) % 360 - 180
        out.append(e)
    return np.array(out)

def add_curve(bone, prop, vals):
    vals = np.asarray(vals, float)
    if np.ptp(vals) < 1e-4 and abs(vals[0]) < 1e-4: return
    keys = cyclic_keys(times, vals, T)
    curves.append(dict(bone=bone, prop=prop, k=[round(float(x), 6) for x in keys.flatten()]))
for i, n in enumerate(names):
    E = continuous_euler([Lk[i] for Lk in locals_])
    # every bone gets keys (even constant ones): the Animator then resets the whole pose each frame,
    # which the physics layer and the in-game pose editor rely on
    for c, ax in enumerate("xyz"):      # Unity wants all three Euler channels on an animated bone
        keys = cyclic_keys(times, E[:, c], T)
        curves.append(dict(bone=n, prop="localEulerAnglesRaw." + ax, k=[round(float(x), 6) for x in keys.flatten()]))
for i in sorted({k for o in offs for k in o}):
    vals = np.array([o[i] for o in offs])
    for c, ax in enumerate("xyz"):
        keys = cyclic_keys(times, vals[:, c], T)
        curves.append(dict(bone=names[i], prop="m_LocalPosition." + ax, k=[round(float(x), 6) for x in keys.flatten()]))

# physics tuned by eye in the game editor (2026-12-07): spine strength 1.53, lag 1.07, damping .33,
# side-to-side 1.13, roll .90, up/down 1.61; tail floppiness 2.20, damping 1.02; belly 50 / .10; head .23 / .01
# spine stiffness was tuned at T=1.15; scaled by (1.15/T)^2 so the wave keeps the same lag in cycle phase
phys = dict(tail=dict(stiff=[309.9, 278.9, 247.9, 223.1, 200.4, 179.8, 161.2, 144.6, 130.2, 117.8, 107.4, 99.2, 93.0, 86.8], damp=1.02),
            ears=dict(stiff=900, damp=0.45), belly=dict(stiff=50, damp=0.10),
            head=dict(steady=0.23, smooth=0.01),
            spine=dict(stiff=[round(k * (1.15 / T) ** 2, 1) for k in (262.0, 227.1, 200.9, 174.7)], damp=0.33, gain=[2.142, 2.295, 1.071, 0.5355], yaw=1.13, pitch=1.61, roll=0.90),
            legLock=True)
out = dict(note="Sniper walk keys. Generated by tools/walk.py; the Edit Walk scene's Save button overwrites it with your edits.",
           period=T, speed=SPEED, stride=STRIDE, duty=DUTY_H, duty_f=DUTY_F, duty_h=DUTY_H, phases=PHASE, physics=phys, curves=curves)
with open(os.path.join(DATA, "walk.json"), "w") as f: json.dump(out, f, separators=(",", ":"))
print("curves", len(curves), "speed %.3f m/s" % SPEED)

# ---- joint-limit check (ranges from skeleton.json "joints"): keyed local Euler vs each joint's range of motion
JL = sk.get("joints", {})
viol = {}; ts_ = np.linspace(0, T, 120, endpoint=False)
byb = {}
for c in curves:
    if c["prop"].startswith("localEuler"): byb.setdefault(c["bone"], {})["xyz".index(c["prop"][-1])] = np.array(c["k"]).reshape(-1, 4)
for b, ks in byb.items():
    if b not in JL or len(ks) < 3: continue
    def _eb(R):   # Euler branch with the least sideways/twist (x may go past 90 for a deep fold)
        e = np.array(R_to_euler(R), float); alt = (np.array([180 - e[0], e[1] + 180, e[2] + 180]) + 180) % 360 - 180
        return e if abs(e[1]) + abs(e[2]) <= abs(alt[1]) + abs(alt[2]) else alt
    E = np.array([_eb(euler_to_R([hermite(ks[a], t) for a in range(3)])) for t in ts_])
    for a in range(3):
        lo, hi = JL[b]["min"][a], JL[b]["max"][a]
        over = max(lo - E[:, a].min(), E[:, a].max() - hi, 0)
        if over > 0.5: viol[b + "." + "xyz"[a]] = round(float(over), 1)
print("joint limits:", "all keys inside" if not viol else "over by (deg) " + json.dumps(viol))
