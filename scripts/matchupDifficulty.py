import csv, glob, json, os, sys, statistics as st
src = sys.argv[1]; out = sys.argv[2]
res = []
for f in sorted(glob.glob(os.path.join(src, 'matchups_*.csv'))):
    season = os.path.basename(f)[9:-4]
    rows = list(csv.DictReader(open(f, encoding='utf-8')))
    off_pts, off_poss = {}, {}
    for r in rows:
        k = r['OFF_PLAYER_NAME']; p = float(r['PARTIAL_POSS'] or 0); pts = float(r['PLAYER_PTS'] or 0)
        off_pts[k] = off_pts.get(k, 0) + pts; off_poss[k] = off_poss.get(k, 0) + p
    rate = {k: 100 * off_pts[k] / off_poss[k] for k in off_pts if off_poss[k] >= 300}
    d = {}
    for r in rows:
        o = r['OFF_PLAYER_NAME']
        if o not in rate: continue
        p = float(r['PARTIAL_POSS'] or 0); pts = float(r['PLAYER_PTS'] or 0)
        x = d.setdefault(r['DEF_PLAYER_NAME'], [0.0, 0.0, 0.0])
        x[0] += p; x[1] += p * rate[o]; x[2] += pts
    rows_s = [(n, x[0], x[1] / x[0], 100 * x[2] / x[0] - x[1] / x[0]) for n, x in d.items() if x[0] >= 1500]
    diffs = sorted(r[2] for r in rows_s)
    mean = st.mean(diffs); sd = st.pstdev(diffs)
    for n, poss, diff, over in rows_s:
        pct = sum(1 for v in diffs if v <= diff) / len(diffs)
        res.append({'name': n, 'season': season, 'poss': round(poss), 'difficulty': round(diff, 2), 'difficultyZ': round((diff - mean) / sd, 2), 'difficultyPct': round(pct, 3), 'ptsVsExpected': round(over, 2)})
json.dump(res, open(out, 'w'), indent=0)
print('rows', len(res))
