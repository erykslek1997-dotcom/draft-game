import os
# The stage for the real game, from the same sources as the mock-up. Run: python3 game.py -> src/broadcast/stage.js (do not edit that file by hand)
os.chdir(os.path.dirname(os.path.abspath(__file__)))
r=lambda n:open(n+'.js').read()
rig=r('rig').replace('__DRIBBLES__',''.join(r(n) for n in ['dribbles','passes','defense','boards','motion']))
cast=r('cast')
a="const kOf=";assert cast.count(a)==1
# the game's own men take the ten places before anything is worked out from their size
cast=cast.replace(a,"for(const id in WHO)WHO[id]=[...cast[id],colours[TEAM0[id]]];\nconst kOf=")
body=cast+r('moves')+rig+r('scene')+'const PLAY=null;\n'+r('scene-ball')+r('plays')+'const LC=[21,72],RC=[479,72];\n'+r('sheets')+r('sheets-game')+r('joy')
game=r('game').replace('__TV1__\n',r('tv-hall')).replace('__TV2__\n',r('tv-play')).replace('__TV3__\n',r('tv-words'))
# the game's own lettering
for a,b in [('400 12.5px Anton,Impact,sans-serif','800 14px "Barlow Condensed",Impact,sans-serif'),('400 ${z}px Anton,Impact,sans-serif','800 ${z*1.12}px "Barlow Condensed",Impact,sans-serif')]:body=body.replace(a,b);game=game.replace(a,b)
assert 'Anton' not in body+game
head="""/* oxlint-disable */
// Built by docs/mockups/season-2026-12-23/game.py from the broadcast mock-up. Change it there, not here.
const TEAM0={lil:'a',dre:'a',pie:'a',hor:'a',dun:'a',par:'b',car:'b',mar:'b',mob:'b',sha:'b'},LEN=940,X0=LEN-48,IDS=Object.keys(TEAM0);
export function createLab(cast,F,colours){const mix=(a,b,t)=>a+(b-a)*t,cl=(x,a,b)=>Math.max(a,Math.min(b,x)),ease=(x)=>x*x*(3-2*x);
"""
os.makedirs('../../../src/broadcast',exist_ok=True)
open('../../../src/broadcast/stage.js','w').write(head+body+game)
print(len(head+body+game))
