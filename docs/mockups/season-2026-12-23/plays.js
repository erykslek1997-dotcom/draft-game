// The director: from a play's sheet (where everybody is at each mark, who has the ball, who screens) it makes a whole possession of the approved moves.
// It works like the hand-made one in scene.js: everything is a function of time. The team with the ball always goes to the right here (X = 48 - y); attacking left is the same in a mirror.
// What a sheet does not say is said in DIR: screens [mark, screener, whose man], cut = the last mark before the finish, fin = the finish, at = other places at a mark, open = nobody gets to the shooter.
const DIR={
'Roll to the rim':{screens:[[1,4,0]],cut:2,fin:'lob',at:{0:{4:[262,196]},2:{4:[232,262],0:[176,232]}},da:{2:{4:[204,172]}},slow:1},
'Pick and pop':{screens:[[1,3,0]],cut:3,fin:'jump'},
'Pull-up three':{screens:[[1,4,0]],cut:2,fin:'pull',open:1,at:{2:{0:[266,290]}}},
'Spain':{screens:[[1,3,0],[2,1,3]],cut:3,fin:'jump',open:1,at:{2:{0:[132,252]},3:{0:[136,216]}},da:{2:{0:[168,286]},3:{0:[160,246]}}},
'Kick to the corner':{screens:[[1,4,0]],cut:3,fin:'jump',at:{4:{2:[474,92]}}},
'Switch':{screens:[[1,4,0]],cut:3,fin:'power',at:{3:{4:[238,150]},4:{4:[246,146]}},da:{3:{0:[238,108]},4:{0:[240,106]}}},
'Good defense':{screens:[[1,4,0]],cut:2,fin:'floater',at:{2:{0:[168,264]}},da:{2:{4:[206,150]}},rp:[-22,146]}};
const TEAM={a:['lil','dre','pie','hor','dun'],b:['par','car','mar','mob','sha']};
const PX=(n,part)=>{const m=MVN(n);return part?m[part]:m},hyp=Math.hypot;
function direct(q){const R=DIR[q.n];if(!R)return null;const at=TEAM[q.s],df=TEAM[q.s=='a'?'b':'a'],ids=[...at,...df],K=q.k,sd=q.s,cut=R.cut,last=K.length-1,own=(p)=>[48-p[1],cl(sd=='b'?500-p[0]:p[0],26,474)],name=(id)=>WHO[id][0];
// everybody's place at every mark. A defender without one of his own stands between his man and the rim
const pos=K.map((k,i)=>{const P=at.map((_,j)=>{const p=own(R.at?.[i]?.[j]||k[1][j]);return j==q.sh?p:[p[0],Math.min(p[1],446)]}),h=k[2];df.forEach((_,j)=>{const s=R.da?.[i]?.[j]||(k[4]||{})[j];if(s){P[j+5]=own(s);return}const [x,d]=P[j],dx=-x,dd=250-d,l=hyp(dx,dd)||1,g=h==j?42:cl(l*.34,38,66),near=cl((95-l)/40,0,1);P[j+5]=[mix(x+dx/l*g,x+34,near),mix(d+dd/l*g,d+(d<250?26:-26),near)]});return P});
const holder=(i)=>K[i][2],scr=R.screens||[];
// a screen: the man with the ball and his defender come from further out, side by side with the screen in their way
for(const [i,m,v] of scr){const s=pos[i][m];pos[i][v+5]=[s[0]-85,s[1]+4];if(holder(i)==v){pos[i][v]=[s[0]-116,s[1]+10];if(i==1){pos[0][v]=[s[0]-192,s[1]+4];pos[0][v+5]=[s[0]-150,s[1]]}}}
// nobody stands on anybody
pos.forEach((P,i)=>{const s=scr.find((x)=>x[0]==i),fix=new Set([holder(i),...(s?[s[1],s[2]+5]:[])]);for(let n=0;n<12;n++)for(let a=0;a<10;a++)for(let b=a+1;b<10;b++){const p=P[a],r=P[b],dx=r[0]-p[0],dd=r[1]-p[1],m=hyp(dx/36,dd/30);if(m>=1)continue;const wa=fix.has(a)?(fix.has(b)?.5:0):fix.has(b)?1:.5,l=hyp(dx,dd)||1,o=(1-m)*20;p[0]-=dx/l*o*wa;p[1]-=(dd||1)/l*o*wa;r[0]+=dx/l*o*(1-wa);r[1]+=(dd||1)/l*o*(1-wa)}});
const vel=(j,i)=>j<5?(holder(Math.max(0,i-1))==j?118:138):128;
const S=ids.map((_,j)=>({t:.35,p:pos[0][j]})),acts=ids.map(()=>[]),ball=[],say=[],lit=[],ring=[],mark=[0],push=(j,a)=>acts[j].push(a);
let has=0,since=0,hold='bt';const flyT=(a,b,v=520)=>.2+hyp(a[0]-b[0],a[1]-b[1])/v;
// the ball: he dribbles while he has it, unless it is only for a moment
const keep=(j,a,b,way)=>{const id=at[j];if(way||b-a<1.05){ball.push(['two',a,b,id]);return}const g=.34,e=.3,first=a<=.01;if(!first)ball.push(['two',a,a+g,id]);const t0=first?0:a+g,t1=b-e;push(j,{t:t0,t1,k:'dr',first});ball.push(['bt',t0,t1,id],['two',t1,b,id])};
// a pass from j to r let go at t: the way it is thrown depends on how far and to whom
const pass=(j,r,t,A,B,kind)=>{const far=hyp(A[0]-B[0],A[1]-B[1]),n=kind||(far>215||j==4?'Overhead pass':far<130&&r>2?'Bounce pass':'Chest pass'),rel={'Overhead pass':.68,'Bounce pass':.62,'Chest pass':.62}[n],f=flyT(A,B);push(j,{t:t-.4,t1:t+.42,k:'clip',n,t0:t-rel,from:rel-.4,to:rel+.42,p:A,flip:B[0]<A[0]-24});push(r,{t:t+f-.36,t1:t+f+.26,k:'clip',n:'Catch',t0:t+f-.92,from:.56,to:1.18,p:B,flip:A[0]<B[0]-60&&r!=q.sh});ball.push(['pass',t,t+f,at[j],at[r],n=='Bounce pass'?0:n=='Overhead pass'?14:4]);return f};
let hs=holder(0);
for(let i=1;i<=cut;i++){const P=pos[i],sc=scr.find((x)=>x[0]==i),was=scr.find((x)=>x[0]==i-1),h0=holder(i-1),h1=holder(i),sw=h0!=h1,way=[],pre=ids.map(()=>0),post=ids.map(()=>0);
if(sc){pre[sc[1]]=.2;pre[sc[2]+5]=.45;post[sc[1]]=1.2;post[sc[2]+5]=1.1}if(sw){pre[h0]=.4;post[h0]=.42;pre[h1]=.1;post[h1]=.6}
// the man with the ball goes round the screen
if(was&&was[2]==h0){const s=pos[i-1][was[1]],up=P[h0][1]>=s[1]?1:-1,c=mark[i-1]+.55;way[h0]=[[c,s[0]-60,s[1]+up*20],[c+.48,s[0]+2,s[1]+up*36]]}
let t=mark[i-1]+.55;ids.forEach((_,j)=>{let d=hyp(P[j][0]-S[j].p[0],P[j][1]-S[j].p[1]);if(way[j]){const g=way[j][1];t=Math.max(t,g[0]+hyp(P[j][0]-g[1],P[j][1]-g[2])/vel(j,i)+pre[j],g[0]+.3+pre[j])}if(d<9)return;t=Math.max(t,S[j].t+pre[j]+d/vel(j,i))});
if(K[i-1][3])say.push([i==1?0:mark[i-1]+(was?.35:.1),K[i-1][3]]);mark[i]=t;
ids.forEach((_,j)=>{const a=S[j].t,b=t-pre[j],p=S[j].p,to=P[j],d=hyp(to[0]-p[0],to[1]-p[1]);if(d>=9||way[j]){const need=d/vel(j,i),lead=j>4?.1:0,go=j==h0?b-a:Math.min(b-a-lead,Math.max(need,(b-a)*.72));push(j,{t:a+lead,t1:a+lead+go,k:'go',from:p,to,way:way[j],ball:j==h0});S[j].p=to}S[j].t=t+post[j]});
if(sc){const [,m,v]=sc,X=P[m][0],c=t+.55;push(m,{t:c-.74,t1:c+.66,k:'clip',n:'Screen',t0:c-1,from:.26,to:1.66,dx:X+147,D:P[m][1]});push(v+5,{t:c-1,t1:c+.52,k:'clip',n:'Screen',part:'foe2',t0:c-1,from:.02,to:1.5,dx:X+147,D:P[m][1]+4});S[v+5].p=[X-46,P[m][1]+4];ring.push([t,c+.45,at[m]])}
if(sw){keep(h0,since,t);const f=pass(h0,h1,t,S[h0].p,S[h1].p);since=t+f;S[h1].t=t+f+.26}
lit.push([mark[i-1]-(i==1?1:0),[at[h0],...(was?[at[was[1]]]:[]),...(sc?[at[sc[1]]]:[])]])}
// ---- the finish
const E=mark[cut],h=holder(cut),sh=q.sh,Q=pos[last],RIMX=[0,250,121],ev=[];let T,hit,next=K[cut][3],cam1=-100;
const goTo=(j,to,b,o={})=>{const a=S[j].t,d=hyp(to[0]-S[j].p[0],to[1]-S[j].p[1]);if(d>=9)push(j,{t:a,t1:Math.min(b,Math.max(a+d/(o.v||150),a+(b-a)*(o.slow||.7))),k:'go',from:S[j].p,to,ball:o.ball,fast:o.fast});S[j]={t:b,p:to}};
const clip=(j,n,t0,from,to,o={})=>{push(j,{t:t0+from,t1:t0+to,k:'clip',n,t0,from,to,...o});S[j].t=t0+to;const m=o.v||PX(n,o.part);S[j].p=[key(m.px,to)+(o.dx||0),o.D??S[j].p[1]]};
if(next)say.push([E+.1,next]);
const score=(t)=>({s:q.s,by:at[sh],pts:q.pts,log:q.log,w:q.w}),done=(t,o={})=>{ev.push([t,{...score(),...o}]);say.push([t,q.big,1])};
if(R.fin=='jump'||R.fin=='pull'){let rel,p;const J=PX('Jump shot');if(R.fin=='jump'){const A=S[h].p,B=pos[Math.min(last,cut+1)][sh],t=Math.max(E+.5,S[sh].t+hyp(B[0]-S[sh].p[0],B[1]-S[sh].p[1])/135-.05,S[h].t+.42);goTo(sh,B,t-.02,{v:135});keep(h,since,t);const f=pass(h,sh,t,A,B);const g=t+f;rel=g+.8;p=B;S[h].t=t+.42;ball.push(['two',g,rel,at[sh]]);lit.push([t-.1,[at[h],at[sh]]],[g,[at[sh]]]);S[sh].t=g+.26;say.push([t+.02,(q.w.includes('extra')?'One more... ':'Out to ')+name(at[sh])+'!'])}
else{const g=E+.18;keep(h,since,g+.02);ball.push(['two',g+.02,g+.72,at[sh]]);rel=g+.72;p=S[sh].p;S[sh].t=g+.05;lit.push([E,[at[sh]]])}
const f=.78+hyp(p[0],p[1]-250)/620,j=rel-.62;hit=rel+f;push(sh,{t:j+.06,t1:j+1.5,k:'shot',t0:j,p});S[sh]={t:j+1.55,p};ball.push(['shot',rel,hit,at[sh],q.pts?RIMX:[-10,250,129],64]);
const L0=hyp(p[0],p[1]-250)||1,ux=Math.abs(p[0])/L0,g=sh+5,C=PX('Contest'),x1=p[0]+62*Math.max(.8,ux),d1=p[1]+(250-p[1])/L0*52*Math.min(1,1.25*(1-ux*ux));if(!R.open){const a=S[g],x0=key(C.px,.05)+x1+105,to=[x0,mix(a.p[1],d1,.6)],t0=rel-1.12+cl(a.t+hyp(to[0]-a.p[0],to[1]-a.p[1])/165-(rel-1.07),0,.4),b=t0+.05;goTo(g,to,b,{v:150,slow:.9});clip(g,'Contest',t0,.05,2.2,{dx:x1+105,D:[[b,to[1]],[b+.8,d1],[b+3,d1]]});S[g].p=[x1,d1]}
const M=PX('After a three');if(q.pts){push(sh,{t:hit-.06,t1:hit-.06+M.T-.5,k:'clip',n:'After a three',t0:hit-.56,from:.5,to:M.T,p,still:1});S[sh].t=hit+2.4;ball.push(['net',hit,99,RIMX]);done(hit)}cam1=-112}
if(R.fin=='lob'){const A=PX('Alley-oop'),x0=key(A.px,.02),D1=mix(S[sh].p[1],250,.5),s=S[sh],C=Math.max(E+.3,s.t+hyp(x0-s.p[0],D1-s.p[1])/165);goTo(sh,[x0,D1],C+.02,{v:165});clip(sh,'Alley-oop',C,.02,2.2,{dx:0,D:[[C+.02,D1],[C+1.1,250],[C+4,250]]});S[sh].p=[key(A.px,2.2),250];const rel=C+.44,up=C+1.14;hit=C+1.36;keep(h,since,rel);push(h,{t:C+.04,t1:rel+.7,k:'clip',n:'Lob pass',t0:C,from:.04,to:1.14,p:S[h].p});S[h].t=rel+.7;ball.push(['pass',rel,up,at[h],at[sh],44],['two',up,C+1.24,at[sh]],['h0',C+1.24,hit,at[sh]],['net',hit,99,RIMX]);lit.push([E,[at[h],at[sh]]],[rel,[at[sh]]]);done(hit,{t:'SLAM'});say.push([rel,name(at[h])+' throws it up...']);R.slowAt=[up-.1,hit+.1,.45];const M=PX('After a dunk'),x=S[sh].p[0];push(sh,{t:C+2.2,t1:C+4.2,k:'clip',n:'After a dunk',t0:C+1.5,from:.7,to:2.8,dx:x-key(M.px,.7),D:250});S[sh].t=C+4.2;
// his man was up at the ball and turns too late
const g=S[sh+5];goTo(sh+5,[-86,g.p[1]*.4+250*.6+18],Math.max(g.t+.6,C+1.2),{v:140,slow:1});cam1=-98}
if(R.fin=='power'){const M=PX('Two-hand power dunk'),B=[key(M.px,0),250],t=Math.max(E+.45,S[h].t+.4,S[sh].t+hyp(B[0]-S[sh].p[0],B[1]-S[sh].p[1])/110);goTo(sh,B,t-.05,{v:110});keep(h,since,t);const f=pass(h,sh,t,S[h].p,B,'Overhead pass'),g=t+f,C=g+.42;S[h].t=t+.42;S[sh].t=g+.26;ball.push(['two',g,C+1.2,at[sh]],['net',C+1.2,99,RIMX]);hit=C+1.2;push(sh,{t:C,t1:C+2.4,k:'clip',n:'Two-hand power dunk',t0:C,from:0,to:2.4,dx:0,D:250});S[sh]={t:C+2.4,p:[-40,250]};lit.push([t-.1,[at[h],at[sh]]],[g,[at[sh]]]);done(hit,{t:'SLAM'});R.slowAt=[C+1.02,hit+.1,.5];say.push([t+.02,'In to '+name(at[sh])+'...']);
goTo(5,[-52,218],t+.3,{v:100});cam1=-96}
if(R.fin=='floater'){const F=PX('Floater'),b=q.blk+5,C=Math.max(E+.1,S[h].t,S[b].t+hyp(S[h].p[0]+165-S[b].p[0],S[h].p[1]*.55+112-S[b].p[1])/135),x=S[h].p[0],dx=x-key(F.px,.02),D0=S[h].p[1],D1=mix(D0,250,.45),rel=C+1.0,tch=rel+.06;keep(h,since,C+.02);ball.push(['two',C+.02,C+.06,at[h]],['pass',C+.06,C+.244,at[h],[-158+dx,mix(D0,D1,.25),BR],0],['pass',C+.244,C+.46,[-158+dx,mix(D0,D1,.25),BR],at[h],0],['two',C+.46,C+.86,at[h]],['h0',C+.86,rel,at[h]]);push(sh,{t:C+.02,t1:C+2.4,k:'clip',n:'Floater',t0:C,from:.02,to:2.4,dx,D:[[C+.02,D0],[C+1.3,D1],[C+5,D1]]});S[sh]={t:C+2.4,p:[-80+dx,D1]};
const B=PX('Block'),bx=key(F.px,1.03)+dx+41,t0=tch-1.02,to=[bx-1,D1-3];goTo(b,to,t0+.02,{v:130,slow:1});clip(b,'Block',t0,.02,2.3,{dx:bx+43,D:D1-3});S[b].p=[bx+5,D1-3];const r=q.reb+5,rt=tch+.72,rp=R.rp||[-120,150];ball.push(['pass',rel,tch,at[h],[bx-27,D1-1,112],0],['in',tch,rt,[bx-27,D1-1,112],df[q.reb],20],['two',rt,99,df[q.reb]]);
goTo(r,rp,rt-.4,{v:150,slow:1});push(r,{t:rt-.36,t1:rt+.5,k:'clip',n:'Catch',t0:rt-.92,from:.56,to:1.42,p:rp});S[r].t=rt+.5;hit=tch;done(hit,{t:'BLOCK',c:'#fff',hot:df[q.blk],reb:df[q.reb],pts:0});R.slowAt=[rel-.12,tch+.12,.4];lit.push([C,[at[sh],df[q.blk]]],[rt-.1,[df[q.reb]]]);cam1=-118}
T=hit+(q.dunk?2.6:2.3);
// afterwards: those who scored go back, the others let their arms down
ids.forEach((id,j)=>{const s=S[j],busy=acts[j].some((a)=>a.t1>hit+.4),mine=j<5,won=q.pts?mine:!mine;if(busy)return;const a=Math.max(s.t,hit+.45+(j%3)*.16);if(won&&id!==(q.reb!=null?df[q.reb]:0)){push(j,{t:a,t1:T+1,k:'go',from:s.p,to:[s.p[0]-(T+1-a)*86,mix(s.p[1],250,.12)]});}else push(j,{t:a,t1:T+1,k:'rest'})});
// ---- and now the men
const men={};ids.forEach((id,j)=>{const m=Object.assign(new Man(id,...pos[0][j]),{auto:1}),L=acts[j].filter((a)=>a.k!='dr').sort((a,b)=>a.t-b.t),D=acts[j].filter((a)=>a.k=='dr'),dr=(t)=>D.some((d)=>t>=d.t-.05&&t<d.t1),mine=j<5;
const face=(t,p)=>{const o=mine?pos[0][holder(0)]:null,b=ball.find((s)=>t<s[2])||ball[ball.length-1],w=Array.isArray(b[3])?null:ids.indexOf(b[3]),x=w==j||w==null||w<0?(mine?0:-400):near(w,t)[0],d=x-p[0];if(w==j)return .72;return (d<0?-1:1)*(mine?.42:.52)},near=(w,t)=>{let p=pos[0][w];for(const a of acts[w])if(a.t<=t)p=a.to||a.p||p;return p};
const idle=(a,b,rest)=>{if(b-a<.12)return;const p=m.px0||pos[0][j],b0=dr(a+.05)||dr(b-.05);m.wait(a,b,rest?'rest':b0?'drib':mine?(j==(sh)&&a>hit-3?'ready':'ready'):'guard',rest?.45*(mine?1:1):face(a+.1,p),p[0],p[1])};
let t=0;for(const a of L){if(a.t-t>.12)idle(t,a.t,0);else if(!m.m.px.length)idle(0,Math.max(.14,a.t),0);const st=Math.max(a.t,t);if(a.k=='go'){const p=m.px0||a.from;a.t1=Math.max(a.t1,st+Math.max(.3,hyp(a.to[0]-p[0],a.to[1]-p[1])/195))}
if(a.k=='rest'){idle(st,a.t1,1);t=a.t1;continue}
if(a.k=='go'){const d=hyp(a.to[0]-a.from[0],a.to[1]-a.from[1]),p0=m.px0||a.from,w=(a.way||[]).filter((q)=>q[0]>st+.2&&q[0]<a.t1-.25),path=[[st,...p0],...w,[a.t1,...a.to]],v=d/(a.t1-st),dx=a.to[0]-p0[0],f=face(st,a.to);
if(a.ball){m.run(path,{hands:'ball',lean:.16,cad:v<70?.38:.31,on:v<70?.4:.32,face:Math.max(.5,Math.min(.85,.62+dx/500))});for(const q of m.m.h1)if(q[0]>=st)q[1]=[q[1][0]*.95,q[1][1]+2]}
else if(!mine&&v<98&&!a.fast&&d>14&&Math.abs(dx)>d*.45)m.slide(path,{step:cl(22/v,.22,.36),face:f});else m.run(path,v<100?{face:f,low:mine?.08:.2,lean:.06}:{face:!mine&&f*dx<0&&v<135?f:undefined,low:mine?0:.1});m.px0=a.to;t=a.t1;continue}
const M=a.v||PX(a.n,a.part);let v=M,dx=a.dx,D0=a.D;if(a.k=='shot'){const J=PX('Jump shot'),y=a.p[1];m.clip(J,{t:a.t0,from:.06,to:1.62,dx:a.p[0]+164,D:y,first:0});m.px0=a.p;t=a.t0+1.62;continue}
if(a.p){D0=a.p[1];if(a.flip){v=mirror(M,-2*197)}dx=a.p[0]-key(v.px,a.from)}m.clip(v,{t:a.t0,from:a.from,to:a.to,dx,D:D0??m.D,...(a.still?{skip:['feet'],keep:1}:{keep:1})});m.px0=[key(v.px,a.to)+dx,Array.isArray(D0)?D0[D0.length-1][1]:D0??m.D];t=a.t0+a.to}
if(t<T+1)idle(t,T+1,t>hit-.2);
D.forEach((d)=>{if(d.first){m.m.dr={end:d.t1,s:[0,0,15,34],b:[]};const n=Math.max(1,Math.round(d.t1/.62)),h=d.t1/n;m.m.dr.b=[...Array.from({length:n},(_,i)=>[(i+1)*h,0,23,15,34]),[99,0,15,15,34]]}else m.dribble(d.t,d.t1)});men[id]=m});
// hands of a shooter who also has a first dribble: the ball has left the floor by then
ball.sort((a,b)=>a[1]-b[1]);say.sort((a,b)=>a[0]-b[0]);lit.sort((a,b)=>a[0]-b[0]);
// the camera goes with the ball, softly
const bxAt=(t)=>{const s=ball.find((b)=>t<b[2])||ball[ball.length-1],x=(w)=>Array.isArray(w)?w[0]:men[w].spot(t)[0];return s[4]!=null&&typeof s[5]=='number'?mix(x(s[3]),x(s[4]),cl((t-s[1])/(s[2]-s[1]),0,1)):x(s[3])},tilt=[],dAt=(t)=>{const s=ball.find((b)=>t<b[2])||ball[ball.length-1],d=(w)=>Array.isArray(w)?w[1]:men[w].spot(t)[1];return s[0]=='shot'?d(s[3]):s[4]!=null&&typeof s[5]=='number'?mix(d(s[3]),d(s[4]),cl((t-s[1])/(s[2]-s[1]),0,1)):d(s[3])},cam=[];for(let t=0;t<=T+1;t+=.35){let y=0;for(let k=-4;k<=4;k++)y+=dAt(cl(t+k*.2,0,hit-.05));y/=9;tilt.push([t,cl((y-370)/90,0,1)]);let s=0;for(let k=-3;k<=4;k++)s+=bxAt(cl(t+k*.14,0,hit));s/=8;const e=ease(cl((t-(hit-1.5))/1.5,0,1));cam.push([t,mix(cl(mix(s,-130,.42),-300,-96),cam1,e)])}
const fl=sd=='a',tr=Object.fromEntries(ids.map((id)=>[id,new Track([-9,men[id],fl?1:0])])),mp=(p)=>Array.isArray(p)?[back(p[0]),p[1],p[2]]:p;
if(fl){for(const b of ball){b[3]=mp(b[3]);b[4]=mp(b[4])}for(const c of cam)c[1]=back(c[1])-10}
return{names:[],lit,ev,slow:R.slowAt?[R.slowAt]:[],wide:[[0,.96],[Math.max(.1,hit-1.4),.96],[hit,R.fin=='jump'||R.fin=='pull'?1.04:.9],[T,1]],T,men:tr,ball,say,cam,tilt,rings:ring,REL:hit-1,GET:Math.max(0,hit-2.6),sk:q.d>14?20:18,end:sd}}
const DONE={},playOf=(q)=>q.scene?PLAY:DONE[q.n]||(DONE[q.n]=direct(q));
