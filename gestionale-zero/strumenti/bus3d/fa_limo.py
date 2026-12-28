import limo
from fabbrica import *
O=O if len(__import__('sys').argv)<2 else '/tmp/w/lim/'
b=Bus(limo.M);J=carica('ba3.json',.57);im={k:cv2.imread(f) for k,f in J['foto'].items()};RU=(3.02,9.29);K=2560/1500 # le misure sotto sono in punti di una tela larga 1500 x 375
NERO=np.array([15,13,12.])
s01=lambda v,a,z:(lambda k:k*k*(3-2*k))(np.clip((v-a)/(z-a),0,1))
def sfu(m,s): return cv2.GaussianBlur(f32(m),(0,0),s)
def rett(w,h,box,sf=3,k=K):
    x0,y0,x1,y1=[int(round(v*k)) for v in box];m=np.zeros((h,w),'float32');m[max(0,y0):y1,max(0,x0):x1]=1;return sfu(m,sf)
def nero(t,lo,hi):
    """vernice nera: restano le grafiche, spariscono riflessi e velature; le giunte restano in filigrana"""
    t=f32(t);v=t.max(2);k=s01(sfu(v,.8),lo,hi)[...,None];d=np.clip((t-sfu(t,9))*.55,-9,16);return t*k+(NERO+d)*(1-k)
def bil(t,g): return np.clip(f32(t)*np.array(g),0,255)
def grafica(t,dst,src,mir,lo,hi,col=None,k=K):
    """copia una grafica chiara o rossa da un riquadro a un altro, rovesciandola se serve"""
    a,c=[int(v*k) for v in src],[int(v*k) for v in dst];z=t if not isinstance(t,tuple) else t[1];t=t if not isinstance(t,tuple) else t[0]
    z=z[a[1]:a[3],a[0]:a[2]];z=z[:,::-1] if mir else z;z=cv2.resize(f32(z),(c[2]-c[0],c[3]-c[1]),interpolation=cv2.INTER_CUBIC);m=s01(z.max(2),lo,hi);t=t.copy();t[c[1]:c[3],c[0]:c[2]]=fondi(t[c[1]:c[3],c[0]:c[2]],np.array(col,float) if col else z,m);return t
def foto(k,n,w=W,h=H,ss=1): return f32(campiona(b,J,k,im[k],n,w,h,ss))
# ---- fiancata destra: giorno (S) dietro, notte (N) davanti e porta chiusa
S,Nn=foto('S','dx'),bil(foto('N','dx'),(1.42,1.08,1.0))
S=bil(S,(.92,1.0,1.12))*1.06
seam=s01(np.arange(W)/K,1172,1190)[None,:]*np.ones((H,1))
y=np.arange(H)[:,None]/K*np.ones((1,W));x=np.arange(W)[None]/K*np.ones((H,1))
lo=78+0*y;lo=np.where(y>210,92,lo);n=nero(Nn,lo,lo+44)
lo=np.where((y<140)&(x<1200),150,62);ss=nero(S,lo,lo+38);rosso=s01(S[...,2]-S[...,1],22,45);z=((x>1190)&(x<1362)&(y<140));ss=fondi(ss,fondi(np.ones_like(ss)*NERO,S,rosso),f32(z));d=fondi(n,ss,f32(seam))
SCR=rett(W,H,(488,34,1176,287),1.5)
for bx in((850,190,985,290),(0,136,852,290),(1000,50,1180,106),(960,240,1108,290)): SCR=SCR*(1-rett(W,H,bx,1))
scritta=np.where(SCR[...,None]>.5,n,NERO)
GR=(178,180,182);d=grafica((d,scritta),(488,34,1176,287),(488,34,1176,287),False,100,150,GR)
for bx in((0,0,1500,17),(35,20,48,190),(1440,330,1500,375),(180,0,200,30)): d=fondi(d,np.ones_like(d)*NERO,rett(W,H,bx,4))
# ---- giunte, porte e modanature ridisegnate dove stanno nelle foto
def linee(t,porta):
    m=np.zeros((H,W),'uint8');q=np.zeros((H,W),'uint8');P=lambda *p:np.int32([[u*K*4,v*K*4] for u,v in p]);L=lambda z,p,s=2:cv2.polylines(z,[P(*p)],False,255,s,cv2.LINE_AA,2)
    L(m,[(362,138),(1490,137)],3);L(m,[(362,230),(1185,226),(1500,224)]);L(m,[(60,205),(110,180),(200,148),(250,141),(318,140)],3);L(m,[(60,212),(240,226),(330,230)])
    for u in(612,906,1200): L(m,[(u,18),(u+4,60),(u+4,136)])
    L(m,[(1200,140),(1200,375)]);L(m,[(1348,228),(1348,375)]);L(m,[(118,232),(118,375)])
    if porta: L(m,[(708,372),(708,143),(834,143),(834,372)],3);L(m,[(60,375),(60,90),(4,86)],4)
    q=cv2.GaussianBlur(np.roll(m,3,0),(0,0),1.1)/255.;m=cv2.GaussianBlur(m,(0,0),.9)/255.
    t=t+(q*17)[...,None]*(t.max(2,keepdims=True)<70);return t*(1-.75*m[...,None])
d=linee(d,True)
VE=[poli(p,W,H,1,K) for p in([(62,24),(150,18),(300,16),(322,60),(330,136),(250,136),(160,152),(62,190)],[(362,20),(1190,18),(1190,134),(366,134)],[(6,100),(44,102),(50,170),(4,150)])]
# ---- fiancata sinistra: L davanti, R dietro raddrizzata
Ls,R=bil(foto('L','sx'),(1.12,1.0,.97)),foto('R','sx')
dxm=19*(1-x/1500)*(1-s01(y,250,300));R=cv2.remap(R,f32((x-dxm)*K),f32(y*K),cv2.INTER_CUBIC);R=bil(R,(1.0,1.0,1.12))*1.08
lo=np.where(y>222,np.where(x<1200,118,70),np.where(x>1180,58,84));r=nero(R,lo,lo+34)
rr=s01(R[...,2]-R[...,1],22,45);z=((x>1180)&(x<1345)&(y<137));r=fondi(r,fondi(np.ones_like(r)*NERO,R,rr),f32(z));g=r.mean(2,keepdims=True)*np.array([1.0,.99,.97]);r=fondi(r,g,rett(W,H,(790,222,1010,375),2))
for bx in((1000,226,1192,284),(420,0,1180,150),(420,222,790,375),(420,150,790,225),(985,340,1190,375)): r=fondi(r,np.ones_like(r)*NERO,rett(W,H,bx,4))
r=fondi(r,nero(R,70,100),rett(W,H,(1345,0,1500,375),3))
lo=np.where(y>225,np.where((x>320)&(x<425),66,np.where(x<180,112,92)),np.where(x>296,95,112));l=nero(Ls,lo,lo+40)
for bx in((0,0,430,224),(0,222,185,262),(425,0,440,375),(185,120,322,222),(60,130,190,222),(0,0,120,20),(0,20,60,230),(140,70,185,125)): l=fondi(l,np.ones_like(l)*NERO,rett(W,H,bx,4))
s=fondi(l,r,f32(s01(x,422,430)))
s=fondi(s,np.ones_like(s)*NERO,rett(W,H,(0,0,1500,17),4))
# scritta grande, firma, icone e marchi: stesse grafiche dell'altro lato, lette nel verso giusto
z=rett(W,H,(262,18,372,224),1)*s01(d.max(2),70,100);s=fondi(s,d,z)
s=grafica((s,scritta),(433,34,1121,287),(488,34,1176,287),True,100,150,GR)
s=grafica((s,n),(118,36,256,112),(118,36,256,112),True,105,150)
s=fondi(s,np.ones_like(s)*NERO,rett(W,H,(780,146,1190,375),2));s=grafica((s,n),(806,150,1012,212),(606,148,839,214),True,75,110);s=grafica((s,n),(1034,150,1207,212),(376,148,562,214),True,75,110)
z=s01(n.max(2),110,150)*rett(W,H,(652,222,848,373),1);X0=int(150*K);z=np.roll(z,X0,1);s=fondi(s,np.array(GR,float)*.93,z)
for bx in((1190,285,1345,375),(318,280,428,375)):
    a=[int(v*K) for v in bx];q=s[a[1]:a[3],a[0]:a[2]];q[...,0]=np.minimum(q[...,0],q[...,1]*1.12+4)
def icone(t):
    for q,(cx,cy) in enumerate(((109,235),(150,229),(190,223),(231,218))):
        a=[int(v*K) for v in(cx-9,cy-9,cx+9,cy+9)];t=t.copy();t[a[1]:a[3],a[0]:a[2]]=n[a[1]:a[3],a[0]:a[2]][:,::-1]
    return t
s=fondi(s,np.ones_like(s)*NERO,rett(W,H,(85,212,245,255),2));s=icone(s)
def mk(t,bx,mir): return marchio(t,bx,GR,GR,mir,K)
s=mk(s,(440,70,597,102),False);s=mk(s,(518,287,676,320),False)
# striscia davanti e recapiti: ridisegnati puliti sulla traccia della foto
def davanti(t,mir,src):
    a=[int(v*K) for v in(0,262,182,375)];z=src[a[1]:a[3],a[0]:a[2]];t=t.copy();t[a[1]:a[3],a[0]:a[2]]=z;return t
s=davanti(s,True,d);s=fondi(s,np.ones_like(s)*NERO,rett(W,H,(0,225,64,334),3))
def recapiti(t,x0,mir):
    c=np.zeros((230,420),'uint8');lg=cv2.resize(LG,(250,52));c[60:112,60:310]=lg
    for k,(a,yy) in enumerate((('Raffaele 3205730466',142),('Agenzia         2491',172))): cv2.putText(c,a,(62,yy),cv2.FONT_HERSHEY_DUPLEX,.72,215,1,cv2.LINE_AA)
    M=cv2.getRotationMatrix2D((200,115),-22,1);c=cv2.warpAffine(c,M,(420,230));c=c[:,::-1] if mir else c
    if not mir: c=cv2.warpAffine(cv2.warpAffine(c,cv2.getRotationMatrix2D((200,115),22,1),(420,230)),cv2.getRotationMatrix2D((200,115),22,1),(420,230))
    w,h=int(104*K),int(74*K);c=cv2.resize(c,(w,h),interpolation=cv2.INTER_AREA)/255.;X0,Y0=int(x0*K),int(266*K);t=t.copy();xa=max(0,X0);t[Y0:Y0+h,xa:X0+w]=fondi(t[Y0:Y0+h,xa:X0+w],np.array(GR,float),c[:,xa-X0:]);return t
s=recapiti(s,-13,False)
s=linee(s,False);z=np.zeros((H,W),'uint8');cv2.polylines(z,[np.int32([[a*K*4,q*K*4] for a,q in((5,205),(7,160),(12,143),(26,135),(60,132),(62,196))])],False,255,3,cv2.LINE_AA,2);s=s+(sfu(z,.7)/255*120)[...,None]
def ruote(t,vv,nome):
    a=1-.10*np.max(vv,0);a,t=buchi(b,nome,RU,a,t,.64);salva('limo-'+nome,t,a,87)
    cv2.imwrite(f'lim/f_{nome}.png',t)
ruote(d,VE,'dx');ruote(s,[VE[0],VE[1]],'sx')
# ---- muso
A,Pp=foto('A','muso',N,N,2),foto('P','muso',N,N,2);u=np.arange(N)[None]*np.ones((N,1));v=np.arange(N)[:,None]*np.ones((1,N))
A=bil(A,(.93,1,1.03));lo=np.where((u>120)&(u<320)&(v>765)&(v<878),40,np.where(v>640,96,175));t=nero(A,lo,lo+50)
def m1(*bx): return rett(N,N,bx,2.5,1)
for bx in((0,0,108,1024),(345,692,1024,1024),(0,0,1024,60),(168,690,345,765),(0,60,170,640)): t=fondi(t,np.ones_like(t)*NERO,m1(*bx))
t=fondi(t,nero(A,60,100),m1(262,712,300,758)) # luce azzurra
t[:,512:]=t[:,:512][:,::-1]
fa=poli([(168,648),(300,650),(512,652),(724,650),(856,648),(845,664),(724,684),(512,688),(300,684),(179,664)],N,N,1);g=np.interp(v[:,0],[648,662,688],[205,186,150])[:,None,None]*np.array([1.0,.99,.97]);t=fondi(t,np.ones((N,N,3))*g,fa)
mm=cv2.imread('lim/m.jpg');k=1.1646;Hm=cv2.getPerspectiveTransform(np.float32([(117*k,1080*k),(2080*k,900*k),(75*k,1560*k),(2060*k,1240*k)]),np.float32([(347,738),(680,738),(334,818),(690,812)]));q=cv2.warpPerspective(cv2.GaussianBlur(mm,(0,0),2.2),Hm,(N,N),flags=cv2.INTER_AREA)
q=bil(q,(1.03,1,1.0));mk2=s01(q.max(2),112,160)*(m1(330,694,694,846)>.5);t=fondi(t,q,mk2)
t=t.clip(0,255).astype('uint8').copy();cv2.rectangle(t,(446,900),(578,934),(232,232,232),-1,cv2.LINE_AA);cv2.rectangle(t,(446,900),(460,934),(150,60,20),-1);cv2.rectangle(t,(564,900),(578,934),(150,60,20),-1);cv2.putText(t,'GM 871JV',(464,925),cv2.FONT_HERSHEY_DUPLEX,.62,(25,25,25),1,cv2.LINE_AA);t=f32(t)
L2=np.zeros((N,N),'uint8');cv2.polylines(L2,[np.int32([(322,870),(308,930),(296,1010)])],False,255,2,cv2.LINE_AA);cv2.polylines(L2,[np.int32([(322,868),(512,876),(702,868)])],False,255,2,cv2.LINE_AA);cv2.polylines(L2,[np.int32([(178,672),(230,735),(310,790),(400,822),(512,836),(624,822),(714,790),(794,735),(846,672)])],False,255,2,cv2.LINE_AA);cv2.polylines(L2,[np.int32([(702,870),(716,930),(728,1010)])],False,255,2,cv2.LINE_AA)
t=t+(sfu(L2,.8)/255*34)[...,None]*(t.max(2,keepdims=True)<60)
sp=lambda p:p+[(N-a,c) for a,c in p[::-1]][1:]
TV=sp([(512,648),(300,646),(168,641),(152,560),(140,400),(136,250),(141,150),(178,98),(300,68),(512,58)]);t,a,_=vetrofronte(t,TV,[(262,664,420,600,.8),(762,664,610,596,.8)],b,None)
ban=poli([(214,92),(512,84),(810,92),(808,180),(512,176),(216,180)],N,N,1.2);t=fondi(t,np.array([92,96,98.]),ban*.75);a=np.maximum(a,ban*.62)
c=[int(z*K) for z in(492,36,1172,286)];z=scritta[c[1]:c[3],c[0]:c[2]][:,::-1].astype('float32');z=s01(cv2.resize(z.max(2),(520,int(520*250/680)),interpolation=cv2.INTER_AREA),100,150)
# la scritta sul parabrezza è quasi orizzontale: si toglie la salita della fiancata
hh,ww=z.shape;mx,my=np.meshgrid(np.arange(ww),np.arange(hh));z=cv2.remap(f32(np.pad(z,((120,120),(0,0)))),f32(mx),f32(my+120+(.5-mx/ww)*78),cv2.INTER_LINEAR);z=cv2.resize(z,(520,130),interpolation=cv2.INTER_AREA);y0=70;m=np.zeros((N,N),'float32');m[y0:y0+130,252:772]=z;t=fondi(t,np.array([225,228,230.]),m);a=np.maximum(a,m)
salva('limo-muso',t,a,89);cv2.imwrite('lim/f_muso.png',np.dstack([t,a*255]))
# ---- coda: tutta dalla foto; il fanale nascosto è lo specchio dell'altro
c=bil(foto('R','coda',N,N,2),(1.0,1.0,1.03))*1.12;c=fondi(c,c*1.75,m1(270,175,810,318));c=fondi(c,c*1.3,m1(350,620,560,705));v2=c.copy();c[:,:135]=c[:,N-135:][:,::-1];c[:,135:196]=NERO
for q in(672,707,744): c[q:q+23,120:197]=np.median(c[676:690,215:300].reshape(-1,3),0)
lo=np.where(v>930,150,np.where((u<190)|(u>834),62,46));fan=np.maximum(m1(895,525,990,835),m1(34,525,129,835));t=fondi(nero(c,lo,lo+34),c,fan)
for bx in((965,0,1024,1024),(0,0,59,1024),(0,962,1024,1024),(60,935,850,1000),(885,935,964,1000)): t=fondi(t,np.ones_like(t)*NERO,m1(*bx))
for bx in((0,60,215,300),(0,0,290,66),(0,430,135,505),(780,0,1024,66)): t=fondi(t,np.ones_like(t)*NERO,m1(*bx))
def tondo(t,cx,cy,r,rag=50):
    a=c[cy-r:cy+r,cx-r:cx+r] if cx>512 else c[cy-r:cy+r,N-cx-r:N-cx+r][:,::-1];yy,xx=np.mgrid[-r:r,-r:r];m=1-s01(np.hypot(xx,yy),r*.45,r*.95);t=t.copy();t[cy-r:cy+r,cx-r:cx+r]=fondi(t[cy-r:cy+r,cx-r:cx+r],a,m);return t
c=v2;t=tondo(t,820,38,36);t=tondo(t,204,38,36);t=tondo(t,866,955,28);t=tondo(t,158,955,28)
# scritta della vecchia collaborazione: tolta su richiesta di Nicola
t=fondi(t,np.ones_like(t)*NERO,m1(402,257,702,304))
salva('limo-coda',t,np.ones((N,N)),88);cv2.imwrite('lim/f_coda.png',t)
luci=[[916,662,974,722,'f'],[50,662,108,722,'f'],[790,8,850,68,'f'],[174,8,234,68,'f'],[840,929,892,981,'f'],[132,929,184,981,'f'],[475,756,535,786,'f'],[612,756,668,786,'f']]
esporta('limo',b,dict(ruote=RU,luci=luci,insegna=[2.72,.9],frecce=[],fari=[[118,766,318,878],[706,766,906,878],[212,914,244,956],[780,914,812,956]]))
