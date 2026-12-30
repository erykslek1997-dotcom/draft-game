"""accept.py <cutouts dir> <date> <key=Player> ...: put accepted comic cutouts into the game. Run from the repo root."""
import sys,json,os,re
from PIL import Image
src,date=sys.argv[1:3]; p='src/data/headshotIds.json'; raw=open(p).read(); I=json.loads(raw); R='docs/mockups/comics/README.md'; M='docs/mockups/photos-commons/brakujace.md'
for a in sys.argv[3:]:
    k,n=a.split('=',1); I.setdefault(n,'comic-'+k); f=f'public/headshots/{I[n]}.png'
    Image.open(f'{src}/{k}.png').convert('RGBA').quantize(200,method=Image.Quantize.FASTOCTREE,dither=0).save(f,optimize=True)
    s=open(R).read(); open(R,'w').write(re.sub(rf'\| {re.escape(n)} \|.*\n','',s)+f'| {n} | {I[n]}.png | {date} |\n')
    L=open(M).readlines(); open(M,'w').writelines(x for x in L if f'| {n} |' not in x); print(n,f,os.path.getsize(f))
open(p,'w').write(json.dumps(dict(sorted(I.items())),indent=2,ensure_ascii=False)+('\n' if raw.endswith('\n') else ''))
print('left',sum(1 for x in open(M) if re.match(r'\| \d',x)))
