# GT 63 bianco dalle foto nuove: N (davanti, notte), D (davanti, giorno), Q e R (dietro)
import pbb,sys
from fabbrica import *
b=Bus(pbb.M);J=carica('ba4.json',0);im={k:cv2.imread(f) for k,f in J['foto'].items()};RU=(2.8,8.86,10.2);K=2560/1500;BI=np.array([238,238,237.])
s01=lambda v,a,z:(lambda k:k*k*(3-2*k))(np.clip((v-a)/(z-a),0,1))
def rett(w,h,box,sf=3,k=K):
    x0,y0,x1,y1=[int(round(v*k)) for v in box];m=np.zeros((h,w),'float32');m[max(0,y0):max(0,y1),max(0,x0):max(0,x1)]=1;return cv2.GaussianBlur(m,(0,0),sf)
def bianca(t,soglia,s=70):
    """toglie il colore delle luci di notte: il bianco della carrozzeria torna bianco dappertutto"""
    t=f32(t);q=cv2.resize(t,None,fx=.25,fy=.25,interpolation=cv2.INTER_AREA);mx,mn=q.max(2),q.min(2);m=f32((mx>soglia)&(mn>mx*.62)&(mx<252));m=cv2.erode(m,np.ones((3,3)))+1e-4
    L=cv2.GaussianBlur(q*m[...,None],(0,0),s/4)/cv2.GaussianBlur(m,(0,0),s/4)[...,None];L=cv2.resize(L,(t.shape[1],t.shape[0]),interpolation=cv2.INTER_LINEAR);return np.clip(t*BI/np.maximum(L,60),0,248)
def foto(k,n,w=W,h=H,ss=1): return f32(campiona(b,J,k,im[k],n,w,h,ss))
x=np.arange(W)[None]/K*np.ones((H,1));y=np.arange(H)[:,None]/K*np.ones((1,W))
n=foto('N','sx');q=foto('Q','sx');dx=9*(1-s01(x,905,1135));q=cv2.remap(q,f32((x+dx)*K),f32(y*K),cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
n,q=bianca(n,125),bianca(q,115);s=fondi(n,q,f32(s01(x,899,911)))
VE=[poli(p,W,H,1,K) for p in([(0,66),(36,55),(284,50),(287,92),(268,130),(228,153),(92,214),(0,246)],[(328,45),(1500,43),(1500,92),(1484,122),(1450,136),(328,134)])]
for v,sc in zip(VE,(.62,.55)): s=fondi(s,np.where(s.max(2,keepdims=True)>150,s*.85,s*sc),v)
for bx in((1050,66,1180,114),(330,70,372,116)): s=fondi(s,np.ones_like(s)*np.array([16,13,12.]),rett(W,H,bx,5))
s=fondi(s,np.ones_like(s)*BI,f32(1-s01(y,14,30))*(1-VE[0]))
s=fondi(s,np.ones_like(s)*BI,rett(W,H,(1488,140,1500,240),4))
gr_=rett(W,H,(1455,215,1502,375),6);s=fondi(s,s.max(2,keepdims=True)*np.ones(3),gr_)
def ribalta2(t,bx,sf=3):
    x0,y0,x1,y1=[int(v*K) for v in bx];u=t.copy();u[y0:y1,x0:x1]=t[y0:y1,x0:x1][:,::-1];return fondi(t,u,rett(W,H,(bx[0]+1.5,bx[1]+1.5,bx[2]-1.5,bx[3]-1.5),1.2))
S0=s.copy();d=s.copy()
for bx in((985,137,1486,221),(252,158,328,199),(334,116,500,134),(6,296,110,342),(157,266,190,304)): d=ribalta2(d,bx)
# scritta IRIZAR sul vetro: a destra verrebbe al contrario, la tolgo
d=fondi(d,np.ones_like(d)*np.array([16,13,12.]),rett(W,H,(82,183,146,216),2)*cv2.erode(VE[0],np.ones((7,7))))
for t2,nome in((s,'sx'),(d,'dx')):
    a=1-.12*np.max(VE,0);a,t2=buchi(b,nome,RU,a,t2,.62);salva('bianco-'+nome,t2,a,86);cv2.imwrite(f'bia/f_{nome}.png',t2)
# ---- muso
u=np.arange(N)[None]*np.ones((N,1));v=np.arange(N)[:,None]*np.ones((1,N))
t,g=bianca(foto('N','muso',N,N,2),120,60),bianca(foto('D','muso',N,N,2),130,60)
far=poli([(728,884),(750,858),(880,804),(948,800),(962,850),(944,902),(850,914),(752,912)],N,N,5);t=fondi(t,g,far)
lim=np.interp(v[:,0],[0,770,808,860,1024],[330,190,200,318,330])[:,None];seam=f32(1-s01(u,lim-8,lim+8));t=fondi(t,t[:,::-1],seam)
t=fondi(t,np.ones_like(t)*BI,f32(1-s01(v,86,104)))
t=fondi(t,np.ones_like(t)*np.array([16,13,12.]),rett(N,N,(20,575,72,655),3,1));t=fondi(t,np.ones_like(t)*BI,rett(N,N,(245,828,305,884),4,1)*0);t=fondi(t,np.ones_like(t)*BI,rett(N,N,(186,725,226,764),4,1))
def m1(*bx): return rett(N,N,bx,2.5,1)
sp=lambda p:p+[(N-a,c) for a,c in p[::-1]][1:]
TB=sp([(512,740),(284,736),(150,722),(128,690),(113,540),(110,300),(104,170),(128,140),(300,150),(512,152)]);TB=[(a,c) for a,c in TB]
bl=poli(sp([(512,734),(284,732),(140,716),(118,680),(104,540),(100,300),(94,160),(120,128),(300,128),(512,128)]),N,N,1.5)
t,a,_=vetrofronte(t,TB,[(236,722,470,650,1),(818,722,660,664,.8)],b,None);salva('bianco-muso',t,a,89);cv2.imwrite('bia/f_muso.png',t)
# ---- coda: bordo sinistro dal modello, il resto agganciato ai punti gemelli della foto; il fianco destro coperto è lo specchio
from scipy.interpolate import RBFInterpolator
Xg=griglia_uv(b,'coda',N,N);Pg=Xg.reshape(-1,3).copy();Pg[:,0]-=J['DX'];qg=ba.proj(Pg,np.array(J['cam']['R']),'R').reshape(N,N,2)[:,::-1]
P0=[(a_,b_) for a_ in(0,50,100,150,190) for b_ in range(0,1024,60)];Q0=[qg[b_,a_] for a_,b_ in P0]
PT=[(249,590,746,434),(775,590,977,437),(836,550,988,420),(200,866,726,598),(816,866,985,587),(232,915,737,626),(792,915,988,611),(250,62,735,140),(774,62,956,170),(864,335,990,308),(800,335,973,306),
 (850,175,968,198),(512,935,870,630),(512,545,858,415),(512,888,858,607),(512,335,860,297),(512,70,855,158),(512,38,855,137),(512,8,855,116),(774,20,956,150),(512,985,866,678),(792,985,985,655),(300,985,762,678)]
F_=RBFInterpolator(np.array(P0+[p_[:2] for p_ in PT])/512,np.array(Q0+[p_[2:] for p_ in PT]),kernel='thin_plate_spline',smoothing=2e-4)
gu=np.linspace(0,1023,65);mp=f32(F_(np.array([(a_,b_) for b_ in gu for a_ in gu])/512).reshape(65,65,2));tu,tv=f32(u/1023*64),f32(v/1023*64);mp=cv2.remap(mp,tu,tv,cv2.INTER_LINEAR)
c=f32(cv2.remap(im['R'],mp[...,0],mp[...,1],cv2.INTER_CUBIC));c=bianca(c,120,70);sm=f32(s01(u,833,839));t=fondi(c,c[:,::-1],sm)
raw=f32(cv2.remap(im['R'],mp[...,0],mp[...,1],cv2.INTER_CUBIC));t=fondi(t,np.clip(raw*.95,0,240),rett(N,N,(452,905,597,946),1.5,1))
sp2=t[:,::-1];t=fondi(t,sp2,f32(s01(u,672,700)*(1-s01(v,128,170))));t=fondi(t,sp2,f32(s01(u,700,770)*s01(v,890,898)))
# la scritta del retro ha un riflesso sopra: stesse lettere prese dalla fiancata nitida, senza la firma
l=S0[int(150*K):int(189*K),int(994*K):int(1350*K)].copy();gi=cv2.dilate(f32(l[...,2]>l[...,0]+25),np.ones((3,3)))>0;l[gi]=(120,45,22);l[:,:][(l.min(2)>150)]=BI;l=cv2.resize(f32(l),(471,58),interpolation=cv2.INTER_AREA)
sc_=f32(np.clip((215-l[...,2])/110,0,1));sc_[55:]=0;sc_=cv2.morphologyEx(sc_,cv2.MORPH_CLOSE,np.ones((6,1)))
sc_=cv2.resize(sc_[1:56,222:322],(99,52));o=t.copy();o[375:427,509:608]=BI*(1-sc_[...,None])+np.array([128,40,12.])*sc_[...,None];t=fondi(t,o,rett(N,N,(509,374,608,428),.8,1))
bi=np.ones_like(t)*BI;t=fondi(t,bi,rett(N,N,(208,368,252,460),4,1));t=fondi(t,bi*.8,f32(s01(v,966,984)))
cv2.imwrite('bia/f_coda0.png',t)
t=fondi(t,t*.62,poli([(150,120),(230,100),(512,88),(794,100),(874,120),(900,326),(124,326)],N,N,3)*f32(t.max(2)<150))
salva('bianco-coda',t[:,::-1],np.ones((N,N)),88);cv2.imwrite('bia/f_coda.png',t)
luci=[[104,722,160,782,'f'],[864,722,920,782,'f'],[196,34,262,86,'f'],[762,34,828,86,'f'],[430,912,470,948,'f'],[554,912,594,948,'f']]
esporta('gt63b',b,dict(ruote=RU,luci=luci,insegna=[2.72,.74],frecce=[],fari=[[70,800,296,914],[728,800,954,914]]),cupola(pb.CUPOLA))
A=lambda f:cv2.resize(cv2.imread(f'bia/f_{f}.png'),(1500,375),interpolation=cv2.INTER_AREA);B=lambda f:cv2.resize(cv2.imread(f'bia/f_{f}.png'),(750,750),interpolation=cv2.INTER_AREA)
cv2.imwrite('bia/c3.png',np.vstack([A('sx'),A('dx')[:,::-1],np.hstack([B('muso'),B('coda')])]))
