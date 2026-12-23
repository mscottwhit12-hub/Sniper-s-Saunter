"""One step from the rigging stage's latest build to the viewer's data: run after every rig / mesh change.
  python3 tools/build_viewer_data.py [rig_dir] [out_dir] [--force] [--model-out DIR | --mesh FILE]
Run by hand only (nothing triggers it automatically).
Reads <rig_dir>/skeleton_contract.json + sniper_rigged.glb (default /mnt/project-files/sniper-rig/latest), re-solves the
clips onto that rig (tools/clipsolve.py) and writes <out_dir>/{clips.json, rig.json}. The clips re-solve when the
contract "version" (bones) changes; the mesh reloads when "glb_hash" (mesh, weights, paint) changes. --force does both.
"""
import base64, json, os, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__))
rig = sys.argv[1] if len(sys.argv) > 1 else "/mnt/project-files/sniper-rig/latest"
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, "..", "archive", "viewer")
os.makedirs(out, exist_ok=True)
con = json.load(open(os.path.join(rig, "skeleton_contract.json")))
ver, gh = con.get("version"), con.get("glb_hash")
cur, rj = os.path.join(out, "clips.json"), os.path.join(out, "rig.json")
force = "--force" in sys.argv
def have(path, key):
    try: return json.load(open(path)).get(key)
    except Exception: return None
if force or have(cur, "contract_version") != ver:
    subprocess.run([sys.executable, os.path.join(HERE, "clipsolve.py"), os.path.join(rig, "skeleton_contract.json"), cur], check=True)
else: print("clips already at contract", ver)
if force or have(rj, "contract_version") != ver or have(rj, "glb_hash") != gh:
    glb = open(os.path.join(rig, "sniper_rigged.glb"), "rb").read()
    json.dump({"note": "sniper_rigged.glb from the rigging stage (contract %s), base64" % ver, "contract_version": ver,
               "glb_hash": gh, "glb": base64.b64encode(glb).decode()}, open(rj, "w"))
    print("mesh ->", rj, "glb", gh)
else: print("mesh already at glb", gh)

# the mesh editor's raw mesh: the model stage's mesh.json, stamped with its build id
# --mesh FILE takes a mesh json directly (e.g. the v12 wireframe); its build id is a hash of the file
import hashlib
mo = sys.argv[sys.argv.index("--model-out") + 1] if "--model-out" in sys.argv else "/mnt/project-files/sniper-model/pipeline/out"
mf = sys.argv[sys.argv.index("--mesh") + 1] if "--mesh" in sys.argv else os.path.join(mo, "mesh.json")
if os.path.exists(mf):
    raw = open(mf, "rb").read(); mesh = json.loads(raw)
    man = os.path.join(os.path.dirname(mf), "manifest.json")
    mesh["build_id"] = (json.load(open(man)).get("build_id") if "--mesh" not in sys.argv and os.path.exists(man)
                        else os.path.splitext(os.path.basename(mf))[0] + "-" + hashlib.sha1(raw).hexdigest()[:12])
    json.dump(mesh, open(os.path.join(out, "mesh.json"), "w"), separators=(",", ":"))
    print("raw mesh ->", os.path.join(out, "mesh.json"), "build", mesh["build_id"])
