import cv2,json,sys,importlib,numpy as np
from ba import proj
nome,js=sys.argv[1:3];M=importlib.import_module(nome).M;from mod import Bus;b=Bus(M);J=json.load(open(js));DX=J.get('dx',.19)
import ba;ba.C.update({k:tuple(v) for k,v in J['C'].items()})
for k,f in J.get('foto',dict(F='fr0.png',S='sx0.png',R='gt_im.png')).items():
    im=cv2.imread(f);c=np.array(J['cam'][k]);R=__import__('scipy.spatial.transform',fromlist=['x']).Rotation.from_rotvec(c[1:4]).as_matrix();pos=-R.T@c[4:7]
    G=b.griglie(b.righe());G['tetto']=b.cappello()
    mm=importlib.import_module(nome)
    if hasattr(mm,'CUPOLA'): from mod import cupola; G['cup']=cupola(mm.CUPOLA)
    for n,g in G.items():
        X=g.copy();X[...,0]-=DX;nr=np.cross(np.gradient(X,axis=0),np.gradient(X,axis=1));ce=np.array([X.reshape(-1,3)[:,0].mean(),1.6,0]);ref=np.array([[5.5,1.7,0]]);nr*=np.sign((nr*(X-ref)).sum(-1,keepdims=True)+1e-9)
        vis=(nr*(pos-X)).sum(-1)>0;q=proj(X.reshape(-1,3),c,k).reshape(X.shape[:2]+(2,)) if True else 0
        col=dict(muso=(0,0,255),sx=(0,255,0),dx=(0,255,0),coda=(255,0,255),tetto=(255,160,0),cup=(255,255,0))[n]
        for i in range(X.shape[0]):
            for j in range(X.shape[1]):
                if not vis[i,j]: continue
                for a,b2 in((i+1,j),(i,j+1)):
                    if a<X.shape[0] and b2<X.shape[1] and vis[a,b2] and (a==i or j%4==0) and (a!=i or i%4==0): cv2.line(im,tuple(int(v) for v in q[i,j]),tuple(int(v) for v in q[a,b2]),col,1,cv2.LINE_AA)
    cv2.imwrite(f'ov_{k}.png',im)
