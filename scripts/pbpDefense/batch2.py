# One season of pbp -> per defender: contact-weighted assignment difficulty (offender ppg) and the guarded scorers' on/off
# (points per 36 with him on vs off), from rebuilt lineups. Output JSON list.
import csv, sys, collections, json
csv.field_size_limit(10**9)
def secs(s):
    m, x = s.split(':'); return int(m) * 60 + float(x)
games = collections.defaultdict(list); name = {}
for r in csv.DictReader(open(sys.argv[1], newline='', encoding='utf-8', errors='replace')):
    games[r['GAME_ID']].append(r)
shared = collections.defaultdict(float); pts_on = collections.defaultdict(float)
ytime = collections.Counter(); ypts = collections.Counter(); gp = collections.defaultdict(set)
contacts = collections.defaultdict(collections.Counter)
stk = collections.defaultdict(collections.Counter)
sf = collections.defaultdict(collections.Counter)
for g, evs in games.items():
    byp = collections.defaultdict(list)
    for r in evs:
        try: byp[int(r['PERIOD'])].append(r)
        except ValueError: pass
    for per, pe in byp.items():
        first = {}; team = {}
        for r in pe:
            t = r['EVENTMSGTYPE']
            for k, role in (('1', 'out' if t == '8' else 'x'), ('2', 'in' if t == '8' else 'x'), ('3', 'x')):
                pid = r[f'PLAYER{k}_ID']; tid = r[f'PLAYER{k}_TEAM_ID']
                if not pid or pid == '0' or not tid or r[f'PERSON{k}TYPE'] not in ('4', '5'): continue
                name[pid] = r[f'PLAYER{k}_NAME']; team[pid] = tid; gp[pid].add(g)
                if pid not in first: first[pid] = role
        floor = collections.defaultdict(set)
        for pid, role in first.items():
            if role != 'in': floor[team[pid]].add(pid)
        ok = len(floor) == 2 and all(len(v) == 5 for v in floor.values())
        last = 720.0 if per <= 4 else 300.0
        # Before 2005-06 a foul does not name the fouled player: for a shooting foul (action 2) the next free throw's shooter is.
        for j, r in enumerate(pe):
            if r['EVENTMSGTYPE'] == '6' and r['EVENTMSGACTIONTYPE'] == '2' and (not r['PLAYER2_ID'] or r['PLAYER2_ID'] == '0'):
                for q in pe[j + 1:j + 6]:
                    if q['EVENTMSGTYPE'] == '3' and q['PLAYER1_ID'] not in ('', '0') and q['PLAYER1_TEAM_ID'] != r['PLAYER1_TEAM_ID']:
                        r['PLAYER2_ID'] = q['PLAYER1_ID']; r['_ft'] = '1'; break
        for r in pe:
            try: now = secs(r['PCTIMESTRING'])
            except Exception: now = last
            dt = last - now; last = now
            if ok and dt > 0:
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
                if ok:
                    for tid, s in floor.items():
                        if tid != team[p1]:
                            for x in s: pts_on[(x, p1)] += p
            if t == '6' and a_ in ('1', '2') and p2 and p2 != '0':
                contacts[p1][p2] += 1
                if a_ == '2': sf[p1][p2] += 1
            elif t == '2' and p3 and p3 != '0': contacts[p3][p1] += 1; stk[p3][p1] += 1
            elif t == '5' and p2 and p2 != '0': contacts[p2][p1] += 1; stk[p2][p1] += 1
            if t == '8' and p1 in team and p2 and p2 != '0':
                tid = r['PLAYER1_TEAM_ID']; floor[tid].discard(p1); floor[tid].add(p2); team[p2] = tid
ppg = {p: ypts[p] / max(1, len(gp[p])) for p in gp}
out = []
for x in list(contacts):
    c = sf[x] + stk[x]
    tot = sum(c.values())
    if tot < 40 or x not in name: continue
    diff = sum(ppg.get(o, 0) * n for o, n in c.items()) / tot
    num = den = 0.0
    for y, n in c.items():
        on_t = shared.get((x, y), 0); off_t = ytime[y] - on_t
        if on_t < 300 or off_t < 300: continue
        on_r = pts_on[(x, y)] / on_t * 2160; off_r = (ypts[y] - pts_on[(x, y)]) / off_t * 2160
        rel = min(on_t, off_t) / (min(on_t, off_t) + 600)
        num += n * rel * (on_r - off_r); den += n
    out.append({'name': name[x], 'contacts': tot, 'diff': round(diff, 3), 'onoff': round(num / den, 3) if den else 0.0, 'min': round(sum(v for (a, _), v in shared.items() if a == x) / 60 / 5, 1) if False else None})
json.dump(out, open(sys.argv[2], 'w'))
print(sys.argv[2], len(out))
