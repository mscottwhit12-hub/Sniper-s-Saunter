"""Bakes the skeleton-2 ring stand-in cat and the reference images for the viewer (web/cat.json, web/refs/)."""
import os, sys, json, numpy as np
os.environ["SNIPER_CAT"] = "skel2"; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
WEB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "archive", "viewer")
import sniperlib as sl
from PIL import Image
sk, names, idx, parent, pos, tip = sl.load_skeleton(); sl.PARENT_CACHE = parent
m = sl.load_mesh()
def q_of(R):
    w = np.sqrt(max(0, 1 + R[0,0] + R[1,1] + R[2,2])) / 2
    x = np.sqrt(max(0, 1 + R[0,0] - R[1,1] - R[2,2])) / 2
    y = np.sqrt(max(0, 1 - R[0,0] + R[1,1] - R[2,2])) / 2
    z = np.sqrt(max(0, 1 - R[0,0] - R[1,1] + R[2,2])) / 2
    x = np.copysign(x, R[2,1] - R[1,2]); y = np.copysign(y, R[0,2] - R[2,0]); z = np.copysign(z, R[1,0] - R[0,1])
    q = np.array([x, y, z, w]); return q / np.linalg.norm(q)
def bake(fn, fps, loop, label):
    clip = json.load(open(os.path.join(sl.DATA, fn))); T = clip["period"]
    n = int(round(T * fps)) + (0 if loop else 1)
    Q, P = [], {}
    prev = None
    for k in range(n):
        t = k / fps
        L, offs = sl.eval_clip(clip, names, idx, pos, t)
        qs = np.array([q_of(R) for R in L])
        if prev is not None:   # keep quaternion hemispheres continuous for slerp
            flip = (qs * prev).sum(1) < 0; qs[flip] *= -1
        prev = qs; Q.append(np.round(qs, 4).flatten().tolist())
        for i, v in offs.items(): P.setdefault(int(i), []).extend(np.round(v, 5).tolist())
    return dict(label=label, fps=fps, len=T, loop=loop, frames=n, q=Q, p={str(k): v for k, v in P.items()}, box=clip.get("box"))
data = dict(
    name="Skeleton 2 ring cat",
    bones=[dict(n=names[i], p=int(parent[i]), o=np.round(pos[i] - (pos[parent[i]] if parent[i] >= 0 else 0), 5).tolist(),
                t=np.round(tip[i] - pos[i], 5).tolist()) for i in range(len(names))],
    v=np.round(m["v"], 5).flatten().tolist(), c=(m["c"][:, :3] * 255).round().astype(int).flatten().tolist(),
    bi=m["bi"].flatten().tolist(), bw=np.round(m["bw"], 4).flatten().tolist(),
    clips=[bake("walk.json", 30, True, "Walk"), bake("hesitate.json", 20, False, "Hesitate on a box")])
json.dump(data, open(os.path.join(WEB, "cat.json"), "w"), separators=(",", ":"))
print("cat.json", os.path.getsize(os.path.join(WEB, "cat.json")), "bytes;", len(names), "bones;", len(m["v"]), "verts")
for nm in ("side", "front", "back", "top_good"):
    im = Image.open("/mnt/project-files/sniper-refs/target/%s.jpg" % nm).convert("RGB"); im.thumbnail((900, 900))
    im.save(os.path.join(WEB, "refs", "%s.jpg" % nm), quality=82); print(nm, im.size, os.path.getsize(os.path.join(WEB, "refs", "%s.jpg" % nm)))
