import type { Team } from './types';
import { offenseRating, defenseRating } from './ratingScale';
import { rankTeams, offenseScoreBreakdown, teamDefensiveTalentScore, rotationScore, talentOnDefenseScale } from './scoring';
import { rimPressureForFit } from './rimPressure';
import { playmakingScoreForPlayer } from './playmakingLookup';
import { teamSpacingValue } from './midrangeGravity';
import { playableMinutesCap } from './rotationRoleMinutes';
import { displayTierForSpan } from './grades';
import { MAX_MINUTES_PER_PLAYER } from './rotation';
import { fitScore, FIT_WEIGHTS } from './fit';
import { allAssignments, rankMinutes } from './rotation';
import { computeDefensiveTalent, computeOffensiveTalent } from './talent';
import { computeSpacing } from './spacing';
import { displayTalentForSpan, formatTal } from './grades';
import { tierContextWithSixthMan as tierContextFor } from './sixthMan';
import { archetypeDisplayName, defenseFirstBacked, teamStyleFor } from './championshipArchetype';
import { STARTER_SLOTS } from './positions';
import { buildMatchupCache } from './seasonSimulation';
import { projectMatchup } from './matchup';

/**
 * 2026-09-30, the user ("może po prostu export po drafcie wszystkich składów?"): every team of a
 * finished draft as plain text — scores, the ingredients behind them, the style tags and each
 * player's window, minutes and ratings — to paste into the engine-calibration sessions instead of
 * one screenshot per team. `scripts/calibrationReport.ts` prints the same text for seeded drafts.
 */
export function exportLeagueText(
  teams: Team[],
  opts: { seed?: number; titleOdds?: Map<string, number> } = {},
): string {
  const ranked = rankTeams(teams);
  // 2026-12-22 (the user: Sacramento 84 overall, 20-62): the season is played on the game margin, which adds the matchup layer
  // (style, mismatches, net rating) to overall — so each team also shows its average expected margin against the league.
  const cache = buildMatchupCache(teams);
  const simMargin = new Map(teams.map((t) => [t.id, teams.filter((o) => o.id !== t.id).reduce((a, o) => a + projectMatchup(t, o, cache.get(t.id), cache.get(o.id), 'season').marginA, 0) / Math.max(1, teams.length - 1)]));
  const lines: string[] = [];
  lines.push(`DRAFT EXPORT${opts.seed !== undefined ? ` · seed ${opts.seed}` : ''} · ${teams.length} teams`);
  lines.push('');
  for (const { team, breakdown: b, rank } of ranked) {
    const odds = opts.titleOdds?.get(team.id);
    const oddsText = odds === undefined ? '' : ` · title ${odds > 0 && odds < 0.01 ? '<1' : Math.round(odds * 100)}%`;
    lines.push(`#${rank} ${team.name}${team.isHuman ? ' (YOU)' : ''} — overall ${b.overall} (${b.overallExact.toFixed(2)}) · game strength ${(simMargin.get(team.id) ?? 0) >= 0 ? '+' : ''}${(simMargin.get(team.id) ?? 0).toFixed(1)}${oddsText}`);
    // 2026-12-10: the four score groups that add up to Overall (their share, then the 0-100 score).
    if (b.groups) lines.push(`Groups: ${(['starpower', 'offense', 'defense', 'chemistry'] as const).map((k) => `${k[0].toUpperCase()}${k.slice(1)} ${r(b.groups![k].score)} (${Math.round(b.groups![k].weight * 100)}%)`).join(' · ')}`);
    lines.push(
      `Talent ${r(talentOnDefenseScale(b.talentScore))} · Bench ${r(b.benchDepthScore)} · Offense ${r(b.offenseScore)} · Defense ${r(b.defenseScore)} · Spacing ${r(b.spacingScore)} · Fit ${r(b.fitScore)} · Rotation ${r(b.rotationScore)}`,
    );
    const off = offenseScoreBreakdown(team);
    const fit = fitScore(team);
    const c = fit.components;
    lines.push(
      `Offense: raw ${off.raw.toFixed(1)} · O-TAL ${r(off.otal)} · Creation ${r(c.creationStructure)} · Rim ${r(c.rimPressureTeam)} · Playmaking ${r(off.playmaking)} · Self-creation ${r(off.selfCreation)} · Mismatch ${r(off.mismatchStructure)}`,
    );
    lines.push(
      `Defense: D-TAL ${r(teamDefensiveTalentScore(team))} · Coverage ${r(c.defensiveRoleCoverage)} · Switch ${r(c.switchability)} · Hunt ${r(c.huntResistance)} · Elite-unit bonus ${r(c.defensiveCohesion)} · Reb ${r(c.reboundingBalance)}`,
    );
    const style = teamStyleFor(fit.inputs.primaryArchetype, fit.inputs.secondaryArchetype, fit.inputs.archetypeReport?.failureMode ?? null, b.defenseScore, b.offenseScore);
    const archetypes = [fit.inputs.primaryArchetype, fit.inputs.secondaryArchetype]
      .filter((a) => a && (a !== 'Defensive superteam' || defenseFirstBacked(b.defenseScore, b.offenseScore)))
      .map((a) => archetypeDisplayName(a as string));
    lines.push(`Style: ${style.label ?? '—'}${archetypes.length ? ` (${archetypes.join(' + ')})` : ''}${style.failureMode ? ` · risk: ${style.failureMode}` : ''}`);
    // Hunt and cohesion carry no Fit weight (Defense applies them), so they sit on the Defense line.
    // Spacing is the team Spacing score, printed once above.
    const weighted = Object.entries(c).filter(([k]) => FIT_WEIGHTS[k as keyof typeof FIT_WEIGHTS] > 0 && k !== 'spacingCompatibility');
    const penalty = fit.inputs.lineupPenalty;
    lines.push(`Fit: ${weighted.map(([k, v]) => `${k} ${r(v)}`).join(' · ')}${penalty >= 0.5 ? ` · lineup penalty −${r(penalty)}` : ''}`);
    const fi = fit.inputs;
    lines.push(
      `Fit inputs: on-ball demand ${fi.onBallDemand.toFixed(2)} · creators ${r(fi.primaryCreationSignal)}/${r(fi.secondaryCreationSignal)} · plus shooters ${fi.plusShooterCount} · hard non-spacers ${fi.hardNonSpacerCount} · POA ${fi.guardContainmentProvider ?? '—'} ${r(fi.guardContainment)} · wing ${fi.wingCoverageProvider ?? '—'} ${r(fi.wingCoverage)} · rim ${fi.rimProtectionProvider ?? '—'} ${r(fi.rimProtection)} · weak link ${fi.defensiveWeakLinkPlayer ?? '—'} ${r(fi.defensiveWeakLinkResistance)}`,
    );
    if (fit.notes.length) lines.push(`Fit notes: ${fit.notes.join(' | ')}`);
    const rot = rotationScore(team);
    const rotParts = Object.entries(rot.components).filter(([, v]) => v !== 0).map(([k, v]) => `${k} ${r(v)}`);
    lines.push(`Rotation: ${rotParts.join(' · ') || '—'}`);
    if (rot.notes.length) lines.push(`Rotation notes: ${rot.notes.join(' | ')}`);
    // 2026-12-10 (the user: the export showed minutes while the game shows the depth chart — Baron Davis read "7m at PG"
    // where the chart started him): each slot's starter / backup / emergency, as the results screen shows it.
    const chart = team.rotation ? (team.rotation.depthChart ?? rankMinutes(team.roster, team.rotation).depthChart) : undefined;
    if (chart) {
      const nm = (id?: string) => team.roster.find((p) => p.id === id)?.playerName ?? '—';
      lines.push(`Depth chart: ${STARTER_SLOTS.map((s) => `${s} ${nm(chart[s]?.starter)} / ${nm(chart[s]?.backup)} / ${nm(chart[s]?.rotation)}`).join(' · ')}`);
    }
    lines.push('Players: slot name years · min · TAL tier · O/D · SPC(team) · rim · playmaking · FGA · roles · max min');
    const bySlot = allAssignments(team);
    for (const slot of STARTER_SLOTS) {
      for (const e of bySlot.filter((a) => a.slot === slot && a.minutes > 0)) {
        const p = e.player;
        lines.push(
          `  ${slot.padEnd(2)} ${p.playerName} ${p.spanLabel} (${p.primaryPosition}) · ${Math.round(e.minutes)}m · TAL ${formatTal(displayTalentForSpan(tierContextFor(p)))} ${displayTierForSpan(tierContextFor(p))} · O ${offenseRating(p)} / D ${defenseRating(p)} (engine ${r(computeOffensiveTalent(p))} / ${r(computeDefensiveTalent(p))}) · SPC ${r(computeSpacing(p))}(${r(teamSpacingValue(p))}) · rim ${r(rimPressureForFit(p))} · PM ${playmakingScoreForPlayer(p) === null ? '—' : r(playmakingScoreForPlayer(p)!)} · FGA ${p.fga.toFixed(1)} · ${p.offensiveArchetype} / ${p.defensiveRole} · max ${r(playableMinutesCap(p, MAX_MINUTES_PER_PLAYER))}m`,
        );
      }
    }
    lines.push('');
  }
  return lines.join('\n');
}

function r(n: number): number {
  return Math.round(n);
}
