import ba,json,sys,numpy as np
from scipy.optimize import least_squares
from scipy.spatial.transform import Rotation as Ro
K='SAPLR';F=dict(S='s',A='a',P='p',L='l',R='r')
ba.C.clear();ba.C.update(S=(1288,966),A=(1288,966),P=(603,745),L=(756,1008),R=(1288,725))
O=[];LAT=set()
def p(n,l,**k):
    for c,v in k.items(): O.append((n,l,c,v))
def f(n,l,**k): LAT.add(n);p(n,l,**k)
f('Bb','d',S=(1217,841),A=(823,814),P=(355,486));f('Bt','d',S=(1217,717),A=(837,628),P=(356,410))
f('sf','d',S=(1717,991),A=(1233,1051),P=(501,578));f('sf','s',L=(989,871),R=(145,815))
f('sr','d',S=(1696,991),A=(1209,1049),P=(493,578));f('sr','s',L=(1002,869),R=(152,815))
f('ad','d',S=(1230,990),A=(833,1028),P=(361,575))
f('am','d',S=(1562,1118),A=(1091,1258),P=(456,662))
f('tk','d',S=(1879,984),A=(1423,1043),P=(565,575));f('ig','d',S=(1936,993),P=(589,583));f('fb','d',S=(1992,1002),P=(614,591));f('wa','d',S=(2049,1012),P=(642,599))
p('ar','d',S=(2127,977),P=(683,569));f('ro','d',S=(2058,1070),P=(646,649))
p('h1','d',S=(1839,1186),A=(1392,1447),P=(569,725));p('h1','s',L=(912,1216),R=(125,967))
p('h2','d',S=(713,1188),A=(576,1246),P=(268,665));p('h2','s',L=(1325,1044),R=(439,1072))
f('sk','d',S=(1711,1215),A=(1255,1466),P=(513,735));f('dl','d',S=(1309,1105),A=(894,1206),P=(386,644));f('dr','d',S=(1527,1105),A=(1061,1227),P=(445,652))
f('ul','d',S=(795,765),A=(598,742),P=(269,458));f('st','d',S=(343,679),A=(432,683),P=(203,437));f('el','d',S=(535,1073),A=(493,1110),P=(232,615));f('ll','d',S=(600,901),A=(512,914),P=(241,530))
p('ho','d',A=(2179,1352),P=(788,669));p('ho','s',L=(420,1185),P=(1071,662));p('hi','d',A=(2464,1447),P=(889,706));p('hi','s',L=(86,1294),P=(1038,691))
p('wl','d',A=(2204,1150),P=(799,603));p('wl','s',L=(364,989),P=(1066,602))
p('ml','d',A=(2094,322),P=(783,302));p('ml','s',L=(331,141));p('mo','c',A=(2503,1288),P=(909,649));p('pf','c',P=(965,742))
f('Cb','s',L=(1268,664),R=(371,642));f('Ct','s',L=(1262,553),R=(385,504));f('a1','s',L=(725,1161),R=(82,905));f('am','s',L=(1068,1053),R=(172,923));f('a2','s',L=(1257,995),R=(317,955));f('a3','s',L=(1358,964),R=(507,996))
p('tr','s',R=(838,935));p('tr','d',R=(1352,931));p('tm','s',R=(967,273));p('tm','d',R=(1308,365));p('lb','s',R=(888,1186));p('lb','d',R=(1318,1142));p('pr','c',R=(1122,1022));p('iz','c',R=(1142,626))
names=sorted({o[0] for o in O});ix={n:i for i,n in enumerate(names)};N=len(names)*3
x0=np.zeros((len(names),3));x0[:]=(5,1.4,1.265);pxm=6.35/(1839-713)
for n,l,k,v in O:
    if k=='S': x0[ix[n]]=(2.45+(1839-v[0])*pxm,.5+(1187-v[1])*pxm,1.265)
for n,v in dict(h1=(2.45,.5,1.2),h2=(8.8,.5,1.2),ho=(.5,1,1.15),hi=(.1,.8,.75),wl=(.3,1.4,1.1),ml=(1,3.4,.8),mo=(0,1.1,.3),pf=(0,.6,0),Cb=(6.5,2.2,1.265),Ct=(6.5,2.9,1.265),a1=(1.4,.9,1.265),a2=(7.3,.9,1.265),a3=(10,.9,1.265),tr=(12.05,1.1,1.12),tm=(11.9,3.3,.85),lb=(12.2,.35,1.0),pr=(12.2,.75,0),iz=(12.1,2.1,0)).items(): x0[ix[n]]=v
def scomp(q):
    P=q[:N].reshape(-1,3).copy()
    for n in LAT: P[ix[n],2]=1.265
    P[ix['h1'],:2]=(2.45,.5);P[ix['h2'],1:]=(.5,P[ix['h1'],2])
    for n in('pf','pr','iz'): P[ix[n],2]=0
    return P,{k:q[N+i*7:N+i*7+7] for i,k in enumerate(K)}
SG={'d':-1,'s':1,'c':1}
def res(q,det=0):
    P,cam=scomp(q);r=[]
    for k in K:
        o=[o for o in O if o[2]==k];X=np.array([P[ix[a[0]]]*(1,1,SG[a[1]]) for a in o]);e=ba.proj(X,cam[k],k)-np.array([a[3] for a in o])
        if det:
            print(k,'rms',np.sqrt((e**2).sum(1).mean()).round(1))
            for a,b in zip(o,e):
                if np.hypot(*b)>7: print('  ',a[0],a[1],b.round(1))
        r.append((e/(2 if k=='P' else 4)).ravel())
    r.append((q[:N]-x0.ravel())*.1);r.append([(cam[k][0]-1.9)*.3 for k in K]);return np.concatenate(r)
if __name__=='__main__':
    best=None
    for d in(.8,1.2):
        cam=[np.r_[1.7,ba.guarda((6.5,1.6,-9*d-1.3),(6.3,1.6,0))],np.r_[1.9,ba.guarda((-2,1.6,-6*d),(4,1.6,0))],np.r_[1.4,ba.guarda((-5,1.6,-8*d),(2,1.4,0))],np.r_[1.6,ba.guarda((-2.5,1.6,4*d),(3,1.5,1))],np.r_[1.8,ba.guarda((17,1.6,5*d),(10,1.6,0))]]
        s=least_squares(res,np.r_[x0.ravel(),np.concatenate(cam)],loss='soft_l1',x_scale='jac',max_nfev=300);print(d,s.cost)
        if best is None or s.cost<best.cost: best=s
    P,cam=scomp(best.x);res(best.x,1)
    for n in names: print(n,P[ix[n]].round(2),end='; ')
    for k in K: R=Ro.from_rotvec(cam[k][1:4]).as_matrix();print('\n',k,cam[k][0].round(2),(-R.T@cam[k][4:7]).round(2),end='')
    json.dump({'P':{n:P[ix[n]].tolist() for n in names},'cam':{k:cam[k].tolist() for k in K},'C':ba.C,'dx':0,'foto':{k:f'lim/{F[k]}.jpg' for k in K}},open('ba3.json','w'))
