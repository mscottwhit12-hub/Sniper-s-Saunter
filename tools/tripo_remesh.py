"""Remesh the Tripo cat for clean deformation (run after tripo_prep.py, before build_tripo_mesh.py).

The Tripo sculpt has thin fur fringes and shards under the chest and belly, thin webs where the legs meet the body,
and irregular decimated triangles. They fold and flap when the legs swing. This rebuilds the surface:
  1. signed distance on a voxel grid (fast winding number, so the open Tripo mesh is fine);
  2. morphological opening with a ball of radius R: sheets and webs thinner than 2R vanish, the legs come apart
     from the belly wherever only a thin web joined them. The head keeps its original shape (ears and muzzle are
     thin on purpose), blended in over the neck;
  3. marching cubes, then an isotropic remesh: even triangles, so every joint gets many evenly spaced edge loops;
  4. UVs carried over from the original: each new face takes the UV chart under its centre, and its corners are
     projected onto that chart, so seams split cleanly and the original texture and normal map still fit.
Overwrites tools/ref/tripo_cat.npz (the original is kept as tripo_cat_orig.npz on the first run).
  python3 tools/tripo_remesh.py
"""
import os, shutil
import numpy as np
import igl, scipy.ndimage as nd, scipy.sparse as sp, scipy.sparse.csgraph as cg
from skimage.measure import marching_cubes
import pymeshlab as ml
HERE = os.path.dirname(os.path.abspath(__file__))
REF = os.path.join(HERE, "ref")
H = float(os.environ.get("VOX", .0015))        # voxel size (m)
R = float(os.environ.get("OPEN_R", .007))     # opening radius (m)
EDGE = float(os.environ.get("EDGE", .0042))    # target edge length (m)

orig = os.path.join(REF, "tripo_cat_orig.npz")
if not os.path.exists(orig): shutil.copy(os.path.join(REF, "tripo_cat.npz"), orig)
T = np.load(orig); V = T["v"].astype(float); F = T["f"].astype(np.int64); UV = T["uv"].astype(float); pid = T["pid"]
P = np.zeros((pid.max() + 1, 3)); P[pid] = V; Fm = pid[F]

# 1. signed distance
lo = P.min(0) - 4 * R - 2 * H; hi = P.max(0) + 4 * R + 2 * H
dims = np.ceil((hi - lo) / H).astype(int) + 1
ax = [lo[k] + H * np.arange(dims[k]) for k in range(3)]
G = np.stack(np.meshgrid(*ax, indexing="ij"), -1).reshape(-1, 3)
S = igl.signed_distance(G, P, Fm, sign_type=igl.SIGNED_DISTANCE_TYPE_FAST_WINDING_NUMBER)[0].reshape(dims)
print("grid", dims, "inside voxels", int((S < 0).sum()))

# 2. opening: erode by R (exact, from the SDF), dilate back by R (distance transform of the eroded set)
E = S < -R
dout = nd.distance_transform_edt(~E) * H; din = nd.distance_transform_edt(E) * H
dE = np.where(E, -din, dout)
O = np.maximum(S, dE - R)            # opened shape, never outside the original
Gx, Gy, Gz = np.meshgrid(*ax, indexing="ij")
def sstep(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
head = sstep(Gz, .225, .255) * sstep(Gy, .17, .20)     # head + ears kept as modelled
Fld = head * S + (1 - head) * O
print("voxels removed by opening", int(((S < 0) & (Fld >= 0)).sum()))

# 3. surface, remesh
mv, mf, _, _ = marching_cubes(Fld, 0.0, spacing=(H, H, H)); mv += lo
ms = ml.MeshSet(); ms.add_mesh(ml.Mesh(mv, mf))
ms.meshing_remove_duplicate_vertices(); ms.meshing_remove_unreferenced_vertices()
ms.meshing_remove_connected_component_by_diameter(mincomponentdiag=ml.PercentageValue(5))
ms.meshing_isotropic_explicit_remeshing(iterations=8, targetlen=ml.PureValue(EDGE), adaptive=False)
ms.apply_coord_taubin_smoothing(stepsmoothnum=6)
ms.meshing_repair_non_manifold_edges(); ms.meshing_remove_unreferenced_vertices()
m = ms.current_mesh(); NV = m.vertex_matrix().astype(float); NF = m.face_matrix().astype(np.int64)
print("remeshed: verts", len(NV), "tris", len(NF))

# 4. UVs with seams: chart of each original UV-split face
n = len(V)
A = sp.coo_matrix((np.ones(F.size), (np.r_[F[:, 0], F[:, 1], F[:, 2]], np.r_[F[:, 1], F[:, 2], F[:, 0]])), shape=(n, n))
_, vchart = cg.connected_components(A, directed=False); fchart = vchart[F[:, 0]]
cen = NV[NF].mean(1)
_, cfi, _ = igl.point_mesh_squared_distance(cen, V, F); nfchart = fchart[cfi]
key = {}; outF = np.zeros_like(NF)
for t in range(len(NF)):
    c = nfchart[t]
    for k in range(3):
        kk = (NF[t, k], c)
        if kk not in key: key[kk] = len(key)
        outF[t, k] = key[kk]
ks = np.array(list(key.keys())); outV = NV[ks[:, 0]]; outUV = np.zeros((len(ks), 2))
for c in np.unique(ks[:, 1]):
    sel = np.where(ks[:, 1] == c)[0]; cf = F[fchart == c]
    _, fi, cp = igl.point_mesh_squared_distance(outV[sel], V, cf)
    tri = cf[fi]; bc = igl.barycentric_coordinates(np.ascontiguousarray(cp), np.ascontiguousarray(V[tri[:, 0]]), np.ascontiguousarray(V[tri[:, 1]]), np.ascontiguousarray(V[tri[:, 2]]))
    outUV[sel] = (bc[:, :, None] * UV[tri]).sum(1)
print("UV-split verts", len(outV), "charts used", len(np.unique(ks[:, 1])))
np.savez_compressed(os.path.join(REF, "tripo_cat.npz"), v=outV.astype(np.float32), f=outF.astype(np.int32),
                    uv=outUV.astype(np.float32), pid=ks[:, 0].astype(np.int32))
