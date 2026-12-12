import json, math
def load(s): return json.load(open(f'q_{s}.json'))
def ols(rows, keys):
    import itertools
    X = [[1.0] + [r[k] for k in keys] for r in rows]; y = [r['truth'] for r in rows]
    n = len(X[0]); A = [[sum(X[i][a] * X[i][b] for i in range(len(X))) for b in range(n)] for a in range(n)]; B = [sum(X[i][a] * y[i] for i in range(len(X))) for a in range(n)]
    for c in range(n):
        p = A[c][c]
        for j in range(c, n): A[c][j] /= p
        B[c] /= p
        for r_ in range(n):
            if r_ != c:
                f = A[r_][c]
                for j in range(c, n): A[r_][j] -= f * A[c][j]
                B[r_] -= f * B[c]
    return B
def corr(x, y):
    mx, my = sum(x) / len(x), sum(y) / len(y)
    return sum((a - mx) * (b - my) for a, b in zip(x, y)) / math.sqrt(sum((a - mx) ** 2 for a in x) * sum((b - my) ** 2 for b in y))
a, b = load('2018-19'), load('2021-22')
for keys in (['diff'], ['ddpm'], ['diff', 'ddpm']):
    for tr, te, lab in ((a, b, '18->21'), (b, a, '21->18')):
        w = ols(tr, keys); pred = [w[0] + sum(w[i + 1] * r[k] for i, k in enumerate(keys)) for r in te]
        print(keys, lab, 'held-out r', round(corr(pred, [r['truth'] for r in te]), 3), 'coef', [round(x, 2) for x in w])
