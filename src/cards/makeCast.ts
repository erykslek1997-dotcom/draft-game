import { FRANCHISES, franchiseName } from '../data/franchises';
import { GMS } from '../data/gms';
import { getBodyWeightLbs, getHeightInches } from '../data/heightLookup';
import { teamColors } from '../data/teamColors';
import { spanById } from '../engine/bestFive';
import { duelMen, RIVALS, SQUADS } from '../engine/duelNight';
import { teamsForSpan } from '../engine/spanTeams';
import { bandInk } from '../night/color';
import type { CardCast, CardMan } from './cast';

/** The cast with everything looked up, so the page itself needs none of the player tables. */
export function makeCast(): CardCast {
  const men = (ids: string[]): CardMan[] =>
    duelMen(ids).map((m) => {
      const span = spanById(m.id)!, team = teamsForSpan(span)[0], { threePA, threePct } = span.box;
      return {
        ...m,
        band: team ? teamColors(team.code, team.seasonEnd).primary : '#5B564C',
        height: getHeightInches(m.full) ?? { PG: 75, SG: 77, SF: 79, PF: 81, C: 83 }[span.primaryPosition],
        weight: getBodyWeightLbs(m.full) ?? 215,
        shoots: threePA >= 2.5 && threePct >= 0.33,
      };
    });
  return {
    squads: SQUADS.map((s) => ({ id: s.id, name: s.name, line: s.line, men: men(s.ids) })),
    rivals: RIVALS.map((r) => {
      const f = FRANCHISES.find((x) => x.code === r.code)!, gm = GMS[r.code], bg = f.logo.field;
      return { code: r.code, team: franchiseName(f), name: gm.alias, says: gm.says, scout: r.scout, bg, fg: bandInk(bg, f.logo.accent), mind: r.mind, boss: r.boss, men: men(r.ids) };
    }),
  };
}
