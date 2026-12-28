# GT 63 arancio/rosso: S lato autista di giorno, X lato porta, F muso di fronte; i punti 3D sono quelli già trovati sul gemello bianco (ba4)
import ba,json,numpy as np
from scipy.optimize import least_squares
from scipy.spatial.transform import Rotation as Ro
z=1.265
Q=dict(h1=(2.8,.5,1.2),h2=(8.86,.5,1.2),h3=(10.2,.5,1.2),pb=(3.42,1.6,z),fi1=(3.44,2.37,z),gi=(12.6,1.56,z),am1=(4.34,.8,z),am2=(9.57,.8,z),am3=(11.29,.79,z),fa=(1.61,.82,z),fr=(1.49,.98,z),fs=(1.04,.54,z),s1=(8.64,1.35,z),s2=(10.29,1.34,z),sp=(11.58,.51,z),g1=(12.12,1.4,z),g2=(13.14,.52,z),g3=(13.1,1.4,z),
 hot=(.19,.96,1.17),hin=(.03,.75,.61),fog=(.13,.53,.97),wl=(.21,1.3,1.08),ta=(-.05,.51,0),mo=(-.07,.8,0),fi=(1.04,3.72,0))
O=dict(S=dict(h1=(769,882),h2=(1601,782),h3=(1736,768),pb=(881,648),fi1=(874,471),g1=(1898,603),g2=(1966,724),g3=(1968,600),am1=(1047,803),am2=(1678,724),am3=(1826,706),fa=(550,864),fr=(517,829),fs=(423,956),s1=(1579,642),s2=(1744,629),sp=(1853,745),hot=(197,866),hin=(81,927),fog=(139,987),fi=(226,159)),
 X={'h1-':(1171,1647),'h2-':(769,1554),'h3-':(717,1542),'pb-':(1091,1425),'fi1-':(1107,1271),'fa-':(1293,1609),'fr-':(1314,1576),'am1-':(1017,1560),'am2-':(738,1506),'hot-':(1528,1609),'hin-':(1674,1671),'fog-':(1584,1729),'ta':(1788,1722),'mo':(1791,1631),'hin':(1855,1630),'fi':(1628,975),'wl-':(1566,1544)},
 F={'hot-':(308,1435),'hot':(1395,1418),'hin-':(560,1540),'hin':(1130,1535),'ta':(840,1684),'mo':(840,1512),'fog-':(367,1645),'fog':(1333,1635),'wl-':(335,1322),'wl':(1357,1300)})
C0=dict(S=(1008,756),X=(1165,1104),F=(857,1143));INI=dict(S=[1.5,*ba.guarda((3,1.6,9),(6,1.5,0))],X=[1.7,*ba.guarda((-3,1.7,-9),(4,1.5,0))],F=[1.6,*ba.guarda((-5,1.6,0),(1,1.8,0))])
nm=sorted(Q);N=len(nm);base=np.array([Q[a] for a in nm],float);ix={a:i for i,a in enumerate(nm)};K='SXF'
SG=np.array([.02 if a[0]=='h' and a[1] in'123' else .06 for a in nm]);SG[ix['mo']]=SG[ix['fi']]=.3
def P(v): return base+v[:N*3].reshape(N,3)
def res(v,det=0):
    p=P(v);R=[(v[:N*3].reshape(N,3)/SG[:,None]).ravel()]
    for i,k in enumerate(K):
        c=v[N*3+9*i:N*3+9*i+9];ba.C[k]=(C0[k][0]+c[7]*100,C0[k][1]+c[8]*100);o=O[k];X=np.array([p[ix[a.strip('-')]]*(1,1,-1 if '-' in a else 1) for a in o]);e=ba.proj(X,c[:7],k)-np.array(list(o.values()));R+=[(e/3).ravel(),c[7:]/(.3 if k!='X' else 3)]
        if det: print(k,'rms',np.sqrt((e**2).sum(1).mean()).round(1),'f',c[0].round(2),'c',np.round(ba.C[k]),{a:b.round().astype(int).tolist() for a,b in zip(o,e) if np.hypot(*b)>7})
    return np.concatenate(R)
v0=np.r_[np.zeros(N*3),np.concatenate([[*INI[k],0,0] for k in K])];s=least_squares(res,v0,loss='soft_l1',x_scale='jac',max_nfev=300);res(s.x,1)
print({a:q.round(2).tolist() for a,q in zip(nm,s.x[:N*3].reshape(N,3)) if abs(q).max()>.05})
J=dict(cam={k:s.x[N*3+9*i:N*3+9*i+7].tolist() for i,k in enumerate(K)},C={k:list(map(float,ba.C[k])) for k in K},dx=0,foto={k:f'ros/{k}.png' for k in K})
json.dump(J,open('ba5.json','w'))
