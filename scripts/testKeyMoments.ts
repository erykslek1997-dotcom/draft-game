import { keyOf, shownIn, stopIn, sumUp, whyAt, type Asked, type Why } from '../src/components/keyMoments';
import { askWhy, firstPlan } from '../src/components/planAsk';
import { dealMatch } from '../src/engine/planDeal';
import { elapsed, fiveNow, stateOf, usualOf, type Move } from '../src/engine/planGame';
import { mulberry32 } from '../src/engine/rng';

/**
 * A game in its key moments (`components/keyMoments.ts`), played the way the screen does it with a coach who takes any answer: how many
 * questions a game asks and why, how many plays it shows, that every question has two or three whole answers, and that every one of them
 * can be played. `npx tsx scripts/testKeyMoments.ts [matches] [from]`
 */
const N = Number(process.argv[2] ?? 12), from = Number(process.argv[3] ?? 0), loud = process.argv[4] === 'say';
let bad = 0, slow = 0;
const fail = (what: string) => (bad++, console.log(`FAIL ${what}`));
const whole = (s: string) => /^[A-ZÀ-Ž0-9].*[.]$/.test(s) && !/undefined|NaN|null| {2}|\.\.|Infinity/.test(s);
const why: Record<string, number> = {}, asks: number[] = [], shows: number[] = [], took: Record<string, number> = {}, secs: number[] = [], late: number[] = [];
for (let g = from; g < from + N; g++) {
  const m = dealMatch(`key-${g}`), u = usualOf(m), rng = mulberry32(g * 77 + 5), asked: Asked[] = [];
  let moves: Move[] = [{ kind: 'plan', plan: firstPlan(m) }], shown = 0, ms = 0, guard = 0;
  /** The screen it would show now: a question, and one of its answers. */
  const ask = (l: Move[], w: Why): Move => {
    const t = stateOf(m, l), fives: Parameters<typeof askWhy>[2] = [w.kind === 'fouls' ? t.parts[t.parts.length - 1].fives[0] : fiveNow(m, t, 0), fiveNow(m, t, 1)], q = askWhy(m, t, fives, w), at = t.live!.moments.length;
    asked.push({ at, key: keyOf(w) });
    why[w.kind] = (why[w.kind] ?? 0) + 1;
    if (q.of.length < 2 || q.of.length > 3) fail(`${g} ${w.kind}: ${q.of.length} answers, ${q.of.map((r) => r.key)}`);
    if (new Set(q.of.map((r) => r.name)).size !== q.of.length) fail(`${g} ${w.kind}: the same answer twice`);
    if (!/^[A-Z0-9À-Ž].*[?]$/.test(q.ask) || /undefined|NaN/.test(q.ask)) fail(`${g}: "${q.ask}"`);
    for (const r of q.of) if (!whole(r.says) || (r.more && !whole(r.more)) || /undefined/.test(r.name)) fail(`${g} ${w.kind}: "${r.name}", "${r.says}" "${r.more}"`);
    if (loud) console.log(`  ${(elapsed(t.clock) / 60).toFixed(1)} min ${t.score.join(':')}  ${q.ask}\n${q.of.map((r) => `      ${r.name}. ${r.says}${r.more ? ` ${r.more}` : ''}`).join('\n')}`);
    const r = q.of[Math.floor(rng() * q.of.length)];
    took[r.key.split(':')[0]] = (took[r.key.split(':')[0]] ?? 0) + 1;
    return { kind: 'plan', plan: { ...t.plans![0], ...r.plan }, ...(r.five ? { five: r.five } : {}), ...(r.last ? { last: r.last } : {}) };
  };
  if (loud) console.log(`match ${g}`);
  for (;;) {
    if (guard++ > 90) { fail(`${g}: it never ends`); break; }
    const t = stateOf(m, moves), k = t.parts.length - 1, p = t.parts[k], t0 = performance.now(), stop = stopIn(t, k, p.from, u, asked), took1 = performance.now() - t0, to = stop ? stop.i : p.to - 1, keys = shownIn(m, t, k, 'MIL').filter((i) => i <= to);
    slow = Math.max(slow, took1);
    let at = p.from - 1;
    for (const i of keys) {
      const s = sumUp(t.live!, at, i - 1, ['You', 'MIL']);
      if (s && (/undefined/.test(s.text) || (s.more && !whole(s.more)))) fail(`${g}: "${s.text}" "${s.more}"`);
      if (loud && shown < 4 && s) console.log(`  ${s.text}. ${s.more}`);
      ms += s ? 3600 : 2600;
      at = i;
    }
    shown += keys.length;
    const l = t.live!.moments;
    for (let i = p.from; i <= to; i++) if (l[i + 1] && l[i + 1].quarter > l[i].quarter) ms += 2600;
    if (stop) {
      const next: Move[] = [...moves, { kind: 'timeout', trip: l[stop.i].trip! + 1 }];
      if (stateOf(m, next).phase !== 'stop') { fail(`${g}: no time-out for ${stop.why.kind} at ${stop.i}`); break; }
      moves = [...next, ask(next, stop.why)];
      continue;
    }
    if (t.phase === 'over') { late.push(Math.abs(t.score[0] - t.score[1])); break; }
    if (t.phase === 'on') { moves = [...moves, { kind: 'on' }]; continue; }
    const w = whyAt(t, l.length, u, asked, true);
    moves = [...moves, w ? ask(moves, w) : { kind: 'plan', plan: t.plans![0] }];
  }
  asks.push(asked.length);
  shows.push(shown);
  secs.push(ms / 1000);
}
const mean = (l: number[]) => (l.reduce((a, b) => a + b, 0) / l.length).toFixed(1), count = (l: number[]) => Object.entries(l.reduce<Record<number, number>>((o, v) => ({ ...o, [v]: (o[v] ?? 0) + 1 }), {})).map(([v, n]) => `${v}: ${n}`).join(', ');
console.log(`${N} games. Questions a game: ${mean(asks)} (${count(asks)})`);
console.log('why', JSON.stringify(why), 'took', JSON.stringify(took));
console.log(`plays shown ${mean(shows)}, about ${mean(secs)} s, from ${Math.min(...secs)} to ${Math.max(...secs)}; decided by ${mean(late)}; looking for a stop took ${slow.toFixed(0)} ms at most`);
// (two overtimes ask about their own ends, too)
if (asks.some((v) => v < 1 || v > 9)) fail('a game without a question, or with too many');
console.log(bad ? `${bad} wrong` : 'all fine');
if (bad) process.exit(1);
