"""Import the reference cat skeleton (.glb) -> tools/ref/feline_ref.npz (+ feline_joints.json).
Reference: "Feline Skeleton Dec" by westerly, https://sketchfab.com/3d-models/feline-skeleton-dec-a5d0bb8f55dc4f49b103cd20d65e0b17
(CC-BY-4.0). The .glb itself is not committed; this script reduces it to what the rig and the skeleton view need:
every separate bone (connected part), decimated, labelled with the rig bone it rides on, plus measured joint centres.
   pip install trimesh scipy fast-simplification
   python3 tools/import_skeleton.py feline_skeleton_dec.glb
glb coordinates: +Y up, +Z forward (head), +X = the cat's left.
"""
import sys, os, json
import numpy as np, trimesh, fast_simplification as fsimp
from scipy.spatial import cKDTree

REF = os.path.join(os.path.dirname(__file__), "ref")
sc = trimesh.load(sys.argv[1], force="scene")
m = trimesh.util.concatenate(sc.dump())
m.merge_vertices(merge_tex=True, merge_norm=True, digits_vertex=5)      # Sketchfab splits verts at UV seams
comps = sorted(m.split(only_watertight=False), key=lambda c: -len(c.faces))
V = [c.vertices.astype(float) for c in comps]; F = [c.faces for c in comps]
N = len(V); cen = np.array([v.mean(0) for v in V]); ext = np.array([np.ptp(v, 0) for v in V])
print(N, "bones")

def by_order(cond, key):
    ids = [i for i in range(N) if cond(i)]; return sorted(ids, key=key)
# axial skeleton along the midline, ordered head -> tail
mid = by_order(lambda i: abs(cen[i, 0]) < 0.003 and len(F[i]) > 1000 and cen[i, 1] > 0.3, lambda i: -cen[i, 2])
skull, jaw = mid[0], mid[1]
rest = [i for i in mid[2:]]
# vertebrae: cervical 7, thoracic 13, lumbar 7, sacrum, then os coxae (pelvis, the widest) and caudals
pelvis = max(rest, key=lambda i: ext[i, 0] * ext[i, 2])
chain = [i for i in rest if i != pelvis and cen[i, 2] > cen[pelvis, 2] - 0.2 or (i != pelvis and cen[i, 1] > 0.5)]
chain = sorted([i for i in rest if i != pelvis], key=lambda i: -cen[i, 2])
cerv, thor, lumb = chain[0:7], chain[7:20], chain[20:27]; sacrum = chain[27]
caud = sorted([i for i in range(N) if abs(cen[i, 0]) < 0.003 and cen[i, 2] < cen[sacrum, 2] - 0.05 and i not in (pelvis, sacrum)],
              key=lambda i: -cen[i, 2] + (0 if cen[i, 1] > 0.6 else 0))
# order the tail by walking from the sacrum along nearest neighbours
tail = []; cur = sacrum; left = set(caud)
while left:
    nxt = min(left, key=lambda i: np.linalg.norm(cen[i] - cen[cur])); tail.append(nxt); left.discard(nxt); cur = nxt
stern = sorted([i for i in range(N) if abs(cen[i, 0]) < 0.003 and cen[i, 1] < 0.3 and 0.3 < cen[i, 2] < 1.2], key=lambda i: -cen[i, 2])
lab = [None] * N
for i, c in enumerate(cerv): lab[c] = ["Neck1", "Neck1", "Neck2", "Neck2", "Neck3", "Neck4", "Neck4"][i]
TH = ["Thoracic1"] * 3 + ["Thoracic2"] * 3 + ["Thoracic3"] * 3 + ["Thoracic4"] * 2 + ["Thoracic5"] * 2
for i, c in enumerate(thor): lab[c] = TH[i]
for i, c in enumerate(lumb): lab[c] = ["Lumbar1", "Lumbar1", "Lumbar2", "Lumbar3", "Lumbar4", "Lumbar5", "Lumbar6"][i]
for i, c in enumerate(tail): lab[c] = "Caudal%02d" % i
lab[pelvis] = lab[sacrum] = "Pelvis"; lab[skull] = "Head"; lab[jaw] = "Jaw"
for c in stern: lab[c] = "Sternum"
# limbs: the big paired bones, by position
def pair(cond):
    ids = [i for i in range(N) if lab[i] is None and cond(i)]
    return max([i for i in ids if cen[i, 0] > 0], key=lambda i: len(F[i])), max([i for i in ids if cen[i, 0] < 0], key=lambda i: len(F[i]))
groups = {}
groups["Scapula"] = pair(lambda i: cen[i, 2] > 0.6 and cen[i, 1] > 0.45 and ext[i, 1] > 0.3)
groups["Humerus"] = pair(lambda i: cen[i, 2] > 0.6 and -0.3 < cen[i, 1] < 0.4 and ext[i, 1] > 0.5)
groups["Ulna"] = pair(lambda i: cen[i, 2] > 0.6 and cen[i, 1] < -0.2 and ext[i, 1] > 0.75)
groups["Radius"] = pair(lambda i: cen[i, 2] > 0.6 and cen[i, 1] < -0.2 and 0.5 < ext[i, 1] < 0.75)
groups["Femur"] = pair(lambda i: cen[i, 2] < -0.4 and cen[i, 1] > 0.0 and ext[i, 1] > 0.5)
groups["Tibia"] = pair(lambda i: cen[i, 2] < -0.4 and cen[i, 1] < 0.0 and ext[i, 1] > 0.5 and ext[i, 0] > 0.12)
groups["Fibula"] = pair(lambda i: cen[i, 2] < -0.4 and cen[i, 1] < 0.0 and ext[i, 1] > 0.4 and ext[i, 0] < 0.12)
groups["Patella"] = pair(lambda i: -0.8 < cen[i, 2] < -0.4 and -0.15 < cen[i, 1] < 0.15 and len(F[i]) < 2000)
rig = dict(Scapula="Scapula", Humerus="Humerus", Ulna="Forearm", Radius="Forearm", Femur="Femur", Tibia="Tibia", Fibula="Tibia", Patella="Femur")
for g, (l, r) in groups.items(): lab[l] = rig[g] + "L"; lab[r] = rig[g] + "R"
T0, T3 = cKDTree(V[skull]), cKDTree(V[jaw])
for i in range(N):
    if lab[i] is not None: continue
    x, y, z = cen[i]; s = "L" if x > 0 else "R"
    if z > 1.5 and y > 0.2:
        lab[i] = "Jaw" if T3.query(V[i])[0].min() < T0.query(V[i])[0].min() else "Head"
    elif y < -0.7 and z > 0.4:
        lab[i] = ("Carpal" if y > -0.875 else "Metacarpal" if ext[i, 1] > 0.1 or -0.96 < y < -0.9 else "ToesF") + s
    elif y < -0.45 and z < -0.4:
        lab[i] = ("Hock" if y > -0.75 else "Metatarsal" if ext[i, 1] > 0.15 else "ToesH") + s
    else:   # ribs and costal cartilage ride with the nearest thoracic vertebra (or the sternum)
        best = min(thor + stern, key=lambda t: cKDTree(V[t]).query(V[i])[0].min())
        lab[i] = "Rib:" + lab[best]
assert None not in lab

def joint(a, b, extra=0.012):
    va = np.vstack([V[i] for i in a]); vb = np.vstack([V[i] for i in b])
    da = cKDTree(vb).query(va)[0]; db = cKDTree(va).query(vb)[0]; mm = min(da.min(), db.min())
    return ((va[da < mm + extra].mean(0) + vb[db < mm + extra].mean(0)) / 2).tolist()
def L_(name): return [i for i in range(N) if lab[i] == name]
J = {}
J["shoulder"] = joint(L_("ScapulaL"), L_("HumerusL")); J["elbow"] = joint(L_("HumerusL"), L_("ForearmL"))
J["wrist"] = joint(L_("ForearmL"), L_("CarpalL")); J["carpmeta"] = joint(L_("CarpalL"), L_("MetacarpalL"))
J["mcp"] = joint(L_("MetacarpalL"), L_("ToesFL"), 0.02)
J["hip"] = joint([pelvis], [groups["Femur"][0]]); J["stifle"] = joint([groups["Femur"][0]], [groups["Tibia"][0]])
J["hock"] = joint(L_("TibiaL"), L_("HockL")); J["tarsmeta"] = joint(L_("HockL"), L_("MetatarsalL")); J["mtp"] = joint(L_("MetatarsalL"), L_("ToesHL"), 0.02)
J["occiput"] = joint([skull], [cerv[0]]); J["tmj"] = joint([skull], [jaw])
spine = cerv + thor + lumb + [sacrum]
vn = ["C%d" % i for i in range(1, 8)] + ["T%d" % i for i in range(1, 14)] + ["L%d" % i for i in range(1, 8)] + ["S"]
for i in range(len(spine) - 1): J[vn[i] + "/" + vn[i + 1]] = joint([spine[i]], [spine[i + 1]])
tl = [sacrum] + tail
for i in range(len(tl) - 1): J["Cd%d" % i] = joint([tl[i]], [tl[i + 1]])
sv = V[skull]; J["nose"] = sv[np.argmax(sv[:, 2])].tolist(); jv = V[jaw]; J["chin"] = jv[np.argmax(jv[:, 2])].tolist()
scv = V[groups["Scapula"][0]]; J["scapula_top"] = scv[scv[:, 1] > np.percentile(scv[:, 1], 85)].mean(0).tolist()
tf = np.vstack([V[i] for i in L_("ToesFL")]); J["toeF"] = tf[np.argmax(tf[:, 2])].tolist()
th = np.vstack([V[i] for i in L_("ToesHL")]); J["toeH"] = th[np.argmax(th[:, 2])].tolist()
J["ground_y"] = float(min(v[:, 1].min() for v in V))
J["tail_end"] = V[tail[-1]][np.argmin(V[tail[-1]][:, 1])].tolist()

# decimate every bone for the web (keeps them separate)
vs, fs, cid = [], [], []; off = 0
for i in range(N):
    v, f = V[i], F[i]
    if len(f) > 400: v, f = fsimp.simplify(v, f, target_reduction=1 - max(0.04, min(0.5, 160.0 / len(f) + 0.06)))
    vs.append(v.astype(np.float32)); fs.append(f + off); cid.append(np.full(len(v), i)); off += len(v)
np.savez_compressed(os.path.join(REF, "feline_ref.npz"), v=np.vstack(vs), f=np.vstack(fs).astype(np.int32), comp=np.concatenate(cid).astype(np.int16),
                    labels=np.array(lab))
json.dump({k: ([round(float(x), 5) for x in v] if isinstance(v, list) else v) for k, v in J.items()}, open(os.path.join(REF, "feline_joints.json"), "w"), indent=0)
from collections import Counter
print(Counter(l.split(":")[0] if l.startswith("Rib") else l for l in lab).most_common())
print("tris", sum(len(f) for f in fs))
