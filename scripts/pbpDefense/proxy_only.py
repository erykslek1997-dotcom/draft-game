import csv, sys, collections, json
csv.field_size_limit(10**9)
pts = collections.Counter(); games = collections.defaultdict(set); name = {}; pairs = collections.defaultdict(collections.Counter)
for r in csv.DictReader(open(sys.argv[1], newline='', encoding='utf-8', errors='replace')):
    t = r['EVENTMSGTYPE']; a = r['EVENTMSGACTIONTYPE']; p1, p2, p3 = r['PLAYER1_ID'], r['PLAYER2_ID'], r['PLAYER3_ID']
    for pid, nm in ((p1, r['PLAYER1_NAME']), (p2, r['PLAYER2_NAME']), (p3, r['PLAYER3_NAME'])):
        if pid and pid != '0' and nm: name[pid] = nm; games[pid].add(r['GAME_ID'])
    d = (r['HOMEDESCRIPTION'] or '') + (r['VISITORDESCRIPTION'] or '')
    if t == '1': pts[p1] += 3 if '3PT' in d else 2
    elif t == '3' and 'MISS' not in d: pts[p1] += 1
    elif t == '6' and a in ('1', '2') and p2 and p2 != '0': pairs[p1][p2] += 1
    elif t == '2' and p3 and p3 != '0': pairs[p3][p1] += 1
    elif t == '5' and p2 and p2 != '0': pairs[p2][p1] += 1
ppg = {p: pts[p] / max(1, len(games[p])) for p in games}
pos = json.load(open(sys.argv[2]))
rows = [(name[d], sum(ppg.get(o, 0) * n for o, n in c.items()) / sum(c.values()), sum(c.values())) for d, c in pairs.items() if sum(c.values()) >= 60 and name.get(d) in pos]
for g in (('PG', 'SG'), ('SF', 'PF'), ('C',)):
    sub = sorted([x for x in rows if pos[x[0]] in g], key=lambda x: -x[1])
    print(g, len(sub), 'top:', ', '.join(f'{n} {v:.1f}' for n, v, _ in sub[:12]))
    for want in sys.argv[3].split(','):
        for i, x in enumerate(sub):
            if x[0] == want: print(f'   {want}: {x[1]:.1f}, rank {i+1}/{len(sub)}')
