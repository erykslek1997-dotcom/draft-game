// One whole possession on the big floor, made of the approved moves. Everything is a function of time, so it can be stopped, slowed down and looked at anywhere.
// X = along the floor, 0 is the rim, he attacks to the right. D = depth, 250 is the middle, 500 is the near side line. A step is [X, down, up, D].
const MVN=(n)=>MV.find((m)=>m.n==n),FEAT=['b','w0','w1','heel','toe','k0','air','roll','e0','e1'],LINES=['c','a','tw','h0','h1'];
class Man{
constructor(id,X,D){this.id=id;this.m={w:id,T:99,ball:[],px:[],dp:[],c:[],a:[],tw:[],h0:[],h1:[],f0:[],f1:[]};this.w=FEAT.map(()=>[]);this.memo={};this.end=0;this.X=X;this.D=D}
// put keys in, from t0 on; what was there later is gone
keys(k,l){const K=this.m[k],t=l[0][0],gap=k[0]=='h'?.2:'c a tw'.includes(k)?.12:.05;while(K.length>1&&K[K.length-1][0]>t-gap)K.pop();if(K.length&&K[K.length-1][0]>t-.01)K.pop();K.push(...l);return this}
feat(k,a,z,v){this.w[FEAT.indexOf(k)].push([a,z,v]);return this}
foot(n,l){const L=this.m['f'+n];for(const s of l){if(!Array.isArray(s)){L.push(s);continue}const isStep=(q)=>Array.isArray(q);while(L.length){const p=[...L].reverse().find(isStep);if(!p)break;if(p[1]>s[1]-.12){L.splice(L.lastIndexOf(p));continue}if(p[2]>s[1]-.13)p[2]=s[1]-.13;if(p[2]<p[1]+.02)p[2]=p[1]+.02;break}const i=L.findLastIndex(isStep);if(L.slice(i+1).some((q)=>q.t>s[1]-.04||q.t<L[i][2]+.02))L.length=i+1;L.push(s)}return this}
at(t){let g='';const o={};this.w.forEach((l,i)=>{const j=l.findIndex((q)=>t>=q[0]&&t<q[1]);g+=j+','});if(this.memo[g])return this.memo[g];const m={...this.m};g.split(',').forEach((j,i)=>{if(+j>=0&&j!=='')m[FEAT[i]]=this.w[i][+j][2]});return this.memo[g]=m}
pose(t){return pose(this.at(t),this.id,t)}
spot(t){return[key(this.m.px,t),key(this.m.dp,t)]}
// a move from the lab. o: t = when its second 0 is, from, to = which part of it, dx = how far to shift it, D = depth (a number or keys), flip = the other way round, keep = his feet stay where they are until his first step, skip = what not to take
clip(mv,o){let v=typeof mv=='string'?MVN(mv):mv;const {t,from=0,to=v.T,D=this.D,skip=[],keep=0}=o;if(o.flip!=null)v=mirror(v,o.flip);const dx=o.dx||0,yaw=v.yaw&&v.yaw.map(([s,q])=>[s,Math.sin(q*Math.PI/180)]),src={...v,tw:yaw||v.tw},cut=(K,f=(x)=>x)=>[[t+from,f(key(K,from))],...K.filter((q)=>q[0]>from+.03&&q[0]<to-.03).map(([s,q])=>[t+s,f(q)]),[t+to,f(key(K,to))]];
if(!skip.includes('px'))this.keys('px',cut(src.px,(x)=>x+dx));const Dk=Array.isArray(D)?D:[[t+from,D],[t+to,D]];this.keys('dp',Dk);
const real=(K)=>K.map((q)=>[q[0],q[1]=='ball'||q[1]=='rim'?[20,-34]:q[1]]);for(const k of LINES)if(!skip.includes(k))this.keys(k,cut(k[0]=='h'?real(src[k]):src[k]));
const d=(s)=>key(Dk,s);if(!skip.includes('feet'))for(const n of [0,1]){const L=src['f'+n].filter((q)=>Array.isArray(q)?q[2]>from&&q[1]<to:q.t>from&&q.t<to).map((q)=>Array.isArray(q)?[q[0]+dx,q[1]+t,Math.min(q[2],to+.4)+t,d((Math.max(q[1],from)+Math.min(q[2],to))/2+t)]:{...q,t:q.t+t});if(!L.length)continue;const f=L[0],mine=this.m['f'+n].filter(Array.isArray).pop();
if(Array.isArray(f)&&f[1]<=t+from){if(mine&&(keep||Math.hypot(mine[0]-f[0],mine[3]-f[3])<7)){mine[2]=f[2];L.shift();}else f[1]=t+from-(n==(o.first??0)?.22:.02)}this.foot(n,L)}
for(const k of FEAT){const q=src[k];if(q==null||skip.includes(k))continue;if(k=='air'||k=='roll'){if(k=='air'){if(q[0]<to)this.feat('air',t+q[0]-.7,t+q[1]+.7,[q[0]+t,q[1]+t,q[2]])}else this.feat('roll',t+from,t+to,q);continue}const e=Math.min(to,q[q.length-1][0]);if(e<=from)continue;const K=(q[0][0]<from?[[t+from,key(q,from)],...q.filter((x)=>x[0]>from+.02).map(([s,x])=>[t+s,x])]:q.map(([s,x])=>[s+t,x])),z=K[K.length-1][0];if(k=='heel'||k=='toe')K.unshift([K[0][0]-.1,0]);if(k[0]=='e'){const own=(s)=>-cl(key(this.m.tw,s)*2.6,-1,1);K.unshift([K[0][0]-.2,own(K[0][0]-.2)]);while(K[K.length-1][0]>t+to-.2)K.pop();K.push([t+to,own(t+to)])}this.feat(k,K[0][0],k[0]=='w'?z+.3:k=='b'?z:z+.02,K)}
this.end=t+to;return this}
// he runs along a path [[t, X, D], ...]. o: face (tw, by itself from the way he runs), low, back (facing against the run), hands: 'ball' = the near one dribbles
run(path,o={}){const t0=path[0][0],t1=path[path.length-1][0],px=path.map((q)=>[q[0],q[1]]),dp=path.map((q)=>[q[0],q[2]]);let len=0;for(let i=1;i<path.length;i++)len+=Math.hypot(path[i][1]-path[i-1][1],path[i][2]-path[i-1][2]);const v=len/(t1-t0),q=cl((v-70)/130,0,1),slow=1-cl((v-20)/50,0,1),cad=o.cad||mix(.32,.2,q)+slow*.14,on=o.on||mix(.27,.13,q)+slow*.2,P=(t)=>[key(px,t),key(dp,t)],way=(t)=>{const a=P(cl(t-.08,t0,t1)),b=P(cl(t+.08,t0,t1)),l=Math.hypot(b[0]-a[0],b[1]-a[1]);return l<.5?[o.face>0||!o.face?.8:-.8,0]:[(b[0]-a[0])/l,(b[1]-a[1])/l]};
this.keys('px',px).keys('dp',dp);const f=[[],[]],hand=[[],[]],c=[],a=[],tw=[],lo=(o.low||0)+mix(.24,.24,q),hi=(o.low||0)+mix(.08,.03,q),lf=[0,1].map((n)=>(this.m['f'+n].filter(Array.isArray).pop()||[0,-9])[1]);let n=o.first??(lf[0]<=lf[1]?0:1);
for(let i=0,t=t0;t<t1-cad*.35;i++,t+=cad,n=1-n){const m=Math.min(t1,t+cad*.5+on/2+.04),p=P(m),w=way(m),re=o.back?3:mix(-3,-5,q),d=t+cad*.5+.04,s=Math.sign(w[0])||1,ax=Math.abs(w[0]),side=(n?1:-1)*(3+5*(1-ax)),sh=side*(1-ax);
if(!o.back)for(const [u,x,y] of [[.32,mix(-10,-15,q),mix(9,19,q)-slow*4],[.7,mix(6,13,q),mix(7,15,q)-slow*3]]){const L=f[n].length?f[n]:this.m['f'+n],pr=[...L].reverse().find(Array.isArray);if(pr)f[n].push({u,x:x*w[0]+sh,y})}
f[n].push([p[0]+re*w[0]+sh,d,Math.min(d+on,t1+.3),p[1]+re*w[1]+(n?-1:1)*2.5*ax*s]);
const fr=mix(13,17,q),bk=mix(-9,-13,q),fa=o.back?-s:s;(n?hand[1]:hand[0]).push([d,[bk*fa*ax+(n?12:-12)*(1-ax),mix(21,17,q)+slow*6]]);(n?hand[0]:hand[1]).push([d,[fr*fa*ax+(n?-12:12)*(1-ax),mix(11,0,q)+slow*10]]);c.push([d+on*.4,lo],[d+cad*.5+on*.2,hi]);const face=o.face??cl(w[0]*(o.back?-.75:.88),-.88,.88);tw.push([d,face]);a.push([d,(o.lean??mix(.1,.3,q)*(1-slow*.7))*w[0]*(o.back?1:1)])}
// a foot leaves the floor before the leg behind him gets too long
const R0=21*kOf(this.id),off=(p)=>{let z=p[2];while(z>Math.max(p[1]+.08,t0-.3)&&Math.abs(p[0]-key(this.m.px,z))>R0)z-=.01;p[2]=Math.min(p[2],z)};
for(const k of [0,1]){for(const p of f[k])if(Array.isArray(p))off(p);const L=f[k],base=this.m['f'+k];let pr=[...base].reverse().find(Array.isArray);const first=L.find(Array.isArray);if(pr&&first&&pr[2]>first[1]-.16)pr[2]=Math.max(pr[1]+.02,first[1]-cad*2+on);if(pr&&pr[2]>t0)off(pr);for(let i=0;i<L.length;i++){if(Array.isArray(L[i]))pr=L[i];else{const N=L.slice(i).find(Array.isArray);if(N[1]-pr[2]<.2){L.splice(i--,1);continue}L[i]={t:mix(pr[2],N[1],L[i].u),x:L[i].x,y:L[i].y}}}this.foot(k,L)}
if(!o.hands)this.keys('h0',hand[0]).keys('h1',hand[1]);else if(o.hands!='own'){this.keys('h1',hand[1].map(([t,[x,y]])=>[t,[x,y+7]]));this.keys('h0',[[t0,[8,22]]])}
this.keys('c',c.sort((x,y)=>x[0]-y[0])).keys('a',a).keys('tw',tw);this.end=t1;return this}
// slides on defense along a path: the foot on the side he goes to moves first
slide(path,o={}){const t0=path[0][0],t1=path[path.length-1][0],px=path.map((q)=>[q[0],q[1]]),dp=path.map((q)=>[q[0],q[2]]),s=Math.sign(px[px.length-1][1]-px[0][1])||1,N=Math.max(1,Math.round((t1-t0)/(o.step||.4))),h=(t1-t0)/N,face=o.face??-.5,A=s>0?1:0,W=15*kOf(this.id)-1,X=[],c=[];
if(!this.m.f0.length)for(const n of [0,1])this.foot(n,[[px[0][1]+(n?W:-W),-1,n==A?t0+.1:t0+h*.5,dp[0][1]]]);
for(let i=0;i<=N;i++){const t=t0+i*h,x=key(px,t),d=key(dp,t);X.push([t,x]);c.push([t,.66]);if(i<N)c.push([t+h*.55,.58]);if(!i)continue;this.foot(A,[[x+W*s,t-h*.52,i<N?t+h*.05:t1+.4,d]]);this.foot(1-A,[[x-W*s,t-h*.04,i<N?t+h*.52:t1+.4,d]])}
const g=face<0?-1:1;this.keys('px',px).keys('dp',dp).keys('c',c).keys('a',[[t0+.1,.1*g],[t1,.1*g]]).keys('tw',[[t0+.1,face],[t1,face]]);
const w=(i)=>Math.sin(i*2.4)*3,H=[[],[]];for(let i=0;i<=N;i++){const t=t0+.12+i*h;if(t>t1&&i)break;H[g<0?0:1].push([t,[g*30,5+w(i)]]);H[g<0?1:0].push([t,[-g*25,7+w(i+1)]])}this.keys('h0',H[0]).keys('h1',H[1]);this.feat('roll',t0,t1+.3,.12);this.end=t1;return this}
// he waits where he is. how: 'guard' = low, arms wide, 'ready' = hands in front of the chest, 'rest' = arms down
wait(t0,t1,how='ready',face=.6,X,D){const g=face<0?-1:1;if(how=='ready')face=g*Math.max(.68,Math.abs(face));const last=[0,1].map((n)=>this.m['f'+n].filter(Array.isArray).pop());X??=this.m.px.length?key(this.m.px,t0):this.X;D??=this.m.dp.length?key(this.m.dp,t0):this.D;const C={guard:.46,ready:.26,rest:.06}[how],w=how=='guard'?14:how=='ready'?11:8;
this.keys('px',[[t0,X],[t1,X]]).keys('dp',[[t0,D],[t1,D]]);const c=[],h=[[],[]],a=[];for(let i=0,t=t0;t<=t1+.01;i++,t+=.7){const u=i%2;c.push([t,C+u*.07]);a.push([t,g*({guard:.1,ready:.08,rest:0}[how]+u*.02)]);const q={guard:[[g*28,6+u*3],[-g*24,8-u*3]],ready:[[g*8,20-u*2],[g*12,19-u*2]],rest:[[-10,30-u],[12,30-u]]}[how],near=how=='rest'||g>0?q:how=='ready'?[q[1],q[0]]:q;h[0].push([t,how=='guard'?(g<0?q[0]:q[1]):near[0]]);h[1].push([t,how=='guard'?(g<0?q[1]:q[0]):near[1]])}
this.keys('c',c).keys('a',a).keys('tw',[[t0,face],[t1,face]]).keys('h0',h[0]).keys('h1',h[1]);
[0,1].forEach((n)=>{const x=X+(n?w:-w),l=last[n];if(l&&Math.abs(l[0]-x)<9&&Math.abs(l[3]-D)<9)l[2]=t1+.3;else this.foot(n,[[x,l?t0-(n?.02:.2):-1,t1+.3,D+(n?-2:2)]])});this.end=t1;return this}
}
// ---- the possession: Parker brings it up, Shaq screens Lillard, Duncan steps up, the ball goes back out to Carter, he misses, Duncan boxes out and takes it
const PLAY=(()=>{const T=9.9,REL=6.47,CLANK=7.67,REB=8.21,PASS=5.25,GET=5.57,Z=(m)=>[m.id,m];
const par=new Man('par'),lil=new Man('lil'),sha=new Man('sha'),dun=new Man('dun'),car=new Man('car'),dre=new Man('dre'),mar=new Man('mar'),pie=new Man('pie'),mob=new Man('mob'),hor=new Man('hor');
// Parker: ten seconds of one man. One bounce for two steps, a gather, a turn and a chest pass
{const beats=[0,1,2,3,4,5,6].map((i)=>[(i+1)*.66,0,23,15,34]),p=[[0,-560,262],[2.3,-401,264],[2.9,-355,270],[3.3,-322,280],[3.8,-268,288],[4.3,-208,286],[4.72,-163,280]];
par.foot(0,[[-566,-1,.05,262]]).foot(1,[[-552,-1,.16,262]]);par.m.h0.push([0,[8,22]]);par.m.dr={end:4.62,s:[0,0,15,34],b:[...beats,[9,0,15,15,34]]};
par.run(p,{cad:.33,on:.36,hands:'ball',lean:.2});for(const q of par.m.h1)q[1]=[q[1][0]*.95,q[1][1]+2];
par.foot(1,[[-162,4.7,5.05,280]]).foot(0,[[-142,4.88,9,280]]);
const C=mirror(CHEST,-416);par.clip({...C,T:2.2,f0:[],f1:[]},{t:4.63,from:.24,to:1.66,dx:57,D:280});par.foot(1,[[-175,5.19,7.3,280]]);par.m.f0.filter(Array.isArray).pop()[2]=7.1;
par.wait(6.35,7,'rest',-.5,-162,280);par.m.f0.filter(Array.isArray).pop()[2]=7.1;par.run([[7.05,-162,280],[7.7,-196,276],[9,-300,268],[10.6,-440,262]],{})}
// Shaq: up from the block, the screen, the roll, and Duncan's back in front of him
{const S=MVN('Screen');sha.wait(0,.75,'rest',-.3,-150,206);sha.run([[.75,-150,206],[1.5,-198,228],[2.42,-262,250]],{});
sha.clip(S,{t:2.3,from:.26,to:1.72,dx:-115,D:250});sha.run([[4.02,-256,250],[4.6,-214,248],[5.4,-160,246],[6.3,-136,246]],{});
sha.clip(MVN('Box out').foe,{t:REL,from:.1,to:2.6,D:246});sha.wait(9.2,10.6,'rest',.5,-104,246)}
// Lillard: in front of the ball, into the screen, then after him
{const F=MVN('Screen').foe2;lil.slide([[0,-498,258],[.8,-444,258],[1.6,-392,257],[2.3,-347,255]],{step:.34});
lil.clip(F,{t:2.3,from:.05,to:1.55,dx:-115,D:254});lil.run([[3.9,-309,254],[4.6,-286,256],[5.2,-274,258]],{});lil.wait(5.25,8.35,'guard',.6,-272,258);lil.run([[8.35,-272,258],[9.2,-352,256],[10.6,-520,256]],{})}
// Duncan: drops with the drive, turns, puts Shaq on his back and goes up
{dun.wait(0,1.1,'guard',-.5,-112,232);dun.slide([[1.1,-112,232],[2.4,-172,246]]);dun.wait(2.4,3.3,'guard',-.55,-172,246);dun.slide([[3.3,-172,246],[4.2,-128,258],[4.9,-98,264]]);dun.run([[4.95,-98,264],[5.7,-78,256],[6.4,-62,250]],{face:-.5,low:.2});
dun.clip('Box out',{t:REL,from:.05,to:2.7,D:250});dun.wait(9.17,10.6,'ready',.4,-54,250);
for(const k of ['h0','h1']){const K=dun.m[k],q=k=='h0'?[8,9]:[15,9];while(K[K.length-1][0]>9.1)K.pop();K.push([9.17,q],[10.6,q])}}
// Carter: out of the corner into the free space, the catch, the shot, the head in his hands
{car.wait(0,1.6,'ready',-.45,-72,448);car.wait(1.6,3.35,'ready',-.6,-72,448);car.run([[3.35,-72,448],[4,-126,430],[4.7,-200,396],[5.12,-232,384]],{});
const c=MVN('Catch');car.clip(c,{t:GET-.92,from:.56,to:1.22,dx:-19,D:383});
const J=MVN('Jump shot'),j=REL-.62;car.clip(J,{t:j,from:.06,to:1.62,dx:-50,D:[[j,383],[j+1.6,382]],skip:['feet']});
car.m.f0.filter(Array.isArray).pop()[2]=j+.5;car.m.f1.filter(Array.isArray).pop()[2]=j+.5;car.foot(0,[{t:j+.78,x:1.5,y:-4},[-222,j+1.08,8.2,382]]).foot(1,[{t:j+.78,x:-3.5,y:-3.5},[-207,j+1.08,8,382]]);
const M=MVN('After a miss');car.clip(M,{t:7.42,from:.62,to:M.T,dx:-214-key(M.px,1.4),D:382})}
// Drexler: helps in the lane, then runs out with a hand up
{dre.wait(0,1.7,'ready',-.4,-46,396);dre.wait(1.7,3.5,'guard',-.4,-46,396);dre.run([[3.5,-46,396],[4.3,-70,366],[4.8,-84,358],[5.3,-108,370]],{face:-.6,low:.12});
const C=MVN('Contest');dre.clip(C,{t:REL-1.17,from:.05,to:C.T,dx:-50,D:[[5.35,371],[6.2,382],[8.2,382]]});dre.wait(8.3,10.6,'rest',.3,-154,382)}
// the other four hold their men
{mar.wait(0,2.6,'ready',-.35,-24,40);mar.wait(2.6,6.7,'ready',-.5,-24,40);mar.run([[6.7,-24,40],[7.4,-46,84],[8,-62,112]],{});mar.wait(8,9,'ready',.6,-62,112);mar.run([[9,-62,112],[9.8,-130,116],[10.6,-220,120]],{});
pie.wait(0,2.6,'guard',-.4,-56,88);pie.slide([[2.6,-56,88],[3.6,-76,122]]);pie.wait(3.6,6.6,'guard',-.5,-76,122);pie.run([[6.6,-76,122],[7.3,-48,140],[7.7,-34,150]],{low:.15,face:-.4});pie.wait(7.7,10.6,'ready',-.5,-34,150);
mob.wait(0,3,'ready',-.4,-216,74);mob.wait(3,6.6,'ready',-.3,-216,74);mob.run([[6.6,-216,74],[7.3,-180,112],[7.9,-150,136]],{});mob.wait(7.9,8.7,'ready',.6,-150,136);mob.run([[8.7,-150,136],[9.6,-226,140],[10.6,-330,144]],{});
hor.wait(0,3.4,'guard',-.5,-168,104);hor.wait(3.4,6.6,'guard',-.5,-168,104);hor.run([[6.6,-168,104],[7.2,-134,138],[7.6,-116,152]],{face:-.4,low:.2});hor.wait(7.6,10.6,'ready',.5,-116,152)}
const men=Object.fromEntries([par,car,mar,mob,sha,lil,dre,pie,hor,dun].map(Z));
// the ball: bt = he dribbles, two = in his hands, pass / shot / in = from hands or a place to a place, how high the arc is
const ball=[['bt',0,4.62,'par'],['two',4.62,PASS,'par'],['pass',PASS,GET,'par','car',3],['two',GET,REL,'car'],['shot',REL,CLANK,'car',[-10,250,129],62],['in',CLANK,REB,[-10,250,129],'dun',18],['two',REB,99,'dun']];
const say=[[0,'Parker brings it up.'],[2.3,'Shaq comes up to set a screen...'],[3.25,'Lillard runs right into it! Parker turns the corner.'],[4.75,'Duncan steps up...'],[PASS,'Back out to Carter!'],[6.2,'Carter, for three...'],[CLANK,'Off the rim!'],[REB,'Duncan boxed Shaq out and takes the board!',1]];
// where the camera looks along the floor
const cam=[[0,-452],[1,-400],[2.3,-318],[3.4,-262],[4.6,-196],[5.5,-150],[6.4,-132],[7.5,-102],[8.6,-98],[9.6,-116],[10.6,-136]];
const lit=[[0,['par']],[2.2,['par','sha']],[3.1,['par','lil']],[4.1,['par']],[PASS,['car']],[5.9,['car']],[CLANK-.4,['dun']],[REB+.3,['dun']]];
const ring=[2.7,3.7];return{lit,T,men,ball,say,cam,ring,REL,CLANK,REB,GET,PASS}})();
// where the ball is at t: who has it, or from where to where it flies
const ballOf=(P,t)=>{let i=0;while(i<P.ball.length-1&&t>=P.ball[i+1][1])i++;const s=P.ball[i];return{s,i,u:cl((t-s[1])/(s[2]-s[1]),0,1),prev:P.ball[i-1]}};
// the ball in a man's own flat picture: [along the floor, up], as the lab does it
const inHand=(P,id,t,how)=>{const M=P.men[id],m=M.at(t);if(how=='bt'){const p=M.pose(t),o=p.beat||beat(m,t);return[p.X+o.x*p.k,o.y*p.k]}const p=held(m,id,t,'two'),d=m.dr&&m.dr.end;if(d&&t-d<.16){const o=beat(m,d),q=M.pose(t),v=ease((t-d)/.16);return[mix(q.X+o.x*q.k,p[0],v),mix(o.y*q.k,p[1],v)]}return p};
