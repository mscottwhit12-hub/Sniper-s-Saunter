import numpy as np, math
P={'pelvis':(.205,-.165),'s4':(.232,.09),'sc':(.25,.114),'hu':(.2,.15),'fo':(.127,.092),'ca':(.037,.104),'fp':(.012,.117),
   'fe':(.195,-.165),'ti':(.12,-.115),'ta':(.065,-.19),'hp':(.012,-.175)}
def d(a,b): return math.hypot(P[a][0]-P[b][0],P[a][1]-P[b][1])
L={'F':(d('hu','fo'),d('fo','ca'),d('ca','fp')),'H':(d('fe','ti'),d('ti','ta'),d('ta','hp'))}
restMeta={'F':math.atan2(-(P['ca'][1]-P['fp'][1]),P['ca'][0]-P['fp'][0]),'H':math.atan2(-(P['ta'][1]-P['hp'][1]),P['ta'][0]-P['hp'][0])}
print('lengths',L,'restMeta',restMeta)
def cad(v):
    if v<.5: return 1.2+(1.7-1.2)*v/.5
    if v<1.2: return 1.7+(3.0-1.7)*(v-.5)/.7
    return min(3.0+(4.2-3.0)*(v-1.2)/1.8,4.6)
off={'walk':[0,.5,.25,.75],'trot':[0,.5,.5,1.0],'gallop':[0,.1,.6,.7]}
def sim(v,gait,height=1.0,dutyAdd=0,cadMul=1.0,gw=0.0,T=6.0,dt=1/120):
    duty={'walk':.60,'trot':.46,'gallop':.30}[gait]+dutyAdd
    f=cad(v)*(cadMul+(1-cadMul)*gw)
    hindH=.205*height-.01*gw; frontH=.232*min(height,1)-.012-.014*gw
    rise=(frontH-.232)-(hindH-.205); pitch=math.atan2(rise,.255)
    def rot(p,a): # rotate (y,z) by nose-up pitch a around origin
        y,z=p; return (y*math.cos(a)+z*math.sin(a), -y*math.sin(a)+z*math.cos(a))
    legs=[]
    for i,(kind) in enumerate(['H','H','F','F']):
        legs.append(dict(kind=kind,swing=False,plant=None,lastU=1,t=0,dur=0,frm=None))
    phase=0; worst=0; clampFrames=0; frames=0; maxMiss=0
    for step in range(int(T/dt)):
        t=step*dt; zc=v*t
        pel=(.205*0+hindH, zc-.125)
        def W(name, extra=(0,0)):
            rel=(P[name][0]-P['pelvis'][0], P[name][1]-P['pelvis'][1]); r=rot(rel,pitch)
            return (pel[0]+r[0]+extra[0], pel[1]+r[1]+extra[1])
        hip=W('fe'); top=W('sc')
        phase+=f*dt
        for i,Lg in enumerate(legs):
            front=Lg['kind']=='F'
            # girdle joint approx (shoulder without scapula rot for neutral)
            g= W('hu') if front else hip
            neutral = g[1] + (.012+.023*gw if front else (P['hp'][1]-P['fe'][1]))
            if Lg['plant'] is None: Lg['plant']=neutral
            pl=(phase+off[gait][i])%1; u=(pl-duty)%1
            crossed= step>0 and u<Lg['lastU']; Lg['lastU']=u
            err=abs(Lg['plant']-neutral); reach=.11 if front else .13
            nsw=sum(1 for q in legs if q['swing'])
            emergency= err>reach+.5*v/f and nsw<2
            if emergency and t>1.5: Lg.setdefault('em',0); Lg['em']+=1
            if not Lg['swing'] and (crossed or emergency):
                Lg['swing']=True; Lg['t']=0; Lg['frm']=Lg['plant']; Lg['dur']=min(max((1-duty)/f,.09),.42)
            if Lg['swing']:
                Lg['t']+=dt/Lg['dur']; remain=max(0,1-Lg['t'])*Lg['dur']; lead=remain+duty/f*.5
                tgt=neutral+v*lead
                if Lg['t']>=1: Lg['swing']=False; Lg['plant']=tgt
                continue
            # stance: check reach
            paw=Lg['plant']
            if front:
                # scapula rotation alpha*0.6 around top
                sh=W('hu'); dz=paw-sh[1]; dy=sh[0]-.012
                alpha=math.atan2(dz,dy); a=max(-1.2,min(1.2,alpha))*.6
                rel=(P['hu'][0]-P['sc'][0],P['hu'][1]-P['sc'][1]); r=rot(rot(rel,pitch),-a)  # bottom forward for +alpha
                load=math.sin(math.pi*min(1,pl/duty))
                g=(top[0]+r[0]+.009*load, top[1]+r[1]-.003*load)
            else: g=hip
            l1,l2,l3=L[Lg['kind']]
            beta=math.atan2(paw-g[1], max(g[0]-.012,.05))
            meta=restMeta[Lg['kind']]+(1.1 if beta<0 else .3)*beta
            j=( .012+l3*math.cos(meta), paw - l3*math.sin(meta))
            dist=math.hypot(g[0]-j[0], g[1]-j[1]); ratio=dist/(l1+l2)
            if t<1.5: continue
            worst=max(worst,ratio); frames+=1
            if ratio>.999: clampFrames+=1; maxMiss=max(maxMiss,dist-.999*(l1+l2))
    return worst, clampFrames/frames, maxMiss*1000, sum(q.get('em',0) for q in legs)
for name,args in [('walk calm',(.5,'walk')),('trot calm',(1.2,'trot')),('gallop calm',(3.0,'gallop',1.0,0,1.0,1.0)),
                  ('scared walk',(.38,'walk',.74,.06,.85)),('excited walk',(.62,'walk',1.03,-.03,1.18)),('sad walk',(.32,'walk',.88,.08,.8)),
                  ('scared run',(3.3,'gallop',.74,.06,.85,1.0)),('happy run',(2.7,'gallop',1.02,0,1.08,1.0))]:
    w,c,m,e=sim(*args); print(f'{name:14s} worst reach {w:.3f}  clamped {c*100:5.1f}%  max miss {m:5.1f} mm  emergency steps {e}')
