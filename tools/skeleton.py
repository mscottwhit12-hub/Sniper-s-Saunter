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
    add("Ear1" + side, "Head", S(s, 0.031, 0.314, 0.207), S(s, 0.039, 0.333, 0.204))
    add("Ear2" + side, "Ear1" + side, S(s, 0.039, 0.333, 0.204), S(s, 0.047, 0.351, 0.202))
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
def E(c, r, bind, torso=False, tau=0.006, k=0.010):
    prims.append(dict(kind="E", a=M(c), r=list(r), bind=bind, torso=torso, tau=tau, k=k))
def C(a, b, r1, r2, bind, tau=0.006, k=0.010):
    # bone points (P, T) are already mapped; explicit coordinates get mapped here (zmap is idempotent only for z >= -0.004)
    prims.append(dict(kind="C", a=list(a), b=list(b), r1=r1, r2=r2, bind=bind, torso=False, tau=tau, k=k))
P = {b[0]: b[2] for b in bones}
T = {b[0]: b[3] for b in bones}
torso_chain = ["Pelvis"] + ["Lumbar%d" % i for i in range(6, 0, -1)] + ["Thoracic%d" % i for i in range(5, 0, -1)] + ["Neck4"]
neck_chain = ["Thoracic1", "Neck4", "Neck3", "Neck2", "Neck1", "Head"]
# Sniper is a solid, well-fed orange tom: slightly fuller trunk than the generic cat
E((0, 0.188, 0.070), (0.064, 0.071, 0.086), torso_chain, True, 0.010)   # chest: wide shoulder block (front video)
E((0, 0.195, -0.040), (0.050, 0.057, 0.084), torso_chain, True, 0.010)   # loin: shorter, waist tucked up
E((0, 0.187, -0.160), (0.057, 0.058, 0.058), torso_chain, True, 0.010)   # croup
E((0, 0.152, -0.100), (0.042, 0.029, 0.052), ["Belly"], True, 0.010)     # small primordial pouch
C((0, 0.188, 0.124), (0, 0.266, 0.184), 0.047, 0.035, neck_chain, 0.009) # neck: thick base flowing out of the shoulders
E((0, 0.292, 0.215), (0.047, 0.040, 0.043), ["Head"])            # round, wide tom head
E((0, 0.278, 0.224), (0.052, 0.030, 0.032), ["Head"])            # full cheeks
E((0, 0.274, 0.253), (0.021, 0.014, 0.017), ["Head"])           # upper muzzle / whisker pads
E((0, 0.259, 0.240), (0.026, 0.011, 0.026), ["Jaw"])            # lower jaw
E((0, 0.257, 0.248), (0.013, 0.010, 0.012), ["Jaw"])            # chin
for s, side in ((-1, "L"), (1, "R")):
    sc, hu, fo, tw, ca, mc, tf = ("Scapula", "Humerus", "Forearm", "ForearmTwist", "Carpal", "Metacarpal", "ToesF")
    sc, hu, fo, tw, ca, mc, tf = [x + side for x in (sc, hu, fo, tw, ca, mc, tf)]
    C(P[sc], P[hu], 0.012, 0.018, [sc])
    C(P[hu], P[fo], 0.018, 0.015, [hu])
    C(P[fo], P[ca], 0.016, 0.011, [fo, tw])
    C(P[ca], P[tf], 0.011, 0.0115, [ca, mc])
    E(S(s, 0.038, 0.012, 0.124), (0.014, 0.011, 0.018), [tf])
    fe, ti, hk, mt, th = [x + side for x in ("Femur", "Tibia", "Hock", "Metatarsal", "ToesH")]
    C(P[fe], P[ti], 0.036, 0.019, [fe])
    E(S(s, 0.045, 0.150, -0.150), (0.026, 0.036, 0.039), [fe])
    C(P[ti], P[hk], 0.018, 0.0095, [ti])
    E(S(s, 0.043, 0.066, -0.203), (0.009, 0.009, 0.009), [hk])
    C(P[hk], P[th], 0.0095, 0.0105, [hk, mt])
    E(S(s, 0.040, 0.012, -0.168), (0.014, 0.011, 0.019), [th])
for i in range(TAILN):
    n = "Tail%02d" % (i + 1)
    r0 = 0.0145 + (0.0080 - 0.0145) * i / TAILN
    r1 = 0.0145 + (0.0080 - 0.0145) * (i + 1) / TAILN
    C(P[n], T[n], r0, 0.0055 if i == TAILN - 1 else r1, [n], 0.005, 0.002)

out = dict(
    note="Generated by tools/skeleton.py. Metres; cat faces +Z.",
    bones=[dict(name=b[0], parent=b[1], pos=b[2], tip=b[3]) for b in bones],
    prims=prims,
    ears=dict(L=dict(inner=S(-1, .015, .318, .214), outer=S(-1, .051, .299, .209), back=S(-1, .033, .312, .191), mid=S(-1, .039, .333, .204), apex=S(-1, .047, .351, .202), cup=S(-1, .035, .321, .206)),
              R=dict(inner=S(1, .015, .318, .214), outer=S(1, .051, .299, .209), back=S(1, .033, .312, .191), mid=S(1, .039, .333, .204), apex=S(1, .047, .351, .202), cup=S(1, .035, .321, .206))),
    eyes=dict(L=S(-1, 0.021, 0.290, 0.247), R=S(1, 0.021, 0.290, 0.247), radius=0.0085),
)
path = os.path.join(os.path.dirname(__file__), "..", "Assets", "Sniper", "Data", "skeleton.json")
with open(path, "w") as f: json.dump(out, f, indent=1)
print(len(bones), "bones,", len(prims), "prims ->", os.path.normpath(path))
