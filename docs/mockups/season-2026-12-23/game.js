// The stage of the real game: the same floor, figures and plays as in the mock-up, with the game's own ten men.
// It only draws. Which play, who is in which place and what is said comes from outside (src/broadcast/highlights.ts).
// one play: the sheet q.n run by side q.s, with these men in the attackers' and the defenders' places
function sheetOf(q){const B=Q.find((x)=>x.n==q.n),other=(s)=>s=='a'?'b':'a',turn=B.s!=q.s,l={...B,...q,o:B.s,raw:1};if(q.next===null)delete l.next;else if(B.next)l.next={...B.next,s:turn?other(B.next.s):B.next.s,o:B.next.s,...(q.next||{}),raw:1};return[l,{at:q.at,df:q.df,fd:q.fd,r:q.r,o:B.s}]}
// the ten on the floor: q.men puts others in the ten places, for good (rotations)
const dress=(men)=>{for(const id in men){const [n,h,w,num,url]=men[id];WHO[id]=[n,h,w,num,colours[TEAM0[id]]];if(typeof Image!='undefined')wear(id,url)}};
const build=(q,prev)=>{if(q.men)dress(q.men);const [l,o]=sheetOf(q);return prev?follow(prev.play,prev.t,l,{...o,keep:1}):both(l,o)};
return{Q,DIR,WHO,build,joy,dress,load,loaded,ballOf,paper,drawMan,drawBall,reachOf,palm,fan,line,rgb,SKIN,FACES,EYE,FLIP,inHand,dropAt,key}}
export function createStage(o){
// iPhones before iOS 16 have no rounded boxes on a canvas: plain ones there
const CP=CanvasRenderingContext2D.prototype;if(!CP.roundRect)CP.roundRect=CP.rect;
// o.flat: {w, h, r} draws everything into one picture of w × h at r dots to the pixel, and time moves only by advance()
const {cast,colours,faces,calm,root,flat}=o,LAB=createLab(cast,faces,colours);
const make=(t,css)=>{const e=document.createElement(t);e.style.cssText=css;return e},HALL=make('div','position:absolute;left:0;top:0;width:100%;height:100%;overflow:hidden;background:#14151A'),EL={tc:make('canvas','position:absolute;left:0;top:0;transform-origin:0 0;will-change:transform;max-width:none'),tf:make('canvas','position:absolute;left:0;top:0;transform-origin:0 0;will-change:transform;max-width:none')},cv=make('canvas','position:absolute;left:0;top:0;width:100%;height:100%');if(!flat){HALL.append(EL.tc,EL.tf);root.append(HALL,cv)}
const $=(i)=>EL[i],mix=(a,b,t)=>a+(b-a)*t,cl=(x,a,b)=>Math.max(a,Math.min(b,x)),ALL=IDS,C=colours,CALM=calm,W=(sd,p)=>sd=='a'?p:[500-p[0],LEN-p[1]],hoop=(sd)=>W(sd,[250,48]);
const P=Object.fromEntries(ALL.map((id)=>[id,[cast[id][0]]])),MAN=Object.fromEntries(ALL.map((id)=>[id,{}])),R={},FX=[],TR=[],ON=new Set(),nm=Object.fromEntries(ALL.map((id)=>[id,{classList:{contains:()=>ON.has(id)}}]));
const S={q:null,run:false,x:1,shk:0,st:0,ring:null,ck:1,clock:0,flat:!!flat},tvc={ox:0,y:LEN/2,v:0,net:0,sag:0,b:null,hs:'',q:2,ms:16,w:flat?.w||0,h:flat?.h||0},SV={el:.42,wp:385,wd:520,tx:240,tz:52},RIM=121/Math.cos(SV.el);let g=cv.getContext('2d'),last=0,PL=null;
__TV1__
__TV2__
__TV3__
LAB.paper(cv);
// something counted or was hit away
const hit=(e)=>{if(e.clank){tvc.sag=.36;tvc.hs=PL.end;return}tvc.hs=e.s;const H=hoop(e.s);if(e.t=='BLOCK'){const b=tvc.b||[250,H[1],80];S.shk=CALM?0:1;FX.push({burst:1,p:[...b],a:0,l:.5},{t:(e.word||'BLOCK')+'!',c:'#fff',a:0,l:1.35,p:[b[0],b[1],b[2]+46],z:.12})}else{tvc.net=1;tvc.sag=e.t?1:0;if(e.t){S.shk=CALM?0:1;FX.push({burst:1,p:[H[0],H[1],RIM],a:0,l:.5},{t:e.t+'!',c:'#E5C06A',a:0,l:1.35,p:[H[0],H[1]+(e.s=='a'?92:-92),RIM+30],z:.12})}else FX.push({t:'+'+e.pts,c:'#FFF8EA',a:0,l:1.5,p:[H[0],H[1]+(e.s=='a'?50:-50),RIM+44],z:.1})}};
const real=()=>PL.ev.filter((e)=>!e[1].clank),lastHit=()=>PL.last;
function draw(dt){if(!PL)return;if(flat){cv.width=Math.round(flat.w*flat.r);cv.height=Math.round(flat.h*flat.r);g.setTransform(flat.r,0,0,flat.r,0,0);return playTv(dt,flat.w,flat.h)}if(!tvc.w||++tvc.n>30){tvc.n=0;tvc.w=cv.clientWidth;tvc.h=cv.clientHeight}const W1=tvc.w,H1=tvc.h,r=Math.min(tvc.q,devicePixelRatio||1);if(!W1)return;if(dt>0)tvc.ms+=(Math.min(40,dt*1000)-tvc.ms)*.02;if(tvc.ms>23&&tvc.q>1){tvc.q=tvc.q>1.5?1.5:1;tvc.ms=16}if(cv.width!=Math.round(W1*r)||cv.height!=Math.round(H1*r)){cv.width=Math.round(W1*r);cv.height=Math.round(H1*r)}g.setTransform(r,0,0,r,0,0);playTv(dt,W1,H1)}
function spots(){for(const id in PL.men){const [x,d]=PL.men[id].spot(S.st);R[id]=[d,X0+x]}}
function step(dt){const t0=S.st,t=S.st=t0+dt;o.onStep?.(t0,t);if(S.over){if(t>PL.T+.9)S.st=PL.T+.9;spots();return}
if(t<PL.last){S.clock=Math.max(S.to,S.clock-dt*S.ck);o.onClock?.(S.clock)}
let n=-1;while(n<PL.say.length-1&&t>=PL.say[n+1][0])n++;if(n!=S.sn&&n>=0){S.sn=n;o.onSay?.(PL.say[n][1],!!PL.say[n][2],!!PL.say[n][3])}
let l=PL.lit[0];for(const x of PL.lit)if(t>=x[0])l=x;ON.clear();for(const id of l[1])ON.add(id);
for(const [w,e] of PL.ev)if(t0<w&&t>=w){hit(e);if(!e.clank)o.onEvent?.(e)}if(t0<PL.last&&t>=PL.last){S.clock=S.to;o.onClock?.(S.clock);o.onHit?.()}
let sl=1;for(const w of PL.slow)if(t>=w[0]&&t<w[1])sl=w[2];S.tg=CALM?1:sl;const rg=PL.rings.find((x)=>t>x[0]&&t<x[1]);S.ring=rg?rg[2]:null;spots();if(t>PL.out){S.over=true;o.onDone?.()}}
let raf=0,tm=1;const frame=(n)=>{raf=requestAnimationFrame(frame);const dt=Math.min(.04,(n-(last||n))/1000);last=n;if(!S.run||!PL)return;go(dt);draw(dt)},go=(dt)=>{tm+=((S.tg||1)-tm)*Math.min(1,dt*9);let left=dt*S.x*tm;while(left>0){const h=Math.min(.04,left);step(h);left-=h}};
let ro=null;if(!flat){LAB.FACES.on=()=>draw(0);raf=requestAnimationFrame(frame);ro=new ResizeObserver(()=>{tvc.w=0;draw(0)});ro.observe(root)}
return{lab:LAB,
// photos needed later on
preload(urls){urls.forEach(LAB.load)},
// after the buzzer: the five of side s are happy, everybody else goes home
joy({s,hero,say,men,title}){if(men)LAB.dress(men);this.on(LAB.joy(s,hero,say,title&&!CALM),0,0)},
// from and to: the game clock when the play starts and when the ball goes in. flow: it grows out of the play before it
play(q,{from,to,flow}={}){const was=PL,t=S.st;this.on(LAB.build(q,flow&&was?{play:was,t}:null),from,to)},
on(p,from,to){PL=p;for(const id of ALL)P[id][0]=LAB.WHO[id][0];PL.last=Math.max(...PL.ev.filter((e)=>!e[1].clank).map((e)=>e[0]),PL.hit||0);S.q={s:PL.end};S.st=PL.from||0;S.sn=-1;S.over=false;S.tg=1;tm=1;FX.length=TR.length=0;tvc.hs='';S.clock=from||0;S.to=to??0;S.ck=Math.max(0,(S.clock-S.to)/Math.max(.5,PL.last-S.st));o.onPlay?.(PL);o.onClock?.(S.clock);spots();draw(0)},
run(b){S.run=b;if(b)last=0},speed(x){S.x=x},skip(){if(PL&&!S.over)S.st<PL.last-1.6?S.st=PL.last-1.6:0},get state(){return{t:S.st,over:S.over,play:PL,S}},tick(dt){step(dt);draw(dt)},
// for a film: one frame on, slow motion and all. look = false only counts the time
canvas:cv,advance(dt,look=true){last+=dt*1000;S.run=true;go(dt);if(look)draw(dt)},
destroy(){cancelAnimationFrame(raf);ro?.disconnect();if(root)root.textContent=''}}}
