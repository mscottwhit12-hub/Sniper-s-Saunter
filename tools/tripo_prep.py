"""Import the Tripo cat model (GLB) once: decimate with its UV layout kept, move it into Sniper space
(nose +Z, up +Y, metres, paws on y=0) and save
  tools/ref/tripo_cat.npz        v (UV-split vertices), f, uv, pid (merged position id per vertex)
  Assets/Sniper/Data/SniperTex.jpg  its colour texture
  python3 tools/tripo_prep.py path/to/cat_mesh.glb [target_tris]
Needs: trimesh, pymeshlab (+ libopengl0 on Linux).
"""
import sys, os, shutil, tempfile
import numpy as np, trimesh
HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "Assets", "Sniper", "Data")
src = sys.argv[1]; target = int(sys.argv[2]) if len(sys.argv) > 2 else 40000
SCALE = 0.69          # Tripo cat is 0.444 tall incl. ears -> Sniper's 0.307

g = list(trimesh.load(src).geometry.values())[0]
tmp = tempfile.mkdtemp()
g.export(os.path.join(tmp, "cat.obj"))
import pymeshlab as ml
ms = ml.MeshSet(); ms.load_new_mesh(os.path.join(tmp, "cat.obj"))
ms.meshing_remove_duplicate_vertices()
ms.meshing_decimation_quadric_edge_collapse_with_texture(targetfacenum=target, qualitythr=0.5, extratcoordw=1.0,
                                                         preserveboundary=True, preservenormal=True)
ms.save_current_mesh(os.path.join(tmp, "dec.obj"))
def read_obj(path):   # split vertices wherever position/uv pairs differ (UV seams)
    P, T, key, F = [], [], {}, []
    for ln in open(path):
        if ln.startswith("v "): P.append([float(x) for x in ln.split()[1:4]])
        elif ln.startswith("vt "): T.append([float(x) for x in ln.split()[1:3]])
        elif ln.startswith("f "):
            tri = []
            for w in ln.split()[1:4]:
                a = w.split("/"); k = (int(a[0]) - 1, int(a[1]) - 1)
                if k not in key: key[k] = len(key)
                tri.append(key[k])
            F.append(tri)
    ks = np.array(list(key.keys())); P = np.array(P); T = np.array(T)
    return P[ks[:, 0]], np.array(F), T[ks[:, 1]], ks[:, 0]
V, F, UV, pid = read_obj(os.path.join(tmp, "dec.obj"))
# Tripo: head toward -X, up +Y.  Sniper: nose +Z.  Rotate 90 deg about Y: x' = z, z' = -x
V = np.stack([V[:, 2], V[:, 1], -V[:, 0]], 1) * SCALE
V[:, 1] -= V[:, 1].min()
np.savez_compressed(os.path.join(HERE, "ref", "tripo_cat.npz"), v=V.astype(np.float32), f=F.astype(np.int32),
                    uv=UV.astype(np.float32), pid=pid.ravel().astype(np.int32))
img = g.visual.material.baseColorTexture
img.convert("RGB").save(os.path.join(DATA, "SniperTex.jpg"), quality=92)
nm = getattr(g.visual.material, "normalTexture", None)
if nm is not None: nm.convert("RGB").save(os.path.join(DATA, "SniperNormal.png"))
print("verts", len(V), "positions", pid.max() + 1, "tris", len(F), "bbox", V.min(0).round(3), V.max(0).round(3))
shutil.rmtree(tmp)
