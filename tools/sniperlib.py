"""Shared maths for Sniper's Python tools. Mirrors Unity exactly where it matters:
- rotations are 3x3 matrices, Unity quaternion product == matrix product
- Unity Euler (localEulerAngles): R = Ry @ Rx @ Rz, degrees
- AnimationCurve keys (t, v, inTangent, outTangent) evaluated as cubic Hermite
"""
import json, os, math
import numpy as np

ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), ".."))
DATA = os.path.join(ROOT, "Assets", "Sniper", "Data")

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

def skin(mesh, Rw, Pw, pos):
    """Linear blend skinning with bindpose = Translate(-restPos)."""
    V = mesh["v"]; bi = mesh["bi"]; bw = mesh["bw"]
    out = np.zeros_like(V)
    for k in range(4):
        b = bi[:, k]; w = bw[:, k:k+1]
        local = V - pos[b]
        out += w * (np.einsum("nij,nj->ni", Rw[b], local) + Pw[b])
    return out

def normals(V, F):
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    vn = np.zeros_like(V)
    for k in range(3): np.add.at(vn, F[:, k], n)
    return vn / (np.linalg.norm(vn, axis=1, keepdims=True) + 1e-12)

MESH_PATH = os.path.join(ROOT, "Assets", "Sniper", "Data", "SniperMesh.bytes")

def load_mesh():
    import struct
    with open(MESH_PATH, "rb") as f: b = f.read()
    o = 0
    def rd(fmt):
        nonlocal o; r = struct.unpack_from("<" + fmt, b, o); o += struct.calcsize("<" + fmt); return r
    assert b[:4] == b"SNPR"; o = 4
    ver, nb = rd("ii")
    for _ in range(nb):
        (L,) = rd("B"); o += L; rd("i"); rd("fff")
        if ver >= 2: rd("fff")
    (nv,) = rd("i")
    V = np.frombuffer(b, "<f4", nv * 3, o).reshape(nv, 3).astype(float); o += nv * 12
    C = np.frombuffer(b, "u1", nv * 4, o).reshape(nv, 4).astype(float) / 255; o += nv * 4
    BI = np.frombuffer(b, "u1", nv * 4, o).reshape(nv, 4).astype(int); o += nv * 4
    BW = np.frombuffer(b, "<f4", nv * 4, o).reshape(nv, 4).astype(float); o += nv * 16
    (ni,) = rd("i")
    F = np.frombuffer(b, "<i4", ni, o).reshape(-1, 3); o += ni * 4
    return dict(v=V, c=C, bi=BI, bw=BW, f=F)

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
    def step(self, L, offs, dt):
        parent, pos, tip = self.parent, self.pos, self.tip
        h = idx_head = self.idx["Head"]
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
