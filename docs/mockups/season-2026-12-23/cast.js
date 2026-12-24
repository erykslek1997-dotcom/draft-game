// Who is in the lab: name, height in inches, width, number, colour. kOf: how big he is drawn.
const RIM=121,RED='#A32B22',PINK='#C94473';
const WHO={lil:['Lillard',74,.98,0,PINK],dre:['Drexler',79,1,22,PINK],pie:['Pierce',79,1.08,34,PINK],hor:['Horford',81,1.1,42,PINK],dun:['Duncan',83,1.1,21,PINK],par:['Parker',74,.94,9,RED],car:['Carter',78,1,15,RED],mar:['Pippen',80,.98,33,RED],mob:['Mobley',83,.94,4,RED],sha:['Shaq',85,1.36,34,RED]};
// the names the sheets are written with: WHO can be somebody else (the game puts its own ten men in these places)
const BASE=Object.fromEntries(Object.keys(WHO).map((id)=>[id,WHO[id][0]]));
const kOf=(i)=>.88+(WHO[i][1]-74)*.0215;
// how a man finishes and how he is happy: the same rule for everybody, from his height and his name, so it is always the same for him
const HASH=(id,k)=>{let h=7*k+3;for(const c of WHO[id][0])h=(h*31+c.charCodeAt(0))%9973;return h},PICK=(id,k,l)=>l[HASH(id,k)%l.length],
DUNKS=(id)=>WHO[id][1]<77?'One-hand dunk':PICK(id,1,WHO[id][1]>80?['One-hand dunk','Tomahawk','Reverse']:['Windmill','Tomahawk','Reverse','One-hand dunk']),
JOY3=(id)=>PICK(id,307,['After a three','Arms up','Shrug','Hand to the ear']),JOYD=(id)=>PICK(id,411,['After a dunk','Arms wide','Louder']);
