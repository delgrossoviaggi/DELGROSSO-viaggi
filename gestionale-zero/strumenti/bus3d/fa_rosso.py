# GT 63 arancio/rosso dalle foto nuove: S fiancata autista, X lato porta, F muso di fronte. Il retro usa carrozzeria e fanali del gemello bianco (bia/f_coda0.png, scritto da fa_bianco.py)
import pbb
from fabbrica import *
b=Bus(pbb.M);J=carica('ba5.json',0);im={k:cv2.imread(f) for k,f in J['foto'].items()};RU=(2.8,8.86,10.2);K=2560/1500;RS=np.array([54,80,172.]);NE=np.array([17,14,13.])
s01=lambda v,a,z:(lambda k:k*k*(3-2*k))(np.clip((v-a)/(z-a),0,1))
def rett(w,h,box,sf=3,k=K):
    x0,y0,x1,y1=[int(round(v*k)) for v in box];m=np.zeros((h,w),'float32');m[max(0,y0):max(0,y1),max(0,x0):max(0,x1)]=1;return cv2.GaussianBlur(m,(0,0),sf)
def rossa(t,vieta,s=60,liscia=.8,tieni=0,fari=0):
    """porta la vernice allo stesso colore dappertutto e smorza i riflessi, lasciando linee, scritte e disegni"""
    t=f32(t);B_,G_,R_=[t[...,i] for i in range(3)];m=f32((R_>1.35*G_)&(R_>1.35*B_)&(R_>60)&~((G_>B_*1.75)&(R_>170)))*(1-vieta);m=cv2.erode(m,np.ones((5,5)));q=lambda a:cv2.resize(f32(a),None,fx=.25,fy=.25,interpolation=cv2.INTER_AREA)
    w=q(m)+1e-5;L=cv2.GaussianBlur(q(t*m[...,None]),(0,0),s/4)/cv2.GaussianBlur(w,(0,0),s/4)[...,None];L=cv2.resize(L,(t.shape[1],t.shape[0]),interpolation=cv2.INTER_LINEAR);t=np.clip(t*RS/np.maximum(L,22),0,255)
    lu=np.stack([B_,G_,R_],-1);ch=R_-np.minimum(B_,G_);t=fondi(t,lu,f32(fari*(1-s01(ch,45,80))))
    di=t.mean(2);gr=(t[...,1]-t[...,0]);al=np.clip((di-RS.mean()-12)/55,0,1)*(1-s01(G_-B_,24,42))*tieni;t=fondi(t,np.array([206,206,206.]),f32(al)) # scritte grigie nitide
    mu=t.shape[1]==N;om=s01(G_-B_,30,48)*s01(R_,140,172)*(rett(N,N,(215,800,345,850),2,1)*s01(G_-B_,78,112) if mu else 1);om=np.maximum(om,s01(G_-B_,18,34)*s01(R_,205,228)*tieni*(0 if mu else 1))*(1-vieta)*(1-fari)*(1-(rett(W,H,(905,222,1500,242),2) if t.shape[1]==W else 0));pk=(1-om)*s01(di,100,124)*(1-s01(gr,40,60))*(1-tieni)*(1-vieta)*(1-fari);t=fondi(t,np.ones_like(t)*RS*1.12,f32(pk*.86)) # riflessi del cielo
    t=fondi(t,np.array([34,122,242.]),f32(om*.8)) # arancio uguale sui due lati
    if not mu: # spigolo e bordo del tetto: via la striscia di cielo
        fa=np.maximum(rett(W,H,(860,222,1500,242),2),rett(W,H,(700,10,1500,35),1));t=fondi(t,np.minimum(t,RS*1.22),f32(fa))
    d=np.abs(t-RS).max(2);k=(1-s01(d,26,62))*liscia*(1-tieni)+(1-s01(d,14,36))*liscia*tieni;k=k*(1-vieta)*(1-fari)*(1-om);return f32(fondi(t,np.ones_like(t)*RS,f32(k)))
x=np.arange(W)[None]/K*np.ones((H,1));y=np.arange(H)[:,None]/K*np.ones((1,W));P=lambda p:poli(p,W,H,1,K)
def vetri(t,V,scr):
    lu=cv2.GaussianBlur(f32(t),(0,0),2).mean(2,keepdims=True)
    for v in V: t=fondi(t,NE+np.clip(lu-90,0,120)*.05,v)
    for bx in scr: # scritta IRIZAR: riporto solo le lettere
        x0,y0,x1,y1=[int(v*K) for v in bx];z=ORI[y0:y1,x0:x1].mean(2);l=np.clip((z-cv2.GaussianBlur(f32(z),(0,0),14)-14)/60,0,1);t[y0:y1,x0:x1]=fondi(t[y0:y1,x0:x1],np.array([150,146,142.]),f32(l*.8))
    return t
# ---- lato autista
S0=f32(campiona(b,J,'S',im['S'],'sx',W,H));VS=[P([(0,64),(34,54),(40,56),(120,48),(200,45),(292,47),(294,80),(284,120),(262,150),(225,172),(150,200),(84,224),(30,242),(0,250)]),P([(340,38),(1500,31),(1500,108),(1490,126),(1476,135),(334,134)])]
VX=[P([(0,60),(34,50),(66,50),(180,40),(290,43),(292,80),(280,125),(262,144),(228,166),(90,222),(60,236),(0,262)]),P([(338,34),(1500,31),(1500,130),(1494,137),(336,134)])]
ORI=S0;tS=np.max([rett(W,H,q,1) for q in((22,290,114,344),(260,158,334,200),(962,138,1402,224))],0);s=rossa(S0,f32(np.max(VS,0)),tieni=tS);sv=s.copy();s=vetri(s,VS,[(92,182,150,214)])
def montanti(t,xs): 
    for a in xs: t=fondi(t,np.array([34,30,28.]),rett(W,H,(a,38,a+3,133),1.5)*.9)
    return t
s=montanti(s,(516,792,1078,1360));s=fondi(s,np.ones_like(s)*np.array([30,27,25.]),(cv2.dilate(f32(rett(W,H,(20,150,80,226),1)>.5),np.ones((3,3)))-0)*0)
s=fondi(s,np.ones_like(s)*RS,f32(1-s01(y,14,30))*(1-VS[0])*(1-VS[1]))
# ---- lato porta (davanti dalla foto X; dietro la foto è sgranata e uso la fiancata gemella, senza griglia e con la scritta dritta)
X0=f32(campiona(b,J,'X',im['X'],'dx',W,H));ORI=X0;d=rossa(X0,f32(np.max(VX,0)),tieni=rett(W,H,(4,304,90,350),1));g=sv.copy()
g=fondi(g,np.ones_like(g)*RS,rett(W,H,(1384,232,1505,356),4));g[:,int(1391*K):int(1391*K)+3]*=.55;g=fondi(g,np.ones_like(g)*RS,rett(W,H,(1388,222,1398,232),2)*0)
def gira(t,bx):
    x0,y0,x1,y1=[int(v*K) for v in bx];u=t.copy();u[y0:y1,x0:x1]=t[y0:y1,x0:x1][:,::-1];return fondi(t,u,rett(W,H,(bx[0]+2,bx[1]+2,bx[2]-2,bx[3]-2),1.2))
g=gira(g,(962,138,1402,224));d=fondi(d,g,f32(s01(x,906,912)));d=montanti(vetri(d,VX,[(82,182,146,216)]),(500,806,1090,1370))
d=fondi(d,np.ones_like(d)*RS,f32(1-s01(y,14,30))*(1-VX[0])*(1-VX[1]))
for t2,nome,V in((s,'sx',VS),(d,'dx',VX)):
    a=1-.12*np.max(V,0);a,t2=buchi(b,nome,RU,a,t2,.62);salva('rosso-'+nome,t2,a,86);cv2.imwrite(f'ros/f_{nome}.png',t2)
# ---- muso
u=np.arange(N)[None]*np.ones((N,1));v=np.arange(N)[:,None]*np.ones((1,N));sp=lambda p:p+[(N-a,c) for a,c in p[::-1]][1:]
TR=sp([(512,774),(330,764),(200,742),(112,712),(100,600),(104,430),(114,300),(124,204),(250,170),(512,158)]);tm=poli(TR,N,N,3)
fv=lambda z:f32(z);F0=fv(campiona(b,J,'F',im['F'],'muso',N,N,2));far=np.maximum(poli([(94,808),(130,808),(300,884),(262,916),(110,898)],N,N,4),poli([(930,808),(894,808),(724,884),(762,916),(914,898)],N,N,4))
no=np.maximum(tm,far);sc=np.max([rett(N,N,q,1,1) for q in((180,780,400,842),(385,770,650,880),(180,150,225,176),(780,140,830,170),(430,950,590,1005))],0);t=rossa(F0,f32(tm),60,.55,sc*0+sc,far);fx=rett(N,N,(40,790,310,930),3,1);X1=rossa(fv(campiona(b,J,'X',im['X'],'muso',N,N,2)),f32(poli([(0,110),(70,120),(104,400),(104,640),(0,600)],N,N,2)),60,.55,0,fx)
lim=np.interp(v[:,0],[0,560,700,780,800,838,856,872,922,940,1024],[112,96,100,112,172,176,240,300,300,140,140])[:,None];t=fondi(t,X1,f32(1-s01(u,lim-6,lim+6)));t=fondi(t,X1[:,::-1],f32(s01(u,N-lim-6,N-lim+6)))
t=fondi(t,np.ones_like(t)*RS,f32(1-s01(v,128,150)));cv2.imwrite('ros/f_muso0.png',t)
t,a,_=vetrofronte(t,TR,[(196,744,440,672,1),(840,736,640,664,.9)],b,None);salva('rosso-muso',t,a,89);cv2.imwrite('ros/f_muso.png',t)
# ---- retro
c=f32(cv2.imread('bia/f_coda0.png'));mx,mn=c.max(2),c.min(2);bi=s01(mn,95,170)*(1-s01(mx-mn,40,80));r=c*(RS/236.);
lamp=[[(184,555),(166,557),(138,586),(114,680),(94,780),(78,857),(198,862),(190,800),(184,700)],[(198,94),(222,48),(287,30),(285,90),(240,99)],[(150,180),(200,120),(300,96),(512,84),(512,330),(82,334)],[(405,330),(512,330),(512,376),(440,372)],[(90,914),(100,908),(107,928),(100,948),(90,942)],[(20,874),(48,874),(48,884),(20,884)]]
es=np.max([poli(q if z>0 else [(N-a_,b_) for a_,b_ in q],N,N,1) for q in lamp for z in(1,-1)],0);t=fondi(c,r,f32(np.where(mx-mn<70,1,0)*s01(mx,60,120)*(1-es)))
piatto=lambda t,*bx:fondi(t,np.ones_like(t)*RS,rett(N,N,bx,2.5,1));SI=c.copy()
t=piatto(t,196,368,826,538);t=piatto(t,208,626,828,868);t=piatto(t,290,568,734,630);t=piatto(t,240,846,822,881);t=piatto(t,700,566,742,640);t=piatto(t,197,715,215,765)
for bx in((217,560,283,624),(744,558,828,624)): t=fondi(t,SI,cv2.GaussianBlur(cv2.ellipse(np.zeros((N,N),'float32'),((bx[0]+bx[2])//2+(0 if bx[0]<500 else -2),(bx[1]+bx[3])//2-1),(32 if bx[0]<500 else 37,31),0,0,360,1,-1),(0,0),1))
cv2.imwrite('ros/f_coda1.png',t)
x0,y0,x1,y1=[int(q*K) for q in(964,138,1400,226)];l=cv2.resize(f32(sv[y0:y1,x0:x1]),(470,95),interpolation=cv2.INTER_AREA);t[392:487,277:747]=fondi(t[392:487,277:747],l,f32(cv2.GaussianBlur(cv2.copyMakeBorder(np.ones((79,454),'float32'),8,8,8,8,cv2.BORDER_CONSTANT,value=0),(0,0),2)))
pl=cv2.imread('ros/F.png')[1657:1712,755:928];t[906:952,452:596]=cv2.resize(pl,(144,46),interpolation=cv2.INTER_AREA)
salva('rosso-coda',t[:,::-1],np.ones((N,N)),88);cv2.imwrite('ros/f_coda.png',t)
A=lambda f:cv2.resize(cv2.imread(f'ros/f_{f}.png'),(1500,375),interpolation=cv2.INTER_AREA);B=lambda f:cv2.resize(cv2.imread(f'ros/f_{f}.png'),(750,750),interpolation=cv2.INTER_AREA)
cv2.imwrite('ros/c3.png',np.vstack([A('sx'),A('dx')[:,::-1],np.hstack([B('muso0'),B('coda')])]))
