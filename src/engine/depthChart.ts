import type { PlayerSpan } from '../data/schema';
import type { Rotation } from './types';
import { STARTER_SLOTS, positionFitMultiplier } from './positions';
import { scoreTeam } from './scoring';
import { DC_MAX_SLOTS, DC_MAX_ALL, DC_ROLES, rankMinutesStrict, DC_AUTO, autoAssignRotation, rankMinutes, rotationFromDepthChart, type DepthChart, type DepthChartEntry } from './rotation';
import { envVar } from './env';

/** 2026-12-09 (`DC_OPT` passes, the user's option c): the automat's depth chart is the best one, not the projection of the
 * built rotation — single changes (a role given to another player, or two players swapping roles) are kept while they
 * raise `overallExact`. The player's own chart is rated against this one ("vs automat"). */
export const DC_OPT = Number(envVar('DC_OPT') ?? '0');
const DC_FIX = (envVar('DC_FIX') ?? '1') === '1';
const DC_BENCH_CAP = Number(envVar('DC_BENCH_CAP') ?? '0');
const DC_STARTER_UP = (envVar('DC_STARTER_UP') ?? '1') === '1';
/** `DC_DISTINCT` (on): the five starters and five main backups are ten different players — every position has its own
 * backup (the user, 2026-12-04); the rotation role may be a player who already holds one. */
const DC_DISTINCT = (envVar('DC_DISTINCT') ?? '1') === '1';
const ROLES: (keyof DepthChartEntry)[] = ['starter', 'backup', 'rotation'];

/** `DC_AUTO`: the automat's own rotation, with each starter / main backup the player changed swapped in at that slot —
 * the changed player takes the minutes of the role he was given there, the one he replaced takes his. The same chart as
 * the automat's reads exactly the automat's rotation. */
function chartOverAutomat(roster: PlayerSpan[], chart: DepthChart): Rotation {
  const base = autoAssignRotation(roster);
  const ranked = rankMinutes(roster, base);
  const auto = ranked.depthChart ?? {};
  // 2026-12-11 (`DC_FIX`, measurement; the user: Bogut set as the C backup played 0, Davis 11 there): the roles are read off
  // the ranked rotation, so the swaps work on that same rotation, not on the one before the minutes were ranked.
  const from = DC_FIX ? ranked : base;
  const slots = Object.fromEntries(Object.entries(from.slots).map(([s, a]) => [s, (a ?? []).map((x) => ({ ...x }))])) as Rotation['slots'];
  for (const slot of STARTER_SLOTS) for (const role of ['starter', 'backup'] as const) {
    const want = chart[slot]?.[role], had = (auto as Record<string, DepthChartEntry | undefined>)[slot]?.[role];
    if (!want || want === had) continue;
    const list = slots[slot] ?? (slots[slot] = []);
    const a = list.find((x) => x.playerId === had), b = list.find((x) => x.playerId === want);
    if (a && b) { const m = a.minutes; a.minutes = b.minutes; b.minutes = m; }
    else if (a) a.playerId = want;
    else list.push({ playerId: want, minutes: role === 'starter' ? 30 : 12 });
    if (role === 'starter') { const i = list.findIndex((x) => x.playerId === want); if (i > 0) list.unshift(...list.splice(i, 1)); }
  }
  // `DC_FIX`: a role the chart gives must be played — where the starter or main backup plays fewer minutes at the slot than
  // a player the chart did not name there (the automat's Bogut 0, Davis 12 at C), the two swap minutes.
  if (DC_FIX) for (const slot of STARTER_SLOTS) {
    const list = slots[slot] ?? (slots[slot] = []);
    for (const role of ['starter', 'backup'] as const) {
      const id = chart[slot]?.[role]; if (!id) continue;
      let me = list.find((x) => x.playerId === id);
      if (!me) { me = { playerId: id, minutes: 0 }; list.push(me); }
      const named = new Set([chart[slot]?.starter, chart[slot]?.backup]);
      const other = list.filter((x) => !named.has(x.playerId)).sort((a, b) => b.minutes - a.minutes)[0];
      if (other && other.minutes > me.minutes) { const m = me.minutes; me.minutes = other.minutes; other.minutes = m; }
    }
  }
  // A role added from outside the automat's slot listing: the slot is scaled back to 48 minutes.
  for (const slot of STARTER_SLOTS) { const list = slots[slot] ?? []; const sum = list.reduce((s, x) => s + x.minutes, 0); if (sum > 48) for (const x of list) x.minutes = Math.round((x.minutes * 48) / sum); }
  // 2026-12-11 (`DC_BENCH_CAP`, measurement; the user: Stojaković, backup at SF and PF, 37 minutes off the bench, Williams the SF
  // starter 23): a player who starts nowhere plays at most `DC_BENCH_CAP` minutes; the rest of each slot he is cut at goes to
  // that slot's starter first (up to his durability-free 40), then to the slot's other listed players.
  if (DC_BENCH_CAP > 0) {
    const starters = new Set(STARTER_SLOTS.map((s) => chart[s]?.starter).filter(Boolean));
    const total = (id: string) => STARTER_SLOTS.reduce((a, s) => a + (slots[s] ?? []).filter((x) => x.playerId === id).reduce((b, x) => b + x.minutes, 0), 0);
    for (const p of roster) {
      if (starters.has(p.id)) continue;
      let over = total(p.id) - DC_BENCH_CAP;
      for (const slot of STARTER_SLOTS) {
        if (over <= 0) break;
        const list = slots[slot] ?? []; const me = list.find((x) => x.playerId === p.id); if (!me || me.minutes <= 0) continue;
        const cut = Math.min(over, me.minutes); me.minutes -= cut; over -= cut;
        let give = cut;
        const st = list.find((x) => x.playerId === chart[slot]?.starter);
        if (st) { const add = Math.min(give, Math.max(0, 40 - total(st.playerId))); st.minutes += add; give -= add; }
        const others = list.filter((x) => x !== me && x !== st);
        for (const o of others) { if (give <= 0) break; const add = Math.min(give, Math.max(0, DC_BENCH_CAP - total(o.playerId))); o.minutes += add; give -= add; }
        if (give > 0) me.minutes += give;
      }
    }
  }
  // 2026-12-11 (`DC_STARTER_UP`, measurement; the user: Williams the SF starter 23, Stojaković off the bench 30): no player who
  // starts nowhere plays more than a starter — the starter takes minutes from the bench players at his own slot until he does.
  if (DC_STARTER_UP) {
    const starters = new Set(STARTER_SLOTS.map((s) => chart[s]?.starter).filter(Boolean));
    const tot = (id: string) => STARTER_SLOTS.reduce((a, s) => a + (slots[s] ?? []).filter((x) => x.playerId === id).reduce((b, x) => b + x.minutes, 0), 0);
    const benchMax = () => Math.max(0, ...roster.filter((p) => !starters.has(p.id)).map((p) => tot(p.id)));
    for (const slot of STARTER_SLOTS) {
      const id = chart[slot]?.starter; if (!id) continue;
      const list = slots[slot] ?? []; const st = list.find((x) => x.playerId === id); if (!st) continue;
      for (const o of list.filter((x) => !starters.has(x.playerId)).sort((a, b) => tot(b.playerId) - tot(a.playerId))) {
        const need = Math.min(benchMax() - tot(id), 40 - tot(id), o.minutes);
        if (need <= 0) break;
        o.minutes -= need; st.minutes += need;
      }
    }
  }
  return { ...(DC_FIX ? ranked : base), slots };
}
export function chartRotation(roster: PlayerSpan[], chart: DepthChart): Rotation {
  // `DC_AUTO`: the player's chart says who plays where; the automat's own minute model sets how long.
  if (DC_AUTO) return chartOverAutomat(roster, chart);
  return rankMinutesStrict(roster, rotationFromDepthChart(roster, chart));
}
export function chartScore(roster: PlayerSpan[], chart: DepthChart): number {
  return scoreTeam({ id: 'dc', name: '', draftSlot: 0, isHuman: false, roster, rotation: chartRotation(roster, chart) }).overallExact;
}
/** Is the chart legal: each slot a starter, no player twice at a slot, no player at more than `DC_MAX_SLOTS` slots. */
/** `distinct` false (the player's own chart): only the hard rules — five different starters, each player at two
 * positions at most; the ten-different-players rule binds the automat's search only. */
export function chartLegal(roster: PlayerSpan[], chart: DepthChart, distinct = DC_DISTINCT): boolean {
  const n = new Map<string, number>(), all = new Map<string, number>();
  for (const s of STARTER_SLOTS) {
    const e = chart[s]; if (!e?.starter) return false;
    const ids = [e.starter, e.backup, DC_ROLES >= 3 ? e.rotation : undefined, e.emergency].filter((x): x is string => !!x);
    if (new Set(ids).size !== ids.length) return false;
    // 2026-12-09 (the user: Grant Hill could not be an emergency PG): in the player's own chart the emergency role
    // (foul trouble only) does not count toward the two-position limit.
    const counted = distinct ? new Set(ids) : new Set([e.starter, e.backup].filter((x): x is string => !!x));
    for (const id of counted) n.set(id, (n.get(id) ?? 0) + 1);
    for (const id of ids) all.set(id, (all.get(id) ?? 0) + 1);
  }
  if ([...all.values()].some((v) => v > DC_MAX_ALL)) return false;
  const st = STARTER_SLOTS.map((sl) => chart[sl].starter);
  if (new Set(st).size !== st.length) return false;
  if (distinct) {
    // A main backup who already holds a core role is allowed only where no rostered player outside the core can play the slot.
    for (const sl of STARTER_SLOTS) if (!chart[sl].backup && roster.some((p) => p.id !== chart[sl].starter && positionFitMultiplier(p, sl) > 0)) return false;
    const coreCount = new Map<string, number>();
    for (const sl of STARTER_SLOTS) for (const id of [chart[sl].starter, chart[sl].backup]) if (id) coreCount.set(id, (coreCount.get(id) ?? 0) + 1);
    const free = roster.filter((p) => !coreCount.has(p.id));
    for (const sl of STARTER_SLOTS) {
      const b = chart[sl].backup;
      if (b && (coreCount.get(b) ?? 0) > 1 && free.some((p) => positionFitMultiplier(p, sl) > 0)) return false;
    }
  }
  return [...n.values()].every((v) => v <= DC_MAX_SLOTS);
}
let busy = false;
export function optimizeDepthChart(roster: PlayerSpan[], start: DepthChart, passes = DC_OPT): DepthChart {
  if (busy || passes <= 0) return start;
  busy = true;
  try {
    if (!chartLegal(roster, start)) return start;
    let best = structuredClone(start), bestV = chartScore(roster, best);
    const roles = ROLES.slice(0, DC_ROLES >= 3 ? 3 : 2);
    for (let pass = 0; pass < passes; pass++) {
      let improved = false;
      for (const slot of STARTER_SLOTS) for (const role of roles) for (const p of roster) {
        if (best[slot][role] === p.id || positionFitMultiplier(p, slot) <= 0) continue;
        const c = structuredClone(best);
        // p takes the role; if p already held a role at this slot, the two swap.
        const prev = c[slot][role];
        // p's starter / main-backup role elsewhere (or another role here) goes to the player he displaces.
        const core: (keyof DepthChartEntry)[] = ['starter', 'backup'];
        const at = role === 'rotation' ? STARTER_SLOTS.filter((sl) => sl === slot).flatMap((sl) => roles.filter((r) => c[sl][r] === p.id).map((r) => [sl, r] as const))
          : STARTER_SLOTS.flatMap((sl) => (sl === slot ? roles : core).filter((r) => c[sl][r] === p.id).map((r) => [sl, r] as const));
        c[slot][role] = p.id;
        for (const [sl, r] of at) c[sl][r] = prev;
        if (c[slot].emergency === p.id) c[slot].emergency = prev;
        if (!chartLegal(roster, c)) continue;
        const v = chartScore(roster, c);
        if (v > bestV + 1e-6) { best = c; bestV = v; improved = true; }
      }
      if (!improved) break;
    }
    return best;
  } finally { busy = false; }
}
