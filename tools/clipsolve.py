"""Re-solves Sniper's clips onto whatever rig the rigging stage currently produces, so a model change flows
through to animation with no hand edits.

Input:  the rig contract (skeleton_contract.json: bone names, parents, rest head/tail in the glTF frame) and the
        clips as world poses on basic skeleton 2 (tools/ref/skel2/poses_*.npz, written by tools/skeleton2.py from
        the tested clips). Bone names are the contract's fixed set; proportions can be anything.
Method, per frame:
  1. every bone points where the same-named skeleton-2 bone points (a world rotation "delta" from the rest pose;
     face bones ride on the head)
  2. the hips move like skeleton 2's, scaled by the new rig's hip height and body length
  3. each leg is re-solved by 2-bone IK (upper + lower bone, keeping the knee / elbow bend plane) so the paw lands
     where skeleton 2's paw lands, mapped onto the new rig (stride scaled by body length, ground contact kept)
Output: clips.json for the viewer: per frame, a world delta quaternion per bone (x, y, z, w; glTF frame) and the
        hips position. The viewer applies local = restWorld(parent)^-1 * delta(parent)^-1 * delta * restWorld.
  python3 tools/clipsolve.py <skeleton_contract.json> <out/clips.json>
"""
import json, math, os, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
contract_path, out_path = sys.argv[1], sys.argv[2]
C = json.load(open(contract_path))
names = [b["name"] for b in C["bones"]]; idx = {n: i for i, n in enumerate(names)}
par = np.array([-1 if b["parent"] is None else idx[b["parent"]] for b in C["bones"]])
H = np.array([b["head"] for b in C["bones"]], float); T = np.array([b["tail"] for b in C["bones"]], float)
NB = len(names)
M = np.diag([-1.0, 1, 1])                                    # Unity (skeleton 2) <-> glTF: mirror x

def nz(v): n = np.linalg.norm(v); return v / n if n > 1e-12 else v
def from_to(u, v):
    u, v = nz(u), nz(v); c = float(u @ v); ax = np.cross(u, v); s = np.linalg.norm(ax)
    if s < 1e-9:
        if c > 0: return np.eye(3)
        p = nz(np.cross(u, [1, 0, 0] if abs(u[0]) < .9 else [0, 1, 0])); return 2 * np.outer(p, p) - np.eye(3)
    k = ax / s; K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]]); a = math.atan2(s, c)
    return np.eye(3) + math.sin(a) * K + (1 - math.cos(a)) * K @ K
def quat(R):
    w = math.sqrt(max(0, 1 + R[0, 0] + R[1, 1] + R[2, 2])) / 2; x = math.sqrt(max(0, 1 + R[0, 0] - R[1, 1] - R[2, 2])) / 2
    y = math.sqrt(max(0, 1 - R[0, 0] + R[1, 1] - R[2, 2])) / 2; z = math.sqrt(max(0, 1 - R[0, 0] - R[1, 1] + R[2, 2])) / 2
    q = np.array([math.copysign(x, R[2, 1] - R[1, 2]), math.copysign(y, R[0, 2] - R[2, 0]), math.copysign(z, R[1, 0] - R[0, 1]), w])
    return q / np.linalg.norm(q)

FACE = {n for n in names if par[idx[n]] >= 0 and names[par[idx[n]]] == "Head" and not n.startswith(("Jaw", "Ear"))}
LEGS = []   # (upper, lower, wrist/hock bone, paw bone)
for sd in "LR":
    LEGS.append(("Humerus_" + sd, "Forearm_" + sd, "Carpus_" + sd, "Paw_F_" + sd))
    LEGS.append(("Femur_" + sd, "Tibia_" + sd, "Tarsus_" + sd, "Paw_H_" + sd))

NECK = [idx[n] for n in ("Neck_1", "Neck_2", "Neck_3") if n in idx]
def Rx(a): c, s_ = math.cos(a), math.sin(a); return np.array([[1, 0, 0], [0, c, -s_], [0, s_, c]])
def even_neck(D, fk):
    """Spread the neck's bend over its three bones, keeping the head joint where it was and the head's own
    orientation, at the same height: skeleton 2 put almost all of the raise into Neck_3, which stood straight up and pulled the
    neck into a column on the edited4 mesh. All three bones get the same pitch change from rest (sagittal plane,
    about the body's x axis), solved so the head joint keeps its height (it may move a little forward or back)."""
    if len(NECK) < 3 or "Head" not in idx: return D
    P = fk(D); hd = idx["Head"]; E = P[hd].copy(); base = P[NECK[0]]
    d = [H[NECK[k + 1] if k < 2 else hd] - H[NECK[k]] for k in range(3)]
    el = lambda v: math.atan2(v[1], v[2])
    cur = [D[NECK[k]] @ d[k] for k in range(3)]
    def end(e0, sl):
        p = base.copy(); R = []
        for k in range(3):
            a = (el(d[k]) + e0 + sl * (k - 1)) - el(cur[k]); r = Rx(-a); R.append(r); p = p + r @ cur[k]
        return p, R
    tot = [el(cur[k]) - el(d[k]) for k in range(3)]
    x = sum(tot) / 3                                  # one even pitch change; it keeps the head joint's height
    for it in range(30):
        f = end(x, 0.0)[0][1] - E[1]
        if abs(f) < 1e-6: break
        g = (end(x + 1e-5, 0.0)[0][1] - E[1] - f) / 1e-5
        if abs(g) < 1e-9: return D
        x = x - f / g
    p, R = end(x, 0.0)
    if abs(p[1] - E[1]) > 2e-3: return D               # no even solution: keep skeleton 2's neck
    D = D.copy()
    for k in range(3): D[NECK[k]] = R[k] @ D[NECK[k]]
    return D

def solve(npz):
    S = np.load(npz)
    sn = [str(x) for x in S["names"]]; si = {n: i for i, n in enumerate(sn)}
    missing = [n for n in names if n not in si]
    if missing: raise SystemExit("clipsolve: skeleton 2 has no bones %s" % missing)
    perm = [si[n] for n in names]
    RW = np.einsum("ij,fbjk,kl->fbil", M, S["Rw"][:, perm], M); PW = S["Pw"][:, perm] @ M
    P2 = S["pos"][perm] @ M; T2 = S["tip"][perm] @ M
    d, d2 = T - H, T2 - P2
    # rest-direction correction per bone (skipped where the two rigs' bones point very differently, e.g. the hips)
    A = []
    for k in range(NB):
        if np.linalg.norm(d[k]) < 1e-5 or np.linalg.norm(d2[k]) < 1e-5 or nz(d[k]) @ nz(d2[k]) < .5: A.append(np.eye(3))
        else: A.append(from_to(d[k], d2[k]))
    hipH, hip2 = H[idx["Hips"]], P2[idx["Hips"]]
    ry = H[idx["Femur_L"]][1] / P2[idx["Femur_L"]][1]
    rz = (H[idx["Humerus_L"]][2] - H[idx["Femur_L"]][2]) / (P2[idx["Humerus_L"]][2] - P2[idx["Femur_L"]][2])
    rz = min(rz, ry)                                          # hips travel no further than the legs can follow
    frames, hips, err = [], [], 0.0
    # stride and paw lift scale with each leg's length (the new rig's legs vs skeleton 2's)
    def leglen(Hs, chain): return sum(np.linalg.norm(Hs[idx[chain[i + 1]]] - Hs[idx[chain[i]]]) for i in range(3))
    RL = {lg[3]: leglen(H, lg) / leglen(P2, lg) for lg in LEGS}
    TOP = {lg[3]: idx[lg[0]] for lg in LEGS}; Z0 = {}
    def paw_target(f, pw, P=None):
        """along the body: where skeleton 2's paw is relative to its shoulder / hip, scaled by leg length; across: the
        new rig's own paw track; height: lift above the ground scaled by leg length"""
        src = PW[f, pw]; rest2 = P2[pw]; r = RL[names[pw]]; top = TOP[names[pw]]
        if pw not in Z0:   # along the body, anchored once on the first frame, then the paw moves as skeleton 2's does
            Z0[pw] = (P[top][2] + (PW[0, pw][2] - PW[0, top][2]) * r) if P is not None else H[pw][2]
        return np.array([H[pw][0] + (src[0] - rest2[0]) * abs(H[pw][0] / rest2[0]),
                         H[pw][1] + (src[1] - rest2[1]) * r,
                         Z0[pw] + (src[2] - PW[0, pw][2]) * r])
    def leg(D, P, up, lo, wr, paw, f, dry):
        u, l, w, pw = idx[up], idx[lo], idx[wr], idx[paw]
        W = paw_target(f, pw, P) + (P[w] - P[pw])
        return np.linalg.norm(W - P[u]) - (np.linalg.norm(H[l] - H[u]) + np.linalg.norm(H[w] - H[l]) - 1e-3)
    for f in range(len(RW)):
        D = np.zeros((NB, 3, 3))
        for k in range(NB):
            if names[k] == "Root": D[k] = np.eye(3)
            elif names[k] in FACE: D[k] = D[idx["Head"]]
            else: D[k] = RW[f, k] @ A[k]
        hp = hipH + (PW[f, idx["Hips"]] - hip2) * np.array([1, ry, rz])
        def fk(D):
            P = np.zeros((NB, 3))
            for k in range(NB):
                p = par[k]
                if p < 0: P[k] = H[k]
                elif names[k] == "Hips": P[k] = hp
                else: P[k] = P[p] + D[p] @ (H[k] - H[p])
            return P
        D = even_neck(D, fk)
        D_in = D.copy(); sink = 0.0
        for it in range(20):                                  # legs that can't reach: the body sinks a little
            D = D_in.copy(); P = fk(D); over = 0.0
            for up, lo, wr, paw in LEGS: over = max(over, leg(D, P, up, lo, wr, paw, f, dry=True))
            if over <= 1e-4 or sink >= .03: break             # at most 3 cm: past that the paw just reaches short
            step = min(over + 5e-4, .03 - sink); sink += step; hp = hp - np.array([0, step, 0])
        P = fk(D)
        for up, lo, wr, paw in LEGS:
            u, l, w, pw = idx[up], idx[lo], idx[wr], idx[paw]
            tgt = paw_target(f, pw, P)
            W = tgt + (P[w] - P[pw])                          # wrist / hock target, carpus and paw keep their pose
            Sx, E0 = P[u], P[l]
            a, b = np.linalg.norm(H[l] - H[u]), np.linalg.norm(H[w] - H[l])
            dv = W - Sx; dist = np.linalg.norm(dv); dc = min(max(dist, abs(a - b) + 1e-4), a + b - 1e-4); ud = dv / dist
            pole = E0 - Sx; pole = pole - (pole @ ud) * ud
            if np.linalg.norm(pole) < 1e-6: pole = np.array([0, 0, 1.0 if up.startswith("Femur") else -1.0])
            pole = nz(pole); ca = (a * a + dc * dc - b * b) / (2 * a * dc)
            E = Sx + a * (ca * ud + math.sqrt(max(0, 1 - ca * ca)) * pole)
            D[u] = from_to(D[u] @ (H[l] - H[u]), E - Sx) @ D[u]
            D[l] = from_to(D[l] @ (H[w] - H[l]), W - E) @ D[l]
            P = fk(D)
            e_ = np.linalg.norm(P[pw] - tgt)
            if e_ > err and os.environ.get("CS_DEBUG"): print("  miss", paw, f, round(e_ * 1e3, 1), "sink", round(sink * 1e3, 1), "tgt", tgt.round(3), "got", P[pw].round(3))
            err = max(err, e_)
        frames.append([round(float(x), 5) for k in range(NB) for x in quat(D[k])])
        hips.append([round(float(x), 5) for x in hp])
    box = json.loads(str(S["box"]))
    if box:   # put the box edge 1 cm past this rig's front toe tips (they stand at the edge in the first frame)
        D0 = np.array(frames[0]).reshape(NB, 4)
        tipz = max(H[idx[n]][2] + 0 for n in ("Paw_F_L", "Paw_F_R"))
        box = dict(box); box["edge_z"] = round(float(tipz + np.linalg.norm(T[idx["Paw_F_L"]] - H[idx["Paw_F_L"]]) + .010), 4)
    return dict(fps=float(S["fps"]), loop=bool(S["loop"]), len=float(S["period"]), frames=frames, hips=hips, box=box), err

out = dict(contract_version=C.get("version"), source=C.get("source"), bones=names, clips=[])
for name, label in (("walk", "Walk"), ("hesitate", "Hesitate on a box")):
    clip, err = solve(os.path.join(HERE, "ref", "skel2", "poses_%s.npz" % name))
    clip["label"] = label; out["clips"].append(clip)
    print("clipsolve: %-9s %d frames, max paw miss %.1f mm" % (name, len(clip["frames"]), err * 1e3))
os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
json.dump(out, open(out_path, "w"), separators=(",", ":"))
print("clipsolve: contract", C.get("version"), "->", out_path, os.path.getsize(out_path), "bytes")
