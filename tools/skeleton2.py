"""Basic skeleton 2: a generated test rig laid out like the ring-based low-poly Sniper (Blender macro model), so
animation flow can be tested in the web portal before that model is ready.

Names follow the rig contract agreed with the rigging thread (/mnt/project-files/sniper-rig/skeleton_contract.json
once it exists; until then rest positions come from the full 61-bone rig). Cat faces +Z, metres, rest rotations identity:
  Root (ground under the hips) > Hips > T9..T1 (spine, rump -> chest; each bone named after the ring at its head)
    > N1..N3 (neck) > Head (rigid skull over rings H1..H5) > Jaw, Eye_L/R, Ear_L/R
  Hips > t0..t13 (the spans between tail rings t0..t14)
  T(shoulder) > Scapula_L/R > Humerus > Forearm > Carpus (wrist -> toe knuckles) > Paw_F
  Hips > Femur_L/R > Tibia > Tarsus (hock -> toe knuckles) > Paw_H
Compared with the full 61-bone rig: 11 spine bones -> 9, 4 neck -> 3; the forearm twist, belly and the tiny carpal /
hock bones are merged away; one bone per ear; eyes added (placeholders, like the jaw and ears).

Clips are retargeted from the full rig's tested clips (Data/hesitate.json, Data/walk.json): every frame is posed
on the full rig, then each skeleton-2 bone takes the rotation of the full-rig bone under its joint, swung so its
tip lands on the same body point. Joint positions match the full rig exactly (keyed local positions where a
bone's parent differs, e.g. the shoulder blades).

The body is a stand-in ring mesh (8-sided rings at every bone joint, flat-shaded, ~1k triangles): every ring rides
on the bone(s) at its joint, which is how the real model's ring vertex groups will be weighted.
Writes Assets/Sniper/Data/Skel2/{skeleton.json, SniperMesh.bytes, hesitate.json, walk.json}.
Then: SNIPER_CAT=skel2 python3 tools/build_linkage.py   (the X-ray skeleton)
"""
import json, math, os, struct, copy
import numpy as np
import sniperlib as sl

BASE = os.path.join(sl.ROOT, "Assets", "Sniper", "Data")
OUT = os.path.join(BASE, "Skel2"); os.makedirs(OUT, exist_ok=True)
sk0 = json.load(open(os.path.join(BASE, "skeleton.json")))
n0 = [b["name"] for b in sk0["bones"]]; i0 = {n: i for i, n in enumerate(n0)}
par0 = np.array([-1 if b["parent"] is None else i0[b["parent"]] for b in sk0["bones"]])
pos0 = np.array([b["pos"] for b in sk0["bones"]], float)
tip0 = np.array([b["tip"] or b["pos"] for b in sk0["bones"]], float)
J0 = sk0["joints"]

# ------------------------------------------------------------------ skeleton 2 layout
def polyline(points):
    P = np.array(points, float); seg = np.linalg.norm(np.diff(P, axis=0), axis=1); return P, np.r_[0, np.cumsum(seg)]
def along(P, s, f):
    """point at arc fraction f, and the index of the segment it lies on"""
    d = f * s[-1]; k = int(np.clip(np.searchsorted(s, d, side="right") - 1, 0, len(s) - 2))
    u = (d - s[k]) / max(s[k + 1] - s[k], 1e-9); return P[k] + u * (P[k + 1] - P[k]), k

SP_SRC = ["Lumbar6", "Lumbar5", "Lumbar4", "Lumbar3", "Lumbar2", "Lumbar1", "Thoracic5", "Thoracic4", "Thoracic3", "Thoracic2", "Thoracic1"]
NK_SRC = ["Neck4", "Neck3", "Neck2", "Neck1"]
NT, NN = 9, 3
B = []   # dicts: name, parent, pos, tip, src (rotation source), psrc (body bone the joint rides on), tsrc (... the tip)
def add(name, parent, pos, tip, src, tsrc=None, psrc=None):
    B.append(dict(name=name, parent=parent, pos=np.array(pos, float), tip=np.array(tip, float), src=src,
                  tsrc=tsrc or src, psrc=psrc or src, j0=None))
SPINE_T = ["Spine_%d" % (k + 1) for k in range(NT)]      # rump -> chest: Spine_1 .. Spine_9 (contract names)
pel = pos0[i0["Pelvis"]]
add("Root", None, [0, 0, pel[2]], [0, 0, pel[2] + .05], None)
add("Hips", "Root", pel, tip0[i0["Pelvis"]], "Pelvis")
P, s = polyline([pos0[i0[n]] for n in SP_SRC] + [tip0[i0["Thoracic1"]]])
st = [along(P, s, k / NT) for k in range(NT + 1)]
for k in range(NT):
    (a, ka), (b, kb) = st[k], st[k + 1]
    kb = kb if k + 1 < NT else len(SP_SRC) - 1
    add(SPINE_T[k], "Hips" if k == 0 else SPINE_T[k - 1], a, b, SP_SRC[ka], SP_SRC[kb])
P, s = polyline([pos0[i0[n]] for n in NK_SRC] + [tip0[i0["Neck1"]]])
st = [along(P, s, k / NN) for k in range(NN + 1)]
for k in range(NN):
    (a, ka), (b, kb) = st[k], st[k + 1]
    kb = kb if k + 1 < NN else len(NK_SRC) - 1
    add("Neck_%d" % (k + 1), SPINE_T[-1] if k == 0 else "Neck_%d" % k, a, b, NK_SRC[ka], NK_SRC[kb])
def copy0(new, old, parent, tip=None, tsrc=None, src=None):
    add(new, parent, pos0[i0[old]], tip if tip is not None else tip0[i0[old]], src or old, tsrc, psrc=old)
    B[-1]["j0"] = old
copy0("Head", "Head", "Neck_3"); copy0("Jaw", "Jaw", "Head")
eyes = sk0["eyes"]
for sd in "LR":
    e = np.array(eyes[sd]); add("Eye_" + sd, "Head", e, e + [0, 0, .008], "Head")
# face rig (contract): deforming bones under Head for expressions; placed on the skull by fractions of the head bone
# (back of skull -> nose tip), with no keys yet. Pupil size is a shader / blend-shape parameter, not a bone.
_hp, _ht = pos0[i0["Head"]], tip0[i0["Head"]]; _hd = _ht - _hp; _HL = np.linalg.norm(_hd)
def face(f, x, y):                                       # f along the head, x side (m), y up (m)
    return _hp + f * _hd + np.array([x, y, 0.0])
FACE = [("Nose", face(.97, 0, .002), [0, 0, .006]),
        ("UpperLip_L", face(.86, -.008, -.010), [0, -.006, .002]), ("UpperLip_R", face(.86, .008, -.010), [0, -.006, .002]),
        ("LipCorner_L", face(.70, -.013, -.014), [0, 0, -.006]), ("LipCorner_R", face(.70, .013, -.014), [0, 0, -.006]),
        ("WhiskerPad_L", face(.84, -.011, -.004), [-.006, 0, 0]), ("WhiskerPad_R", face(.84, .011, -.004), [.006, 0, 0]),
        ("Brow_L", face(.50, -.016, .022), [0, .004, .004]), ("Brow_R", face(.50, .016, .022), [0, .004, .004])]
for n, p_, d_ in FACE: add(n, "Head", p_, p_ + np.array(d_), "Head")
for sd in "LR":
    e = np.array(sk0["eyes"][sd]); r = sk0["eyes"]["radius"]
    add("LidUpper_" + sd, "Head", e, e + [0, r, .003], "Head"); add("LidLower_" + sd, "Head", e, e + [0, -r, .003], "Head")
for sd in "LR":   # one floppy bone per ear, base to tip (two axes: flatten and swivel)
    copy0("Ear_" + sd, "Ear1" + sd, "Head", tip=tip0[i0["Ear2" + sd]], tsrc="Ear2" + sd)
for k in range(14): copy0("Tail_%02d" % (k + 1), "Tail%02d" % (k + 1), "Hips" if k == 0 else "Tail_%02d" % k)
# shoulder blades hang from the spine bone over the full rig's Thoracic2 joint
zs = pos0[i0["Thoracic2"]][2]
tsh = max((b for b in B if b["name"] in SPINE_T and b["pos"][2] <= zs), key=lambda b: b["pos"][2])["name"]
for sd in "LR":
    copy0("Scapula_" + sd, "Scapula" + sd, tsh); copy0("Humerus_" + sd, "Humerus" + sd, "Scapula_" + sd)
    # forearm: elbow -> wrist; the twist bone carries its roll
    copy0("Forearm_" + sd, "Forearm" + sd, "Humerus_" + sd, tip=pos0[i0["Carpal" + sd]], tsrc="ForearmTwist" + sd, src="ForearmTwist" + sd)
    # carpus: wrist -> toe knuckles (the full rig's carpal + metacarpal)
    copy0("Carpus_" + sd, "Carpal" + sd, "Forearm_" + sd, tip=pos0[i0["ToesF" + sd]], tsrc="Metacarpal" + sd, src="Metacarpal" + sd)
    copy0("Paw_F_" + sd, "ToesF" + sd, "Carpus_" + sd)
for sd in "LR":
    copy0("Femur_" + sd, "Femur" + sd, "Hips"); copy0("Tibia_" + sd, "Tibia" + sd, "Femur_" + sd)
    copy0("Tarsus_" + sd, "Hock" + sd, "Tibia_" + sd, tip=pos0[i0["ToesH" + sd]], tsrc="Metatarsal" + sd, src="Metatarsal" + sd)
    copy0("Paw_H_" + sd, "ToesH" + sd, "Tarsus_" + sd)
names = [b["name"] for b in B]; idx = {n: i for i, n in enumerate(names)}
par = np.array([-1 if b["parent"] is None else idx[b["parent"]] for b in B])
pos = np.array([b["pos"] for b in B]); tip = np.array([b["tip"] for b in B])
NB = len(B)
assert all(par[i] < i for i in range(NB))

# joints: same types / ranges as the full rig; the 9 spine joints share the 11 joints' range, 3 neck the 4
def jt(n):
    b = B[idx[n]]
    if n == "Root": return dict(type="ball", min=[-180] * 3, max=[180] * 3)
    if n in SPINE_T: src = J0[b["src"]]; k = 11 / 9
    elif n.startswith("Neck_"): src = J0[b["src"]]; k = 4 / 3
    elif n.startswith("Eye"): return dict(type="ball", min=[-25, -30, 0], max=[25, 30, 0])
    elif n.startswith("Lid"): return dict(type="hinge", min=[-40, 0, 0], max=[40, 0, 0])
    elif n.startswith(("Nose", "UpperLip", "LipCorner", "WhiskerPad", "Brow")): return dict(type="ball", min=[-20] * 3, max=[20] * 3)
    else: src = J0[b["j0"] or b["src"]]; k = 1
    return dict(type=src["type"], min=[round(v * k, 2) for v in src["min"]], max=[round(v * k, 2) for v in src["max"]])
joints = {n: jt(n) for n in names}

# ------------------------------------------------------------------ retarget
sl.PARENT_CACHE = par0
def base_pose(clip, t):
    L, offs = sl.eval_clip(clip, n0, i0, pos0, t)
    return sl.fk(par0, pos0, L, offs)
def attached(Rw, Pw, bone, p):
    j = i0[bone]; return Pw[j] + Rw[j] @ (p - pos0[j])
def pose2(Rw0, Pw0):
    Rw = np.zeros((NB, 3, 3)); Pw = np.zeros((NB, 3)); Lr = np.zeros((NB, 3, 3)); offs = {}
    for j, b in enumerate(B):
        p = par[j]
        if b["src"] is None:                                     # Root: stays on the ground, unrotated
            Rw[j] = np.eye(3); Pw[j] = b["pos"]; Lr[j] = np.eye(3); continue
        want = attached(Rw0, Pw0, b["psrc"], b["pos"])
        if p < 0: Pw[j] = want
        else:
            Pw[j] = Pw[p] + Rw[p] @ (pos[j] - pos[p])
            if np.linalg.norm(Pw[j] - want) > 3e-4:              # parent differs from the full rig's: key the offset
                offs[j] = Rw[p].T @ (want - Pw[p]); Pw[j] = want
        Rs = Rw0[i0[b["src"]]]
        d = tip[j] - pos[j]
        if np.linalg.norm(d) > 1e-5 and b["tsrc"] is not None:
            T = attached(Rw0, Pw0, b["tsrc"], tip[j])
            Rw[j] = sl.from_to(Rs @ d, T - Pw[j]) @ Rs
        else: Rw[j] = Rs
        Lr[j] = Rw[j] if p < 0 else Rw[p].T @ Rw[j]
    return Lr, offs, Rw, Pw

def continuous_euler(Rs):
    out = []
    for R in Rs:
        e = np.array(sl.R_to_euler(R), float); alt = np.array([180 - e[0], e[1] + 180, e[2] + 180])
        if out:
            q = out[-1]; d = lambda v: np.abs((v - q + 180) % 360 - 180).sum()
            if d(alt) < d(e): e = alt
            e = q + (e - q + 180) % 360 - 180
        out.append(e)
    return np.array(out)
def keys(ts, vs, period=None):
    n = len(ts); out = []
    for i in range(n):
        if period is None: a, b = max(i - 1, 0), min(i + 1, n - 1); dt = ts[b] - ts[a]; dv = vs[b] - vs[a]
        else:   # cyclic: the last key repeats the first
            a, b = (i - 1) % (n - 1), (i + 1) % (n - 1)
            dv = vs[b] - vs[a]; dt = 2 * (ts[1] - ts[0])
        tan = dv / dt; out.append([ts[i], vs[i], tan, tan])
    return np.array(out)

def retarget(clip, cyclic):
    ts = np.array(clip["curves"][0]["k"]).reshape(-1, 4)[:, 0]
    locs, offl, maxerr = [], [], 0.0
    for t in ts:
        Rw0, Pw0 = base_pose(clip, t)
        Lr, offs, Rw, Pw = pose2(Rw0, Pw0)
        # check: every skeleton-2 joint lands on the full rig's (same-named bones) and the paws / head match
        for n, o in (("Paw_F_L", "ToesFL"), ("Paw_H_R", "ToesHR"), ("Head", "Head"), ("Tail_14", "Tail14"), ("Carpus_R", "CarpalR")):
            maxerr = max(maxerr, np.linalg.norm(Pw[idx[n]] - Pw0[i0[o]]))
        locs.append(Lr); offl.append(offs)
    curves = []
    for j, n in enumerate(names):
        E = continuous_euler([L[j] for L in locs])
        if cyclic: E[-1] = E[0] + np.round((E[-1] - E[0]) / 360) * 360
        for c, ax in enumerate("xyz"):
            curves.append(dict(bone=n, prop="localEulerAnglesRaw." + ax, k=[round(float(x), 5) for x in keys(ts, E[:, c], clip["period"] if cyclic else None).flatten()]))
    keyed = sorted({j for o in offl for j in o})
    for j in keyed:
        V = np.array([o.get(j, pos[j] - pos[par[j]]) for o in offl])
        for c, ax in enumerate("xyz"):
            curves.append(dict(bone=names[j], prop="m_LocalPosition." + ax, k=[round(float(x), 6) for x in keys(ts, V[:, c], clip["period"] if cyclic else None).flatten()]))
    return curves, maxerr, [names[j] for j in keyed]

hes = json.load(open(os.path.join(BASE, "hesitate.json")))
walk = json.load(open(os.path.join(BASE, "walk.json")))
hc, he, hk = retarget(hes, False)
wc, we, wk = retarget(walk, True)
h2 = dict(hes); h2["curves"] = hc; h2["note"] = "Hesitate clip on basic skeleton 2, retargeted from Data/hesitate.json by tools/skeleton2.py."
w2 = copy.deepcopy(walk); w2["curves"] = wc; w2["note"] = "Walk on basic skeleton 2, retargeted from Data/walk.json by tools/skeleton2.py."
w2["physics"]["spine"] = None; w2["physics"]["legLock"] = False   # spine wave / leg lock need the full rig's bones
json.dump(h2, open(os.path.join(OUT, "hesitate.json"), "w"), separators=(",", ":"))
json.dump(w2, open(os.path.join(OUT, "walk.json"), "w"), separators=(",", ":"))
print("retarget: hesitate max joint error %.2f mm (keyed offsets: %s); walk %.2f mm (%s)" % (he * 1e3, hk, we * 1e3, wk))

# ------------------------------------------------------------------ ring body (stand-in for the ring model)
SIDES = 8
ORANGE = np.array([.85, .50, .20]); STRIPE = np.array([.66, .34, .12]); WHITE = np.array([.93, .91, .86])
PINK = np.array([.86, .58, .56]); EYE = np.array([.62, .78, .20]); PUPIL = np.array([.08, .08, .06])
V, C, BI, BW, F = [], [], [], [], []
def ring_frame(dirv):
    z = dirv / np.linalg.norm(dirv); x = np.array([1., 0, 0]); x = x - z * (x @ z); x /= np.linalg.norm(x); y = np.cross(z, x)
    return x, y
def ring(center, dirv, rx, ry, w):
    """w: list of (bone, weight) for every vertex of the ring"""
    x, y = ring_frame(dirv); a = (np.arange(SIDES) + .5) * 2 * np.pi / SIDES
    return dict(p=center + np.outer(np.cos(a) * rx, x) + np.outer(np.sin(a) * ry, y), w=w)
def tri(p3, w3, col):
    for p, w in zip(p3, w3):
        V.append(p); C.append(col)
        bs = [idx[b] for b, _ in w] + [0] * (4 - len(w)); ws = [x for _, x in w] + [0.] * (4 - len(w))
        BI.append(bs[:4]); BW.append(ws[:4])
    F.append([len(V) - 3, len(V) - 2, len(V) - 1])
def tube(rings, colf):
    """rings in order; colf(k, side, lower) -> colour of the quad between ring k and k+1"""
    for k in range(len(rings) - 1):
        A, Bq = rings[k], rings[k + 1]
        for i in range(SIDES):
            j = (i + 1) % SIDES; lower = (A["p"][i][1] + A["p"][j][1]) / 2 < (A["p"][:, 1].mean())
            col = colf(k, i, lower)
            # outward winding for Unity (clockwise front faces seen from outside)
            tri([A["p"][i], Bq["p"][i], Bq["p"][j]], [A["w"], Bq["w"], Bq["w"]], col)
            tri([A["p"][i], Bq["p"][j], A["p"][j]], [A["w"], Bq["w"], A["w"]], col)
def cap(rg, apex, w_apex, col, flip):
    for i in range(SIDES):
        j = (i + 1) % SIDES
        if flip: tri([rg["p"][i], rg["p"][j], apex], [rg["w"], rg["w"], w_apex], col)
        else: tri([rg["p"][j], rg["p"][i], apex], [rg["w"], rg["w"], w_apex], col)
def J(*bw): return list(bw)
def mid(a, b): return [(a, .5), (b, .5)]

# torso: rump ring (pelvis), rings at T1..T9 joints, shoulder ring at N1; slim build from the target refs
spine_pts = [pos[idx["Hips"]] - [0, 0, .022], pos[idx["Hips"]]] + [pos[idx[n]] for n in SPINE_T] + [pos[idx["Neck_1"]]]
spine_w = [J(("Hips", 1.)), J(("Hips", 1.)), mid("Hips", SPINE_T[0])] + [mid(SPINE_T[k - 1], SPINE_T[k]) for k in range(1, NT)] + [mid(SPINE_T[-1], "Neck_1")]
HW = [.020, .030, .031, .030, .028, .026, .027, .030, .033, .034, .032, .026]   # half widths: rump -> shoulders
HH = [.026, .042, .043, .042, .040, .039, .042, .047, .052, .055, .054, .044]   # half heights
DROP = [.40, .70, .75, .78, .80, .80, .82, .84, .86, .86, .82, .72]              # ring centre below the spine, x HH
tor = []
for k, (p, w) in enumerate(zip(spine_pts, spine_w)):
    a, b = spine_pts[max(k - 1, 0)], spine_pts[min(k + 1, len(spine_pts) - 1)]
    tor.append(ring(np.array(p) - [0, DROP[k] * HH[k], 0], b - a, HW[k], HH[k], w))
def torso_col(k, i, lower):
    if lower and k >= 8: return WHITE                       # bib
    if lower and k >= 2: return ORANGE * 1.05 if k % 2 else ORANGE
    return STRIPE if (k % 2 == 1 and not lower and 1 <= k <= 9) else ORANGE
tube(tor, torso_col)
cap(tor[0], tor[0]["p"].mean(0) - [0, 0, .01], J(("Hips", 1.)), ORANGE, False)
# neck: rings at N1..N3 joints and the head joint
nk_pts = [pos[idx["Neck_1"]], pos[idx["Neck_2"]], pos[idx["Neck_3"]], pos[idx["Head"]]]
nk_w = [mid(SPINE_T[-1], "Neck_1"), mid("Neck_1", "Neck_2"), mid("Neck_2", "Neck_3"), mid("Neck_3", "Head")]
nk_r = [(.024, .032), (.021, .026), (.020, .024), (.020, .023)]
nk_drop = [.65, .55, .5, .45]
nkr = []
for k, (p, w) in enumerate(zip(nk_pts, nk_w)):
    a, b = nk_pts[max(k - 1, 0)], nk_pts[min(k + 1, 3)]
    nkr.append(ring(np.array(p) - [0, nk_drop[k] * nk_r[k][1], 0], b - a, nk_r[k][0], nk_r[k][1], w))
tube([tor[-1]] + nkr, lambda k, i, lower: WHITE if lower else (STRIPE if k == 1 else ORANGE))
# head: rings H1..H5 along the head bone (back of skull -> nose), all on Head
hp, ht = pos[idx["Head"]], tip[idx["Head"]]; hd = ht - hp
H = [(.00, .022, .024, -.004), (.22, .029, .028, .002), (.45, .027, .025, .000), (.72, .016, .015, -.010), (.92, .009, .009, -.012)]
hr = [ring(hp + f * hd + [0, dy, 0], hd, rx, ry, J(("Head", 1.))) for f, rx, ry, dy in H]
def head_col(k, i, lower):
    if k >= 2 and lower: return WHITE                       # muzzle / chin
    return STRIPE if (k == 0 and not lower) else ORANGE
tube([nkr[-1]] + hr, lambda k, i, lower: head_col(k - 1, i, lower) if k >= 1 else ORANGE)
cap(hr[-1], hp + hd * 1.0 + [0, -.012, 0], J(("Head", 1.)), PINK, True)
# forehead diamond (white) and yellow-green eyes, flat on the head surface
def diamond(c, u, v, su, sv, col, bone, lift):
    n = np.cross(u, v); n /= np.linalg.norm(n); c = c + n * lift
    pts = [c + u * su, c + v * sv, c - u * su, c - v * sv]; w = J((bone, 1.))
    tri([pts[0], pts[1], pts[2]], [w] * 3, col); tri([pts[0], pts[2], pts[3]], [w] * 3, col)
top = hp + .30 * hd + [0, .028, 0]
diamond(top, np.array([0, 0, 1.]), np.array([1., 0, 0]), .011, .006, WHITE, "Head", .0015)
for sd in "LR":
    e = np.array(eyes[sd]); out = np.array([np.sign(e[0]), .25, .55]); out /= np.linalg.norm(out)
    u = np.cross(out, [0, 1, 0]); u /= np.linalg.norm(u); v = np.cross(u, out)
    diamond(e + out * .006, v, u, .0065, .0055, EYE, "Head", .0)
    diamond(e + out * .0068, v, u, .0055, .0012, PUPIL, "Head", .0)
# ears: three-sided pyramids, base on Ear1, tip on Ear2
for sd in "LR":
    a, t = pos[idx["Ear_" + sd]], tip[idx["Ear_" + sd]]
    d = t - a; x = np.array([1., 0, 0]); fw = np.array([0, 0, 1.])
    base = [a + fw * .010, a - fw * .008 + x * .006, a - fw * .008 - x * .006]
    wb = wt = J(("Ear_" + sd, 1.))
    for i in range(3):
        col = PINK if i == 0 else ORANGE
        p, q = base[i], base[(i + 1) % 3]
        if sd == "L": tri([p, t, q], [wb, wt, wb], col)
        else: tri([q, t, p], [wb, wt, wb], col)
# tail: rings t0..t14 at the tail joints (t0 = Tail01 start)
tpts = [pos[idx["Tail_%02d" % k]] for k in range(1, 15)] + [tip[idx["Tail_14"]]]
tw_ = [mid("Hips", "Tail_01")] + [mid("Tail_%02d" % k, "Tail_%02d" % (k + 1)) for k in range(1, 14)] + [J(("Tail_14", 1.))]
tr = []
for k, (p, w) in enumerate(zip(tpts, tw_)):
    a, b = tpts[max(k - 1, 0)], tpts[min(k + 1, 14)]
    r = .012 - .006 * k / 14
    tr.append(ring(np.array(p), b - a, r, r, w))
tube(tr, lambda k, i, lower: STRIPE if k % 3 == 1 else ORANGE)
cap(tr[-1], tip[idx["Tail_14"]] + (tpts[-1] - tpts[-2]) * .3, J(("Tail_14", 1.)), STRIPE, True)
cap(tr[0], tpts[0] + (tpts[0] - tpts[1]) * .3, mid("Hips", "Tail_01"), ORANGE, False)
# legs: a ring at every joint; paws white
def leg(chain, radii, white_from):
    pts = [pos[idx[n]] for n in chain] + [tip[idx[chain[-1]]]]
    ws = [J((chain[0], 1.))] + [mid(chain[k - 1], chain[k]) for k in range(1, len(chain))] + [J((chain[-1], 1.))]
    rg = []
    for k, (p, w) in enumerate(zip(pts, ws)):
        a, b = pts[max(k - 1, 0)], pts[min(k + 1, len(pts) - 1)]
        rx, ry = radii[k]
        drop = [0, .008][k >= len(pts) - 2]                   # toe rings sit on the pads, not around the toe joint
        rg.append(ring(np.array(p) - [0, drop, 0], b - a, rx, ry, w))
    tube(rg, lambda k, i, lower: WHITE if k >= white_from else (STRIPE if k == 1 and not lower else ORANGE))
    cap(rg[0], pts[0] + (pts[0] - pts[1]) * .15, ws[0], ORANGE, False)
    cap(rg[-1], pts[-1] + (pts[-1] - pts[-2]) * .25, ws[-1], WHITE, True)
for sd in "LR":
    leg(["Humerus_" + sd, "Forearm_" + sd, "Carpus_" + sd, "Paw_F_" + sd],
        [(.017, .022), (.011, .012), (.008, .008), (.010, .007), (.009, .006)], 2)
    leg(["Femur_" + sd, "Tibia_" + sd, "Tarsus_" + sd, "Paw_H_" + sd],
        [(.020, .028), (.014, .016), (.008, .009), (.010, .007), (.009, .006)], 2)

V = np.array(V); C = np.clip(np.array(C), 0, 1); BI = np.array(BI); BW = np.array(BW); F = np.array(F)
BW /= BW.sum(1, keepdims=True)
# winding check: faces should point away from the nearest bone segment (outward); flip any that point in
def seg_dist(p, a, b):
    d = b - a; u = np.clip(((p - a) @ d) / max(d @ d, 1e-12), 0, 1); return a + u * d
cen = V[F].mean(1); nrm = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
inward = 0
for f in range(len(F)):
    b = BI[F[f, 0], np.argmax(BW[F[f, 0]])]
    q = seg_dist(cen[f], pos[b], tip[b] if np.linalg.norm(tip[b] - pos[b]) > 1e-5 else pos[b] + [0, 0, 1e-3])
    # same convention as the other cats' meshes: the right-handed cross product points outward
    if nrm[f] @ (cen[f] - q) < 0: F[f] = F[f, [0, 2, 1]]; inward += 1
print("ring body: verts", len(V), "tris", len(F), "(re-wound %d)" % inward)

with open(os.path.join(OUT, "SniperMesh.bytes"), "wb") as fo:
    fo.write(b"SNPR"); fo.write(struct.pack("<ii", 4, NB))
    for i, nm in enumerate(names):
        e = nm.encode(); fo.write(struct.pack("<B", len(e))); fo.write(e)
        fo.write(struct.pack("<i", int(par[i]))); fo.write(struct.pack("<fff", *pos[i])); fo.write(struct.pack("<fff", *tip[i]))
    fo.write(struct.pack("<i", len(V))); fo.write(V.astype("<f4").tobytes())
    fo.write((np.c_[C, np.ones(len(V))] * 255 + .5).astype("u1").tobytes())
    fo.write(BI.astype("u1").tobytes()); fo.write(BW.astype("<f4").tobytes())
    Fi = F.reshape(-1); fo.write(struct.pack("<i", Fi.size)); fo.write(Fi.astype("<i4").tobytes())
    for i in range(NB):   # bind = the rest pose (identity rotations at the joint)
        fo.write(np.eye(3).astype("<f4").tobytes()); fo.write(pos[i].astype("<f4").tobytes())

sk2 = dict(note="Basic skeleton 2 (generated by tools/skeleton2.py): ring-model layout, one bone per ring span.",
           bones=[dict(name=b["name"], parent=b["parent"], pos=[round(float(v), 6) for v in b["pos"]],
                       tip=[round(float(v), 6) for v in b["tip"]]) for b in B],
           joints=joints, joint_list=[dict(bone=n, **joints[n]) for n in names],
           eyes=sk0["eyes"], rings=dict(spine=SPINE_T, neck=["Neck_1", "Neck_2", "Neck_3"],
                                         head=["H1", "H2", "H3", "H4", "H5"], tail=["t%d" % k for k in range(15)], note="ring names describe the stand-in mesh only; bone names are the fixed contract set"))
json.dump(sk2, open(os.path.join(OUT, "skeleton.json"), "w"), indent=1)
print("skeleton 2:", NB, "bones ->", OUT)

# ------------------------------------------------------------------ world poses for tools/clipsolve.py (any rig's rest)
REFD = os.path.join(sl.ROOT, "tools", "ref", "skel2"); os.makedirs(REFD, exist_ok=True)
def dump(clip, fps, loop, name):
    T = clip["period"]; n = int(round(T * fps)) + (0 if loop else 1)
    RW, PW = [], []
    for k in range(n):
        Rw0, Pw0 = base_pose(clip, k / fps); _, _, Rw, Pw = pose2(Rw0, Pw0); RW.append(Rw); PW.append(Pw)
    np.savez_compressed(os.path.join(REFD, "poses_%s.npz" % name), Rw=np.array(RW), Pw=np.array(PW), fps=fps, loop=loop,
                        period=T, names=np.array(names), pos=pos, tip=tip, box=json.dumps(clip.get("box")))
dump(walk, 30, True, "walk"); dump(hes, 20, False, "hesitate")
print("world poses ->", REFD)
