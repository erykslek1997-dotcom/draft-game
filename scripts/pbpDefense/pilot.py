# Pilot: can play-by-play "contact events" (defensive fouls, blocks, steals: a defender-offender pair) recover who a
# defender guarded? Validated against NBA.com matchup minutes for the same season.
import csv, sys, collections, math
pbp_path, mu_path = sys.argv[1], sys.argv[2]
csv.field_size_limit(10**9)
pts = collections.Counter(); games = collections.defaultdict(set); name = {}
pairs = collections.defaultdict(collections.Counter)  # defender -> offender -> events
for r in csv.DictReader(open(pbp_path, newline='', encoding='utf-8', errors='replace')):
    t = r['EVENTMSGTYPE']; a = r['EVENTMSGACTIONTYPE']; p1, p2, p3 = r['PLAYER1_ID'], r['PLAYER2_ID'], r['PLAYER3_ID']
    for pid, nm in ((p1, r['PLAYER1_NAME']), (p2, r['PLAYER2_NAME']), (p3, r['PLAYER3_NAME'])):
        if pid and pid != '0' and nm: name[pid] = nm; games[pid].add(r['GAME_ID'])
    if t == '1':
        d = (r['HOMEDESCRIPTION'] or '') + (r['VISITORDESCRIPTION'] or '')
        pts[p1] += 3 if '3PT' in d else 2
    elif t == '3':
        d = (r['HOMEDESCRIPTION'] or '') + (r['VISITORDESCRIPTION'] or '')
        if 'MISS' not in d: pts[p1] += 1
    elif t == '6' and a in ('1', '2') and p2 and p2 != '0': pairs[p1][p2] += 1          # defensive foul: fouler -> fouled
    elif t == '2' and p3 and p3 != '0': pairs[p3][p1] += 1                               # block: blocker -> shooter
    elif t == '5' and p2 and p2 != '0': pairs[p2][p1] += 1                               # steal: stealer -> ball handler
ppg = {p: pts[p] / max(1, len(games[p])) for p in games}
proxy = {d: (sum(ppg.get(o, 0) * n for o, n in c.items()) / sum(c.values()), sum(c.values())) for d, c in pairs.items()}
truth_num = collections.Counter(); truth_den = collections.Counter()
for r in csv.DictReader(open(mu_path, newline='', encoding='utf-8', errors='replace')):
    try: m = float(r['matchup_minutes_sort'] or 0)
    except ValueError: continue
    truth_num[r['matchups_person_id']] += m * ppg.get(r['person_id'], 0); truth_den[r['matchups_person_id']] += m
truth = {d: truth_num[d] / truth_den[d] for d in truth_den if truth_den[d] >= 600}
def corr(x, y):
    mx, my = sum(x) / len(x), sum(y) / len(y)
    return sum((a - mx) * (b - my) for a, b in zip(x, y)) / math.sqrt(sum((a - mx) ** 2 for a in x) * sum((b - my) ** 2 for b in y))
for minev in (30, 60, 100):
    ids = [d for d in truth if d in proxy and proxy[d][1] >= minev]
    print(f'events>={minev}: n {len(ids)} r {corr([proxy[d][0] for d in ids], [truth[d] for d in ids]):.3f}')
ids = sorted([d for d in truth if d in proxy and proxy[d][1] >= 60], key=lambda d: -truth[d])
print('top truth:', [(name.get(d), round(truth[d], 1), round(proxy[d][0], 1)) for d in ids[:12]])
print('top proxy:', [(name.get(d), round(truth[d], 1), round(proxy[d][0], 1)) for d in sorted(ids, key=lambda d: -proxy[d][0])[:12]])
import json
pos = json.load(open(sys.argv[3]))
ids = [d for d in truth if d in proxy and proxy[d][1] >= 60 and name.get(d) in pos]
for g in (('PG', 'SG'), ('SF', 'PF'), ('C',)):
    sub = [d for d in ids if pos[name[d]] in g]
    print(g, 'n', len(sub), 'r within', round(corr([proxy[d][0] for d in sub], [truth[d] for d in sub]), 3))
# position-only baseline: each defender's truth predicted by his position group's mean
gm = collections.defaultdict(list)
for d in ids: gm[pos[name[d]]].append(truth[d])
base = [sum(gm[pos[name[d]]]) / len(gm[pos[name[d]]]) for d in ids]
print('position-only r', round(corr(base, [truth[d] for d in ids]), 3), 'proxy r', round(corr([proxy[d][0] for d in ids], [truth[d] for d in ids]), 3))
