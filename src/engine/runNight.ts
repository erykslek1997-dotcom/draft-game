import { menOf, type House, type Lesson, type Match, type State } from './planGame';
import { kindOf } from './planSeries';
import { list, type Rule } from './run';
import { capTonight, edgesOf, has, planKey, type Line, type Night, type RunState } from './runState';

/**
 * A game of The Run is the match with a plan (2026-12-28, the user: one match in every mode): the same report, the same board, the same
 * time-outs. What the run puts on top of it is here: a cap for the five on the floor, the energy your men bring along, your coaches, the
 * house rule of a boss, and the defenses and attacks your team has learned so far.
 */
/** How often the other coach finds the best answer: from the first stop to the last. */
const SKILL = { first: 0.35, stop: 0.065 };
/** What each rule and each coach changes on the floor. */
const RULES: Partial<Record<Rule, Partial<House>>> = {
  nothree: { noThrees: true },
  read: { blind: true },
  double: { coach: { opens: 'box', behind: 'box', temper: 'stubborn' }, holds: true },
};
export const TIRES = { trainer: 2 / 3, legs: 1.5, wave: 2 };
/** What cannot be played tonight. */
const NOT_TONIGHT: Partial<Record<Rule, Lesson[]>> = { nothree: ['a-threes', 'd-threes', 'd-zone32'] };
export const bookTonight = (r: Pick<RunState, 'book' | 'next'>): Lesson[] => r.book.filter((x) => !(r.next?.rule && NOT_TONIGHT[r.next.rule]?.includes(x)));

/** `code`: three letters for the scoreboard. */
export function nightMatch(r: RunState, code: string): Match {
  const rival = r.next!, iron = has(r, 'iron'), five = list(r.five), men = iron ? five : [...five, ...r.men.map((m) => m.span).filter((p) => !five.includes(p))], book = bookTonight(r);
  const tires = iron ? 0 : (has(r, 'trainer') ? TIRES.trainer : 1) * (rival.rule === 'legs' ? TIRES.legs : 1), style = r.style && book.includes(`a-${r.style.attack}`) && book.includes(`d-${r.style.defense}`) ? r.style : undefined;
  return {
    seed: planKey(r),
    skill: SKILL.first + SKILL.stop * (rival.stop - 1),
    edge: edgesOf(r).reduce((v, e) => v + e.points, 0),
    teams: [
      { code: 'YOU', five: r.five, kind: kindOf(r.five), men, cap: capTonight(r), legs: Object.fromEntries(r.men.map((m) => [m.span.id, iron ? 100 : m.legs])), tires, rests: has(r, 'wave') ? TIRES.wave : 1 },
      { code, five: rival.five, kind: kindOf(rival.five), men: menOf(rival.five) },
    ],
    house: {
      ...(rival.rule && RULES[rival.rule]), ...(has(r, 'four') ? { fours: true } : {}), ...(has(r, 'mystery') ? { fresh: true } : {}), ...(has(r, 'scout') ? { spy: true } : {}),
      book, drilled: r.drilled ?? [], ...(style ? { style } : {}),
    },
  };
}
/** What the run keeps of a game that is over: the score, what your men did, what is left in their legs, and what you played. */
export function nightAfter(m: Match, t: State): Night {
  const plan = t.parts.filter((p) => !p.last).reduce((a, b) => (b.to - b.from > a.to - a.from ? b : a)).plans[0];
  const lines = m.teams[0].men.flatMap((p): Line[] => {
    const l = t.lines[0][p.id];
    return l && l.min > 0 ? [[p.playerName, l.pts, l.reb, l.ast]] : [];
  });
  return { you: t.score[0], them: t.score[1], lines, legs: Object.fromEntries(m.teams[0].men.map((p) => [p.playerName, Math.round(t.energy[0][p.id])])), style: { defense: plan.defense === 'triangle' ? 'box' : plan.defense, attack: plan.attack, ...(plan.tempo ? { tempo: plan.tempo } : {}) } };
}
