# Star-vs-defender on/off from reconstructed lineups: for each defender X and opposing scorer Y, Y's points per 36 with X on
# the floor vs X off (Y on in both), weighted by how often X guarded Y (contact events). Validated vs NBA.com points vs expected.
import csv, sys, collections, math, json
csv.field_size_limit(10**9)
def secs(s):
    m, x = s.split(':'); return int(m) * 60 + float(x)
games = collections.defaultdict(list); name = {}
for r in csv.DictReader(open(sys.argv[1], newline='', encoding='utf-8', errors='replace')):
    games[r['GAME_ID']].append(r)
shared = collections.defaultdict(float); pts_on = collections.defaultdict(float)   # (X,Y)
ytime = collections.Counter(); ypts = collections.Counter()
contacts = collections.defaultdict(collections.Counter)
bad = 0
for g, evs in games.items():
    byp = collections.defaultdict(list)
    for r in evs: byp[int(r['PERIOD'])].append(r)
    for per, pe in byp.items():
        first = {}; team = {}
        for r in pe:
            t = r['EVENTMSGTYPE']
            for k, role in (('1', 'out' if t == '8' else 'x'), ('2', 'in' if t == '8' else 'x'), ('3', 'x')):
                pid = r[f'PLAYER{k}_ID']; tid = r[f'PLAYER{k}_TEAM_ID']
                if not pid or pid == '0' or not tid or r[f'PERSON{k}TYPE'] not in ('4', '5'): continue
                name[pid] = r[f'PLAYER{k}_NAME']; team[pid] = tid
                if pid not in first: first[pid] = role
        floor = collections.defaultdict(set)
        for pid, role in first.items():
            if role != 'in': floor[team[pid]].add(pid)
        if len(floor) != 2 or any(len(v) != 5 for v in floor.values()): bad += 1; continue
        last = 720.0 if per <= 4 else 300.0
        for r in pe:
            now = secs(r['PCTIMESTRING']); dt = last - now; last = now
            if dt > 0:
                tids = list(floor)
                for a, b in ((0, 1), (1, 0)):
                    for y in floor[tids[a]]:
                        ytime[y] += dt
                        for x in floor[tids[b]]: shared[(x, y)] += dt
            t = r['EVENTMSGTYPE']; a_ = r['EVENTMSGACTIONTYPE']; p1, p2, p3 = r['PLAYER1_ID'], r['PLAYER2_ID'], r['PLAYER3_ID']
            d = (r['HOMEDESCRIPTION'] or '') + (r['VISITORDESCRIPTION'] or '')
            p = 0
            if t == '1': p = 3 if '3PT' in d else 2
            elif t == '3' and 'MISS' not in d: p = 1
            if p and p1 in team:
                ypts[p1] += p
                for tid, s in floor.items():
                    if tid != team[p1]:
                        for x in s: pts_on[(x, p1)] += p
            if t == '6' and a_ in ('1', '2') and p2 and p2 != '0': contacts[p1][p2] += 1
            elif t == '2' and p3 and p3 != '0': contacts[p3][p1] += 1
            elif t == '5' and p2 and p2 != '0': contacts[p2][p1] += 1
            if t == '8' and p1 in team and p2 and p2 != '0':
                tid = r['PLAYER1_TEAM_ID']; floor[tid].discard(p1); floor[tid].add(p2); team[p2] = tid
print('periods skipped', bad, file=sys.stderr)
K = float(sys.argv[4]) if len(sys.argv) > 4 else 600.0   # shrink seconds
eff = {}
for x, c in contacts.items():
    tot = sum(c.values())
    if tot < 60: continue
    num = den = 0.0
    for y, n in c.items():
        on_t = shared.get((x, y), 0); off_t = ytime[y] - on_t
        if on_t < 300 or off_t < 300: continue
        on_r = pts_on[(x, y)] / on_t * 2160; off_r = (ypts[y] - pts_on[(x, y)]) / off_t * 2160
        rel = min(on_t, off_t) / (min(on_t, off_t) + K)   # shrink small samples
        num += n * rel * (on_r - off_r); den += n
    if den: eff[name[x]] = num / den
json.dump(eff, open(f'onoff_{sys.argv[3]}.json', 'w'))
q = {r['name']: r for r in json.load(open(f'q_{sys.argv[3]}.json'))}
pos = json.load(open('pos.json'))
def corr(x, y):
    mx, my = sum(x) / len(x), sum(y) / len(y)
    return sum((a - mx) * (b - my) for a, b in zip(x, y)) / math.sqrt(sum((a - mx) ** 2 for a in x) * sum((b - my) ** 2 for b in y))
for lab, f in (('all', lambda n: True), ('perimeter', lambda n: pos.get(n) in ('PG', 'SG', 'SF'))):
    ids = [n for n in eff if n in q and f(n)]
    print(lab, 'n', len(ids), 'r onoff vs truth', round(corr([eff[n] for n in ids], [q[n]['truth'] for n in ids]), 3))
