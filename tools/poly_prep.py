"""Third Sniper: the "Cat" model by Poly by Google (CC-BY 3.0), a 594-triangle flat-coloured cat standing with its
tail up. Same treatment as the low-poly cat (its own fitted rig, geodesic weights, helper bones, modelled-pose bind,
walk + hesitate clips); its skeleton view is a simplified linkage (tools/build_linkage.py) instead of real bones.

  1. weld, move into Sniper space (nose +Z, up +Y, paws on y=0, centred in x), scale so the ear tips stand at
     EAR_TOP = 0.29 m, where the fitted rig comes out the size of the other two (so the same gait fits)
  2. one colour per face from its 32 px palette texture (grey coat, white socks and muzzle, pink ears/nose)
  3. split every face into 4, twice (same flat shape and colours): the long leg and tail prisms get enough edge
     rings to bend at the joints
Writes tools/ref/poly/tripo_cat.npz  v, f, pid (= arange), fc (per-face sRGB)
  SNIPER_CAT=poly python3 tools/poly_prep.py "Cat by Poly by Google.glb"
Then (all with SNIPER_CAT=poly; Assets/Sniper/Data/Poly starts as a copy of the low-poly cat's skeleton.json + walk.json):
  python3 tools/fit_tripo.py && python3 tools/build_tripo_mesh.py && python3 tools/build_linkage.py && python3 tools/walk.py
  && python3 tools/hesitate.py
"""
import sys, os
import numpy as np, trimesh
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "ref", "poly"); os.makedirs(OUT, exist_ok=True)
EAR_TOP = float(os.environ.get("EAR_TOP", .29)); SUBDIV = int(os.environ.get("SUBDIV", 2))

g = list(trimesh.load(sys.argv[1]).geometry.values())[0]
img = np.asarray(g.visual.material.baseColorTexture.convert("RGB")) / 255.; H, W = img.shape[:2]
c = g.visual.uv[g.faces].mean(1)
fc = img[np.clip(((1 - c[:, 1]) * H).astype(int), 0, H - 1), np.clip((c[:, 0] * W).astype(int), 0, W - 1)]
V = np.asarray(g.vertices, float); F = np.asarray(g.faces)
_, inv = np.unique(np.round(V, 4), axis=0, return_inverse=True); inv = inv.ravel()
P = np.zeros((inv.max() + 1, 3)); P[inv] = V; F = inv[F]
keep = np.array([len(set(f)) == 3 for f in F]); F, fc = F[keep], fc[keep]
# already nose +Z, up +Y
P[:, 1] -= P[:, 1].min(); P[:, 0] -= .5 * (P[:, 0].min() + P[:, 0].max())
L = P[:, 2].max() - P[:, 2].min()
head = P[P[:, 2] > P[:, 2].max() - .2 * L]
P *= EAR_TOP / head[:, 1].max()
# subdivide (each face -> 4 children, in order, so the colours follow)
for _ in range(SUBDIV):
    edges = {}; NP = [*P]
    def mid(a, b):
        k = (min(a, b), max(a, b))
        if k not in edges: edges[k] = len(NP); NP.append(.5 * (P[a] + P[b]))
        return edges[k]
    NF = []
    for a, b, c_ in F:
        ab, bc, ca = mid(a, b), mid(b, c_), mid(c_, a)
        NF += [[a, ab, ca], [ab, b, bc], [ca, bc, c_], [ab, bc, ca]]
    P = np.array(NP); F = np.array(NF); fc = np.repeat(fc, 4, 0)
print("poly cat: verts", len(P), "faces", len(F), "bbox", P.min(0).round(3), P.max(0).round(3))
np.savez_compressed(os.path.join(OUT, "tripo_cat.npz"), v=P.astype(np.float32), f=F.astype(np.int32),
                    pid=np.arange(len(P), dtype=np.int32), fc=fc.astype(np.float32))
print("->", os.path.join(OUT, "tripo_cat.npz"))
