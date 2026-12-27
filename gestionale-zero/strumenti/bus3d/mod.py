import numpy as np
from scipy.interpolate import PchipInterpolator as PI
def K(t): a=np.array(t,float); return PI(a[:,0],a[:,1],extrapolate=True)
class Bus:
    """m: L, f fronte(y), w mezza larghezza(y), b bombatura davanti, rc raggio angolo, t rientro coda(y), rt raggio coda, tetto h(x) = quanto sale il tetto, top = ultima sezione"""
    def __init__(s,m):
        s.m=m;s.L=m['L'];s.f,s.w,s.b,s.rc,s.t,s.h=[K(m[k]) for k in('f','w','b','rc','t','tetto')];s.rt=m.get('rt',.3);s.bt=m.get('bt',.06);s.top=m['top'];s.piega=m.get('piega',2.1);s.wr=K(m['wr'])
    def alza(s,P,m0=.7): # segue la linea del tetto: sopra "piega" la quota si adatta lungo x
        P=P.copy();x=np.clip((P[...,0]-m0)/2,0,1);x=x*x*(3-2*x);y=np.clip(P[...,1],0,s.top);P[...,2]*=1+(np.maximum(s.wr(y),s.w(y))/s.w(y)-1)*x;k=np.clip((P[...,1]-s.piega)/(s.top-s.piega),0,1.2);P[...,1]+=s.h(np.clip(P[...,0],0,s.L))*k**1.15;return P
    def davanti(s,y,n=48): # da z- a z+
        w,b,r,f=s.w(y),s.b(y),s.rc(y),s.f(y);zc=w-r;A=np.linspace(0,1,24)
        z=np.r_[A*zc];x=b*(z/zc)**2;sl=2*b/zc;a0=np.arctan(sl);a=np.linspace(a0,np.pi/2,24)[1:]
        # arco raccordato alla parabola
        R=r/(1-np.sin(a0));zx=zc+R*(np.sin(a)-np.sin(a0));xx=b+R*(np.cos(a0)-np.cos(a));z=np.r_[z,zx];x=np.r_[x,xx]
        z=np.r_[-z[::-1],z[1:]];x=np.r_[x[::-1],x[1:]];d=np.r_[0,np.cumsum(np.hypot(np.diff(x),np.diff(z)))];q=np.linspace(0,d[-1],n+1)
        return np.c_[f+np.interp(q,d,x),np.interp(q,d,z)]
    def dietro(s,y,n=32):
        w,r=s.w(y),min(s.rt,s.w(y)*.8);zc=w-r;b=s.bt;a0=np.arctan(2*b/zc);a=np.linspace(a0,np.pi/2,24)[1:];z=np.linspace(0,zc,24);x=b*(z/zc)**2;R=r/(1-np.sin(a0));z=np.r_[z,zc+R*(np.sin(a)-np.sin(a0))];x=np.r_[x,b+R*(np.cos(a0)-np.cos(a))]
        z=np.r_[-z[::-1],z[1:]];x=np.r_[x[::-1],x[1:]];d=np.r_[0,np.cumsum(np.hypot(np.diff(x),np.diff(z)))];q=np.linspace(0,d[-1],n+1)
        return np.c_[s.L-s.t(y)-np.interp(q,d,x),np.interp(q,d,z)]
    def righe(s,cut=None,n=40):
        y=np.r_[np.linspace(s.m['f'][0][0],1.9,18),np.linspace(1.9,2.8,14)[1:],np.linspace(2.8,s.top,20)[1:]];return y
    def griglie(s,y):
        G={k:[] for k in('muso','coda','sx','dx')}
        for v in y:
            a=s.davanti(v);c=s.dietro(v);G['muso'].append(np.c_[a[:,0],np.full(len(a),v),a[:,1]]);G['coda'].append(np.c_[c[:,0],np.full(len(c),v),c[:,1]])
            u=np.linspace(0,1,49)[:,None]
            for n,e in(('sx',-1),('dx',0)):
                p,q=G['muso'][-1][e],G['coda'][-1][e];G[n].append(p*(1-u)+q*u)
        return {k:s.alza(np.array(v)) for k,v in G.items()}
    def cappello(s,n=12):
        g=s.griglie([s.top]);S,D=g['sx'][0],g['dx'][0];u=np.linspace(-1,1,n+1);P=[]
        rows=[]
        M,C=g['muso'][0],g['coda'][0]
        def riga(a,b): 
            t=(u[:,None]+1)/2;p=a*(1-t)+b*t;p[:,1]+=s.m.get('cresta',.04)*(1-u**2);return p
        h=len(M)//2
        rows=[riga(M[h-i],M[h+i])*1 for i in range(0,h,3)]+[riga(D[i],S[i]) for i in range(0,49,2)]+[riga(C[h2],C[-1-h2]) for h2 in range(1,len(C)//2+1,3)]
        return np.array(rows)
def cupola(m,n=20):
    """rialzo aerodinamico sul tetto: sezioni lungo x"""
    yb,yt,zw=[K(m[k]) for k in('yb','yt','zw')];x=np.r_[np.linspace(m['yt'][0][0],m['yt'][3][0],22),np.linspace(m['yt'][3][0],m['yt'][-1][0],18)[1:]];a=np.linspace(0,np.pi,n+1);P=[]
    for v in x: P.append(np.c_[np.full(n+1,v),yb(v)+(yt(v)-yb(v))*np.sin(a)**.62,-zw(v)*np.sign(np.cos(a))*np.abs(np.cos(a))**.55])
    return np.array(P)
