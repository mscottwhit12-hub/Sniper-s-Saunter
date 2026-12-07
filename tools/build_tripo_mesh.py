"""Sniper's body from the Tripo model, skinned to the fitted skeleton (run after fit_tripo.py).

Skin weights: Robust-Skin-Weights-Transfer style. Each Tripo vertex takes the weights of the closest point on the
fitted fur body when that point is close (< 12 mm) and faces the same way (< 50 deg); the rest (whisker tufts,
belly fringe, thick ear shells...) are inpainted by solving a harmonic (Laplace) system over the Tripo surface,
then the field is lightly smoothed. Top 4 bones per vertex.
Rest pose: the Tripo mesh is un-posed through the inverse of its own blended bone transforms, so skinning it with
the fitted Tripo pose gives back the exact Tripo shape; the rig rest is Sniper's straight-legged rest skeleton,
resized to Tripo's proportions.
Writes Assets/Sniper/Data/SniperMesh.bytes (SNPR v3: + per-vertex normals and UVs) and updates skeleton.json
(bones pos/tip; sk["tripo"] keeps the pre-fit skeleton and the per-bone rest scale for build_bones.py).
"""
import os, json, math, struct
import numpy as np
import scipy.sparse as sp
from scipy.sparse.linalg import spsolve
import igl
from PIL import Image
import sniperlib as sl
HERE = os.path.dirname(os.path.abspath(__file__))
SKP = os.path.join(sl.DATA, "skeleton.json")
sk, names, idx, parent, _, _ = sl.load_skeleton(); NB = len(names)
fit = np.load(os.path.join(HERE, "ref", "tripo_fit.npz"))
Rw, Pw, S, pos0, tip0 = fit["Rw"], fit["Pw"], fit["S"], fit["pos0"], fit["tip0"]
npos, ntip = fit["pos"].copy(), fit["tip"].copy()
fur = sl.load_mesh(os.path.join(HERE, "ref", "fur_mesh.bytes"))
FPV = fit["fur_posed"]; FF = fur["f"]
T = np.load(os.path.join(HERE, "ref", "tripo_cat.npz"))
TV = T["v"].astype(float); TF = T["f"]; UV = T["uv"].astype(float); pid = T["pid"]
NP = pid.max() + 1
P = np.zeros((NP, 3)); P[pid] = TV; Fm = pid[TF]

# rest skeleton stands where the old one did, hind toes at the old hind toe height (the hind legs are the short ones:
# the walk's hind reach decides how low the hips ride; the front legs just flex a little more)
HW = float(os.environ.get("HIND_W", .5))
fr_, hi_ = [idx["ToesFL"], idx["ToesFR"]], [idx["ToesHL"], idx["ToesHR"]]
dy = (1 - HW) * (tip0[fr_, 1].mean() - ntip[fr_, 1].mean()) + HW * (tip0[hi_, 1].mean() - ntip[hi_, 1].mean())
npos[:, 1] += dy; ntip[:, 1] += dy

# ---------------------------------------------------------------- weights
Wf = np.zeros((len(FPV), NB))
for k in range(4): np.add.at(Wf, (np.arange(len(FPV)), fur["bi"][:, k]), fur["bw"][:, k])
d2, fi, cp = igl.point_mesh_squared_distance(P, FPV, FF.astype(np.int64))
A, B, C = FPV[FF[fi, 0]], FPV[FF[fi, 1]], FPV[FF[fi, 2]]
bc = igl.barycentric_coordinates(cp, A, B, C) if hasattr(igl, "barycentric_coordinates") else igl.barycentric_coordinates_tri(cp, A, B, C)
bc = np.clip(bc, 0, 1); bc /= bc.sum(1, keepdims=True)
W = (bc[:, :, None] * Wf[FF[fi]]).sum(1)
def vnormals(V, F):
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); vn = np.zeros_like(V)
    for k in range(3): np.add.at(vn, F[:, k], n)
    return vn / (np.linalg.norm(vn, axis=1, keepdims=True) + 1e-12)
PN = vnormals(P, Fm)
fn = np.cross(B - A, C - A); fn /= np.linalg.norm(fn, axis=1, keepdims=True) + 1e-12
ok = (np.sqrt(d2) < .012) & ((PN * fn).sum(1) > math.cos(math.radians(50)))
print("weights matched %.1f%%, inpainted %d verts" % (100 * ok.mean(), (~ok).sum()))
# uniform graph Laplacian (robust on Tripo's non-manifold bits)
E = np.concatenate([Fm[:, [0, 1]], Fm[:, [1, 2]], Fm[:, [2, 0]]]); E = np.concatenate([E, E[:, ::-1]])
Adj = sp.coo_matrix((np.ones(len(E)), (E[:, 0], E[:, 1])), shape=(NP, NP)).tocsr(); Adj.data[:] = 1
deg = np.asarray(Adj.sum(1)).ravel(); L = sp.diags(deg) - Adj
u = np.where(~ok)[0]; kn = np.where(ok)[0]
if len(u):
    Luu = L[u][:, u].tocsc(); Luk = L[u][:, kn]
    W[u] = np.column_stack([spsolve(Luu, -Luk @ W[kn, j]) if W[kn, j].any() else np.zeros(len(u)) for j in range(NB)])
Dinv = sp.diags(1 / np.maximum(deg, 1))
for _ in range(3): W = .5 * W + .5 * (Dinv @ Adj @ W)
W = np.maximum(W, 0)
order = np.argsort(-W, axis=1)[:, :4]
w4 = np.take_along_axis(W, order, 1); w4 /= np.maximum(w4.sum(1, keepdims=True), 1e-9)
print("vertices whose 4 strongest bones carry < 90%% of the weight: %d" % (np.take_along_axis(W, order, 1).sum(1) / np.maximum(W.sum(1), 1e-9) < .9).sum())

# ---------------------------------------------------------------- un-pose to the rest skeleton
# posed = sum w_b (Rw_b (rest - npos_b) + Pw_b)   =>   rest = M^-1 (posed - t),  M = sum w_b Rw_b,  t = sum w_b (Pw_b - Rw_b npos_b)
Pw_ = Pw.copy()
M = np.zeros((NP, 3, 3)); t = np.zeros((NP, 3))
for k in range(4):
    b = order[:, k]; w = w4[:, k]
    M += w[:, None, None] * Rw[b]
    t += w[:, None] * (Pw_[b] - np.einsum("nij,nj->ni", Rw[b], npos[b]))
R0 = np.linalg.solve(M, (P - t)[:, :, None])[:, :, 0]
cond = np.linalg.cond(M); print("unpose: worst blend-matrix condition %.2f" % cond.max())
# check: skinning the rest mesh with the fitted pose returns the Tripo mesh
back = np.zeros_like(R0)
for k in range(4):
    b = order[:, k]; back += w4[:, k:k + 1] * (np.einsum("nij,nj->ni", Rw[b], R0 - npos[b]) + Pw_[b])
print("re-pose error max %.4f mm" % (np.abs(back - P).max() * 1000))

# ---------------------------------------------------------------- vertex arrays (UV-split)
V = R0[pid]; N = vnormals(R0, Fm)[pid]
img = np.asarray(Image.open(os.path.join(sl.DATA, "SniperTex.jpg")).convert("RGB")) / 255.
H, Wd = img.shape[:2]
col = img[np.clip(((1 - UV[:, 1]) * H).astype(int), 0, H - 1), np.clip((UV[:, 0] * Wd).astype(int), 0, Wd - 1)]
BI = order[pid]; BW = w4[pid]
# Unity is left-handed with the same coordinates; keep Tripo's winding if outward normals agree with Unity's (cw front)
tri = TF.copy()
with open(sl.MESH_PATH, "wb") as fo:
    fo.write(b"SNPR"); fo.write(struct.pack("<ii", 3, NB))
    for i, nm in enumerate(names):
        e = nm.encode(); fo.write(struct.pack("<B", len(e))); fo.write(e)
        fo.write(struct.pack("<i", int(parent[i]))); fo.write(struct.pack("<fff", *npos[i])); fo.write(struct.pack("<fff", *ntip[i]))
    fo.write(struct.pack("<i", len(V))); fo.write(V.astype("<f4").tobytes())
    rgba = np.concatenate([np.clip(col, 0, 1), np.ones((len(V), 1))], 1)
    fo.write((rgba * 255 + .5).astype("u1").tobytes())
    fo.write(BI.astype("u1").tobytes()); fo.write(BW.astype("<f4").tobytes())
    fo.write(struct.pack("<i", tri.size)); fo.write(tri.astype("<i4").tobytes())
    fo.write(N.astype("<f4").tobytes()); fo.write(UV.astype("<f4").tobytes())
print("SniperMesh.bytes: verts", len(V), "tris", len(tri), "bytes", os.path.getsize(sl.MESH_PATH))

# ---------------------------------------------------------------- skeleton.json: new rest + what build_bones needs
for i, b in enumerate(sk["bones"]):
    b["pos"] = [round(float(v), 6) for v in npos[i]]
    b["tip"] = [round(float(v), 6) for v in ntip[i]] if b["tip"] else None
sk["tripo"] = dict(pos0=pos0.round(6).tolist(), tip0=tip0.round(6).tolist(), S=S.round(6).tolist(), dy=float(dy),
                   walk_hip_dy=-0.012, walk_chest_dy=-0.027,   # walk.py: hips/chest lower than rest (tuned to the joint limits)
                   note="rest skeleton resized to the Tripo model by tools/fit_tripo.py; pos0/tip0 = skeleton.py's")
json.dump(sk, open(SKP, "w"), indent=1)
np.savez(os.path.join(HERE, "ref", "tripo_rest.npz"), V=R0, F=Fm, W=W.astype(np.float32))
