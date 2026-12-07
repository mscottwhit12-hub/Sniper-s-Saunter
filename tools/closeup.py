"""Still closeups for shape work: side head/neck, front, 3/4 above, full side. One pose (clip + physics) per time.
   python3 tools/closeup.py out_dir [t1 t2 ...]   -> out_dir/out_XXXX.png
"""
import sys, os, json, subprocess
import numpy as np
import sniperlib as sl
from sniperlib import *
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
ts = [float(x) for x in sys.argv[2:]] or [0.0]
sk, names, idx, parent, pos, tip = load_skeleton(); sl.PARENT_CACHE = parent
walk = load_walk(); T = walk["period"]; mesh = load_mesh(os.environ.get("MESH")); F = mesh["f"]; FPS = 60
frames = []
for t0 in ts:
    phys = Physics(walk, names, idx, parent, pos, tip)
    n = int(T * FPS) + int(t0 * FPS)
    for f in range(n + 1):
        L, offs = eval_clip(walk, names, idx, pos, (f / FPS) % T); L = phys.step(L, offs, 1 / FPS)
    if os.environ.get("REST"): L = np.array([np.eye(3)] * len(names)); offs = {}
    frames.append(fk(parent, pos, L, offs))
with open(os.path.join(out, "frames.bin"), "wb") as fb:
    for Rw, Pw in frames:
        V = skin(mesh, Rw, Pw, pos); fb.write(V.astype("<f4").tobytes()); fb.write(normals(V, F).astype("<f4").tobytes())
cams = []
for _ in frames:
    if os.environ.get("CAM"):
        e = [float(x) for x in os.environ["CAM"].split(",")]
        cams.append([dict(eye=e[:3], target=e[3:6], fov=e[6], x=0, y=0, w=1280, h=720)]); continue
    cams.append([
        dict(eye=[-.45, .27, .17], target=[0, .25, .17], fov=22, x=0, y=0, w=640, h=360),
        dict(eye=[0, .22, .75], target=[0, .22, .1], fov=20, x=640, y=0, w=640, h=360),
        dict(eye=[.32, .42, .48], target=[0, .26, .19], fov=24, x=0, y=360, w=640, h=360),
        dict(eye=[-1.05, .17, -.02], target=[0, .16, -.02], fov=26, x=640, y=360, w=640, h=360),
    ])
with open(os.path.join(out, "mesh.bin"), "wb") as fo:
    fo.write(F.astype("<u4").tobytes()); fo.write(mesh["c"][:, :3].astype("<f4").tobytes())
json.dump(dict(nv=len(mesh["v"]), ni=int(F.size), frames=len(frames), width=1280, height=720, views=cams[0], camsPerFrame=cams),
          open(os.path.join(out, "scene.json"), "w"))
subprocess.run(["node", os.path.join(os.path.dirname(__file__), "render.js"), out], check=True)
