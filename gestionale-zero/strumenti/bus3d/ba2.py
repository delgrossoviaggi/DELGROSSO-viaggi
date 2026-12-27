import cv2,ba,json,numpy as np
from scipy.optimize import least_squares
from scipy.spatial.transform import Rotation as Ro
def off(n):
    m=cv2.imread(f'cut_{n}.png',-1)[...,3];ys,xs=np.where(m>40);return xs.min(),ys.min(),(xs.max()-xs.min()+1)/1500
oa,ob=off('rosso'),off('bianco');ra=lambda x,y:(oa[0]+x*oa[2],oa[1]+y*oa[2]);bi=lambda x,y:(ob[0]+x*ob[2],ob[1]+y*ob[2]);print(oa,ob)
ba.C.clear();ba.C.update(A=(796,276),B=(799,540))
O=[]
def p(n,l,A=None,B=None,pa=1,pb=1):
    if A: O.append((n,l,'A',A,pa))
    if B: O.append((n,l,'B',B,pb))
p('hot','d',(1283,945),(178,800));p('hot','s',(1775,908),(660,825))
p('hin','d',(1462,1015),(235,855));p('hin','s',(1713,978),(490,895))
p('hob','d',(1290,1030));p('hob','s',None,(672,905))
p('fog','d',(1347,1100),(165,908));p('fog','s',(1776,1047),(600,975))
p('ta','c',(1615,1087),(332,953));p('ta1','c',(1578,1089));p('ta2','c',(1650,1085));p('mo','c',(1600,1022),(330,905))
p('wl','d',(1322,853),(188,720));p('wl','s',(1775,845),(647,718))
p('wu','d',(1198,275),(305,280));p('wu','s',None,(735,218))
p('fi','c',(1402,140),(550,105));p('e1','d',(1245,920));p('e1','s',None,(698,805));p('e2','d',(1232,1145));p('e2','s',None,(695,1032))
p('fv','d',(1246,822));p('fv','s',None,(700,715))
p('w1','d',ra(595,750));p('w1','s',None,bi(1003,868));p('w2','d',ra(160,650));p('w2','s',None,bi(1372,770));p('w3','d',ra(103,626));p('w3','s',None,bi(1414,748))
p('pi','d',ra(523,345));p('pi','s',None,bi(1089,437));p('b2','d',ra(17,403));p('b2','s',None,bi(1482,528))
p('pt','d',ra(518,172));p('pt','s',None,bi(1092,250))
p('s1','d',ra(787,838));p('s2','d',ra(100,655) and ra(12,613));p('s3','s',None,bi(1085,893));p('s4','s',None,bi(1492,762))
names=sorted({o[0] for o in O});ix={n:i for i,n in enumerate(names)};c={o[0] for o in O if o[1]=='c'}
x0=np.zeros((len(names),3));x0[:]=(.2,1,.9)
for n,v in dict(ta=(0,.6,0),ta1=(0,.6,-.18),ta2=(0,.6,.18),mo=(0,.85,0),fi=(2.2,3.65,0),w1=(2.8,.5,1.15),w2=(9,.5,1.15),w3=(10.4,.5,1.15),pi=(4,2,1.27),b2=(13,2,1.27),pt=(4,3,1.2),s1=(1.5,.35,1.27),s2=(13,.35,1.27),s3=(3.7,.35,1.27),s4=(13,.4,1.27),e1=(.9,1.1,1.27),e2=(.9,.35,1.27),fv=(.9,1.4,1.27),wl=(.3,1.35,1.1),wu=(1.2,2.9,1),hot=(.3,1.1,1.15),hob=(.2,.8,1.1)).items(): x0[ix[n]]=v
N=len(names)*3
def scomp(q):
    P=q[:N].reshape(-1,3).copy()
    for n in('e1','e2','fv','pi','b2','s1','s2','s3','s4'): P[ix[n],2]=1.265
    for n in('w1','w2','w3'): P[ix[n],1]=.5;P[ix[n],2]=P[ix['w1'],2]
    P[ix['w1'],0]=2.8;P[ix['ta'],2]=P[ix['mo'],2]=P[ix['fi'],2]=0;P[ix['b2'],1]=P[ix['pi'],1];P[ix['s2'],1]=P[ix['s1'],1]
    return P,{k:q[N+i*7:N+i*7+7] for i,k in enumerate('AB')}
S={'d':-1,'s':1,'c':1}
def res(q,det=0):
    P,cam=scomp(q);r=[]
    for k in 'AB':
        o=[o for o in O if o[2]==k];X=np.array([P[ix[a[0]]]*(1,1,S[a[1]]) for a in o]);e=ba.proj(X,cam[k],k)-np.array([a[3] for a in o])
        if det:
            for a,b in zip(o,e):
                if np.hypot(*b)>5: print(k,a[0],a[1],b.round(1))
        r.append((e/4).ravel())
    r.append((q[:N]-x0.ravel())*.05);P1=P[ix['ta2'],2]-P[ix['ta1'],2];r.append([(P1-.36)*20]);return np.concatenate(r)
best=None
for fa in(1.6,2.4):
    for d in(1,1.5):
        cam=[np.r_[fa,ba.guarda((-2.5*d,1.7,-7*d),(3,1.7,0))],np.r_[fa,ba.guarda((-5*d,1.7,4*d),(3,1.7,0))]]
        s=least_squares(res,np.r_[x0.ravel(),np.concatenate(cam)],loss='soft_l1',x_scale='jac',max_nfev=500);print(fa,d,s.cost)
        if best is None or s.cost<best.cost: best=s
P,cam=scomp(best.x);res(best.x,1)
for n in names: print(n,P[ix[n]].round(3),end=' ; ')
for k in 'AB': R=Ro.from_rotvec(cam[k][1:4]).as_matrix();print('\n',k,cam[k][0],(-R.T@cam[k][4:7]).round(2),end='')
json.dump({'cam':{k:cam[k].tolist() for k in 'AB'},'C':ba.C,'dx':.0,'foto':{'A':'ro.png','B':'bi.png'}},open('ba2.json','w'))
