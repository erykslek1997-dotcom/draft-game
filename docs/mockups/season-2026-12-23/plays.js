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
'Good defense':{screens:[[1,4,0]],cut:2,fin:'floater',at:{2:{0:[168,264]}},da:{2:{4:[206,150]}},rp:[-22,146]},
// ball movement
'Swing it':{cut:3,fin:'jump',at:{4:{1:[56,96]}}},
'Inside out':{cut:4,fin:'jump'},
'High-low':{cut:2,fin:'power',at:{2:{4:[214,96]}},da:{2:{4:[176,128]}},log:'Dunk on the high-low'},
'Point forward':{screens:[[1,4,2]],cut:3,fin:'jump'},
'Give and go':{cut:1,fin:'cut',mv:'Layup',at:{0:{2:[424,240]},1:{2:[424,240]}},da:{1:{2:[398,206]}}},
'All five':{cut:4,fin:'jump'},
// one on one
'Isolation':{cut:1,fin:'step',at:{0:{2:[340,300]},1:{2:[340,276]}},to:[-172,340]},
'Post up':{cut:3,fin:'hook',post:1},
// off the ball
'Hand-off':{cut:3,fin:'pull',hand:2,open:1,at:{1:{0:[150,250]},2:{0:[222,296]},3:{3:[270,262]}},da:{2:{0:[186,268]},3:{0:[262,300]}}},
'Off screens':{screens:[[2,4,1,1]],cut:2,fin:'jump',far:1,cx:75},
'Back-door cut':{cut:2,fin:'cut',mv:'One-hand dunk'},
'Spot up':{cut:2,fin:'jump'},
// blocks
'Block at the rim':{cut:1,fin:'drive',at:{1:{1:[424,232]}},rp:[-60,120]},
'Chase-down':{cut:1,fin:'chase',v:1.75,brk:1},
// steals, each with the break after it
'Jumped the pass':{cut:1,fin:'pick'},'Jumped the pass 2':{cut:1,fin:'solo',mv:'One-hand dunk',v:1.75,brk:1},
'Stripped in the post':{cut:2,fin:'strip',post:1},'Stripped in the post 2':{cut:2,fin:'jump',v:1.75,brk:1},
// fast breaks
'Three on two':{cut:3,fin:'cut',mv:'Tomahawk',v:1.6,brk:1,slowAt:1},
'Trailer three':{cut:2,fin:'jump',v:1.7,brk:1,open:1},
'Lob on the break':{cut:1,fin:'lob',v:1.75,brk:1},
// restarts
'Tip-off':{screens:[[2,4,0]],cut:3,at:{3:{0:[322,288]}},fin:'pull',open:1,v:1.45,brk:1},
'From the side':{cut:3,fin:'pull',open:1},
'Under the basket':{cut:2,fin:'lob',cz:46,at:{0:{1:[330,226],3:[340,150]},1:{1:[330,236],3:[318,200]},2:{1:[300,268],3:[322,216]}}},
'After a basket':{cut:3,fin:'jump',v:1.5,brk:1},
'Free throws':{cut:0,fin:'ft',at:{0:{3:[358,112],0:[190,336]}},da:{0:{2:[358,146],3:[358,78]}}},'Free throws 2':{cut:0,fin:'ft'}};
const TEAM={a:['lil','dre','pie','hor','dun'],b:['par','car','mar','mob','sha']};
const PX=(n,part)=>{const m=MVN(n);return part?m[part]:m},hyp=Math.hypot;
function direct(q,o={}){const R=DIR[q.n];if(!R)return null;const VV=R.v||1,at=TEAM[q.s],df=TEAM[q.s=='a'?'b':'a'],ids=[...at,...df],K=q.k,sd=q.s,cut=R.cut,last=K.length-1,own=(p,free)=>[48-p[1],free?(sd=='b'?500-p[0]:p[0]):cl(sd=='b'?500-p[0]:p[0],26,474)],name=(id)=>WHO[id][0];
// everybody's place at every mark. A defender without one of his own stands between his man and the rim
const pos=K.map((k,i)=>{const P=at.map((_,j)=>{const p=own(R.at?.[i]?.[j]||k[1][j],j==q.oob&&k[2]==j);return j==q.sh||q.brk||j==q.oob&&k[2]==j?p:[p[0],Math.min(p[1],446)]}),h=k[2];df.forEach((_,j)=>{const s=R.da?.[i]?.[j]||(k[4]||{})[j];if(s){P[j+5]=own(s);return}const [x,d]=P[j],dx=-x,dd=250-d,l=hyp(dx,dd)||1,g=h==j?42:cl(l*.34,38,66),near=cl((95-l)/40,0,1);P[j+5]=[mix(x+dx/l*g,x+34,near),mix(d+dd/l*g,d+(d<250?26:-26),near)]});return P});
// who throws it in stays outside until the ball is gone
if(q.oob!=null)for(let i=1;i<K.length&&K[i-1][2]==q.oob;i++)pos[i][q.oob]=[...pos[0][q.oob]];
const holder=(i)=>K[i][2],scr=R.screens||[];
// a screen: the man with the ball and his defender come from further out, side by side with the screen in their way
for(const [i,m,v,soft] of scr){if(soft)continue;const s=pos[i][m];pos[i][v+5]=[s[0]-85,s[1]+4];if(holder(i)==v){pos[i][v]=[s[0]-116,s[1]+10];if(i==1){pos[0][v]=[s[0]-192,s[1]+4];pos[0][v+5]=[s[0]-150,s[1]]}}}
// nobody stands on anybody
pos.forEach((P,i)=>{const s=scr.find((x)=>x[0]==i),fix=new Set([holder(i),...(s?[s[1],s[2]+5]:[])]);for(let n=0;n<12;n++)for(let a=0;a<10;a++)for(let b=a+1;b<10;b++){const p=P[a],r=P[b],dx=r[0]-p[0],dd=r[1]-p[1],m=hyp(dx/36,dd/30);if(m>=1)continue;const wa=fix.has(a)?(fix.has(b)?.5:0):fix.has(b)?1:.5,l=hyp(dx,dd)||1,o=(1-m)*20;p[0]-=dx/l*o*wa;p[1]-=(dd||1)/l*o*wa;r[0]+=dx/l*o*(1-wa);r[1]+=(dd||1)/l*o*(1-wa)}});
if(o.from)ids.forEach((id,j)=>pos[0][j]=o.from[id]);
const vel=(j,i)=>(j<5?(holder(Math.max(0,i-1))==j?118:138):128)*VV;
const S=ids.map((_,j)=>({t:o.from||R.brk?.02:.35,p:pos[0][j]})),acts=ids.map(()=>[]),ball=[],say=[],lit=[],ring=[],mark=[0],push=(j,a)=>acts[j].push(a);
let has=0,since=0,hold='bt';const flyT=(a,b,v=520)=>.2+hyp(a[0]-b[0],a[1]-b[1])/v;
// the ball: he dribbles while he has it, unless it is only for a moment
const keep=(j,a,b,way)=>{const id=at[j];if(b<=a)return;if(way||b-a<1.05||j==q.oob&&a<=.01){ball.push(['two',a,b,id]);return}const g=.34,e=.3,first=a<=.01&&!o.from&&!R.post;if(!first)ball.push(['two',a,a+g,id]);const t0=first?0:a+g,t1=b-e;push(j,{t:t0,t1,k:'dr',first,post:R.post&&j==sh0});ball.push(['bt',t0,t1,id],['two',t1,b,id])};
// a pass from j to r let go at t: the way it is thrown depends on how far and to whom
const sh0=q.sh??4,pass=(j,r,t,A,B,kind,noCatch)=>{const far=hyp(A[0]-B[0],A[1]-B[1]),n=kind||(far>215||j==4?'Overhead pass':far<130&&r>2?'Bounce pass':'Chest pass'),rel={'Overhead pass':.68,'Bounce pass':.62,'Chest pass':.62}[n],f=flyT(A,B);push(j,{t:t-.4,t1:t+.42,k:'clip',n,t0:t-rel,from:rel-.4,to:rel+.42,p:A,flip:B[0]<A[0]-24});if(!noCatch)push(r,{t:t+f-.36,t1:t+f+.26,k:'clip',n:'Catch',t0:t+f-.92,from:.56,to:1.18,p:B,flip:A[0]<B[0]-60&&r!=q.sh});ball.push(['pass',t,t+f,at[j],at[r],n=='Bounce pass'?0:n=='Overhead pass'?14:4]);return f};
if(q.tip){const X=-422,tch=1.05,rt=1.55,U=(j,fl)=>{const V=fl?mirror(meets(MVN('Tip-in')),0):MVN('Tip-in'),e=fl?1:-1,dx=X+e*19-key(V.px,1.14),t0=tch-1.14+(fl?.05:0);pos[0][j]=[key(V.px,.3)+dx,250+e*3];S[j].p=pos[0][j];push(j,{t:t0+.3,t1:t0+2,k:'clip',n:'Tip-in',v:V,t0,from:.3,to:2,dx,D:250+e*3});S[j]={t:t0+2,p:[key(V.px,2)+dx,250+e*3]}};U(4,0);U(9,1);ball.push(['in',0,tch,[X,250,44],[X+2,250,147],26],['in',tch,rt,[X+2,250,147],at[0],16]);ids.forEach((_,j)=>{if(j!=4&&j!=9)S[j].t=tch+.15});push(0,{t:rt-.36,t1:rt+.26,k:'clip',n:'Catch',t0:rt-.92,from:.56,to:1.18,p:pos[0][0],flip:pos[0][0][0]>X?0:0});S[0].t=rt+.26;since=rt;mark[0]=.9;say.push([0,'The ball is up...'])}
let hs=holder(0);
for(let i=1;i<=cut;i++){const P=pos[i],sc=scr.find((x)=>x[0]==i),was=scr.find((x)=>x[0]==i-1),h0=holder(i-1),h1=holder(i),sw=h0!=h1,hand=R.hand==i,way=[],pre=ids.map(()=>0),post=ids.map(()=>0);
if(sc){pre[sc[1]]=.2;pre[sc[2]+5]=.45;post[sc[1]]=1.2;post[sc[2]+5]=1.1}if(sw&&hand)pre[h0]=.3,post[h0]=.5;else if(sw){pre[h0]=.4;post[h0]=.42;pre[h1]=.1;post[h1]=.6}
// the man with the ball goes round the screen
if(was&&was[2]==h0&&!was[3]){const s=pos[i-1][was[1]],up=P[h0][1]>=s[1]?1:-1,c=mark[i-1]+.55;way[h0]=[[c,s[0]-60,s[1]+up*20],[c+.48,s[0]+2,s[1]+up*36]]}
let t=mark[i-1]+.55;ids.forEach((_,j)=>{let d=hyp(P[j][0]-S[j].p[0],P[j][1]-S[j].p[1]);if(way[j]){const g=way[j][1];t=Math.max(t,g[0]+hyp(P[j][0]-g[1],P[j][1]-g[2])/vel(j,i)+pre[j],g[0]+.3+pre[j])}if(d<9)return;t=Math.max(t,S[j].t+pre[j]+d/vel(j,i))});
if(sw)t=Math.max(t,S[h0].t+(hand?.3:.42));if(K[i-1][3])say.push([i==1&&!q.tip?0:mark[i-1]+(was?.35:.1),K[i-1][3]]);mark[i]=t;
ids.forEach((_,j)=>{const a=S[j].t,b=t-pre[j],p=S[j].p,to=P[j],d=hyp(to[0]-p[0],to[1]-p[1]);if(d>=9||way[j]){const need=d/vel(j,i),lead=j>4?.1:0,go=j==h0?b-a:Math.min(b-a-lead,Math.max(need,(b-a)*(R.brk?.97:.72)));push(j,{t:a+lead,t1:a+lead+go,k:'go',from:p,to,way:way[j],ball:j==h0&&(j!=q.oob||i>1),v:VV});S[j].p=to}S[j].t=t+post[j]});
if(sc&&sc[3]){const m=sc[1],X=P[m][0],c=t+.1;push(m,{t:c-.74,t1:c+.4,k:'clip',n:'Screen',t0:c-1,from:.26,to:1.4,dx:X+147,D:P[m][1]});S[m].t=c+.4;ring.push([t-.4,c+.4,at[m]])}else if(sc){const [,m,v]=sc,X=P[m][0],c=t+.55;push(m,{t:c-.74,t1:c+.66,k:'clip',n:'Screen',t0:c-1,from:.26,to:1.66,dx:X+147,D:P[m][1]});push(v+5,{t:c-1,t1:c+.52,k:'clip',n:'Screen',part:'foe2',t0:c-1,from:.02,to:1.5,dx:X+147,D:P[m][1]+4});S[v+5].p=[X-46,P[m][1]+4];ring.push([t,c+.45,at[m]])}
if(sw){keep(h0,since,t);let f=.16;if(hand){ball.push(['pass',t,t+f,at[h0],at[h1],0]);S[h1].t=t;since=t+f}else f=pass(h0,h1,t,S[h0].p,S[h1].p);since=t+f;if(!hand)S[h1].t=t+f+.26}
lit.push([mark[i-1]-(i==1?1:0),[at[h0],...(was?[at[was[1]]]:[]),...(R.cx?[at[sh0]]:sc?[at[sc[1]]]:[])]]);if(sw)lit.push([since-.12,[at[h1]]])}
// ---- the finish
const E=mark[cut],h=holder(cut),sh=sh0,Q=pos[last],RIMX=[0,250,121],ev=[];let T,hit,next=K[cut][3],cam1=-100;
const goTo=(j,to,b,o={})=>{const a=S[j].t,d=hyp(to[0]-S[j].p[0],to[1]-S[j].p[1]);if(d>=9)push(j,{t:a,t1:Math.min(b,Math.max(a+d/(o.v||150),a+(b-a)*(o.slow||.7))),k:'go',from:S[j].p,to,ball:o.ball,fast:o.fast,v:VV});S[j]={t:b,p:to}};
const clip=(j,n,t0,from,to,o={})=>{push(j,{t:t0+from,t1:t0+to,k:'clip',n,t0,from,to,...o});S[j].t=t0+to;const m=o.v||PX(n,o.part);S[j].p=[key(m.px,to)+(o.dx||0),o.D??S[j].p[1]]};
// he stands still and then bursts, to be there just at b
const burst=(j,to,b,v,o={})=>{const s=S[j],d=hyp(to[0]-s.p[0],to[1]-s.p[1]);push(j,{t:Math.max(s.t,b-d/v),t1:b,k:'go',from:s.p,to,fast:1,v:1.6,...o});S[j]={t:b,p:to}};
// the dribble before the last two steps: down and up again, then both hands, then one
const gather=(C,j,dx,xf,D,two,one,end)=>{const id=at[j],f=[xf+dx,D,BR];ball.push(['two',C+.02,C+.06,id],['pass',C+.06,C+.244,id,f,0],['pass',C+.244,C+.46,f,id,0],['two',C+.46,C+two,id],['h0',C+two,C+one,id]);if(end)end()};
const toC=(j,a,b)=>{if(b-a<.75){ball.push(['two',a,b,at[j]]);return}const first=a<=.01&&!o.from&&!R.post,t0=first?0:a+.34;if(!first)ball.push(['two',a,t0,at[j]]);push(j,{t:t0,t1:b,k:'dr',first,post:R.post});ball.push(['bt',t0,b,at[j]])};
if(next)say.push([E+.1,next]);
const score=(t)=>({s:q.s,by:at[sh],pts:q.pts,log:R.log||q.log,w:q.w}),done=(t,o={})=>{ev.push([t,{...score(),...o}]);say.push([t,q.big,1])};
if(R.fin=='jump'||R.fin=='pull'){let rel,p;const J=PX('Jump shot');if(R.fin=='jump'){const A=S[h].p,B=pos[R.far?last:Math.min(last,cut+1)][sh],t=Math.max(E+.5,S[sh].t+hyp(B[0]-S[sh].p[0],B[1]-S[sh].p[1])/(135*VV)-.05,S[h].t+.42);goTo(sh,B,t-.02,{v:135*VV});keep(h,since,t);const f=pass(h,sh,t,A,B);const g=t+f;rel=g+.8;p=B;S[h].t=t+.42;ball.push(['two',g,rel,at[sh]]);lit.push([t-.1,[at[h],at[sh]]],[g,[at[sh]]]);S[sh].t=g+.26;say.push([t+.02,K[cut+1]?.[3]||(q.w.includes('extra')?'One more... ':'Out to ')+name(at[sh])+'!'])}
else{const g=E+.18;keep(h,since,g+.02);ball.push(['two',g+.02,g+.72,at[sh]]);rel=g+.72;p=S[sh].p;S[sh].t=g+.05;lit.push([E,[at[sh]]])}
const f=.78+hyp(p[0],p[1]-250)/620,j=rel-.62;hit=rel+f;push(sh,{t:j+.06,t1:j+1.5,k:'shot',t0:j,p});S[sh]={t:j+1.55,p};ball.push(['shot',rel,hit,at[sh],q.pts?RIMX:[-10,250,129],64]);
const L0=hyp(p[0],p[1]-250)||1,ux=Math.abs(p[0])/L0,g=sh+5,C=PX('Contest'),x1=p[0]+62*Math.max(.8,ux),d1=p[1]+(250-p[1])/L0*52*Math.min(1,1.25*(1-ux*ux));if(!R.open){const a=S[g],x0=key(C.px,.05)+x1+105,to=[x0,mix(a.p[1],d1,.6)],t0=rel-1.12+cl(a.t+hyp(to[0]-a.p[0],to[1]-a.p[1])/165-(rel-1.07),0,.4),b=t0+.05;goTo(g,to,b,{v:150,slow:.9});clip(g,'Contest',t0,.05,2.2,{dx:x1+105,D:[[b,to[1]],[b+.8,d1],[b+3,d1]]});S[g].p=[x1,d1]}
const M=PX('After a three');if(q.pts){push(sh,{t:hit-.06,t1:hit-.06+M.T-.5,k:'clip',n:'After a three',t0:hit-.56,from:.5,to:M.T,p,still:1});S[sh].t=hit+2.4;ball.push(['net',hit,99,RIMX]);done(hit)}cam1=-112}
if(R.fin=='lob'){const back0=S[h].p[0]>0,A=PX('Alley-oop'),x0=key(A.px,.02),D1=mix(S[sh].p[1],250,.5),s=S[sh],C=Math.max(E+.3,s.t+hyp(x0-s.p[0],D1-s.p[1])/165);goTo(sh,[x0,D1],C+.02,{v:165});clip(sh,'Alley-oop',C,.02,2.2,{dx:0,D:[[C+.02,D1],[C+1.1,250],[C+4,250]]});S[sh].p=[key(A.px,2.2),250];const rel=C+.44,up=C+1.14;hit=C+1.36;keep(h,since,rel);push(h,{t:C+.04,t1:rel+.7,k:'clip',n:'Lob pass',t0:C,from:.04,to:1.14,p:S[h].p,flip:back0});S[h].t=rel+.7;ball.push(['pass',rel,up,at[h],at[sh],44],['two',up,C+1.24,at[sh]],['h0',C+1.24,hit,at[sh]],['net',hit,99,RIMX]);lit.push([E,[at[h],at[sh]]],[rel,[at[sh]]]);done(hit,{t:'SLAM'});say.push([rel,name(at[h])+' throws it up...']);R.slowAt=[up-.1,hit+.1,.45];const M=PX('After a dunk'),x=S[sh].p[0];push(sh,{t:C+2.2,t1:C+4.2,k:'clip',n:'After a dunk',t0:C+1.5,from:.7,to:2.8,dx:x-key(M.px,.7),D:250});S[sh].t=C+4.2;
// his man was up at the ball and turns too late
const g=S[sh+5];goTo(sh+5,[-86,g.p[1]*.4+250*.6+18],Math.max(g.t+.6,C+1.2),{v:140,slow:1});cam1=-98}
if(R.fin=='power'){const M=PX('Two-hand power dunk'),B=[key(M.px,0),250],t=Math.max(E+.45,S[h].t+.4,S[sh].t+hyp(B[0]-S[sh].p[0],B[1]-S[sh].p[1])/110);goTo(sh,B,t-.05,{v:110});keep(h,since,t);const f=pass(h,sh,t,S[h].p,B,'Overhead pass'),g=t+f,C=g+.42;S[h].t=t+.42;S[sh].t=g+.26;ball.push(['two',g,C+1.2,at[sh]],['net',C+1.2,99,RIMX]);hit=C+1.2;push(sh,{t:C,t1:C+2.4,k:'clip',n:'Two-hand power dunk',t0:C,from:0,to:2.4,dx:0,D:250});S[sh]={t:C+2.4,p:[-40,250]};lit.push([t-.1,[at[h],at[sh]]],[g,[at[sh]]]);done(hit,{t:'SLAM'});R.slowAt=[C+1.02,hit+.1,.5];say.push([t+.02,'In to '+name(at[sh])+'...']);
goTo(R.screens?5:sh+5,[-52,218],t+.3,{v:100});cam1=-96}
if(R.fin=='floater'){const F=PX('Floater'),b=q.blk+5,C=Math.max(E+.1,S[h].t,S[b].t+hyp(S[h].p[0]+165-S[b].p[0],S[h].p[1]*.55+112-S[b].p[1])/135),x=S[h].p[0],dx=x-key(F.px,.02),D0=S[h].p[1],D1=mix(D0,250,.45),rel=C+1.0,tch=rel+.06;keep(h,since,C+.02);ball.push(['two',C+.02,C+.06,at[h]],['pass',C+.06,C+.244,at[h],[-158+dx,mix(D0,D1,.25),BR],0],['pass',C+.244,C+.46,[-158+dx,mix(D0,D1,.25),BR],at[h],0],['two',C+.46,C+.86,at[h]],['h0',C+.86,rel,at[h]]);push(sh,{t:C+.02,t1:C+2.4,k:'clip',n:'Floater',t0:C,from:.02,to:2.4,dx,D:[[C+.02,D0],[C+1.3,D1],[C+5,D1]]});S[sh]={t:C+2.4,p:[-80+dx,D1]};
const B=PX('Block'),bx=key(F.px,1.03)+dx+41,t0=tch-1.02,to=[bx-1,D1-3];goTo(b,to,t0+.02,{v:130,slow:1});clip(b,'Block',t0,.02,2.3,{dx:bx+43,D:D1-3});S[b].p=[bx+5,D1-3];const r=q.reb+5,rt=tch+.72,rp=R.rp||[-120,150];ball.push(['pass',rel,tch,at[h],[bx-27,D1-1,112],0],['in',tch,rt,[bx-27,D1-1,112],df[q.reb],20],['two',rt,99,df[q.reb]]);
goTo(r,rp,rt-.4,{v:150,slow:1});push(r,{t:rt-.36,t1:rt+.5,k:'clip',n:'Catch',t0:rt-.92,from:.56,to:1.42,p:rp});S[r].t=rt+.5;hit=tch;done(hit,{t:'BLOCK',c:'#fff',hot:df[q.blk],reb:df[q.reb],pts:0});R.slowAt=[rel-.12,tch+.12,.4];lit.push([C,[at[sh],df[q.blk]]],[rt-.1,[df[q.reb]]]);cam1=-118}
if(R.fin=='cut'||R.fin=='solo'){const n=R.mv,M=PX(n),dunk=!!M.hit,end=dunk?M.hit:1.07,solo=R.fin=='solo',fr=solo?.02:.2,x0=key(M.px,fr),s=S[sh],D0=R.d0??mix(s.p[1],250,.5),D1=dunk?250:250+(D0>250?13:-13),A=S[h].p,B=[key(M.px,.44),mix(D0,D1,.25)],f=flyT(A,B,560),d=hyp(x0-s.p[0],D0-s.p[1]);let C;
if(solo){C=Math.max(E+.05,s.t+d/(118*VV))-fr;goTo(sh,[x0,D0],C+fr,{v:118*VV,slow:1,ball:1});toC(sh,since,C+.02);gather(C,sh,0,key(M.px,.244)+8,mix(D0,D1,.2),.9,end)}
else{C=Math.max(E+.3-fr+d/165,s.t+d/165-fr,Math.max(E+.3,S[h].t+.42)+f-.44);burst(sh,[x0,D0],C+fr,165);const rel=C+.44-f;keep(h,since,rel);pass(h,sh,rel,A,B,null,1);S[h].t=rel+.42;ball.push(['two',C+.44,C+.9,at[sh]],['h0',C+.9,C+end,at[sh]]);lit.push([rel-.3,[at[h],at[sh]]],[C+.44,[at[sh]]]);say.push([rel,K[cut+1]?.[3]||name(at[h])+' finds him!'])}
clip(sh,n,C,fr,M.T-.05,{dx:0,D:[[C+fr,D0],[C+end-.05,D1],[C+4,D1]]});S[sh].p[1]=D1;hit=C+(dunk?end:1.38);if(!dunk)ball.push(['shot',C+end,hit,at[sh],RIMX,12]);ball.push(['net',hit,99,RIMX]);done(hit,dunk?{t:'SLAM'}:{});if(dunk){R.slowAt=[hit-.32,hit+.1,.45];const A2=PX('After a dunk'),x=S[sh].p[0],z=S[sh].t;push(sh,{t:z,t1:z+2.1,k:'clip',n:'After a dunk',t0:z-.7,from:.7,to:2.8,dx:x-key(A2.px,.7),D:250});S[sh].t=z+2.1}
// his man is a step behind all the way
const g=S[sh+5];burst(sh+5,[-88,D0>250?D1+34:D1-34],Math.max(g.t+.5,hit-.1),165);cam1=-98}
if(R.fin=='step'){const M=PX('Step-back'),dx=R.to[0]+196,D=R.to[1],x0=key(M.px,0)+dx,s=S[sh],C=Math.max(E+.9,s.t+hyp(x0-s.p[0],D-s.p[1])/60);goTo(sh,[x0,D],C,{v:60,slow:1,ball:1});toC(sh,since,C);clip(sh,'Step-back',C,0,3.4,{dx,D});S[sh].p=[R.to[0],D];const rel=C+2.34,f=.75+hyp(R.to[0],D-250)/620;hit=rel+f;ball.push(['bt',C,C+1.5,at[sh]],['two',C+1.5,rel,at[sh]],['shot',rel,hit,at[sh],RIMX,62],['net',hit,99,RIMX]);const g=sh+5,F=M.foe;goTo(g,[key(F.px,0)+dx,D-3],C,{v:120,slow:1});clip(g,'Step-back',C,0,3.4,{part:'foe',dx,D:D-3});say.push([C+1.3,K[2][3]],[C+1.75,'Steps back...']);done(hit);cam1=-120}
if(R.fin=='hook'){const M=PX('Hook'),s=S[sh],dx=s.p[0]+92+4,D=s.p[1],C=Math.max(E+.4,s.t+.1),rel=C+1.12,g=sh+5;hit=C+1.66;goTo(sh,[-92+dx,D],C,{v:60,slow:1,ball:1});toC(sh,since,C-.16);ball.push(['two',C-.16,C+.48,at[sh]],['h0',C+.48,rel,at[sh]],['shot',rel,hit,at[sh],RIMX,26],['net',hit,99,RIMX]);clip(sh,'Hook',C,0,2.5,{dx,D:[[C,D],[C+1.2,mix(D,250,.3)],[C+4,mix(D,250,.3)]]});S[sh].p[1]=mix(D,250,.3);const CT=PX('Contest'),t0=rel-1.26,xg=S[sh].p[0]+44;goTo(g,[key(CT.px,.7)+xg+105,mix(D,250,.3)-8],t0+.7,{v:110,slow:1});clip(g,'Contest',t0,.7,2.3,{dx:xg+105,D:mix(D,250,.3)-8});done(hit);R.slowAt=null;cam1=-96}
if(R.fin=='drive'){const F=PX('Block','foe'),dx=26,x0=key(F.px,.02)+dx,s=S[sh],D0=mix(s.p[1],250,.45),D1=268,C=Math.max(E+.5,s.t+hyp(x0-s.p[0],D0-s.p[1])/150),tch=C+1.02,b=q.blk+5;goTo(sh,[x0,D0],C+.02,{v:150,slow:1,ball:1});toC(sh,since,C+.02);gather(C,sh,dx,-180,mix(D0,D1,.3),.9,1.02);clip(sh,'Block',C,.02,2.4,{part:'foe',dx,D:[[C+.02,D0],[C+1,D1],[C+5,D1]]});S[sh].p[1]=D1;const bd=D1-6;goTo(b,[-44+dx,bd],C+.1,{v:130,slow:1});clip(b,'Block',C,.1,2.3,{dx,D:bd});say.push([C-.3,K[2][3]],[C+.35,K[3][3]]);swat(tch,[-80+dx,bd,112],b,sh)}
if(R.fin=='chase'){const M=PX('Chase-down block'),F=M.foe,s=S[sh],x0=key(F.px,.02),D0=mix(s.p[1],250,.4),D1=258,C=Math.max(E+.05,s.t+hyp(x0-s.p[0],D0-s.p[1])/(118*VV)),tch=C+1.52,b=q.blk+5;goTo(sh,[x0,D0],C+.02,{v:118*VV,slow:1,ball:1});toC(sh,since,C+.02);const id=at[sh],f1=[-206,mix(D0,D1,.15),BR],f2=[-138,mix(D0,D1,.5),BR];ball.push(['h0',C+.02,C+.05,id],['pass',C+.05,C+.22,id,f1,0],['pass',C+.22,C+.4,f1,id,0],['h0',C+.4,C+.44,id],['pass',C+.44,C+.62,id,f2,0],['pass',C+.62,C+.84,f2,id,0],['two',C+.84,C+1.28,id],['h0',C+1.28,C+1.45,id],['pass',C+1.45,tch,id,[6,D1-4,139],2]);clip(sh,'Chase-down block',C,.02,2.5,{part:'foe',dx:0,D:[[C+.02,D0],[C+1.3,D1],[C+5,D1]]});const g=S[b],bx=key(M.px,.02),bd=D1-15;goTo(b,[bx,mix(D0,bd,.4)],C+.02,{v:240,slow:1,fast:1});clip(b,'Chase-down block',C,.02,2.5,{dx:0,D:[[C+.02,mix(D0,bd,.4)],[C+1.4,bd],[C+5,bd]]});say.push([C+.1,K[2][3]]);swat(tch,[6,D1-4,139],b,sh);cam1=-100}
// a shot is hit away and somebody of the other team picks it up
function swat(tch,p,b,sh){const r=q.reb+5,rt=tch+.74,rp=R.rp||[-112,168];ball.push(['in',tch,rt,p,df[q.reb],20],['two',rt,99,df[q.reb]]);goTo(r,rp,rt-.4,{v:150*VV,slow:1});push(r,{t:rt-.36,t1:rt+.5,k:'clip',n:'Catch',t0:rt-.92,from:.56,to:1.42,p:rp});S[r].t=rt+.5;hit=tch;done(hit,{t:'BLOCK',hot:df[q.blk],reb:df[q.reb],pts:0});R.slowAt=[tch-.16,tch+.12,.4];lit.push([tch-.7,[at[sh],df[q.blk]]],[rt-.1,[df[q.reb]]])}
if(R.fin=='pick'){const g=q.stl+5,to=pos[last][q.to],A=S[h].p,p=mix(A[0],to[0],.62),d=mix(A[1],to[1],.62),t=Math.max(E+.9,S[g].t+.9,S[h].t+.5);goTo(q.to,to,t,{v:60});keep(h,since,t);const f=pass(h,q.to,t,A,[p,d],'Chest pass',1);ball[ball.length-1][4]=df[q.stl];hit=t+f;S[h].t=t+.42;burst(g,[p+5,d],hit-.34,165);push(g,{t:hit-.36,t1:hit+.3,k:'clip',n:'Catch',t0:hit-.92,from:.56,to:1.22,p:[p+5,d],flip:1});S[g].t=hit+.3;ball.push(['two',hit,99,df[q.stl]]);take(q.stl);say.push([t,'He throws it...'])}
if(R.fin=='strip'){const M=PX('Steal'),g=q.stl+5,s=S[sh],D=s.p[1],t=Math.max(E+1.1,s.t+.8,S[g].t+hyp(S[g].p[0]-s.p[0]+90,S[g].p[1]-D)/140+.7),V=mirror(meets(M),0),bx=s.p[0]-18,dx=bx-16-(-key(M.px,.77)),t0=t-.77;goTo(sh,[s.p[0]+5,D],t+.3,{v:16,ball:1,slow:1});toC(sh,since,t);goTo(g,[key(V.px,.1)+dx,D+9],t0+.1,{v:140,slow:.9});clip(g,'Steal',t0,.1,1.9,{v:V,dx,D:D+9});const x=136+dx;ball.push(['in',t,t+.25,at[sh],[x,D+9,BR],7],['in',t+.25,t+.43,[x,D+9,BR],df[q.stl],0],['two',t+.43,99,df[q.stl]]);hit=t;take(q.stl);say.push([E+.4,K[cut][3]]);}
function take(j){done(hit,{t:'BLOCK',word:'STEAL',by:df[j],hot:df[j],pts:0,stl:1});R.slowAt=[hit-.1,hit+.2,.5];lit.push([hit-.3,[df[j]]])}
if(R.fin=='ft'){const M=PX('Free throw'),C=o.from?.5:.7,id=at[sh],p=pos[0][sh]=[key(M.px,0),250],fl=[-134,254,BR],rel=C+1.67;S[sh].p=p;push(sh,{t:C,t1:C+3,k:'clip',n:'Free throw',t0:C,from:0,to:3,dx:0,D:250});S[sh].t=C+3;hit=C+2.5;ball.push(['two',0,C+.12,id],['pass',C+.12,C+.34,id,fl,0],['pass',C+.34,C+.6,fl,id,0],['two',C+.6,rel,id],['shot',rel,hit,id,RIMX,56],['net',hit,o.from?99:hit+.62,RIMX]);if(!o.from)ball.push(['in',hit+.62,hit+1.36,[-6,250,8],id,40],['two',hit+1.36,99,id]);say.push([0,K[0][3]]);done(hit);lit.push([-1,[id]]);cam1=-100}
T=hit+(q.dunk?2.6:2.3);
// afterwards: those who scored go back, the others let their arms down
ids.forEach((id,j)=>{const s=S[j],busy=acts[j].some((a)=>a.t1>hit+.4),mine=j<5,won=q.pts?mine:!mine;if(busy||R.fin=='ft')return;const a=Math.max(s.t,hit+.45+(j%3)*.16);if(won&&id!==(q.reb!=null?df[q.reb]:0)){push(j,{t:a,t1:T+1,k:'go',from:s.p,to:[s.p[0]-(T+1-a)*86,mix(s.p[1],250,.12)]});}else push(j,{t:a,t1:T+1,k:'rest'})});
// ---- and now the men
const men={};ids.forEach((id,j)=>{const m=Object.assign(new Man(id,...pos[0][j]),{auto:1}),L=acts[j].filter((a)=>a.k!='dr').sort((a,b)=>a.t-b.t),D=acts[j].filter((a)=>a.k=='dr'),dr=(t)=>D.some((d)=>t>=d.t-.05&&t<d.t1),mine=j<5;
const face=(t,p)=>{const o=mine?pos[0][holder(0)]:null,b=ball.find((s)=>t<s[2])||ball[ball.length-1],w=Array.isArray(b[3])?null:ids.indexOf(b[3]),x=w==j||w==null||w<0?(mine?0:-400):near(w,t)[0],d=x-p[0];if(w==j)return .72;return (d<0?-1:1)*(mine?.42:.52)},near=(w,t)=>{let p=pos[0][w];for(const a of acts[w])if(a.t<=t)p=a.to||a.p||p;return p};
const idle=(a,b,rest)=>{if(b-a<.12)return;const p=m.px0||pos[0][j],b0=dr(a+.05)||dr(b-.05);m.wait(a,b,rest?'rest':b0?'drib':mine?'ready':R.fin=='ft'?'ready':'guard',rest?.45*(mine?1:1):face(a+.1,p),p[0],p[1])};
let t=0;for(const a of L){if(a.t-t>.12)idle(t,a.t,0);else if(!m.m.px.length)idle(0,Math.max(.14,a.t),0);const st=Math.max(a.t,t);if(a.k=='go'){const p=m.px0||a.from;a.t1=Math.max(a.t1,st+Math.max(.3,hyp(a.to[0]-p[0],a.to[1]-p[1])/(a.v>1?250:195)))}
if(a.k=='rest'){idle(st,a.t1,1);t=a.t1;continue}
if(a.k=='go'){const d=hyp(a.to[0]-a.from[0],a.to[1]-a.from[1]),p0=m.px0||a.from,w=(a.way||[]).filter((q)=>q[0]>st+.2&&q[0]<a.t1-.25),path=[[st,...p0],...w,[a.t1,...a.to]],v=d/(a.t1-st),dx=a.to[0]-p0[0],f=face(st,a.to);
if(a.ball&&R.post&&j==sh0){m.run(path,{hands:'ball',face:-.55,lean:-.12,low:.16,cad:.36,on:.4});for(const q of m.m.h0)if(q[0]>=st)q[1]=[18,14];for(const q of m.m.h1)if(q[0]>=st)q[1]=[-8,22]}else if(a.ball&&!D.some((d)=>d.t<a.t1-.1&&d.t1>st+.1)){m.run(path,{hands:'own',lean:.12,face:.6});m.keys('h0',[[st+.14,[13,17]],[a.t1,[13,16]]]).keys('h1',[[st+.14,[19,17]],[a.t1,[19,16]]])}else if(a.ball){m.run(path,{hands:'ball',lean:.16,cad:v<70?.38:.31,on:v<70?.4:.32,face:Math.max(.5,Math.min(.85,.62+dx/500))});for(const q of m.m.h1)if(q[0]>=st)q[1]=[q[1][0]*.95,q[1][1]+2]}
else if(!mine&&v<98&&!a.fast&&d>14&&Math.abs(dx)>d*.45)m.slide(path,{step:cl(22/v,.22,.36),face:f});else m.run(path,v<100?{face:f,low:mine?.08:.2,lean:.06}:{face:!mine&&f*dx<0&&v<135?f:undefined,low:mine?0:.1});m.px0=a.to;t=a.t1;continue}
const M=typeof a.v=='object'?a.v:PX(a.n,a.part);let v=M,dx=a.dx,D0=a.D;if(a.k=='shot'){const J=PX('Jump shot'),y=a.p[1];m.clip(J,{t:a.t0,from:.06,to:1.62,dx:a.p[0]+164,D:y,first:0});m.px0=a.p;t=a.t0+1.62;continue}
if(a.p){D0=a.p[1];if(a.flip){v=mirror(M,-2*197)}dx=a.p[0]-key(v.px,a.from)}m.clip(v,{t:a.t0,from:a.from,to:a.to,dx,D:D0??m.D,...(a.still?{skip:['feet'],keep:1}:{keep:1})});m.px0=[key(v.px,a.to)+dx,Array.isArray(D0)?D0[D0.length-1][1]:D0??m.D];t=a.t0+a.to}
if(t<T+1)idle(t,T+1,t>hit-.2);
D.forEach((d)=>{if(d.first){m.m.dr={end:d.t1,s:[0,0,15,34],b:[]};const n=Math.max(1,Math.round(d.t1/.62)),h=d.t1/n;m.m.dr.b=[...Array.from({length:n},(_,i)=>[(i+1)*h,0,23,15,34]),[99,0,15,15,34]]}else m.dribble(d.t,d.t1,d.post?{hand:1,x:-16,f:-22}:{})});men[id]=m});
// hands of a shooter who also has a first dribble: the ball has left the floor by then
ball.sort((a,b)=>a[1]-b[1]);say.sort((a,b)=>a[0]-b[0]);lit.sort((a,b)=>a[0]-b[0]);
// the camera goes with the ball, softly
const bxAt=(t)=>{const s=ball.find((b)=>t<b[2])||ball[ball.length-1],x=(w)=>Array.isArray(w)?w[0]:men[w].spot(t)[0];return s[4]!=null&&typeof s[5]=='number'?mix(x(s[3]),x(s[4]),cl((t-s[1])/(s[2]-s[1]),0,1)):x(s[3])},tilt=[],dAt=(t)=>{const s=ball.find((b)=>t<b[2])||ball[ball.length-1],d=(w)=>Array.isArray(w)?w[1]:men[w].spot(t)[1];return s[0]=='shot'?d(s[3]):s[4]!=null&&typeof s[5]=='number'?mix(d(s[3]),d(s[4]),cl((t-s[1])/(s[2]-s[1]),0,1)):d(s[3])},cam=[];for(let t=0;t<=T+1;t+=.35){let y=0;for(let k=-4;k<=4;k++)y+=dAt(cl(t+k*.2,0,hit-.05));y/=9;tilt.push([t,cl((y-370)/90,0,1)]);let s=0;for(let k=-3;k<=4;k++)s+=bxAt(cl(t+k*.14,0,hit));s/=8;const e=ease(cl((t-(hit-1.5))/1.5,0,1));const w=R.brk?.42*cl((s+430)/200,0,1):.42;cam.push([t,mix(cl(mix(s,-130,w)+(R.cx||0)*(1-ease(cl((t-E+.6)/1.2,0,1)))+(R.brk?40*(1-w/.42):0),R.brk?-852:-300,-96),cam1,e)+(R.cz||0)*(1-ease(cl((t-hit+1)/.9,0,1)))])}
const fl=sd=='a',tr=Object.fromEntries(ids.map((id)=>[id,new Track([-9,men[id],fl?1:0])])),mp=(p)=>Array.isArray(p)?[back(p[0]),p[1],p[2]]:p;
if(fl){for(const b of ball){b[3]=mp(b[3]);b[4]=mp(b[4])}for(const c of cam)c[1]=back(c[1])-10}
return{names:[],lit,ev,slow:R.slowAt?[R.slowAt]:[],wide:[[0,.96],[Math.max(.1,hit-1.4),.96],[hit,R.fin=='jump'||R.fin=='pull'?1.04:.9],[T,1]],T,from:R.brk&&!o.from&&!q.tip?.45:0,men:tr,ball,say,cam,tilt,rings:ring,REL:hit-1,GET:Math.max(0,hit-2.6),sk:q.d>14?20:18,end:sd}}
// two possessions, one right after the other: the second one has a clock of its own that starts at t
const join=(A,B,t)=>{const up=(l,n=1)=>l.map((q)=>q.map((v,i)=>i<n?v+t:v)),cutK=(a,b,g=.3)=>[...a.filter((q)=>q[0]<t-g),...up(b.filter((q)=>q[0]>=g))],ball=A.ball.filter((b)=>b[1]<t).map((b)=>[...b]);ball[ball.length-1][2]=Math.min(ball[ball.length-1][2],t);
return{...A,T:t+B.T,ball:[...ball,...B.ball.map((b)=>[b[0],b[1]+t,b[2]+t,...b.slice(3)])],men:Object.fromEntries(Object.keys(A.men).map((id)=>{const p=B.men[id].p[0];return[id,new Track(A.men[id].p[0],[t,p[1],p[2],t,.35])]})),say:[...A.say.filter((q)=>q[0]<t),...up(B.say)],lit:[...A.lit.filter((q)=>q[0]<t),...up(B.lit)],ev:[...A.ev,...up(B.ev)],slow:[...A.slow,...up(B.slow,2)],rings:[...A.rings,...up(B.rings,2)],cam:cutK(A.cam,B.cam),tilt:cutK(A.tilt,B.tilt),wide:cutK(A.wide,B.wide),names:A.end==B.end?[]:[[0,A.n],[t+.4,A.n]],GET:t+B.GET,end:B.end}};
const both=(q)=>{const A=direct(q);if(!A||!q.next)return A;const t=A.ev[0][0]+(DIR[q.n].fin=='ft'?1.5:DIR[q.n].fin=='strip'?.62:.32),fl=q.next.s=='a',from=Object.fromEntries(Object.keys(A.men).map((id)=>{const [x,d]=A.men[id].spot(t);return[id,[fl?back(x):x,d]]}));A.n=q.n;return join(A,direct({...q.next,n:q.n+' 2'},{from}),t)};
const DONE={},playOf=(q)=>q.scene?PLAY:DONE[q.n]||(DONE[q.n]=both(q));
