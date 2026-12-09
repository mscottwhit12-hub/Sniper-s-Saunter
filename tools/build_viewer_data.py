"""One step from the rigging stage's latest build to the viewer's data: run after every rig / mesh change.
  python3 tools/build_viewer_data.py [rig_dir] [out_dir]
Reads <rig_dir>/skeleton_contract.json + sniper_rigged.glb (default /mnt/project-files/sniper-rig/latest), re-solves the
clips onto that rig (tools/clipsolve.py) and writes <out_dir>/{clips.json, rig.json}. The clips re-solve when the
contract "version" (bones) changes; the mesh reloads when "glb_hash" (mesh, weights, paint) changes. --force does both.
"""
import base64, json, os, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__))
rig = sys.argv[1] if len(sys.argv) > 1 else "/mnt/project-files/sniper-rig/latest"
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, "..", "viewer")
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
