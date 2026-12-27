import json,numpy as np,ba
from scipy.optimize import least_squares
J=json.load(open('ba3.json'));k=1.1646;ba.C.update({a:tuple(v) for a,v in J['C'].items()});ba.C['N']=(1288,966)
o=dict(Bb=(928,552),sr=(1233,722),sf=(1253,723),ad=(932,712),am=(1139,877),tk=(1403,716),ig=(1460,732),fb=(1521,748),wa=(1587,765),ar=(1691,709),h1=(1370,1005),h2=(712,888),dl=(978,843),dr=(1115,857),st=(590,449),ho=(1937,905),hi=(2133,995),ml=(1910,202),wl=(1972,780),ro=(1597,861))
X=np.array([J['P'][n] for n in o])*(1,1,-1);Y=np.array(list(o.values()))*k
f=lambda q:((ba.proj(X,q,'N')-Y)/4).ravel()
b=min((least_squares(f,np.r_[1.9,ba.guarda(p,(4,1.6,0))],loss='soft_l1',x_scale='jac') for p in((-3,1.6,-6),(-5,1.6,-7))),key=lambda s:s.cost)
for n,e in zip(o,(f(b.x)*4).reshape(-1,2)): print(n,e.round(0),end=' ')
print(b.x[0]);J['cam']['N']=b.x.tolist();J['C']['N']=[1288,966];J['foto']['N']='lim/n.jpg';json.dump(J,open('ba3.json','w'))
