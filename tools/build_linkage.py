"""Simplified linkage skeleton for the skeleton view (X) of a cat that does not use the real bone meshes (the Poly by
Google cat): the same 61 rig bones, links and joints, drawn as a mechanism. Each bone is a straight rod from its joint
to its tip; each joint shows how it moves: a pin across the limb for a hinge (elbow, wrist, stifle, hock, toes),
a ball for a ball joint (shoulder, hip, neck, tail base, head), a small disc stack for the spine joints, a short
sleeve for the twist and slide joints (forearm twist, shoulder-blade glide). Every vertex rides rigidly on its bone,
so it moves exactly like the rig. Writes <DATA>/SniperBones.bytes (SNPR v2, same as build_bones.py).
  SNIPER_CAT=poly python3 tools/build_linkage.py
"""
import os, struct
import numpy as np, trimesh
from sniperlib import load_skeleton, DATA
sk, names, idx, parent, pos, tip = load_skeleton()
JT = {n: j["type"] for n, j in sk.get("joints", {}).items()}
ROD = np.array([.80, .82, .86]); PIN = np.array([.95, .55, .18]); BALL = np.array([.93, .38, .22]); SPINE = np.array([.40, .62, .90])
NV, NF, NB_, NC = [], [], [], []
def add(m, b, col):
    NF.append(np.asarray(m.faces) + sum(len(v) for v in NV)); NV.append(np.asarray(m.vertices, float))
    NB_.append(np.full(len(m.vertices), b)); NC.append(np.tile(col, (len(m.vertices), 1)))
def rod(a, b, r, bone, col, sections=6):
    d = b - a; L = np.linalg.norm(d)
    if L < 1e-4: return
    m = trimesh.creation.cylinder(radius=r, height=L, sections=sections)
    T = trimesh.geometry.align_vectors([0, 0, 1], d / L); T[:3, 3] = (a + b) / 2; m.apply_transform(T); add(m, bone, col)
def ball(c, r, bone, col):
    m = trimesh.creation.icosphere(subdivisions=1, radius=r); m.apply_translation(c); add(m, bone, col)
def pin(c, axis, r, L, bone, col):
    m = trimesh.creation.cylinder(radius=r, height=L, sections=8)
    T = trimesh.geometry.align_vectors([0, 0, 1], axis); T[:3, 3] = c; m.apply_transform(T); add(m, bone, col)

for i, n in enumerate(names):
    a, b = pos[i], tip[i]; L = np.linalg.norm(b - a)
    r = .0022 if n.startswith(("Tail", "Ear", "Toes", "Carpal", "Hock", "Paw")) or (n[0] == "t" and n[1:].isdigit()) else .0032
    if n == "Root": continue                # skeleton 2's ground bone: nothing to draw
    if parent[i] >= 0 and names[parent[i]] == "Head" and not n.startswith(("Jaw", "Ear")):
        rod(a, b, .0010, i, ROD); ball(a, .0020, i, BALL); continue   # face rig: small markers on the skull
    if n in ("Head",): r = .005
    rod(a, b, r, i, ROD)
    t = JT.get(n, "ball")
    FL, FR = ("FemurL", "FemurR") if "FemurL" in idx else ("Femur_L", "Femur_R")
    SL, SR = ("ScapulaL", "ScapulaR") if "ScapulaL" in idx else ("Scapula_L", "Scapula_R")
    if n in ("Pelvis", "Hips"):             # hip bar: the pelvis link joins both hip joints
        rod(pos[idx[FL]], pos[idx[FR]], .0035, i, ROD)
    if i == parent[idx[SL]]:                # shoulder bar between the two shoulder blades, on their spine bone
        rod(pos[idx[SL]], pos[idx[SR]], .003, i, ROD)
    if t == "hinge": pin(a, [1, 0, 0], .0042, .016, i, PIN)                       # pin across the limb
    elif t == "spine": ball(a, .0045, i, SPINE)
    elif t in ("twist", "slide"): rod(a - .006 * (b - a) / max(L, 1e-6), a + .006 * (b - a) / max(L, 1e-6), .0048, i, PIN)
    else: ball(a, .0052 if not (n.startswith(("Tail", "Ear", "Eye")) or (n[0] == "t" and n[1:].isdigit())) else .0036, i, BALL)
    p = parent[i]                           # link from the parent's joint when this bone does not start at its tip
    if p >= 0 and names[p] != "Root" and not n.startswith(("Femur", "Scapula")) and np.linalg.norm(a - tip[p]) > .003 and np.linalg.norm(a - pos[p]) > .003:
        rod(pos[p], a, .0018, p, ROD * .9)
    if n == "Head":                         # skull block so the head reads as a head
        m = trimesh.creation.box(extents=[.034, .03, .05]); m.apply_translation((a + b) / 2 + [0, .006, 0]); add(m, i, ROD * .92)
V = np.concatenate(NV); F = np.concatenate(NF); bone_of = np.concatenate(NB_); col = np.concatenate(NC)
# flat faces: unweld so each facet gets its own normal
V = V[F].reshape(-1, 3); col = col[F].reshape(-1, 3); bone_of = bone_of[F].reshape(-1); F = np.arange(len(V)).reshape(-1, 3)
path = os.path.join(DATA, "SniperBones.bytes")
with open(path, "wb") as fo:
    fo.write(b"SNPR"); fo.write(struct.pack("<ii", 2, len(names)))
    for i, nm in enumerate(names):
        e = nm.encode(); fo.write(struct.pack("<B", len(e))); fo.write(e)
        fo.write(struct.pack("<i", int(parent[i]))); fo.write(struct.pack("<fff", *pos[i])); fo.write(struct.pack("<fff", *tip[i]))
    fo.write(struct.pack("<i", len(V))); fo.write(V.astype("<f4").tobytes())
    fo.write((np.c_[np.clip(col, 0, 1), np.ones(len(V))] * 255 + .5).astype("u1").tobytes())
    fo.write(np.c_[bone_of, np.zeros((len(V), 3), int)].astype("u1").tobytes())
    fo.write(np.c_[np.ones(len(V)), np.zeros((len(V), 3))].astype("<f4").tobytes())
    fo.write(struct.pack("<i", F.size)); fo.write(F.astype("<i4").tobytes())
print("linkage mesh: verts", len(V), "tris", len(F), "->", path, os.path.getsize(path), "bytes")
