import cv2,json,numpy as np,importlib,ba
from mod import Bus
def griglia_uv(b,n,W,H):
    """posizioni 3D per ogni pixel della tela del pannello n"""
    y0=b.m['f'][0][0];ys=np.linspace(b.top,y0,H//4+1);g=b.griglie(ys)[n].astype('float32');mx,my=np.meshgrid((np.arange(W)+.5)/W*(g.shape[1]-1),(np.arange(H)+.5)/H*(g.shape[0]-1));return np.dstack([cv2.remap(g[...,i],mx.astype('float32'),my.astype('float32'),cv2.INTER_LINEAR) for i in range(3)])
def campiona(b,J,k,im,n,W,H,ss=1):
    X=griglia_uv(b,n,W*ss,H*ss);P=X.reshape(-1,3).copy();P[:,0]-=J['DX'];q=ba.proj(P,np.array(J['cam'][k]),k).reshape(H*ss,W*ss,2).astype('float32')
    o=cv2.remap(im,q[...,0],q[...,1],cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE);return (cv2.resize(o,(W,H),interpolation=cv2.INTER_AREA) if ss>1 else o)
def carica(js,DX):
    J=json.load(open(js));J['DX']=DX;ba.C.clear();ba.C.update({k:tuple(v) for k,v in J['C'].items()});return J
if __name__=='__main__':
    b=Bus(importlib.import_module('gt53').M);J=carica('ba.json',.19)
    F,S,R=[cv2.imread(f) for f in('fr0.png','sx0.png','gt_im.png')]
    cv2.imwrite('t_muso.png',campiona(b,J,'F',F,'muso',1024,1024,2));cv2.imwrite('t_mR.png',campiona(b,J,'R',R,'muso',1024,1024,2));cv2.imwrite('t_mS.png',campiona(b,J,'S',S,'muso',1024,1024,2));cv2.imwrite('t_dx.png',campiona(b,J,'R',R,'dx',2560,640));cv2.imwrite('t_sx.png',campiona(b,J,'S',S,'sx',2560,640))
