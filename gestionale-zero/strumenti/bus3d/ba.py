import numpy as np,json
from scipy.optimize import least_squares
from scipy.spatial.transform import Rotation as Ro
# coordinate: x lunghezza (0 davanti), y alto, z (+ autista/sinistra)
C=dict(F=(966,1288),S=(1288,966),R=(794,348))
# (nome base, lato): osservazioni. lato d=z-, s=z+, c=libero
O=[]
def p(n,l,F=None,S=None,R=None):
    for k,v in (('F',F),('S',S),('R',R)):
        if v: O.append((n,l,k,v))
p('wl','d',(370,1457),(402,762),(1160,481));p('wl','s',(1210,1457),(1077,730),(1437,455))
p('wu','d',(455,955),(462,266),(1092,166))
p('hil','d',(598,1697),(558,980),(1322,626));p('hil','s',(880,1704),(785,985),(1412,606))
p('hol','d',(378,1685),(403,975),(1210,640));p('hol','s',(1162,1704),(1027,978))
p('hou','d',(378,1628),(403,918),(1210,592));p('hou','s',(1162,1635),(1025,912))
p('orl','s',(1248,1692),(1122,965));p('orl','d',None,None,(1148,633))
p('oil','s',(1170,1690),(1037,967));p('oil','d',None,None,(1205,634))
p('tTL','c',(682,1783),(647,1065),(1335,680));p('tTR','c',(820,1790),(760,1070),(1375,668));p('tBR','c',(818,1842),(758,1117),(1373,693));p('tBL','c',(684,1835),(650,1110),(1333,705))
p('D','c',(470,1530),(454,824),(1270,525));p('Oo','c',(692,1532),(620,822),(1363,517));p('em','c',(727,1557),(648,848),(1375,532));p('lk','c',(888,1746),(797,1023),(1413,632))
p('st','d',(622,1497),(567,789),(1327,497));p('st','s',(843,1496),(743,783),(1395,492))
p('ri','d',(697,902),(648,180),(1208,133));p('ri','s',(902,884),(817,145),(1280,150))
p('lu','d',(497,928),(497,225),(1092,117));p('lu','s',(1152,870),None,(1335,168))
p('an','c',(878,835),(873,95),(1132,108))
p('sk','d',(390,1848),(452,1125),(1148,765));p('sk','s',(1235,1890),(1113,1158))
p('w1','d',None,None,(717,655));p('w1','s',None,(1566,976));p('w2','d',None,None,(211,583));p('w2','s',None,(2069,819))
p('b1','d',None,None,(800,361));p('b2','d',None,None,(290,388));p('b3','s',None,(1461,516));p('b4','s',None,(2204,545))
p('dr','d',None,None,(940,727));p('c5','s',None,(1132,1155));p('c5','d',None,None,(1125,757))
names=sorted({o[0] for o in O});ix={n:i for i,n in enumerate(names)}
lato={n:any(o[0]==n and o[1]=='c' for o in O) for n in names}
fix={'orl':(None,None,1.25),'w1':(2.75,None,None),'w2':(None,None,None),'b1':(None,'yb',1.27),'b2':(None,'yb',1.27),'b3':(None,'yb',1.27),'b4':(None,'yb',1.27),'dr':(None,None,1.275),'c5':(None,None,1.24)}
x0=np.zeros((len(names),3));x0[:]=(0.2,1.2,.6)
for n,v in dict(w1=(2.75,.5,1.2),w2=(9,.5,1.2),b1=(2.3,1.9,1.27),b2=(7.3,1.9,1.27),b3=(3,1.9,1.27),b4=(10.5,1.9,1.27),wl=(.2,1.6,1.05),wu=(.8,3,.95),lu=(.9,3.2,.8),an=(1.8,3.6,0),ri=(.8,3.2,.3),dr=(1.8,.3,1.27),c5=(.6,.3,1.24)).items(): x0[ix[n]]=v
for n in names:
    if lato[n] and n!='an': x0[ix[n]]=(.05,1,0)
def scomp(q):
    P=q[:len(names)*3].reshape(-1,3).copy();yb=q[-1]
    for n,v in fix.items():
        for i,a in enumerate(v):
            if a is not None: P[ix[n],i]=yb if a=='yb' else a
    P[ix['w1'],1]=.5;P[ix['w2'],1]=.5;P[ix['w2'],2]=P[ix['w1'],2]
    cam={k:q[len(names)*3+i*7:len(names)*3+i*7+7] for i,k in enumerate('FSR')};return P,cam
def proj(X,c,k):
    Y=Ro.from_rotvec(c[1:4]).apply(X)+c[4:7];z=np.where(Y[:,2]<.3,.3,Y[:,2]);return np.c_[C[k][0]+c[0]*1000*Y[:,0]/z,C[k][1]+c[0]*1000*Y[:,1]/z]
def guarda(pos,tgt):
    f=np.subtract(tgt,pos).astype(float);f/=np.linalg.norm(f);r=np.cross(f,(0,1,0));r/=np.linalg.norm(r);d=np.cross(f,r);M=np.array([r,d,f]);return np.r_[Ro.from_matrix(M).as_rotvec(),-M@np.array(pos)]
cam0=[np.r_[2.2,guarda((-6,1.6,1.5),(1,1.7,0))],np.r_[2.0,guarda((-4,1.6,6),(3,1.6,0))],np.r_[1.5,guarda((-3,1.6,-9),(4,1.5,0))]]
q0=np.r_[x0.ravel(),np.concatenate(cam0),1.95]
S={'d':-1,'s':1,'c':1}
def res(q,det=0):
    P,cam=scomp(q);r=[]
    for k in 'FSR':
        o=[o for o in O if o[2]==k];X=np.array([P[ix[a[0]]]*(1,1,S[a[1]]) for a in o]);e=proj(X,cam[k],k)-np.array([a[3] for a in o])
        if det:
            for a,b in zip(o,e): 
                if np.hypot(*b)>6: print(k,a[0],a[1],b.round(1))
        r.append((e/3).ravel())
    r.append(((q[:len(names)*3]-x0.ravel())*.03));return np.concatenate(r)
if __name__=='__main__':
    s=least_squares(res,q0,loss='soft_l1',x_scale='jac',max_nfev=600);P,cam=scomp(s.x);print(s.cost,s.nfev);res(s.x,1)
    for n in names: print(n,P[ix[n]].round(3),end=' ; ')
    print('\nyb',s.x[-1]);
    for k in 'FSR':
        R=Ro.from_rotvec(cam[k][1:4]).as_matrix();print(k,'f',cam[k][0],'pos',(-R.T@cam[k][4:7]).round(2))
    json.dump({'P':{n:P[ix[n]].tolist() for n in names},'cam':{k:cam[k].tolist() for k in 'FSR'},'C':C,'yb':s.x[-1]},open('ba.json','w'))
