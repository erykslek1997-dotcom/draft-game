import json, glob, math, os, collections, unicodedata, re
S = os.path.dirname(os.path.abspath(__file__)) + '/../pbpout2'
norm = lambda s: re.sub(r'[^a-z]', '', unicodedata.normalize('NFD', s).encode('ascii', 'ignore').decode().lower())
truth = {(norm(r['name']), r['season']): r for r in json.load(open('md.json'))}
pos = {norm(k): v for k, v in json.load(open('pos.json')).items()}
seasons = {}
for f in sorted(glob.glob(S + '/*.json')):
    s = os.path.basename(f)[:-5]; rows = [r for r in json.load(open(f)) if r['contacts'] >= 60]
    ds = sorted(r['diff'] for r in rows)
    for r in rows:
        r['rank'] = sum(1 for d in ds if d < r['diff']) / max(1, len(ds) - 1); r['k'] = norm(r['name']); r['season'] = s
    seasons[s] = rows
def corr(x, y):
    mx, my = sum(x) / len(x), sum(y) / len(y)
    return sum((a - mx) * (b - my) for a, b in zip(x, y)) / math.sqrt(sum((a - mx) ** 2 for a in x) * sum((b - my) ** 2 for b in y))
def ols(X, y):
    n = len(X[0]); A = [[sum(r[a] * r[b] for r in X) for b in range(n)] for a in range(n)]; B = [sum(r[a] * v for r, v in zip(X, y)) for a in range(n)]
    for c in range(n):
        p = A[c][c]
        for j in range(c, n): A[c][j] /= p
        B[c] /= p
        for i in range(n):
            if i != c:
                f = A[i][c]
                for j in range(c, n): A[i][j] -= f * A[c][j]
                B[i] -= f * B[c]
    return B
lab = [(r, truth[(r['k'], r['season'])]) for s, rows in seasons.items() for r in rows if (r['k'], r['season']) in truth]
print('matched defender-seasons 2017+:', len(lab))
per = lambda r: pos.get(r['k']) in ('PG', 'SG', 'SF', 'PF')
for name_, f in (('all', lambda r: True), ('non-C', per)):
    L = [x for x in lab if f(x[0])]
    print(name_, 'difficulty rank vs difficultyPct r', round(corr([a['rank'] for a, _ in L], [b['difficultyPct'] for _, b in L]), 3), 'n', len(L))
# leave-one-season-out for both targets
L = [x for x in lab if per(x[0])]
ss = sorted(set(a['season'] for a, _ in L))
pd, td, pp, tp = [], [], [], []
for s in ss:
    tr = [x for x in L if x[0]['season'] != s]; te = [x for x in L if x[0]['season'] == s]
    wd = ols([[1, a['rank']] for a, _ in tr], [b['difficultyPct'] for _, b in tr])
    wp = ols([[1, a['onoff']] for a, _ in tr], [b['ptsVsExpected'] for _, b in tr])
    for a, b in te:
        pd.append(wd[0] + wd[1] * a['rank']); td.append(b['difficultyPct'])
        pp.append(wp[0] + wp[1] * a['onoff']); tp.append(b['ptsVsExpected'])
print('LOSO non-C: difficultyPct r', round(corr(pd, td), 3), ' ptsVsExpected r', round(corr(pp, tp), 3))
wd = ols([[1, a['rank']] for a, _ in L], [b['difficultyPct'] for _, b in L]); wp = ols([[1, a['onoff']] for a, _ in L], [b['ptsVsExpected'] for _, b in L])
print('fit difficultyPct', [round(x, 3) for x in wd], 'pts', [round(x, 3) for x in wp])
out = []
for s, rows in seasons.items():
    if s >= '2017-18': continue
    for r in rows:
        out.append({'name': r['name'], 'season': s, 'poss': r['contacts'], 'difficultyPct': round(r['rank'], 3), 'ptsVsExpected': round(wp[0] + wp[1] * r['onoff'], 2)})
json.dump(out, open('pbp_md2.json', 'w'))
print('rows out', len(out))
