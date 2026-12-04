import type { Position } from '../data/schema';
import { envVar } from './env';


/** 2026-11-18 (the user: calibrate on 16 best rosters without the cap): `NO_CAP=1` lifts it (testing only). */
// 2026-12-03 (`CAP`, measurement; the user: "115 cap?" for better benches).
export const CAP_LIMIT = Number(envVar('CAP') ?? '135'); // 2026-12-04: 120 -> 135 with the ten-man roster; // 110 -> 120: bench 6-8th TAL 71.8 -> 75.5, weak 20+ min reserves 125 -> 53 (with AI_GLUE_FGA 6)

export const STARTER_SLOTS: Position[] = ['PG', 'SG', 'SF', 'PF', 'C'];
/**
 * The single source of truth for roster size — every roster-size-dependent constant here
 * (`ROSTER_SIZE` below) and downstream (`aiDrafter.ts`'s `NEED_RAMP_ROSTER_SIZE` /
 * `MARGINAL_VALUE_ROSTER_SIZE_CEILING`, `draft.ts`'s `ROUNDS`) derives from this, never a
 * hardcoded 9/8.
 *
 * History: briefly cut 4 → 3 (2026-08-15) after a "wasted 9th roster spot" investigation showed
 * the last bench pick routinely landing on a near-0-FGA / 0-minute player. Restored to 4
 * (2026-08-19) once the AI was structurally blocked from drafting a same-position bench duplicate
 * (see `aiDrafter.ts`'s bench-redundancy-exclusion); 2026-08-30 confirmed as the active, verified
 * configuration — the full suite passes at 16 teams × 9 rounds (cap, backup-quality, rotation,
 * scoring, season and playoff regressions). Team Model v1 also models when the ninth slot may
 * legitimately sit outside a robust eight-man playoff rotation.
 */
// 2026-12-04 (`BENCH`, measurement; the user: "10 osobowa rotacja, każda pozycja ma zmiennika").
export const BENCH_SLOT_COUNT = Number(envVar('BENCH') ?? '5'); // ten-man roster: a backup for every position
export const ROSTER_SIZE = STARTER_SLOTS.length + BENCH_SLOT_COUNT; // 10
/** Backups the structured roster reads (each with a pair of slots); the bench's other spots are salary glue. */
export const STRUCT_BACKUPS = Number(envVar('STRUCT_BACKUPS') ?? '5');
export const GLUE_SLOTS = Math.max(0, BENCH_SLOT_COUNT - STRUCT_BACKUPS);
/** Lives here (not draft.ts) so it's available without a circular import wherever the
 * shared cap-legality math needs to know how many teams are contending for the same pool. */
export const TEAM_COUNT = 16;

/** 2026-11-20 (the user: "105-110 cap, tylko różnica ma być w ławkach a nie w starting5"; then
 * "80:30 dla zwykłego trybu", "niewidoczne dla gracza, po prostu ustawienia dla AI"): the AI keeps its
 * five dearest players within this share of the draft's cap, so the cap above the old 100.9 goes to its
 * bench. `TOP5_SHARE` (e.g. 0.7273 = 80/110); off (Infinity) unless set. `TOP5_CAP` = an absolute
 * limit at the normal cap, for the earlier measurements. */
export const TOP5_SHARE = 82.5 / 110;
