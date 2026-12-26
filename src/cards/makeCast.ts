import { FRANCHISES, franchiseName } from '../data/franchises';
import { GMS } from '../data/gms';
import { teamColors } from '../data/teamColors';
import { RIVALS, setupOf, spansOf, SQUADS } from '../engine/possessionNight';
import { primeOf } from '../engine/prime';
import { teamsForSpan } from '../engine/spanTeams';
import { bandInk } from '../night/color';
import type { CardCast, CardMan } from './cast';

/** The cast with everything looked up, so the page itself needs none of the player tables. */
export function makeCast(): CardCast {
  const men = (ids: string[], side: 'you' | 'him', of: ReturnType<typeof setupOf>): CardMan[] =>
    spansOf(ids).map((span, i) => {
      const team = teamsForSpan(span)[0], band = team ? teamColors(team.code, team.seasonEnd).primary : '#5B564C';
      return { ...of[side][i], prime: primeOf(span), band, ink: bandInk(band) };
    });
  return {
    squads: SQUADS.map((s) => ({ id: s.id, name: s.name, line: s.line, men: men(s.ids, 'you', setupOf(s, RIVALS[0], '')) })),
    rivals: RIVALS.map((r) => {
      const f = FRANCHISES.find((x) => x.code === r.code)!, gm = GMS[r.code];
      return { code: r.code, team: franchiseName(f), name: gm.alias, says: gm.says, scout: r.scout, bg: f.logo.field, fg: bandInk(f.logo.field, f.logo.accent), coach: r.coach, boss: r.boss, men: men(r.ids, 'him', setupOf(SQUADS[0], r, '')) };
    }),
    edge: SQUADS.map((s) => RIVALS.map((r) => Math.round(setupOf(s, r, '').edge * 10) / 10)),
  };
}
