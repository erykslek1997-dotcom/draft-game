// One whole possession on the big floor, made of the approved moves. Everything is a function of time, so it can be stopped, slowed down and looked at anywhere.
// X = along the floor, 0 is the rim, he attacks to the right. D = depth, 250 is the middle, 500 is the near side line. A step is [X, down, up, D].
const MVN=(n)=>MV.find((m)=>m.n==n),FEAT=['b','w0','w1','heel','toe','k0','air','roll','e0','e1','dr','air2','hang'],LINES=['c','a','tw','h0','h1'];
// how high he has to jump to be over the rim at the dunk
const rimJump=(m,id)=>{const [a,z]=m.air,s=(m.hit-a)/(z-a);return(RIM+5+(m.hi||0)*.3-80*kOf(id))/(4*s*(1-s))};
const meets=(v)=>{if(![v.h0,v.h1].some((K)=>K.some((q)=>q[1]=='ball')))return v;const f=(K)=>K.map((q,i)=>q[1]!='ball'?q:[q[0],[(K[i-1][1][0]+K[i+1][1][0])/2*1.12,(K[i-1][1][1]+K[i+1][1][1])/2*1.12]]);return{...v,h0:f(v.h0),h1:f(v.h1)}};
class Man{
constructor(id,X,D){this.id=id;this.m={w:id,T:99,ball:[],px:[],dp:[],c:[],a:[],tw:[],h0:[],h1:[],f0:[],f1:[]};this.w=FEAT.map(()=>[]);this.memo={};this.end=0;this.X=X;this.D=D}
// put keys in, from t0 on; what was there later is gone
keys(k,l){const K=this.m[k],t=l[0][0],gap=k[0]=='h'?.2:'c a tw'.includes(k)?.12:.05;while(K.length>1&&K[K.length-1][0]>t-gap)K.pop();if(K.length&&K[K.length-1][0]>t-.01)K.pop();K.push(...l);return this}
feat(k,a,z,v){this.w[FEAT.indexOf(k)].push([a,z,v]);return this}
foot(n,l){const L=this.m['f'+n];for(const s of l){if(!Array.isArray(s)){L.push(s);continue}const isStep=(q)=>Array.isArray(q);while(L.length){const p=[...L].reverse().find(isStep);if(!p)break;if(p[1]>s[1]-.12){L.splice(L.lastIndexOf(p));continue}if(p[2]>s[1]-.13)p[2]=s[1]-.13;if(p[2]<p[1]+.02)p[2]=p[1]+.02;break}const i=L.findLastIndex(isStep);if(L.slice(i+1).some((q)=>q.t>s[1]-.04||q.t<L[i][2]+.02))L.length=i+1;L.push(s)}return this}
at(t){let g='';const o={};this.w.forEach((l,i)=>{const j=l.findIndex((q)=>t>=q[0]&&t<q[1]);g+=j+','});if(this.memo[g])return this.memo[g];const m={...this.m};g.split(',').forEach((j,i)=>{if(+j>=0&&j!=='')m[FEAT[i]]=this.w[i][+j][2]});return this.memo[g]=m}
pose(t){return pose(this.at(t),this.id,t)}
spot(t){return[key(this.m.px,t),key(this.m.dp,t)]}
// elbows held some special way by the last move go back to normal by t
calm(t){for(const k of ['e0','e1'])for(const f of this.w[FEAT.indexOf(k)])if(f[1]>t&&f[0]<t-.05){const K=f[2];while(K.length>1&&K[K.length-1][0]>t-.24)K.pop();K.push([t,-cl(key(this.m.tw,t)*2.6,-1,1)]);f[1]=t+.02}return this}
// a move from the lab. o: t = when its second 0 is, from, to = which part of it, dx = how far to shift it, D = depth (a number or keys), flip = the other way round, keep = his feet stay where they are until his first step, skip = what not to take
clip(mv,o){const old=!this.auto;let v=typeof mv=='string'?MVN(mv):mv;if(!old)v=meets(v);const {t,from=0,to=v.T,D=this.D,skip=[],keep=0}=o;if(o.flip!=null)v=mirror(v,o.flip);const dx=o.dx||0,yaw=v.yaw&&v.yaw.map(([s,q])=>[s,Math.sin(q*Math.PI/180)]),src={...v,tw:yaw||v.tw},cut=(K,f=(x)=>x)=>[[t+from,f(key(K,from))],...K.filter((q)=>q[0]>from+.03&&q[0]<to-.03).map(([s,q])=>[t+s,f(q)]),[t+to,f(key(K,to))]];
if(!skip.includes('px'))this.keys('px',cut(src.px,(x)=>x+dx));const Dk=Array.isArray(D)?D:[[t+from,D],[t+to,D]];this.keys('dp',Dk);
const real=(K)=>K.map((q)=>[q[0],q[1]=='ball'?[20,-34]:q[1]]);for(const k of LINES)if(!skip.includes(k)){const l=cut(k[0]=='h'?real(src[k]):src[k]);if(!old&&k[0]=='h'&&l[0][1][1]<-14){const p=key(this.m[k],t+from-.2);if(p&&p[1]>-6)l.unshift([t+from-.09,[(key(src.tw,from)<0?-1:1)*(20+13*WHO[this.id][2]),-2]])}this.keys(k,l)}
const d=(s)=>key(Dk,s);if(!skip.includes('feet'))for(const n of [0,1]){const L=src['f'+n].filter((q)=>Array.isArray(q)?q[2]>from&&q[1]<to:q.t>from&&q.t<to).map((q)=>Array.isArray(q)?[q[0]+dx,q[1]+t,Math.min(q[2],to+.4)+t,d((Math.max(q[1],from)+Math.min(q[2],to))/2+t)]:{...q,t:q.t+t});if(!L.length)continue;const f=L[0],mine=this.m['f'+n].filter(Array.isArray).pop();
if(Array.isArray(f)&&f[1]<=t+from){if(mine&&(keep||Math.hypot(mine[0]-f[0],mine[3]-f[3])<7)){mine[2]=f[2];L.shift();}else f[1]=t+from-(n==(o.first??0)?.22:.02)}this.foot(n,L)}
this.calm(t+from);for(const k of FEAT){const q=src[k];if(q==null||skip.includes(k)||old&&['dr','air2','hang'].includes(k))continue;if(k=='dr'){this.feat('dr',t+from,t+Math.min(to,q.end||99)+.16,{start:t+from,end:t+(q.end||99),s:[q.s[0]+t,...q.s.slice(1)],b:q.b.map((b)=>[b[0]+t,...b.slice(1)])});continue}if(k=='air2'||k=='hang'){this.feat(k,t+q[0]-.01,k=='hang'?t+src.air[1]+.4:t+q[1]+.02,[q[0]+t,q[1]+t,...q.slice(2)]);continue}if(k=='air'||k=='roll'){if(k=='air'){if(q[0]<to)this.feat('air',t+q[0]-.7,t+q[1]+.7,[q[0]+t,q[1]+t,q[2]=='rim'?rimJump(src,this.id):q[2]])}else this.feat('roll',t+from,t+to,q);continue}const e=Math.min(to,q[q.length-1][0]);if(e<=from)continue;const K=(q[0][0]<from?[[t+from,key(q,from)],...q.filter((x)=>x[0]>from+.02).map(([s,x])=>[t+s,x])]:q.map(([s,x])=>[s+t,x])),z=K[K.length-1][0];if(k=='heel'||k=='toe')K.unshift([K[0][0]-.1,0]);if(k[0]=='e'){const own=(s)=>-cl(key(this.m.tw,s)*2.6,-1,1);K.unshift([K[0][0]-.2,own(K[0][0]-.2)]);while(K[K.length-1][0]>t+to-.2)K.pop();K.push([t+to,own(t+to)])}this.feat(k,K[0][0],k[0]=='w'?z+.3:k=='b'?z:z+.02,K)}
this.end=t+to;return this}
// he runs along a path [[t, X, D], ...]. o: face (tw, by itself from the way he runs), low, back (facing against the run), hands: 'ball' = the near one dribbles
run(path,o={}){if(path[path.length-1][0]-path[0][0]<.24)return this.wait(path[0][0],path[path.length-1][0]+.1,'ready',o.face||.6,path[path.length-1][1],path[path.length-1][2]);const t0=path[0][0],t1=path[path.length-1][0],px=path.map((q)=>[q[0],q[1]]),dp=path.map((q)=>[q[0],q[2]]);let len=0;for(let i=1;i<path.length;i++)len+=Math.hypot(path[i][1]-path[i-1][1],path[i][2]-path[i-1][2]);const v=len/(t1-t0),q=cl((v-70)/130,0,1),slow=1-cl((v-20)/50,0,1),cad=o.cad||mix(.32,.2,q)+slow*.14,on=o.on||mix(.27,.13,q)+slow*.2,P=(t)=>[key(px,t),key(dp,t)],way=(t)=>{const a=P(cl(t-.08,t0,t1)),b=P(cl(t+.08,t0,t1)),l=Math.hypot(b[0]-a[0],b[1]-a[1]);return l<.5?[o.face>0||!o.face?.8:-.8,0]:[(b[0]-a[0])/l,(b[1]-a[1])/l]};
this.keys('px',px).keys('dp',dp);const f=[[],[]],hand=[[],[]],c=[],a=[],tw=[],lo=(o.low||0)+mix(.24,.24,q),hi=(o.low||0)+mix(.08,.03,q),lf=[0,1].map((n)=>(this.m['f'+n].filter(Array.isArray).pop()||[0,-9])[1]);let n=o.first??(lf[0]<=lf[1]?0:1);
for(let i=0,t=t0;t<t1-cad*.35;i++,t+=cad,n=1-n){const m=Math.min(t1,t+cad*.5+on/2+.04),p=P(m),w=way(m),re=o.back?3:mix(-3,-5,q),d=t+cad*.5+.04,s=Math.sign(w[0])||1,ax=Math.abs(w[0]),side=(n?1:-1)*(3+5*(1-ax)),sh=side*(1-ax);
if(!o.back)for(const [u,x,y] of [[.32,mix(-10,-15,q),mix(9,19,q)-slow*4],[.7,mix(6,13,q),mix(7,15,q)-slow*3]]){const L=f[n].length?f[n]:this.m['f'+n],pr=[...L].reverse().find(Array.isArray);if(pr)f[n].push({u,x:x*w[0]+sh,y})}
f[n].push([p[0]+re*w[0]+sh,d,Math.min(d+on,t1+.3),p[1]+re*w[1]+(n?-1:1)*2.5*ax*s]);
const fr=mix(13,17,q),bk=mix(-9,-13,q),fa=o.back?-s:s;(n?hand[1]:hand[0]).push([d,[bk*fa*ax+(n?12:-12)*(1-ax),mix(21,17,q)+slow*6]]);(n?hand[0]:hand[1]).push([d,[fr*fa*ax+(n?-12:12)*(1-ax),mix(11,0,q)+slow*10]]);c.push([d+on*.4,lo],[d+cad*.5+on*.2,hi]);const face=o.face??cl(w[0]*(o.back?-.75:.88),-.88,.88);tw.push([d,face]);a.push([d,(o.lean??mix(.1,.3,q)*(1-slow*.7))*w[0]*(o.back?1:1)])}
// a foot leaves the floor before the leg behind him gets too long
const R0=21*kOf(this.id),off=(p)=>{let z=p[2];while(z>Math.max(p[1]+.08,t0-.3)&&Math.abs(p[0]-key(this.m.px,z))>R0)z-=.01;p[2]=Math.min(p[2],z)};
for(const k of [0,1]){for(const p of f[k])if(Array.isArray(p))off(p);const L=f[k],base=this.m['f'+k];let pr=[...base].reverse().find(Array.isArray);const first=L.find(Array.isArray);if(pr&&first&&pr[2]>first[1]-.16)pr[2]=Math.max(pr[1]+.02,first[1]-cad*2+on);if(pr&&pr[2]>t0)off(pr);for(let i=0;i<L.length;i++){if(Array.isArray(L[i]))pr=L[i];else{const N=L.slice(i).find(Array.isArray);if(N[1]-pr[2]<.2){L.splice(i--,1);continue}L[i]={t:mix(pr[2],N[1],L[i].u),x:L[i].x,y:L[i].y}}}this.foot(k,L)}
if(!o.hands)this.keys('h0',hand[0]).keys('h1',hand[1]);else if(o.hands!='own'){this.keys('h1',hand[1].map(([t,[x,y]])=>[t,[x,y+7]]));this.keys('h0',[[t0,[8,22]]])}
this.keys('c',c.sort((x,y)=>x[0]-y[0])).keys('a',a).keys('tw',tw);this.calm(t0+.1);this.end=t1;return this}
// slides on defense along a path: the foot on the side he goes to moves first
slide(path,o={}){const t0=path[0][0],t1=path[path.length-1][0],px=path.map((q)=>[q[0],q[1]]),dp=path.map((q)=>[q[0],q[2]]),s=Math.sign(px[px.length-1][1]-px[0][1])||1,N=Math.max(1,Math.round((t1-t0)/(o.step||.4))),h=(t1-t0)/N,face=o.face??-.5,A=s>0?1:0,W=15*kOf(this.id)-1,X=[],c=[];
if(!this.m.f0.length)for(const n of [0,1])this.foot(n,[[px[0][1]+(n?W:-W),-1,n==A?t0+.1:t0+h*.5,dp[0][1]]]);
for(let i=0;i<=N;i++){const t=t0+i*h,x=key(px,t),d=key(dp,t);X.push([t,x]);c.push([t,.66]);if(i<N)c.push([t+h*.55,.58]);if(!i)continue;this.foot(A,[[x+W*s,t-h*.52,i<N?t+h*.05:t1+.4,d]]);this.foot(1-A,[[x-W*s,t-h*.04,i<N?t+h*.52:t1+.4,d]])}
const g=face<0?-1:1;this.keys('px',px).keys('dp',dp).keys('c',c).keys('a',[[t0+.1,.1*g],[t1,.1*g]]).keys('tw',[[t0+.1,face],[t1,face]]);
const w=(i)=>Math.sin(i*2.4)*3,H=[[],[]];for(let i=0;i<=N;i++){const t=t0+.12+i*h;if(t>t1&&i)break;H[g<0?0:1].push([t,[g*30,5+w(i)]]);H[g<0?1:0].push([t,[-g*25,7+w(i+1)]])}this.keys('h0',H[0]).keys('h1',H[1]);this.feat('roll',t0,t1+.3,.12);this.calm(t0+.1);this.end=t1;return this}
// he waits where he is. how: 'guard' = low, arms wide, 'ready' = hands in front of the chest, 'rest' = arms down
wait(t0,t1,how='ready',face=.6,X,D){const g=face<0?-1:1;if(how=='ready')face=g*Math.max(.68,Math.abs(face));const last=[0,1].map((n)=>this.m['f'+n].filter(Array.isArray).pop());X??=this.m.px.length?key(this.m.px,t0):this.X;D??=this.m.dp.length?key(this.m.dp,t0):this.D;const C={guard:.46,ready:.26,rest:.06,drib:.34}[how],w=how=='guard'||how=='drib'?14:how=='ready'?11:8;
this.keys('px',[[t0,X],[t1,X]]).keys('dp',[[t0,D],[t1,D]]);const c=[],h=[[],[]],a=[];for(let i=0,t=t0;t<=t1+.01;i++,t+=.7){const u=i%2;c.push([t,C+u*.07]);a.push([t,g*({guard:.1,ready:.08,rest:0,drib:.12}[how]+u*.02)]);const q={guard:[[g*28,6+u*3],[-g*24,8-u*3]],drib:[[8,22],[14,14+u]],ready:[[g*8,20-u*2],[g*12,19-u*2]],rest:[[-10,30-u],[12,30-u]]}[how],near=how=='rest'||how=='drib'||g>0?q:how=='ready'?[q[1],q[0]]:q;h[0].push([t,how=='guard'?(g<0?q[0]:q[1]):near[0]]);h[1].push([t,how=='guard'?(g<0?q[1]:q[0]):near[1]])}
this.keys('c',c).keys('a',a).keys('tw',[[t0,face],[t1,face]]).keys('h0',h[0]).keys('h1',h[1]).calm(t0+.1);
[0,1].forEach((n)=>{const x=X+(n?w:-w),l=last[n];if(l&&Math.abs(l[0]-x)<9&&Math.abs(l[3]-D)<9)l[2]=t1+.3;else{let on=l?t0-(n?.02:.2):-1;if(this.auto)while(on>0&&on<t0+.04&&Math.abs(key(this.m.px,on)-x)>20*kOf(this.id))on+=.02;this.foot(n,[[x,on,t1+.3,D+(n?-2:2)]])}});this.end=t1;return this}
}
// ---- the other basket. Attacking left is the same picture in a mirror: only his face and his number are not turned around
const FAR=-844,back=(x)=>FAR-x;
Man.prototype.turn=function(){const n=new Man(this.id),m=this.m,q=n.m,neg=(K)=>K.map(([t,v])=>[t,-v]),hs=(K)=>K.map(([t,v])=>[t,v=='rim'?v:[-v[0],v[1]]]);q.px=m.px.map(([t,x])=>[t,back(x)]);q.dp=m.dp.map((k)=>[...k]);q.c=m.c.map((k)=>[...k]);q.a=neg(m.a);q.tw=neg(m.tw);q.h0=hs(m.h1);q.h1=hs(m.h0);const ft=(L)=>L.map((s)=>Array.isArray(s)?[back(s[0]),s[1],s[2],s[3]]:{...s,x:-s.x});q.f0=ft(m.f1);q.f1=ft(m.f0);
FEAT.forEach((k,i)=>{const to={w0:'w1',w1:'w0',e0:'e1',e1:'e0'}[k]||k;if(k=='k0')return;for(const [a,z,v] of this.w[i])n.feat(to,a,z,k[0]=='w'?v.map(([t,d])=>[t,180-d]):k[0]=='e'?neg(v):k=='b'?hs(v):k=='dr'?{...v,s:[v.s[0],1-v.s[1],-v.s[2],v.s[3]],b:v.b.map(([t,h,x,y,g,w])=>[t,1-h,-x,-y,g,w])}:v)});n.end=this.end;return n};
// one man for the whole time: parts = [from when, the man, 1 = in the mirror]
// the last moment before t when a man and his mirror look the same: there he can be changed for the other one and nobody sees it
const look=(M,t,fl)=>{const q=M.pose(t),s=fl?[1,0]:[0,1],W=(x,y)=>[fl?back(q.X+x*q.k):q.X+x*q.k,q.z+y*q.k];return[W(q.hx,q.hip),...s.flatMap((n)=>[...reachOf(q,n).slice(1),[q.f[n].x,q.f[n].y]].map((v)=>W(v[0],v[1])))]},
seam=(a,b,fa,fb,t)=>{let best=[1e9,t];for(let u=t;u>t-1.8;u-=.02){const A=look(a,u,fa),B=look(b,u,fb),d=Math.max(...A.map((v,i)=>Math.hypot(v[0]-B[i][0],v[1]-B[i][1])));if(d<best[0]-.3)best=[d,u];if(d<.4)break}return best[1]};
class Track{constructor(...p){this.p=p;for(let i=1;i<p.length;i++)if(!p[i][4])p[i][0]=seam(p[i-1][1],p[i][1],p[i-1][2],p[i][2],p[i][0]);this.id=p[0][1].id}
part(t){let q=this.p[0];for(const x of this.p)if(t>=x[0])q=x;return q}flip(t){return this.part(t)[2]?1:0}loc(t){return t-(this.part(t)[3]||0)}at(t){const q=this.part(t);return q[1].at(t-(q[3]||0))}
mixing(t){const q=this.part(t),i=this.p.indexOf(q);return q[4]&&i>0&&t<q[0]+q[4]?[q,this.p[i-1],ease((t-q[0])/q[4])]:null}
pose(t){const q=this.part(t),p=q[1].pose(t-(q[3]||0)),x=this.mixing(t);if(!x)return p;const o=x[1],turn=!!o[2]!=!!q[2],E=[...EYE];if(turn){EYE[1]*=-1;EYE[2]*=-1}const r=o[1].pose(t-(o[3]||0));EYE.splice(0,4,...E);return blend(turn?mirrorPose(r):r,p,x[2])}
spot(t){const at=(q)=>{const [x,d]=q[1].spot(t-(q[3]||0));return[q[2]?back(x):x,d]},x=this.mixing(t),q=at(this.part(t));if(!x)return q;const o=at(x[1]);return[mix(o[0],q[0],x[2]),mix(o[1],q[1],x[2])]}}
const mirrorPose=(p)=>{const w=(l)=>[l[1],l[0]].map((q)=>Array.isArray(q)?[-q[0],q[1]]:{...q,x:-q.x});return{...p,X:back(p.X),tw:-p.tw,a:-p.a,hx:-p.hx,sx:-p.sx,S:w(p.S),H:w(p.H),f:w(p.f)}};
const blend=(a,b,u)=>{const o={...b};for(const k of ['X','z','tw','a','c','hip','hx','sx','sy','heel'])o[k]=mix(a[k]||0,b[k]||0,u);for(const k of ['S','H'])o[k]=b[k].map((q,i)=>[mix(a[k][i][0],q[0],u),mix(a[k][i][1],q[1],u)]);o.f=b.f.map((q,i)=>({...q,x:mix(a.f[i].x,q.x,u),y:mix(a.f[i].y,q.y,u),dy:mix(a.f[i].dy||0,q.dy||0,u),roll:mix(a.f[i].roll||0,q.roll||0,u)}));return o};
// one bounce after another from t0 to t1, about .6 s each
Man.prototype.dribble=function(t0,t1,o={}){const n=Math.max(1,Math.round((t1-t0)/(o.beat||.6))),h=(t1-t0)/n,k=o.hand||0,s=k?-1:1,x=o.x??15,f=o.f??23,y=o.y??34;this.feat('dr',t0,t1+.16,{start:t0,end:t1,s:[t0,k,x,y],b:[...Array.from({length:n},(_,i)=>[t0+(i+1)*h,k,f,x,y]),[99,k,x,x,y]]});return this};
// hands by hand: [[t, right, left], ...] instead of what was there
Man.prototype.hands=function(l){for(const [k,i] of [['h0',1],['h1',2]]){const K=this.m[k],a=l[0][0]-.14,z=l[l.length-1][0]+.14,keep=K.filter((q)=>q[0]<a||q[0]>z);keep.push(...l.map((q)=>[q[0],q[i]]));keep.sort((p,q)=>p[0]-q[0]);this.m[k]=keep}return this};
Man.prototype.set=function(k,l){const a=l[0][0]-.1,z=l[l.length-1][0]+.1;this.m[k]=[...this.m[k].filter((q)=>q[0]<a||q[0]>z),...l].sort((p,q)=>p[0]-q[0]);return this};
// ---- the possession: Parker brings it up, Shaq screens Lillard, Duncan steps up, the ball goes back out to Carter, he misses, Duncan boxes out and takes it
const PLAY=(()=>{const T=14.3,REL=6.47,CLANK=7.67,REB=8.21,PASS=5.25,GET=5.57,Z=(m)=>[m.id,m];
const par=new Man('par'),lil=new Man('lil'),sha=new Man('sha'),dun=new Man('dun'),car=new Man('car'),dre=new Man('dre'),mar=new Man('mar'),pie=new Man('pie'),mob=new Man('mob'),hor=new Man('hor');
// Parker: ten seconds of one man. One bounce for two steps, a gather, a turn and a chest pass
{const beats=[0,1,2,3,4,5,6].map((i)=>[(i+1)*.66,0,23,15,34]),p=[[0,-560,262],[2.3,-401,264],[2.9,-355,270],[3.3,-322,280],[3.8,-268,288],[4.3,-208,286],[4.72,-163,280]];
par.foot(0,[[-566,-1,.05,262]]).foot(1,[[-552,-1,.16,262]]);par.m.h0.push([0,[8,22]]);par.m.dr={end:4.62,s:[0,0,15,34],b:[...beats,[9,0,15,15,34]]};
par.run(p,{cad:.33,on:.36,hands:'ball',lean:.2});for(const q of par.m.h1)q[1]=[q[1][0]*.95,q[1][1]+2];
par.foot(1,[[-162,4.7,5.05,280]]).foot(0,[[-142,4.88,9,280]]);
const C=mirror(CHEST,-416);par.clip({...C,T:2.2,f0:[],f1:[]},{t:4.63,from:.24,to:1.66,dx:57,D:280});par.foot(1,[[-175,5.19,7.3,280]]);par.m.f0.filter(Array.isArray).pop()[2]=7.1;
par.wait(6.35,7,'rest',-.5,-162,280);par.m.f0.filter(Array.isArray).pop()[2]=7.1;par.run([[7.05,-162,280],[7.6,-200,280],[8,-250,282]],{})}
// Shaq: up from the block, the screen, the roll, and Duncan's back in front of him
{const S=MVN('Screen');sha.wait(0,.75,'rest',-.3,-150,206);sha.run([[.75,-150,206],[1.5,-198,228],[2.42,-262,250]],{});
sha.clip(S,{t:2.3,from:.26,to:1.72,dx:-115,D:250});sha.run([[4.02,-256,250],[4.6,-214,248],[5.4,-160,246],[6.3,-136,246]],{});
sha.clip(MVN('Box out').foe,{t:REL,from:.1,to:2.6,D:246});sha.wait(9.1,9.4,'rest',.5,-104,246)}
// Lillard: in front of the ball, into the screen, then after him
{const F=MVN('Screen').foe2;lil.slide([[0,-498,258],[.8,-444,258],[1.6,-392,257],[2.3,-347,255]],{step:.34});
lil.clip(F,{t:2.3,from:.05,to:1.55,dx:-115,D:254});lil.run([[3.9,-309,254],[4.6,-286,256],[5.2,-274,258]],{});lil.wait(5.25,7.95,'guard',.6,-272,258)}
// Duncan: drops with the drive, turns, puts Shaq on his back and goes up
{dun.wait(0,1.1,'guard',-.5,-112,232);dun.slide([[1.1,-112,232],[2.4,-172,246]]);dun.wait(2.4,3.3,'guard',-.55,-172,246);dun.slide([[3.3,-172,246],[4.2,-128,258],[4.9,-98,264]]);dun.run([[4.95,-98,264],[5.7,-78,256],[6.4,-62,250]],{face:-.5,low:.2});
dun.clip('Box out',{t:REL,from:.05,to:2.24,D:250})}
// Carter: out of the corner into the free space, the catch, the shot, the head in his hands
{car.wait(0,1.6,'ready',-.45,-72,448);car.wait(1.6,3.35,'ready',-.6,-72,448);car.run([[3.35,-72,448],[4,-126,430],[4.7,-200,396],[5.12,-232,384]],{});
const c=MVN('Catch');car.clip(c,{t:GET-.92,from:.56,to:1.22,dx:-19,D:383});
const J=MVN('Jump shot'),j=REL-.62;car.clip(J,{t:j,from:.06,to:1.62,dx:-50,D:[[j,383],[j+1.6,382]],skip:['feet']});
car.m.f0.filter(Array.isArray).pop()[2]=j+.5;car.m.f1.filter(Array.isArray).pop()[2]=j+.5;car.foot(0,[{t:j+.78,x:1.5,y:-4},[-222,j+1.08,8.2,382]]).foot(1,[{t:j+.78,x:-3.5,y:-3.5},[-207,j+1.08,8,382]]);
const M=MVN('After a miss');car.clip(M,{t:7.42,from:.62,to:M.T,dx:-214-key(M.px,1.4),D:382})}
// Drexler: helps in the lane, then runs out with a hand up
{dre.wait(0,1.7,'ready',-.4,-46,396);dre.wait(1.7,3.5,'guard',-.4,-46,396);dre.run([[3.5,-46,396],[4.3,-70,366],[4.8,-84,358],[5.3,-108,370]],{face:-.6,low:.12});
const C=MVN('Contest');dre.clip(C,{t:REL-1.17,from:.05,to:2.24,dx:-50,D:[[5.35,371],[6.2,382],[8.2,382]]});}
// the other four hold their men
{mar.wait(0,2.6,'ready',-.35,-24,40);mar.wait(2.6,6.7,'ready',-.5,-24,40);mar.run([[6.7,-24,40],[7.4,-46,84],[8,-62,112]],{});mar.wait(8,8.4,'ready',.6,-62,112);
pie.wait(0,2.6,'guard',-.4,-56,88);pie.slide([[2.6,-56,88],[3.6,-76,122]]);pie.wait(3.6,6.6,'guard',-.5,-76,122);pie.run([[6.6,-76,122],[7.3,-48,140],[7.7,-34,150]],{low:.15,face:-.4});pie.wait(7.7,8.5,'ready',-.5,-34,150);
mob.wait(0,3,'ready',-.4,-216,74);mob.wait(3,6.6,'ready',-.3,-216,74);mob.run([[6.6,-216,74],[7.3,-180,112],[7.9,-150,136]],{});mob.wait(7.9,8.3,'ready',.6,-150,136);
hor.wait(0,3.4,'guard',-.5,-168,104);hor.wait(3.4,6.6,'guard',-.5,-168,104);hor.run([[6.6,-168,104],[7.2,-134,138],[7.6,-116,152]],{face:-.4,low:.2});hor.wait(7.6,8.6,'ready',.5,-116,152)}
// ---- and the other way: the outlet, one bounce, the lob, the dunk. From here on they attack the other basket
const C=10.75,OUT=9.12,GET2=9.76,LOB=C+.44,UP=C+1.14,HIT=C+1.36,V=Object.fromEntries([par,car,mar,mob,sha,lil,dre,pie,hor,dun].map((m)=>[m.id,m.turn()]));
V.dun.clip('Overhead pass',{t:OUT-.68,from:.2,to:1.5,dx:back(-54)+215,D:250});V.dun.run([[10,back(-54)+11,250],[10.8,-730,256],[12.4,-600,262],[14.9,-430,266]],{});
V.lil.run([[7.95,-572,258],[8.6,-516,270],[9.76,-412,296],[10.3,-334,300],[10.72,-279,300]],{});V.lil.set('tw',[[9.3,.6],[9.72,.4],[10,.6]]);V.lil.hands([[9.4,[-10,8],[8,6]],[9.76,[6,1],[17,0]],[10.03,[10,14],[17,14]]]);V.lil.dribble(10.05,10.6);V.lil.hands([[10.6,[14,20],[19,19]]]);
V.lil.clip('Lob pass',{t:C,from:.06,to:1.2,D:300});{const A=MVN('After a three');V.lil.clip(A,{t:HIT-.7,from:.86,to:A.T-.4,dx:-259+151,D:300,skip:['feet']})}V.lil.run([[13.75,-257,300],[15.6,-150,286]],{});
V.dre.run([[7.62,back(-154),382],[8.3,-622,374],[9.4,-438,330],[10.3,-284,276],[C,-220,254]],{});V.dre.clip('Alley-oop',{t:C,from:.02,to:1.74,D:252});{const A=MVN('After a dunk'),x=key(V.dre.m.px,C+1.74);V.dre.clip(A,{t:C+1.34,from:.42,to:A.T,dx:x-key(A.px,.42),D:252})}
V.par.run([[8,-594,282],[9.2,-400,286],[10.2,-236,284],[10.55,-206,284]],{});V.par.wait(10.6,11.7,'guard',-.55,-203,284);V.par.wait(11.7,14.9,'rest',.4,-203,284);
V.mob.run([[8.3,-694,136],[9.2,-600,140],[12.1,-176,170],[12.6,-150,176]],{});V.mob.wait(12.65,14.9,'rest',.4,-148,176);V.mar.run([[8.4,-782,112],[9.4,-690,100],[12.6,-300,104],[13.1,-268,110]],{});V.mar.wait(13.15,14.9,'rest',.5,-266,110);
V.sha.run([[9.4,-740,246],[10.4,-650,240],[14.9,-330,226]],{});V.pie.run([[8.5,-810,150],[9.4,-710,100],[12.6,-250,62],[13,-222,60]],{});V.pie.wait(13.05,14.9,'ready',.6,-220,60);V.hor.run([[8.6,-728,152],[9.4,-650,176],[14.9,-290,200]],{});
{const x=back(-214);V.car.run([[10.3,x,382],[11,x+50,378],[15.6,-280,346]],{})}
const START={par:7.9,lil:7.9,dun:OUT-.6,dre:7.55,sha:9.35,mar:8.35,pie:8.45,mob:8.25,hor:8.55,car:10.2};
const men=Object.fromEntries([par,car,mar,mob,sha,lil,dre,pie,hor,dun].map((m)=>[m.id,new Track([-9,m],[START[m.id],V[m.id],1])]));
// the ball: bt = he dribbles, two = in his hands, pass / shot / in = from hands or a place to a place, how high the arc is
const ball=[['bt',0,4.62,'par'],['two',4.62,PASS,'par'],['pass',PASS,GET,'par','car',3],['two',GET,REL,'car'],['shot',REL,CLANK,'car',[-10,250,129],62],['in',CLANK,REB,[-10,250,129],'dun',18],['two',REB,OUT,'dun'],['pass',OUT,GET2,'dun','lil',34],['two',GET2,10.05,'lil'],['bt',10.05,10.6,'lil'],['two',10.6,LOB,'lil'],['pass',LOB,UP,'lil','dre',40],['two',UP,C+1.24,'dre'],['h0',C+1.24,HIT,'dre'],['net',HIT,99,[FAR,250,121]]];
const say=[[0,'Parker brings it up.'],[2.3,'Shaq comes up to set a screen...'],[3.25,'Lillard runs right into it! Parker turns the corner.'],[4.75,'Duncan steps up...'],[PASS,'Back out to Carter!'],[6.2,'Carter, for three...'],[CLANK,'Off the rim!'],[REB,'Duncan boxed Shaq out and takes the board!'],[OUT,'Throws it ahead to Lillard!'],[10.1,'Only Parker is back...'],[LOB,'Lillard throws it up...'],[HIT,'DREXLER! What a finish!',1]];
const ev=[[CLANK,{clank:'b'}],[HIT,{s:'a',by:'dre',pts:2,t:'SLAM',log:'Alley-oop on the break',w:'At the rim, assist Lillard'}]],slow=[[UP-.12,HIT+.1,.45]],wide=[[0,1],[9,1],[10.2,1.12],[11,1.12],[11.8,.92],[12.7,.92],[13.6,1.12],[14.6,1.14]];
// where the camera looks along the floor
const cam=[[0,-452],[1,-400],[2.3,-318],[3.4,-262],[4.6,-196],[5.5,-150],[6.4,-132],[7.5,-102],[8.4,-108],[9,-190],[9.8,-420],[10.8,-630],[11.6,-800],[12.5,-830],[13.4,-760],[14.6,-756]];
const lit=[[0,['par']],[2.2,['par','sha']],[3.1,['par','lil']],[4.1,['par']],[PASS,['car']],[5.9,['car']],[CLANK-.4,['dun']],[REB+.3,['dun']],[GET2-.3,['lil']],[LOB,['dre']]];
const rings=[[2.7,3.7,'sha']];return{names:[[0,'Kick-out three'],[8.5,'Off the rebound']],lit,ev,slow,wide,T,men,ball,say,cam,rings,end:'a',REL,CLANK,REB,GET,PASS}})();
// where the ball is at t: who has it, or from where to where it flies
const ballOf=(P,t)=>{let i=0;while(i<P.ball.length-1&&t>=P.ball[i+1][1])i++;const s=P.ball[i];return{s,i,u:cl((t-s[1])/(s[2]-s[1]),0,1),prev:P.ball[i-1]}};
// the ball in his hand: [from his hips along the floor, up, the same in his own picture (it is a mirror when he attacks left)]
const inHand=(P,id,t,how)=>{const M=P.men[id],m=M.at(t),q=M.pose(t),L=M.loc(t),off=t-L,f=M.flip(t)?-1:1,D=m.dr,own=(x,y)=>[(x-q.X)*f,y,x-q.X],bt=(s)=>{const o=beat(m,s);return[q.X+o.x*q.k,o.y*q.k]},hd=(h)=>held(m,id,L,h,q);if(how=='bt'){const p=bt(L);if(D.start!=null&&L-D.start<.16){const h=hd('two'),v=ease((L-D.start)/.16);return own(mix(h[0],p[0],v),mix(h[1],p[1],v))}return own(...p)}
const h=how=='h0'||how=='h1'?how:'two',p=hd(h),s=P.ball.find((b)=>b[0]==how&&b[3]==id&&t>=b[1]-1e-6&&t<=b[2]+1e-6),pr=s&&P.ball[P.ball.indexOf(s)-1];if(pr&&pr[3]==id&&s[4]==null&&t-s[1]<.16){const o=pr[0]=='bt'&&D?bt(pr[2]-off):'two h0 h1'.includes(pr[0])?hd(pr[0]):p,v=ease((t-s[1])/(pr[0]=='bt'?.16:.09)>1?1:(t-s[1])/(pr[0]=='bt'?.16:.09));return own(mix(o[0],p[0],v),mix(o[1],p[1],v))}return own(...p)};
// through the net and down: how high, t after it went in
const dropAt=(x)=>{if(x<.16)return RIM-34*x/.16;const y=x-.16,T=.42;return y<T?(RIM-34-BR)*(1-(y/T)**2)+BR:BR+Math.abs(Math.sin((y-T)*7.4))*24*Math.exp(-(y-T)*2.2)};
