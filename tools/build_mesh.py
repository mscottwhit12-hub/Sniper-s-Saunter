"""Sniper's body mesh: SDF sculpt -> Surface Nets -> Taubin relax -> chain skin weights -> coat colours.
Writes Assets/Sniper/Data/SniperMesh.bytes (skeleton + skinned mesh), loaded by Unity (SniperRigBuilder).
Run after tools/skeleton.py:   python3 tools/build_mesh.py
"""
import struct, math, os
import numpy as np
from sniperlib import load_skeleton, MESH_PATH

sk, names, idx, parent, pos, tip = load_skeleton()
prims = sk["prims"]

def sdE(p, c, r):
    q = p - c; k0 = np.linalg.norm(q / r, axis=-1); k1 = np.linalg.norm(q / (r * r), axis=-1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-9)
def sdRC(p, a, b, r1, r2):
    ba = b - a; l2 = ba @ ba; rr = r1 - r2; a2 = l2 - rr * rr; il2 = 1 / l2
    pa = p - a; y = pa @ ba; z = y - l2; xv = pa * l2 - np.outer(y, ba); x2 = (xv * xv).sum(-1)
    y2 = y * y * l2; z2 = z * z * l2; k = np.sign(rr) * rr * rr * x2
    out = (np.sqrt(np.maximum(x2 * a2 * il2, 0)) + y * rr) * il2 - r1
    out = np.where(np.sign(y) * a2 * y2 < k, np.sqrt(x2 + y2) * il2 - r1, out)
    out = np.where(np.sign(z) * a2 * z2 > k, np.sqrt(x2 + z2) * il2 - r2, out)
    return out
def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k; return np.minimum(a, b) - h * h * k * .25
def sd(pr, p):
    if pr["kind"] == "E": return sdE(p, np.array(pr["a"]), np.array(pr["r"]))
    return sdRC(p, np.array(pr["a"]), np.array(pr["b"]), pr["r1"], pr["r2"])
def field(p):
    torso = np.full(len(p), 1e3); limbs = np.full(len(p), 1e3)
    for pr in prims:
        d = sd(pr, p)
        if pr["torso"]: torso = smin(torso, d, .035)
        else: limbs = smin(limbs, d, pr["k"])
    return smin(torso, limbs, .016)

# ---------------- Surface Nets ----------------
h = .005
lo = np.array([-.095, -.006, -.53]); hi = np.array([.095, .38, .31])
n = np.ceil((hi - lo) / h).astype(int) + 1
g = [lo[i] + np.arange(n[i]) * h for i in range(3)]
P = np.stack(np.meshgrid(*g, indexing="ij"), -1).reshape(-1, 3)
F = field(P).reshape(n)
inside = F < 0
corner = np.array([(c & 1, (c >> 1) & 1, (c >> 2) & 1) for c in range(8)])
edges = [(0, 1), (2, 3), (4, 5), (6, 7), (0, 2), (1, 3), (4, 6), (5, 7), (0, 4), (1, 5), (2, 6), (3, 7)]
cv = np.stack([F[c[0]:n[0]-1+c[0], c[1]:n[1]-1+c[1], c[2]:n[2]-1+c[2]] for c in corner], -1)
m = (cv < 0).sum(-1); act = np.argwhere((m > 0) & (m < 8))
A = cv[act[:, 0], act[:, 1], act[:, 2]]
s = np.zeros((len(act), 3)); cnt = np.zeros(len(act))
for a, b in edges:
    cross = (A[:, a] < 0) != (A[:, b] < 0)
    t = np.where(cross, A[:, a] / np.where(cross, A[:, a] - A[:, b], 1), 0)
    s += cross[:, None] * (corner[a] * (1 - t[:, None]) + corner[b] * t[:, None]); cnt += cross
verts = lo + (act + s / cnt[:, None]) * h
cells = -np.ones(n - 1, int); cells[act[:, 0], act[:, 1], act[:, 2]] = np.arange(len(act))
tris = []
I = inside
for ax in range(3):
    sl0 = [slice(1, n[k] - 1) for k in range(3)]
    sl1 = list(sl0); sl1[ax] = slice(2, n[ax])
    diff = I[tuple(sl0)] != I[tuple(sl1)]
    xs = np.argwhere(diff) + 1
    in0 = I[xs[:, 0], xs[:, 1], xs[:, 2]]
    o = [k for k in range(3) if k != ax]  # the two other axes
    def c(d1, d2):
        q = xs.copy(); q[:, o[0]] -= d1; q[:, o[1]] -= d2; return cells[q[:, 0], q[:, 1], q[:, 2]]
    a_, b_, c_, d_ = c(1, 1), c(0, 1), c(0, 0), c(1, 0)
    quads = np.stack([a_, b_, c_, d_], 1)
    # orient: outward normal = +axis where inside->outside
    want = np.where(in0, 1.0, -1.0)
    nrm = np.cross(verts[quads[:, 1]] - verts[quads[:, 0]], verts[quads[:, 2]] - verts[quads[:, 0]])[:, ax]
    flip = np.sign(nrm) != want
    quads[flip] = quads[flip][:, [0, 3, 2, 1]]
    tris.append(quads[:, [0, 1, 2]]); tris.append(quads[:, [0, 2, 3]])
tris = np.concatenate(tris)
assert (tris >= 0).all()

# Taubin relax
nv = len(verts)
nb_i = np.concatenate([tris[:, 0], tris[:, 1], tris[:, 2], tris[:, 1], tris[:, 2], tris[:, 0]])
nb_j = np.concatenate([tris[:, 1], tris[:, 2], tris[:, 0], tris[:, 0], tris[:, 1], tris[:, 2]])
deg = np.bincount(nb_i, minlength=nv).astype(float)
for it in range(3):
    for f in (.5, -.52):
        avg = np.zeros_like(verts)
        for k in range(3): np.add.at(avg[:, k], nb_i, verts[nb_j, k])
        avg /= deg[:, None]
        verts = verts + (avg - verts) * f
body_nv = len(verts)
# make every triangle face outward (SDF gradient at its centroid)
cen = verts[tris].mean(1); e = 1e-4
grad = np.stack([field(cen + np.eye(3)[k] * e) - field(cen - np.eye(3)[k] * e) for k in range(3)], 1)
fn = np.cross(verts[tris[:, 1]] - verts[tris[:, 0]], verts[tris[:, 2]] - verts[tris[:, 0]])
bad = (fn * grad).sum(1) < 0; tris[bad] = tris[bad][:, [0, 2, 1]]

# ---------------- skin weights ----------------
NB = len(names)
W = np.zeros((body_nv, NB))
def chain_weights(p, chain, sigma=.010):
    segs = [(pos[idx[c]], tip[idx[c]]) for c in chain]
    L = [np.linalg.norm(b - a) for a, b in segs]
    u0 = np.concatenate([[0], np.cumsum(L)])
    best_d = np.full(len(p), 1e9); best_u = np.zeros(len(p))
    for i, (a, b) in enumerate(segs):
        ab = b - a; t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
        d = np.linalg.norm(p - (a + t[:, None] * ab), axis=1)
        better = d < best_d; best_d = np.where(better, d, best_d); best_u = np.where(better, u0[i] + t * L[i], best_u)
    out = np.zeros((len(p), len(chain)))
    for i in range(len(chain)):
        dist = np.maximum(0, np.maximum(u0[i] - best_u, best_u - u0[i + 1]))
        out[:, i] = np.exp(-(dist / sigma) ** 2)
    return out / out.sum(1, keepdims=True)
for pr in prims:
    d = sd(pr, verts)
    wt = np.exp(-np.maximum(d, 0) / pr["tau"])
    if len(pr["bind"]) == 1: W[:, idx[pr["bind"][0]]] += wt
    else:
        cw = chain_weights(verts, pr["bind"], pr.get("sigma") or (.014 if pr["torso"] else .010))
        for i, b in enumerate(pr["bind"]): W[:, idx[b]] += wt * cw[:, i]

# ---------------- coat (Sniper: light ginger tabby, white bib/belly/legs) ----------------
GINGER = np.array([.86, .55, .29]); STRIPE = np.array([.70, .38, .16]); CREAM = np.array([.93, .74, .52])
WHITE = np.array([.96, .94, .90]); PINK = np.array([.90, .56, .58]); EARPINK = np.array([.97, .76, .72])
def coat(p):
    x, y, z = p; ax = abs(x)
    if z > .266 and y > .268 and ax < .008: return PINK                     # nose leather
    muzzle = z > .236 and y < .277 and ax < .026
    chin = z > .2 and y < .262
    bib = z > .09 and z < .235 and y < .212 + (z - .09) * .40 and ax < .035 - (y - .2) * .2   # underside of the neck only
    chest = z > -.02 and y < .17 and ax < .042
    belly = y < .150 and z > -.16 and ax < .040
    fleg = z > .06 and y < .15 and (x * np.sign(x) < .06)                   # front legs white
    hfoot = z < -.12 and z > -.24 and y < .07                                # hind socks
    hfoot_back = z < -.16 and z > -.24 and y < .12 and ax < .05
    if muzzle or chin or bib or chest or belly or fleg or hfoot or hfoot_back: return WHITE
    n = 0.0
    if z < -.215 and y > .05:                                                # tail rings
        along = math.hypot(z + .215, y - .212)
        n = 1.0 if math.sin(along * 70) > .35 else 0.0
    elif z > .18 and y > .25:                                                # head: forehead M, cheek lines
        if y > .305 and math.sin(ax * 270) > .25: n = 1
        if .276 < y < .292 and ax > .033 and math.sin(y * 520) > .4: n = .8
    else:
        dorsal = 1.0 if (ax < .010 and y > .245) else 0.0
        bars = math.sin(z * 80 + y * 25 + math.sin(y * 40) * .6)
        fade = np.clip((y - .15) / .09, 0, 1)
        if y < .14: bars = math.sin(y * 140 + z * 10); fade = .7
        n = max(dorsal * .8, fade if bars > .5 else 0.0)
    c = GINGER * (1 - n * .8) + STRIPE * n * .8
    if y < .17 and n < .5: c = c * .6 + CREAM * .4                         # paler underside of flanks
    return c * (.88 + .14 * np.clip(y / .3, 0, 1))
cols = np.array([coat(p) for p in verts])
# soften the colour edges a touch (1 smoothing pass on colour)
avg = np.zeros_like(cols)
for k in range(3): np.add.at(avg[:, k], nb_i, cols[nb_j, k])
cols = cols * .5 + avg / deg[:, None] * .5

V = [verts]; C = [cols]; T = [tris]; Wl = [W]
def add_part(v, f, col, wrows):
    base = sum(len(x) for x in V)
    V.append(np.asarray(v, float)); T.append(np.asarray(f) + base)
    C.append(np.broadcast_to(np.asarray(col, float), (len(v), 3)).copy() if np.ndim(col) == 1 else np.asarray(col, float))
    Wl.append(np.asarray(wrows, float))
def wrow(d):
    r = np.zeros(NB)
    for k, v in d.items(): r[idx[k]] = v
    return r

# ears: flat-shaded, pink cupped inside, ginger back
for side in "LR":
    e = {k: np.array(v) for k, v in sk["ears"][side].items()}
    e1, e2 = "Ear1" + side, "Ear2" + side
    wb = wrow({"Head": .5, e1: .5}); wm = wrow({e1: .5, e2: .5}); wa = wrow({e2: 1})
    pts = dict(inner=(e["inner"], wb), outer=(e["outer"], wb), back=(e["back"], wb), cup=(e["cup"], wm), apex=(e["apex"], wa))
    ctr = (e["inner"] + e["outer"] + e["back"] + e["apex"]) / 4
    faces = [("inner", "cup", "apex", EARPINK), ("cup", "outer", "apex", EARPINK), ("inner", "outer", "cup", EARPINK * .9),
             ("inner", "back", "apex", GINGER), ("back", "outer", "apex", GINGER * .92), ("inner", "outer", "back", GINGER)]
    for a, b, c, col in faces:
        tri = [pts[a][0], pts[b][0], pts[c][0]]
        nn = np.cross(tri[1] - tri[0], tri[2] - tri[0]); mid = sum(tri) / 3
        outward = mid - ctr
        f = [[0, 1, 2]] if np.dot(nn, outward) > 0 else [[0, 2, 1]]
        if a == "inner" and b == "cup" or a == "cup":   # inner faces point forward (+z)
            f = [[0, 1, 2]] if nn[2] > 0 else [[0, 2, 1]]
        add_part(tri, f, col, [pts[a][1], pts[b][1], pts[c][1]])

# eyes: low-poly spheres bound to Head; amber-green iris with a vertical pupil slit
def sphere(c, r, nu=10, nvv=8, scale=(1, 1, 1)):
    vs = []; fs = []
    for i in range(nvv + 1):
        th = math.pi * i / nvv
        for j in range(nu):
            ph = 2 * math.pi * j / nu
            vs.append([r * math.sin(th) * math.cos(ph) * scale[0], r * math.cos(th) * scale[1], r * math.sin(th) * math.sin(ph) * scale[2]])
    for i in range(nvv):
        for j in range(nu):
            a = i * nu + j; b = i * nu + (j + 1) % nu; c2 = a + nu; d = b + nu
            fs += [[a, c2, b], [b, c2, d]]
    vs = np.array(vs) + c
    fs = np.array(fs)
    # fix winding outward
    nn = np.cross(vs[fs[:, 1]] - vs[fs[:, 0]], vs[fs[:, 2]] - vs[fs[:, 0]])
    out = (vs[fs].mean(1) - c)
    bad = (nn * out).sum(1) < 0; fs[bad] = fs[bad][:, [0, 2, 1]]
    return vs, fs
EYE = np.array([.62, .58, .22]); PUPIL = np.array([.03, .03, .02])
er = sk["eyes"]["radius"]
for side, sgn in (("L", -1), ("R", 1)):
    c = np.array(sk["eyes"][side])
    v, f = sphere(c, er)
    add_part(v, f, EYE, [wrow({"Head": 1})] * len(v))
    d = np.array([sgn * math.sin(math.radians(28)), 0, math.cos(math.radians(28))])
    v, f = sphere(c + d * er * .70, er * .55, 8, 6, (.55, 1.45, .40))
    add_part(v, f, PUPIL, [wrow({"Head": 1})] * len(v))

V = np.concatenate(V); C = np.concatenate(C); T = np.concatenate(T); W = np.concatenate(Wl)
# top-4
order = np.argsort(-W, axis=1)[:, :4]
w4 = np.take_along_axis(W, order, 1); w4 = np.maximum(w4, 0)
s = w4.sum(1, keepdims=True); bad = s[:, 0] < 1e-8
w4[bad] = [1, 0, 0, 0]; order[bad] = idx["Lumbar3"]; s[bad] = 1
w4 = w4 / np.where(s < 1e-8, 1, s)

os.makedirs(os.path.dirname(MESH_PATH), exist_ok=True)
with open(MESH_PATH, "wb") as fo:
    fo.write(b"SNPR"); fo.write(struct.pack("<ii", 2, NB))
    for i, nm in enumerate(names):
        e = nm.encode(); fo.write(struct.pack("<B", len(e))); fo.write(e)
        fo.write(struct.pack("<i", int(parent[i]))); fo.write(struct.pack("<fff", *pos[i])); fo.write(struct.pack("<fff", *tip[i]))
    fo.write(struct.pack("<i", len(V)))
    fo.write(V.astype("<f4").tobytes())
    rgba = np.concatenate([np.clip(C, 0, 1), np.ones((len(C), 1))], 1)
    fo.write((rgba * 255 + .5).astype("u1").tobytes())
    fo.write(order.astype("u1").tobytes())
    fo.write(w4.astype("<f4").tobytes())
    fo.write(struct.pack("<i", T.size)); fo.write(T.astype("<i4").tobytes())
print("verts", len(V), "tris", len(T), "bytes", os.path.getsize(MESH_PATH))
