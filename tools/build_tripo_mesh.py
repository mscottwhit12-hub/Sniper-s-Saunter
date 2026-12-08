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
fit = np.load(os.path.join(sl.REF_CAT, "tripo_fit.npz"))
Rw, Pw, S, pos0, tip0 = fit["Rw"], fit["Pw"], fit["S"], fit["pos0"], fit["tip0"]
npos, ntip = fit["pos"].copy(), fit["tip"].copy()
fur = sl.load_mesh(os.path.join(HERE, "ref", "fur_mesh.bytes"))
FPV = fit["fur_posed"]; FF = fur["f"]
T = np.load(os.path.join(sl.REF_CAT, "tripo_cat.npz"))
TV = T["v"].astype(float); TF = T["f"]; UV = T["uv"].astype(float) if "uv" in T.files else None; pid = T["pid"]
NP = pid.max() + 1
P = np.zeros((NP, 3)); P[pid] = TV; Fm = pid[TF]

# rest skeleton stands where the old one did, hind toes at the old hind toe height (the hind legs are the short ones:
# the walk's hind reach decides how low the hips ride; the front legs just flex a little more)
HW = float(os.environ.get("HIND_W", .5))
fr_, hi_ = [idx["ToesFL"], idx["ToesFR"]], [idx["ToesHL"], idx["ToesHR"]]
dy = (1 - HW) * (tip0[fr_, 1].mean() - ntip[fr_, 1].mean()) + HW * (tip0[hi_, 1].mean() - ntip[hi_, 1].mean())
npos[:, 1] += dy; ntip[:, 1] += dy

# ---------------------------------------------------------------- weights
def vnormals(V, F):
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); vn = np.zeros_like(V)
    for k in range(3): np.add.at(vn, F[:, k], n)
    return vn / (np.linalg.norm(vn, axis=1, keepdims=True) + 1e-12)
if os.environ.get("WEIGHTS", "geo") == "geo":
    # computed on this body (tools/geoweights.py), in the fitted pose where the bones sit inside it
    import geoweights
    BR = np.load(os.path.join(HERE, "ref", "bones_rest0.npz")); BV = BR["v"].astype(float); BB = BR["bone"].astype(int)
    BVp = np.einsum("nij,nj->ni", np.einsum("nij,njk->nik", Rw[BB], S[BB]), BV - pos0[BB]) + Pw[BB]
    # upper arm and thigh seed only their lower part: their heads sit deep in the shoulder / hip, where the skin
    # belongs to the trunk (otherwise the whole chest front follows the humerus and the rump follows the femur)
    LIMB_T0 = float(os.environ.get("LIMB_T0", .45))
    seeds = []
    for i in range(NB):
        a = Pw[i]; e = Pw[i] + Rw[i] @ S[i] @ (tip0[i] - pos0[i]); n = max(2, int(np.linalg.norm(e - a) / .001))
        t0 = LIMB_T0 if names[i].startswith(("Humerus", "Femur")) else 0.
        seeds.append((i, a + np.linspace(t0, 1, n)[:, None] * (e - a)))
        rb = BVp[BB == i]
        if len(rb) and t0 > 0:
            u = e - a; rb = rb[((rb - a) @ u) / (u @ u) > t0]
        if len(rb): seeds.append((i, rb))
    BAND = float(os.environ.get("BAND", .02 if sl.CAT else .03))
    OFF = np.zeros(NB)
    for n in names:
        if n.startswith("Humerus"): OFF[idx[n]] = float(os.environ.get("HUM_OFF", 0.))
        if n.startswith("Femur"): OFF[idx[n]] = float(os.environ.get("FEM_OFF", 0.))
        if n.startswith("Scapula"): OFF[idx[n]] = float(os.environ.get("SCAP_OFF", .0))
    BANDS = np.full(NB, BAND)
    for n in names:   # upper arm / thigh: wide blend into the trunk, so chest and flank skin turns about half as far as the limb
        if n.startswith(("Humerus", "Femur")): BANDS[idx[n]] = float(os.environ.get("LIMB_BAND", .08))
    W = geoweights.compute(P, Fm, NB, seeds, BANDS, h=float(os.environ.get("GEO_H", .003 if sl.CAT else .0025)), offset=OFF)
    # light smoothing over the surface: no hard seams where two bones meet on a dense mesh
    E = np.concatenate([Fm[:, [0, 1]], Fm[:, [1, 2]], Fm[:, [2, 0]]]); E = np.concatenate([E, E[:, ::-1]])
    Adj = sp.coo_matrix((np.ones(len(E)), (E[:, 0], E[:, 1])), shape=(NP, NP)).tocsr(); Adj.data[:] = 1
    Dinv = sp.diags(1 / np.maximum(np.asarray(Adj.sum(1)).ravel(), 1))
    for _ in range(int(os.environ.get("WSMOOTH", 0 if sl.CAT else 30))): W = .5 * W + .5 * (Dinv @ Adj @ W)
    # the shoulder blade glides and turns under the skin: the skin over it follows only partly (rest stays with the trunk)
    SCAP_FOLLOW = float(os.environ.get("SCAP_FOLLOW", .5))
    for sd in "LR":
        b = idx["Scapula" + sd]; W[:, parent[b]] += (1 - SCAP_FOLLOW) * W[:, b]; W[:, b] *= SCAP_FOLLOW
else:
    Wf = np.zeros((len(FPV), NB))
    for k in range(4): np.add.at(Wf, (np.arange(len(FPV)), fur["bi"][:, k]), fur["bw"][:, k])
    d2, fi, cp = igl.point_mesh_squared_distance(P, FPV, FF.astype(np.int64))
    A, B, C = FPV[FF[fi, 0]], FPV[FF[fi, 1]], FPV[FF[fi, 2]]
    bc = igl.barycentric_coordinates(cp, A, B, C) if hasattr(igl, "barycentric_coordinates") else igl.barycentric_coordinates_tri(cp, A, B, C)
    bc = np.clip(bc, 0, 1); bc /= bc.sum(1, keepdims=True)
    W = (bc[:, :, None] * Wf[FF[fi]]).sum(1)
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
# ---------------------------------------------------------------- helper bones at the hips and shoulders
# HipHelper (child of Pelvis, on the hip joint) and ShoulderHelper (child of the shoulder blade, on the shoulder joint)
# turn half as far as the thigh / upper arm (sl.with_helpers, HelperBones.cs). Where skin blends between the limb and
# the trunk, the middle of that blend is handed to the helper, so the crease turns through the half-way rotation
# instead of averaging the two ends (which pinches and loses volume).
names_e = list(names); parent_e = list(parent); NBH = NB
if os.environ.get("HELPERS", "1") == "1":
    def anc(i):
        out = {i}
        while parent[i] >= 0: i = parent[i]; out.add(i)
        return out
    W = np.concatenate([W, np.zeros((len(W), len(sl.HELPERS)))], 1)
    limbs_all = {i for dn in sl.HELPERS.values() for i in range(NB) if idx[dn] in anc(i)}
    trunk = [i for i in range(NB) if i not in limbs_all]          # never another leg's bones
    for hn, dn in sl.HELPERS.items():
        d = idx[dn]; hp = parent[d]; h = len(names_e); names_e.append(hn); parent_e.append(hp)
        limb = [i for i in range(NB) if d in anc(i)]                 # the limb: driver and everything below it
        wl = W[:, limb].sum(1); wt = W[:, trunk].sum(1)               # this limb vs the trunk
        tot = wl + wt; t = np.where(tot > 0, wl / np.maximum(tot, 1e-9), 0)
        band = (t > 0) & (t < 1)
        # trunk side t<.5: trunk -> helper ; limb side t>.5: helper -> limb (tent peaking at t=.5)
        hw = np.where(band, 1 - np.abs(2 * t - 1), 0) * tot
        sl_ = np.where(t < .5, (1 - 2 * t) / np.maximum(1 - t, 1e-9), 0.0)   # trunk keeps this fraction of its weight
        sl2 = np.where(t > .5, (2 * t - 1) / np.maximum(t, 1e-9), 0.0)        # limb keeps this fraction
        W[:, trunk] = np.where(band[:, None], W[:, trunk] * sl_[:, None], W[:, trunk])
        W[:, limb] = np.where(band[:, None], W[:, limb] * np.where(t > .5, sl2, 0)[:, None], W[:, limb])
        W[:, h] = hw
    NBH = len(names_e)
    print("helper bones:", names_e[NB:], "vertices using them: %d" % (W[:, NB:].max(1) > .01).sum())
order = np.argsort(-W, axis=1)[:, :4]
w4 = np.take_along_axis(W, order, 1); w4 /= np.maximum(w4.sum(1, keepdims=True), 1e-9)
print("vertices whose 4 strongest bones carry < 90%% of the weight: %d" % (np.take_along_axis(W, order, 1).sum(1) / np.maximum(W.sum(1), 1e-9) < .9).sum())

# ---------------------------------------------------------------- bind pose = the modelled (Tripo) pose
# The mesh is stored exactly as modelled and every bone gets its own bind matrix (its transform in the fitted Tripo
# pose): skinning is then v' = sum w_b Cur_b Bind_b^-1 v, so the body is only ever deformed by how far each bone
# has turned away from the modelled pose. (Un-posing the mesh to the straight-legged rest skeleton first, as before,
# baked an LBS distortion into the rest shape - tail root, rump, neck - that every walk pose then carried.)
BIND = os.environ.get("BIND", "pose") == "pose"
# helper bones' rest and modelled-pose transforms
if NBH > NB:
    Rw, Pw = sl.with_helpers(names_e, np.array(parent_e), Rw, Pw)
    hpos = np.array([npos[idx[sl.HELPERS[n]]] for n in names_e[NB:]])
    htip = hpos + np.array([.012 * (ntip[idx[sl.HELPERS[n]]] - npos[idx[sl.HELPERS[n]]]) / np.linalg.norm(ntip[idx[sl.HELPERS[n]]] - npos[idx[sl.HELPERS[n]]]) for n in names_e[NB:]])
    npos_w = np.concatenate([npos, hpos]); ntip_w = np.concatenate([ntip, htip])
else: npos_w, ntip_w = npos, ntip
# the rest-pose shape (standard LBS at the rest skeleton): build_bones.py's poke check, and the mesh when BIND=rest
R0 = np.zeros_like(P)
for k in range(4):
    b = order[:, k]; R0 += w4[:, k:k + 1] * (np.einsum("nji,nj->ni", Rw[b], P - Pw[b]) + npos_w[b])
MV = P if BIND else R0          # vertex positions written to the mesh

def write_bind(fo):   # SNPR v4/v5: per-bone bind transform (3x3 row-major rotation + position) in the modelled pose
    for i in range(NBH): fo.write(Rw[i].astype("<f4").tobytes()); fo.write(Pw[i].astype("<f4").tobytes())
def write_header(fo, ver):
    fo.write(b"SNPR"); fo.write(struct.pack("<ii", ver, NBH))
    for i, nm in enumerate(names_e):
        e = nm.encode(); fo.write(struct.pack("<B", len(e))); fo.write(e)
        fo.write(struct.pack("<i", int(parent_e[i]))); fo.write(struct.pack("<fff", *npos_w[i])); fo.write(struct.pack("<fff", *ntip_w[i]))
if "fc" in T.files:
    # ---------------------------------------------------------------- low-poly cat: flat faces, one colour per face
    # every face gets its own three vertices (same weights as the welded ones, so no cracks), Unity's
    # RecalculateNormals then gives each face one flat normal; SNPR v2 (vertex colours, VertexColorLit shader)
    V = MV[Fm].reshape(-1, 3); col = np.repeat(T["fc"].astype(float), 3, 0)
    BI = order[Fm].reshape(-1, 4); BW = w4[Fm].reshape(-1, 4); tri = np.arange(len(V)).reshape(-1, 3)
    with open(sl.MESH_PATH, "wb") as fo:
        write_header(fo, 4 if BIND else 2)
        fo.write(struct.pack("<i", len(V))); fo.write(V.astype("<f4").tobytes())
        fo.write((np.c_[np.clip(col, 0, 1), np.ones(len(V))] * 255 + .5).astype("u1").tobytes())
        fo.write(BI.astype("u1").tobytes()); fo.write(BW.astype("<f4").tobytes())
        fo.write(struct.pack("<i", tri.size)); fo.write(tri.astype("<i4").tobytes())
        if BIND: write_bind(fo)
else:
    V = MV[pid]; N = vnormals(MV, Fm)[pid]
    img = np.asarray(Image.open(os.path.join(sl.DATA, "SniperTex.jpg")).convert("RGB")) / 255.
    H, Wd = img.shape[:2]
    col = img[np.clip(((1 - UV[:, 1]) * H).astype(int), 0, H - 1), np.clip((UV[:, 0] * Wd).astype(int), 0, Wd - 1)]
    BI = order[pid]; BW = w4[pid]
    # Unity is left-handed with the same coordinates; keep Tripo's winding if outward normals agree with Unity's (cw front)
    tri = TF.copy()
    with open(sl.MESH_PATH, "wb") as fo:
        write_header(fo, 5 if BIND else 3)
        fo.write(struct.pack("<i", len(V))); fo.write(V.astype("<f4").tobytes())
        rgba = np.concatenate([np.clip(col, 0, 1), np.ones((len(V), 1))], 1)
        fo.write((rgba * 255 + .5).astype("u1").tobytes())
        fo.write(BI.astype("u1").tobytes()); fo.write(BW.astype("<f4").tobytes())
        fo.write(struct.pack("<i", tri.size)); fo.write(tri.astype("<i4").tobytes())
        fo.write(N.astype("<f4").tobytes()); fo.write(UV.astype("<f4").tobytes())
        if BIND: write_bind(fo)
    

print("SniperMesh.bytes: verts", len(V), "tris", len(tri), "bytes", os.path.getsize(sl.MESH_PATH))
# ---------------------------------------------------------------- skeleton.json: new rest + what build_bones needs
for i, b in enumerate(sk["bones"]):
    b["pos"] = [round(float(v), 6) for v in npos[i]]
    b["tip"] = [round(float(v), 6) for v in ntip[i]] if b["tip"] else None
sk["tripo"] = dict(pos0=pos0.round(6).tolist(), tip0=tip0.round(6).tolist(), S=S.round(6).tolist(), dy=float(dy),
                   walk_hip_dy=-0.012, walk_chest_dy=-0.03,   # walk.py: hips/chest lower than rest (tuned to the joint limits)
                   note="rest skeleton resized to the Tripo model by tools/fit_tripo.py; pos0/tip0 = skeleton.py's")
json.dump(sk, open(SKP, "w"), indent=1)
np.savez(os.path.join(sl.REF_CAT, "tripo_rest.npz"), V=R0, F=Fm, W=W.astype(np.float32))
