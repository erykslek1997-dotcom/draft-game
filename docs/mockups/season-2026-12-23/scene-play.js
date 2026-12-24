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
