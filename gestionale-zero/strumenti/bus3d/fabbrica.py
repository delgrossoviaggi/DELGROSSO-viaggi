import cv2,json,base64,numpy as np,ba,gt53,pb
from cuoci import *
from mod import Bus,cupola
O='/home/user/DELGROSSO-viaggi/gestionale-zero/modelli/';W,H,N=2560,640,1024
f32=lambda a:a.astype('float32')
def poli(p,w,h,sf=1.2,k=1.):
    m=np.zeros((h*2,w*2),'uint8');cv2.fillPoly(m,[np.int32(np.array(p,float)*k*2)],255);return cv2.GaussianBlur(cv2.resize(m,(w,h),interpolation=cv2.INTER_AREA),(0,0),sf)/255.
def fondi(a,b,m): m=m[...,None] if m.ndim==2 else m;return a*(1-m)+b*m
def neutra(t,box,tar):
    x0,y0,x1,y1=box;c=np.median(t[y0:y1,x0:x1].reshape(-1,3),0);return np.clip(f32(t)*np.array(tar)/c,0,255)
def ribalta(t,box,sf=5):
    x0,y0,x1,y1=[int(v*1.28) for v in box];m=np.zeros(t.shape[:2],'float32');m[y0+4:y1-4,x0+6:x1-6]=1;m=cv2.GaussianBlur(m,(0,0),sf/2);u=t.copy();u[y0:y1,x0:x1]=t[y0:y1,x0:x1][:,::-1];return fondi(t,u,m)
def togli(t,box,k=1.):
    x0,y0,x1,y1=[int(v*k) for v in box];m=np.zeros(t.shape[:2],'uint8');m[y0:y1,x0:x1]=255;return f32(cv2.GaussianBlur(cv2.inpaint(t.clip(0,255).astype('uint8'),m,9,cv2.INPAINT_TELEA),(0,0),.1))
LG=cv2.imread('/home/user/DELGROSSO-viaggi/gestionale-zero/img/logo.png',-1)[...,3]
def marchio(t,box,c1,c2,specchio,k=1.28,a=1.):
    """logo ufficiale: lettere c1, firma c2"""
    x0,y0,x1,y1=[int(v*k) for v in box];g=cv2.resize(LG,(x1-x0,y1-y0),interpolation=cv2.INTER_AREA)/255.
    s=cv2.morphologyEx(LG,cv2.MORPH_OPEN,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(17,17)));s=cv2.dilate(s,np.ones((7,7)));s=cv2.resize(s,(x1-x0,y1-y0),interpolation=cv2.INTER_AREA)/255.
    col=np.array(c1)*s[...,None]+np.array(c2)*(1-s[...,None])
    if specchio: g=g[:,::-1];col=col[:,::-1]
    t=t.copy();t[y0:y1,x0:x1]=fondi(t[y0:y1,x0:x1],col,g*a);return t
def vetrofronte(t,p,meta,b,Y):
    """parabrezza: vetro scuro trasparente, cornice nera, fascia bassa e tergicristalli"""
    m=poli(p,N,N,1);q=cv2.erode((m*255).astype('uint8'),cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(27,27)));q=cv2.GaussianBlur(q,(0,0),1.5)/255.
    y=np.arange(N)[:,None]/N;g=np.ones((N,N,1))*np.array([20,14,10.]);y0,y1=min(v[1] for v in p)/N,max(v[1] for v in p)/N;kk=(y-y0)/(y1-y0)
    al=.40+.42*np.clip(1-kk/.13,0,1)**.7+.6*np.clip((kk-.86)/.04,0,1);al=np.clip(al,0,1)*np.ones((N,N));t=fondi(t,g,m);al=1-(1-al)*q*(m>.5)
    k=np.zeros((N,N),'uint8')
    for (x,yb,u,v,s) in meta: # perno, punta del braccio, direzione spazzola
        cv2.line(k,(x*4,yb*4),(u*4,v*4),255,9,cv2.LINE_AA,2);cv2.line(k,(int(u*4-s*620),v*4-46),(int(u*4+s*620),v*4+34),255,6,cv2.LINE_AA,2);cv2.circle(k,(x*4,yb*4),44,255,-1,cv2.LINE_AA,2)
    k=cv2.GaussianBlur(k,(0,0),.7)/255.;t=fondi(t,np.array([26,24,23.]),k);return t,np.maximum(al,k),m
def salva(n,t,a,q=84): cv2.imwrite(O+n+'.webp',np.dstack([t,a*255]).clip(0,255).astype('uint8'),[cv2.IMWRITE_WEBP_QUALITY,q])
def buchi(b,n,ruote,a,t,z=.66):
    X=griglia_uv(b,n,W,H)
    for r in ruote:
        d=np.hypot(X[...,0]-r,X[...,1]-.5);k=np.clip((d-z)/.012,0,1);a=a*k;t=fondi(t,np.array([12,11,10.]),np.clip((z+.045-d)/.03,0,1))
    return a,t
def coda(b,paint,tipo,nome,c1,c2):
    n=768;X=griglia_uv(b,'coda',n,n);y,z=X[...,1],X[...,2];t=np.ones((n,n,3))*np.array(paint,float);t*=(1.04-.16*np.clip((1.6-y)/1.3,0,1))[...,None];t=f32(t);a=np.ones((n,n),'float32')
    def px(zz,yy): i=np.argmin((z-zz)**2+(y-yy)**2);return (int(i%n),int(i//n))
    def rett(z0,y0,z1,y1,col,al=1,r=8):
        nonlocal t,a;p,q=px(z0,y1),px(z1,y0);xa,xb=sorted((p[0],q[0]));ya,yb=sorted((p[1],q[1]));m=np.zeros((n,n),'uint8');cv2.rectangle(m,(xa+r,ya),(xb-r,yb),255,-1);cv2.rectangle(m,(xa,ya+r),(xb,yb-r),255,-1)
        for cx,cy in((xa+r,ya+r),(xb-r,ya+r),(xa+r,yb-r),(xb-r,yb-r)): cv2.circle(m,(cx,cy),r,255,-1)
        m=cv2.GaussianBlur(m,(0,0),.8)/255.;t=fondi(t,np.array(col,float),m)
        if al<1: a=a*(1-m*(1-al))
        return xa,ya,xb,yb
    rett(-1.02,2.12,1.02,2.98,(22,16,12),.88,26);luci=[]
    for s in(-1,1):
        for (y0,y1,c) in((1.32,1.47,(24,20,190)),(1.14,1.29,(24,20,190)),(.96,1.11,(20,120,235))): luci.append((*rett(s*1.0-.09*1,y0,s*1.0+.09,y1,c,1,9),'r' if c[2]<200 else 'g'))
    for i in range(9): rett(-.72,.62+i*.05,.72,.638+i*.05,[v*.35 for v in paint],1,3)
    rett(-1.1,1.545,1.1,1.553,[v*.55 for v in paint],1,1);rett(-.26,1.12,.26,1.23,(225,225,225),1,4);rett(.26,1.12,.225,1.23,(170,60,20),1,3)
    p,q=px(-.8,1.95),px(.8,1.62);x0,x1=sorted((p[0],q[0]));y0=min(p[1],q[1]);h=int((x1-x0)*148/720);t=marchio(t,(x0,y0,x1,y0+h),c1,c2,z[n//2,0]<z[n//2,-1] and False or True,1);salva(nome+'-coda',t,a,86);return luci
def esporta(nome,b,extra,cup=None):
    ys=np.r_[np.linspace(b.m['f'][0][0],1.9,17),np.linspace(1.9,b.top,30)];y0=b.m['f'][0][0];G=b.griglie(ys);sel=dict(muso=np.arange(49),coda=np.arange(33),sx=np.arange(0,49),dx=np.arange(0,49));o=dict(L=b.L,taglio=17,righe=len(ys),v=[round(float((y-y0)/(b.top-y0)),5) for y in ys],pezzi={})
    cod=lambda g:dict(r=g.shape[0],c=g.shape[1],p=base64.b64encode((g*2000).round().astype('<i2').tobytes()).decode())
    for k in G: o['pezzi'][k]=cod(G[k][:,sel[k]])
    o['pezzi']['tetto']=cod(b.cappello())
    if cup is not None: o['pezzi']['cupola']=cod(cup)
    o.update(extra);open(O+nome+".js","w").write("export default "+json.dumps(o,separators=(",",":"))+";\n")
def ruota(im,cam,k,x,z,DX,nome,r=.5):
    n=256;s=np.linspace(1,-1,n)*r*1.0;P=np.array([[x-DX+u,.5+v,z] for v in s for u in (-s if z<0 else -s)]);q=f32(ba.proj(P,np.array(cam),k).reshape(n,n,2));o=cv2.remap(im,q[...,0],q[...,1],cv2.INTER_CUBIC);cv2.imwrite(nome,o);return o
