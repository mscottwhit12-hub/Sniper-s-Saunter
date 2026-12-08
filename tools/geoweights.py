"""Skin weights computed on the body itself: geodesic voxel binding (after Dionne & de Lasa 2013).

The body is voxelised (winding-number inside test). Every bone seeds the voxels it occupies: its rig segment
(pos->tip) plus the voxels of its real reference bone (pelvis wings, ribs, scapula blade...). A shortest-path search
through the inside voxels gives each voxel its distance to every bone, measured *through the body*, so skin can only
be bound to bones it is connected to through flesh: the inner thigh never binds to the belly or the other leg across
a gap, and the belly never binds to the thigh. Each skin vertex reads the distances one voxel under its surface.

Weights: bones within `band` metres of the nearest one share the vertex, falling off smoothly with the difference
(small band = near-rigid segments with a narrow blend at each joint; larger band = softer joints). Top 4 kept.
"""
import numpy as np, scipy.sparse as sp
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree
import igl

def vnormals(V, F):
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); vn = np.zeros_like(V)
    for k in range(3): np.add.at(vn, F[:, k], n)
    return vn / (np.linalg.norm(vn, axis=1, keepdims=True) + 1e-12)

def compute(P, F, NB, seeds, band, h=.0025, limit=.12, verbose=True, offset=None):
    """P, F: body surface (welded).  seeds: list of (bone index, (n,3) points inside that bone).
    offset: per-bone distance added before the weights (m): >0 makes a bone give up skin it only just reaches, e.g. the
    upper arm and thigh, whose skin over the chest / flank is better carried by the trunk and the shoulder blade.
    Returns W (len(P), NB), each row summing to 1."""
    lo = P.min(0) - 2 * h; hi = P.max(0) + 2 * h
    dims = np.ceil((hi - lo) / h).astype(int) + 1
    ax = [lo[k] + h * np.arange(dims[k]) for k in range(3)]
    G = np.stack(np.meshgrid(*ax, indexing="ij"), -1).reshape(-1, 3)
    S = igl.signed_distance(G, P, F.astype(np.int64), sign_type=igl.SIGNED_DISTANCE_TYPE_FAST_WINDING_NUMBER)[0]
    inside = S < .35 * h
    nid = -np.ones(len(G), int); nid[inside] = np.arange(inside.sum()); NI = int(inside.sum())
    C = G[inside]
    if verbose: print("geo weights: %d inside voxels of %.1f mm" % (NI, h * 1000))
    # 26-neighbour graph over inside voxels
    ijk = np.stack(np.unravel_index(np.where(inside)[0], dims), 1)
    rows, cols, wts = [], [], []
    offs = [(a, b, c) for a in (-1, 0, 1) for b in (-1, 0, 1) for c in (-1, 0, 1) if (a, b, c) > (0, 0, 0)]
    for o in offs:
        q = ijk + o
        ok = (q >= 0).all(1) & (q < dims).all(1)
        j = np.full(len(q), -1); j[ok] = nid[np.ravel_multi_index(q[ok].T, dims)]
        m = j >= 0
        rows.append(np.where(m)[0]); cols.append(j[m]); wts.append(np.full(m.sum(), h * np.linalg.norm(o)))
    A = sp.coo_matrix((np.concatenate(wts), (np.concatenate(rows), np.concatenate(cols))), shape=(NI, NI)).tocsr()
    tree = cKDTree(C)
    # where each skin vertex reads its distances: one voxel in along the inward normal
    N = vnormals(P, F)
    dq, vq = tree.query(P - N * .75 * h)
    D = np.full((len(P), NB), np.inf)
    for b in range(NB):
        pts = [s for bb, s in seeds if bb == b]
        if not pts: continue
        pts = np.concatenate(pts)
        _, src = tree.query(pts)
        src = np.unique(src)
        d = dijkstra(A, directed=False, indices=src, min_only=True, limit=limit)
        D[:, b] = d[vq] + np.linalg.norm(P - C[vq], axis=1)
    if offset is not None: D = D + offset[None, :]
    dmin = D.min(1, keepdims=True)
    x = np.clip(1 - (D - dmin) / np.broadcast_to(band, (NB,))[None, :], 0, 1)   # band: one value or one per bone
    W = x * x * (3 - 2 * x)                      # smoothstep: 1 for the nearest bone, 0 beyond the band
    W[~np.isfinite(W)] = 0
    W /= np.maximum(W.sum(1, keepdims=True), 1e-12)
    if verbose: print("geo weights: unreached vertices %d" % (~np.isfinite(dmin.ravel())).sum())
    return W
