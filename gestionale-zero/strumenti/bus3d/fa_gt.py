from fabbrica import *
b=Bus(gt53.M);J=carica('ba.json',.19);F,S,R=[cv2.imread(f) for f in('fr0.png','sx0.png','gt_im.png')];TAR=(184,174,168)
mF,mR,mS=[campiona(b,J,k,i,'muso',N,N,2) for k,i in(('F',F),('R',R),('S',S))]
d=campiona(b,J,'R',R,'dx',W,H);s=campiona(b,J,'S',S,'sx',W,H)
# colori: stessa vernice in tutte le foto
mF=neutra(mF,(400,645,600,665),TAR);mR=neutra(mR,(90,780,200,790) if 0 else (400,645,600,665),TAR);mS=neutra(mS,(560,645,800,665),TAR);d=neutra(d,(400,290,640,430),TAR);s=neutra(s,(330,300,680,420),TAR)
u=np.arange(N)/N;wl=np.clip((.155-u)/.03,0,1)[None]*np.ones((N,1));wr=np.clip((u-.90)/.03,0,1)[None]*np.ones((N,1));t=fondi(fondi(f32(mF),mR,wl),mS,wr)
g=t.mean(2,keepdims=True)*np.array(TAR)/np.mean(TAR);m=np.zeros((N,N),'float32');m[280:770,935:]=1;t=fondi(t,g,cv2.GaussianBlur(m,(0,0),6))
# tetto davanti: via cielo e bracci degli specchi
yy=np.arange(N)[:,None]*np.ones((1,N));k=np.clip((30-yy)/16,0,1);t=fondi(t,np.array(TAR)*1.05,k)
for x0,x1 in((0,95),(905,1024)): m=np.zeros((N,N),'float32');m[0:300 if x0 else 175,x0:x1]=1;t=fondi(t,np.array(TAR,float)*1.02,cv2.GaussianBlur(m,(0,0),7))
t,a,_=vetrofronte(t,[(90,124),(300,117),(512,115),(724,117),(934,124),(946,400),(946,640),(512,643),(76,640),(76,400)],[(205,662,300,585,1),(842,662,690,592,1)],b,None)
salva('gt53-muso',t,a,86)
P=lambda p:poli(p,W,H,1,1.28)
vd=[P([(122,50),(300,48),(450,51),(820,42),(1220,22),(1600,12),(1992,10),(1992,196),(1200,197),(1190,138),(1005,138),(1010,204),(245,207),(138,247)]),P([(10,130),(97,137),(118,265),(20,305)]),P([(0,42),(70,42),(100,108),(0,108)])]
# fiancata sinistra: vetri come quelli del lato destro, stessa vetratura
top=np.interp(np.arange(W)/1.28,[0,112,430,850,1190,1600,2000],[42,45,52,48,44,34,26])*1.28;bot=np.interp(np.arange(W)/1.28,[0,105,135,272,300,2000],[110,112,216,216,213,213])*1.28
td=np.interp(np.arange(W)/1.28,[0,122,450,820,1220,1600,2000],[42,48,51,42,22,12,10])*1.28+6;bd=np.interp(np.arange(W)/1.28,[0,105,138,272,300,2000],[106,108,215,215,205,197])*1.28-3
dv=ribalta(d,(128,192,275,212),3);xs=np.arange(W,dtype='float32');i0,i1=int(990*1.28),int(1205*1.28);xs[i0:i1]=2*i0-xs[i0:i1]-4
Y=np.arange(H)[:,None];r=(Y-top)/(bot-top);mx=np.broadcast_to(xs,(H,W)).astype('float32');my=f32(td[xs.astype(int)]+r*(bd-td)[xs.astype(int)]);v=cv2.remap(f32(dv),mx,my,cv2.INTER_LINEAR)
vs=[P([(112,48),(430,57),(850,52),(1190,47),(1600,37),(1988,29),(1988,212),(243,212),(137,254)]),P([(0,130),(92,130),(104,250),(6,292)]),P([(0,44),(72,46),(98,108),(0,108)])]
s=fondi(s,v,vs[0]);s=fondi(s,s*.42,vs[1]);s=fondi(s,s*.55,vs[2])
l=cv2.cvtColor(s.clip(0,255).astype('uint8'),cv2.COLOR_BGR2LAB).astype('float32');ab=l[...,1:]-128;w=f32(np.hypot(ab[...,0],ab[...,1])<22);g=cv2.GaussianBlur(ab*w[...,None],(0,0),50)/(cv2.GaussianBlur(w,(0,0),50)[...,None]+1e-3);low=np.clip((Y-215*1.28)/8,0,1)[...,None];l[...,1:]-=g*.85*low;s=fondi(s,f32(cv2.cvtColor(l.clip(0,255).astype('uint8'),cv2.COLOR_LAB2BGR)),low[...,0]*np.ones((H,W)))
tt=np.interp(np.arange(W)/1.28,[0,560,900,2000],[34,16,8,3])*1.28
for q,arr in enumerate((d,s)):
    lim=tt if q==0 else np.interp(np.arange(W)/1.28,[0,400,2000],[34,38,14])*1.28
    arr[:]=fondi(arr,np.array(TAR,float)*1.06,np.clip((lim-Y)/8,0,1));x=int(1975*1.28);arr[:,x:]=cv2.GaussianBlur(arr[:,x-6:x].mean(1,keepdims=True),(1,21),0)
RU=(2.94,9.6)
for n,arr,vv,nm in(('dx',d,vd,'gt53-dx'),('sx',s,vs,'gt53-sx')):
    a=1-.12*np.max(vv,0);a,arr=buchi(b,n,RU,a,arr);salva(nm,arr,a)
luci=coda(b,TAR,'gt','gt53',(104,42,196),(150,80,110));json.dump(luci,open('luci_gt.json','w'))
ruota(R,J['cam']['R'],'R',2.94,-1.213,.19,'ru_gt1.png');ruota(S,J['cam']['S'],'S',2.94,1.213,.19,'ru_gt2.png')
esporta('gt53',b,dict(ruote=RU,vernice='#a8aeb8',luci=luci,fari=[[136,800,205,842],[210,802,278,844],[286,802,350,844],[686,802,745,842],[762,802,818,842],[834,802,893,842]],frecce=[[8,800,108,846],[906,800,984,842]],insegna=[2.69,.72]))
