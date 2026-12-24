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
// after the screen the two defenders may trade men; what is said then instead of the sheet's words
const SWITCH={'Roll to the rim':[],'Pull-up three':['Big man on him now...'],'Pull-up jumper':['Big man on him now...'],'Pick and pop':['Little man on the big man...','Look at the mismatch!'],'Elbow jumper':['Little man on the big man...','Look at the mismatch!'],'Kick to the corner':['He takes the big man off the dribble...']};
// a big man who has to guard a shooter stays this far off: from there he goes up with the shot
const CLOSE=108;
// how far he still slides in the last .3 s before he goes up
const BRAKE=27;
const PX=(n,part)=>{const m=MVN(n);return part?m[part]:m},hyp=Math.hypot;
function direct(q0,o={}){if(!DIR[q0.n])return null;const R={...DIR[q0.n]},q={...q0};const VV=(R.v||1.2)*(o.r?1+.06*Math.sin(o.r*7.1):1),at=o.at||TEAM[q.s],df=o.df||TEAM[q.s=='a'?'b':'a'],ids=[...at,...df],sd=q.s,cut=R.cut,side=(x)=>sd=='b'!=!!o.fd?500-x:x,own=(p,free)=>[48-p[1],free?side(p[0]):cl(side(p[0]),26,474)],BR2=R.brk||o.bring,name=(id)=>WHO[id][0],was0=[...TEAM[q.o||q.s],...TEAM[(q.o||q.s)=='a'?'b':'a']],
// the sheets are written with names; somebody else in that role gets his own name
NM=Object.fromEntries(was0.map((id,j)=>[BASE[id],name(ids[j])])),RE=new RegExp('\\b('+Object.keys(NM).join('|')+')\\b','g'),tx=(t)=>{if(t&&o.fd)t=t.replace(/\b(turns|goes|the) (left|right)\b(?! at)/g,(_,a,b)=>a+(b=='left'?' right':' left'));return t&&t.replace(RE,(n)=>NM[n])},rnd=(i)=>{const x=Math.sin((o.r||0)*12.9898+i*78.233)*43758.5453;return (x-Math.floor(x))*2-1};
// the sheet's words, with the names of the men who really play it. What the game itself says (raw) already has them
const K=q.k.map((k)=>[k[0],k[1],k[2],tx(k[3]),...k.slice(4)]),last=K.length-1,sw0=(R.screens||[])[0],
trade=o.r&&SWITCH[q.n]&&q.blk==null&&rnd(41)>-.1&&WHO[df[sw0[1]]][1]-WHO[df[sw0[2]]][1]>=4?{i:sw0[0],m:sw0[1],v:sw0[2]}:null,
// who guards man j at mark i, and whom defender j has
guards=(i,j)=>trade&&i>trade.i&&(j==trade.m||j==trade.v)?trade.m+trade.v-j+5:j+5,guarded=(i,j)=>guards(i,j-5)-5;
if(trade){K[trade.i][3]=['They switch it.','Switch!'][+(rnd(42)>0)];SWITCH[q.n].forEach((t,i)=>{const k=K[trade.i+1+i];if(k&&k[3])k[3]=t})}
if(!q.raw)q.big=tx(q.big),q.log=tx(R.log||q.log),q.w=tx(q.w);
// everybody's place at every mark. A defender without one of his own stands between his man and the rim
const pos=K.map((k,i)=>{const P=at.map((_,j)=>{const p=own(R.at?.[i]?.[j]||k[1][j],j==q.oob&&k[2]==j);return j==q.sh||q.brk||j==q.oob&&k[2]==j?p:[p[0],Math.min(p[1],446)]}),h=k[2];df.forEach((_,j)=>{const m=guarded(i,j+5),s=m==j&&(R.da?.[i]?.[j]||(k[4]||{})[j]);if(s){P[j+5]=own(s);return}const [x,d]=P[m],dx=-x,dd=250-d,l=hyp(dx,dd)||1,g=h==m?(m==j||R.fin!='pull'?42:CLOSE):cl(l*.34,38,66),near=cl((95-l)/40,0,1);P[j+5]=[mix(x+dx/l*g,x+34,near),mix(d+dd/l*g,d+(d<250?26:-26),near)]});return P});
// who throws it in stays outside until the ball is gone
if(q.oob!=null)for(let i=1;i<K.length&&K[i-1][2]==q.oob;i++)pos[i][q.oob]=[...pos[0][q.oob]];
const holder=(i)=>K[i][2],scr=R.screens||[];
// a screen: the man with the ball and his defender come from further out, side by side with the screen in their way
for(const [i,m,v,soft] of scr){if(soft)continue;const s=pos[i][m];pos[i][v+5]=[s[0]-85,s[1]+4];if(holder(i)==v){pos[i][v]=[s[0]-116,s[1]+10];if(i==1){pos[0][v]=[s[0]-192,s[1]+4];pos[0][v+5]=[s[0]-150,s[1]]}}}
// the man who set the screen rolls to the rim while the other one pulls up
if(R.fin=='pull'&&!R.brk)for(const [i,m,v] of scr)if(v==(q.sh??4)&&i<cut)for(let k=cut;k<=last;k++){const p=pos[k][m];pos[k][m]=[mix(p[0],-30,k==cut?.34:.5),mix(p[1],250,k==cut?.34:.5)]}
// nobody stands on anybody
pos.forEach((P,i)=>{const s=scr.find((x)=>x[0]==i),fix=new Set([holder(i),...(s?[s[1],s[2]+5]:[])]);for(let n=0;n<12;n++)for(let a=0;a<10;a++)for(let b=a+1;b<10;b++){const p=P[a],r=P[b],dx=r[0]-p[0],dd=r[1]-p[1],m=hyp(dx/36,dd/30);if(m>=1)continue;const wa=fix.has(a)?(fix.has(b)?.5:0):fix.has(b)?1:.5,l=hyp(dx,dd)||1,o=(1-m)*20;p[0]-=dx/l*o*wa;p[1]-=(dd||1)/l*o*wa;r[0]+=dx/l*o*(1-wa);r[1]+=(dd||1)/l*o*(1-wa)}});
// nor between the camera and the man with the ball
if(!R.post&&R.fin!='ft')pos.forEach((P,i)=>{const h=P[holder(i)];if(q.oob===holder(i))return;P.forEach((p,j)=>{const x=p[0]-h[0],d=p[1]-h[1];if(j==holder(i)||d<=4||d>64||Math.abs(x)>=32)return;p[0]=h[0]+(x<0&&j!=guards(i,holder(i))?-32:32)})});
// and the rim is clear on the camera's side when somebody goes up there
if('cut lob power'.includes(R.fin))pos.forEach((P,i)=>{if(i>=cut)P.forEach((p,j)=>{if(j!=(q.sh??4)&&j!=holder(i)&&p[0]>-96&&p[1]>240&&p[1]<336){p[0]=-108;p[1]=Math.max(p[1],286)}})});
if(R.fin=='solo'&&!R.brk)pos.forEach((P,i)=>{if(i>=cut)P.forEach((p,j)=>{if(j!=(q.sh??4)&&p[0]>-150&&p[1]>240&&p[1]<322)p[1]=cl(480-p[1],168,226)})});
// the same play never begins quite the same: everybody but the man with the ball starts a step or two away
if(o.r&&R.fin!='ft'&&!q.dead)for(let j=0;j<5;j++){if(j==holder(0)||scr.some((s)=>s[0]==1&&(s[1]==j||s[2]==j)))continue;const p=pos[0][j],x=rnd(j)*20,d=rnd(j+9)*18;for(const k of [j,j+5]){pos[0][k][0]+=x;pos[0][k][1]=cl(pos[0][k][1]+d,26,474)}}
if(o.from&&!o.bring)ids.forEach((id,j)=>pos[0][j]=o.from[id]);
const vel=(j,i)=>(j<5?(holder(Math.max(0,i-1))==j?118:138):128)*VV;
const S=ids.map((_,j)=>({t:o.from||R.brk?.02:.18,p:pos[0][j]})),acts=ids.map(()=>[]),ball=[],say=[],lit=[],ring=[],mark=[0],push=(j,a)=>acts[j].push(a);
let has=0,since=0,hold='bt';const flyT=(a,b,v=520)=>.2+hyp(a[0]-b[0],a[1]-b[1])/v;
// the ball: he dribbles while he has it, unless it is only for a moment
const keep=(j,a,b,way,e=.3)=>{const id=at[j];if(b<=a)return;if(way||b-a<.75+e||j==q.oob&&a<=.01){ball.push(['two',a,b,id]);return}const g=.34,first=a<=.01&&!o.from&&!R.post;if(!first)ball.push(['two',a,a+g,id]);const t0=first?0:a+g,t1=b-e;push(j,{t:t0,t1,k:'dr',first,post:R.post&&j==sh0});ball.push(['bt',t0,t1,id],['two',t1,b,id])};
// a pass from j to r let go at t: the way it is thrown depends on how far and to whom
const sh0=q.sh??4,pass=(j,r,t,A,B,kind,noCatch)=>{const far=hyp(A[0]-B[0],A[1]-B[1]),n=kind||(far>215||j==4?'Overhead pass':far<130&&r>2?'Bounce pass':'Chest pass'),rel={'Overhead pass':.68,'Bounce pass':.62,'Chest pass':.62}[n],f=flyT(A,B);push(j,{t:t-.4,t1:t+.42,k:'clip',n,t0:t-rel,from:rel-.4,to:rel+.42,p:A,flip:B[0]<A[0]-24});if(!noCatch)push(r,{t:t+f-.36,t1:t+f+.26,k:'clip',n:'Catch',t0:t+f-.92,from:.56,to:1.18,p:B,flip:A[0]<B[0]-60&&r!=q.sh});ball.push(['pass',t,t+f,at[j],at[r],n=='Bounce pass'?0:n=='Overhead pass'?14:4]);return f};
if(q.tip){const X=-422,tch=1.05,rt=1.55,U=(j,fl)=>{const V=fl?mirror(meets(MVN('Tip-in')),0):MVN('Tip-in'),e=fl?1:-1,dx=X+e*19-key(V.px,1.14),t0=tch-1.14+(fl?.05:0);pos[0][j]=[key(V.px,.3)+dx,250+e*3];S[j].p=pos[0][j];push(j,{t:t0+.3,t1:t0+2,k:'clip',n:'Tip-in',v:V,t0,from:.3,to:2,dx,D:250+e*3});S[j]={t:t0+2,p:[key(V.px,2)+dx,250+e*3]}};U(4,0);U(9,1);ball.push(['in',0,tch,[X,250,44],[X+2,250,147],26],['in',tch,rt,[X+2,250,147],at[0],16]);ids.forEach((_,j)=>{if(j!=4&&j!=9)S[j].t=tch+.15});push(0,{t:rt-.36,t1:rt+.26,k:'clip',n:'Catch',t0:rt-.92,from:.56,to:1.18,p:pos[0][0],flip:pos[0][0][0]>X?0:0});S[0].t=rt+.26;since=rt;mark[0]=.9;say.push([0,'The ball is up...'])}
// from where the last play left them: the ball is taken out of the net and thrown in, or thrown ahead by the man who has it, and everybody goes to his place
if(o.bring){const h=holder(0),G=o.bring,to=(j,p,v)=>{const s=S[j],d=hyp(p[0]-s.p[0],p[1]-s.p[1]);return s.t+d/v};ids.forEach((id,j)=>S[j]={t:.08+(j*3%5)*.07,p:o.from[id]});
const goes=(j,p,t1,x={})=>{const s=S[j];if(hyp(p[0]-s.p[0],p[1]-s.p[1])>=9)push(j,{t:s.t,t1:Math.max(t1,s.t+.2),k:'go',from:s.p,to:p,v:1.6,fast:1,...x});S[j]={t:Math.max(t1,s.t),p}};
const throwTo=(j,t,M)=>{const A=S[j].p;t=Math.max(t,to(h,M,200)+.36-flyT(A,M));const f=flyT(A,M);goes(h,M,t+f-.36);pass(j,h,t,A,M,hyp(A[0]-M[0],A[1]-M[1])>120?'Overhead pass':'Chest pass');S[j].t=t+.42;S[h].t=t+f+.26;since=t+f;return t};
if(G.id==at[h]){S[h].t=.05;lit.push([0,[at[h]]])}
else if(G.id){const j=ids.indexOf(G.id),p=S[h].p,q0=pos[0][h],d=hyp(q0[0]-p[0],q0[1]-p[1])||1,l=Math.min(d,150),A=S[j].p;let M=[p[0]+(q0[0]-p[0])/d*l,p[1]+(q0[1]-p[1])/d*l];if(hyp(M[0]-A[0],M[1]-A[1])<70)M=[A[0]+80,M[1]<250?Math.min(M[1],A[1]-40):Math.max(M[1],A[1]+40)];S[j].t=.4;const t=throwTo(j,.95,M);ball.push(['two',0,t,G.id]);lit.push([0,[G.id]],[t+.1,[at[h]]])}
else{const near=(j)=>hyp(S[j].p[0]+840,S[j].p[1]-262)-(j>2?60:0);let j=[0,1,2,3,4].filter((x)=>x!=h).sort((a,b)=>near(a)-near(b))[0];const B=[-836,258],O=[-906,292],t1=Math.max(.7,to(j,B,200)),t2=t1+.7;goes(j,B,t1);S[j].t=t1+.16;goes(j,O,t2,{hold:1});ball.push(['net',Math.min(-.4,G.hit),t1-.1,[FAR,250,121]],['in',t1-.1,t1+.12,[-822,252,8],at[j],0]);S[j].t=t2+.1;const M=[-778,212],t=throwTo(j,t2+.55,M);ball.push(['two',t1+.12,t,at[j]]);lit.push([0,[at[j]]],[t+.1,[at[h]]]);say.push([t1,name(at[j])+' takes it out of the net.'])}
let tb=to(h,pos[0][h],BR2===true?230:205);ids.forEach((_,j)=>{if(j!=h)tb=Math.max(tb,to(j,pos[0][j],225))});
ids.forEach((_,j)=>{const s=S[j],d=hyp(pos[0][j][0]-s.p[0],pos[0][j][1]-s.p[1]);goes(j,pos[0][j],j==h?tb:Math.min(tb,s.t+Math.max(d/225,(tb-s.t)*(.86+(j*7%5)*.03))),j==h?{ball:1}:{})});
if(tb-since>1.4)say.push([since+.1,name(at[h])+[' brings it up.',' walks it up.',' pushes it ahead.'][Math.round(tb*10)%3]]);mark[0]=tb}
let hs=holder(0);
for(let i=1;i<=cut;i++){const flow=R.fin=='pull'&&i==cut&&holder(i-1)==sh0&&holder(i)==sh0,P=pos[i],sc=scr.find((x)=>x[0]==i),was=scr.find((x)=>x[0]==i-1),h0=holder(i-1),h1=holder(i),sw=h0!=h1,hand=R.hand==i,way=[],pre=ids.map(()=>0),post=ids.map(()=>0);
if(sc){pre[sc[1]]=.2;pre[sc[2]+5]=.45;post[sc[1]]=1.2;post[sc[2]+5]=1.1}if(trade&&i==cut&&R.fin=='pull')pre[guards(i,sh0)]=.5;if(sw&&hand)pre[h0]=.3,post[h0]=.5;else if(sw){pre[h0]=.4;post[h0]=.42;pre[h1]=.1;post[h1]=.6}
// the man with the ball goes round the screen
if(was&&was[2]==h0&&!was[3]){const s=pos[i-1][was[1]],up=P[h0][1]>=s[1]?1:-1,c=mark[i-1]+.55;way[h0]=[[c,s[0]-60,s[1]+up*20],[c+.48,s[0]+2,s[1]+up*36]]}
let t=mark[i-1]+.5;ids.forEach((_,j)=>{let d=hyp(P[j][0]-S[j].p[0],P[j][1]-S[j].p[1]);if(way[j]){const g=way[j][1];t=Math.max(t,g[0]+hyp(P[j][0]-g[1],P[j][1]-g[2])/vel(j,i)+pre[j],g[0]+.3+pre[j])}if(d<9||flow&&j!=sh0)return;t=Math.max(t,S[j].t+pre[j]+d/vel(j,i))});
if(flow)t+=.12;if(sw)t=Math.max(t,S[h0].t+(hand?.3:.42));if(K[i-1][3])say.push([i==1&&!q.tip?(o.bring?Math.max(0,mark[0]-.7):0):mark[i-1]+(was?.35:.1),K[i-1][3]]);mark[i]=t;
ids.forEach((_,j)=>{const a=S[j].t,b=t-pre[j],p=S[j].p,to=P[j],d=hyp(to[0]-p[0],to[1]-p[1]);if(d>=9||way[j]){const need=d/vel(j,i),lead=j>4?.1:0,go=j==h0?b-a:Math.max(flow?need*.85:-9,Math.min(b-a-lead,Math.max(need,(b-a)*(R.brk?.97:.72))));if(flow&&j==h0){const w=way[j]?.at(-1)||[a,...p],l=hyp(to[0]-w[1],to[1]-w[2]);if(l>50&&b-.3>w[0]+.12)(way[j]??=[]).push([b-.3,to[0]-(to[0]-w[1])/l*BRAKE,to[1]-(to[1]-w[2])/l*BRAKE])}push(j,{t:a+lead,t1:a+lead+go,k:'go',from:p,to,way:way[j],ball:j==h0&&(j!=q.oob||i>1),v:VV});S[j].p=to}S[j].t=t+post[j]});
if(sc&&sc[3]){const m=sc[1],X=P[m][0],c=t+.1;push(m,{t:c-.74,t1:c+.4,k:'clip',n:'Screen',t0:c-1,from:.26,to:1.4,dx:X+147,D:P[m][1]});S[m].t=c+.4;ring.push([t-.4,c+.4,at[m]])}else if(sc){const [,m,v]=sc,X=P[m][0],c=t+.55;push(m,{t:c-.74,t1:c+.66,k:'clip',n:'Screen',t0:c-1,from:.26,to:1.66,dx:X+147,D:P[m][1]});push(v+5,{t:c-1,t1:c+.52,k:'clip',n:'Screen',part:'foe2',t0:c-1,from:.02,to:1.5,dx:X+147,D:P[m][1]+4});S[v+5].p=[X-46,P[m][1]+4];ring.push([t,c+.45,at[m]])}
if(sw){keep(h0,since,t);let f=.16;if(hand){ball.push(['pass',t,t+f,at[h0],at[h1],0]);S[h1].t=t;since=t+f}else f=pass(h0,h1,t,S[h0].p,S[h1].p);since=t+f;if(!hand)S[h1].t=t+f+.26}
lit.push([mark[i-1]-(i==1&&!o.bring?1:0),[at[h0],...(was?[at[was[1]]]:[]),...(R.cx?[at[sh0]]:sc?[at[sc[1]]]:[])]]);if(sw)lit.push([since-.12,[at[h1]]])}
// ---- the finish
const E=mark[cut],h=holder(cut),sh=sh0,Q=pos[last],RIMX=[0,250,121],ev=[];let T,hit,next=K[cut][3],cam1=-100;
const goTo=(j,to,b,o={})=>{const a=S[j].t,d=hyp(to[0]-S[j].p[0],to[1]-S[j].p[1]);if(d>=9)push(j,{t:a,t1:Math.min(b,Math.max(a+d/(o.v||150),a+(b-a)*(o.slow||.7))),k:'go',from:S[j].p,to,ball:o.ball,fast:o.fast,v:VV});S[j]={t:b,p:to}};
const clip=(j,n,t0,from,to,o={})=>{push(j,{t:t0+from,t1:t0+to,k:'clip',n,t0,from,to,...o});S[j].t=t0+to;const m=o.v||PX(n,o.part);S[j].p=[key(m.px,to)+(o.dx||0),Array.isArray(o.D)?o.D[o.D.length-1][1]:o.D??S[j].p[1]]};
// he stands still and then bursts, to be there just at b
const burst=(j,to,b,v,o={})=>{const s=S[j],d=hyp(to[0]-s.p[0],to[1]-s.p[1]);push(j,{t:Math.max(s.t,b-d/v),t1:b,k:'go',from:s.p,to,fast:1,v:1.6,...o});S[j]={t:b,p:to}};
// the dribble before the last two steps: down and up again, then both hands, then one
const gather=(C,j,dx,xf,D,two,one,end)=>{const id=at[j],f=[xf+dx,D,BR];ball.push(['two',C+.02,C+.06,id],['pass',C+.06,C+.244,id,f,0],['pass',C+.244,C+.46,f,id,0],['two',C+.46,C+two,id],...(two<one?[['h0',C+two,C+one,id]]:[]));if(end)end()};
const toC=(j,a,b)=>{if(b-a<.75){ball.push(['two',a,b,at[j]]);return}const first=a<=.01&&!o.from&&!R.post,t0=first?0:a+.34;if(!first)ball.push(['two',a,t0,at[j]]);push(j,{t:t0,t1:b,k:'dr',first,post:R.post});ball.push(['bt',t0,b,at[j]])};
if(next)say.push([E+.1,next]);
let got=null,out=1.25;
const MISS=['Off the rim!','No good!','In and out!','Short!','Too long!'];
const missed=(c)=>{ev.push([c,{clank:'b',s:q.s,by:at[sh],pts:0,log:'Misses',w:q.w.split(',')[0]}]);say.push([c,q.miss||o.miss||MISS[(Math.round(c*10)+sh)%5],0,1]);const free=(j)=>S[j].t<c-.45&&j!=sh,ok=(j,x,D,t)=>S[j].t+hyp(x-S[j].p[0],D-S[j].p[1])/215<t+.12;
if(q.orb!=null){const P2=PX('Putback dunk'),T2=PX('Tip-in'),tall=(j)=>WHO[at[j]][1],xt=key(T2.px,.05),tt=c-.6,xp=key(P2.px,.02),tp=c-.58,js=(q.orbBy!=null?[q.orbBy]:[0,1,2,3,4]).filter(free),a=js.filter((j)=>tall(j)>(q.orbBy!=null&&q.orb==1?74:76)&&tall(j)<80&&ok(j,xp,mix(S[j].p[1],250,.5),tp)).sort((x,y)=>hyp(S[x].p[0]-xp,S[x].p[1]-250)-hyp(S[y].p[0]-xp,S[y].p[1]-250))[0],b=js.filter((j)=>tall(j)>(q.orbBy!=null?70:79)&&ok(j,xt,mix(S[j].p[1],250,.6),tt)).sort((x,y)=>hyp(S[x].p[0]-xt,S[x].p[1]-250)-hyp(S[y].p[0]-xt,S[y].p[1]-250))[0],j=q.orb==1&&a!=null?a:b??a;
if(j!=null){const dk=j===a&&(q.orb==1||b==null),M=dk?P2:T2,n=M.n,t0=dk?tp:tt,fr=dk?.02:.05,x0=key(M.px,fr),D0=mix(S[j].p[1],250,dk?.5:.6);goTo(j,[x0,D0],t0+fr,{v:215,slow:.8,fast:1});clip(j,n,t0,fr,2.2,{dx:0,D:[[t0+fr,D0],[t0+1.05,250+(dk?0:(D0>250?8:-8))],[t0+5,250+(dk?0:(D0>250?8:-8))]]});const id=at[j];
if(dk){hit=t0+M.hit;ball.push(['in',c,t0+1.14,[-10,250,129],id,20],['two',t0+1.14,t0+1.24,id],['h0',t0+1.24,hit,id]);R.slowAt=[t0+1.02,hit+.1,.45]}else{const m=t0+1.14;hit=t0+1.4;ball.push(['in',c,m,[-10,250,129],[-17,250,146],12],['in',m,hit,[-17,250,146],RIMX,8])}
ball.push(['net',hit,99,RIMX]);lit.push([c-.1,[id]]);ev.push([hit,{s:q.s,by:id,pts:q.orbPts||2,t:dk?'SLAM':undefined,log:dk?'Putback dunk':'Tip-in',w:'Off '+name(at[sh])+'’s miss'}]);say.push([hit,dk?name(id)+' puts it back! Oh my!':name(id)+' tips it in!',1]);out=dk?1.7:1.3;return}}
const M=PX('Rebound'),t0=c-.68,F=(j)=>{const x=cl(S[j].p[0]+100,-34,8);return{x,X:key(M.px,.1)+x,D:mix(S[j].p[1],250,.55)}},js=(q.getBy!=null?[q.getBy+5]:[5,6,7,8,9].filter((j)=>S[j].t<c-.4&&j!=sh+5)).map((j)=>({j,...F(j)})).map((q)=>({...q,c:(S[q.j].t+hyp(q.X-S[q.j].p[0],q.D-S[q.j].p[1])/200)-(t0+.1)-(q.j>7?.25:0)})).sort((a,b)=>a.c-b.c),w=js[0],id=df[w.j-5],late=Math.max(0,w.c);
goTo(w.j,[w.X,w.D],t0+.1+late,{v:200,slow:.8,fast:1});clip(w.j,'Rebound',t0+late,.1,1.9,{dx:w.x,D:[[t0+.1,w.D],[c+.4+late,mix(w.D,250,.4)],[c+9,mix(w.D,250,.4)]]});ball.push(['in',c,c+.5+late,[-10,250,129],id,18+late*30],['two',c+.5+late,99,id]);lit.push([c-.1,[id]]);say.push([c+.55+late,name(id)+[' with the rebound.',' takes it off the rim.',' clears the glass.'][w.j%3]]);got=id;out=1.35+late};
const score=(t)=>({s:q.s,by:at[sh],pts:q.pts,log:q.log,w:q.w}),done=(t,o={})=>{ev.push([t,{...score(),...o}]);say.push([t,q.big,1])};
if(R.fin=='jump'||R.fin=='pull'){let rel,p;const J=PX('Jump shot');if(R.fin=='jump'){const A=S[h].p,B=pos[R.far?last:Math.min(last,cut+1)][sh],t=Math.max(E+.25,S[sh].t+hyp(B[0]-S[sh].p[0],B[1]-S[sh].p[1])/(135*VV)-.05,S[h].t+.42);goTo(sh,B,t-.02,{v:135*VV});keep(h,since,t);const f=pass(h,sh,t,A,B);const g=t+f;rel=g+.8;p=B;S[h].t=t+.42;ball.push(['two',g,rel,at[sh]]);lit.push([t-.1,[at[h],at[sh]]],[g,[at[sh]]]);S[sh].t=g+.26;say.push([t+.02,K[cut+1]?.[3]||(q.w.includes('extra')?'One more... ':'Out to ')+name(at[sh])+'!'])}
else{const one=holder(cut-1)==sh&&S[sh].t<=E+.01,g=one?E:E+.04;p=S[sh].p;rel=one?E+.42:g+.72;keep(h,since,g+.02,0,one?.1:.3);ball.push(['two',g+.02,rel,at[sh]]);S[sh].t=g+(one?0:.05);R.dip=one;lit.push([E,[at[sh]]])}
const f=.78+hyp(p[0],p[1]-250)/620,j=rel-.62;hit=rel+f;push(sh,{t:j+(R.dip?.2:.06),t1:j+1.5,k:'shot',t0:j,p,from:R.dip?.2:.06});S[sh]={t:j+1.55,p};ball.push(['shot',rel,hit,at[sh],q.pts?RIMX:[-10,250,129],64]);
const L0=hyp(p[0],p[1]-250)||1,ux=Math.abs(p[0])/L0,g=guards(last,sh),C=PX('Contest'),x1=p[0]+62*Math.max(.8,ux),d1=p[1]+(250-p[1])/L0*52*Math.min(1,1.25*(1-ux*ux));if(!R.open||trade&&g!=sh+5){const a=S[g],x0=key(C.px,.05)+x1+105,to=[x0,mix(a.p[1],d1,.6)],t0=rel-1.12+cl(a.t+hyp(to[0]-a.p[0],to[1]-a.p[1])/165-(rel-1.07),0,.4),b=t0+.05;goTo(g,to,b,{v:150,slow:.9});clip(g,'Contest',t0,.05,2.2,{dx:x1+105,D:[[b,to[1]],[b+.8,d1],[b+3,d1]]});S[g].p=[x1,d1]}
const jn=JOY3(at[sh]),M=PX(jn);if(q.pts){push(sh,{t:hit-.06,t1:hit-.06+M.T-.5,k:'clip',n:jn,t0:hit-.56,from:.5,to:M.T,p,still:1});S[sh].t=hit+2.4;ball.push(['net',hit,99,RIMX]);done(hit)}else{const A=PX('After a miss');push(sh,{t:hit-.05,t1:hit+1.7,k:'clip',n:'After a miss',t0:hit-.7,from:.65,to:2.4,p,still:1});S[sh].t=hit+1.7;missed(hit)}cam1=-112}
if(R.fin=='lob'){const back0=S[h].p[0]>0,A=PX('Alley-oop'),x0=key(A.px,.02),D1=mix(S[sh].p[1],250,.5),s=S[sh],C=Math.max(E+.3,s.t+hyp(x0-s.p[0],D1-s.p[1])/165);goTo(sh,[x0,D1],C+.02,{v:165});clip(sh,'Alley-oop',C,.02,2.2,{dx:0,D:[[C+.02,D1],[C+1.1,250],[C+4,250]]});S[sh].p=[key(A.px,2.2),250];const rel=C+.44,up=C+1.14;hit=C+1.36;keep(h,since,rel);push(h,{t:C+.04,t1:rel+.7,k:'clip',n:'Lob pass',t0:C,from:.04,to:1.14,p:S[h].p,flip:back0});S[h].t=rel+.7;ball.push(['pass',rel,up,at[h],at[sh],44],['two',up,C+1.24,at[sh]],['h0',C+1.24,hit,at[sh]],['net',hit,99,RIMX]);lit.push([E,[at[h],at[sh]]],[rel,[at[sh]]]);done(hit,{t:'SLAM'});out=1.7;say.push([rel,name(at[h])+' throws it up...']);R.slowAt=[up-.1,hit+.1,.45];const jn=HASH(at[sh],4)%3?'Thanks for the pass':JOYD(at[sh]),M=PX(jn),x=S[sh].p[0];push(sh,{t:C+2.2,t1:C+4.2,k:'clip',n:jn,t0:C+1.5,from:.7,to:2.8,dx:x-key(M.px,.7),D:250});S[sh].t=C+4.2;
// his man was up at the ball and turns too late
const G=guards(last,sh),g=S[G];goTo(G,[g.p[1]>220?-116:-86,g.p[1]*.4+250*.6+18],Math.max(g.t+.6,C+1.2),{v:140,slow:1});cam1=-98}
if(R.fin=='power'){const M=PX('Two-hand power dunk'),B=[key(M.px,0),250],t=Math.max(E+.45,S[h].t+.4,S[sh].t+hyp(B[0]-S[sh].p[0],B[1]-S[sh].p[1])/110);goTo(sh,B,t-.05,{v:110});keep(h,since,t);const f=pass(h,sh,t,S[h].p,B,'Overhead pass'),g=t+f,C=g+.42;S[h].t=t+.42;S[sh].t=g+.26;ball.push(['two',g,C+1.2,at[sh]],['net',C+1.2,99,RIMX]);hit=C+1.2;push(sh,{t:C,t1:C+2.4,k:'clip',n:'Two-hand power dunk',t0:C,from:0,to:2.4,dx:0,D:250});S[sh]={t:C+2.4,p:[-40,250]};lit.push([t-.1,[at[h],at[sh]]],[g,[at[sh]]]);done(hit,{t:'SLAM'});R.slowAt=[C+1.02,hit+.1,.5];say.push([t+.02,'In to '+name(at[sh])+'...']);
goTo(R.screens?5:sh+5,[-52,218],t+.3,{v:100});cam1=-96}
// the same floater when nobody gets to it
if(R.fin=='floater'&&q.blk==null){const F=PX('Floater'),C=Math.max(E-.02,S[h].t-.02),x=S[h].p[0],dx=x-key(F.px,.02),D0=S[h].p[1],D1=mix(D0,250,.45),rel=C+1.0,g=S[sh+5];hit=rel+.62;keep(h,since,C+.02);gather(C,sh,dx,-158,mix(D0,D1,.25),.86,1.0);ball.push(['shot',rel,hit,at[sh],q.pts?RIMX:[-10,250,129],26]);push(sh,{t:C+.02,t1:C+2.4,k:'clip',n:'Floater',t0:C,from:.02,to:2.4,dx,D:[[C+.02,D0],[C+1.3,D1],[C+5,D1]]});S[sh]={t:C+2.4,p:[-80+dx,D1]};
burst(sh+5,[-86+dx,D1+(D0>250?-44:44)],Math.max(g.t+.5,rel+.1),140);if(q.pts){ball.push(['net',hit,99,RIMX]);done(hit)}else missed(hit);cam1=-112}
if(R.fin=='floater'&&q.blk!=null){const F=PX('Floater'),b=q.blk+5,C=Math.max(E-.02,S[h].t-.02,S[b].t+hyp(S[h].p[0]+165-S[b].p[0],S[h].p[1]*.55+112-S[b].p[1])/135),x=S[h].p[0],dx=x-key(F.px,.02),D0=S[h].p[1],D1=mix(D0,250,.45),rel=C+1.0,tch=rel+.06;keep(h,since,C+.02);ball.push(['two',C+.02,C+.06,at[h]],['pass',C+.06,C+.244,at[h],[-158+dx,mix(D0,D1,.25),BR],0],['pass',C+.244,C+.46,[-158+dx,mix(D0,D1,.25),BR],at[h],0],['two',C+.46,C+.86,at[h]],['h0',C+.86,rel,at[h]]);push(sh,{t:C+.02,t1:C+2.4,k:'clip',n:'Floater',t0:C,from:.02,to:2.4,dx,D:[[C+.02,D0],[C+1.3,D1],[C+5,D1]]});S[sh]={t:C+2.4,p:[-80+dx,D1]};
const B=PX('Block'),bx=key(F.px,1.03)+dx+41,t0=tch-1.02,to=[bx-1,D1-3];goTo(b,to,t0+.02,{v:130,slow:1});clip(b,'Block',t0,.02,2.3,{dx:bx+43,D:D1-3});S[b].p=[bx+5,D1-3];const r=q.reb+5,rt=tch+.72,rp=R.rp?[R.rp[0],side(sd=='b'?500-R.rp[1]:R.rp[1])]:[-120,150];got=df[q.reb];out=1.4;ball.push(['pass',rel,tch,at[h],[bx-27,D1-1,112],0],['in',tch,rt,[bx-27,D1-1,112],df[q.reb],20],['two',rt,99,df[q.reb]]);
goTo(r,rp,rt-.4,{v:150,slow:1});push(r,{t:rt-.36,t1:rt+.5,k:'clip',n:'Catch',t0:rt-.92,from:.56,to:1.42,p:rp});S[r].t=rt+.5;hit=tch;done(hit,{t:'BLOCK',c:'#fff',hot:df[q.blk],reb:df[q.reb],pts:0});R.slowAt=[rel-.12,tch+.12,.4];lit.push([C,[at[sh],df[q.blk]]],[rt-.1,[df[q.reb]]]);cam1=-118}
if(R.fin=='cut'||R.fin=='solo'){const mv=q.mv||R.mv,n=PX(mv).hit?DUNKS(at[sh]):mv,M=PX(n),dunk=!!M.hit,two=M.ball.find((b)=>b[0]=='two')[2],end=dunk?M.hit:1.07,solo=R.fin=='solo',fr=solo?.02:.2,x0=key(M.px,fr),s=S[sh],D0=R.d0??mix(s.p[1],250,.5),D1=dunk?250:250+(D0>250?13:-13),A=S[h].p,B=[key(M.px,.44),mix(D0,D1,.25)],f=flyT(A,B,560),d=hyp(x0-s.p[0],D0-s.p[1]);let C;
if(solo){C=Math.max(E+.05,s.t+d/(118*VV))-fr;goTo(sh,[x0,D0],C+fr,{v:118*VV,slow:1,ball:1});toC(sh,since,C+.02);gather(C,sh,0,key(M.px,.244)+8,mix(D0,D1,.2),two,end)}
else{C=Math.max(E+.3-fr+d/165,s.t+d/165-fr,Math.max(E+.3,S[h].t+.42)+f-.44);burst(sh,[x0,D0],C+fr,165);const rel=C+.44-f;keep(h,since,rel);pass(h,sh,rel,A,B,null,1);S[h].t=rel+.42;ball.push(['two',C+.44,C+two,at[sh]]);if(two<end)ball.push(['h0',C+two,C+end,at[sh]]);lit.push([rel-.3,[at[h],at[sh]]],[C+.44,[at[sh]]]);say.push([rel,K[cut+1]?.[3]||name(at[h])+' finds him!'])}
clip(sh,n,C,fr,M.T-.05,{dx:0,D:[[C+fr,D0],[C+end-.05,D1],[C+4,D1]]});S[sh].p[1]=D1;hit=C+(dunk?end:1.38);if(!dunk)ball.push(['shot',C+end,hit,at[sh],RIMX,12]);ball.push(['net',hit,99,RIMX]);done(hit,dunk?{t:'SLAM'}:{});if(dunk){out=1.7;R.slowAt=[hit-.32,hit+.1,.45];const jn=JOYD(at[sh]),A2=PX(jn),x=S[sh].p[0],z=S[sh].t;push(sh,{t:z,t1:z+2.1,k:'clip',n:jn,t0:z-.7,from:.7,to:2.8,dx:x-key(A2.px,.7),D:250});S[sh].t=z+2.1}
// his man is a step behind all the way
const g=S[sh+5];burst(sh+5,[D0>250?-114:-88,D0>250?D1+34:D1-34],Math.max(g.t+.5,hit-.1),165);cam1=-98}
if(R.fin=='step'){const M=PX('Step-back'),dx=R.to[0]+196,D=side(sd=='b'?500-R.to[1]:R.to[1]),x0=key(M.px,0)+dx,s=S[sh],C=Math.max(E+.9,s.t+hyp(x0-s.p[0],D-s.p[1])/60);goTo(sh,[x0,D],C,{v:60,slow:1,ball:1});toC(sh,since,C);clip(sh,'Step-back',C,0,3.4,{dx,D});S[sh].p=[R.to[0],D];const rel=C+2.34,f=.75+hyp(R.to[0],D-250)/620;hit=rel+f;ball.push(['bt',C,C+1.5,at[sh]],['two',C+1.5,rel,at[sh]],['shot',rel,hit,at[sh],q.pts?RIMX:[-10,250,129],62]);if(q.pts)ball.push(['net',hit,99,RIMX]);const g=sh+5,F=M.foe;goTo(g,[key(F.px,0)+dx,D-3],C,{v:120,slow:1});clip(g,'Step-back',C,0,3.4,{part:'foe',dx,D:D-3});say.push([C+1.3,K[2][3]],[C+1.75,'Steps back...']);if(q.pts)done(hit);else{const c=hit;missed(c)}cam1=-120}
if(R.fin=='hook'){const M=PX('Hook'),s=S[sh],dx=s.p[0]+92+4,D=s.p[1],C=Math.max(E+.4,s.t+.1),rel=C+1.12,g=sh+5;hit=C+1.66;goTo(sh,[-92+dx,D],C,{v:60,slow:1,ball:1});toC(sh,since,C-.16);ball.push(['two',C-.16,C+.48,at[sh]],['h0',C+.48,rel,at[sh]],['shot',rel,hit,at[sh],q.pts?RIMX:[-10,250,129],26]);if(q.pts)ball.push(['net',hit,99,RIMX]);clip(sh,'Hook',C,0,2.5,{dx,D:[[C,D],[C+1.2,mix(D,250,.3)],[C+4,mix(D,250,.3)]]});S[sh].p[1]=mix(D,250,.3);const CT=PX('Contest'),t0=rel-1.26,xg=S[sh].p[0]+44;goTo(g,[key(CT.px,.7)+xg+105,mix(D,250,.3)-8],t0+.7,{v:110,slow:1});clip(g,'Contest',t0,.7,2.3,{dx:xg+105,D:mix(D,250,.3)-8});if(q.pts)done(hit);R.slowAt=null;if(!q.pts){const c=hit;missed(c)}cam1=-96}
if(R.fin=='drive'){const F=PX('Block','foe'),dx=26,x0=key(F.px,.02)+dx,s=S[sh],D0=mix(s.p[1],250,.45),D1=268,C=Math.max(E+.5,s.t+hyp(x0-s.p[0],D0-s.p[1])/150),tch=C+1.02,b=q.blk+5;goTo(sh,[x0,D0],C+.02,{v:150,slow:1,ball:1});toC(sh,since,C+.02);gather(C,sh,dx,-180,mix(D0,D1,.3),.9,1.02);clip(sh,'Block',C,.02,2.4,{part:'foe',dx,D:[[C+.02,D0],[C+1,D1],[C+5,D1]]});S[sh].p[1]=D1;const bd=D1-6;goTo(b,[-44+dx,bd],C+.1,{v:130,slow:1});clip(b,'Block',C,.1,2.3,{dx,D:bd});say.push([C-.3,K[2][3]],[C+.35,K[3][3]]);swat(tch,[-80+dx,bd,112],b,sh)}
if(R.fin=='chase'){const M=PX('Chase-down block'),F=M.foe,s=S[sh],x0=key(F.px,.02),D0=mix(s.p[1],250,.4),D1=258,C=Math.max(E+.05,s.t+hyp(x0-s.p[0],D0-s.p[1])/(118*VV)),tch=C+1.52,b=q.blk+5;goTo(sh,[x0,D0],C+.02,{v:118*VV,slow:1,ball:1});toC(sh,since,C+.02);const id=at[sh],f1=[-206,mix(D0,D1,.15),BR],f2=[-138,mix(D0,D1,.5),BR];ball.push(['h0',C+.02,C+.05,id],['pass',C+.05,C+.22,id,f1,0],['pass',C+.22,C+.4,f1,id,0],['h0',C+.4,C+.44,id],['pass',C+.44,C+.62,id,f2,0],['pass',C+.62,C+.84,f2,id,0],['two',C+.84,C+1.28,id],['h0',C+1.28,C+1.45,id],['pass',C+1.45,tch,id,[6,D1-4,139],2]);clip(sh,'Chase-down block',C,.02,2.5,{part:'foe',dx:0,D:[[C+.02,D0],[C+1.3,D1],[C+5,D1]]});const g=S[b],bx=key(M.px,.02),bd=D1-15;goTo(b,[bx,mix(D0,bd,.4)],C+.02,{v:240,slow:1,fast:1});clip(b,'Chase-down block',C,.02,2.5,{dx:0,D:[[C+.02,mix(D0,bd,.4)],[C+1.4,bd],[C+5,bd]]});say.push([C+.1,K[2][3]]);swat(tch,[6,D1-4,139],b,sh);cam1=-100}
// a shot is hit away and somebody of the other team picks it up
function swat(tch,p,b,sh){const r=q.reb+5,rt=tch+.74,rp=R.rp?[R.rp[0],side(sd=='b'?500-R.rp[1]:R.rp[1])]:[-112,168];got=df[q.reb];out=1.5;ball.push(['in',tch,rt,p,df[q.reb],20],['two',rt,99,df[q.reb]]);goTo(r,rp,rt-.4,{v:150*VV,slow:1});push(r,{t:rt-.36,t1:rt+.5,k:'clip',n:'Catch',t0:rt-.92,from:.56,to:1.42,p:rp});S[r].t=rt+.5;hit=tch;done(hit,{t:'BLOCK',hot:df[q.blk],reb:df[q.reb],pts:0});R.slowAt=[tch-.16,tch+.12,.4];lit.push([tch-.7,[at[sh],df[q.blk]]],[rt-.1,[df[q.reb]]])}
if(R.fin=='pick'){const g=q.stl+5,to=pos[last][q.to],A=S[h].p,p=mix(A[0],to[0],.62),d=mix(A[1],to[1],.62),t=Math.max(E+.9,S[g].t+.9,S[h].t+.5);goTo(q.to,to,t,{v:60});keep(h,since,t);const f=pass(h,q.to,t,A,[p,d],'Chest pass',1);ball[ball.length-1][4]=df[q.stl];hit=t+f;S[h].t=t+.42;burst(g,[p+5,d],hit-.34,165);push(g,{t:hit-.36,t1:hit+.3,k:'clip',n:'Catch',t0:hit-.92,from:.56,to:1.22,p:[p+5,d],flip:1});S[g].t=hit+.3;ball.push(['two',hit,99,df[q.stl]]);take(q.stl);say.push([t,'He throws it...'])}
if(R.fin=='strip'){const M=PX('Steal'),g=q.stl+5,s=S[sh],D=s.p[1],t=Math.max(E+1.1,s.t+.8,S[g].t+hyp(S[g].p[0]-s.p[0]+90,S[g].p[1]-D)/140+.7),V=mirror(meets(M),0),bx=s.p[0]-18,dx=bx-16-(-key(M.px,.77)),t0=t-.77;goTo(sh,[s.p[0]+5,D],t+.3,{v:16,ball:1,slow:1});toC(sh,since,t);goTo(g,[key(V.px,.1)+dx,D+9],t0+.1,{v:140,slow:.9});clip(g,'Steal',t0,.1,1.9,{v:V,dx,D:D+9});const x=136+dx;ball.push(['in',t,t+.25,at[sh],[x,D+9,BR],7],['in',t+.25,t+.43,[x,D+9,BR],df[q.stl],0],['two',t+.43,99,df[q.stl]]);hit=t;take(q.stl);say.push([E+.4,K[cut][3]]);}
function take(j){done(hit,{t:'BLOCK',word:'STEAL',by:df[j],hot:df[j],pts:0,stl:1});R.slowAt=[hit-.1,hit+.2,.5];lit.push([hit-.3,[df[j]]])}
if(R.fin=='ft'){const M=PX('Free throw'),C=o.from?.5:.7,id=at[sh],p=pos[0][sh]=[key(M.px,0),250],fl=[-134,254,BR],rel=C+1.67;S[sh].p=p;push(sh,{t:C,t1:C+3,k:'clip',n:'Free throw',t0:C,from:0,to:3,dx:0,D:250});S[sh].t=C+3;hit=C+2.5;ball.push(['two',0,C+.12,id],['pass',C+.12,C+.34,id,fl,0],['pass',C+.34,C+.6,fl,id,0],['two',C+.6,rel,id],['shot',rel,hit,id,q.pts?RIMX:[-10,250,129],56]);if(q.pts)ball.push(['net',hit,o.from?99:hit+.62,RIMX]);const again=!o.from&&!!q.next;if(again&&!q.pts)ball.push(['in',hit,hit+.62,[-10,250,129],[-6,250,8],10]);if(!o.from&&(q.pts||again))ball.push(['in',hit+.62,hit+1.36,[-6,250,8],id,40],['two',hit+1.36,99,id]);say.push([0,K[0][3]]);if(q.pts)done(hit);else if(again){ev.push([hit,{clank:'b',s:q.s,by:id,pts:0,log:'Misses',w:''}]);say.push([hit,q.big,0,1])}else{o.miss=q.big;const c=hit;missed(c)}lit.push([-1,[id]]);cam1=-100}
T=hit+(q.dunk?2.6:2.3)+(got&&!q.pts&&q.blk==null?.5:0);
if(R.fin!='ft'){// the ball is through or somebody has it: the floor turns round. Those who lost it run back, the others go up with it, and after a basket the nearest big man of theirs fetches the ball
const from=ids.map((_,j)=>Math.max(S[j].t,...acts[j].filter((a)=>a.k!='dr').map((a)=>a.t1))),fetch=got||!q.pts&&q.orb==null?-1:[5,6,7,8,9].filter((j)=>from[j]<hit+.6).sort((a,b)=>hyp(S[a].p[0],S[a].p[1]-262)-(a>7?70:0)-hyp(S[b].p[0],S[b].p[1]-262)+(b>7?70:0))[0]??-1;
ids.forEach((id,j)=>{const s=S[j],a=Math.max(from[j]+.02,hit+.14+(j*3%5)*.07);if(a>hit+1.3||id===got)return;const G=[-20,264],d=hyp(G[0]-s.p[0],G[1]-s.p[1]);if(j==fetch){const t1=a+Math.max(.4,d/125);if(d>14)push(j,{t:a,t1,k:'go',from:s.p,to:G,v:1,aft:1});push(j,{t:d>14?t1:a,t1:T+1,k:'rest'});return}
const v=(j<5?124:got?118:88)+rnd(j+60)*10,x=Math.max(-858+(j%5)*9,s.p[0]-(T+1-a)*v);push(j,s.p[0]-x<30?{t:a,t1:T+1,k:'rest'}:{t:a,t1:T+1,k:'go',from:s.p,to:[x,j<5?mix(s.p[1],250,.12):cl(250+(s.p[1]-250)*1.12,40,440)],v:1,aft:1})})}
// ---- and now the men
const RAMP=.42,soft=(u)=>{const v=1/(1-RAMP);return u<=0?0:u>=1?1:u<RAMP?v*u*u/2/RAMP:u>1-RAMP?1-v*(1-u)*(1-u)/2/RAMP:v*(u-RAMP/2)};
let men={},gaps=[];const cast=()=>{men={};gaps=[];ids.forEach((id,j)=>{const m=Object.assign(new Man(id,...(o.bring?o.from[id]:pos[0][j])),o.bring?{auto:1,px0:o.from[id]}:{auto:1}),L=acts[j].filter((a)=>a.k!='dr').sort((a,b)=>a.t-b.t),D=acts[j].filter((a)=>a.k=='dr'),dr=(t)=>D.some((d)=>t>=d.t-.05&&t<d.t1),mine=j<5;
const face=(t,p)=>{const o=mine?pos[0][holder(0)]:null,b=ball.find((s)=>t<s[2])||ball[ball.length-1],w=Array.isArray(b[3])?null:ids.indexOf(b[3]),x=w==j||w==null||w<0?(mine?0:-400):near(w,t)[0],d=x-p[0];if(w==j)return .72;return (d<0?-1:1)*(mine?.42:.52)},near=(w,t)=>{let p=pos[0][w];for(const a of acts[w])if(a.t<=t)p=a.to||a.p||p;return p};
const idle=(a,b,rest)=>{if(b-a<.12)return;const p=m.px0||pos[0][j],_=gaps.push([j,a,b,p,rest]),b0=dr(a+.05)||dr(b-.05);m.wait(a,b,rest?'rest':b0?'drib':mine?'ready':R.fin=='ft'?'ready':'guard',rest?.45*(mine?1:1):face(a+.1,p),p[0],p[1])};
let t=0;for(const a of L){if(a.t-t>.12)idle(t,a.t,0);else if(!m.m.px.length)idle(0,Math.max(.14,a.t),0);const st=Math.max(a.t,t);if(a.k=='go'){const p=m.px0||a.from;a.t1=Math.max(a.t1,st+Math.max(.3,hyp(a.to[0]-p[0],a.to[1]-p[1])/(a.v>1?250:195)))}
if(a.k=='rest'){idle(st,a.t1,1);t=a.t1;continue}
if(a.k=='go'){const d=hyp(a.to[0]-a.from[0],a.to[1]-a.from[1]),p0=m.px0||a.from,w=(a.way||[]).filter((q)=>q[0]>st+.2&&q[0]<a.t1-.25),path=a.soft?[0,.09,.18,.27,.36,.5,.64,.73,.82,.91,1].map((u)=>[mix(st,a.t1,u),mix(p0[0],a.to[0],soft(u)),mix(p0[1],a.to[1],soft(u))]):[[st,...p0],...w,[a.t1,...a.to]],v=d/(a.t1-st),dx=a.to[0]-p0[0],f=face(st,a.to);
if(a.ball&&R.post&&j==sh0){m.run(path,{hands:'ball',face:-.55,lean:-.12,low:.16,cad:.36,on:.4});for(const q of m.m.h0)if(q[0]>=st)q[1]=[18,14];for(const q of m.m.h1)if(q[0]>=st)q[1]=[-8,22]}else if((a.hold||a.ball)&&!D.some((d)=>d.t<a.t1-.1&&d.t1>st+.1)){m.run(path,{hands:'own',lean:.12,face:.6});m.keys('h0',[[st+.14,[13,17]],[a.t1,[13,16]]]).keys('h1',[[st+.14,[19,17]],[a.t1,[19,16]]])}else if(a.ball){m.run(path,{hands:'ball',lean:.16,cad:v<70?.38:.31,on:v<70?.4:.32,face:Math.max(.5,Math.min(.85,.62+dx/500))});for(const q of m.m.h1)if(q[0]>=st)q[1]=[q[1][0]*.95,q[1][1]+2]}
else if(!mine&&v<98&&!a.fast&&d>14&&Math.abs(dx)>d*.45)m.slide(path,{step:cl(22/v,.22,.36),face:f});else m.run(path,v<100?{face:f,low:mine?.08:.2,lean:.06}:{face:!mine&&f*dx<0&&v<135?f:undefined,low:mine?0:.1});m.px0=a.to;t=a.t1;continue}
const M=typeof a.v=='object'?a.v:PX(a.n,a.part);let v=M,dx=a.dx,D0=a.D;if(a.k=='shot'){const J=PX('Jump shot'),y=a.p[1];m.clip(J,{t:a.t0,from:a.from??.06,to:1.62,dx:a.p[0]+164,D:y,first:0});m.px0=a.p;t=a.t0+1.62;continue}
if(a.p){D0=a.p[1];if(a.flip){v=mirror(M,-2*197)}dx=a.p[0]-key(v.px,a.from)}m.clip(v,{t:a.t0,from:a.from,to:a.to,dx,D:D0??m.D,...(a.still?{skip:['feet'],keep:1}:{keep:1})});m.px0=[key(v.px,a.to)+dx,Array.isArray(D0)?D0[D0.length-1][1]:D0??m.D];t=a.t0+a.to}
if(t<T+1)idle(t,T+1,t>hit-.2);
D.forEach((d)=>{if(d.first){m.m.dr={end:d.t1,s:[0,0,15,34],b:[]};const n=Math.max(1,Math.round(d.t1/.62)),h=d.t1/n;m.m.dr.b=[...Array.from({length:n},(_,i)=>[(i+1)*h,0,23,15,34]),[99,0,15,15,34]]}else m.dribble(d.t,d.t1,d.post?{hand:1,x:-16,f:-22}:{})});men[id]=m})};cast();
// Nobody just watches. The sheet says where a man is at each mark; what he does in between is made up here, one rule for every play.
// With no ball he cuts and comes back, drifts along the arc or crosses under the rim, and his defender goes with him; a defender whose man stands takes a step to the ball and recovers.
// He is back in his place before the play needs him, so passes, screens and shots stay as they were.
if(R.fin!='ft'&&!q.dead&&!q.quick){const was=men,trips=ids.map(()=>[]),late=hit-.05,rim='cut lob power drive chase solo'.includes(R.fin),two=(a,b,u)=>[mix(a[0],b[0],u),mix(a[1],b[1],u)],
on=(w,t)=>t<w.t0?w.a:t<w.t1?two(w.a,w.c,soft((t-w.t0)/(w.t1-w.t0))):w.t2==null||t<w.t2?w.c:two(w.c,w.a,soft((t-w.t2)/(w.t3-w.t2))),
// where a man is at t, with what is already made up for him
spot=(k,t)=>{let w=null;for(const v of trips[k])if(v.t0<=t)w=v;return w&&(w.t2==null?t<w.b+.1:t<w.t3)?on(w,t):was[ids[k]].spot(t)},
gap2=(p,r)=>hyp((p[0]-r[0])/40,(p[1]-r[1])/33),hold=(t)=>{const b=ball.filter((b)=>b[1]<=t).pop();return b?ids.indexOf(b[3]):-1},lane=(p)=>p[0]>-150&&Math.abs(p[1]-250)<78,front=(p,h)=>p[1]-h[1]>4&&p[1]-h[1]<74&&Math.abs(p[0]-h[0])<38,inside=(p,a)=>p[0]<Math.max(-14,a[0]+1)&&p[0]>-860&&p[1]>Math.min(30,a[1]-1)&&p[1]<Math.max(446,a[1]+1),
// is the way free: nobody bumped into, nobody in front of the man with the ball, the rim open for whoever goes up there. `pal` moves along with him
free=(j,w,pal,v)=>{if(!inside(w.c,w.a))return 0;let low=9;for(let t=w.t0,z=w.t3??w.t1+.7;t<=z;t+=.13){const p=on(w,t),h=hold(t);if(rim&&t>E-.4&&lane(p)&&!lane(w.a))return 0;for(let k=0;k<10;k++){if(k==j)continue;const r=k==pal?on(v,t):spot(k,t),m=gap2(p,r),m0=gap2(w.a,k==pal?v.a:r),need=k==pal?.72:1;if(m<need&&m<m0-.02)return 0;if(k==h&&front(p,r)&&!front(w.a,r))return 0;if(k!=pal)low=Math.min(low,m)}}return cl(low,1,2)},
// a defender's own place: between his man and the rim
guard=(p)=>{const dx=-p[0],dd=250-p[1],l=hyp(dx,dd)||1,g=cl(l*.3,42,58),near=cl((95-l)/40,0,1);return[mix(p[0]+dx/l*g,p[0]+40,near),mix(p[1]+dd/l*g,p[1]+(p[1]<250?30:-30),near)]},
// when the ball is his, or on its way to him
his=(j)=>ball.flatMap((s)=>s[3]===ids[j]&&s[0]!='pass'?[[s[1],s[2]]]:s[4]===ids[j]?[[s[1]-.08,s[2]]]:[]),
// what is left of a free stretch around that; `d`: his own dribble, when he moves with the ball
around=(j,g)=>{let L=[g];for(const [x,y] of his(j))L=L.flatMap((g)=>x>=g.b||y<=g.a?[g]:[{...g,b:x,end:!1},{...g,a:y}]);L=L.filter((g)=>g.b-g.a>.5);if(j<5&&!R.post)for(const d of acts[j])if(d.k=='dr'&&!d.post){const a=Math.max(g.a,d.t+.05),b=Math.min(g.b,d.t1-.08);if(b-a>.7)L.push({...g,a,b,end:!1,own:1})}return L.sort((x,y)=>x.a-y.a)},
// the time a man has to himself: from a to b; at its end he is back where he was, unless the play is done with him (end)
holes=ids.map((_,j)=>gaps.filter((g)=>g[0]==j&&!g[4]&&g[1]<late).map(([,a,b,p])=>{const end=!acts[j].some((x)=>x.k!='dr'&&x.k!='rest'&&!x.aft&&x.t>=a-.01&&x.t<hit+.3);return{a:Math.max(a,.02),b:end?late:b-.06,stop:b,p:[...p],home:[...p],end}}).flatMap((g)=>around(j,g)).filter((g)=>!(j==sh&&g.a>E-.3&&!g.own)&&!(R.post&&(j==sh||j==sh+5)))),
go=(j,w,g)=>{w.b=g.stop;trips[j].push(w);trips[j].sort((x,y)=>x.t0-y.t0);push(j,{t:w.t0,t1:w.t1,k:'go',from:w.a,to:w.c,v:1,soft:1,ball:g.own});if(w.t2!=null){push(j,{t:w.t2,t1:w.t3,k:'go',from:w.c,to:w.a,v:1,soft:1,ball:g.own});g.a=w.t3}else{g.a=w.t1;g.p=w.c}},
// the same trip for his defender, a moment later
shadow=(w,j)=>{const g=holes[j]?.find((g)=>g.a<=w.t0+.16&&g.b>=(w.t3??w.t1)+.1);if(!g||w.t2==null&&!g.end)return null;const o=guard(w.a),c=hyp(o[0]-g.p[0],o[1]-g.p[1])<30||w.t2==null?guard(w.c):[g.p[0]+w.c[0]-w.a[0],g.p[1]+w.c[1]-w.a[1]],v={g,a:g.p,c,t0:Math.max(w.t0+.07,g.a)};v.t1=v.t0+Math.max(w.t1-w.t0,hyp(c[0]-g.p[0],c[1]-g.p[1])/165);if(w.t2!=null){v.t2=Math.max(v.t1+.03,w.t2+.05);v.t3=v.t2+v.t1-v.t0;if(v.t3>g.b+.02)return null}return v};
// no room for more than a step: whichever way is open
const ROUND=[0,1,2,3,4,5,6,7].map((i)=>[Math.cos(i*.785),Math.sin(i*.785),1]);
// the man a defender has at t, and the other way round
const when=(t)=>trade&&t>mark[trade.i]+.6?last:0,dOf=(j,t)=>guards(when(t),j),mOf=(d,t)=>guarded(when(t),d);
let n=0;const r1=(i)=>Math.abs(rnd(i)),plan=(j,g,t,V,L,most,follow)=>{let best=null;L.forEach(([x,d,f],i)=>{for(const z of [1,.62,.36]){const l=most*f*z;if(l<17)continue;const T1=Math.max(g.end?.54:cl((g.b-t-.06)/2,.4,.54),l/V),w={t0:t,t1:t+T1,a:g.p,c:[g.p[0]+x*l,g.p[1]+d*l]};if(!g.end){w.t2=w.t1+Math.min(.1+r1(n+i)*.3,Math.max(.03,g.b-t-2*T1));w.t3=w.t2+T1;if(w.t3>g.b+.01)continue}
const y=dOf(j,t),v=follow&&shadow(w,y),k=v&&free(y,v,j,w)&&free(j,w,y,v)||free(j,w,-1);if(!k)continue;// the floor stays wide: near his own spot, away from the other four
let wide=0;if(j<5){let m=220;for(let o=0;o<5;o++)if(o!=j){const q=spot(o,w.t1);m=Math.min(m,hyp(q[0]-w.c[0],q[1]-w.c[1]))}const away=hyp(w.c[0]-g.home[0],w.c[1]-g.home[1]);wide=(w.t2==null?m/110:m/260)-(w.t2==null?Math.max(0,away-45)/22:0)}
const val=k*.35+l/90+r1(n*7+i)*.7+(v?.5:0)+wide;if(!best||val>best.val)best={val,w,v}}});return best};
for(let j=0;j<5;j++)for(const g of holes[j]){let t=g.a+.05+((j*3)%5)*.09;while(g.b-t>(g.end?.5:.8)&&n<200){n++;const p=g.p,V=(g.own?70:104)+rnd(n)*12,room=g.b-t,r=hyp(p[0],p[1]-250)||1,x=-p[0]/r,d=(250-p[1])/r,up=p[1]<250?1:-1;let b=plan(j,g,t,V,g.own?[[0,1,.5],[0,-1,.5],[x,d,.5],[-x,-d,.4]]:r>165?[[x,d,1],[-d,x,.85],[d,-x,.85],[x*.7-d*.7,d*.7+x*.7,.9],[x*.7+d*.7,d*.7-x*.7,.9],[-x,-d,.45]]:[[-.25,up,1],[-1,0,.8],[-.8,-up*.6,.8],[-.7,.7,.8],[-.7,-.7,.8],[0,-up,.6]],g.end?cl(room*V*.8,26,96):cl((room-.14)*.5*V,26,92),1);
b=b||plan(j,g,t,76,ROUND,30,1);if(!b){t+=.2;continue}go(j,b.w,g);const y=dOf(j,b.w.t0);if(b.v&&free(y,b.v,j,b.w))go(y,b.v,b.v.g);t=g.a+.05+r1(n+3)*.2}}
// what is left to the defenders: back to a man who got away, a step to the ball
for(let j=5;j<10;j++){for(const g0 of holes[j]){const mine=trips[j].filter((w)=>w.t0>=0&&w.b==g0.stop),free0=gaps.find((g)=>g[0]==j&&g[2]==g0.stop);let t=Math.max(free0[1],.02)+.1,p=[...free0[3]];for(let i=0;i<=mine.length;i++){const w=mine[i],last=!w,to=last?g0.b:w.t0-.05,g={a:t,b:to,stop:g0.stop,p,end:0};while(g.b-t>.75&&n<400){n++;const m=mOf(j,t),h=hold(t),b=h>=0?spot(h,t):[-150,250],dx=b[0]-g.p[0],dd=b[1]-g.p[1],l=hyp(dx,dd)||1,r=hyp(g.p[0],g.p[1]-250)||1,M=guard(spot(m,t+.4)),off=hyp(M[0]-g.p[0],M[1]-g.p[1]);let B=null;
if(last&&g0.end&&h!=m&&off>24){const w1={t0:t,t1:t+Math.max(.54,off/104),a:g.p,c:M};if(free(j,w1,-1))B={w:w1}}
B=B||plan(j,g,t,76,h==m?[[0,1,20],[0,-1,20],[-1,0,15]].map(([x,d,z])=>[x,d,z/44]):[[dx/l,dd/l,1],[dx/l*.6-g.p[0]/r*.6,dd/l*.6+(250-g.p[1])/r*.6,.9],[-dd/l,dx/l,.7],[dd/l,-dx/l,.7]],Math.min(44,(g.b-t-.1)*38),0);
B=B||plan(j,g,t,76,ROUND,30,0);if(!B){t+=.2;continue}go(j,B.w,g);t=g.a+.06+r1(n+5)*.22}if(w){t=(w.t3??w.t1)+.05;p=w.t2==null?w.c:w.a}}}}
cast()}
// hands of a shooter who also has a first dribble: the ball has left the floor by then
ball.sort((a,b)=>a[1]-b[1]);say.sort((a,b)=>a[0]-b[0]);
// one line at a time: what would be cut off by the next one is not said
for(let i=say.length-2;i>=0;i--)if(!say[i][2]&&say[i+1][0]-say[i][0]<.8)say.splice(i,1);
lit.sort((a,b)=>a[0]-b[0]);
// the camera goes with the ball, softly
const bxAt=(t)=>{const s=ball.find((b)=>t<b[2])||ball[ball.length-1],x=(w)=>Array.isArray(w)?w[0]:men[w].spot(t)[0];return s[4]!=null&&typeof s[5]=='number'?mix(x(s[3]),x(s[4]),cl((t-s[1])/(s[2]-s[1]),0,1)):x(s[3])},tilt=[],dAt=(t)=>{const s=ball.find((b)=>t<b[2])||ball[ball.length-1],d=(w)=>Array.isArray(w)?w[1]:men[w].spot(t)[1];return s[0]=='shot'?d(s[3]):s[4]!=null&&typeof s[5]=='number'?mix(d(s[3]),d(s[4]),cl((t-s[1])/(s[2]-s[1]),0,1)):d(s[3])},cam=[];for(let t=0;t<=T+1;t+=.35){let y=0;for(let k=-4;k<=4;k++)y+=dAt(cl(t+k*.2,0,hit-.05));y/=9;tilt.push([t,cl((y-370)/90,0,1)]);let s=0;for(let k=-3;k<=4;k++)s+=bxAt(cl(t+k*.14,0,hit));s/=8;const e=ease(cl((t-(hit-1.5))/1.5,0,1));const w=BR2?.42*cl((s+430)/200,0,1):.42;cam.push([t,mix(cl(mix(s,-130,w)+(R.cx||0)*(1-ease(cl((t-E+.6)/1.2,0,1)))+(BR2?40*(1-w/.42):0),BR2?-852:-300,-96),cam1,e)+(R.cz||0)*(1-ease(cl((t-hit+1)/.9,0,1)))])}
const fl=sd=='a',tr=Object.fromEntries(ids.map((id)=>[id,new Track([-9,men[id],fl?1:0])])),mp=(p)=>Array.isArray(p)?[back(p[0]),p[1],p[2]]:p;
if(fl){for(const b of ball){b[3]=mp(b[3]);b[4]=mp(b[4])}for(const c of cam)c[1]=back(c[1])-10}
return{names:[],got,hit,out:hit+out,lit,ev,slow:R.slowAt?[R.slowAt]:[],wide:[...(o.bring?[[0,1.08],[Math.min(mark[0],hit-1.5),1.02]]:[[0,.96]]),[Math.max(.1,hit-1.4),.96],[hit,R.fin=='jump'||R.fin=='pull'?1.04:.9],[T,1]],T,from:R.brk&&!o.from&&!q.tip?.45:0,men:tr,ball,say,cam,tilt,rings:ring,REL:hit-1,GET:Math.max(0,hit-2.6),sk:q.d>14?20:18,end:sd}}
// two possessions, one right after the other: the second one has a clock of its own that starts at t
const join=(A,B,t)=>{const up=(l,n=1)=>l.map((q)=>q.map((v,i)=>i<n?v+t:v)),cutK=(a,b,g=.3)=>[...a.filter((q)=>q[0]<t-g),...up(b.filter((q)=>q[0]>=g))],ball=A.ball.filter((b)=>b[1]<t).map((b)=>[...b]);ball[ball.length-1][2]=Math.min(ball[ball.length-1][2],t);
return{...A,T:t+B.T,ball:[...ball,...B.ball.map((b)=>[b[0],b[1]+t,b[2]+t,...b.slice(3)])],men:Object.fromEntries(Object.keys(A.men).map((id)=>{const p=B.men[id].p[0];return[id,new Track(A.men[id].p[0],[t,p[1],p[2],t,.35])]})),say:[...A.say.filter((q)=>q[0]<t),...up(B.say)],lit:[...A.lit.filter((q)=>q[0]<t),...up(B.lit)],ev:[...A.ev,...up(B.ev)],slow:[...A.slow,...up(B.slow,2)],rings:[...A.rings,...up(B.rings,2)],cam:cutK(A.cam,B.cam),tilt:cutK(A.tilt,B.tilt),wide:cutK(A.wide,B.wide),names:A.end==B.end?[]:[[0,A.n],[t+.4,A.n]],GET:t+B.GET,end:B.end,got:B.got,hit:t+B.hit,out:t+B.out}};
const both=(q,o={})=>{const A=direct(q,o);if(!A||!q.next)return A;const t=(DIR[q.n].fin=='ft'?A.ev[0]:A.ev.find((e)=>e[1].by&&!e[1].clank))[0]+(DIR[q.n].fin=='ft'?1.5:DIR[q.n].fin=='strip'?.62:.32),fl=q.next.s=='a',from=Object.fromEntries(Object.keys(A.men).map((id)=>{const [x,d]=A.men[id].spot(t);return[id,[fl?back(x):x,d]]})),turn=q.next.s!=q.s,at=o.at||TEAM[q.s],df=o.df||TEAM[q.s=='a'?'b':'a'];A.n=q.n;return join(A,direct({...q.next,n:q.n+' 2',o:q.o&&(turn?(q.o=='a'?'b':'a'):q.o)},{from,fd:o.fd,at:turn?df:at,df:turn?at:df}),t)};
const DONE={},playOf=(q)=>q.scene?PLAY:DONE[q.n]||(DONE[q.n]=both(q));
// the next play grows out of the last one: everybody starts where he is at t
const follow=(A,t,q,o={})=>{const fl=q.s=='a',from=Object.fromEntries(Object.keys(A.men).map((id)=>{const [x,d]=A.men[id].spot(t);return[id,[fl?back(x):x,d]]})),R=DIR[q.n];let at=o.at||TEAM[q.s];
if(!o.keep&&R.brk&&A.got&&at.includes(A.got)){at=[...at];const h=q.k[0][2],i=at.indexOf(A.got);at[i]=at[h];at[h]=A.got}
const B=both(q,{...o,at,from,bring:{id:A.got,hit:A.hit-t}}),soft=(a,b)=>[[0,key(a,t)],...b.filter((x)=>x[0]>1.1)];
return{...B,cam:soft(A.cam,B.cam),wide:soft(A.wide,B.wide),tilt:soft(A.tilt||[[0,0]],B.tilt),men:Object.fromEntries(Object.keys(A.men).map((id)=>{const p=A.men[id].part(t),[f,...rest]=B.men[id].p;return[id,new Track([-9,p[1],p[2],(p[3]||0)-t],[0,f[1],f[2],0,.4],...rest)]}))}};
