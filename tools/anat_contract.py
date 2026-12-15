"""Writes a rig contract with the anatomical leg joints (POSE_JOINTS in web/index.html) applied, for clipsolve.
  python3 tools/anat_contract.py <skeleton_contract.json> web/index.html <out contract>
  python3 tools/clipsolve.py <out contract> <clips.json>   then copy joint_offsets_cm from the contract into clips.json
"""
import json,sys,re
C=json.load(open(sys.argv[1])); src=open(sys.argv[2]).read()
PJ=json.loads(re.search(r"const POSE_JOINTS = (\{.*?\});",src).group(1))
off={n:[-d[2]/100,d[1]/100,d[0]/100] for n,d in PJ.items()}
B=C['bones']; H0={b['name']:b['head'] for b in B}
def add(p,o): return [p[i]+o[i] for i in range(3)]
for b in B:
    o=off.get(b['name'],[0,0,0]); kids=[c['name'] for c in B if c['parent']==b['name'] and max(abs(c['head'][i]-b['tail'][i]) for i in range(3))<1e-4]
    b['head']=add(b['head'],o)
    if kids: k=kids[0]; b['tail']=add(H0[k],off.get(k,[0,0,0]))
    else: b['tail']=add(b['tail'],o)
C['version']=C['version']+'+anat'; C['joint_offsets_cm']=PJ
json.dump(C,open(sys.argv[3],'w'),indent=1)
