import json,glob,dlib,numpy as np,sys
from PIL import Image
sp=dlib.shape_predictor(glob.glob('v/**/shape_predictor_68*.dat',recursive=True)[0]);det=dlib.get_frontal_face_detector()
def pts(rgb,box=None):
    if box is None:
        r,s,_=det.run(rgb,1,-.3)
        if not r: return None
        b=max(zip(r,s),key=lambda t:t[0].width()*(1 if t[1]>0 else .4))[0] # the player, not a face in the crowd
        box=[b.left(),b.top(),b.right(),b.bottom()]
    q=sp(rgb,dlib.rectangle(*map(int,box)));return np.array([(p.x,p.y) for p in q.parts()],float)
def meas(q):
    l,r=q[36:42].mean(0),q[42:48].mean(0);e=(l+r)/2;c=q[8];n=q[30]
    roll=np.degrees(np.arctan2(*(r-l)[::-1]));u=(r-l)/np.linalg.norm(r-l)
    side=[np.linalg.norm(q[0]-n),np.linalg.norm(q[16]-n)]
    return dict(e=e.tolist(),d=float(np.linalg.norm(c-e)),roll=float(roll),yaw=float(np.log(side[0]/side[1])),cx=float((q[0][0]+q[16][0])/2))
if __name__=='__main__':
    N='Stephen Curry|Shai Gilgeous-Alexander|Kareem Abdul-Jabbar|Magic Johnson|Kevin Durant|Bill Russell|Allen Iverson|Steve Nash|Victor Wembanyama|George Gervin|Donovan Mitchell|Jusuf Nurkić'.split('|')
    ids={p['n']:p['id'] for p in json.load(open('rep/players_all.json'))}; O={o['f']+o['n']:o for o in json.load(open('rep/ranked.json'))}
    T=[]
    for n,i in list(ids.items())[:60]:
        f=f'/workspace/draft-game/public/headshots/{i}.png'
        try: im=Image.open(f).convert('RGBA')
        except Exception: continue
        W,H=im.size;bg=Image.new('RGBA',im.size,(150,150,150,255));bg.alpha_composite(im);q=pts(np.array(bg.convert('RGB').resize((640,int(640*H/W)),3)))
        if q is not None:
            m=meas(q);s=640;T.append([m['e'][1]/(s*H/W),m['d']/(s*H/W),m['cx']/s,H/W])
    print('NBA median eyeY,eye-chin,cx,ratio',np.median(T,0).round(3),np.std(T,0).round(3),len(T))
    for p in json.load(open('rep/plan.json')):
        if p['n'] in N:
            o=O[p['f']+p['n']];im=Image.open(p['f']).convert('RGB');m=meas(pts(np.array(im),o['box']));print(p['key'],im.size,{k:np.round(v,2).tolist() for k,v in m.items()})
