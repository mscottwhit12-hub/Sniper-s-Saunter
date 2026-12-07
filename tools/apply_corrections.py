"""Bake the in-game pose editor's export (sniper_corrections.json) into Assets/Sniper/Data/walk.json.
Each correction is an Euler offset (deg) multiplied onto the bone's keyed local rotation, blended between keys
with the same ease-in/out loop interpolation the game uses (PoseEditor.Eval).
   python3 tools/apply_corrections.py sniper_corrections.json [--keys 48]
"""
import sys, json, os
import numpy as np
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

curves = {(c["bone"], c["prop"]): c for c in walk["curves"]}
times = np.arange(nk) * T / nk
for b in corr["bones"]:
    k = np.array(b["k"], float).reshape(-1, 4); k = k[np.argsort(k[:, 0])].tolist()
    if abs(corr.get("period", T) - T) > 1e-3: print("note: corrections were made on a %.3fs loop, walk is %.3fs" % (corr["period"], T))
    E = []
    for t in times:
        e = [hermite(np.array(curves[(b["bone"], "localEulerAnglesRaw." + a)]["k"]).reshape(-1, 4), t)
             if (b["bone"], "localEulerAnglesRaw." + a) in curves else 0.0 for a in "xyz"]
        E.append(R_to_euler(euler_to_R(e) @ euler_to_R(ev(k, t))))
    E = np.degrees(np.unwrap(np.radians(np.array(E)), axis=0))
    for c, a in enumerate("xyz"):
        keys = cyclic_keys(times, E[:, c], T)
        curves[(b["bone"], "localEulerAnglesRaw." + a)] = dict(bone=b["bone"], prop="localEulerAnglesRaw." + a, k=[round(float(x), 6) for x in keys.flatten()])
    print("baked", b["bone"], len(k), "keys")
walk["curves"] = list(curves.values())
walk["note"] = "walk.json with in-game corrections baked in (" + corr.get("saved", "") + ")"
json.dump(walk, open(walkp, "w"), separators=(",", ":"))
