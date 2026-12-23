// ---- the rig: keys in, a man out
// a smooth curve through keys that never overshoots; each number of a point on its own
const key=(K,t)=>{const N=K.length;if(t<=K[0][0])return K[0][1];if(t>=K[N-1][0])return K[N-1][1];let i=0;while(t>=K[i+1][0])i++;const A=K[i],B=K[i+1],h=B[0]-A[0],u=(t-A[0])/h,f=(g)=>{const v=(j)=>g(K[j][1]),d=(j)=>(v(j+1)-v(j))/(K[j+1][0]-K[j][0]),m=(j)=>{if(j<=0||j>=N-1)return 0;const a=d(j-1),b=d(j);return a*b<=0?0:2*a*b/(a+b)},a=v(i),b=v(i+1),u2=u*u,u3=u2*u;return(2*u3-3*u2+1)*a+(u3-2*u2+u)*h*m(i)+(3*u2-2*u3)*b+(u3-u2)*h*m(i+1)};return Array.isArray(A[1])?A[1].map((_,n)=>f((v)=>v[n])):f((v)=>v)};
// a dunker leaves room between his head and the rim
for(const m of MV)if(m.hit){const D=-12;m.px=m.px.map(([t,x])=>[t,x+D]);for(const f of ['f0','f1'])m[f]=m[f].map((q)=>Array.isArray(q)?[q[0]+D,q[1],q[2]]:q);m.ball=m.ball.map((b)=>b[0]=='dr'?[...b.slice(0,5),b[5]+D]:b)}
const SKIN={},HEAD={},BR=6.4;
for(const id in WHO){const im=new Image();im.onload=()=>{const k=im.width/160,mk=()=>{const c=document.createElement('canvas');return[c,c.getContext('2d',{willReadFrequently:true})]},[c,x]=mk();c.width=im.width;c.height=im.height;x.beginPath();x.ellipse(80*k,40*k,34*k,41*k,0,0,7);x.rect(44*k,0,72*k,42*k);x.clip();x.drawImage(im,0,0);const d=x.getImageData(68*k,50*k,24*k,12*k).data;let r=0,q=0,b=0,n=0;for(let i=0;i<d.length;i+=4)if(d[i+3]>200){r+=d[i];q+=d[i+1];b+=d[i+2];n++}SKIN[id]=n?[r/n,q/n,b/n]:[150,104,72];
const [t,z]=mk();t.width=c.width;t.height=c.height;z.drawImage(c,0,0);z.globalCompositeOperation='source-in';z.fillStyle='#FFF8EA';z.fillRect(0,0,t.width,t.height);const [o,y]=mk();o.width=80*k;o.height=92*k;for(let i=0;i<14;i++)y.drawImage(t,-40*k+Math.cos(i*.45)*2.4*k,4*k+Math.sin(i*.45)*2.4*k);y.drawImage(c,-40*k,4*k);HEAD[id]=o;dirty=1};im.src=F[id]}
const rgb=(c,m=1)=>`rgb(${c.map((x)=>x*m|0)})`,hex=(h,m)=>rgb([1,3,5].map((i)=>parseInt(h.slice(i,i+2),16)),m);
// how high he is: thrown up, held by the rim, let go
const G=(m,id,t)=>{const k=kOf(id),h=(A)=>{if(A[2]!='rim')return A[2];const s=(m.hit-A[0])/(A[1]-A[0]);return(RIM+5+(m.hi||0)*.3-80*k)/(4*s*(1-s))},up=(A,t)=>{const s=(t-A[0])/(A[1]-A[0]);return s<=0||s>=1?0:4*h(A)*s*(1-s)};if(m.air2&&t<=m.air2[1])return up(m.air2,t);if(!m.air)return 0;if(m.hang&&t>m.hang[0]){const z0=up(m.air,m.hang[0]),z1=RIM-89*k,b=Math.min(1,(t-m.hang[0])/.1),z=mix(z0,Math.min(z0,z1),ease(b));if(t<m.hang[1])return z;const g=8*h(m.air)/(m.air[1]-m.air[0])**2;return Math.max(0,z-g*(t-m.hang[1])**2/2)}return up(m.air,t)};
const landAt=(m,id)=>{if(!m.hang)return m.air?m.air[1]:0;const z=G(m,id,m.hang[1]-.001),A=m.air,s=(m.hit-A[0])/(A[1]-A[0]),h=(RIM+5+(m.hi||0)*.3-80*kOf(id))/(4*s*(1-s));return m.hang[1]+Math.sqrt(2*z/(8*h/(A[1]-A[0])**2))};
// the head: middle and size. A hand never goes over it: it is led around the edge
const headOf=(p)=>{const z=mix(1/p.k,1,.5),d=p.tw>=0?1:-1,f=1-Math.min(1,Math.abs(p.tw))*.72;return{x:p.sx*1.14+d*(1-f)*2.2,y:p.sy+1.6+18*z,rx:17*z+2,ry:20.5*z+2}};
const around=(p,h,w)=>{const o=headOf(p),X=o.rx+4.5,Y=o.ry+4,a=(h[0]-o.x)/X,b=(h[1]-o.y)/Y,d=Math.hypot(a,b);if(d>=1||w<=0)return h;const s=mix(1,1/Math.max(d,.05),w);return[o.x+a*s*X,o.y+b*s*Y]};
function pose(m,id,t){const k=kOf(id),px=(x)=>key(m.px,x),X=px(t),z=G(m,id,t),land=landAt(m,id),tw=key(m.tw,t),side=cl(tw*2.2,-1,1),a=key(m.a,t)+side*.24*cl(key(m.c,t),0,1);const hx=-side*7*cl(key(m.c,t),0,1);let c=key(m.c,t);if(c>.4)c=.4+(c-.4)*.75;
// feet: a step stays where it was put; between steps the leg swings through
const foot=(L)=>{L=L.map((s)=>Array.isArray(s)&&s[1]=='land'?[s[0],land,s[2]]:s);const loc=(x,y,s)=>[(x-px(s))/k,(y-G(m,id,s))/k];for(let i=0;i<L.length;i++){const s=L[i];if(!Array.isArray(s))continue;if(t>=s[1]&&t<=s[2])return{x:(s[0]-X)/k,y:-z/k,on:1};const n=L.findIndex((q,j)=>j>i&&Array.isArray(q));if(n>0&&t>s[2]&&t<L[n][1]){const N=L[n],K=[[s[2],loc(s[0],0,s[2])]],mid=L.slice(i+1,n);if(mid.length)mid.forEach((q)=>K.push([q.t,[q.x,q.y]]));else{const w=N[1]-s[2],l=Math.abs(N[0]-s[0]),A=K[0][1],B=loc(N[0],0,N[1]);K.push([s[2]+w*.36,[mix(A[0],B[0],.24),(5+l*.14)/k]],[s[2]+w*.72,[mix(A[0],B[0],.86),(3+l*.09)/k]])}K.push([N[1],loc(N[0],0,N[1])]);const p=key(K,t);return{x:p[0],y:p[1],on:0,u:(t-s[2])/(N[1]-s[2])}}}return{x:0,y:0,on:1}};
const f=[foot(m.f0),foot(m.f1)],heel=m.heel?key(m.heel,t):0;
// the hips come down when a step is long
let hip=33-12*c+heel*2.4;for(const q of f){const d=q.x-hx,r=Math.sqrt(Math.max(200,31**2-d*d));hip=Math.min(hip,r+q.y+4.2)}
const sx=hx+Math.sin(a)*22,sy=hip+Math.cos(a)*22,fold=1-Math.min(1,Math.abs(tw))*.72,w=WHO[id][2],S=[[sx-12.5*w*fold,sy-3],[sx+12.5*w*fold,sy-3]];
const rim=(n)=>[(-10.5+(m.h1.some((q)=>q[1]=='rim')?n*7-2:0)-X)/k-sx,-((RIM+1-z)/k-sy)];
const near=(L,r,t)=>{let b=9;for(const q of L)if(q[1]==r)b=Math.min(b,Math.abs(q[0]-t));return 1-b/.09};
const hand=(K,n)=>{const r=rim(n),L=K.map((q)=>q[1]=='rim'?[q[0],r]:q),p=key(L,t);return[sx+p[0],sy-p[1]*(p[1]<0&&!L.some((q,i)=>q[1]==r&&Math.abs(q[0]-t)<.02)?mix(1.34,1,cl(near(L,r,t),0,1)):1)]};
const p={t,id,k,X,z,tw,a,c,f,hip,hx,sx,sy,S,w,heel};p.H=[m.h0,m.h1].map((K,n)=>around(p,hand(K,n),1));
// a raised shoulder follows the hand
for(let n=0;n<2;n++)S[n][0]+=(p.H[n][0]-S[n][0])*.3*ease(cl((p.H[n][1]-sy+4)/24,0,1));return p}
// two bones: e says which way it folds (the elbow: back when the arm hangs, forward when it is up, on its own)
const joint=(a,b,l,e)=>{let dx=b[0]-a[0],dy=b[1]-a[1],d=Math.hypot(dx,dy)||.01;if(d>2*l){dx*=2*l/d;dy*=2*l/d;d=2*l}const h=Math.sqrt(Math.max(0,l*l-d*d/4))*e;return[[a[0]+dx/2-dy/d*h,a[1]+dy/2+dx/d*h],[a[0]+dx,a[1]+dy]]};
const reachOf=(p,n)=>{const e=cl(p.tw*2.6,-1,1),[el,h]=joint(p.S[n],p.H[n],15.2+8.4*ease(cl((p.H[n][1]-p.sy)/26,0,1)),-e);return[p.S[n],el,h]};
// where the ball is
const held=(m,id,t,how)=>{const p=pose(m,id,t),A=reachOf(p,0),B=reachOf(p,1),w=(q)=>[p.X+q[0]*p.k,p.z+q[1]*p.k];if(how=='two'){const a=w(A[2]),b=w(B[2]);return[(a[0]+b[0])/2,(a[1]+b[1])/2+2]}const q=how=='h1'?B:A,l=Math.hypot(q[2][0]-q[1][0],q[2][1]-q[1][1])||1,o=w(q[2]),dn=q[2][1]<p.sy-8?1:0;return[o[0]+(q[2][0]-q[1][0])/l*4.5*(1-dn)+dn*1.5,o[1]+(q[2][1]-q[1][1])/l*4.5*(1-dn)-dn*4]};
function ballAt(m,id,t){let s=null;for(const b of m.ball)if(t>=b[1]-1e-6)s=b;if(!s)return null;const [q,a,b]=s,u=cl((t-a)/(b-a),0,1);if(q=='two'||q=='h0'||q=='h1'){const p=held(m,id,t,q),pr=m.ball[m.ball.indexOf(s)-1];if(pr&&'two h0 h1'.includes(pr[0])&&t-a<.09){const o=held(m,id,t,pr[0]),v=ease((t-a)/.09);return[mix(o[0],p[0],v),mix(o[1],p[1],v)]}return p}
if(q=='dr'){const A=held(m,id,a,s[3]),B=held(m,id,b,s[4]),h=.46;return u<h?[mix(A[0],s[5],u/h),mix(A[1],BR,(u/h)**1.35)]:[mix(s[5],B[0],(u-h)/(1-h)),mix(BR,B[1],1-(1-(u-h)/(1-h))**1.6)]}
const drop=(x)=>{if(x<.16)return[0,RIM-34*x/.16];const y=x-.16,T=.42;return y<T?[y*8,(RIM-34-BR)*(1-(y/T)**2)+BR]:[T*8+(y-T)*22,BR+Math.abs(Math.sin((y-T)*7.4))*24*Math.exp(-(y-T)*2.2)]};
if(q=='shot'||q=='bank'){const A=held(m,id,a,m.ball[m.ball.indexOf(s)-1][0]);if(q=='bank'){const h=.62;if(t<b)return u<h?[mix(A[0],9,u/h),mix(A[1],RIM+19,u/h)+4*u/h*(1-u/h)*5]:[mix(9,0,(u-h)/(1-h)),mix(RIM+19,RIM,((u-h)/(1-h))**1.5)]}else if(t<b)return[mix(A[0],0,u),mix(A[1],RIM,u)+4*u*(1-u)*s[3]];return drop(t-b)}
if(q=='in'){const B=held(m,id,b,'two');return[mix(s[3],B[0],u),mix(s[4],B[1],u)+4*u*(1-u)*s[5]]}
if(q=='net'){const A=held(m,id,a,m.ball[m.ball.indexOf(s)-1][0]),x=t-a;return x<.05?[mix(A[0],0,x/.05),mix(A[1],RIM-6,x/.05)]:drop(x-.03)}}
// ---- drawing. y goes up in the rig and down on the screen
const cvs=$('c'),g=cvs.getContext('2d'),CR='#FFF8EA';
const line=(L,w,c)=>{g.beginPath();L.forEach((p,i)=>i?g.lineTo(p[0],-p[1]):g.moveTo(p[0],-p[1]));g.lineWidth=w;g.strokeStyle=c;g.stroke()};
function drawMan(p){const id=p.id,[,,w,num,col]=WHO[id],sk=SKIN[id]||[150,104,72],e=cl(p.tw*2.6,-1,1),near=p.tw>=0?0:1,far=1-near,dir=p.tw>=0?1:-1,fold=1-Math.min(1,Math.abs(p.tw))*.72;
g.lineCap='round';g.lineJoin='round';
const leg=[0,1].map((n)=>{const h=[p.hx+(n?1:-1)*4.6*w*fold,p.hip],q=p.f[n],pit=q.on?p.heel*.5:cl((q.y+2)*.055,0,1)*(q.x<2?1:.35),an=[q.x-dir*Math.sin(pit)*2,q.y+4.6+Math.sin(pit)*3],[k,f]=joint(h,an,15.6,e);return{h,k,f,pit}}),arm=[0,1].map((n)=>reachOf(p,n));
const shoe=(l,o)=>{g.save();g.translate(l.f[0],-l.f[1]);g.rotate(dir*l.pit);g.scale(dir,1);g.beginPath();g.moveTo(-4,-1.5);g.quadraticCurveTo(-5,3.6,-3.6,4.4);g.lineTo(8.4,4.4);g.quadraticCurveTo(9.4,1.4,5.4,.6);g.lineTo(2.6,-2);g.closePath();if(o){g.lineWidth=3.4;g.strokeStyle=CR;g.stroke()}else{g.fillStyle='#1E1C18';g.fill();g.beginPath();g.moveTo(-3.6,4.1);g.lineTo(8.6,4.1);g.lineWidth=1.3;g.strokeStyle='#F4EFE3';g.stroke()}g.restore()};
const legs=(n,o)=>{const l=leg[n],m=n==far?.8:1,at=(u)=>[mix(l.h[0],l.k[0],u),mix(l.h[1],l.k[1],u)],W=8.8*w**.8,cap=g.lineCap;if(o){line([l.h,l.k,l.f],5.6*w+3,CR);line([l.h,at(.74)],W+3,CR);shoe(l,1);return}line([l.h,l.k,l.f],5.6*w,rgb(sk,m));line([[mix(l.k[0],l.f[0],.66),mix(l.k[1],l.f[1],.66)],l.f],5.2*w,hex('#F4EFE3',m));shoe(l,0);line([l.h,at(.72)],W,hex(col,.6*m));g.lineCap='butt';line([at(.66),at(.8)],W,hex(col,.95*m));line([at(.8),at(.9)],W,hex(col,.6*m));g.lineCap=cap};
const arms=(n,o)=>{const a=arm[n],m=n==far?.82:1;if(o){line(a,5.4*w+3,CR);return}line([a[0],a[1]],6*w,rgb(sk,m));line([a[1],a[2]],5*w,rgb(sk,m));g.beginPath();g.arc(a[2][0],-a[2][1],3.2*w**.5,0,7);g.fillStyle=rgb(sk,m*1.04);g.fill()};
const tx=13.5*w*mix(.62,1,fold),bx=9.2*w*mix(.78,1,fold),torso=()=>{g.beginPath();g.moveTo(p.sx-tx,-p.sy+2);g.quadraticCurveTo(p.sx-tx*.5,-p.sy-4,p.sx,-p.sy-4);g.quadraticCurveTo(p.sx+tx*.5,-p.sy-4,p.sx+tx,-p.sy+2);g.quadraticCurveTo(mix(p.sx+tx,p.hx+bx,.6)-1,-mix(p.sy,p.hip,.6),p.hx+bx,-p.hip+3);g.lineTo(p.hx-bx,-p.hip+3);g.quadraticCurveTo(mix(p.sx-tx,p.hx-bx,.6)+1,-mix(p.sy,p.hip,.6),p.sx-tx,-p.sy+2);g.closePath()};
const nk=[p.sx*1.14+dir*(1-fold)*2.2,p.sy+7],h=HEAD[id],z=mix(1/p.k,1,.5);
arms(far,1);arms(far,0);legs(far,1);legs(far,0);torso();g.lineWidth=3.6;g.strokeStyle=CR;g.stroke();legs(near,1);for(const o of [0]){legs(near,0);torso();if(o){g.lineWidth=3.6;g.strokeStyle=CR;g.stroke()}else{g.fillStyle=col;g.fill();g.save();g.clip();g.fillStyle='rgba(0,0,0,.14)';g.beginPath();g.ellipse(p.sx-dir*tx*1.05,-mix(p.sy,p.hip,.5),tx*.75,22,0,0,7);g.fill();g.restore();line([[p.hx-bx+1,p.hip-1.6],[p.hx+bx-1,p.hip-1.6]],2,CR);line([[p.sx,p.sy],nk],8.6,rgb(sk,.9));g.save();g.translate(mix(p.sx,p.hx,.42)+dir*(1-fold)*1.5,-mix(p.sy,p.hip,.42));g.rotate(p.a*.9);g.scale(mix(.66,1,fold),1);g.fillStyle=CR;g.font='400 12.5px Anton,Impact,sans-serif';g.textAlign='center';g.fillText(num,0,5);g.restore()}}
const hd=()=>{if(h){g.save();g.translate(nk[0],-nk[1]+5.4);g.rotate(p.a*.6+dir*.02);g.drawImage(h,-20*z,-40*z,40*z,46*z);g.restore()}};
const o=headOf(p),q=arm[near];let cross=0;for(let i=0;i<2;i++)for(let j=1;j<=8;j++)if(Math.hypot((mix(q[i][0],q[i+1][0],j/8)-o.x)/o.rx,(mix(q[i][1],q[i+1][1],j/8)-o.y)/o.ry)<.8)cross++;const up=cross>1,A=()=>{arms(near,1);line([arm[near][0],arm[near][0]],7*w,col);arms(near,0)};if(up){A();hd();}else{hd();A()}}
function rimBack(sag,net){g.save();g.lineCap='round';g.lineJoin='round';line([[62,0],[62,96],[17,RIM+16]],11,'#0B0D11');line([[62,0],[62,96],[17,RIM+16]],7,'#2F333D');g.beginPath();g.moveTo(14,-(RIM-6));g.lineTo(19,-(RIM-1));g.lineTo(19,-(RIM+49));g.lineTo(14,-(RIM+44));g.closePath();g.fillStyle='rgba(236,242,250,.75)';g.fill();g.lineWidth=2;g.strokeStyle=CR;g.stroke();line([[14,RIM],[9,RIM-sag*.4]],4,'#E4572E');rimHalf(-1,sag,net);g.restore()}
function rimHalf(s,sag,net){const y=(x)=>-(RIM-sag*(1-(x+10)/20)*1.2),sw=net;g.beginPath();g.ellipse(0,y(0),10.5,3,-sag*.03,s<0?Math.PI:0,s<0?Math.PI*2:Math.PI);g.lineWidth=3;g.strokeStyle='#E4572E';g.stroke();g.beginPath();for(let i=0;i<=5;i++){const x=-9.5+i*3.8;g.moveTo(x,y(x)+(s>0?2:-2));g.lineTo(x*.55+(i%2?2:-2)*.7,y(0)+24+sw);g.moveTo(x*.86,y(0)+9);g.lineTo(-x*.2+x*.7,y(0)+16)}g.moveTo(-5.5,y(0)+24+sw);g.lineTo(5.5,y(0)+24+sw);g.lineWidth=1;g.strokeStyle=s<0?'rgba(255,248,234,.5)':CR;g.stroke()}
const drawBall=(b,r)=>{g.save();g.translate(b[0],-b[1]);g.rotate(r);g.beginPath();g.arc(0,0,BR,0,7);g.fillStyle='#E8762C';g.fill();g.lineWidth=1.2;g.strokeStyle='#5A2408';g.stroke();g.lineWidth=.9;g.beginPath();g.moveTo(-BR,0);g.lineTo(BR,0);g.moveTo(0,-BR);g.lineTo(0,BR);g.moveTo(-4.6,-4.4);g.quadraticCurveTo(-1,0,-4.6,4.4);g.moveTo(4.6,-4.4);g.quadraticCurveTo(1,0,4.6,4.4);g.stroke();g.restore()};
let dirty=1,mv=0,who='',t=0,spd=1,run=true,ghosts=false,cam=null,lastT=0;
const M=()=>MV[mv],ID=()=>who||M().w;
function zoomAt(m,id,t,W,H){const X=pose(m,id,t).X,sh=m.ball.find((x)=>x[0]=='shot'),a=ease(cl((X+190)/100,0,1)),b=sh?ease(cl((t-sh[1]+.1)/.45,0,1)):0,z=mix(1.22,1,a),fit=Math.min(1,W/(H/204)/(78-X));return mix(z,Math.min(z,fit),b)}
function view(m,id,t){const p=pose(m,id,t),b=ballAt(m,id,t),sh=m.ball.find((x)=>x[0]=='shot'||x[0]=='bank'),x=sh&&b&&t>sh[1]?mix(p.X,(p.X-34+44)/2-52,ease(cl((t-sh[1]+.1)/.45,0,1))):p.X;return Math.min(x+52,-46)}
function draw(){const W=cvs.clientWidth,H=cvs.clientHeight,r=Math.min(2,devicePixelRatio||1);if(cvs.width!=Math.round(W*r)||cvs.height!=Math.round(H*r)){cvs.width=Math.round(W*r);cvs.height=Math.round(H*r)}const m=M(),id=ID(),s=H/204*zoomAt(m,id,t,W,H),x0=view(m,id,t),X=(x)=>W/2+(x-x0)*s;g.setTransform(r,0,0,r,0,0);const fy=H*.885;
g.fillStyle='#14151A';g.fillRect(0,0,W,H);
for(let q=0;q<5;q++)for(let i=-24;i<24;i++){const n=(i*37+q*91+4000)%7,cx=X(i*21+(q%2)*10-60+(x0+60)*.35),cy=fy-(62+q*26)*s;if(cx<-20||cx>W+20)continue;g.fillStyle=['#262932','#20232B','#2F2729','#33291F','#3A1F2C','#3A1B19','#3E3B34'][n];g.beginPath();g.arc(cx,cy,7*s,0,7);g.fill();g.fillRect(cx-9*s,cy+6*s,18*s,24*s)}
g.fillStyle='#0B0D11';g.fillRect(0,fy-46*s,W,24*s);g.fillStyle='#E5C06A';g.fillRect(0,fy-46*s,W,1.5);g.fillStyle='#C89860';g.fillRect(0,fy-22*s,W,H);g.fillStyle='#D0A169';g.fillRect(0,fy-12*s,W,12*s);g.fillStyle='#BE8D57';g.fillRect(0,fy+14*s,W,20*s);
g.strokeStyle=CR;g.lineWidth=2;g.beginPath();g.moveTo(X(48)+14*s,fy-22*s);g.lineTo(X(48)-22*s,H);g.stroke();
g.save();g.translate(X(0),fy);g.scale(s,s);const net=m.ball.find((b)=>b[0]=='net'||b[0]=='shot'||b[0]=='bank'),tn=t-(net[0]=='net'?net[1]:net[2]),nt=tn>0&&tn<.7?Math.sin(tn*22)*5*Math.exp(-tn*5):0,sg=m.hit&&t>m.hit?Math.abs(Math.cos((t-m.hit-(m.hang?m.hang[1]-m.hit:0))*20))*6*Math.exp(-Math.max(0,t-m.hit-(m.hang?m.hang[1]-m.hit:.08))*6):0;
const p=pose(m,id,t),b=ballAt(m,id,t);
for(const [x,z,w] of [[p.X,p.z,16*p.w],b?[b[0],b[1],7]:null].filter(Boolean)){g.beginPath();g.ellipse(x,1,w*(1-Math.min(.45,z/260)),w*.2,0,0,7);g.fillStyle='rgba(60,30,8,.38)';g.fill()}
rimBack(sg,nt);
if(ghosts)for(let q=0;q<9;q++){const u=m.T*(.04+q*.085);const o=pose(m,id,u);g.save();g.globalAlpha=.2;g.translate(o.X,-o.z);g.scale(o.k,o.k);drawMan(o);g.restore()}
const fly=b&&m.ball.filter((q)=>t>=q[1]).pop(),front=fly&&'two h0 h1'.includes(fly[0]),behind=front&&p.tw<-.1;
if(b&&!front&&fly[0]!='dr')drawBall(b,-b[0]*.09);if(b&&!front&&fly[0]!='dr'&&b[1]<RIM+4&&t>(net[0]=='net'?net[1]:net[2]))rimHalf(1,sg,nt);
if(b&&behind)drawBall(b,0);
g.save();g.translate(p.X,-p.z);g.scale(p.k,p.k);drawMan(p);g.restore();
if(b&&(front&&!behind||fly[0]=='dr'))drawBall(b,-b[0]*.09);rimHalf(1,sg,nt);
if(b&&front&&!behind){g.save();g.translate(p.X,-p.z);g.scale(p.k,p.k);const n=fly[0]=='h1'?1:0,a=reachOf(p,n);if(fly[0]!='two'){g.beginPath();g.arc(a[2][0]-1,-a[2][1],3,0,7);g.fillStyle=rgb(SKIN[id]||[150,104,72]);g.fill()}g.restore()}
g.restore()}
const pick=(i)=>{mv=i;t=0;dirty=1;run=true;$('p').textContent='Pauza';$('n').innerHTML=`<b>${i+1}</b>${MV[i].n}`;$('d').textContent=MV[i].d;document.querySelectorAll('.l button').forEach((b)=>b.classList.toggle('on',+b.dataset.i==i));if(!who)$('w').options[0].textContent='Zawodnik: '+WHO[MV[i].w][0]};
$('m').innerHTML=[...new Set(MV.map((m)=>m.g))].map((q)=>`<h2>${q}</h2><div class="l">${MV.map((m,i)=>m.g==q?`<button data-i="${i}"><b>${i+1}</b>${m.n}</button>`:'').join('')}</div>`).join('')+'<h2>W kolejce</h2>'+Object.entries(NEXT).map(([a,l])=>`<p class="q"><b>${a}:</b> ${l.join(', ')}.</p>`).join('');
document.querySelectorAll('.l button').forEach((b)=>b.onclick=()=>pick(+b.dataset.i));$('w').innerHTML='<option value="">Zawodnik</option>'+Object.entries(WHO).map(([k,v])=>`<option value="${k}">${v[0]}</option>`).join('');$('w').onchange=(e)=>{who=e.target.value;dirty=1;if(!who)pick(mv)};
$('p').onclick=()=>{run=!run;$('p').textContent=run?'Pauza':'Graj'};$('g').onclick=()=>{ghosts=!ghosts;$('g').classList.toggle('on',ghosts);dirty=1};$('s').oninput=(e)=>{run=false;$('p').textContent='Graj';t=e.target.value/1000*M().T;dirty=1};
document.querySelectorAll('[data-x]').forEach((b)=>b.onclick=()=>{spd=+b.dataset.x;document.querySelectorAll('[data-x]').forEach((q)=>q.classList.toggle('on',q==b));if(!run)$('p').click()});document.querySelector('[data-x="1"]').classList.add('on');
new ResizeObserver(()=>dirty=1).observe(cvs);pick(0);
requestAnimationFrame(function f(n){const dt=Math.min(.05,(n-(lastT||n))/1000);lastT=n;if(run){t+=dt*spd;if(t>M().T+.35)t=0;$('s').value=Math.min(1000,t/M().T*1000);dirty=1}if(dirty){dirty=0;draw()}requestAnimationFrame(f)});
window.__lab={headOf,MV,WHO,pose,ballAt,reachOf,kOf,RIM,set:(i,x)=>{pick(i);run=false;t=x;draw()}};
}
