// ---- the page of the lab
paper($('c'));FACES.on=()=>dirty=1;
let dirty=1,mv=0,who='',t=0,spd=1,run=true,ghosts=false,cam=null,lastT=0;
const M=()=>MV[mv],ID=()=>who||M().w;
function zoomAt(m,id,t,W,H){if(m.cam)return m.z||1.42;const X=pose(m,id,t).X,sh=m.ball.find((x)=>x[0]=='shot'),a=ease(cl((X+190)/100,0,1)),b=sh?ease(cl((t-sh[1]+.1)/.45,0,1)):0,z=mix(m.foe?1.04:1.22,1,a),fit=Math.min(1,W/(H/204)/(78-X));return mix(z,Math.min(z,fit),b)}
function view(m,id,t){if(m.cam)return key(m.cam,t);const p=pose(m,id,t),b=ballAt(m,id,t),sh=m.ball.find((x)=>x[0]=='shot'||x[0]=='bank'),x=sh?mix(p.X,(p.X-34+44)/2-52,ease(cl((t-sh[1]+.1)/.45,0,1))):p.X;return Math.min(x+52,-46)}
const sh2=document.createElement('canvas'),s2=sh2.getContext('2d');
function sheet2(f){const M=g.getTransform(),q=g;if(sh2.width!=cvs.width||sh2.height!=cvs.height){sh2.width=cvs.width;sh2.height=cvs.height}s2.setTransform(1,0,0,1,0,0);s2.clearRect(0,0,sh2.width,sh2.height);s2.setTransform(M);g=s2;drawMan(f);g=q;return()=>{g.save();g.setTransform(1,0,0,1,0,0);g.globalAlpha=f.m.al||.5;g.drawImage(sh2,0,0);g.restore()}}
function draw(){const W=cvs.clientWidth,H=cvs.clientHeight,r=Math.min(2,devicePixelRatio||1);if(cvs.width!=Math.round(W*r)||cvs.height!=Math.round(H*r)){cvs.width=Math.round(W*r);cvs.height=Math.round(H*r)}const m=M(),id=ID(),s=H/204*zoomAt(m,id,t,W,H),x0=view(m,id,t),X=(x)=>W/2+(x-x0)*s;g.setTransform(r,0,0,r,0,0);const fy=H*.885;
g.fillStyle='#14151A';g.fillRect(0,0,W,H);
for(let q=0;q<5;q++)for(let i=-24;i<24;i++){const n=(i*37+q*91+4000)%7,cx=X(i*21+(q%2)*10-60+(x0+60)*.35),cy=fy-(62+q*26)*s;if(cx<-20||cx>W+20)continue;g.fillStyle=['#262932','#20232B','#2F2729','#33291F','#3A1F2C','#3A1B19','#3E3B34'][n];g.beginPath();g.arc(cx,cy,7*s,0,7);g.fill();g.fillRect(cx-9*s,cy+6*s,18*s,24*s)}
g.fillStyle='#0B0D11';g.fillRect(0,fy-46*s,W,24*s);g.fillStyle='#E5C06A';g.fillRect(0,fy-46*s,W,1.5);g.fillStyle='#C89860';g.fillRect(0,fy-22*s,W,H);g.fillStyle='#D0A169';g.fillRect(0,fy-12*s,W,12*s);g.fillStyle='#BE8D57';g.fillRect(0,fy+14*s,W,20*s);
g.strokeStyle=CR;g.lineWidth=2;g.beginPath();g.moveTo(X(48)+14*s,fy-22*s);g.lineTo(X(48)-22*s,H);g.stroke();
g.save();g.translate(X(0),fy);g.scale(s,s);const hm=m.foe&&m.foe.hit?m.foe:m,net=hm.ball.find((b)=>'net drop shot bank'.includes(b[0]))||['none',99,99],tn=t-('net drop'.includes(net[0])?net[1]:net[2]),nt=tn>0&&tn<.7?Math.sin(tn*22)*5*Math.exp(-tn*5):0,sg=hm.hit&&t>hm.hit?Math.abs(Math.cos((t-hm.hit-(hm.hang?hm.hang[1]-hm.hit:0))*20))*6*Math.exp(-Math.max(0,t-hm.hit-(hm.hang?hm.hang[1]-hm.hit:.08))*6):0,ck=m.clank&&t>m.clank?Math.abs(Math.sin((t-m.clank)*24))*2.6*Math.exp(-(t-m.clank)*6):0;
const p=pose(m,id,t),b=ballAt(m,id,t);
for(const [x,z,w] of [[p.X,p.z,16*p.w],b?[b[0],b[1],7]:null].filter(Boolean)){g.beginPath();g.ellipse(x,1,w*(1-Math.min(.45,z/260)),w*.2,0,0,7);g.fillStyle='rgba(60,30,8,.38)';g.fill()}
rimBack(sg+ck,nt);
if(ghosts)for(let q=0;q<9;q++){const u=m.T*(.04+q*.085);const o=pose(m,id,u);g.save();g.globalAlpha=.2;g.translate(o.X,-o.z);g.scale(o.k,o.k);drawMan(o);g.restore()}
for(const o of [m.foe,m.foe2])if(o){const f=pose(o,o.w,t);g.beginPath();g.ellipse(f.X,1,16*f.w*(1-Math.min(.45,f.z/260)),3.2*f.w,0,0,7);g.fillStyle='rgba(60,30,8,.2)';g.fill();g.save();g.translate(f.X,-f.z);g.scale(f.k,f.k);const G0=sheet2(f);g.restore();G0();if(m.foe2&&o==m.foe&&b)drawBall(b,-b[0]*.09)}
const fly=b&&m.ball.filter((q)=>t>=q[1]).pop(),front=fly&&('two h0 h1'.includes(fly[0])||'shot bank'.includes(fly[0])&&t-fly[1]<.12||m.front&&fly[0]=='loose'||m.clank&&fly[0]=='in'||m.touch&&fly[0]=='air'&&t>=m.touch-.12),bt=fly&&fly[0]=='bt',B=p.beat,behind=front&&p.tw<-.1&&!m.touch||bt&&(B.kind=='back'||B.kind=='legs'&&B.u>.4||B.kind=='gels'&&B.u<.46||B.from==1&&B.to==1&&p.tw>.6);
if(b&&!front&&fly[0]!='dr'&&!bt&&!m.foe2)drawBall(b,-b[0]*.09);if(b&&!front&&fly[0]!='dr'&&!bt&&b[1]<RIM+4&&t>('net drop'.includes(net[0])?net[1]:net[2]))rimHalf(1,sg+ck,nt);
if(b&&behind)drawBall(b,-b[0]*.09);
g.save();g.translate(p.X,-p.z);g.scale(p.k,p.k);drawMan(p);g.restore();
if(m.clap&&t>=m.clap&&t<m.clap+.2){const u=(t-m.clap)/.2;g.save();g.lineCap='round';g.globalAlpha=1-u*u;for(let i=0;i<7;i++){const q=(i+.5)/7*2*Math.PI,r=8+10*u;line([[m.at[0]+Math.cos(q)*r,m.at[1]+4+Math.sin(q)*r],[m.at[0]+Math.cos(q)*(r+5*(1-u)),m.at[1]+4+Math.sin(q)*(r+5*(1-u))]],2,CR)}g.restore()}
if(b&&(front&&!behind||fly[0]=='dr'||bt&&!behind))drawBall(b,-b[0]*.09);rimHalf(1,sg+ck,nt);
if(b&&bt&&!behind){const n=B.u<.5?B.from:B.to;if(n==(p.tw>=0?0:1)||Math.abs(p.tw)<.6){g.save();g.translate(p.X,-p.z);g.scale(p.k,p.k);g.lineCap='round';{const h=palm(p,n,reachOf(p,n)),c=rgb(SKIN[id]||[150,104,72]);line(h,4.6*p.w**.5,c);fan(p,n,h,c)}g.restore()}}
if(b&&front&&!behind&&'h0 h1'.includes(fly[0])){g.save();g.translate(p.X,-p.z);g.scale(p.k,p.k);const n=fly[0]=='h1'?1:0,a=reachOf(p,n);if(fly[0]!='two'){line(palm(p,n,a),4.2*p.w**.5,rgb(SKIN[id]||[150,104,72]))}g.restore()}
g.restore()}
const pick=(i)=>{mv=i;t=0;dirty=1;run=true;$('p').textContent='Pauza';$('n').innerHTML=`<b>${i+1}</b>${MV[i].n}`;$('d').textContent=MV[i].d;document.querySelectorAll('.l button').forEach((b)=>b.classList.toggle('on',+b.dataset.i==i));if(!who)$('w').options[0].textContent='Zawodnik: '+WHO[MV[i].w][0]};
$('m').innerHTML=[...new Set(MV.map((m)=>m.g))].map((q)=>`<h2>${q}</h2><div class="l">${MV.map((m,i)=>m.g==q?`<button data-i="${i}"><b>${i+1}</b>${m.n}${m.ok?' <i>✓</i>':''}</button>`:'').join('')}</div>`).join('')+(Object.keys(NEXT).length?'<h2>W kolejce</h2>':'')+Object.entries(NEXT).map(([a,l])=>`<p class="q"><b>${a}:</b> ${l.join(', ')}.</p>`).join('');
document.querySelectorAll('.l button').forEach((b)=>b.onclick=()=>pick(+b.dataset.i));$('w').innerHTML='<option value="">Zawodnik</option>'+Object.entries(WHO).map(([k,v])=>`<option value="${k}">${v[0]}</option>`).join('');$('w').onchange=(e)=>{who=e.target.value;dirty=1;if(!who)pick(mv)};
$('p').onclick=()=>{run=!run;$('p').textContent=run?'Pauza':'Graj'};$('g').onclick=()=>{ghosts=!ghosts;$('g').classList.toggle('on',ghosts);dirty=1};$('s').oninput=(e)=>{run=false;$('p').textContent='Graj';t=e.target.value/1000*M().T;dirty=1};
document.querySelectorAll('[data-x]').forEach((b)=>b.onclick=()=>{spd=+b.dataset.x;document.querySelectorAll('[data-x]').forEach((q)=>q.classList.toggle('on',q==b));if(!run)$('p').click()});document.querySelector('[data-x="1"]').classList.add('on');
new ResizeObserver(()=>dirty=1).observe(cvs);pick(0);
requestAnimationFrame(function f(n){const dt=Math.min(.05,(n-(lastT||n))/1000);lastT=n;if(run){t+=dt*spd;if(t>M().T+.5)t=0;$('s').value=Math.min(1000,t/M().T*1000);dirty=1}if(dirty){dirty=0;draw();const f=run?Math.max(1-t/(.16*spd),(t-M().T-.5+.2*spd)/(.2*spd)):0;if(f>0){g.setTransform(1,0,0,1,0,0);g.globalAlpha=Math.min(1,f);g.fillStyle='#0B0D11';g.fillRect(0,0,cvs.width,cvs.height);g.globalAlpha=1}}requestAnimationFrame(f)});
window.__lab={palm,view,zoomAt,dbg:()=>DBG,headOf,MV,WHO,pose,ballAt,reachOf,kOf,RIM,set:(i,x)=>{pick(i);run=false;t=x;draw()}};
}
