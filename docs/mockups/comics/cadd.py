"""cadd.py <image> <key> <player>: cut a comic portrait out and set it in the shared frame (eyes, chin and centre in one place)."""
import sys,json,os,numpy as np,cv2
from PIL import Image
sys.path.insert(0,'code')
from lm import pts,meas
from rembg import new_session
f,k,n=sys.argv[1:4]; D='/workspace/draft-game/node_modules/.photos/com'
im=Image.open(f).convert('RGB'); im.save(f'com/in/{k}.png'); a=np.array(im); q=pts(a); assert q is not None,'no face'
m=meas(q); al=np.array(new_session('birefnet-general-lite').predict(im)[0]).astype(np.uint8)
_,l=cv2.connectedComponents((al>100).astype(np.uint8)); t=l[int(q[30][1]),int(q[30][0])]; assert t,'face not in mask'
al[cv2.dilate((l==t).astype(np.uint8),np.ones((5,5)))==0]=0
cs,_=cv2.findContours((al>100).astype(np.uint8),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)
c=[c for c in cs if cv2.pointPolygonTest(c,tuple(map(float,q[30])),False)>=0]
hull=np.zeros_like(al); cv2.fillPoly(hull,[cv2.convexHull(q.astype(np.int32))],255) # only inside the face: teeth and eyes are not background
_,bl=cv2.connectedComponents((al<=100).astype(np.uint8)); edge=set(bl[0])|set(bl[-1])|set(bl[:,0])|set(bl[:,-1]) # a profile has real background in front of the face
al=np.where((hull>0)&~np.isin(bl,list(edge)),255,al).astype(np.uint8)
s=.288*234/m['d']*(float(sys.argv[4]) if len(sys.argv)>4 else 1); # a fourth argument scales the head, for wide arms
r=np.dstack([a,al]).astype(np.float32); r[...,:3]*=r[...,3:]/255
rot=float(np.clip(m['roll'],-9,9))*.8; M=cv2.getRotationMatrix2D((m['cx'],m['e'][1]),rot,s); M[0,2]+=.497*320-m['cx']; M[1,2]+=.35*234-m['e'][1]
w=cv2.warpAffine(al,M+np.float32([[0,0,320],[0,0,0]]),(960,234)); _,wl=cv2.connectedComponents((w>60).astype(np.uint8)); fw=wl[82,int(M[0]@[m['e'][0],m['e'][1],1])+320]; body=cv2.dilate((wl==fw).astype(np.uint8),np.ones((3,3))) # a ball or a hand that joins the body only below the card goes
xs=np.where(((w>128)&(body>0)).any(0))[0]-320 # keep both shoulders in the frame when there is room
lo,hi=xs[0],xs[-1]; sh=int(np.clip((319-hi-lo)/2 if hi-lo>312 else max(4-lo,0)-max(hi-315,0),-34,34)); M[0,2]+=sh
r=cv2.warpAffine(cv2.GaussianBlur(r,(0,0),max(.35/s,.1)),M,(320,234)); r*=cv2.warpAffine(body.astype(np.float32),np.float32([[1,0,sh-320],[0,1,0]]),(320,234))[...,None]; A=r[...,3:]; r[...,:3]=np.where(A>0,r[...,:3]*255/np.maximum(A,1),0)
Image.fromarray(np.clip(r,0,255).astype(np.uint8)).save(f'{D}/{k}.png'); print(k,im.size,'scale',round(s,2),'rot',round(rot,1),'shift',sh,'span',lo,hi,'top row alpha',int(r[0,:,3].max()))
J=json.load(open('com/set.json')) if os.path.exists('com/set.json') else {}
J[k]=n; json.dump(J,open('com/set.json','w'),ensure_ascii=False)
json.dump([j for k,n in J.items() for j in (dict(key='now-'+k,name=n),dict(key=k,name=n,src=f'/node_modules/.photos/com/{k}.png'))],open('com/jobs.json','w'),ensure_ascii=False)
