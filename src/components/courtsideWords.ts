import type { PlayerSpan } from '../data/schema';
import { fouls, heat, hisCall, linesOf, menOf, TROUBLE, type Call, type Night, type Piece, type Side, type Table } from '../engine/courtside';
import { gameThree, usualGuard, type BoxLineStats, type Scheme, type Style } from '../engine/liveGame';
import { defenseRatingGrade, playmakingRating, ratingGrade } from '../engine/ratingScale';
import { defenderProfile } from '../engine/liveDefense';
import { lastName } from '../night/ui';

/** What the match you coach says: what you see from the bench, and what each order does. */
export const STYLE: Record<Style, string> = { normal: 'Balanced', inside: 'Inside', threes: 'Threes', pass: 'Share it', run: 'Run' };
export const SCHEME: Record<Scheme, string> = { man: 'Man to man', zone: 'Zone', press: 'Press' };
export const nameOf = (p: PlayerSpan) => lastName(p.playerName);
export const HOT = 0.035;
/** On a run or cold tonight; a few shots say nothing yet. */
export const form = (p: PlayerSpan, l?: BoxLineStats): 'hot' | 'cold' | null => {
  const h = l && l.fga + 0.44 * l.fta >= 5 ? heat(p, l) : 0;
  return h >= HOT ? 'hot' : h <= -HOT ? 'cold' : null;
};
const pct = (v: number) => `${Math.round(v * 100)}%`;
const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length);
const deep = (five: PlayerSpan[]) => {
  const w = five.map((p) => gameThree(p)), all = w.reduce((v, x) => v + x.rate, 0);
  return w.reduce((v, x) => v + x.pct * x.rate, 0) / Math.max(0.01, all);
};
const team = (t: Table, side: Side, f: (l: BoxLineStats) => number) => Object.values(t.lines[side]).reduce((v, l) => v + f(l), 0);
const threes = (t: Table, side: Side) => (team(t, side, (l) => l.tpa) ? `, ${team(t, side, (l) => l.tpm)} of ${team(t, side, (l) => l.tpa)} tonight` : '');
const legs = (t: Table, side: Side, five: PlayerSpan[]) => Math.round(mean(five.map((p) => t.energy[side][p.id])));

export function styleLine(s: Style, t: Table, mine: PlayerSpan[], his: PlayerSpan[]): string {
  if (s === 'inside') {
    const last = [...his].sort((a, b) => defenderProfile(b).rim - defenderProfile(a).rim)[0];
    return `More shots at the rim, fewer threes. ${nameOf(last)} waits there for you, DEF ${defenseRatingGrade(last)}.`;
  }
  if (s === 'threes') return `More shots from deep. These five make ${pct(deep(mine))} of their threes${threes(t, 0)}.`;
  if (s === 'pass') return `Everybody gets his shots, and a few passes get lost. ${t.at ? `${team(t, 0, (l) => l.ast)} assists so far.` : 'It needs five who can pass.'}`;
  if (s === 'run') return `More fast breaks, best against tired legs. It costs yours. Energy: you ${legs(t, 0, mine)}, them ${legs(t, 1, his)}.`;
  return 'Everybody takes the shots he always takes.';
}
export function schemeLine(s: Scheme, t: Table, his: PlayerSpan[]): string {
  if (s === 'zone') return `Closes the rim, hides a weak defender and saves legs. The arc stays open: they make ${pct(deep(his))} of their threes${threes(t, 1)}.`;
  if (s === 'press') {
    const ball = [...his].sort((a, b) => playmakingRating(b) - playmakingRating(a))[0];
    return `Goes for the ball all over the floor. It costs legs and leaves the rim open. ${nameOf(ball)} brings it up, PLY ${ratingGrade(playmakingRating(ball))}.`;
  }
  return 'Everybody stays with his own man.';
}

export interface Note {
  /** Whose face goes with it, and whether it is good for you. */
  man?: PlayerSpan;
  tone: 'up' | 'dn' | 'even';
  text: string;
}
const minus = (a: BoxLineStats | undefined, b: BoxLineStats | undefined, k: keyof BoxLineStats) => (a?.[k] ?? 0) - (b?.[k] ?? 0);
/** The three things a coach would talk about now, the loudest first. */
export function notesOf(n: Night, t: Table, five: PlayerSpan[]): Note[] {
  const out: (Note & { loud: number })[] = [], next = hisCall(n, t), his = menOf(next.five), last = t.played[t.played.length - 1];
  const say = (loud: number, tone: Note['tone'], text: string, man?: PlayerSpan) => out.push({ loud, tone, text, man });
  if (!last) {
    const top = [...his].sort((a, b) => b.box.ppg - a.box.ppg)[0], weak = [...his].sort((a, b) => defenderProfile(a).dtal - defenderProfile(b).dtal)[0], on = usualGuard(his, five)[top.id], man = five.find((p) => p.id === on)!;
    const mine = five[his.indexOf(weak)], best = [...five].sort((a, b) => defenderProfile(b).dtal - defenderProfile(a).dtal)[0];
    say(3, 'dn', `${nameOf(top)} is their scorer. ${best.id === on ? `${nameOf(man)}, your best defender, has him.` : `${nameOf(man)} has him. Your best defender is ${nameOf(best)}.`}`, top);
    say(2, 'up', `${nameOf(weak)} is their weakest defender, and he guards ${nameOf(mine)}.`, weak);
    return out;
  }
  const before = linesOf(t.live, last.from), [mineWas, hisWas] = last.calls, [ours, theirs] = last.score;
  const orders = hisWas.tactics, old = t.played[t.played.length - 2]?.calls[1].tactics;
  // what they changed: you saw it on the floor
  if (orders.scheme !== (old?.scheme ?? 'man')) say(7, 'dn', orders.scheme === 'zone' ? 'They went to a zone.' : orders.scheme === 'press' ? 'They press you all over the floor.' : 'They are back to man to man.');
  const two = menOf(mineWas.five).find((p) => p.id === orders.double);
  if (two && orders.double !== old?.double) say(8, 'dn', `They send two men at ${nameOf(two)} now. Somebody else is open.`, two);
  const through = menOf(hisWas.five).find((p) => p.id === orders.go);
  if (through && orders.go !== old?.go) say(6, 'dn', `They go to ${nameOf(through)} every time now.`, through);
  if (orders.style !== (old?.style ?? 'normal') && orders.style !== 'normal') say(5, 'dn', { inside: 'They take it inside now.', threes: 'They let it fly from deep now.', pass: 'They move the ball more now.', run: 'They run at every chance now.' }[orders.style]);
  // who scored in these four minutes, and on whom
  const held = usualGuard(menOf(hisWas.five), menOf(mineWas.five), mineWas.tactics.guard), chase = usualGuard(menOf(mineWas.five), menOf(hisWas.five), orders.guard);
  const top = (side: Side) => menOf(last.calls[side].five).map((p) => ({ p, pts: minus(t.lines[side][p.id], before[side][p.id], 'pts'), all: t.lines[side][p.id]?.pts ?? 0 })).sort((a, b) => b.pts - a.pts)[0];
  const h = top(1), m = top(0), guard = menOf(mineWas.five).find((p) => p.id === held[h.p.id]), foe = menOf(hisWas.five).find((p) => p.id === chase[m.p.id]);
  if (h.pts >= 6) say(4 + h.pts / 2, 'dn', `${nameOf(h.p)} had ${h.pts} in these four minutes${h.all > h.pts ? `, ${h.all} tonight` : ''}. ${mineWas.tactics.scheme === 'zone' ? 'The zone does not find him.' : `${nameOf(guard!)} guards him.`}`, h.p);
  if (m.pts >= 6) say(3 + m.pts / 2, 'up', `${nameOf(m.p)} had ${m.pts} in these four minutes${m.all > m.pts ? `, ${m.all} tonight` : ''}. ${orders.double === m.p.id ? 'Two men are on him.' : `${nameOf(foe!)} guards him.`}`, m.p);
  // legs and fouls
  const q = Math.min(3, Math.floor(t.at / 3));
  for (const p of five) {
    const e = t.energy[0][p.id], f = fouls(t, 0, p.id);
    if (e < 45) say(5 + (45 - e) / 8, 'dn', `${nameOf(p)} is tired, energy ${e}. He misses more and gets beaten.`, p);
    if (f >= TROUBLE[q]) say(f >= 5 ? 9 : 5.5, 'dn', f >= 5 ? `${nameOf(p)} has five fouls. One more and he is out.` : `${nameOf(p)} has ${f} fouls.`, p);
  }
  for (const p of his) if (fouls(t, 1, p.id) >= Math.max(4, TROUBLE[q])) say(5.2, 'up', `${nameOf(p)} has ${fouls(t, 1, p.id)} fouls. He has to be careful.`, p);
  for (const p of menOf(hisWas.five)) if (fouls(t, 1, p.id) >= 6 && (before[1][p.id]?.pf ?? 0) < 6) say(9, 'up', `${nameOf(p)} fouled out.`, p);
  // who shoots badly although you go to him
  const go = five.find((p) => p.id === mineWas.tactics.go), gl = go && t.lines[0][go.id];
  if (go && gl && form(go, gl) === 'cold') say(6.5, 'dn', `You go to ${nameOf(go)}, and he is ${gl.fgm} of ${gl.fga}.`, go);
  if (ours - theirs >= 6) say(3, 'up', `These four minutes were yours, ${ours}–${theirs}.`);
  if (theirs - ours >= 6) say(3, 'dn', `They took these four minutes ${theirs}–${ours}.`);
  const seen = new Set<string>(), best = out.sort((a, b) => b.loud - a.loud).filter((x) => !x.man || (!seen.has(x.man.id) && seen.add(x.man.id)));
  if (!best.length) best.push({ loud: 0, tone: 'even', text: `Nothing special in these four minutes, ${ours}–${theirs}.` });
  return best.slice(0, 3);
}
/** Who comes in for them and who sits down. */
export function hisSubs(n: Night, t: Table): string | null {
  const last = t.played[t.played.length - 1];
  if (!last) return null;
  const was = menOf(last.calls[1].five), now = menOf(hisCall(n, t).five), on = now.filter((p) => !was.some((q) => q.id === p.id)), off = was.filter((p) => !now.some((q) => q.id === p.id));
  return on.length ? `Coming in for them: ${on.map(nameOf).join(', ')}. ${off.map(nameOf).join(', ')} ${off.length > 1 ? 'sit' : 'sits'} down.` : null;
}
export function pieceName(p: Piece, all: Map<string, PlayerSpan>): string {
  const who = (id: string) => nameOf(all.get(id)!);
  if (p.kind === 'style') return { normal: 'Balanced', inside: 'Going inside', threes: 'Shooting threes', pass: 'Sharing the ball', run: 'Running' }[p.style];
  if (p.kind === 'scheme') return p.scheme === 'zone' ? 'The zone' : 'The press';
  if (p.kind === 'go') return `Going to ${who(p.id)}`;
  if (p.kind === 'double') return `Two men on ${who(p.id)}`;
  return `${who(p.id)} on ${who(p.foe)}`;
}
/** The orders of a call in a few words, for the line above the floor. */
export function callLine(c: Call): string {
  const t = c.tactics, men = menOf(c.five), l = [t.style === 'normal' ? null : STYLE[t.style], t.go && men.some((p) => p.id === t.go) ? `to ${nameOf(men.find((p) => p.id === t.go)!)}` : null, t.scheme === 'man' ? null : SCHEME[t.scheme]].filter(Boolean);
  return l.join(' · ');
}
