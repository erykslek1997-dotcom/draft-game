# How WELL did a defender guard? Truth (NBA.com matchups): offender points per 100 matchup possessions vs the offender's
# own season rate. Proxy (pbp only): per game, the defender's contact events say whom he guarded; those offenders' points
# in that game vs their season average, weighted by the share of contacts.
import csv, sys, collections, math
csv.field_size_limit(10**9)
pts_g = collections.defaultdict(collections.Counter); games = collections.defaultdict(set); name = {}
pairs_g = collections.defaultdict(lambda: collections.defaultdict(collections.Counter))  # defender -> game -> offender -> n
fga_g = collections.defaultdict(collections.Counter); fgm3 = collections.defaultdict(collections.Counter); fta_g = collections.defaultdict(collections.Counter)
for r in csv.DictReader(open(sys.argv[1], newline='', encoding='utf-8', errors='replace')):
    t = r['EVENTMSGTYPE']; a = r['EVENTMSGACTIONTYPE']; p1, p2, p3 = r['PLAYER1_ID'], r['PLAYER2_ID'], r['PLAYER3_ID']; g = r['GAME_ID']
    for pid, nm in ((p1, r['PLAYER1_NAME']), (p2, r['PLAYER2_NAME']), (p3, r['PLAYER3_NAME'])):
        if pid and pid != '0' and nm: name[pid] = nm; games[pid].add(g)
    d = (r['HOMEDESCRIPTION'] or '') + (r['VISITORDESCRIPTION'] or '')
    if t == '1': pts_g[p1][g] += 3 if '3PT' in d else 2; fga_g[p1][g] += 1
    elif t == '2': fga_g[p1][g] += 1
    elif t == '3':
        fta_g[p1][g] += 1
        if 'MISS' not in d: pts_g[p1][g] += 1
    if t == '6' and a in ('1', '2') and p2 and p2 != '0': pairs_g[p1][g][p2] += 1
    elif t == '2' and p3 and p3 != '0': pairs_g[p3][g][p1] += 1
    elif t == '5' and p2 and p2 != '0': pairs_g[p2][g][p1] += 1
ppg = {p: sum(pts_g[p].values()) / max(1, len(games[p])) for p in games}
tsa = {p: (sum(fga_g[p].values()) + 0.44 * sum(fta_g[p].values())) for p in games}
ts = {p: sum(pts_g[p].values()) / (2 * tsa[p]) if tsa[p] > 50 else None for p in games}
proxy = {}; proxy_ts = {}
for dfd, gm in pairs_g.items():
    num = den = 0.0; ns = nd = 0.0
    for g, offs in gm.items():
        tot = sum(offs.values())
        for o, n in offs.items():
            w = n / tot
            num += w * (pts_g[o][g] - ppg.get(o, 0)); den += w
            a_ = fga_g[o][g] + 0.44 * fta_g[o][g]
            if a_ > 0 and ts.get(o): ns += w * a_ * (pts_g[o][g] / (2 * a_) - ts[o]); nd += w * a_
    if den >= 25: proxy[dfd] = num / den; proxy_ts[dfd] = ns / nd if nd else 0
# truth
op = collections.Counter(); oposs = collections.Counter(); rows = []
for r in csv.DictReader(open(sys.argv[2], newline='', encoding='utf-8', errors='replace')):
    try: pp = float(r['partial_possessions'] or 0); pt = float(r['player_points'] or 0)
    except ValueError: continue
    op[r['person_id']] += pt; oposs[r['person_id']] += pp; rows.append((r['matchups_person_id'], r['person_id'], pp, pt))
rate = {o: op[o] / oposs[o] for o in oposs if oposs[o] > 200}
act = collections.Counter(); exp = collections.Counter(); poss = collections.Counter()
for dfd, o, pp, pt in rows:
    if o in rate: act[dfd] += pt; exp[dfd] += pp * rate[o]; poss[dfd] += pp
truth = {d: 100 * (act[d] - exp[d]) / poss[d] for d in poss if poss[d] >= 1500}
def corr(x, y):
    mx, my = sum(x) / len(x), sum(y) / len(y)
    return sum((a - mx) * (b - my) for a, b in zip(x, y)) / math.sqrt(sum((a - mx) ** 2 for a in x) * sum((b - my) ** 2 for b in y))
ids = [d for d in truth if d in proxy]
print('n', len(ids), 'r pts-vs-avg', round(corr([proxy[d] for d in ids], [truth[d] for d in ids]), 3), 'r TS-vs-avg', round(corr([proxy_ts[d] for d in ids], [truth[d] for d in ids]), 3))
# split-half reliability of the truth itself is the ceiling: odd vs even games
import json
# difficulty proxy (season contacts) as in pilot.py
pairs = collections.defaultdict(collections.Counter)
for dfd, gm in pairs_g.items():
    for g, offs in gm.items(): pairs[dfd].update(offs)
diff = {d: sum(ppg.get(o, 0) * n for o, n in c.items()) / sum(c.values()) for d, c in pairs.items() if sum(c.values()) >= 60}
season = sys.argv[3]
dk = {x['name']: x['ddpm'] for x in json.load(open('darko.json')) if x['season'] == season}
out = [{'name': name[d], 'truth': truth[d], 'diff': diff[d], 'ddpm': dk[name[d]]} for d in truth if d in diff and name.get(d) in dk]
json.dump(out, open(f'q_{season}.json', 'w'))
print('joined', len(out))
