import json,base64
# Live game stage, moving mock-up (2026-12-23). Run: python3 live.py -> live.html
import os
os.chdir(os.path.dirname(os.path.abspath(__file__)));D='';R='../../../'
ids=json.load(open(R+'src/data/headshotIds.json'))
N=dict(lil='Damian Lillard',dre='Clyde Drexler',pie='Paul Pierce',hor='Al Horford',dun='Tim Duncan',par='Tony Parker',car='Vince Carter',mar='Scottie Pippen',mob='Evan Mobley',sha="Shaquille O'Neal")
F={k:'data:image/png;base64,'+base64.b64encode(open(R+f'public/headshots/{ids[n]}.png','rb').read()).decode() for k,n in N.items()}
print({k:len(v) for k,v in F.items()})
open(D+'live.html','w').write(open('live.src.html').read().replace('__FACES__',json.dumps(F)).replace('__LAB__',(open('cast.js').read()+open('moves.js').read()+open('rig.js').read()+open('scene.js').read()+open('scene-play.js').read()+open('scene-ball.js').read()+open('plays.js').read()).replace('__DRIBBLES__',''.join(open(n+'.js').read() for n in ['dribbles','passes','defense','boards','motion']))).replace('__SHEETS__\n',open('sheets.js').read()).replace('__TV1__\n',open('tv-hall.js').read()).replace('__TV2__\n',open('tv-play.js').read()).replace('__TV3__\n',open('tv-words.js').read()))
