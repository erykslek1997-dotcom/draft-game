// ---- after the last buzzer: the five who won run to the middle and jump, the others walk off
// one jump on the spot, both arms up. He stands on both feet before it and after it
Man.prototype.hop=function(t,h=20,X=key(this.m.px,t),D=key(this.m.dp,t),face=.4,one=0){const L=.46,up=t+.12,dn=up+L,g=face<0?-1:1;
this.keys('px',[[t,X],[dn+.14,X]]).keys('dp',[[t,D],[dn+.14,D]]).keys('c',[[t,.2],[up-.03,.5],[up+.08,.04],[dn-.04,.08],[dn+.08,.44]]).keys('a',[[t,.04*g],[up,.1*g],[dn,-.03*g]]).keys('tw',[[t,face],[dn+.14,face]]);
this.keys('h0',[[t,[-14,2]],[up-.02,[-17,12]],[up+.14,[-14,-38]],[dn,[-13,-40]],[dn+.1,[-16,-26]]]).keys('h1',one?[[t,[16,8]],[up-.02,[20,14]],[up+.14,[24,-12]],[dn-.1,[19,-4]],[dn+.1,[21,8]]]:[[t,[16,2]],[up-.02,[18,12]],[up+.14,[17,-38]],[dn,[16,-40]],[dn+.1,[18,-26]]]);
this.feat('air',up-.7,dn+.7,[up,dn,h]);[0,1].forEach((n)=>{const s=n?1:-1,l=this.m['f'+n].filter(Array.isArray).pop();if(l)l[2]=up;this.foot(n,[{t:up+L*.5,x:s*6,y:5},[X+s*10,dn,dn+9,D+(n?-2:2)]])});this.end=dn+.14;return this};
// s: who won. hero: who the others run to. say: what is said. title: the trophy, with confetti
const joy=(s,hero,say,title)=>{const T=title?6.4:4.6,C=FAR/2,men={},won=IDS.filter((id)=>TEAM0[id]==s),lost=IDS.filter((id)=>TEAM0[id]!=s);if(!won.includes(hero))hero=won[0];
{const m=new Man(hero),x=C,d=286;m.run([[-.6,x-70,d-14],[.35,x,d]],{});let t=.42;while(t<T+.2){m.hop(t,24,x,d,.25);t+=.74}men[hero]=m}
won.filter((id)=>id!=hero).forEach((id,i)=>{const [x0,d0,x1,d1,at]=[[-196,330,-44,300,.95],[186,322,46,298,1.05],[-150,176,-27,238,1.2],[172,170,33,240,1.35]][i],m=new Man(id);m.run([[-.7,C+x0,d0],[at,C+x1,d1]],{});const f=x1<0?.6:-.6;let t=at+.08,n=0;while(t<T+.2){m.hop(t,17+(i*5)%9,C+x1,d1,f,(i+n++)%3==0);t+=.68+.05*((i*7)%4)}men[id]=m});
// nobody runs any more: one holds his head, the others go
lost.forEach((id,i)=>{const [x0,d0,x1,d1]=[[-176,120,-330,76],[-214,392,-330,424],[176,398,322,430],[232,228,352,176],[128,84,262,52]][i],m=new Man(id);const g=x1<x0?-1:1;if(i==4){const M=MVN('After a miss');m.wait(-.6,.3,'rest',.6,C+x0,d0);m.clip(M,{t:-.3,from:.62,to:M.T,dx:C+x0-key(M.px,1.4),D:d0});m.wait(M.T-.25,T+1,'rest',.4)}else{m.wait(-.6,.3+i*.16,'rest',-.4*g,C+x0,d0);m.run([[.36+i*.16,C+x0,d0],[T+1,C+x1,d1]],{low:.05,lean:.24})}men[id]=m});
const b=[C+120,150,BR];return{joy:title?2:1,men:Object.fromEntries(IDS.map((id)=>[id,new Track([-9,men[id]])])),ball:[['in',-1,99,b,b,0]],say:[[.05,say[0],1,say[1]]],ev:[],lit:[[0,[hero]]],slow:[],wide:[[0,1],[1.2,.86],[T,.82]],rings:[],cam:[[0,C-10],[T,C+8]],end:s,hit:0,out:T,T,from:0,got:null}};
