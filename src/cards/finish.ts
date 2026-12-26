import type { ManId, PlaySpec, StageFinish } from '../broadcast/stage';
import type { CardMan } from './cast';

/**
 * The round that decides it, on the drawn floor (`broadcast/stage.js`): the man with the ball goes at the man in front of him.
 * Places are the sheets' own: x 0 to 500 across, y from the baseline, the hoop at [250, 48].
 */
type P = [number, number];
export const YOURS: ManId[] = ['lil', 'dre', 'pie', 'hor', 'dun'];
export const HIS: ManId[] = ['par', 'car', 'mar', 'mob', 'sha'];
/** Four places that leave the middle to the one who has the ball. */
const ASIDE: P[] = [[34, 84], [466, 84], [66, 236], [434, 236]];
const TALL = 80;

export interface Finish {
  /** Whose basket it would be: 0 yours, 1 his. */
  side: 0 | 1;
  scorer: number;
  stopper: number;
  good: boolean;
}
export function finishOf({ side, scorer, stopper, good }: Finish, you: CardMan[], him: CardMan[]): { set: PlaySpec; end: PlaySpec } {
  const men = side ? him : you, others = side ? you : him, m = men[scorer], big = m.height >= TALL;
  const aside = [...ASIDE], start: P = big ? [330, 150] : [250, 322];
  const at = men.map((_, i): P => (i === scorer ? start : aside.shift()!));
  // the man you chose stands in front of him, whoever would have had him takes the other one
  const on = [0, 1, 2, 3, 4].map((i) => (i === scorer ? stopper : i === stopper ? scorer : i));
  const spec = (k: [number, P[], number, string][], dir: { cut: number; fin: StageFinish; [k: string]: unknown }, x: object = {}): PlaySpec =>
    ({ n: 'card', s: side ? 'b' : 'a', at: side ? HIS : YOURS, df: on.map((i) => (side ? YOURS : HIS)[i]), quick: 1, big: '', w: '', log: '', pts: 0, sheet: { sh: scorer, k }, dir, sh: scorer, ...x }) as unknown as PlaySpec;
  const still = (to: P[] = at): [number, P[], number, string][] => [[0, at, scorer, ''], [0.4, to, scorer, ''], [0.8, to, scorer, ''], [1, to, scorer, '']];
  const set = spec([[0, at, scorer, ''], [1, at, scorer, '']], { cut: 0, fin: 'hold' });
  const x = { tense: 1, pts: good ? (!big && m.shoots ? 3 : 2) : 0 };
  if (!good) {
    // a big man blocks it, a small one takes it away
    if (others[stopper].height < 77) return { set, end: spec([[0, at, scorer, ''], [1, at, scorer, ''], [2, at, scorer, '']], { cut: 1, fin: 'strip' }, { stl: scorer }) };
    const to = at.map((p, i): P => (i === scorer ? [320, 128] : p));
    return { set, end: spec(still(to), { cut: 1, fin: big ? 'floater' : 'drive', rp: [-70, 160] }, { ...x, blk: scorer, reb: scorer === 4 ? 3 : 4 }) };
  }
  if (!big && m.shoots) return { set, end: spec(still(), { cut: 0, fin: 'step', to: [48 - start[1] - 4, start[0]] }, x) };
  return { set, end: spec(still(), { cut: 0, fin: 'solo', mv: m.height >= 77 ? 'One-hand dunk' : 'Layup' }, x) };
}
