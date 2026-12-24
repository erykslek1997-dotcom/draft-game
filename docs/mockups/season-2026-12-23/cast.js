// Who is in the lab: name, height in inches, width, number, colour. kOf: how big he is drawn.
const RIM=121,RED='#A32B22',PINK='#C94473';
const WHO={lil:['Lillard',74,.98,0,PINK],dre:['Drexler',79,1,22,PINK],pie:['Pierce',79,1.08,34,PINK],hor:['Horford',81,1.1,42,PINK],dun:['Duncan',83,1.1,21,PINK],par:['Parker',74,.94,9,RED],car:['Carter',78,1,15,RED],mar:['Pippen',80,.98,33,RED],mob:['Mobley',83,.94,4,RED],sha:['Shaq',85,1.36,34,RED]};
const kOf=(i)=>.88+(WHO[i][1]-74)*.0215;
