"""Preview Sniper's walk: evaluates walk.json exactly like Unity (Hermite keys -> Euler -> FK) + the physics
layer, measures paw slide, renders a 4-view video with tools/render.js.
   python3 tools/preview.py out_dir [--poses poses.bin]   (poses.bin = Unity's own dump, used in CI)
"""
import sys, os, json, struct, subprocess, math
import numpy as np
import sniperlib as sl
from sniperlib import *

out = sys.argv[1]; os.makedirs(out, exist_ok=True)
sk, names, idx, parent, pos, tip = load_skeleton(); sl.PARENT_CACHE = parent
walk = load_walk(); T = walk["period"]; v = walk["speed"]
mesh = load_mesh(os.environ.get("MESH"))
FPS = 30; CYC = 2
frames = []   # (Rw, Pw) in root space
if "--poses" in sys.argv:
    b = open(sys.argv[sys.argv.index("--poses") + 1], "rb").read()
    nf, nb = struct.unpack_from("<ii", b, 0); arr = np.frombuffer(b, "<f4", nf * nb * 12, 8).reshape(nf, nb, 12)
    for f in range(nf): frames.append((arr[f, :, :9].reshape(nb, 3, 3).astype(float), arr[f, :, 9:].astype(float)))
    # cross-check Unity against the Python mirror of clip + physics
    phys = Physics(walk, names, idx, parent, pos, tip); n_warm = int(round(T * FPS)); worst = 0; worst_h = -1.0; worst_r = 0
    for f in range(-n_warm, nf):
        L, offs = eval_clip(walk, names, idx, pos, (f / FPS) % T); L = phys.step(L, offs, 1 / FPS)
        if f < 0: continue
        Rw, Pw = fk(parent, pos, L, offs); worst = max(worst, float(np.abs(Pw - frames[f][1][:len(names)]).max())); worst_r = max(worst_r, float(np.abs(Rw - frames[f][0][:len(names)]).max()))
        if "bone_names" in mesh and len(mesh["bone_names"]) > len(names) and frames[f][0].shape[0] == len(mesh["bone_names"]):
            Rh, _ = with_helpers(mesh["bone_names"], mesh["bone_parents"], Rw, Pw)
            worst_h = max(worst_h, float(np.abs(Rh[len(names):] - frames[f][0][len(names):]).max()))
    print("unity_vs_python_max_joint_diff_mm %.2f" % (worst * 1000)); print("unity_vs_python_rig_rot_diff %.4f" % worst_r)
    if worst_h >= 0: print("unity_vs_python_helper_rot_diff %.4f" % worst_h)
else:
    phys = Physics(walk, names, idx, parent, pos, tip)
    n_warm = int(T * FPS)
    for f in range(-n_warm, int(CYC * T * FPS)):
        t = (f / FPS) % T
        L, offs = eval_clip(walk, names, idx, pos, t)
        L = phys.step(L, offs, 1 / FPS)
        if f >= 0: frames.append(fk(parent, pos, L, offs))

# ---- diagnostics: paw slide in world space during contact
pads = ["ToesFL", "ToesFR", "ToesHL", "ToesHR"]
rep = {}
for pn in pads:
    i = idx[pn]
    W = np.array([Pw[i] + [0, 0, v * f / FPS] for f, (Rw, Pw) in enumerate(frames)])
    leg = pn[-2:].replace("FL","LF").replace("FR","RF").replace("HL","LH").replace("HR","RH")
    low = np.array([((f / FPS / T - walk["phases"][leg]) % 1.0) < walk.get("duty_f" if leg[1] == "F" else "duty_h", walk["duty"]) - 0.02 for f in range(len(W))])
    slide = 0; runs = []; start = None
    for f in range(len(W)):
        if low[f] and start is None: start = f
        if (not low[f] or f == len(W) - 1) and start is not None:
            seg = W[start:f]
            if len(seg) > 2: slide = max(slide, np.ptp(seg[:, 2])); runs.append(len(seg))
            start = None
    rep[pn] = dict(min_y=round(float(W[:, 1].min()), 4), max_lift=round(float(W[:, 1].max() - W[:, 1].min()), 4), stance_slide_mm=round(slide * 1000, 1))
print(json.dumps(rep))

# ---- render
F = mesh["f"]; nv = len(mesh["v"])
views = []
def view(label, eye, target, fov, x, y, w=640, h=360): views.append(dict(label=label, eye=eye, target=target, fov=fov, x=x, y=y, w=w, h=h))
fb = open(os.path.join(out, "frames.bin"), "wb")
for f, (Rw, Pw) in enumerate(frames):
    V = skin(mesh, Rw, Pw, pos); z = v * f / FPS; V[:, 2] += z
    N = normals(V, F)
    fb.write(V.astype("<f4").tobytes()); fb.write(N.astype("<f4").tobytes())
fb.close()
# cameras follow the cat; the checkered ground slides past
scene = dict(nv=nv, ni=int(F.size), frames=len(frames), width=1280, height=720, views=[])
cams = []
for f in range(len(frames)):
    z = v * f / FPS
    cams.append([
        dict(eye=[-1.05, .17, z - .02], target=[0, .16, z - .02], fov=26, x=0, y=0, w=640, h=360),
        dict(eye=[0.0, .13, z + 1.25], target=[0, .15, z], fov=24, x=640, y=0, w=640, h=360),
        (dict(eye=[0.001, 1.3, z - .02], target=[0, 0, z - .02], fov=26, x=0, y=360, w=640, h=360) if os.environ.get("TOPVIEW") else
         dict(eye=[.75, .45, z - .85], target=[0, .14, z - .03], fov=28, x=0, y=360, w=640, h=360)),
        dict(eye=[0.0, .08, z + 2.5], target=[0, .14, z], fov=14, x=640, y=360, w=640, h=360),
    ])
with open(os.path.join(out, "mesh.bin"), "wb") as fo:
    fo.write(F.astype("<u4").tobytes()); fo.write(mesh["c"][:, :3].astype("<f4").tobytes())
# render.js takes static views; render per-frame by chunks with camera override
scene["camsPerFrame"] = cams
scene["views"] = cams[0]
json.dump(scene, open(os.path.join(out, "scene.json"), "w"))
subprocess.run(["node", os.path.join(os.path.dirname(__file__), "render.js"), out], check=True)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", str(FPS), "-i", os.path.join(out, "out_%04d.png"),
                "-vf", "drawtext=text='side':x=10:y=10:fontcolor=white:fontsize=18,format=yuv420p", "-c:v", "libx264", "-crf", "20",
                os.path.join(out, "walk_preview.mp4")], check=False)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", str(FPS), "-i", os.path.join(out, "out_%04d.png"),
                "-vf", "select='not(mod(n\\,3))',scale=640:360,tile=4x3", "-frames:v", "1", os.path.join(out, "walk_sheet.png")], check=False)
print("frames", len(frames), "->", out)
