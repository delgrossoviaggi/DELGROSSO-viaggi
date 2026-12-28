from fabbrica import *
b=Bus(pb.M);J=carica('ba2.json',0);A,B=cv2.imread('ro.png'),cv2.imread('bi.png');RU=(2.8,8.86,10.2);P=lambda p:poli(p,W,H,1,1.28)
u=np.arange(N)[None]*np.ones((N,1));y=np.arange(N)[:,None]*np.ones((1,N));Y=np.arange(H)[:,None]
def senzascritta(t,bx,v):
    x0,y0,x1,y1=[int(q*1.28) for q in bx];z=t[y0:y1,x0:x1];g=v[y0:y1,x0:x1]>.6;c=np.median(z[g],0);m=cv2.dilate(((z.mean(2)>c.mean()+9)&g).astype('uint8'),np.ones((5,5)));t=t.copy();t[y0:y1,x0:x1]=fondi(z,c,cv2.GaussianBlur(f32(m),(0,0),1.2));return t
def bordi(t,col,su):
    lim=np.interp(np.arange(W)/1.28,*su)*1.28;t=fondi(t,np.array(col,float),np.clip((lim-Y)/9,0,1));x=int(1935*1.28);v=t[:,x-8:x].mean(1,keepdims=True);v[int(190*1.28):]=np.median(t[int(200*1.28):int(300*1.28),x-150:x].reshape(-1,3),0);t[:,x:]=cv2.GaussianBlur(v,(1,31),0);return t
VE=[P([(45,52),(200,44),(350,46),(376,90),(370,165),(330,206),(230,242),(108,290),(96,250),(70,120)]),P([(432,38),(1000,44),(1990,56),(1950,188),(442,172)]),P([(0,140),(60,140),(100,290),(4,326)]),P([(0,60),(30,60),(45,122),(0,124)])]
VB=[P([(62,66),(200,58),(362,53),(378,95),(364,168),(312,214),(200,252),(110,284),(90,160)]),P([(432,40),(1990,38),(1975,170),(430,172)]),P([(0,150),(72,140),(104,285),(0,328)]),P([(0,85),(50,68),(72,130),(0,140)])]
spec=lambda p:p+[(N-x,y) for x,y in p[::-1]][1:]
TR=spec([(512,762),(284,742),(146,722),(130,540),(130,380),(140,220),(152,116),(300,96),(512,88)]);TB=spec([(512,752),(284,742),(128,705),(113,540),(110,300),(100,150),(124,112),(300,96),(512,88)])
def fronte(t,seam,src,nome,TAR,tm,**k):
    t=f32(t);z=src[:,::-1];t=fondi(t,z,seam);m=np.zeros((N,N),'float32');m[:104]=1;t=fondi(t,np.array(TAR,float),cv2.GaussianBlur(m,(0,0),6))
    if k.get('scritta') is not None:
        g=cv2.resize(LG[0:82],(228,32),interpolation=cv2.INTER_AREA)/255.;t[762:794,166:394]=fondi(t[762:794,166:394],np.array(k['scritta'],float),g)
    t,a,_=vetrofronte(t,tm,k['tergi'],b,None);salva(nome,t,a,87)
# ---- rosso: visto da destra e davanti
RS=(46,64,186);t=f32(campiona(b,J,'A',A,'muso',N,N,2));src=togli(t,(200,762,440,820));src=marchio(src,(0,0,2,2),(0,0,0),(0,0,0),False,1) if 0 else src
seam=np.where(y<800,np.clip((u-692)/26,0,1),np.clip((u-625)/50,0,1));seam=cv2.GaussianBlur(f32(seam),(0,0),4);fronte(t,f32(seam),src,'rosso-muso',RS,TR,tergi=[(236,728,520,640,.95),(640,726,730,668,.7)])
d=f32(campiona(b,J,'A',A,'dx',W,H));d=bordi(d,(52,62,172),([0,360,420,2000],[2,4,20,40]))
g=np.clip((d[...,0]-60)/60,0,1)*(1-np.max(VE,0))*(np.clip((Y-30)/40,0,1)) # toglie il velo azzurro del cielo dalla vernice
for v in VE[:2]: d=fondi(d,d*.62,v)
d=fondi(d,d*.8,np.maximum(VE[2],VE[3]))
G=(150,150,152);AR=(40,140,245)
pul=togli(d,(1268,194,1832,307),1.28);d=marchio(pul,(1290,196,1818,300),G,AR,True)
s=togli(d,(1268,194,1832,307),1.28);s=marchio(s,(1290,196,1818,300),G,AR,False)
s=ribalta(s,(4,408,124,472));s=senzascritta(s,(100,232,190,292),VE[0])
for t2,n,vv in((d,'dx',VE),(s,'sx',VE)):
    a=1-.12*np.max(vv,0);a,t2=buchi(b,n,RU,a,t2,.62);salva('rosso-'+n,t2,a)
l=coda(b,(46,60,170),'pb','rosso',G,AR)
# ---- bianco: visto da sinistra e davanti
BI=(238,238,237);t=f32(campiona(b,J,'B',B,'muso',N,N,2))*1.05;t=togli(t,(140,752,404,806));src=togli(t,(690,738,784,840));SCR=1
seam=np.where(y<812,np.clip((235-u)/60,0,1),np.clip((330-u)/60,0,1));seam=cv2.GaussianBlur(f32(seam),(0,0),2);fronte(t,seam,src,'bianco-muso',BI,TB,scritta=(130,60,30),tergi=[(236,728,470,650,1),(818,722,660,664,.8)])
s=f32(campiona(b,J,'B',B,'sx',W,H))*1.04;s=bordi(s,BI,([0,360,425,2000],[1,3,37,37]))
for v in VB[:2]: s=fondi(s,s*.5,v)
s=fondi(s,s*.75,np.maximum(VB[2],VB[3]))
BL=(140,58,24);s0=togli(s,(1300,684,1812,752) if 0 else (1300,184,1812,252),1.28);s=marchio(s0,(1318,190,1795,288),BL,BL,False);d=marchio(s0,(1318,190,1795,288),BL,BL,True)
for bx in((8,392,146,458),(332,208,416,258),(198,356,246,402)): d=ribalta(d,bx)
d=senzascritta(d,(100,232,190,290),VB[0]);d=senzascritta(d,(438,146,655,172),VB[1])
for t2,n,vv in((d,'dx',VB),(s,'sx',VB)):
    a=1-.12*np.max(vv,0);a,t2=buchi(b,n,RU,a,t2,.62);salva('bianco-'+n,t2,a)
l2=coda(b,BI,'pb','bianco',BL,BL)
e=dict(ruote=RU,luci=l,insegna=[2.72,.74],frecce=[],fari=[[70,815,290,890],[734,815,954,890]])
esporta('gt63',b,e,cupola(pb.CUPOLA))
