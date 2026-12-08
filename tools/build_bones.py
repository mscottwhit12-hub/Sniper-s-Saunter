"""Sniper's skeleton mesh for the in-game skeleton view: the reference cat skeleton (tools/ref, "Feline Skeleton Dec"
by westerly, CC-BY-4.0) placed in Sniper's rest pose, every bone riding rigidly on its rig bone.
Writes Assets/Sniper/Data/SniperBones.bytes (same SNPR format as SniperMesh.bytes) and reports where bones poke
through the fur.   Run after skeleton.py:  python3 tools/build_bones.py
"""
import os, sys, json, math, struct, importlib.util
import numpy as np
from sniperlib import load_skeleton, sdf_field, DATA, REF_CAT
sk, names, idx, parent, pos_new, tip_new = load_skeleton()
# the reference bones are placed in skeleton.py's rest space; with the Tripo body the rest skeleton was then resized
TR = sk.get("tripo")
pos, tip = (np.array(TR["pos0"]), np.array(TR["tip0"])) if TR else (pos_new, tip_new)
spec = importlib.util.spec_from_file_location("skel", os.path.join(os.path.dirname(__file__), "skeleton.py"))
HERE = os.path.dirname(__file__)
R = np.load(os.path.join(HERE, "ref", "feline_ref.npz")); J = json.load(open(os.path.join(HERE, "ref", "feline_joints.json")))
rv, rf, comp, labels = R["v"].astype(float), R["f"], R["comp"].astype(int), R["labels"]
# same mapping as skeleton.py
RS, RDZ, SKULL_TILT = 0.14, 0.008, 27.0
RGY = J["ground_y"] - 0.006 / RS
def RM(P): P = np.atleast_2d(P); return np.stack([-P[:, 0] * RS, (P[:, 1] - RGY) * RS, P[:, 2] * RS + RDZ], 1)
occ = RM(J["occiput"])[0]
def skull_pose(Q):
    a = math.radians(SKULL_TILT); d = Q - occ
    return occ + np.stack([d[:, 0], d[:, 1] * math.cos(a) + d[:, 2] * math.sin(a), -d[:, 1] * math.sin(a) + d[:, 2] * math.cos(a)], 1)
V = RM(rv); lab = labels[comp]
hm = np.isin(lab, ["Head", "Jaw"]); V[hm] = skull_pose(V[hm])
# tail: lay each caudal vertebra along Sniper's straight rest tail, in order, at its real length
tb = pos[idx["Tail01"]]; tdir = tip[idx["Tail01"]] - tb; seg = np.linalg.norm(tdir); tdir /= seg
cd = [RM(J["Cd%d" % i])[0] for i in range(17)] + [RM(J["tail_end"])[0]]
def rot_to(u, v):
    u = u / np.linalg.norm(u); v = v / np.linalg.norm(v); c = np.cross(u, v); s = np.linalg.norm(c); d = u @ v
    if s < 1e-9: return np.eye(3)
    k = c / s; K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]]); return np.eye(3) + s * K + (1 - d) * K @ K
bone_of = np.zeros(len(V), int); arc = 0.0
for k in range(17):
    m = lab == "Caudal%02d" % k
    a, b = cd[k], cd[k + 1]; L = np.linalg.norm(b - a)
    Rk = rot_to(b - a, tdir); start = tb + tdir * arc
    V[m] = start + (V[m] - a) @ Rk.T
    t = min(int((arc + L / 2) / seg), 13); bone_of[m] = idx["Tail%02d" % (t + 1)]; arc += L
# rig bone per reference bone
thor = ["Thoracic%d" % i for i in range(1, 6)]
for name in np.unique(lab):
    m = lab == name
    if name.startswith("Caudal"): continue
    n = name.split(":")[-1]
    if n == "Sternum":   # ribcage cartilage + sternum: thoracic bone nearest along z, per part
        for c in np.unique(comp[m]):
            mm = m & (comp == c); z = V[mm, 2].mean()
            bone_of[mm] = idx[min(thor, key=lambda t: abs((pos[idx[t]][2] + tip[idx[t]][2]) / 2 - z))]
        continue
    bone_of[m] = idx[n]
np.savez_compressed(os.path.join(HERE, "ref", "bones_rest0.npz"), v=V.astype(np.float32), bone=bone_of.astype(np.int16))  # for fit_tripo.py
if TR:   # carry every reference bone with its rig bone into the resized rest skeleton
    S = np.array(TR["S"])
    V = pos_new[bone_of] + np.einsum("nij,nj->ni", S[bone_of], V - pos[bone_of])
    V[:, 1] += 0   # (dy already in pos_new)
# poke-through report: bone surface outside the body
if TR:
    import igl
    B = np.load(os.path.join(REF_CAT, "tripo_rest.npz"))
    F = igl.signed_distance(V, B["V"], B["F"].astype(np.int64), sign_type=igl.SIGNED_DISTANCE_TYPE_WINDING_NUMBER)[0]
else:
    F = sdf_field(sk["prims"], V)
out = F > -0.0015
print("bone verts outside or within 1.5 mm of the fur: %.1f%%" % (100 * out.mean()))
worst = {}
for b in np.unique(bone_of[out]): worst[names[b]] = round(float(F[out & (bone_of == b)].max() * 1000), 1)
print("worst poke (mm) per bone:", dict(sorted(worst.items(), key=lambda kv: -kv[1])[:25]))
np.save("/tmp/bone_poke.npy", np.c_[V, F, bone_of])
# lighter download: decimate each rig bone's part on its own (labels stay exact), BONES_KEEP of the triangles
KEEP = float(os.environ.get("BONES_KEEP", .45))
if KEEP < 1:
    import pymeshlab as ml
    NV, NF, NB_ = [], [], []
    for b in np.unique(bone_of):
        vm = bone_of == b; fm = vm[rf].all(1)
        if not fm.any(): continue
        remap = -np.ones(len(V), int); remap[vm] = np.arange(vm.sum())
        ms = ml.MeshSet(); ms.add_mesh(ml.Mesh(vertex_matrix=V[vm], face_matrix=remap[rf[fm]]))
        tgt = max(12, int(fm.sum() * KEEP))
        if tgt < fm.sum():
            ms.meshing_decimation_quadric_edge_collapse(targetfacenum=tgt, preservetopology=True, preservenormal=True, qualitythr=.3)
        mm = ms.current_mesh(); off = sum(len(x) for x in NV)
        NV.append(mm.vertex_matrix()); NF.append(mm.face_matrix() + off); NB_.append(np.full(len(mm.vertex_matrix()), b))
    V = np.concatenate(NV); rf = np.concatenate(NF); bone_of = np.concatenate(NB_)
# write (each vertex weight 1 on its bone)
IVORY = np.array([.90, .86, .77])
shade = np.clip(0.80 + 0.25 * (V[:, 1] / 0.3), 0.8, 1.05)
col = IVORY[None, :] * shade[:, None]
path = os.path.join(DATA, "SniperBones.bytes")
with open(path, "wb") as fo:
    fo.write(b"SNPR"); fo.write(struct.pack("<ii", 2, len(names)))
    for i, nm in enumerate(names):
        e = nm.encode(); fo.write(struct.pack("<B", len(e))); fo.write(e)
        fo.write(struct.pack("<i", int(parent[i]))); fo.write(struct.pack("<fff", *pos_new[i])); fo.write(struct.pack("<fff", *tip_new[i]))
    fo.write(struct.pack("<i", len(V))); fo.write(V.astype("<f4").tobytes())
    fo.write((np.c_[np.clip(col, 0, 1), np.ones(len(V))] * 255 + .5).astype("u1").tobytes())
    fo.write(np.c_[bone_of, np.zeros((len(V), 3), int)].astype("u1").tobytes())
    fo.write(np.c_[np.ones(len(V)), np.zeros((len(V), 3))].astype("<f4").tobytes())
    tri = rf[:, [0, 2, 1]]    # mirrored x flips the winding back
    fo.write(struct.pack("<i", tri.size)); fo.write(tri.astype("<i4").tobytes())
print("bones mesh: verts", len(V), "tris", len(rf), "->", path, os.path.getsize(path), "bytes")
