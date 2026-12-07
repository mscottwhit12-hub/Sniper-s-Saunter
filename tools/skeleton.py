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

out = dict(
    note="Generated by tools/skeleton.py. Metres; cat faces +Z.",
    bones=[dict(name=b[0], parent=b[1], pos=b[2], tip=b[3]) for b in bones],
    prims=prims,
    ears={sd: dict(inner=S(s, .020, .316, .214), outer=S(s, .053, .297, .208), back=S(s, .038, .309, .190), mid=S(s, .046, .328, .204),
                   apex=S(s, .054, .348, .201), cup=S(s, .040, .318, .206)) for s, sd in ((-1, "L"), (1, "R"))},
    eyes=dict(L=S(-1, 0.021, 0.290, 0.247), R=S(1, 0.021, 0.290, 0.247), radius=0.0085),
)
path = os.path.join(os.path.dirname(__file__), "..", "Assets", "Sniper", "Data", "skeleton.json")
with open(path, "w") as f: json.dump(out, f, indent=1)
print(len(bones), "bones,", len(prims), "prims ->", os.path.normpath(path))
