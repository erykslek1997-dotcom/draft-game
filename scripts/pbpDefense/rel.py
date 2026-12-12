import csv, sys, collections, math
csv.field_size_limit(10**9)
op = collections.Counter(); oposs = collections.Counter(); rows = []
for r in csv.DictReader(open(sys.argv[1], newline='', encoding='utf-8', errors='replace')):
    try: pp = float(r['partial_possessions'] or 0); pt = float(r['player_points'] or 0)
    except ValueError: continue
    op[r['person_id']] += pt; oposs[r['person_id']] += pp; rows.append((int(r['game_id']) % 2, r['matchups_person_id'], r['person_id'], pp, pt))
rate = {o: op[o] / oposs[o] for o in oposs if oposs[o] > 200}
half = [collections.defaultdict(lambda: [0.0, 0.0, 0.0]) for _ in range(2)]
for h, d, o, pp, pt in rows:
    if o in rate: x = half[h][d]; x[0] += pt; x[1] += pp * rate[o]; x[2] += pp
t = [{d: 100 * (v[0] - v[1]) / v[2] for d, v in hh.items() if v[2] >= 750} for hh in half]
ids = [d for d in t[0] if d in t[1]]
x, y = [t[0][d] for d in ids], [t[1][d] for d in ids]
mx, my = sum(x) / len(x), sum(y) / len(y)
r = sum((a - mx) * (b - my) for a, b in zip(x, y)) / math.sqrt(sum((a - mx) ** 2 for a in x) * sum((b - my) ** 2 for b in y))
print('split-half r', round(r, 3), 'n', len(ids), '-> full-season reliability', round(2 * r / (1 + r), 3))
