"""Fit Sniper's rig (real-skeleton joint placement + the old fur body, already skinned to it) into the Tripo cat mesh.

Like SMAL-style animal fitting: the whole skinned fur body is posed (local rotation per bone) and resized (per bone
group: length + girth, L/R shared) until its surface lies on the Tripo surface (ICP, both directions) and its paws,
nose, ear tips and tail tip land on the Tripo ones.  The fitted bones are then the skeleton inside the Tripo cat.

Writes tools/ref/tripo_fit.npz:  Rw, Pw (bones in the Tripo pose), S (per-bone 3x3 rest scale), g, pos0/tip0
(the skeleton it started from), pos/tip (new rest skeleton: same straight-legged rest as before, Tripo's proportions).
Full pipeline (Tripo body):
  python3 tools/tripo_prep.py cat_mesh.glb   (once per new model)
  python3 tools/skeleton.py && python3 tools/build_mesh.py     (fur template -> tools/ref/fur_mesh.bytes)
  python3 tools/build_bones.py   (writes tools/ref/bones_rest0.npz, used here to keep bones inside the body)
  python3 tools/fit_tripo.py && python3 tools/build_tripo_mesh.py && python3 tools/build_bones.py && python3 tools/walk.py
"""
import os, sys, json, math, time
import numpy as np
from scipy.optimize import least_squares
from scipy.spatial import cKDTree
from scipy.cluster.vq import kmeans2
import sniperlib as sl
HERE = os.path.dirname(os.path.abspath(__file__))
sk, names, idx, parent, pos, tip = sl.load_skeleton(); sl.PARENT_CACHE = parent
if "tripo" in sk: pos = np.array(sk["tripo"]["pos0"]); tip = np.array(sk["tripo"]["tip0"])
NB = len(names)
fur = sl.load_mesh(os.path.join(HERE, "ref", "fur_mesh.bytes"))
T = np.load(os.path.join(sl.REF_CAT, "tripo_cat.npz"))
TV = T["v"].astype(float); TF = T["f"]; pid = T["pid"]
# merged positions + normals for the Tripo surface
P = np.zeros((pid.max() + 1, 3)); P[pid] = TV
Fm = pid[TF]
if len(P) < 8000:   # low-poly cat: split its flat faces (same shape) so ICP has enough surface samples
    import trimesh
    for _ in range(2): P, Fm = trimesh.remesh.subdivide(P, Fm)
fn = np.cross(P[Fm[:, 1]] - P[Fm[:, 0]], P[Fm[:, 2]] - P[Fm[:, 0]])
PN = np.zeros_like(P)
for k in range(3): np.add.at(PN, Fm[:, k], fn)
PN /= np.linalg.norm(PN, axis=1, keepdims=True) + 1e-12
ptree = cKDTree(P)

# ------------------------------------------------------------------ landmarks on the Tripo mesh
low = P[P[:, 1] < .012]
c, l = kmeans2(low[:, [0, 2]], 4, seed=1, minit="++")
paws = np.array([low[l == k].mean(0) for k in range(4)])
fr = paws[np.argsort(-paws[:, 2])]          # two front-most are front paws
front, hind = fr[:2], fr[2:]
LM_T = {"ToesFL": min(front, key=lambda p: p[0]), "ToesFR": max(front, key=lambda p: p[0]),
        "ToesHL": min(hind, key=lambda p: p[0]), "ToesHR": max(hind, key=lambda p: p[0])}
LM_T["nose"] = P[P[:, 2].argmax()]
if sl.CAT:   # low-poly cat: short upright tail and a shorter body, so the zones are relative to its own length
    tl = P[P[:, 2] < P[:, 2].min() + .12]; hd = P[P[:, 2] > P[:, 2].max() - .12]
else: tl = P[P[:, 2] < -.2]; hd = P[P[:, 2] > .15]
LM_T["tail"] = tl[tl[:, 1].argmax()]
LM_T["earL"] = hd[hd[:, 0] < 0][hd[hd[:, 0] < 0][:, 1].argmax()]
LM_T["earR"] = hd[hd[:, 0] > 0][hd[hd[:, 0] > 0][:, 1].argmax()]

# ------------------------------------------------------------------ landmarks on the fur (vertex sets, rest space)
FV = fur["v"]; bi = fur["bi"]; bw = fur["bw"]
def own(b, w=.5): return np.where((bi[:, 0] == idx[b]) & (bw[:, 0] > w))[0]
LM_F = {}
for t in ("ToesFL", "ToesFR", "ToesHL", "ToesHR"):
    s = own(t); LM_F[t] = s[FV[s, 1] < FV[s, 1].min() + .006]
LM_F["nose"] = np.argsort(-FV[:, 2])[:6]
LM_F["tail"] = np.argsort(FV[:, 2])[:6]
for sd, nm in (("L", "earL"), ("R", "earR")):
    s = np.where(np.isin(bi[:, 0], [idx["Ear2" + sd]]))[0]; LM_F[nm] = s[np.argsort(-FV[s, 1])[:3]]
LMK = list(LM_T)

# ------------------------------------------------------------------ parameters
GROUPS = {"spine": ["Pelvis", "Belly"] + [n for n in names if n.startswith(("Lumbar", "Thoracic"))],
          "neck": [n for n in names if n.startswith("Neck")], "head": ["Head", "Jaw", "Ear1L", "Ear2L", "Ear1R", "Ear2R"],
          "tail": [n for n in names if n.startswith("Tail")]}
for g, pre in (("scap", "Scapula"), ("hum", "Humerus"), ("fore", "Forearm"), ("fpaw", ("Carpal", "Metacarpal", "ToesF")),
               ("fem", "Femur"), ("tib", "Tibia"), ("hpaw", ("Hock", "Metatarsal", "ToesH"))):
    GROUPS[g] = [n for n in names if n.startswith(pre)]
GN = list(GROUPS); gof = np.zeros(NB, int)
for gi, g in enumerate(GN):
    for n in GROUPS[g]: gof[idx[n]] = gi
FIXED = {idx["Belly"], idx["Jaw"]}
ROT = [i for i in range(NB) if i not in FIXED]
d = tip - pos; dl = np.linalg.norm(d, axis=1); dirs = np.where(dl[:, None] > 1e-6, d / np.maximum(dl, 1e-9)[:, None], [0, 0, 1])
NG = len(GN)
# x = [t(3), log g, rotvec per ROT bone (3), log s_len per group, log s_rad per group]
def unpack(x):
    t = x[:3]; gs = math.exp(x[3]); o = 4
    rv = np.zeros((NB, 3)); rv[ROT] = x[o:o + 3 * len(ROT)].reshape(-1, 3); o += 3 * len(ROT)
    sl_ = np.exp(x[o:o + NG]); o += NG; sr = np.exp(x[o:o + NG])
    return t, gs, rv, sl_, sr
def rotvec_R(v):
    a = np.linalg.norm(v)
    if a < 1e-12: return np.eye(3)
    k = v / a; K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
    return np.eye(3) + math.sin(a) * K + (1 - math.cos(a)) * K @ K
def R_rotvec(R):
    c = np.clip((np.trace(R) - 1) / 2, -1, 1); a = math.acos(c)
    if a < 1e-9: return np.zeros(3)
    v = np.array([R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]]) / (2 * math.sin(a))
    return v * a
def scales(gs, sl_, sr):
    S = np.zeros((NB, 3, 3))
    for i in range(NB):
        dd = dirs[i]; a, r = sl_[gof[i]], sr[gof[i]]
        S[i] = gs * (r * np.eye(3) + (a - r) * np.outer(dd, dd))
    return S
def pose(x):
    t, gs, rv, sl_, sr = unpose = unpack(x)
    S = scales(gs, sl_, sr)
    Rw = np.zeros((NB, 3, 3)); Pw = np.zeros((NB, 3))
    for i in range(NB):
        p = parent[i]; R = rotvec_R(rv[i])
        if p < 0: Rw[i] = R; Pw[i] = t
        else: Rw[i] = Rw[p] @ R; Pw[i] = Pw[p] + Rw[p] @ (S[p] @ (pos[i] - pos[p]))
    return Rw, Pw, S
def skin_sub(sel, Rw, Pw, S):
    V = FV[sel]; out = np.zeros_like(V)
    for k in range(4):
        b = bi[sel, k]; w = bw[sel, k:k + 1]
        M = np.einsum("nij,njk->nik", Rw[b], S[b])
        out += w * (np.einsum("nij,nj->ni", M, V - pos[b]) + Pw[b])
    return out

# ------------------------------------------------------------------ inside-ness: signed distance grid of the Tripo mesh
import igl
from scipy.ndimage import map_coordinates
GH = .0025; GLO = P.min(0) - .01; GHI = P.max(0) + .01
gax = [np.arange(GLO[k], GHI[k] + GH, GH) for k in range(3)]
GG = np.stack(np.meshgrid(*gax, indexing="ij"), -1).reshape(-1, 3)
SDG = igl.signed_distance(GG, P, Fm.astype(np.int64), sign_type=igl.SIGNED_DISTANCE_TYPE_FAST_WINDING_NUMBER)[0].reshape([len(a) for a in gax])
def sdf(Q): return map_coordinates(SDG, ((Q - GLO) / GH).T, order=1, mode="nearest")
BR = np.load(os.path.join(HERE, "ref", "bones_rest0.npz")); BV = BR["v"].astype(float); BB = BR["bone"].astype(int)
bsel = np.random.default_rng(1).choice(len(BV), 4000, replace=False); BV, BB = BV[bsel], BB[bsel]
MARGIN = .0015
# dorsal topline: along the back the spinous processes sit just under the skin (cats have little tissue over the
# lumbar spine), so their tips are pulled to DORSAL_DEPTH under the Tripo surface; otherwise the fit can sink the
# spine and leave a hump of unboned flesh over the loin
BV_all = BR["v"].astype(float); BB_all = BR["bone"].astype(int)
DORSAL = [n for n in names if n.startswith("Lumbar")] + ["Thoracic5", "Thoracic4", "Pelvis"]
DTIP = []
for n in DORSAL:
    m = (BB_all == idx[n]) & (np.abs(BV_all[:, 0]) < .004)
    DTIP.append((idx[n], BV_all[m][np.argmax(BV_all[m, 1])]))
DT_B = np.array([b for b, _ in DTIP]); DT_V = np.array([v for _, v in DTIP])
DORSAL_DEPTH = .005
def dorsal_tips(Rw, Pw, S):
    M = np.einsum("nij,njk->nik", Rw[DT_B], S[DT_B]); return np.einsum("nij,nj->ni", M, DT_V - pos[DT_B]) + Pw[DT_B]
def bones_posed(Rw, Pw, S):
    M = np.einsum("nij,njk->nik", Rw[BB], S[BB]); return np.einsum("nij,nj->ni", M, BV - pos[BB]) + Pw[BB]

# ------------------------------------------------------------------ init from the walk frame whose paws match best
walk = sl.load_walk(); per = walk["period"]
toes = [idx[t] for t in ("ToesFL", "ToesFR", "ToesHL", "ToesHR")]
tgt = np.array([LM_T[t] for t in ("ToesFL", "ToesFR", "ToesHL", "ToesHR")])
best = None
for tt in np.linspace(0, per, 64, endpoint=False):
    L, offs = sl.eval_clip(walk, names, idx, pos, tt)
    Rw0, Pw0 = sl.fk(parent, pos, L, offs)
    tp = np.array([Pw0[b] + Rw0[b] @ (tip[b] - pos[b]) for b in toes])
    a = tp - tp.mean(0); b_ = tgt - tgt.mean(0)
    sc = (a * b_).sum() / (a * a).sum()
    err = np.linalg.norm(a * sc - b_)
    if best is None or err < best[0]: best = (err, tt, L, sc)
print("init walk frame t=%.3f paw err %.1f mm scale %.2f" % (best[1], best[0] * 1000, best[3]))
x0 = np.zeros(4 + 3 * len(ROT) + 2 * NG)
x0[3] = math.log(best[3])
for j, i in enumerate(ROT): x0[4 + 3 * j:7 + 3 * j] = R_rotvec(best[2][i])
Rw, Pw, S = pose(x0)
allf = np.arange(len(FV))
x0[:3] += (P.mean(0) - skin_sub(allf, Rw, Pw, S).mean(0))

# ------------------------------------------------------------------ ICP
rng = np.random.default_rng(0)
fsel = rng.choice(len(FV), 3500, replace=False)
tsel = rng.choice(len(P), 3500, replace=False)
lm_sel = np.concatenate([LM_F[k] for k in LMK]); lm_off = np.cumsum([0] + [len(LM_F[k]) for k in LMK])
sel_all = np.concatenate([fsel, lm_sel])
REG = np.full(NB, .004)
for n in names:
    if n.startswith(("Lumbar", "Thoracic", "Neck")): REG[idx[n]] = .02
    if n.startswith("Tail"): REG[idx[n]] = .002
    if n.startswith(("ForearmTwist",)): REG[idx[n]] = .03
REG[0] = 0
# chains whose neighbouring joints should bend alike (tail curl, spine curve): penalise rotation differences
SM_I = np.array([i for i in range(NB) if names[i].startswith(("Tail", "Lumbar", "Thoracic", "Neck")) and
                 names[parent[i]].startswith(("Tail", "Lumbar", "Thoracic", "Neck"))])
SM_P = parent[SM_I]
SMOOTH_W = np.array([.03 if names[i].startswith("Tail") else .05 for i in SM_I])
DORSAL_W = float(os.environ.get("DORSAL_W", 3.0))
LMW = dict(ToesFL=4, ToesFR=4, ToesHL=4, ToesHR=4, nose=3, tail=3, earL=2, earR=2)
def residuals(x, corr_f, corr_t, wf, wt):
    Rw, Pw, S = pose(x)
    Q = skin_sub(sel_all, Rw, Pw, S); Qf = Q[:len(fsel)]; Ql = Q[len(fsel):]
    r1 = wf * ((Qf - P[corr_f]) * PN[corr_f]).sum(1)              # fur -> Tripo, point to plane
    r2 = (wt[:, None] * (Qf[corr_t] - P[tsel])).ravel() * .7     # Tripo -> fur, point to point
    r3 = np.concatenate([LMW[k] * (Ql[lm_off[j]:lm_off[j + 1]].mean(0) - LM_T[k]) for j, k in enumerate(LMK)])
    t, gs, rv, sl_, sr = unpack(x)
    r4 = (REG[:, None] * rv).ravel() * math.sqrt(len(fsel) / NB)
    r7 = np.maximum(sdf(bones_posed(Rw, Pw, S)) + MARGIN, 0) * 8 * math.sqrt(len(fsel) / len(BV))
    r8 = (sdf(dorsal_tips(Rw, Pw, S)) + DORSAL_DEPTH) * DORSAL_W * math.sqrt(len(fsel) / len(DT_B))
    r6 = (SMOOTH_W[:, None] * (rv[SM_I] - rv[SM_P])).ravel() * math.sqrt(len(fsel) / NB)
    r5 = np.concatenate([np.log(sl_), np.log(sr) * .5]) * .01 * math.sqrt(len(fsel) / NG)
    return np.concatenate([r1, r2, r3 * math.sqrt(len(fsel) / 20), r4, r5, r6, r7, r8])
x = x0.copy()
for it in range(int(os.environ.get("ICP", 8))):
    Rw, Pw, S = pose(x)
    Q = skin_sub(fsel, Rw, Pw, S)
    _, corr_f = ptree.query(Q)
    _, corr_t = cKDTree(Q).query(P[tsel])
    # reject pairs whose distance is far beyond typical (other limb / tail curl)
    df = np.linalg.norm(Q - P[corr_f], axis=1); dt = np.linalg.norm(Q[corr_t] - P[tsel], axis=1)
    wf = (df < max(.012, 3 * np.median(df))).astype(float); wt = (dt < max(.012, 3 * np.median(dt))).astype(float)
    t0 = time.time()
    res = least_squares(residuals, x, args=(corr_f, corr_t, wf, wt), method="trf", max_nfev=6, diff_step=1e-4)
    x = res.x
    Rw, Pw, S = pose(x); Q = skin_sub(sel_all, Rw, Pw, S); Ql = Q[len(fsel):]
    lme = {k: round(float(np.linalg.norm(Ql[lm_off[j]:lm_off[j + 1]].mean(0) - LM_T[k]) * 1000), 1) for j, k in enumerate(LMK)}
    dd = sdf(dorsal_tips(Rw, Pw, S)) * 1000
    print("dorsal tip depth mm (want %.0f): %s" % (DORSAL_DEPTH * 1000, np.round(-dd, 1).tolist()))
    bo = sdf(bones_posed(Rw, Pw, S)) > -MARGIN
    print("bones outside/within margin %.1f%%" % (100 * bo.mean()), end="  ")
    print("icp %d  cost %.4f  median fur->tripo %.1f mm  tripo->fur %.1f mm  %.0fs  lm %s" % (
        it, res.cost, np.median(df) * 1000, np.median(dt) * 1000, time.time() - t0, lme), flush=True)

t, gs, rv, sl_, sr = unpack(x)
Rw, Pw, S = pose(x)
print("scale g %.3f" % gs, {g: (round(float(sl_[i]), 2), round(float(sr[i]), 2)) for i, g in enumerate(GN)})
# new rest skeleton: identity rotations, scaled offsets, pelvis where it was
npos = np.zeros_like(pos); ntip = np.zeros_like(tip)
for i in range(NB):
    p = parent[i]
    npos[i] = pos[i] * 1 if p < 0 else npos[p] + S[p] @ (pos[i] - pos[p])
    ntip[i] = npos[i] + S[i] @ (tip[i] - pos[i])
npos[:, 1] -= 0;
np.savez(os.path.join(sl.REF_CAT, "tripo_fit.npz"), x=x, Rw=Rw, Pw=Pw, S=S, g=gs, pos0=pos, tip0=tip, pos=npos, tip=ntip,
         fur_posed=skin_sub(allf, Rw, Pw, S))
