// Sheets only the game uses: everyday baskets the mock-up has no play for. Each is a play from sheets.js with another ending.
{const from=(n,o,d,m)=>{const q=Q.find((x)=>x.n==n),{next,...r}=q;Q.push({...r,k:q.k.map((k)=>[...k]),...o});DIR[o.n]={...DIR[n],...d};const l=Q[Q.length-1];if(m)for(const i in m)l.k[i][3]=m[i]};
from('Pull-up three',{n:'Pull-up jumper',pts:2,w:'18 feet, unassisted'},{at:{2:{0:[186,206]}}},{1:'Shaq gives him the middle.',2:'He takes it...'});
from('Pick and pop',{n:'Elbow jumper',pts:2,w:'17 feet, assist Lillard'},{at:{2:{3:[212,268]},3:{3:[184,222]},4:{3:[178,212]}},da:{4:{3:[222,166]}}},{3:'He’s open at the elbow!'});
from('Good defense',{n:'Floater',pts:2,blk:null,reb:null,w:'9 feet, unassisted'},{da:{2:{4:[214,96]}}},{0:'Parker calls Shaq up to screen.',2:'Duncan drops back...',3:'He floats it up...'});
from('Block at the rim',{n:'Drive',pts:2,blk:null,reb:null,w:'At the rim, unassisted'},{fin:'solo',mv:'Layup'},{});
from('Good defense',{n:'Off the screen',pts:2,blk:null,reb:null,log:'Drive off the screen',w:'At the rim, unassisted'},{fin:'solo',mv:'Layup',da:{2:{4:[214,96]}}},{0:'Parker calls Shaq up to screen.',2:'He turns the corner!'});
from('Isolation',{n:'Jab and go',pts:2,log:'Drive one on one',w:'At the rim, unassisted'},{fin:'solo',mv:'Layup'},{1:'One jab... and he’s gone!'});
{const q=Q.find((x)=>x.n=='Jumped the pass').next;Q.push({...q,g:3,n:'Breakaway',k:q.k.map((k)=>[...k])});DIR.Breakaway={...DIR['Jumped the pass 2']};Q[Q.length-1].k[1][3]='Nobody can catch him.'}
{const q=Q.find((x)=>x.n=='Stripped in the post').next;Q.push({...q,g:3,n:'Corner on the break',k:q.k.map((k)=>[...k])});DIR['Corner on the break']={...DIR['Stripped in the post 2']}}}
