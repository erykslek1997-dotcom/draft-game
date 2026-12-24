// where the ball is at t: who has it, or from where to where it flies
const ballOf=(P,t)=>{let i=0;while(i<P.ball.length-1&&t>=P.ball[i+1][1])i++;const s=P.ball[i];return{s,i,u:cl((t-s[1])/(s[2]-s[1]),0,1),prev:P.ball[i-1]}};
// the ball in his hand: [from his hips along the floor, up, the same in his own picture (it is a mirror when he attacks left)]
const inHand=(P,id,t,how)=>{const M=P.men[id],m=M.at(t),q=M.pose(t),L=M.loc(t),off=t-L,f=M.flip(t)?-1:1,D=m.dr,own=(x,y)=>[(x-q.X)*f,y,x-q.X],bt=(s)=>{const o=beat(m,s);return[q.X+o.x*q.k,o.y*q.k]},hd=(h)=>held(m,id,L,h,q);if(how=='bt'){const p=bt(L);if(D.start!=null&&L-D.start<.16){const h=hd('two'),v=ease((L-D.start)/.16);return own(mix(h[0],p[0],v),mix(h[1],p[1],v))}return own(...p)}
const h=how=='h0'||how=='h1'?how:'two',p=hd(h),s=P.ball.find((b)=>b[0]==how&&b[3]==id&&t>=b[1]-1e-6&&t<=b[2]+1e-6),pr=s&&P.ball[P.ball.indexOf(s)-1];if(pr&&pr[3]==id&&s[4]==null&&t-s[1]<.16){const o=pr[0]=='bt'&&D?bt(pr[2]-off):'two h0 h1'.includes(pr[0])?hd(pr[0]):p,v=ease((t-s[1])/(pr[0]=='bt'?.16:.09)>1?1:(t-s[1])/(pr[0]=='bt'?.16:.09));return own(mix(o[0],p[0],v),mix(o[1],p[1],v))}return own(...p)};
// through the net and down: how high, t after it went in
const dropAt=(x)=>{if(x<.16)return RIM-34*x/.16;const y=x-.16,T=.42;return y<T?(RIM-34-BR)*(1-(y/T)**2)+BR:BR+Math.abs(Math.sin((y-T)*7.4))*24*Math.exp(-(y-T)*2.2)};
