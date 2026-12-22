"""Blockout: every sculpt together in plain colors."""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
import inspect
from look import *
import parts as T
MAKE = dict(boot=(T.boot,T.f_boot,T.f_upper,T.footprint), glove=(T.glove,T.f_glove,T.finger), helmet=(T.helmet,T.f_helmet), jacket=(T.jacket,T.f_jacket,T.cuffs), pants=(T.pants,T.f_pants,T.legs), hood=(T.hood,T.f_hood), gaiter=(T.gaiter,T.f_gaiter,T.f_head))
def get(n):
    fs=MAKE[n]
    def go():
        reset(); return fs[0]()
    return cached(n, "".join(inspect.getsource(f) for f in fs)+repr((T.CUFF,T.HEM,T.LEG_END,T.GAITER_OPEN,T.H,T.HEAD_SIZE,T.HAND_SIZE))+(inspect.getsource(drape)+inspect.getsource(T.regrid))*(n in ('pants','gaiter','jacket')) , go)
COL=dict(boot=(.02,.02,.025),glove=(.02,.02,.025),helmet=(.02,.012,.06),jacket=(.56,.018,.3),pants=(.045,.035,.07),hood=(.56,.018,.3),gaiter=(.01,.42,.56))
def place(n, d):
    """Mirrored pieces to both sides, world space."""
    v=d["v"].astype(float); out=[]
    if n=="boot":
        for s,_,t in T.SIDES:
            b=v*[s,1,1]+[K.BIND[t+2,0],0,0]
            w=np.zeros((len(b),K.N)); k=K.step(.12,.22,b[:,1]); w[:,t+2]=1-k; w[:,t+1]=k
            out.append((K.skin(b,w,K.centers(w),K.MODEL)[0], s))
    elif n=="glove":
        for s,u,_ in T.SIDES:
            m=K.MODEL[u+2]; out.append(((v*[s,1,1])@m[:3,:3].T+m[:3,3], s))
    else: out.append((v,1))
    return out
if __name__=="__main__":
    want=args()
    D={n:get(n) for n in MAKE}
    reset()
    for n in MAKE:
        for v,s in place(n,D[n]):
            o=T.unpack(n,dict(v=v,f=D[n]["f"])); paint(o,COL[n],.5)
    views={"all":((0,.95,0),[(.9,.3,4.3),(-1.1,.7,-4.2),(4.2,.4,.6)],(520,760)),
     "head":((0,1.6,0),[(.35,.1,1.25),(-.5,.45,-1.2),(1.25,.05,.2)],(560,560)),
     "hands":(tuple(J[11]+[0,-.03,.05]),[(.1,.2,.7),(.6,.1,-.3),(-.5,-.1,.3)],(480,480)),
     "feet":((J[17][0],.12,.03),[(.75,.35,.45),(-.2,.5,.9),(.3,.25,-.9)],(480,480))}
    for w in (want or ["all"]):
        a,v,s=views[w]; show("block-"+w,a,v,s)
