"""Keyframes Sniper's 15 s "hesitates to jump down" clip (no physics) and writes <DATA>/hesitate.json.

Reference: a side-view video (15.23 s) of a cat on top of a box, at the front edge, deciding whether to jump down
about 8 inches. Its beats, read frame by frame (video seconds):
  0.0-2.5    crouched at the edge: forelegs bent, chest low, haunches up, head low and forward peering down,
             tail up in a hook; the left fore paw reaches over the edge and back (1.25-2.0)
  2.5-3.75   rocks back: hind legs fold, rump sinks, still looking down, tail rises straighter
  4.0-4.75   rises: forelegs straighten, head comes up
  4.75-11.5  stands tall: forelegs vertical, hind legs crouched, chest up, head level, small head turns,
             tail low and curving
  11.75-12.0 quick dip and peek down, back up by 12.25
  12.25-13.5 tall again
  13.75-15.0 leans forward and down, neck stretched, gathering to jump, tail rising
All four paws stay planted on the box top (y = 0 in root space; Unity puts the root on the box), except the
reaching paw. Body poses are keyed parameters (pelvis height / pitch, shoulder height, neck, head, tail shape);
every frame is then solved: spine bend to put the shoulders at the keyed height, legs by 2-bone IK to the paws.
The clip runs 15.0 s (video times scaled by 15 / 15.23).  Run:  [SNIPER_CAT=lowpoly] python3 tools/hesitate.py
"""
import json, math, os
import numpy as np
import sniperlib as sl
from sniperlib import *

sk, names, idx, parent, pos, tip = load_skeleton(); sl.PARENT_CACHE = parent
NB = len(names)
VIDEO_T, CLIP_T, FPS = 15.23, 15.0, 20
HEAD_DP = 12.0 if sl.CAT == "lowpoly" else 0.0   # the low-poly head model reads as nose-up at the same head angle
# the Poly cat has long paws and a long neck: the same crouch would fold its elbows flat, so it crouches 60 % as deep
CROUCH_K = float(os.environ.get("CROUCH_K", .6 if sl.CAT == "poly" else 1.0))
BOX_H = 0.203                                     # 8 inches (Unity builds the box; written to the json)
def deg(x): return math.radians(x)
def side_sign(s): return -1.0 if s == "L" else 1.0

SPINE = ["Lumbar6", "Lumbar5", "Lumbar4", "Lumbar3", "Lumbar2", "Lumbar1", "Thoracic5", "Thoracic4", "Thoracic3", "Thoracic2", "Thoracic1"]
NECK = ["Neck4", "Neck3", "Neck2", "Neck1"]
TAIL = ["Tail%02d" % i for i in range(1, 15)]
WTS = np.array([0.6, 0.9, 1.1, 1.2, 1.2, 1.1, 1.0, 0.9, 0.8, 0.7, 0.5]); WTS /= WTS.sum()

# paws: front pads under the shoulders with the toe tips 1 cm from the box edge; hind pads under the hips
_hu, _fe = pos[idx["HumerusR"]], pos[idx["FemurR"]]
PAW_Y = 0.0155
FRONT = {s: np.array([side_sign(s) * (abs(_hu[0]) + .001), PAW_Y, _hu[2] - .008]) for s in "LR"}
# the video cat stands bunched up on the box: hind paws tucked well forward of the hips (front-to-hind paw spacing
# ~75 % of a standing cat's), so the hind legs fold forward under the body and the back rounds
TUCK = float(os.environ.get("HES_TUCK", .065))
HIND = {s: np.array([side_sign(s) * (abs(_fe[0]) + .006), PAW_Y, _fe[2] + .004 + TUCK]) for s in "LR"}
EDGE_Z = FRONT["R"][2] + (tip[idx["ToesFR"]][2] - pos[idx["CarpalR"]][2]) + 0.010
FRONT_REST_Y, HIP_REST_Y = _hu[1], _fe[1]

# ------------------------------------------------------------------ keyed parameters (video seconds)
# pelY: pelvis height offset from rest (m); shZ: shoulders ahead of the front paws (m, sets the pelvis z); pelP: pelvis pitch (+ = nose down); shY: shoulder (humerus) height above
# the box (fraction of the rest height); nk: pitch per neck joint; hP / hY: head world pitch / yaw; hk: hock drop
# (deg, + = hock lower, hind crouch); reach: left fore paw over the edge (0..1); scap: shoulder blades lifted (m,
# standing tall); tail: shape name
TAILS = {
    "hook":   [30, 8, 4, 2, 0, 0, 0, 2, 6, 10, 14, 18, 20, 20],     # up from the rump, tip curls over
    "raised": [40, 10, 5, 3, 1, 1, 0, 0, 1, 3, 6, 9, 12, 14],         # rising, nearly straight
    "low":    [30, -2, -6, -6, -3, 0, 3, 6, 10, 14, 16, 16, 14, 12], # back and down, tip curving up
    "lift":   [28, 4, 1, 0, 0, 2, 4, 8, 11, 14, 16, 16, 14, 12],
}
Z0 = dict(hR=0, eY=0, flick=0, pLy=0, pRy=0)   # micro channels: head roll, ear swivel, tail-tip flick, front paw lifts
P_PEER = dict(pelY=0.000, pelZ=0.012, pelP=8, shY=.76, nk=6, hP=70, hY=0, hk=0, reach=0, ear=8, scap=0.0, shZ=-.020, pLz=0, pRz=0, **Z0)
P_BACK = dict(pelY=-.070, pelZ=-.030, pelP=-10, shY=.80, nk=10, hP=60, hY=0, hk=12, reach=0, ear=6, scap=0.0, shZ=-.045, pLz=-.012, pRz=-.012, **Z0)
P_TALL = dict(pelY=-.068, pelZ=0.0, pelP=-30, shY=float(os.environ.get("HES_TALL_SHY", 1.1)), nk=-19, hP=-2, hY=0, hk=0, reach=0, ear=0, scap=.016, shZ=0.004, pLz=-.012, pRz=-.012, **Z0)
P_DIP = dict(pelY=-.068, pelZ=0.060, pelP=-18, shY=.80, nk=8, hP=56, hY=0, hk=10, reach=0, ear=8, scap=0.0, shZ=-.012, pLz=-.012, pRz=-.012, **Z0)
P_LEAN = dict(pelY=-.064, pelZ=0.035, pelP=-27, shY=1.0, nk=-14, hP=6, hY=0, hk=4, reach=0, ear=6, scap=.014, shZ=0.004, pLz=-.012, pRz=-.012, **Z0)
# neck raises (nk < 0) scaled down: on the edited4 mesh the full raise stood the neck straight up with the head on top
# of the chest; the video's tall cat carries its neck about 60 deg up with the head forward of the chest. Tall
# shoulders 1.1 (front legs straight, chest up); tails rise higher from the rump (video, Dec 2026 edited4 pass)
NK_RAISE = float(os.environ.get("HES_NK_RAISE", .35))
def P(base, **kw): d = dict(base); d.update(kw); return d
# micro-movement pass (video read at 8 fps): a cat's head moves in quick shifts between still holds, so most keys
# carry a 4th value, the move time (s) into the key; before it the previous pose holds. hY - = toward the camera (the
# cat's left side faces it). pLz / pRz: front paw fore-aft (m, + = toward the edge); pLy / pRy: paw lift (m).
KEYS = [  # (video time, params, tail shape[, move time])
    (0.00, P(P_PEER), "hook"),
    (0.30, P(P_PEER, hP=67, nk=11, hY=-3), "hook", .18),                         # small bob down
    (0.55, P(P_PEER, hP=63, nk=11, hY=3, hR=-4), "hook", .18),                    # shift right, tilt
    (0.68, P(P_PEER, hP=62, nk=12, hY=-2, hR=-2, pLy=.012, pLz=.004), "hook", .12),  # left paw shuffles up to the edge
    (0.82, P(P_PEER, hP=60, nk=13, hY=-5, hR=3, pLz=.008), "hook", .14),          # peers lowest over the edge
    (1.10, P(P_PEER, hP=62, nk=13, hY=2, pLz=.008), "hook", .18),
    (1.32, P(P_PEER, hP=64, nk=13, hY=0, pLz=.008, reach=.3, ear=12), "hook", .2),
    (1.60, P(P_PEER, hP=66, nk=14, hR=-5, pLz=.008, reach=1.0, ear=12), "hook", .28),  # paw down over the edge, eyes on it
    (1.88, P(P_PEER, hP=64, nk=14, hR=-6, pLz=.008, reach=1.0, shY=.63, ear=12), "hook"),
    (2.12, P(P_PEER, hP=60, nk=12, hR=-2, pLz=.008, reach=.2), "hook", .24),      # paw comes back
    (2.35, P(P_PEER, hP=52, nk=11), "hook", .2),                                 # head lifts a touch
    (2.62, P(P_PEER, hP=54, shZ=-.030, flick=10), "raised", .25),
    (2.76, P(P_PEER, hP=56, shZ=-.034, pLy=.016, pLz=-.004), "raised", .14),      # front paws step back from the edge
    (2.90, P(P_PEER, hP=58, shZ=-.038, pLz=-.012, pelY=-.030, pelZ=-.010, hk=6), "raised", .14),
    (3.04, P(P_BACK, hP=50, nk=9, hY=-12, pLz=-.012, pRz=-.004, pRy=.016, eY=10), "raised", .14),
    (3.18, P(P_BACK, hP=40, nk=8, hY=-20, hR=4, eY=12), "raised", .14),           # head turns toward the camera
    (3.42, P(P_BACK, hP=50, hY=-8), "raised", .18),
    (3.62, P(P_BACK, hP=48, nk=8, hY=0), "raised", .16),                          # back to the edge
    (3.80, P(P_BACK, shY=.80, hP=14, nk=-2, hY=-10, flick=-12), "raised", .2),    # head pops up, tail-tip flick
    (4.12, P(P_TALL, shY=.90, pelP=-20, hP=12, nk=-10, hY=-4, hk=6), "low", .3),
    (4.45, P(P_TALL, hP=4, nk=-14), "low", .3),                                 # rises tall
    (4.80, P(P_TALL, hP=-2), "low", .25),
    (5.05, P(P_TALL, hP=-4, flick=-10), "low", .2),
    (5.28, P(P_TALL, hP=-12, hY=-4), "low", .18),                                # looks up
    (5.55, P(P_TALL, hP=4, flick=8), "low", .18),
    (6.00, P(P_TALL, hP=-6, hY=-3), "low", .2),
    (6.30, P(P_TALL, hP=8, hY=-8, hR=3), "low", .2),
    (6.80, P(P_TALL, hP=14, hY=-10, hR=4), "low", .25),                          # looks down past the edge
    (7.05, P(P_TALL, hP=16, hY=-12, hR=4, flick=6), "low", .18),
    (7.30, P(P_TALL, hP=-2, hY=-6), "low", .16),
    (7.55, P(P_TALL, hP=8, hY=-2), "low", .18),
    (7.80, P(P_TALL, hP=2), "low", .18),
    (8.05, P(P_TALL, hP=2, hY=-12, eY=10, flick=-14), "low", .16),               # glance at the camera, tail extends
    (8.30, P(P_TALL, hP=-10, hY=-4), "low", .16),
    (8.55, P(P_TALL, hP=6), "low", .16),
    (8.80, P(P_TALL, hP=-8, hY=2), "low", .16),
    (9.05, P(P_TALL, hP=8, hY=-3, flick=14), "low", .16),                        # tail tip hooks up
    (9.30, P(P_TALL, hP=0), "low", .16),
    (9.55, P(P_TALL, hP=-8, hR=-3, flick=-6), "low", .16),
    (9.80, P(P_TALL, hP=8), "low", .16),
    (10.05, P(P_TALL, hP=2), "low", .16),
    (10.30, P(P_TALL, hP=-8, hY=4, flick=8), "low", .16),
    (10.55, P(P_TALL, hP=8), "low", .16),
    (10.80, P(P_TALL, hP=2), "low", .16),
    (11.05, P(P_TALL, hP=2, hY=-12, eY=8), "low", .16),
    (11.30, P(P_TALL, hP=4), "low", .16),
    (11.52, P(P_TALL, hP=26, nk=-8), "low", .2),                                 # quick dip and peek
    (11.80, P(P_DIP), "low", .28),
    (12.00, P(P_DIP, hP=52, hY=-4), "low", .15),
    (12.30, P(P_TALL, hP=8), "low", .3),
    (12.55, P(P_TALL, hP=2, hY=-10, eY=8), "low", .18),
    (12.80, P(P_TALL, hP=12, hY=-4, flick=10), "low", .18),
    (13.05, P(P_TALL, hP=2), "low", .18),
    (13.30, P(P_TALL, hP=12, hY=-3, flick=-8), "low", .18),
    (13.55, P(P_TALL, hP=20, nk=-14), "low", .2),
    (13.85, P(P_LEAN, hP=30, nk=-10), "lift", .3),                               # leans out, eyes on the floor
    (14.05, P(P_LEAN, hP=36, nk=-8, pLy=.016, pLz=-.004), "lift", .15),          # front paws shuffle up to the edge
    (14.20, P(P_LEAN, hP=36, nk=-8, pLz=.004), "lift", .15),
    (14.36, P(P_LEAN, hP=42, nk=-6, hR=-3, pLz=.004, pRy=.016, pRz=-.004), "lift", .15),  # neck furthest out
    (14.52, P(P_LEAN, hP=40, nk=-6, pLz=.004, pRz=.004), "lift", .15),
    (14.72, P(P_LEAN, hP=28, hY=-4, nk=-9, pLz=.004, pRz=.004), "lift", .18),    # small lift of the head
    (15.00, P(P_LEAN, hP=14, nk=-14, pLz=.004, pRz=.004), "lift", .25),
    (15.23, P(P_LEAN, hP=14, nk=-14, pLz=.004, pRz=.004), "lift"),
]
def ease(s): return s * s * (3 - 2 * s)
def params_at(t):
    for (t0, p0, s0, *_), k1 in zip(KEYS, KEYS[1:]):
        t1, p1, s1 = k1[:3]
        if t <= t1:
            d = k1[3] if len(k1) > 3 else t1 - t0; d = min(d, t1 - t0)
            s = ease(min(max((t - (t1 - d)) / d, 0), 1))
            p = {k: p0[k] + (p1[k] - p0[k]) * s for k in p0}
            p["tail"] = np.array(TAILS[s0]) * (1 - s) + np.array(TAILS[s1]) * s
            return p
    p = dict(KEYS[-1][1]); p["tail"] = np.array(TAILS[KEYS[-1][2]], float); return p

# ------------------------------------------------------------------ leg IK (same hinge model as walk.py)
def two_bone(S, W, a, b, pole):
    d = W - S; dist = np.linalg.norm(d); dc = min(max(dist, abs(a - b) + 1e-4), a + b - 1e-4); u = d / dist
    pp = pole - np.dot(pole, u) * u; pp /= np.linalg.norm(pp)
    ca = (a * a + dc * dc - b * b) / (2 * a * dc)
    return S + a * (ca * u + math.sqrt(max(0, 1 - ca * ca)) * pp), dist - (a + b)
def hinge_frames(top, mid, end, S, E, W):
    def nz(v): return v / np.linalg.norm(v)
    u0, l0, u1, l1 = nz(mid - top), nz(end - mid), nz(E - S), nz(W - E)
    n0 = np.cross(u0, l0); n0 = nz(n0) if np.linalg.norm(n0) > 1e-6 else np.array([1.0, 0, 0])
    n1 = np.cross(u1, l1); n1 = nz(n1) if np.linalg.norm(n1) > 1e-6 else n0
    if n1 @ n0 < 0: n1 = -n1
    def fr(a, n): n = nz(n - (n @ a) * a); return np.stack([a, n, np.cross(a, n)], 1)
    return fr(u1, n1) @ fr(u0, n0).T, fr(l1, n1) @ fr(l0, n0).T
OVER = {}
def solve_leg(L, off, s, front, paw, hand_ang, toe_curl=0.0):
    Rw, Pw = fk(parent, pos, L, off); sg = side_sign(s)
    if front: up, lo, h1, h2, toe, pole = "Humerus" + s, "Forearm" + s, "Carpal" + s, "Metacarpal" + s, "ToesF" + s, np.array([sg * .15, 0, -1.0])
    else: up, lo, h1, h2, toe, pole = "Femur" + s, "Tibia" + s, "Hock" + s, "Metatarsal" + s, "ToesH" + s, np.array([sg * .25, 0, 1.0])
    top, mid, end = pos[idx[up]], pos[idx[lo]], pos[idx[h1]]
    a = np.linalg.norm(mid - top); b = np.linalg.norm(end - mid)
    Rh = Rx(deg(hand_ang)); W = paw - Rh @ (pos[idx[toe]] - pos[idx[h1]])
    S = Pw[idx[up]]; E, over = two_bone(S, W, a, b, pole)
    OVER[(s, front)] = max(OVER.get((s, front), -1), over)
    Rup, Rlo = hinge_frames(top, mid, end, S, E, W)
    L[idx[up]] = Rw[parent[idx[up]]].T @ Rup; L[idx[lo]] = Rup.T @ Rlo
    if front: L[idx["ForearmTwist" + s]] = np.eye(3)
    L[idx[h1]] = Rlo.T @ Rh; L[idx[h2]] = np.eye(3)
    L[idx[toe]] = Rx(deg(toe_curl))

def pose(t, p):
    L = np.tile(np.eye(3), (NB, 1, 1)); off = {}
    pel = pos[idx["Pelvis"]] + np.array([0, p["pelY"], 0])
    for sd in "LR":
        sc = idx["Scapula" + sd]; off[sc] = pos[sc] - pos[parent[sc]] + np.array([0, p["scap"], 0])
    off[idx["Pelvis"]] = pel; L[idx["Pelvis"]] = euler_to_R([p["pelP"], 0, 0])
    # spine: total bend found by bisection so the shoulder sits at the keyed height (+ = arch nose down)
    target = PAW_Y + (1 - (1 - p["shY"]) * CROUCH_K) * (FRONT_REST_Y - PAW_Y)
    def set_spine(th):
        for i, n in enumerate(SPINE): L[idx[n]] = euler_to_R([th * WTS[i], 0, 0])
        return fk(parent, pos, L, off)[1][[idx["HumerusL"], idx["HumerusR"]], 1].mean()
    def solve_spine():
        lo_, hi_ = -70.0, 70.0          # more arch (+) lowers the chest
        for _ in range(40):
            mid = .5 * (lo_ + hi_)
            if set_spine(mid) > target: lo_ = mid
            else: hi_ = mid
        set_spine(.5 * (lo_ + hi_))
    # the pelvis slides along z until the shoulders sit shZ ahead of the front paws (the body leans over its legs)
    for _ in range(8):
        solve_spine()
        hz = fk(parent, pos, L, off)[1][[idx["HumerusL"], idx["HumerusR"]], 2].mean()
        pel = pel + np.array([0, 0, FRONT["R"][2] + p["shZ"] - hz]); off[idx["Pelvis"]] = pel
    solve_spine()
    # neck and head; a long-necked cat would push its chin into the box when peering down, so the neck lifts
    # (less pitch per joint) until the chin and nose clear the box top by 1.5 cm
    # the box edge counts as rounded (the clearance ramps off past it) and nk is found by bisection, so the neck
    # moves smoothly as the head crosses the edge instead of popping
    def head_viol(nk):
        for n in NECK: L[idx[n]] = euler_to_R([nk, 0, 0])
        Rw, Pw = fk(parent, pos, L, off)
        L[idx["Head"]] = Rw[idx["Neck1"]].T @ euler_to_R([p["hP"] + HEAD_DP, p["hY"], p["hR"]])
        Rw, Pw = fk(parent, pos, L, off)
        low = [Pw[idx[b]] + Rw[idx[b]] @ (tip[idx[b]] - pos[idx[b]]) for b in ("Head", "Jaw")]
        return max(.015 - 1.2 * max(q[2] - EDGE_Z, 0) - q[1] for q in low)
    nk = p["nk"] * (NK_RAISE if p["nk"] < 0 else 1.0)
    if head_viol(nk) > 0:
        lo_, hi_ = nk - 40, nk
        for _ in range(30):
            mid = .5 * (lo_ + hi_)
            if head_viol(mid) > 0: hi_ = mid
            else: lo_ = mid
        head_viol(lo_)
    for s in "LR": L[idx["Ear1" + s]] = euler_to_R([p["ear"], side_sign(s) * (-4 - p["eY"]), 0])
    FLK = [0] * 9 + [.4, .7, 1, 1, .8]     # the flick lives in the last five tail joints
    for i, n in enumerate(TAIL): L[idx[n]] = Rx(deg(p["tail"][i] + p["flick"] * FLK[i]))
    # legs
    for s in "LR":
        paw = FRONT[s] + np.array([0, p["p%sy" % s], p["p%sz" % s]]); ha = -6.0 + 900 * p["p%sy" % s]; curl = 0.0
        if s == "L" and p["reach"] > 1e-3:
            r = p["reach"]
            paw = paw + np.array([0, 0.030 * math.sin(math.pi * r) - 0.035 * r, 0.050 * r])   # lift, forward over the edge, down past it
            ha = -6 + 40 * r; curl = 25 * r
        solve_leg(L, off, s, True, paw, ha, curl)
        solve_leg(L, off, s, False, HIND[s], -8 - p["hk"])
    return L, off

# ------------------------------------------------------------------ sample, write keys
times = np.arange(0, VIDEO_T + 1e-6, 1 / FPS * VIDEO_T / CLIP_T)
locs, offs = [], []
for t in times:
    p = params_at(t)
    Lk, ok = pose(t, p); locs.append(Lk); offs.append(ok)
tc = times * CLIP_T / VIDEO_T
def keys_open(ts, vs):
    n = len(ts); out = []
    for i in range(n):
        a, b = max(i - 1, 0), min(i + 1, n - 1)
        tan = (vs[b] - vs[a]) / (ts[b] - ts[a])
        out.append([ts[i], vs[i], tan, tan])
    return np.array(out)
def continuous_euler(Rs):
    out = []
    for R in Rs:
        e = np.array(R_to_euler(R), float); alt = np.array([180 - e[0], e[1] + 180, e[2] + 180])
        if out:
            q = out[-1]; d = lambda v: np.abs((v - q + 180) % 360 - 180).sum()
            if d(alt) < d(e): e = alt
            e = q + (e - q + 180) % 360 - 180
        out.append(e)
    return np.array(out)
curves = []
for i, n in enumerate(names):
    E = continuous_euler([Lk[i] for Lk in locs])
    for c, ax in enumerate("xyz"):
        curves.append(dict(bone=n, prop="localEulerAnglesRaw." + ax, k=[round(float(x), 5) for x in keys_open(tc, E[:, c]).flatten()]))
for i in sorted({k for o in offs for k in o}):
    vals = np.array([o[i] for o in offs])
    for c, ax in enumerate("xyz"):
        curves.append(dict(bone=names[i], prop="m_LocalPosition." + ax, k=[round(float(x), 5) for x in keys_open(tc, vals[:, c]).flatten()]))
out = dict(note="Sniper hesitates at a box edge (keyframed, no physics). Generated by tools/hesitate.py.",
           period=CLIP_T, box=dict(height=BOX_H, edge_z=round(float(EDGE_Z), 4), length=0.55, width=0.34), curves=curves)
with open(os.path.join(sl.DATA, "hesitate.json"), "w") as f: json.dump(out, f, separators=(",", ":"))
print("hesitate: keys", len(times), "curves", len(curves), "edge z %.3f" % EDGE_Z,
      "reach (m, + = paw out of reach):", {("%s%s" % (s, "F" if fr else "H")): round(v, 4) for (s, fr), v in OVER.items()})

# ---- joint-limit check (ranges from skeleton.json "joints"), same test as walk.py
JL = sk.get("joints", {}); viol = {}
for i, n in enumerate(names):
    if n not in JL: continue
    def _eb(R):
        e = np.array(R_to_euler(R), float); alt = (np.array([180 - e[0], e[1] + 180, e[2] + 180]) + 180) % 360 - 180
        return e if abs(e[1]) + abs(e[2]) <= abs(alt[1]) + abs(alt[2]) else alt
    E = np.array([_eb(Lk[i]) for Lk in locs])
    for a in range(3):
        lo, hi = JL[n]["min"][a], JL[n]["max"][a]
        over = max(lo - E[:, a].min(), E[:, a].max() - hi, 0)
        if over > 0.5: viol[n + "." + "xyz"[a]] = (round(float(over), 1), round(float(tc[np.argmax(np.maximum(lo - E[:, a], E[:, a] - hi))]), 2))
print("joint limits:", "all keys inside" if not viol else "over by (deg, at s) " + json.dumps(viol))
