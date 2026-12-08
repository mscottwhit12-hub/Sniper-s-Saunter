"""Shared maths for Sniper's Python tools. Mirrors Unity exactly where it matters:
- rotations are 3x3 matrices, Unity quaternion product == matrix product
- Unity Euler (localEulerAngles): R = Ry @ Rx @ Rz, degrees
- AnimationCurve keys (t, v, inTangent, outTangent) evaluated as cubic Hermite
"""
import json, os, math
import numpy as np

ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), ".."))
# SNIPER_CAT=lowpoly: every tool reads/writes the low-poly cat's own data (Assets/Sniper/Data/LowPoly, tools/ref/lowpoly)
CAT = os.environ.get("SNIPER_CAT", "")
_CAT_DIR = {"lowpoly": ("LowPoly", "lowpoly"), "poly": ("Poly", "poly"), "skel2": ("Skel2", "skel2")}   # SNIPER_CAT=poly: the Poly by Google cat (linkage skeleton)
DATA = os.path.join(ROOT, "Assets", "Sniper", "Data", *([_CAT_DIR[CAT][0]] if CAT in _CAT_DIR else []))
REF_CAT = os.path.join(ROOT, "tools", "ref", *([_CAT_DIR[CAT][1]] if CAT in _CAT_DIR else []))

def load_skeleton():
    with open(os.path.join(DATA, "skeleton.json")) as f: sk = json.load(f)
    names = [b["name"] for b in sk["bones"]]
    idx = {n: i for i, n in enumerate(names)}
    parent = np.array([-1 if b["parent"] is None else idx[b["parent"]] for b in sk["bones"]])
    pos = np.array([b["pos"] for b in sk["bones"]], float)
    tip = np.array([b["tip"] if b["tip"] else b["pos"] for b in sk["bones"]], float)
    return sk, names, idx, parent, pos, tip

def Rx(a):
    c, s = math.cos(a), math.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
def Ry(a):
    c, s = math.cos(a), math.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
def Rz(a):
    c, s = math.cos(a), math.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])

def euler_to_R(e):
    """Unity Quaternion.Euler(x,y,z) in degrees."""
    x, y, z = np.radians(e)
    return Ry(y) @ Rx(x) @ Rz(z)

def R_to_euler(R):
    x = math.asin(max(-1.0, min(1.0, -R[1, 2])))
    y = math.atan2(R[0, 2], R[2, 2])
    z = math.atan2(R[1, 0], R[1, 1])
    return np.degrees([x, y, z])

def axis_angle(axis, ang):
    a = np.asarray(axis, float); a = a / np.linalg.norm(a)
    K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + math.sin(ang) * K + (1 - math.cos(ang)) * (K @ K)

def from_to(u, v):
    u = u / np.linalg.norm(u); v = v / np.linalg.norm(v)
    c = float(np.dot(u, v)); ax = np.cross(u, v); s = np.linalg.norm(ax)
    if s < 1e-9: return np.eye(3)
    return axis_angle(ax / s, math.atan2(s, c))

def hermite(keys, t):
    """keys: array (n,4) of (time, value, inTan, outTan), sorted. Clamped outside."""
    ts = keys[:, 0]
    if t <= ts[0]: return keys[0, 1]
    if t >= ts[-1]: return keys[-1, 1]
    i = int(np.searchsorted(ts, t, side="right") - 1)
    t0, v0, _, o0 = keys[i]; t1, v1, i1, _ = keys[i + 1]
    dt = t1 - t0; u = (t - t0) / dt
    h00 = 2*u**3 - 3*u**2 + 1; h10 = u**3 - 2*u**2 + u; h01 = -2*u**3 + 3*u**2; h11 = u**3 - u**2
    return h00*v0 + h10*dt*o0 + h01*v1 + h11*dt*i1

def cyclic_keys(times, values, period):
    """Catmull-Rom tangents on a loop. times in [0,period), values same length.
    Returns (n+1,4) with the closing key at t=period equal to the first."""
    n = len(times); out = []
    for i in range(n + 1):
        j = i % n
        tp = times[j - 1] - (period if j == 0 else 0); vp = values[j - 1]
        tn = times[(j + 1) % n] + (period if j == n - 1 else 0); vn = values[(j + 1) % n]
        tan = (vn - vp) / (tn - tp)
        out.append([times[j] + (period if i == n else 0), values[j], tan, tan])
    return np.array(out, float)

def fk(parent, pos, Rloc, Tloc_override=None):
    """Rloc: (nb,3,3) local rotations, rest rotations identity. Returns world R (nb,3,3), world joint positions (nb,3).
    Local offset of bone i = pos[i]-pos[parent] (or override for translated bones)."""
    nb = len(parent); Rw = np.zeros((nb, 3, 3)); Pw = np.zeros((nb, 3))
    for i in range(nb):
        p = parent[i]
        off = pos[i] - (pos[p] if p >= 0 else 0)
        if Tloc_override is not None and i in Tloc_override: off = Tloc_override[i]
        if p < 0: Rw[i] = Rloc[i]; Pw[i] = off
        else: Rw[i] = Rw[p] @ Rloc[i]; Pw[i] = Pw[p] + Rw[p] @ off
    return Rw, Pw

# helper bones (appended after the rig's bones in SniperMesh.bytes): each sits on a limb joint, child of the limb's
# parent, and turns half as far as the limb (mirror of HelperBones.cs). Skin across the hip / shoulder blends through it.
HELPERS = {"HipHelperL": "FemurL", "HipHelperR": "FemurR", "ShoulderHelperL": "HumerusL", "ShoulderHelperR": "HumerusR"}
HELPER_FACTOR = 0.5
def with_helpers(names_all, parents_all, Rw, Pw):
    n0 = len(Rw); ix = {n: i for i, n in enumerate(names_all)}
    Rw = np.concatenate([Rw, np.zeros((len(names_all) - n0, 3, 3))]); Pw = np.concatenate([Pw, np.zeros((len(names_all) - n0, 3))])
    for i in range(n0, len(names_all)):
        d = ix[HELPERS[names_all[i]]]; p = parents_all[i]
        Rw[i] = Rw[p] @ slerpR(np.eye(3), Rw[p].T @ Rw[d], HELPER_FACTOR); Pw[i] = Pw[d]
    return Rw, Pw

def skin(mesh, Rw, Pw, pos):
    """Linear blend skinning. Bindpose = Translate(-restPos), or the mesh's own bind transforms (SNPR v4/v5)."""
    V = mesh["v"]; bi = mesh["bi"]; bw = mesh["bw"]
    if "bone_names" in mesh and len(mesh["bone_names"]) > len(Rw): Rw, Pw = with_helpers(mesh["bone_names"], mesh["bone_parents"], Rw, Pw)
    out = np.zeros_like(V)
    for k in range(4):
        b = bi[:, k]; w = bw[:, k:k+1]
        local = np.einsum("nji,nj->ni", mesh["bindR"][b], V - mesh["bindP"][b]) if "bindR" in mesh else V - pos[b]
        out += w * (np.einsum("nij,nj->ni", Rw[b], local) + Pw[b])
    return out

def normals(V, F):
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    vn = np.zeros_like(V)
    for k in range(3): np.add.at(vn, F[:, k], n)
    return vn / (np.linalg.norm(vn, axis=1, keepdims=True) + 1e-12)

MESH_PATH = os.path.join(DATA, "SniperMesh.bytes")

def load_mesh(path=None):
    import struct
    with open(path or MESH_PATH, "rb") as f: b = f.read()
    o = 0
    def rd(fmt):
        nonlocal o; r = struct.unpack_from("<" + fmt, b, o); o += struct.calcsize("<" + fmt); return r
    assert b[:4] == b"SNPR"; o = 4
    ver, nb = rd("ii")
    bnames, bpar = [], []
    for _ in range(nb):
        (L,) = rd("B"); bnames.append(b[o:o + L].decode()); o += L; bpar.append(rd("i")[0]); rd("fff")
        if ver >= 2: rd("fff")
    (nv,) = rd("i")
    V = np.frombuffer(b, "<f4", nv * 3, o).reshape(nv, 3).astype(float); o += nv * 12
    C = np.frombuffer(b, "u1", nv * 4, o).reshape(nv, 4).astype(float) / 255; o += nv * 4
    BI = np.frombuffer(b, "u1", nv * 4, o).reshape(nv, 4).astype(int); o += nv * 4
    BW = np.frombuffer(b, "<f4", nv * 4, o).reshape(nv, 4).astype(float); o += nv * 16
    (ni,) = rd("i")
    F = np.frombuffer(b, "<i4", ni, o).reshape(-1, 3); o += ni * 4
    out = dict(v=V, c=C, bi=BI, bw=BW, f=F, bone_names=bnames, bone_parents=np.array(bpar))
    if ver in (3, 5): o += nv * 20                       # normals + UVs
    if ver >= 4:                                         # bind pose per bone (the modelled pose)
        bd = np.frombuffer(b, "<f4", nb * 12, o).reshape(nb, 12).astype(float)
        out["bindR"] = bd[:, :9].reshape(nb, 3, 3); out["bindP"] = bd[:, 9:]
    return out

# ---------------------------------------------------------------- quaternions (x,y,z,w like Unity)
def R_to_q(R):
    t = np.trace(R)
    if t > 0:
        s = math.sqrt(t + 1.0) * 2; w = .25 * s
        x = (R[2, 1] - R[1, 2]) / s; y = (R[0, 2] - R[2, 0]) / s; z = (R[1, 0] - R[0, 1]) / s
    elif R[0, 0] > R[1, 1] and R[0, 0] > R[2, 2]:
        s = math.sqrt(1 + R[0, 0] - R[1, 1] - R[2, 2]) * 2; w = (R[2, 1] - R[1, 2]) / s
        x = .25 * s; y = (R[0, 1] + R[1, 0]) / s; z = (R[0, 2] + R[2, 0]) / s
    elif R[1, 1] > R[2, 2]:
        s = math.sqrt(1 + R[1, 1] - R[0, 0] - R[2, 2]) * 2; w = (R[0, 2] - R[2, 0]) / s
        x = (R[0, 1] + R[1, 0]) / s; y = .25 * s; z = (R[1, 2] + R[2, 1]) / s
    else:
        s = math.sqrt(1 + R[2, 2] - R[0, 0] - R[1, 1]) * 2; w = (R[1, 0] - R[0, 1]) / s
        x = (R[0, 2] + R[2, 0]) / s; y = (R[1, 2] + R[2, 1]) / s; z = .25 * s
    return np.array([x, y, z, w])
def q_to_R(q):
    x, y, z, w = q / np.linalg.norm(q)
    return np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])
def slerpR(A, B, t):
    qa, qb = R_to_q(A), R_to_q(B)
    if np.dot(qa, qb) < 0: qb = -qb
    d = min(1.0, float(np.dot(qa, qb)))
    if d > .9995: q = qa + (qb - qa) * t
    else:
        th = math.acos(d); q = (math.sin((1 - t) * th) * qa + math.sin(t * th) * qb) / math.sin(th)
    return q_to_R(q)

# ---------------------------------------------------------------- clip evaluation + physics (mirror of WalkPhysics.cs)
def load_walk(path=None):
    with open(path or os.path.join(DATA, "walk.json")) as f: return json.load(f)

def eval_clip(walk, names, idx, pos, t):
    nb = len(names)
    eul = np.zeros((nb, 3)); off = {}
    for c in walk["curves"]:
        k = np.array(c["k"]).reshape(-1, 4); i = idx[c["bone"]]
        v = hermite(k, t)
        prop, ax = c["prop"].rsplit(".", 1); a = "xyz".index(ax)
        if prop.startswith("localEuler"): eul[i, a] = v
        else:
            if i not in off: off[i] = None
            off.setdefault(("p", i), {})[a] = v
    L = np.array([euler_to_R(e) for e in eul])
    offs = {}
    for key in list(off):
        if isinstance(key, tuple):
            i = key[1]; base = pos[i] - (pos[PARENT_CACHE[i]] if PARENT_CACHE[i] >= 0 else 0)
            v = base.copy()
            for a, val in off[key].items(): v[a] = val
            offs[i] = v
    return L, offs
PARENT_CACHE = None

def ypr(R):
    """yaw, pitch(+ = nose down), roll of a root-space rotation, degrees (same as WalkPhysics.YPR)."""
    F = R[:, 2]; X = R[:, 0]
    return np.degrees([math.atan2(F[0], F[2]), -math.asin(max(-1, min(1, F[1]))), math.asin(max(-1, min(1, X[1])))])

def two_bone_lock(parent, pos, L, offs, up, lo, hand, Wt, Rh, E0):
    """Re-aim upper/lower bones so `hand` returns to world point Wt with world rotation Rh; elbow plane from E0."""
    Rw, Pw = fk(parent, pos, L, offs)
    S = Pw[up]; a = np.linalg.norm(pos[lo] - pos[up]); b = np.linalg.norm(pos[hand] - pos[lo])
    d = Wt - S; dist = np.linalg.norm(d); dc = min(max(dist, abs(a - b) + 1e-4), a + b - 1e-4); u = d / dist
    pole = (E0 - S); pp = pole - np.dot(pole, u) * u; n = np.linalg.norm(pp)
    pp = pp / n if n > 1e-9 else np.array([0, 0, -1.0])
    ca = (a * a + dc * dc - b * b) / (2 * a * dc)
    E = S + a * (ca * u + math.sqrt(max(0, 1 - ca * ca)) * pp)
    Rup = from_to(Pw[lo] - S, E - S) @ Rw[up]
    L[up] = Rw[parent[up]].T @ Rup
    Rw, Pw = fk(parent, pos, L, offs)
    Rlo = from_to(Pw[hand] - Pw[lo], Wt - Pw[lo]) @ Rw[lo]
    L[lo] = Rw[parent[lo]].T @ Rlo
    Rw, Pw = fk(parent, pos, L, offs)
    L[hand] = Rw[parent[hand]].T @ Rh
    return L

class Physics:
    """Spring chains (tail, ears, belly) + head steadying, in root space. Same maths as WalkPhysics.cs."""
    def __init__(self, walk, names, idx, parent, pos, tip):
        self.cfg = walk["physics"]; self.idx = idx; self.parent = parent; self.pos = pos; self.tip = tip
        tail = ["Tail%02d" % i for i in range(1, 15)]
        self.chains = []
        for i, n in enumerate(tail): self.chains.append((idx[n], self.cfg["tail"]["stiff"][i], self.cfg["tail"]["damp"]))
        for s in "LR": self.chains.append((idx["Ear2" + s], self.cfg["ears"]["stiff"], self.cfg["ears"]["damp"]))
        self.chains.append((idx["Belly"], self.cfg["belly"]["stiff"], self.cfg["belly"]["damp"]))
        self.state = {}; self.headF = None
        sp = self.cfg.get("spine")
        if not sp or len(sp.get("stiff") or []) != 4: sp = None
        self.spine = ["Lumbar%d" % i for i in range(6, 0, -1)] + ["Thoracic%d" % i for i in range(5, 0, -1)] + ["Neck%d" % i for i in range(4, 0, -1)] + ["Head"]
        self.anchor = [3, 8, 11, 15]           # stage nodes along that list: Lumbar3, Thoracic3, Neck4, Head
        self.wave = np.zeros((4, 3)); self.waveV = np.zeros((4, 3)); self.waveInit = False
        self.spcfg = sp; self.legLock = self.cfg.get("legLock", False)
    def spine_wave(self, L, offs, dt):
        """Pelvis leads; a chain of spring-damped stages (loin, chest, neck base, head) follows it with lag.
        Each stage chases the one behind it, so yaw/roll/pitch travel forward along the body as a wave."""
        parent, pos, idx, c = self.parent, self.pos, self.idx, self.spcfg
        Rw, Pw = fk(parent, pos, L, offs)
        drv = ypr(Rw[idx["Pelvis"]])
        if self.legLock:
            lock = []
            for s_ in "LR":
                up, lo, hd = idx["Humerus" + s_], idx["Forearm" + s_], idx["Carpal" + s_]
                lock.append((up, lo, hd, Pw[hd].copy(), Rw[hd].copy(), Pw[lo].copy()))
        if not self.waveInit:
            self.wave[:] = drv; self.waveV[:] = 0; self.waveInit = True; self.drvPrev = drv.copy()
        n = max(1, int(math.ceil(dt * 120 - 1e-6))); hh = dt / n
        for s_ in range(n):
            target = self.drvPrev + (drv - self.drvPrev) * ((s_ + 1) / n)
            for k in range(4):
                tgt = target if k == 0 else self.wave[k - 1]
                kk = c["stiff"][k]; cc = 2 * c["damp"] * math.sqrt(kk)
                a = kk * (tgt - self.wave[k]) - cc * self.waveV[k]
                self.waveV[k] = self.waveV[k] + a * hh; self.wave[k] = self.wave[k] + self.waveV[k] * hh
        self.drvPrev = drv.copy()
        ch = np.array([c["yaw"], c["pitch"], c["roll"]])
        A = [np.zeros(3)] + [c["gain"][k] * ch * (self.wave[k] - drv) for k in range(4)]   # added world angle at pelvis + anchors
        nodes = [-1] + self.anchor
        prev = np.zeros(3)
        for j, name in enumerate(self.spine):
            for q in range(4):
                if nodes[q] <= j <= nodes[q + 1]:
                    f = (j - nodes[q]) / (nodes[q + 1] - nodes[q]); cur = A[q] + (A[q + 1] - A[q]) * f; break
            dlt = cur - prev; prev = cur
            i = idx[name]
            L[i] = L[i] @ euler_to_R([dlt[1], dlt[0], dlt[2]])
        if self.legLock:
            for (up, lo, hd, W0, R0, E0) in lock:
                L = two_bone_lock(parent, pos, L, offs, up, lo, hd, W0, R0, E0)
        return L

    def step(self, L, offs, dt):
        parent, pos, tip = self.parent, self.pos, self.tip
        h = idx_head = self.idx["Head"]
        if self.spcfg: L = self.spine_wave(L, offs, dt)
        Rw, Pw = fk(parent, pos, L, offs)
        Ha = Rw[h]
        if self.headF is None: self.headF = Ha
        self.headF = slerpR(self.headF, Ha, 1 - math.exp(-dt / self.cfg["head"]["smooth"]))
        Hn = slerpR(Ha, self.headF, self.cfg["head"]["steady"])
        L[h] = Rw[parent[h]].T @ Hn
        # every sim bone lags its own animated tip (no compounding), then the chain is rebuilt parent->child
        Rw, Pw = fk(parent, pos, L, offs)
        newW = {}
        for (i, k, z) in self.chains:
            lt = tip[i] - pos[i]; ln = np.linalg.norm(lt)
            T = Pw[i] + Rw[i] @ lt
            if i not in self.state: self.state[i] = [T.copy(), np.zeros(3), T.copy()]
            p, v, Tprev = self.state[i]
            vT = (T - Tprev) / dt
            c = 2 * z * math.sqrt(k); n = max(1, int(math.ceil(dt * 120 - 1e-6))); hh = dt / n
            for s_ in range(n):
                Ts = Tprev + (T - Tprev) * ((s_ + 1) / n)
                a = k * (Ts - p) + c * (vT - v); v = v + a * hh; p = p + v * hh
            d = p - Pw[i]; p = Pw[i] + d / np.linalg.norm(d) * ln
            self.state[i] = [p, v, T]
            newW[i] = from_to(T - Pw[i], p - Pw[i]) @ Rw[i]
        for (i, k, z) in self.chains:          # chains are listed parent-first
            pi = parent[i]
            Rp = newW[pi] if pi in newW else Rw[pi]
            L[i] = Rp.T @ newW[i]
        return L


# ---------------- body volumes (signed distance), shared by build_mesh and build_bones ----------------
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
def sd_prim(pr, p):
    if pr["kind"] == "E": return sdE(p, np.array(pr["a"]), np.array(pr["r"]))
    return sdRC(p, np.array(pr["a"]), np.array(pr["b"]), pr["r1"], pr["r2"])
def sdf_field(prims, p):
    torso = np.full(len(p), 1e3); limbs = np.full(len(p), 1e3)
    for pr in prims:
        d = sd_prim(pr, p)
        if pr["torso"]: torso = smin(torso, d, .035)
        else: limbs = smin(limbs, d, pr["k"])
    return smin(torso, limbs, .016)
