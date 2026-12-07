"""Bake the in-game pose editor's export (sniper_corrections.json) into Assets/Sniper/Data/walk.json.
Each correction is an Euler offset (deg) multiplied onto the bone's keyed local rotation plus a position offset
(metres, Sniper's body space: X right, Y up, Z forward) added to its position, blended between keys with the same ease-in/out loop
interpolation the game uses (PoseEditor.Eval). Physics tuning (if changed in game) replaces walk.json physics.
   python3 tools/apply_corrections.py sniper_corrections.json [--keys 48]
"""
import sys, json, os
import numpy as np
import sniperlib as sl
from sniperlib import *

corr = json.load(open(sys.argv[1]))
nk = int(sys.argv[sys.argv.index("--keys") + 1]) if "--keys" in sys.argv else 48
walkp = os.path.join(DATA, "walk.json"); walk = json.load(open(walkp)); T = walk["period"]

def ev(keys, t):
    if len(keys) == 1: return keys[0][1:]
    ts = [k[0] for k in keys]; n = len(keys)
    i1 = 0
    while i1 < n and ts[i1] <= t: i1 += 1
    i0 = (i1 - 1) % n; i1 %= n
    span = ts[i1] - ts[i0]; span = span + T if span <= 0 else span
    u = t - ts[i0]; u = u + T if u < 0 else u
    s = min(max(u / max(1e-4, span), 0), 1); s = s * s * (3 - 2 * s)
    return [a + (b - a) * s for a, b in zip(keys[i0][1:], keys[i1][1:])]

sk, names, idx, parent, pos, tip = load_skeleton()
stride = 4 if corr.get("format") == "sniper-corrections-1" else 7
JL = sk.get("joints", {})
def clamp_joint(bone, R):
    """local Euler of R, clamped to the joint's range of motion like the game's pose editor (JointLimits.Clamp)"""
    e = np.array(R_to_euler(R), float)
    alt = (np.array([180 - e[0], e[1] + 180, e[2] + 180]) + 180) % 360 - 180
    if abs(alt[1]) + abs(alt[2]) < abs(e[1]) + abs(e[2]): e = alt
    if bone in JL and corr.get("limits", True): e = np.clip(e, JL[bone]["min"], JL[bone]["max"])
    return R_to_euler(euler_to_R(e))
curves = {(c["bone"], c["prop"]): c for c in walk["curves"]}
times = np.arange(nk) * T / nk
moves = []
for b in corr["bones"]:
    k = np.array(b["k"], float).reshape(-1, stride)
    if stride == 4: k = np.hstack([k, np.zeros((len(k), 3))])
    k = k[np.argsort(k[:, 0])].tolist()
    kr = [r[:4] for r in k]; kp = [[r[0]] + r[4:] for r in k]
    if abs(corr.get("period", T) - T) > 1e-3: print("note: corrections were made on a %.3fs loop, walk is %.3fs" % (corr["period"], T))
    E = []
    for t in times:
        e = [hermite(np.array(curves[(b["bone"], "localEulerAnglesRaw." + a)]["k"]).reshape(-1, 4), t)
             if (b["bone"], "localEulerAnglesRaw." + a) in curves else 0.0 for a in "xyz"]
        E.append(clamp_joint(b["bone"], euler_to_R(e) @ euler_to_R(ev(kr, t))))
    E = np.degrees(np.unwrap(np.radians(np.array(E)), axis=0))
    for c, a in enumerate("xyz"):
        keys = cyclic_keys(times, E[:, c], T)
        curves[(b["bone"], "localEulerAnglesRaw." + a)] = dict(bone=b["bone"], prop="localEulerAnglesRaw." + a, k=[round(float(x), 6) for x in keys.flatten()])
    if any(abs(x) > 1e-7 for r in kp for x in r[1:]): moves.append((b["bone"], kp))
    print("baked", b["bone"], len(k), "keys")
# moves are in Sniper's body space; turn them into parent-local offsets using the parent's rotation at each time
# (rotations only: the game applies moves after all rotation corrections, before physics)
sl.PARENT_CACHE = parent
Rpar = [fk(parent, pos, eval_clip(dict(curves=list(curves.values())), names, idx, pos, t)[0])[0] for t in times]
for bone, kp in moves:
    i = idx[bone]; base = pos[i] - (pos[parent[i]] if parent[i] >= 0 else 0)
    Pv = []
    for ti, t in enumerate(times):
        cur = np.array([hermite(np.array(curves[(bone, "m_LocalPosition." + a)]["k"]).reshape(-1, 4), t)
                        if (bone, "m_LocalPosition." + a) in curves else float(base[c]) for c, a in enumerate("xyz")])
        R = Rpar[ti][parent[i]] if parent[i] >= 0 else np.eye(3)
        Pv.append(cur + R.T @ np.array(ev(kp, t)))
    Pv = np.array(Pv)
    for c, a in enumerate("xyz"):
        keys = cyclic_keys(times, Pv[:, c], T)
        curves[(bone, "m_LocalPosition." + a)] = dict(bone=bone, prop="m_LocalPosition." + a, k=[round(float(x), 6) for x in keys.flatten()])
    print("moved", bone)
walk["curves"] = list(curves.values())
ph = corr.get("physics") or {}
if ph.get("changed"):
    P = walk["physics"]
    P["tail"] = dict(stiff=[round(x, 2) for x in ph["tailStiffness"]], damp=ph["tailDamping"])
    P["ears"] = dict(stiff=ph["earStiffness"], damp=ph["earDamping"]); P["belly"] = dict(stiff=ph["bellyStiffness"], damp=ph["bellyDamping"])
    P["head"] = dict(steady=ph["headSteady"], smooth=ph["headSmooth"])
    if ph.get("spineWave", True):
        P["spine"] = dict(stiff=[round(x, 2) for x in ph["spineStiffness"]], damp=ph["spineDamping"], gain=[round(x, 4) for x in ph["spineGain"]],
                          yaw=ph["waveYaw"], pitch=ph["wavePitch"], roll=ph["waveRoll"])
    else: P["spine"] = {}
    P["legLock"] = ph["legLock"]
    print("physics tuning baked")
walk["note"] = "walk.json with in-game corrections baked in (" + corr.get("saved", "") + ")"
json.dump(walk, open(walkp, "w"), separators=(",", ":"))
