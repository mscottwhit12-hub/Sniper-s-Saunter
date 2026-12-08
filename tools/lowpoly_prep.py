"""Low-poly Sniper: turn the Tripo "low poly" cat (a 317k-triangle mesh with faceted shading baked into its texture)
into a real low-poly mesh: few large flat faces, one flat colour per face, like the reference render.

  1. weld, move into Sniper space (nose +Z, up +Y, paws on y=0, centred in x) and scale so the ear tips stand where
     the Tripo cat's do (Tripo exports are normalised to a 1 m box; its proportions are kept exactly)
  2. classify every source face into a coat region from its texture colour, undoing the baked lighting:
     ginger (orange, and its mauve-brown shadow), white (white, lavender/grey shadow), eye (near black), nose (pink);
     a few rounds of majority voting over neighbouring faces clean up the speckle
  3. quadric edge-collapse decimation to TARGET faces, with the vertices on coat-region borders weighted so the
     eyes, nose, muzzle, bib and tail tip keep their outlines
  4. each low-poly face takes the region of the source surface it covers (area vote; eyes and nose win at 35 %)
Writes tools/ref/lowpoly/tripo_cat.npz  v, f, pid (= arange: welded, no UVs), lab (per face), fc (per-face sRGB)
  SNIPER_CAT=lowpoly python3 tools/lowpoly_prep.py path/to/low-poly-sniper.glb [target_faces]
Then (all with SNIPER_CAT=lowpoly; Assets/Sniper/Data/LowPoly starts as a copy of the Tripo cat's skeleton.json + walk.json):
  python3 tools/fit_tripo.py && python3 tools/build_tripo_mesh.py && python3 tools/build_bones.py && python3 tools/walk.py
"""
import sys, os, tempfile, shutil, colorsys
import numpy as np, trimesh
import igl
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "ref", "lowpoly"); os.makedirs(OUT, exist_ok=True)
src = sys.argv[1]; TARGET = int(sys.argv[2]) if len(sys.argv) > 2 else 2000
EAR_TOP = float(os.environ.get("EAR_TOP", .40)); K = EAR_TOP / .307; TAILTIP = .022 * K; QTHR = float(os.environ.get("QTHR", .7))
# ear tips at 0.40 m: hip and shoulder heights then match the Tripo cat, so both cats walk the same gait (the low-poly cat has the
# bigger head; all its proportions are Tripo's). Zone thresholds below were measured at ear height 0.307 and scale by K.

# region palette (sRGB), read off the reference render's lit faces
NAMES = ["ginger", "white", "eye", "nose"]
PAL = np.array([[222, 170, 104], [238, 238, 244], [24, 22, 28], [196, 28, 70]]) / 255.

g = list(trimesh.load(src).geometry.values())[0]
uv = g.visual.uv; img = np.asarray(g.visual.material.baseColorTexture.convert("RGB")) / 255.
H, W = img.shape[:2]
def tex(u):
    return img[np.clip(((1 - u[:, 1]) * H).astype(int), 0, H - 1), np.clip((u[:, 0] * W).astype(int), 0, W - 1)]
# colour per source face: mean of 4 texture samples (centroid + toward each corner)
UVf = uv[g.faces]
cols = np.mean([tex(UVf.mean(1))] + [tex(.6 * UVf.mean(1) + .4 * UVf[:, k]) for k in range(3)], 0)
hsv = np.array([colorsys.rgb_to_hsv(*c) for c in cols]); hue, sat, val = hsv[:, 0] * 360, hsv[:, 1], hsv[:, 2]
lab = np.ones(len(cols), int)                                                    # white by default
lab[((hue < 60) | (hue >= 340)) & (sat >= .15)] = 0                              # ginger + its mauve shadow
lab[((hue >= 320) | (hue < 12)) & (sat > .55) & (val > .3)] = 3                  # pink nose
lab[val < .22] = 2                                                               # eyes / mouth line

# weld + keep the main body
m = trimesh.Trimesh(g.vertices, g.faces, process=False)
m.merge_vertices(merge_tex=True, merge_norm=True)
parts = m.split(only_watertight=False)
big = max(parts, key=lambda p: len(p.faces))
# map labels onto the kept faces (same face order inside the split? not guaranteed: match by centroid)
from scipy.spatial import cKDTree
_, fi = cKDTree(m.triangles_center).query(big.triangles_center)
flab = lab[fi]
V = big.vertices.copy(); F = big.faces.copy()
# into Sniper space: Tripo already has the nose at +Z and up +Y
V[:, 0] -= (V[:, 0].min() + V[:, 0].max()) / 2
V[:, 1] -= V[:, 1].min()
ear = V[V[:, 2] > V[:, 2].max() - .35 * np.ptp(V[:, 2]), 1].max()
V *= EAR_TOP / ear
print("scale %.4f  bbox %s %s" % (EAR_TOP / ear, V.min(0).round(3), V.max(0).round(3)))

# white only where the reference has it (muzzle/chin, inner ears, bib, belly, tail tip): the texture's lavender shadow
# on the nape, hocks and tail root is baked lighting, not coat
FN = trimesh.Trimesh(V, F, process=False).face_normals; FC = V[F].mean(1)
eyes = FC[flab == 2]; eye_y = np.median(eyes[:, 1]) if len(eyes) else .25
head = (FC[:, 2] > .10 * K) & (FC[:, 1] > .19 * K)
keep = np.where(head, (FN[:, 2] > .2) | (FN[:, 1] < -.3),
                (FN[:, 1] < -.35) | ((FC[:, 2] > .03 * K) & (FN[:, 2] > .25) & (FC[:, 1] > .07 * K)))
flab[(flab == 1) & ~keep] = 0
tail = (FC[:, 2] < -.12 * K) & (FC[:, 1] > .2 * K)
flab[tail & (FC[:, 1] > FC[tail, 1].max() - TAILTIP)] = 1
# majority vote cleanup over face neighbours (eyes/nose only grow into each other's speckle, never vanish)
adj = trimesh.graph.face_adjacency(F)
import scipy.sparse as sp
A = sp.coo_matrix((np.ones(len(adj) * 2), (np.r_[adj[:, 0], adj[:, 1]], np.r_[adj[:, 1], adj[:, 0]])), shape=(len(F),) * 2).tocsr()
for _ in range(4):
    votes = np.stack([A @ (flab == k) for k in range(4)], 1) + 1.5 * np.eye(4)[flab]
    flab = votes.argmax(1)
print("source faces per region:", {NAMES[k]: int((flab == k).sum()) for k in range(4)})

# decimation weight: vertices on region borders resist collapse
vb = np.zeros(len(V))
other = flab[adj[:, 0]] != flab[adj[:, 1]]
e = big.face_adjacency_edges[other]; vb[e.ravel()] = 1
# also the ring around them, so outlines stay smooth polygons rather than one zigzag edge
ring = np.zeros(len(V)); fv = F[np.isin(F, np.where(vb > 0)[0]).any(1)]; ring[fv.ravel()] = 1
q = 1 + 6 * ring + 20 * vb
import pymeshlab as ml
ms = ml.MeshSet()
ms.add_mesh(ml.Mesh(vertex_matrix=V, face_matrix=F, v_scalar_array=q))
SMOOTH = int(os.environ.get("SMOOTH", 20))
if SMOOTH: ms.apply_coord_taubin_smoothing(stepsmoothnum=SMOOTH)   # iron out the source's lumps: clean planes after decimation
EDGE = float(os.environ.get("EDGE", .009)) * K
if EDGE:   # regular facets: isotropic remesh of the smoothed surface (curvature-adaptive), then a final decimation
    ms.meshing_isotropic_explicit_remeshing(iterations=8, adaptive=True, targetlen=ml.PureValue(EDGE), featuredeg=40)
ms.meshing_decimation_quadric_edge_collapse(targetfacenum=TARGET, qualitythr=QTHR, preserveboundary=True, preservenormal=True,
                                            preservetopology=True, optimalplacement=True, planarquadric=True,
                                            qualityweight=not EDGE, autoclean=True)
lm = ms.current_mesh(); LV = lm.vertex_matrix(); LF = lm.face_matrix()
print("low poly: verts", len(LV), "faces", len(LF))

# region per low-poly face: area vote of dense samples of the source surface
srcm = trimesh.Trimesh(V, F, process=False)
pts, sfi = trimesh.sample.sample_surface_even(srcm, 400000, seed=3) if hasattr(trimesh.sample, "sample_surface_even") else trimesh.sample.sample_surface(srcm, 400000)
_, lfi, _ = igl.point_mesh_squared_distance(pts, LV, LF.astype(np.int64))
cnt = np.zeros((len(LF), 4)); np.add.at(cnt, (lfi, flab[sfi]), 1)
llab = cnt.argmax(1)
share = cnt / np.maximum(cnt.sum(1, keepdims=True), 1)
llab[(share[:, 1] > .5)] = 1
llab[share[:, 3] > .35] = 3; llab[share[:, 2] > .35] = 2
empty = cnt.sum(1) == 0
if empty.any():
    c = LV[LF].mean(1); _, nn = cKDTree(c[~empty]).query(c[empty]); llab[empty] = llab[~empty][nn]
# tidy: one round of neighbour majority (eyes/nose kept), then inner ears white (front faces of the ear tips)
lmesh = trimesh.Trimesh(LV, LF, process=False); ladj = lmesh.face_adjacency
LA = sp.coo_matrix((np.ones(len(ladj) * 2), (np.r_[ladj[:, 0], ladj[:, 1]], np.r_[ladj[:, 1], ladj[:, 0]])), shape=(len(LF),) * 2).tocsr()
votes = np.stack([LA @ (llab == k) for k in range(4)], 1) + 1.1 * np.eye(4)[llab]
sm = votes.argmax(1); fix = (llab < 2) & (sm < 2); llab[fix] = sm[fix]
LN = lmesh.face_normals; LC = LV[LF].mean(1)
ear_base = EAR_TOP - .03 * K
llab[(LC[:, 1] > ear_base) & (np.abs(LC[:, 0]) > .018 * K) & (LC[:, 2] > .05 * K) & (LN[:, 2] > .35) & (llab < 2)] = 1
print("low-poly faces per region:", {NAMES[k]: int((llab == k).sum()) for k in range(4)})
np.savez_compressed(os.path.join(OUT, "tripo_cat.npz"), v=LV.astype(np.float32), f=LF.astype(np.int32),
                    pid=np.arange(len(LV), dtype=np.int32), lab=llab.astype(np.int8), fc=PAL[llab].astype(np.float32),
                    palette=PAL.astype(np.float32))
print("->", os.path.join(OUT, "tripo_cat.npz"))
