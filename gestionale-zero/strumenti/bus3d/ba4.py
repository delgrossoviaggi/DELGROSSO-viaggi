# GT 63 bianco: quattro foto nuove agganciate alla macchina già nota della foto B
import ba,json,numpy as np
from scipy.optimize import least_squares
from scipy.spatial.transform import Rotation as Ro
J=json.load(open('ba2.json'));K='NDRQ';ba.C.clear();ba.C.update({k:tuple(v) for k,v in J['C'].items()});ba.C.update(N=(768,1024),D=(603,754),R=(627,408),Q=(576,1024))
n=lambda x,y:(x/1.9+180,y/1.9+820);d=lambda x,y:(x/1.7+50,y/1.7+370);r=lambda x,y:(x/1.8,y/1.8+90);q=lambda x,y:(x/1.2,y/1.2+340)
O=[];LAT=set()
def p(a,l,**k):
    for c,v in k.items(): O.append((a,l,c,v))
def f(a,**k): LAT.add(a);p(a,'s',**k)
p('h1','s',N=n(1030,885),D=d(1225,1080),R=r(145,850));p('h2','s',N=n(1627,808),D=d(1675,945),R=r(552,900),Q=q(175,1205));p('h3','s',N=n(1718,795),R=r(728,960),Q=q(405,1270))
f('pb',N=n(1126,598),D=d(1320,768),R=r(180,657));f('gi',N=n(1852,605),R=r(1049,655),Q=q(1043,948));f('fi1',N=n(1126,412),D=d(1328,548),R=r(180,527))
f('lD',N=n(1634,490),D=d(1690,660),R=r(565,505),Q=q(200,703));f('lO',N=n(1808,550),R=r(912,555),Q=q(778,780))
f('am1',N=n(1237,786),R=r(215,805));f('am2',N=n(1678,742),R=r(621,853),Q=q(280,1144));f('am3',N=n(1782,733),R=r(838,881),Q=q(630,1224))
f('sp',N=n(1798,777),R=r(880,971),Q=q(700,1358));f('s2',N=n(1725,645),R=r(708,717),Q=q(418,984));f('s1',N=n(1614,647),R=r(530,711),Q=q(150,954))
f('g1',N=n(1829,632),R=r(970,709),Q=q(877,1010));f('g2',R=r(1148,1010),Q=q(1240,1510));f('g3',R=r(1140,711),Q=q(1243,1045))
f('fa',N=n(868,820),D=d(1085,1032),R=r(83,785));f('fr',N=n(850,777),D=d(1065,980));f('c64',N=n(1044,480),D=d(1250,618),R=r(146,580));f('ar',N=n(1500,852),D=d(1598,1018),R=r(405,920));f('fs',N=n(773,912),D=d(985,1158),R=r(57,826))
p('hot','s',B=(660,825),N=n(598,795),D=d(775,1030));p('hot','d',B=(178,800),D=d(115,975));p('hin','s',B=(490,895),N=n(425,875),D=d(545,1105));p('hin','d',B=(235,855),N=n(165,860),D=d(200,1055))
p('ta','c',B=(332,953),N=n(277,933),D=d(341,1183));p('mo','c',B=(330,905),N=n(276,838),D=d(341,1060));p('fog','s',B=(600,975),N=n(525,933),D=d(687,1210));p('wl','s',B=(647,718),N=n(575,690),D=d(740,885));p('wl','d',B=(188,720),N=n(128,690),D=d(150,862));p('fi','c',B=(550,105),N=n(510,30),D=d(640,30))
p('tr','s',R=r(1253,790));p('tm','s',R=r(1322,92));p('tm','d',R=r(1722,145));p('pr','c',R=r(1570,972))
nm=sorted({o[0] for o in O});ix={a:i for i,a in enumerate(nm)};N3=len(nm)*3;x0=np.zeros((len(nm),3));x0[:]=(6,1.4,1.265)
for a,v in dict(h1=(2.8,.5,1.2),h2=(8.86,.5,1.2),h3=(10.2,.5,1.2),pb=(4,1.6,0),fi1=(4,2,0),gi=(11.8,1.6,0),lD=(8.7,1.95,0),lO=(10.3,1.7,0),am1=(5.2,.9,0),am2=(9.5,.9,0),am3=(11,.9,0),sp=(11.2,.6,0),s2=(10.1,1.35,0),s1=(8.8,1.35,0),g1=(11.8,1.4,0),g2=(12.8,.6,0),g3=(12.8,1.4,0),fa=(1.7,.9,0),fr=(1.6,1.05,0),c64=(3.3,1.9,0),ar=(7,.4,0),fs=(1.2,.6,0),hot=(.3,1.1,1.15),hin=(.05,.85,.6),ta=(0,.6,0),mo=(0,.9,0),fog=(.2,.6,1),wl=(.3,1.35,1.1),fi=(2.2,3.65,0),tr=(13.2,1.15,1.12),tm=(13.1,3.2,.85),pr=(13.3,.55,0)).items(): x0[ix[a]]=v
def sc(z):
    P=z[:N3].reshape(-1,3).copy()
    for a in LAT: P[ix[a],2]=1.265
    for a,x in(('h1',2.8),('h2',8.86),('h3',10.2)): P[ix[a]]=(x,.5,1.2)
    for a in('ta','mo','fi','pr'): P[ix[a],2]=0
    c={k:z[N3+i*7:N3+i*7+7] for i,k in enumerate(K)};c['B']=np.array(J['cam']['B']);return P,c
S={'d':-1,'s':1,'c':1}
def res(z,det=0):
    P,c=sc(z);R=[]
    for k in K+'B':
        o=[o for o in O if o[2]==k];X=np.array([P[ix[a[0]]]*(1,1,S[a[1]]) for a in o]);e=ba.proj(X,c[k],k)-np.array([a[3] for a in o])
        if det:
            print(k,'rms',np.sqrt((e**2).sum(1).mean()).round(1),[(a[0],a[1],*b.round(0)) for a,b in zip(o,e) if np.hypot(*b)>5])
        R.append((e/2.5).ravel())
    R.append((z[:N3]-x0.ravel())*.1);return np.concatenate(R)
x0[[ix[a] for a in LAT],2]=1.265
cam=[np.r_[1.6,ba.guarda((-6,1.6,8),(4,1.6,0))],np.r_[1.3,ba.guarda((-5,1.6,5),(3,1.6,0))],np.r_[1.4,ba.guarda((19,1.6,6),(10,1.6,0))],np.r_[1.5,ba.guarda((14,1.6,5),(10,1.6,0))]]
s=least_squares(res,np.r_[x0.ravel(),np.concatenate(cam)],loss='soft_l1',x_scale='jac',max_nfev=250);P,c=sc(s.x);print(s.cost);res(s.x,1)
print({a:P[ix[a]].round(2).tolist() for a in nm})
for k in K: M=Ro.from_rotvec(c[k][1:4]).as_matrix();print(k,c[k][0].round(2),(-M.T@c[k][4:7]).round(2))
json.dump({'cam':{**J['cam'],**{k:c[k].tolist() for k in K}},'C':ba.C,'dx':0,'foto':{k:f'bia/{k.lower()}.png' for k in K}},open('ba4.json','w'))
