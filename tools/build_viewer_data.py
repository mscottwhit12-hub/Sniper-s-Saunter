"""One step from the rigging stage's latest build to the viewer's data: run after every rig / mesh change.
  python3 tools/build_viewer_data.py [rig_dir] [out_dir]
Reads <rig_dir>/skeleton_contract.json + sniper_rigged.glb (default /mnt/project-files/sniper-rig/latest), re-solves the
clips onto that rig (tools/clipsolve.py) and writes <out_dir>/{clips.json, rig.json}. Skips if the contract version
already matches what is in out_dir.
"""
import base64, json, os, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__))
rig = sys.argv[1] if len(sys.argv) > 1 else "/mnt/project-files/sniper-rig/latest"
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, "..", "viewer")
os.makedirs(out, exist_ok=True)
ver = json.load(open(os.path.join(rig, "skeleton_contract.json"))).get("version")
cur = os.path.join(out, "clips.json")
if os.path.exists(cur) and json.load(open(cur)).get("contract_version") == ver and "--force" not in sys.argv:
    print("viewer data already at contract", ver); sys.exit(0)
subprocess.run([sys.executable, os.path.join(HERE, "clipsolve.py"), os.path.join(rig, "skeleton_contract.json"), cur], check=True)
glb = open(os.path.join(rig, "sniper_rigged.glb"), "rb").read()
json.dump({"note": "sniper_rigged.glb from the rigging stage (contract %s), base64" % ver, "contract_version": ver,
           "glb": base64.b64encode(glb).decode()}, open(os.path.join(out, "rig.json"), "w"))
print("viewer data ->", out, "contract", ver)
