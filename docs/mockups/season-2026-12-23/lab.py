import json,re,os,subprocess
# Animation lab (2026-12-23). Run: python3 lab.py -> lab.html. The moves are in moves.js, dribbles.js, passes.js, defense.js, boards.js and motion.js, the figure in rig.js, the page in labui.js.
os.chdir(os.path.dirname(os.path.abspath(__file__)))
src=open('live.py').read().split("open(D+'live.html'")[0].replace("os.chdir(os.path.dirname(os.path.abspath(__file__)));","")
exec(src)
open('lab.html','w').write(open('lab.src.html').read().replace('__FACES__',json.dumps(F)).replace('__CAST__',open('cast.js').read()).replace('__MOVES__',open('moves.js').read()).replace('__RIG__',open('rig.js').read()).replace('__UI__',open('labui.js').read()).replace('__DRIBBLES__',open('dribbles.js').read()+open('passes.js').read()+open('defense.js').read()+open('boards.js').read()+open('motion.js').read()))
