"""Sniper's skeleton + body volumes -> Assets/Sniper/Data/skeleton.json (single source of truth).

Metres, cat faces +Z, +Y up, +X = cat's right. Rest pose from a domestic cat skeleton:
lumbar spine arched (highest around L3-L4), withers at T1-T2, elbow at the bottom of the
ribcage, stifle forward, hock ~6.5 cm up, digitigrade paws. 61 bones:
pelvis 1, lumbar 6, thoracic 5, neck 4, head, jaw, ears 2x2, belly, tail 14,
front legs 2x(scapula, humerus, forearm, forearm twist, carpal, metacarpal, toes),
hind legs 2x(femur, tibia, hock, metatarsal, toes).
Run:  python3 tools/skeleton.py
"""
import json, math, os

bones = []   # (name, parent, pos, tip)
# Loin length: the lumbar spine is compressed to 82% and everything behind it moves forward 3 cm,
# which closes the gap between front and hind legs (side-view comparison with real cats / Sniper's photos).
LOIN = 0.82
def zmap(z):
    if z >= -0.004: return z
    if z >= -0.170: return -0.004 + (z + 0.004) * LOIN
    return z + (0.166 - 0.166 * LOIN)
def M(p): return [float(p[0]), float(p[1]), float(zmap(p[2]))]
def add(name, parent, pos, tip=None):
    bones.append([name, parent, M(pos), None if tip is None else M(tip)])

def S(s, x, y, z): return (s * x, y, z)

# ---- axial skeleton: (z, y) pivots from pelvis forward ----
spine = [
    ("Pelvis", -0.170, 0.212),
    ("Lumbar6", -0.143, 0.222), ("Lumbar5", -0.115, 0.230), ("Lumbar4", -0.087, 0.235),
    ("Lumbar3", -0.059, 0.237), ("Lumbar2", -0.031, 0.237), ("Lumbar1", -0.004, 0.236),
    ("Thoracic5", 0.022, 0.235), ("Thoracic4", 0.047, 0.234), ("Thoracic3", 0.071, 0.233),
    ("Thoracic2", 0.095, 0.233), ("Thoracic1", 0.120, 0.235),
    ("Neck4", 0.145, 0.238), ("Neck3", 0.159, 0.250), ("Neck2", 0.172, 0.262), ("Neck1", 0.184, 0.273),
    ("Head", 0.195, 0.283),
]
nose = (0, 0.272, 0.272)
for i, (n, z, y) in enumerate(spine):
    parent = None if i == 0 else spine[i - 1][0]
    tip = (0, spine[i + 1][2], spine[i + 1][1]) if i + 1 < len(spine) else nose
    add(n, parent, (0, y, z), tip)
add("Jaw", "Head", (0, 0.272, 0.205), (0, 0.256, 0.255))
for s, side in ((-1, "L"), (1, "R")):
    # ears set wider on the skull and splayed ~18 deg outward (front reference)
    add("Ear1" + side, "Head", S(s, 0.036, 0.308, 0.206), S(s, 0.046, 0.328, 0.204))
    add("Ear2" + side, "Ear1" + side, S(s, 0.046, 0.328, 0.204), S(s, 0.054, 0.348, 0.201))
add("Belly", "Lumbar3", (0, 0.165, -0.08), (0, 0.15, -0.05))

# tail: 14 caudal segments, total 0.294 m, rest direction back and slightly down
TAILN, TSEG = 14, 0.021
td = (0, -0.3, -1.0); tl = math.hypot(td[1], td[2]); td = (0, td[1] / tl, td[2] / tl)
tb = (0, 0.212, -0.215)
for i in range(TAILN):
    p = tuple(tb[k] + td[k] * TSEG * i for k in range(3))
    t = tuple(tb[k] + td[k] * TSEG * (i + 1) for k in range(3))
    add("Tail%02d" % (i + 1), "Pelvis" if i == 0 else "Tail%02d" % i, p, t)

# ---- limbs ----
for s, side in ((-1, "L"), (1, "R")):
    sc = S(s, 0.030, 0.250, 0.114); sh = S(s, 0.046, 0.200, 0.150); el = S(s, 0.046, 0.127, 0.092)
    wr = S(s, 0.040, 0.037, 0.104); mid = tuple((el[k] + wr[k]) / 2 for k in range(3))
    mc = S(s, 0.039, 0.024, 0.109); fp = S(s, 0.038, 0.012, 0.117); ft = S(s, 0.038, 0.005, 0.140)
    add("Scapula" + side, "Thoracic2", sc, sh)
    add("Humerus" + side, "Scapula" + side, sh, el)
    add("Forearm" + side, "Humerus" + side, el, mid)
    add("ForearmTwist" + side, "Forearm" + side, mid, wr)
    add("Carpal" + side, "ForearmTwist" + side, wr, mc)
    add("Metacarpal" + side, "Carpal" + side, mc, fp)
    add("ToesF" + side, "Metacarpal" + side, fp, ft)
    hp = S(s, 0.045, 0.195, -0.165); kn = S(s, 0.050, 0.120, -0.115); hk = S(s, 0.043, 0.065, -0.190)
    mt = S(s, 0.042, 0.052, -0.187); pw = S(s, 0.040, 0.012, -0.175); tt = S(s, 0.040, 0.005, -0.150)
    add("Femur" + side, "Pelvis", hp, kn)
    add("Tibia" + side, "Femur" + side, kn, hk)
    add("Hock" + side, "Tibia" + side, hk, mt)
    add("Metatarsal" + side, "Hock" + side, mt, pw)
    add("ToesH" + side, "Metatarsal" + side, pw, tt)

names = [b[0] for b in bones]
assert len(set(names)) == len(names)

# ---- body volumes (signed-distance primitives) ----
prims = []
def E(c, r, bind, torso=False, tau=0.006, k=0.010, sigma=None):
    prims.append(dict(kind="E", a=M(c), r=list(r), bind=bind, torso=torso, tau=tau, k=k, sigma=sigma))
def C(a, b, r1, r2, bind, tau=0.006, k=0.010, sigma=None, torso=False):
    # bone points (P, T) are already mapped; explicit coordinates get mapped here (zmap is idempotent only for z >= -0.004)
    prims.append(dict(kind="C", a=list(a), b=list(b), r1=r1, r2=r2, bind=bind, torso=torso, tau=tau, k=k, sigma=sigma))
P = {b[0]: b[2] for b in bones}
T = {b[0]: b[3] for b in bones}
torso_chain = ["Pelvis"] + ["Lumbar%d" % i for i in range(6, 0, -1)] + ["Thoracic%d" % i for i in range(5, 0, -1)] + ["Neck4"]
neck_chain = ["Thoracic1", "Neck4", "Neck3", "Neck2", "Neck1", "Head"]
# Sniper is a solid, well-fed orange tom: slightly fuller trunk than the generic cat
E((0, 0.188, 0.072), (0.070, 0.071, 0.086), torso_chain, True, 0.010)   # chest: broad ribcage, no pinch at the shoulders
E((0, 0.201, -0.040), (0.045, 0.051, 0.080), torso_chain, True, 0.010)   # loin: tucked behind the ribs (abdomen tuck)
E((0, 0.188, -0.160), (0.060, 0.058, 0.058), torso_chain, True, 0.010)   # croup: hips widen again
E((0, 0.158, -0.105), (0.034, 0.022, 0.044), ["Belly"], True, 0.010)     # small primordial pouch
C((0, 0.188, 0.124), (0, 0.276, 0.190), 0.047, 0.034, neck_chain, 0.012, 0.022, 0.024, True)   # neck: thick base out of the shoulders; wide weight blend so it bends without folds
# head: broad skull base, tapered cheeks and jaw, defined muzzle. Big blend radius (k) + soft weights (tau) at the
# skull base so the neck runs into the head without a crease.
E((0, 0.286, 0.196), (0.046, 0.033, 0.030), ["Neck1", "Head"], tau=0.012, k=0.024, sigma=0.020)   # skull base / nape
E((0, 0.294, 0.211), (0.045, 0.037, 0.043), ["Head"], tau=0.010, k=0.022)            # cranium
E((0, 0.275, 0.227), (0.045, 0.025, 0.027), ["Head"], tau=0.008, k=0.016)            # cheeks (narrower than the skull)
E((0, 0.289, 0.247), (0.014, 0.010, 0.020), ["Head"], tau=0.006, k=0.012)            # nose bridge
E((0, 0.275, 0.257), (0.019, 0.013, 0.016), ["Head"], tau=0.006, k=0.010)            # upper muzzle
for s in (-1, 1): E((s * 0.010, 0.270, 0.259), (0.012, 0.011, 0.013), ["Head"], tau=0.006, k=0.008)   # whisker pads
E((0, 0.247, 0.205), (0.028, 0.020, 0.030), ["Neck2", "Neck1", "Head"], tau=0.012, k=0.030, sigma=0.022)   # throat: fills the chin-neck angle
E((0, 0.259, 0.238), (0.022, 0.010, 0.025), ["Jaw"], k=0.010)            # lower jaw, tapered
E((0, 0.257, 0.250), (0.012, 0.010, 0.012), ["Jaw"], k=0.008)            # chin
for s, side in ((-1, "L"), (1, "R")):
    sc, hu, fo, tw, ca, mc, tf = ("Scapula", "Humerus", "Forearm", "ForearmTwist", "Carpal", "Metacarpal", "ToesF")
    sc, hu, fo, tw, ca, mc, tf = [x + side for x in (sc, hu, fo, tw, ca, mc, tf)]
    sa = [P[sc][k] + (P[hu][k] - P[sc][k]) * 0.35 for k in range(3)]   # scapula top stays under the withers' skin
    C(sa, P[hu], 0.011, 0.018, [sc])
    E(S(s, 0.046, 0.192, 0.128), (0.020, 0.040, 0.034), [sc], tau=0.010, k=0.018)   # shoulder muscle: chest edge the leg drops from
    C(P[hu], P[fo], 0.018, 0.015, [hu])
    C(P[fo], P[ca], 0.016, 0.011, [fo, tw])
    C(P[ca], P[tf], 0.011, 0.0115, [ca, mc])
    E(S(s, 0.038, 0.012, 0.124), (0.014, 0.011, 0.018), [tf])
    fe, ti, hk, mt, th = [x + side for x in ("Femur", "Tibia", "Hock", "Metatarsal", "ToesH")]
    C(P[fe], P[ti], 0.036, 0.019, [fe])
    E(S(s, 0.045, 0.150, -0.150), (0.026, 0.036, 0.039), [fe])
    C(P[ti], P[hk], 0.018, 0.0080, [ti])
    E(S(s, 0.043, 0.068, -0.205), (0.0085, 0.012, 0.011), [hk], k=0.004)   # calcaneus: the point of the hock
    C(P[hk], P[th], 0.0085, 0.0100, [hk, mt], k=0.004)
    E(S(s, 0.040, 0.012, -0.168), (0.014, 0.011, 0.019), [th])
for i in range(TAILN):
    n = "Tail%02d" % (i + 1)
    # thick at the root, tapering gradually (faster towards the tip)
    r0 = 0.0060 + 0.0140 * (1 - i / TAILN) ** 1.5
    r1 = 0.0060 + 0.0140 * (1 - (i + 1) / TAILN) ** 1.5
    C(P[n], T[n], r0, 0.0050 if i == TAILN - 1 else r1, [n], 0.005, 0.014 if i == 0 else 0.002)

# ======================================================================================================
# RETARGET onto the real cat skeleton (tools/ref, from "Feline Skeleton Dec" by westerly, CC-BY-4.0).
# Everything above is the original hand sculpt (old rig). Joint positions now come from the reference skeleton,
# scaled to Sniper; each sculpt volume is carried along by the bone it is bound to, so the fur keeps its look but
# sits on the real anatomy. skeleton.json keeps both, so build_mesh can look up coat colours in the old space.
# ======================================================================================================
import numpy as np
REFJ = json.load(open(os.path.join(os.path.dirname(__file__), "ref", "feline_joints.json")))
RS, RDZ = 0.14, 0.008                     # reference units -> metres (fits Sniper's shoulder/hip heights), z shift
RGY = REFJ["ground_y"] - 0.006 / RS        # toe bones ride ~6 mm up on the paw pads
SKULL_TILT = 27.0                         # deg: the reference holds its head nose-down; rest pose carries it level
def RM(p):                                # reference -> Sniper rest space (glb +x is the cat's left = Sniper -x)
    return np.array([-p[0] * RS, (p[1] - RGY) * RS, p[2] * RS + RDZ])
def skull_pose(q):                        # rotate the skull/jaw about the occiput, nose up by SKULL_TILT
    o = RM(REFJ["occiput"]); a = math.radians(SKULL_TILT); d = np.asarray(q) - o
    return o + np.array([d[0], d[1] * math.cos(a) + d[2] * math.sin(a), -d[1] * math.sin(a) + d[2] * math.cos(a)])
def sym(p, s):                            # measured on the left leg, mirrored so the rig stays symmetric
    q = RM(p); q[0] = -abs(q[0]) if s == "L" else abs(q[0]); return q
OLD = {b[0]: (np.array(b[2]), np.array(b[3]) if b[3] is not None else np.array(b[2])) for b in bones}
NEW = {}
spine_new = {"Pelvis": None, "Lumbar6": "L7/S", "Lumbar5": "L6/L7", "Lumbar4": "L5/L6", "Lumbar3": "L4/L5", "Lumbar2": "L3/L4",
             "Lumbar1": "L2/L3", "Thoracic5": "T13/L1", "Thoracic4": "T11/T12", "Thoracic3": "T9/T10", "Thoracic2": "T6/T7",
             "Thoracic1": "T3/T4", "Neck4": "C7/T1", "Neck3": "C5/C6", "Neck2": "C4/C5", "Neck1": "C2/C3", "Head": "occiput"}
for n, k in spine_new.items():
    NEW[n] = RM([0, 0.73, -0.84]) if k is None else RM(REFJ[k])     # pelvis pivot: middle of the sacrum
for n in NEW: NEW[n][0] = 0.0
NOSE = skull_pose(RM(REFJ["nose"])); NOSE[0] = 0; CHIN = skull_pose(RM(REFJ["chin"])); CHIN[0] = 0
NEW["Jaw"] = skull_pose(RM(REFJ["tmj"])); NEW["Jaw"][0] = 0
for sd in "LR":
    NEW["Scapula" + sd] = sym(REFJ["scapula_top"], sd); NEW["Humerus" + sd] = sym(REFJ["shoulder"], sd); NEW["Forearm" + sd] = sym(REFJ["elbow"], sd)
    NEW["Carpal" + sd] = sym(REFJ["wrist"], sd); NEW["ForearmTwist" + sd] = (NEW["Forearm" + sd] + NEW["Carpal" + sd]) / 2
    NEW["Metacarpal" + sd] = sym(REFJ["carpmeta"], sd); NEW["ToesF" + sd] = sym(REFJ["mcp"], sd)
    NEW["Femur" + sd] = sym(REFJ["hip"], sd); NEW["Tibia" + sd] = sym(REFJ["stifle"], sd); NEW["Hock" + sd] = sym(REFJ["hock"], sd)
    NEW["Metatarsal" + sd] = sym(REFJ["tarsmeta"], sd); NEW["ToesH" + sd] = sym(REFJ["mtp"], sd)
# tail: straight rest line (the walk keys its curve) from the sacrum-caudal joint, real total length
TB = RM(REFJ["Cd0"]); TB[0] = 0
tl_pts = [REFJ["Cd%d" % i] for i in range(17)] + [REFJ["tail_end"]]
TSEG_N = sum(np.linalg.norm(np.subtract(tl_pts[i + 1], tl_pts[i])) for i in range(len(tl_pts) - 1)) * RS / TAILN
for i in range(TAILN): NEW["Tail%02d" % (i + 1)] = TB + np.array(td) * TSEG_N * i
# head (and jaw, ears, eyes): per-axis scale about the head pivot, fitted so the sculpt's head volumes wrap the skull
REFB = np.load(os.path.join(os.path.dirname(__file__), "ref", "feline_ref.npz"))
_rv, _lab, _cid = REFB["v"].astype(float), REFB["labels"], REFB["comp"]
_hm = np.isin(_lab[_cid], ["Head", "Jaw"])
SKULL = np.array([skull_pose(RM(p)) for p in _rv[_hm]])
head_prims = [pr for pr in prims if set(pr["bind"]) <= {"Head", "Jaw"}]
def _bbox(prs):
    lo = np.full(3, 9.0); hi = np.full(3, -9.0)
    for pr in prs:
        c = np.array(pr["a"]); r = np.array(pr["r"]); lo = np.minimum(lo, c - r); hi = np.maximum(hi, c + r)
    return lo, hi
HLO, HHI = _bbox(head_prims)
FUR = np.array([0.007, 0.006, 0.006])     # fur + skin + muscle over the skull (x: cheeks/temporalis)
SLO, SHI = SKULL.min(0) - FUR, SKULL.max(0) + FUR
SHI[2] = SKULL[:, 2].max() + 0.004
HEAD_D = (SHI - SLO) / (HHI - HLO)
HEAD_C_OLD = (HLO + HHI) / 2; HEAD_C_NEW = (SLO + SHI) / 2
def head_map(x): return HEAD_C_NEW + np.array(HEAD_D) * (np.asarray(x) - HEAD_C_OLD)
NEW["Head"] = NEW["Head"]                 # pivot stays at the occiput
for sd in "LR":
    NEW["Ear1" + sd] = head_map(OLD["Ear1" + sd][0]); NEW["Ear2" + sd] = head_map(OLD["Ear2" + sd][0])
NEW["Belly"] = OLD["Belly"][0] + (NEW["Lumbar3"] - OLD["Lumbar3"][0])
TIPN = {"Head": NOSE, "Jaw": CHIN, "Belly": OLD["Belly"][1] + (NEW["Lumbar3"] - OLD["Lumbar3"][0])}
for sd in "LR":
    TIPN["ToesF" + sd] = sym(REFJ["toeF"], sd); TIPN["ToesH" + sd] = sym(REFJ["toeH"], sd)
    TIPN["Ear2" + sd] = head_map(OLD["Ear2" + sd][1])
    TIPN["Scapula" + sd] = NEW["Humerus" + sd]; TIPN["Humerus" + sd] = NEW["Forearm" + sd]; TIPN["Forearm" + sd] = NEW["ForearmTwist" + sd]
    TIPN["ForearmTwist" + sd] = NEW["Carpal" + sd]; TIPN["Carpal" + sd] = NEW["Metacarpal" + sd]; TIPN["Metacarpal" + sd] = NEW["ToesF" + sd]
    TIPN["Femur" + sd] = NEW["Tibia" + sd]; TIPN["Tibia" + sd] = NEW["Hock" + sd]; TIPN["Hock" + sd] = NEW["Metatarsal" + sd]; TIPN["Metatarsal" + sd] = NEW["ToesH" + sd]
    TIPN["Ear1" + sd] = NEW["Ear2" + sd]
for i, (n, z, y) in enumerate(spine[:-1]): TIPN[n] = NEW[spine[i + 1][0]]
for i in range(TAILN): TIPN["Tail%02d" % (i + 1)] = TB + np.array(td) * TSEG_N * (i + 1)
assert set(NEW) == set(OLD) == set(TIPN), set(OLD) ^ set(NEW) | set(OLD) ^ set(TIPN)

# per-bone maps old -> new: x' = n + A (x - o)
SPINE_SET = {"Pelvis"} | {"Lumbar%d" % i for i in range(1, 7)} | {"Thoracic%d" % i for i in range(1, 6)} | {"Neck%d" % i for i in range(1, 5)} | {"Belly"}
XF = {}
def seg_affine(o0, o1, n0, n1):
    u = o1 - o0; v = n1 - n0; lu, lv = np.linalg.norm(u), np.linalg.norm(v)
    if lu < 1e-9 or lv < 1e-9: return np.eye(3)
    u, v = u / lu, v / lv; c = np.cross(u, v); s_ = np.linalg.norm(c); d = float(u @ v)
    if s_ < 1e-9: R = np.eye(3)
    else:
        k = c / s_; K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]]); R = np.eye(3) + s_ * K + (1 - d) * K @ K
    return R @ (np.eye(3) + (lv / lu - 1) * np.outer(u, u))
for n in OLD:
    o0, o1 = OLD[n]; n0, n1 = NEW[n], TIPN[n]
    if n in SPINE_SET or n.startswith("Tail"): XF[n] = (o0, n0, np.eye(3), o1, n1)
    elif n in ("Head", "Jaw") or n.startswith("Ear"): XF[n] = (HEAD_C_OLD, HEAD_C_NEW, np.diag(HEAD_D), o1, n1)
    else: XF[n] = (o0, n0, seg_affine(o0, o1, n0, n1), o1, n1)
def map_point(x, bind):
    """carry an old-space point with the bind bone whose segment is nearest (spine: blend pivot/tip shifts)"""
    x = np.asarray(x, float); best = None
    for n in bind:
        o0, o1 = OLD[n]; ab = o1 - o0; t = 0.0 if ab @ ab < 1e-12 else float(np.clip((x - o0) @ ab / (ab @ ab), 0, 1))
        d = np.linalg.norm(x - (o0 + t * ab))
        if best is None or d < best[0]: best = (d, n, t)
    _, n, t = best; o, nn, A, o1, n1 = XF[n]
    if n in SPINE_SET or n.startswith("Tail"): return x + (1 - t) * (nn - o) + t * (n1 - o1)
    return nn + A @ (x - o)
for pr in prims:
    pr["a"] = [float(v) for v in map_point(pr["a"], pr["bind"])]
    if pr["kind"] == "C": pr["b"] = [float(v) for v in map_point(pr["b"], pr["bind"])]
    elif set(pr["bind"]) <= {"Head", "Jaw"}: pr["r"] = [float(r * d) for r, d in zip(pr["r"], HEAD_D)]
# volumes added on the real skeleton (no retarget): cover bone landmarks that sit right under the skin
def EN(c, r, bind, torso=False, tau=0.006, k=0.010, sigma=None):
    prims.append(dict(kind="E", a=[float(v) for v in c], r=list(r), bind=bind, torso=torso, tau=tau, k=k, sigma=sigma))
EN((0, 0.249, 0.125), (0.030, 0.023, 0.050), torso_chain, True, 0.010)          # withers over the thoracic spines
EN((0, 0.212, -0.174), (0.030, 0.019, 0.022), torso_chain, True, 0.010)         # sacrum / iliac crests
for s_, sd in ((-1, "L"), (1, "R")):
    EN((s_ * 0.024, 0.247, 0.126), (0.014, 0.019, 0.026), ["Scapula" + sd], tau=0.008, k=0.020)   # top of the shoulder blade
    EN((s_ * 0.023, 0.028, 0.130), (0.0135, 0.0105, 0.0125), ["Carpal" + sd, "Metacarpal" + sd], k=0.008, sigma=0.008)  # wrist
    EN((s_ * 0.014, 0.020, 0.136), (0.008, 0.008, 0.0065), ["Metacarpal" + sd], k=0.008)           # metacarpal fronts
    EN((s_ * 0.030, 0.064, -0.159), (0.0115, 0.0165, 0.0125), ["Hock" + sd], k=0.006)              # hock joint
    EN((s_ * 0.025, 0.011, 0.166), (0.014, 0.008, 0.012), ["ToesF" + sd], k=0.008)                 # front toes
    EN((s_ * 0.035, 0.016, -0.103), (0.014, 0.008, 0.012), ["ToesH" + sd], k=0.008)                # hind toes
OLD_BONES = [dict(name=b[0], pos=list(map(float, OLD[b[0]][0])), tip=list(map(float, OLD[b[0]][1]))) for b in bones]
for b in bones: b[2] = [float(v) for v in NEW[b[0]]]; b[3] = [float(v) for v in TIPN[b[0]]]
EARS_OLD = {sd: dict(inner=S(s, .020, .316, .214), outer=S(s, .053, .297, .208), back=S(s, .038, .309, .190), mid=S(s, .046, .328, .204),
                     apex=S(s, .054, .348, .201), cup=S(s, .040, .318, .206)) for s, sd in ((-1, "L"), (1, "R"))}
EARS = {sd: {k: [float(v) for v in head_map(p)] for k, p in d.items()} for sd, d in EARS_OLD.items()}
EYE_R = 0.0085 * float(np.mean(HEAD_D))
EYES = {sd: [float(v) for v in head_map(S(s, 0.021, 0.290, 0.247))] for s, sd in ((-1, "L"), (1, "R"))}
RETARGET = {n: dict(o=list(map(float, XF[n][0])), n=list(map(float, XF[n][1])), A=XF[n][2].round(6).tolist()) for n in XF}
print("head scale (x,y,z):", np.round(HEAD_D, 3), " tail segment %.4f" % TSEG_N)

# ---- joint linkages: type, axes and range of motion (local Euler deg relative to the rest pose; x = flex/extend in
# the side plane, y = swing sideways, z = twist). Limb ranges come from feline goniometry (inner joint angles,
# passive ROM, e.g. Jaeger et al. 2007): converted here to local x ranges for Sniper's rest pose.
# Forearm y/z tolerance is wide: the elbow's hinge axis is tilted ~7 deg, so deep flexion reads as Euler y/z
ROM = {  # bone: (type, inner-angle min, max, sideways +-, twist +-, rest is hyperextended)
    "Humerus": ("ball", 32, 163, 25, 20, False), "Forearm": ("hinge", 22, 163, 24, 26, False), "Carpal": ("hinge", 22, 198, 10, 8, True),
    "Metacarpal": ("hinge", 125, 200, 5, 5, False), "ToesF": ("hinge", 120, 280, 12, 5, True),
    "Femur": ("ball", 33, 164, 35, 25, False), "Tibia": ("hinge", 24, 164, 8, 10, False), "Hock": ("hinge", 21, 167, 13, 10, False),
    "Metatarsal": ("hinge", 125, 200, 5, 5, False), "ToesH": ("hinge", 120, 280, 12, 5, True),
}
SPINE_ROM = {   # bone: (pitch, yaw, roll) +- deg for the vertebrae it carries
    "Pelvis": (180, 180, 180), "Lumbar1": (14, 6, 5), "Lumbar2": (9, 4, 3), "Lumbar3": (9, 4, 3), "Lumbar4": (9, 4, 3), "Lumbar5": (9, 4, 3), "Lumbar6": (9, 4, 3),
    "Thoracic5": (8, 8, 10), "Thoracic4": (6, 6, 8), "Thoracic3": (6, 6, 9), "Thoracic2": (6, 6, 9), "Thoracic1": (8, 8, 9),
    "Neck4": (25, 18, 12), "Neck3": (16, 12, 10), "Neck2": (25, 18, 12), "Neck1": (30, 60, 20), "Head": (40, 15, 25), "Jaw": (40, 3, 3),
}
def _sag(v): return math.atan2(v[1], v[2])   # direction angle in the side (y-z) plane
def inner_angle(n, th, hyper=False):
    """joint angle at this bone's pivot, in the side plane, between the parent segment (pointing away from the
    joint) and this bone after local x = th. < 180 = flexed (towards the side it is bent at rest), > 180 = hyperextended."""
    par = [b for b in bones if b[0] == n][0][1]
    P1 = np.array(NEW[n]); C1 = np.array(TIPN[n])
    P0 = np.array(NEW["Pelvis"]) if n.startswith("Femur") else np.array(NEW[par])   # hip: ilium direction
    a = P0 - P1; d = C1 - P1; c, s_ = math.cos(math.radians(th)), math.sin(math.radians(th))
    d = np.array([d[0], c * d[1] - s_ * d[2], s_ * d[1] + c * d[2]])
    sg = math.degrees(_sag(d) - _sag(a)) % 360.0
    d0 = C1 - P1; rest = math.degrees(_sag(d0) - _sag(a)) % 360.0
    out = sg if rest <= 180 else 360.0 - sg
    return 360.0 - out if hyper else out
JOINTS = {}
for b in bones:
    n = b[0]; base = n[:-1] if n[-1] in "LR" and n[:-1] in ROM else n
    if base in ROM:
        typ, amin, amax, lat, tw, hyp = ROM[base]
        ths = np.arange(-179, 180, 0.5); ok = np.array([amin <= inner_angle(n, t, hyp) <= amax for t in ths])
        i0 = int(np.argmin(np.abs(ths)))
        if not ok[i0]: print("note: %s rest angle %.0f outside ROM" % (n, inner_angle(n, 0, hyp))); ok[i0] = True
        lo = i0
        while lo > 0 and ok[lo - 1]: lo -= 1
        hi = i0
        while hi < len(ths) - 1 and ok[hi + 1]: hi += 1
        JOINTS[n] = dict(type=typ, rest_angle=round(inner_angle(n, 0, hyp), 1), min=[float(ths[lo]), -lat, -tw], max=[float(ths[hi]), lat, tw])
    elif n in SPINE_ROM:
        p_, y_, r_ = SPINE_ROM[n]; JOINTS[n] = dict(type="spine" if n.startswith(("Lumbar", "Thoracic", "Neck")) else "ball", min=[-p_, -y_, -r_], max=[p_, y_, r_])
    elif n.startswith("Tail"): JOINTS[n] = dict(type="ball", min=[-40, -40, -15], max=[40, 40, 15])
    elif n.startswith("Scapula"): JOINTS[n] = dict(type="slide", min=[-30, -8, -8], max=[30, 8, 8])
    elif n.startswith("ForearmTwist"): JOINTS[n] = dict(type="twist", min=[-2, -2, -50], max=[2, 2, 50])
    elif n.startswith("Ear"): JOINTS[n] = dict(type="ball", min=[-60, -60, -45], max=[60, 60, 45])
    else: JOINTS[n] = dict(type="ball", min=[-30, -30, -30], max=[30, 30, 30])

out = dict(
    note="Generated by tools/skeleton.py. Metres; cat faces +Z.",
    bones=[dict(name=b[0], parent=b[1], pos=b[2], tip=b[3]) for b in bones],
    prims=prims,
    ears=EARS, eyes=dict(L=EYES["L"], R=EYES["R"], radius=EYE_R),
    old_bones=OLD_BONES, retarget=RETARGET, joints=JOINTS,
    joint_list=[dict(bone=k, type=v["type"], min=v["min"], max=v["max"]) for k, v in JOINTS.items()],
)
path = os.path.join(os.path.dirname(__file__), "..", "Assets", "Sniper", "Data", "skeleton.json")
with open(path, "w") as f: json.dump(out, f, indent=1)
print(len(bones), "bones,", len(prims), "prims ->", os.path.normpath(path))
