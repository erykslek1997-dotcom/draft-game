// the camera
const K={};function aimcam(W1,H1,z){const H=S.fp||[250,48],o=H[1]<LEN/2?1:-1,e=mix(TVP.el,.27,z),D=1150,w=(LEN/2-tvc.y)/(LEN/2)*TVP.yaw*(1-z*.2),t=[mix(TVP.tx+tvc.ox,262,z),mix(tvc.y,H[1]+o*34,z),mix(TVP.tz,96,z)],ce=Math.cos(e),se=Math.sin(e);
K.f=[-ce*Math.cos(w),-ce*Math.sin(w),-se];K.c=[t[0]-K.f[0]*D,t[1]-K.f[1]*D,t[2]-K.f[2]*D];const n=Math.hypot(K.f[0],K.f[1]);K.r=[K.f[1]/n,-K.f[0]/n,0];K.u=[K.r[1]*K.f[2],-K.r[0]*K.f[2],K.r[0]*K.f[1]-K.r[1]*K.f[0]];K.F=D*W1/(mix(W1<520?TVP.wp:TVP.wd,300,z));K.x=W1/2;K.y=H1/2;K.ce=ce}
const TVP={el:.66,yaw:.3,tx:236,tz:26,wp:500,wd:560};
const pj=(x,y,z=0)=>{const a=x-K.c[0],b=y-K.c[1],c=z-K.c[2],d=Math.max(60,a*K.f[0]+b*K.f[1]+c*K.f[2]),s=K.F/d;return[K.x+(a*K.r[0]+b*K.r[1])*s,K.y-(a*K.u[0]+b*K.u[1]+c*K.u[2])*s,s,d]};
const path=(l,shut)=>{g.beginPath();l.forEach((p,i)=>{const q=pj(...p);i?g.lineTo(q[0],q[1]):g.moveTo(q[0],q[1])});if(shut)g.closePath()};
const arc=(x,y,r,a,b,n=22)=>Array.from({length:n+1},(_,i)=>{const t=a+(b-a)*i/n;return[x+Math.cos(t)*r,y+Math.sin(t)*r]});
const three=[[30,0],[30,140],...arc(250,51.9,237,Math.PI-.3805,.3805,26),[470,140],[470,0]];
// the floor and the stands are painted once; the camera only tilts the two pictures, which costs the phone next to nothing
const TX=1.6,FX0=-58,FY0=-300,FW=700,FL=LEN+600;
const paint=(id,w,h,f)=>{if(S.flat)return;const c=$(id),k=c.getContext('2d');c.width=Math.round(w*TX);c.height=Math.round(h*TX);c.style.width=w+'px';c.style.height=h+'px';k.scale(TX,TX);f(k)};
paint('tf',FL,FW,(k)=>{const G=g;g=k;const p0=(l,z)=>{g.beginPath();l.forEach((p,i)=>i?g.lineTo(p[1]-FY0,p[0]-FX0):g.moveTo(p[1]-FY0,p[0]-FX0));if(z)g.closePath()},q0=(x0,y0,x1,y1,c)=>{g.fillStyle=c;g.fillRect(y0-FY0,x0-FX0,y1-y0,x1-x0)};
q0(-58,-300,642,LEN+300,'#7E5930');q0(0,0,500,LEN,'#D0A169');for(let x=0;x<500;x+=40)q0(x,0,x+20,LEN,'#C89860');g.lineJoin='round';g.strokeStyle='#FFF8EA';g.lineWidth=3;
for(const s of ['a','b']){const ln=(l,z)=>{p0(l.map((p)=>W(s,p)),z);g.stroke()};p0([[170,0],[330,0],[330,190],[170,190]].map((p)=>W(s,p)),1);g.fillStyle=C[s];g.globalAlpha=.88;g.fill();g.globalAlpha=1;g.stroke();ln(three);ln(arc(250,190,60,0,6.284,60));ln(arc(250,40,40,Math.PI,0,20))}
p0([[0,0],[500,0],[500,LEN],[0,LEN]],1);g.stroke();p0([[0,LEN/2],[500,LEN/2]]);g.stroke();p0(arc(250,LEN/2,60,0,6.284,60),1);g.stroke();g=G});
const CH=215;paint('tc',FL,CH,(k)=>{k.fillStyle='#14151A';k.fillRect(0,0,FL,CH);const c=['#3A3F4B','#2C303A','#4A3A3A','#5B4A3C','#7A2E4B','#6E241E','#8A8374'];let s=7;for(let r=5;r>=0;r--)for(let y=0;y<FL;y+=19){s=(s*16807)%2147483647;const x=y+(r%2)*9+s%5,z=CH-24-r*33+s%4;k.fillStyle=c[s%7];k.beginPath();k.arc(x,z,7.6,0,7);k.fill();k.beginPath();k.roundRect(x-10,z+7,20,30,5);k.fill()}});
// a flat picture in the hall: its corner, where its right side and its bottom point
const lay=(id,o,a,b)=>{const m=(v,w)=>{const d=w?v.map((x,i)=>x-K.c[i]):v,z=d[0]*K.f[0]+d[1]*K.f[1]+d[2]*K.f[2];return[K.x*z+K.F*(d[0]*K.r[0]+d[1]*K.r[1]),K.y*z-K.F*(d[0]*K.u[0]+d[1]*K.u[1]+d[2]*K.u[2]),z]},A=m(a),B=m(b),O=m(o,1),k=1/O[2],n=(l)=>[l[0]*k,l[1]*k,0,l[2]*k].map((x)=>x.toFixed(9)).join();$(id).style.transform=`matrix3d(${n(A)},${n(B)},0,0,1,0,${n(O)})`};
function floorTv(W1,H1){g.clearRect(0,0,W1,H1);if(S.flat)return flatHall(W1,H1);lay('tf',[FX0,FY0,0],[0,1,0],[1,0,0]);
// the crowd: up on its feet after a big one
const up=PL?.joy||S.shk>.02||tvc.net>0?Math.abs(Math.sin(last/1000*8))*9:0;lay('tc',[-216,FY0,150+up],[0,1,0],[.62,0,-.62]);wall()}
function wall(){path([[-58,-300,0],[-58,LEN+300,0],[-58,LEN+300,26],[-58,-300,26]],1);g.fillStyle='#0B0D11';g.fill();path([[-58,-300,26],[-58,LEN+300,26]]);g.strokeStyle='#E5C06A';g.lineWidth=1.5;g.stroke()}
const oval=(x,y,r,c,w)=>{const q=pj(x,y),v=-K.f[2];g.beginPath();g.ellipse(q[0],q[1],r*q[2],r*q[2]*v,0,0,7);if(w){g.strokeStyle=c;g.lineWidth=w*q[2];g.stroke()}else{g.fillStyle=c;g.fill()}};
// the runs on the floor
function runs(){for(const [k,c,d] of [['t1','#1E1C18',[1,6]],['t2','#FFF8EA',[]]]){if(!S[k])continue;path(S[k].slice(1).split('L').map((x)=>x.split(' ').map(Number)));g.strokeStyle=c;g.lineCap='round';g.lineWidth=2.4;g.globalAlpha=.7;g.setLineDash(d);g.stroke();g.setLineDash([]);g.globalAlpha=1}}
// the basket, in two parts: the ball goes between them
function basket(s,front){const p=(x,y,z)=>pj(...W(s,[x,y]),z),ln=(l,c,w)=>{g.beginPath();l.forEach((a,i)=>{const q=p(...a);i?g.lineTo(q[0],q[1]):g.moveTo(q[0],q[1])});g.strokeStyle=c;g.lineWidth=w;g.stroke()},k=pj(...hoop(s),RIM)[2],near=s=='a'?1:-1;
const rim=(z,r,a,b)=>arc(250,48,r,a,b,10).map((q)=>[...q,z]),half=(z,r)=>(front?s=='a':s=='b')?rim(z,r,-Math.PI/2,Math.PI/2):rim(z,r,Math.PI/2,Math.PI*1.5);
if(!front){ln([[250,-46,0],[250,-46,118],[250,30,RIM+16]],'#0B0D11',11*k);ln([[250,-46,0],[250,-46,118],[250,30,RIM+16]],'#2F333D',7*k);
const b=[[214,34,RIM-6],[286,34,RIM-6],[286,34,RIM+44],[214,34,RIM+44]].map((q)=>p(...q));g.beginPath();b.forEach((q,i)=>i?g.lineTo(q[0],q[1]):g.moveTo(q[0],q[1]));g.closePath();g.fillStyle='rgba(236,242,250,.5)';g.fill();g.strokeStyle='#FFF8EA';g.lineWidth=2.6*k;g.stroke();ln([[238,34,RIM+4],[238,34,RIM+22],[262,34,RIM+22],[262,34,RIM+4]],C[s],2*k)}
const RZ=RIM-(tvc.sag>0&&s==(tvc.hs||S.q.s)?Math.abs(Math.sin(tvc.sag*8))*tvc.sag*9:0),sw=tvc.net>0?Math.sin(tvc.net*9)*tvc.net*7:0,top=half(RZ,10.5),bot=half(RZ-25-sw,6);g.globalAlpha=front?.95:.6;for(let i=0;i<top.length;i+=2){ln([top[i],bot[Math.min(i+2,bot.length-1)]],'#FFF8EA',1.1*k);ln([top[i],bot[Math.max(i-2,0)]],'#FFF8EA',1.1*k)}ln(bot,'#FFF8EA',1.1*k);g.globalAlpha=1;ln(top,'#E4572E',3.6*k)}
// the same floor and the same stands drawn into the one picture, for a film: slower, but nothing outside of it is needed
function flatHall(W1,H1){g.fillStyle='#14151A';g.fillRect(0,0,W1,H1);const up=PL?.joy||S.shk>.02||tvc.net>0?Math.abs(Math.sin(last/1000*8))*9:0,q0=(x0,y0,x1,y1,c)=>{path([[x0,y0],[x1,y0],[x1,y1],[x0,y1]],1);g.fillStyle=c;g.fill()},ln=(l,z)=>{path(l,z);g.lineWidth=3*K.F/1150;g.stroke()};
{const c=['#3A3F4B','#2C303A','#4A3A3A','#5B4A3C','#7A2E4B','#6E241E','#8A8374'];let s=7;for(let r=5;r>=0;r--)for(let y=0;y<FL;y+=19){s=(s*16807)%2147483647;const x=y+(r%2)*9+s%5,z=CH-24-r*33+s%4,at=(v)=>[-216+.62*v,FY0+x,150+up-.62*v],p=pj(...at(z));if(p[0]<-20||p[0]>W1+20||p[1]<-60)continue;const b=pj(...at(z+10)),v=(b[1]-p[1])/10;g.fillStyle=c[s%7];g.beginPath();g.ellipse(p[0],p[1],7.6*p[2],7.6*v,0,0,7);g.fill();g.beginPath();g.roundRect(p[0]-10*p[2],p[1]+7*v,20*p[2],30*v,4*p[2]);g.fill()}}
q0(-58,-300,642,LEN+300,'#7E5930');q0(0,0,500,LEN,'#D0A169');for(let x=0;x<500;x+=40)q0(x,0,x+20,LEN,'#C89860');g.lineJoin='round';g.strokeStyle='#FFF8EA';
for(const s of ['a','b']){const w=(l)=>l.map((p)=>W(s,p));path(w([[170,0],[330,0],[330,190],[170,190]]),1);g.fillStyle=C[s];g.globalAlpha=.88;g.fill();g.globalAlpha=1;ln(w([[170,0],[330,0],[330,190],[170,190]]),1);ln(w(three));ln(w(arc(250,190,60,0,6.284,60)));ln(w(arc(250,40,40,Math.PI,0,20)))}
ln([[0,0],[500,0],[500,LEN],[0,LEN]],1);ln([[0,LEN/2],[500,LEN/2]]);ln(arc(250,LEN/2,60,0,6.284,60),1);wall()}
