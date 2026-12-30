import sys,re,collections
D=collections.defaultdict(list)
for f in sys.argv[1:]:
    for l in open(f):
        m=re.match(r'(\w+) seed (\d+) level (\S+): place (\d+), overall ([\d.]+), caps \d+ \| rivals (\d+) / (\d+) / (\d+)',l)
        if m: D[(m[3],m[1])].append((int(m[4]),float(m[5]),int(m[7]),int(m[8])))
for k,v in sorted(D.items()):
    p=sorted(x[0] for x in v); n=len(p); print(k,'n',n,'median place',p[n//2],'1st %d%%'%(100*p.count(1)/n),'top4 %d%%'%(100*sum(x<=4 for x in p)/n),'bottom4 %d%%'%(100*sum(x>=13 for x in p)/n),'overall %.1f'%(sum(x[1] for x in v)/n),'rivals median %.1f best %.1f'%(sum(x[2] for x in v)/n,sum(x[3] for x in v)/n))
