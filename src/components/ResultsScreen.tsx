import { BRAND, BRAND_SLUG } from '../brand';
import { powerRanking } from '../engine/powerRanking';
import { Fragment, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { DC, ROT_PAIRS, rankMinutes } from '../engine/rotation';
import { ladderResults, recordDraft } from '../online/career';
import { newsOf } from './collection';
import { collect, honorsIn, type YourLines } from './collectionCards';
import { CollectionNews } from '../night/collectionParts';
import { RunSummary } from './RunSummary';
import { offenseRating, defenseRating, RATING_MEDIAN } from '../engine/ratingScale';
import { ballSharers, rankTeams, offenseScoreBreakdown, talentOnDefenseScale, offenseParts, defenseParts, type ScoreBreakdown, type ScoreGroup } from '../engine/scoring';
import { SegBar, SegLegend } from './ScoreParts';
import { cx } from '../night/ui';
import { evaluateLeague, type TeamLeagueEvaluation } from '../engine/leagueSimulation';
import { engineTeamViews, seasonOutlook, seasonSeed, simulateLivePlayoffsAsync, simulateLiveSeasonAsync, type SimProgress } from '../engine/liveSeason';
import { STARTER_SLOTS } from '../engine/positions';
import type { Position } from '../data/schema';
import { allAssignments, primaryStarters, type ResolvedSlotAssignment } from '../engine/rotation';
import { draftPool } from '../data/draftPool';
import type { DraftHistoryEntry, Rotation, Team } from '../engine/types';
import { teamCodes, teamLabel } from '../engine/teamNames';
import { computeOffensiveTalent, computeDefensiveTalent } from '../engine/talent';
import { fitScore, type FitScoreResult } from '../engine/fit';
import { defensiveHuntability } from '../engine/defensiveHuntability';
import { generateRosterInsights, insightContextFor, type InsightCategory } from '../engine/insights';
import { explainMatchup } from '../engine/matchupExplanation';
import { seasonProfile } from '../engine/seasonProfile';
import { buildTeamFeatureSnapshot } from '../engine/insightMapper';
import { scoutStyleLine } from '../engine/styleLines';
import { teamStyleFor } from '../engine/championshipArchetype';
import { bestHistoricalComp } from '../engine/historicalComps';
import { type FeedbackEntry } from './FeedbackToggle';
// 2026-08-16, user's own ask ("dodasz to też na ostatni ekran ocen?"): reuses the exact same
// hover-stats popover the Overview grid's own drafted-pick cells already have (DraftBoard.tsx) —
// safe to import directly (not lazy) since GameShell already bundles DraftBoard and this file
// together as siblings, so nothing about the app's existing load-time split changes.
// 2026-09-14, user-reported live ("wyrzucamy historical challanges i what-if"): both panels
// dropped from this screen — `HistoricalChallengesPanel`/`WhatIfPanel` themselves are UNTOUCHED
// (not deleted), just no longer imported/rendered here. The user's own explicit plan for
// Historical Challenges is to reuse it as the base of a real separate game mode later, not to
// throw the work away — see [[player_skeleton_and_new_modes]].
import ChampionshipOdds from './ChampionshipOdds';
import { markStepDone } from './pathProgress';
import { TEAM_EXPORT_FOR_TESTING } from './testingFlags';
import AllMetrics, { RivalEdge } from './AllMetrics';
import { teamMetricValues, type TeamMetricValues } from '../engine/teamMetrics';

import { shortenName } from './ShotChip';
import { seasonPart, yourGames } from './playedGames';
import SeasonView, { seasonPlayed, type OnPlayed, type SeasonState } from './SeasonView';
import { bestNight } from './SeasonCalendar';
import { teamNickname } from '../engine/teamNames';
import {
  fieldGrade,
  type ProfileRow,
  type ReportExtra,
} from './ResultsReport';
import { withMemory } from './deskMemory';
import { DESK_CAST, buildDesk, buildRivalDesk, theirVoice, type DeskLine } from '../engine/desk';
import { exportFullDraft } from '../engine/draftExport';
import { dayTitle, type DailyDraftDay } from '../dailyDraftDay';
import { dailyDraftResult, dailyDraftStreak, saveDailyDraftResult, saveDailyDraftSeason } from './dailyDraftProgress';
import { DailyLeaderboard } from './DailyLeaderboard';
import { franchiseByName } from '../data/franchises';
import { moveOf } from '../online/ladder';
import { openFiles } from '../online/scouting';
import { LeagueMove } from '../night/Leagues';
import { Ranks } from '../night/Ranks';
import { ScoutRoom } from '../night/Scout';
import { Tomorrow } from '../night/Tomorrow';
import { dailyPoints, medianOf } from '../online/points';
import { DAILY_REPLAY_FOR_TESTING, tomorrowKey } from './dailyProgress';
import { copyLink, shareFilename, useSaveCardImage } from './shareSave';
import { BombReveal } from './BombCards';
import { maskText } from './bombMask';
import { deskLedger } from './deskLedger';
import type { PlayerSpan } from '../data/schema';
import { CAP_LIMIT, ROSTER_SIZE } from '../engine/positions';
import { Actions, Btn, Dialog, EmptyNote, H3, Kv, Mast, NightGame, NightVoices, PhoneDock, RosterList, Tally, fmtCaps, lastName, usePhone } from '../night/ui';
import { effectiveTalent } from '../engine/grades';
import { BEST_AI } from '../engine/leagues';
import { LeagueMark } from '../night/league';
import { RankHero, teamPanel } from '../night/seasonPieces';
import { primeOf } from '../engine/prime';
import { cancelIdle, scheduleIdle } from './idle';
import { NightConfirm, NightHowTo, NightSettings } from '../night/Dialogs';
import { DUEL_SCORES, DuelCard, ShareNight, type PosterData } from '../night/Share';

/** Fast enough to paint instantly even pre-caching; kept modest anyway since the precise pass
 * below replaces it within a moment either way. */
const FAST_TITLE_ODDS_SIMULATIONS = 500;
/** The engine's own real calibration default (`DEFAULT_SIMULATIONS`, leagueSimulation.ts) — what
 * Title Odds always meant to show, now affordable in the background instead of blocking paint. */
const PRECISE_TITLE_ODDS_SIMULATIONS = 20000;

/**
 * 2026-08-15, user-reported: the Rotation/Bench bracket tag next to a player's row used to read
 * `naturalPosition(playerName)` — a whole-career majority-vote label (naturalPosition.ts), built
 * from the FULL pool of that person's spans, not the ONE span actually drafted here. That's a
 * real, deliberate feature for a different purpose (a stable identity cue — see that file's own
 * docstring), but sitting next to a specific rotation slot it reads as "this player's position,"
 * and disagrees with the SPECIFIC span's own `primaryPosition`/`secondaryPositions` whenever a
 * person's early/late-career tag differs from their overall-career majority (confirmed directly:
 * Magic Johnson's 1981-83 span is primary SG/secondary PG in the data, but naturalPosition() reads
 * "PG/SG" from his whole career — exactly the "why isn't Magic at PG" confusion this was root-
 * caused to earlier in the same investigation). Shows the actual drafted span's own tag instead —
 * the one number that really drives `positionFitMultiplier`/rotation eligibility for THIS
 * assignment, so the bracket can never again disagree with why a player is slotted where he is.
 */

/** An online room's playoffs, round by round together (2026-11-13). */
export interface SyncPlayoffs {
  /** Rounds you may finish so far. */
  gate: number;
  waiting?: string;
  onShown: (roundsDone: number) => void;
  /** Set by the season: whether you're held at the room's slowest round right now. */
  onHeld?: (held: boolean) => void;
}

interface Props {
  /** The draft's rules, for the ? on this screen and in the season. */
  howToPlay?: ReadonlyArray<{ title: string; body: string }>;
  syncPlayoffs?: SyncPlayoffs;
  /** You came back to a season you had begun. */
  inSeason?: boolean;
  /** Your season goes on, or it is over: whether there is something to come back to (a free draft only). */
  onSeason?: (on: boolean) => void;
  /** Online: no rematch, the room is over. */
  online?: boolean;
  teams: Team[];
  /** Full draft history across every team, so each team's card can show its own pick order —
   * the user's own ask: "show team draft history in [results] screen." The live "Show Draft
   * History" toggle during the draft only covers the in-progress view; this is the same data,
   * scoped per team, on the screen that actually sticks around after the draft ends. */
  history: DraftHistoryEntry[];
  mode: 'developer' | 'player';
  onRestart: () => void;
  /** 2026-09-24: start a new draft straight from the results — `seed` given = the same board
   * again ("Rematch"), omitted = a fresh random one ("New draft"). */
  onRematch?: (seed?: number) => void;
  /** Read-only here — reactions made live during the draft (see `DraftHistory`/`GameShell`).
   * Folded into the same export as this screen's own roster-row reactions so a single downloaded
   * file has everything. */
  pickReactions: Record<number, FeedbackEntry>;
  /** Commissioner Mode's per-pick causal-reasoning notes (see `DraftHistory`/`GameShell`) — empty
   * for a normal single-human-team draft. Folded into the same export as everything else here. */
  pickReasoning: Record<number, string>;
  /** 2026-09-11, "Duel na seedzie" — the uint32 RNG seed this exact draft ran on (`DraftState.seed`,
   * already logged to the console in dev, already replayable via `?draftSeed=` — see
   * `GameShell.tsx`'s own `seedFromUrl` docstring). Threaded through here purely so the hero's
   * "Challenge a friend" button can build a shareable link — no new draft logic, this is the same
   * seed/replay mechanism that already existed, just surfaced in the UI for the first time. */
  draftSeed: number;
  /** The league it was played in; `unranked`: a friend's board or a rematch. */
  league?: number;
  unranked?: boolean;
  /** 2026-09-17, user's own ask ("challange a friend łączy dwie osoby, ale nie ma na koniec
   * porównania obu draftów"): the original "Duel na seedzie" spec deliberately left the actual
   * comparison to the two people manually ("no backend, no automatic comparison"). This closes
   * that gap the only way a 100%-client-side game can — the challenger's own headline result
   * (name/overall/rank/fieldSize) rides along AS PART OF the shareable link itself
   * (`copyChallengeLink` below encodes it, `GameShell.tsx`'s `challengerFromUrl` decodes it), so
   * the second player's own Results screen can show a real "you vs them" comparison the moment
   * their draft finishes — still no server, the URL IS the message. `undefined` for a normal
   * (non-challenge-link) draft. */
  challenger?: ChallengeChallenger;
  /** Today's daily draft (2026-10-16): the result is saved for the day (place, Overall, then the
   * season) and shared as text; `onRematch` replays it only while testing. */
  daily?: DailyDraftDay;
  /** The Bomb daily: his reveal tops the results; `onNamed` lifts his mask everywhere. */
  bomb?: { span: PlayerSpan; gem: boolean; named: boolean; onNamed: () => void };
}

/** See the `challenger` prop's own docstring on `Props` above for the full "no backend" story.
 * 2026-09-17, same-day follow-up (user's own ask: "krótkie porównanie składów + share" — a short
 * roster comparison, plus a share action, right on the popup): `starters` reuses the exact
 * `ShareCardStarter` shape the PNG share card already builds — same 5-slot
 * starting five, just the position+name a real user cares about for a quick "who'd you take at
 * PG" glance, not the full 9-man roster/minutes breakdown that would bloat the shareable link. */
export interface ChallengeChallenger {
  name: string;
  overall: number;
  rank: number;
  fieldSize: number;
  starters: ShareCardStarter[];
  /** 2026-09-17, same-day follow-up ("dawaj bardziej szczegółowy" — make it more detailed): the
   * same 7 `ScoreChip` values the hero's own "Team profile" row already shows for THIS team —
   * reused as-is rather than inventing a second breakdown, so a friend's popup reads exactly like
   * looking at their own Results screen would. Optional: an older-format link (before this
   * follow-up shipped) still shows the headline score + roster rows without this row. */
  scores?: { talent: number; benchDepth: number; offense: number; defense: number; spacing: number; fit: number; rotation: number };
  /** 2026-09-17, same-day follow-up (user: "dałoby radę zrobić tam rotacje tak jak na koniec
   * draftu" — do the rotation the same way the single-player Results screen does): a flat list of
   * every rotation slot assignment (one entry per contributor, so a combo guard covering both
   * PG/SG appears twice) — the same shape `results-hero-rotation`'s own `assignments` prop already
   * carries, just serializable. Optional: an older-format link falls back to `starters`-only. */
  rotation?: ChallengeRotationEntry[];
}

export interface ShareCardStarter {
  position: string;
  name: string;
}
interface ShareRosterRow {
  position: string;
  name: string;
  fga: number;
  minutes: number;
  isStarter: boolean;
}

/** One contributor's minutes at one rotation slot — see `rotation`'s own docstring on
 * `ChallengeChallenger` above. */
export interface ChallengeRotationEntry {
  slot: string;
  name: string;
  minutes: number;
}

/** 2026-09-09: the "correct any team's rotation from the results screen" feature (a reused
 * `RotationBuilder`) is no longer wired in — `correctedRotations` is always empty. Kept as a
 * single module-level stable reference so the `scoredTeams` `useMemo` below actually memoizes:
 * previously it was `const correctedRotations = {}` inside the component body, a fresh object
 * every render, which busted `scoredTeams` → `leagueEval` (`evaluateLeague`, ~1.5s) on every
 * re-render (accordion toggle, season-sim click). */
const EMPTY_CORRECTED_ROTATIONS: Record<string, Rotation> = {};


/** 1 -> "1st", 2 -> "2nd", 11 -> "11th" — plain English ordinal for the finish-position line. */
function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1: return `${n}st`;
    case 2: return `${n}nd`;
    case 3: return `${n}rd`;
    default: return `${n}th`;
  }
}

/**
 * 2026-09-11, competitor scouting report ("Scouting Report" artifact): every rival in this space
 * names the OUTCOME, not just the number — HoopsMatic's 73-9 game badges an 11-71 season as "TANK
 * COMMANDER". A bare "11th / 16" is correct but has no personality. Real sports vocabulary, not an
 * invented scale — six bands over a 16-team field, scored on rank (the thing a real GM/fan actually
 * says out loud) with a `tone` for the hero's accent color, reusing the existing score-band ladder
 * rather than a 7th palette.
 */
function resultTierLabel(rank: number, fieldSize: number): { label: string; tone: 1 | 2 | 3 | 4 | 5 | 6 } {
  const pct = rank / fieldSize; // lower = better
  if (rank === 1) return { label: 'Dynasty', tone: 6 };
  if (pct <= 0.2) return { label: 'Contender', tone: 5 };
  if (pct <= 0.4) return { label: 'Playoff Lock', tone: 4 };
  if (pct <= 0.6) return { label: 'Play-In Fight', tone: 3 };
  if (pct <= 0.85) return { label: 'Lottery Team', tone: 2 };
  if (rank < fieldSize) return { label: 'Full Rebuild', tone: 1 };
  return { label: 'Wooden Spoon', tone: 1 };
}

/** The link that gives a friend this exact board (`?draftSeed=`) with this result to beat: the
 * name, Overall, place, field, starting five, the seven scores and the rotation travel in the link
 * as positional tuples (`GameShell.tsx`'s `challengerFromUrl` decodes them), so their results screen
 * compares without a backend. */
function challengeUrl(o: {
  draftSeed: number;
  league?: number;
  teamName: string;
  overall: number;
  rank: number;
  fieldSize: number;
  starters: ShareCardStarter[];
  scores: number[];
  assignments: ResolvedSlotAssignment[];
}): string {
  const url = new URL(window.location.href);
  const params = new URLSearchParams();
  params.set('draftSeed', String(o.draftSeed));
  if (o.league) params.set('lg', String(o.league));
  params.set('cn', o.teamName);
  params.set('co', String(o.overall));
  params.set('cr', String(o.rank));
  params.set('cf', String(o.fieldSize));
  params.set('cs', JSON.stringify(o.starters.map((st) => [st.position, st.name])));
  params.set('cv', JSON.stringify(o.scores.map((v) => Math.round(v))));
  params.set('cx', JSON.stringify(o.assignments.map((x) => [x.slot, x.player.playerName, Math.round(x.minutes)])));
  url.search = `?${params.toString()}`;
  return url.toString();
}

/** A friend's challenge link opened this board: the two results side by side, the seven scores,
 * and the duel card to save. */
function ChallengeDuel({
  you,
  friend,
  scores,
  onClose,
}: {
  you: { name: string; overall: number; rank: number; fieldSize: number; starters: ShareCardStarter[] };
  friend: ChallengeChallenger;
  scores: number[];
  onClose: () => void;
}) {
  const card = useRef<HTMLDivElement>(null);
  const { saveState, saveImage } = useSaveCardImage(card, shareFilename(you.name, 'duel'), `${BRAND} duel`);
  const won = you.overall > friend.overall ? true : you.overall < friend.overall ? false : null;
  const labels = DUEL_SCORES;
  const theirs = friend.scores ? [friend.scores.talent, friend.scores.benchDepth, friend.scores.offense, friend.scores.defense, friend.scores.spacing, friend.scores.fit, friend.scores.rotation] : null;
  return (
    <Dialog title={won ? 'You win the duel' : won === false ? 'Your friend wins this one' : 'A tie'} onClose={onClose}>
      <p className="lead">Same 16-team board, same CPU GMs, two different drafts.</p>
      <table className="stand2 duel-t">
        <thead>
          <tr>
            <th />
            <th>You</th>
            <th>{friend.name}</th>
          </tr>
        </thead>
        <tbody>
          <tr className="you">
            <td className="nm">Team rating</td>
            <td>{you.overall}</td>
            <td>{friend.overall}</td>
          </tr>
          <tr>
            <td className="nm">Place</td>
            <td>
              {ordinal(you.rank)} / {you.fieldSize}
            </td>
            <td>
              {ordinal(friend.rank)} / {friend.fieldSize}
            </td>
          </tr>
          {theirs &&
            labels.map((l, i) => (
              <tr key={l}>
                <td className="nm">{l}</td>
                <td>
                  {Math.round(scores[i])}
                  {Math.round(scores[i]) > theirs[i] && <span className="up"> ▲</span>}
                </td>
                <td>
                  {theirs[i]}
                  {theirs[i] > Math.round(scores[i]) && <span className="up"> ▲</span>}
                </td>
              </tr>
            ))}
        </tbody>
      </table>
      <div className="btn2" style={{ marginTop: 16 }}>
        <Btn onClick={saveImage} disabled={saveState === 'building'}>
          {saveState === 'building' ? 'Saving…' : saveState === 'saved' ? '✓ Saved' : saveState === 'error' ? 'Try again' : 'Save the duel card'}
        </Btn>
        <Btn kind="line" onClick={onClose}>
          Back to the results
        </Btn>
      </div>
      {/* the card itself, laid out off screen for the saved image */}
      <div className="shx-off" aria-hidden inert>
        <div ref={card}>
          <DuelCard you={{ ...you, scores: scores.map(Math.round) }} friend={{ ...friend, scores: theirs ?? undefined }} />
        </div>
      </div>
    </Dialog>
  );
}

/** 2026-09-24: one concrete thing to try next draft, keyed to the human team's weakest score —
 * the results screen used to show the numbers (often a harsh 16th/16, 0% everywhere) without
 * ever saying what to do differently. */
const NEXT_DRAFT_TIP: Record<string, string> = {
  Talent: 'Talent was the main gap. The first three picks are where it comes from.',
  'Bench Depth': 'The bench lost minutes to every other bench. Keep some caps for rounds 6 to 9.',
  Offense: 'The offense was below the league. It was one creator and a few shooters short.',
  Spacing: 'Too few shooters. Two or three more in the first eight would fix it.',
  Fit: 'Several of your players do the same job.',
  Rotation: 'The rotation cost points: someone is out of position, or plays more minutes than he can take.',
};

/** 2026-09-25, user-reported ("Too many players needed the ball — nie jest to skład który wymaga
 * dużo piłki"): Fit blends ten separate components, so one generic "too many ball-dominant
 * players" line was wrong whenever creation wasn't the problem (that roster had Creation 95 and
 * Spacing fit 95; Switchability and Rim pressure were the real gaps). The Fit tip now names the
 * weakest component. */
const FIT_COMPONENT_TIP: Record<keyof FitScoreResult['components'], string> = {
  creationStructure: 'Too many players who need the ball, or too few. One or two is the usual number.',
  pairingStructure: 'No pick-and-roll pair. That takes a ball-handler and a big who rolls or shoots.',
  spacingCompatibility: 'Two players who don’t shoot shared the floor too often.',
  defensiveRoleCoverage: 'A rim protector or a wing for the other team’s best scorer was missing.',
  switchability: 'This five can’t switch. Too few of them can guard more than one position.',
  huntResistance: 'There was a weak defender to go at, and they went at him.',
  // 2026-11-28 (the user: 25/100 with no weak starter): this reads how close the whole rotation is to an elite unit (mean D-TAL 70 -> 90), not a weakness.
  defensiveCohesion: 'A good defense, but not a great one. The bench minutes count here too.',
  rimPressureTeam: 'Nobody got to the rim. This five lived on jump shots.',
  reboundingBalance: 'Rebounding was a weakness. The frontcourt had no real rebounder.',
  sizeCoverage: 'Too small for the positions, most of all at forward.',
  championshipStructure: 'No clear first option, or too many of them.',
};

/**
 * 2026-09-26, user-reported (Nash / Holiday / Durant / Jackson Jr. / Bill Russell: Offense 71 with
 * Creation 95 and Spacing fit 99, told to "draft a real shot creator and don't stack non-shooters";
 * "rozumiem że Bill Russell zaniżył atak, ale to powinno być powodem"): the Offense tip was one
 * generic sentence. It now names the heaviest drag — the rotation player (20+ min) furthest under
 * the median O-TAL of rotation players at the slot he plays most — and the weakest part of the
 * offense's own blend.
 */
const MEDIAN_OTAL_BY_SLOT: Record<Position, number> = { PG: 63, SG: 67, SF: 63, PF: 64, C: 62 };
const OFFENSE_PART_TIP: Record<'spacing' | 'rimPressure' | 'playmaking' | 'selfCreation', string> = {
  spacing: 'It needed more shooting around the ball.',
  rimPressure: 'It had nobody who finishes inside.',
  playmaking: 'It had no real passer.',
  selfCreation: 'It had nobody who creates his own shot late in the clock.',
};
function offenseTip(team: Team): string {
  const minutes = new Map<string, { player: ResolvedSlotAssignment['player']; total: number; bySlot: Map<Position, number> }>();
  for (const entry of allAssignments(team)) {
    const row = minutes.get(entry.player.id) ?? { player: entry.player, total: 0, bySlot: new Map<Position, number>() };
    row.total += entry.minutes;
    row.bySlot.set(entry.slot, (row.bySlot.get(entry.slot) ?? 0) + entry.minutes);
    minutes.set(entry.player.id, row);
  }
  const drag = [...minutes.values()]
    .filter((row) => row.total >= 20)
    .map((row) => {
      const slot = [...row.bySlot.entries()].sort((a, b) => b[1] - a[1])[0][0];
      const otal = Math.round(computeOffensiveTalent(row.player));
      return { row, slot, otal, gap: MEDIAN_OTAL_BY_SLOT[slot] - otal };
    })
    .filter((d) => d.gap >= 5)
    .sort((a, b) => b.gap * b.row.total - a.gap * a.row.total)[0];
  const parts = offenseScoreBreakdown(team);
  const [weakestPart] = (['spacing', 'rimPressure', 'playmaking', 'selfCreation'] as const)
    .map((k) => [k, parts[k]] as const)
    .sort((a, b) => a[1] - b[1])[0];
  if (!drag) return `The offense was below the league. ${OFFENSE_PART_TIP[weakestPart]}`;
  return `The offense was below the league. ${drag.row.player.playerName} is a ${offenseRating(drag.row.player)} on offense and plays ${Math.round(drag.row.total)} minutes at ${drag.slot}; the usual there is ${RATING_MEDIAN}. ${OFFENSE_PART_TIP[weakestPart]}`;
}

/**
 * 2026-11-04, the user (Mourning and Butler on the roster, told "a mid-round rim protector or wing
 * stopper would help"): the Defense tip names the weakest link who played real minutes instead of
 * one generic line, and only suggests the defensive job the roster actually lacks.
 */
function defenseTip(team: Team): string {
  const [weakest] = weakDefendersFor(team);
  const fit = fitScore(team);
  const hasRim = Boolean(fit.inputs.rimProtectionConfirmed);
  const hasWing = Boolean(fit.inputs.wingCoverageConfirmed);
  const missing = !hasRim && !hasWing ? 'a rim protector or a wing stopper' : !hasRim ? 'a rim protector' : !hasWing ? 'a wing stopper' : null;
  const lack = missing ? ` The roster also lacked ${missing}.` : '';
  if (!weakest) return `Defense was the main gap.${lack || ' Good defenders one by one, less good together.'}`;
  return `Defense was the main gap. ${weakest.name} is a ${weakest.rating} on defense and plays ${weakest.minutes} minutes at ${weakest.slot}. Opponents go at him.${lack}`;
}

export function nextDraftTip(label: string, team: Team): string | undefined {
  if (label === 'Offense') return offenseTip(team);
  if (label === 'Defense') return defenseTip(team);
  if (label !== 'Fit') return NEXT_DRAFT_TIP[label];
  const components = fitScore(team).components;
  const [weakest] = (Object.entries(components) as [keyof typeof components, number][]).sort((a, b) => a[1] - b[1])[0] ?? [];
  return weakest ? FIT_COMPONENT_TIP[weakest] : NEXT_DRAFT_TIP.Fit;
}

/**
 * Rotation players below their slot's value are named under the hero's Defense details.
 * 2026-09-26, the user ("50 dla słabego obrońcy zbyt ogólne, zależy od pozycji"; then, of a bottom-
 * third cut, "zbyt mało surowe"): the MEDIAN D-TAL of rotation-calibre spans (TAL 55+) at each
 * position — a C at 55 is a below-average C, a PG at 45 a below-average PG.
 */
const WEAK_DEFENDER_DTAL: Record<Position, number> = { PG: 49, SG: 43, SF: 47, PF: 58, C: 61 };

/** 2026-11-12 (TODO 17): each finding's number and the team's place in the league, for the Desk
 * to say after its take ("Spacing 82, 2nd of 16"). */
function deskReceipts(b: ScoreBreakdown, field: ScoreBreakdown[]): Partial<Record<InsightCategory, string>> {
  if (field.length < 2) return {};
  const say = (label: string, key: 'spacingScore' | 'defenseScore' | 'offenseScore' | 'benchDepthScore' | 'fitScore' | 'rotationScore') =>
    `${label} ${Math.round(b[key])}, ${ordinal(1 + field.filter((x) => x[key] > b[key]).length)} of ${field.length}`;
  const spacing = say('Spacing', 'spacingScore');
  const defense = say('Defense', 'defenseScore');
  const offense = say('Offense', 'offenseScore');
  const fit = say('Fit', 'fitScore');
  return {
    spacing, shooting: spacing,
    perimeter_defense: defense, rim_protection: defense, defensive_structure: defense, rebounding: defense,
    creation: offense, usage: offense, off_ball: offense,
    two_way: `${offense}; ${defense}`,
    depth: say('Bench', 'benchDepthScore'), rotation: say('Rotation', 'rotationScore'),
    fit, redundancy: fit, position: fit, cross: fit,
  };
}


/** What cost you most places, and one thing to do about it: the line under a draft that scored nothing (2026-12-29). */
const COST: [keyof ScoreBreakdown, string, string][] = [
  ['talentScore', 'top talent', 'The first three picks are where it comes from.'],
  ['benchDepthScore', 'bench', 'Keep some caps for rounds 6 to 9.'],
  ['spacingScore', 'shooting', 'Two or three more shooters would help.'],
  ['offenseScore', 'offense', 'Look at OFF before you pick.'],
  ['defenseScore', 'defense', 'Look at DEF before you pick.'],
  ['fitScore', 'team fit', 'Pick men who do different jobs.'],
  ['rotationScore', 'rotation', 'Somebody is out of position, or plays too much.'],
];
function costLine(b: ScoreBreakdown, field: ScoreBreakdown[]): string {
  const [, name, tip, place] = COST.map(([k, name, tip]) => [k, name, tip, 1 + field.filter((x) => (x[k] as number) > (b[k] as number)).length] as const).reduce((a, x) => (x[3] > a[3] ? x : a));
  return `Your ${name} was ${ordinal(place)} of ${field.length}. ${tip}`;
}

/** Your report's Draft Desk voices. The tone follows the final place (2026-09-24, user-reported
 * live: "wygrałem, czy jest sens żeby mnie pouczało?" — a champion got a "what held you back" list
 * and a "Next draft:" lecture). 1st: why you won + the one thing a rival could exploit, no advice.
 * 2026-10-08 (TODO "ton wyniku według miejsca"): the whole podium reads that way — 2nd and 3rd get
 * no lecture either, their weak spot only as what could threaten them. 4th: "to get over the top".
 * Everyone else: what worked, what held you back, and one thing to try next draft. */
function yourVoices({
  team,
  rank,
  fieldSize,
  breakdown,
  fieldMedians,
  seed,
  field = [],
  teams = [],
}: {
  team: Team;
  rank: number;
  fieldSize: number;
  breakdown: ScoreBreakdown;
  fieldMedians: Record<string, number>;
  seed: number;
  /** Every team's breakdown, for the Desk's numbers and places. */
  field?: ScoreBreakdown[];
  /** Every roster, for the capologist's books. */
  teams?: Team[];
}): DeskLine[] {
  const snapshot = buildTeamFeatureSnapshot(team);
  const insights = generateRosterInsights(snapshot, undefined, insightContextFor(breakdown, rank, fieldSize));
  const podium = rank <= 3;
  const scores: Record<string, number> = {
    Talent: breakdown.talentScore,
    'Bench Depth': breakdown.benchDepthScore,
    Offense: breakdown.offenseScore,
    Defense: breakdown.defenseScore,
    Spacing: breakdown.spacingScore,
    Fit: breakdown.fitScore,
    Rotation: breakdown.rotationScore,
  };
  const [weakestLabel] =
    Object.entries(scores).sort((a, b) => a[1] - (fieldMedians[a[0]] ?? 0) - (b[1] - (fieldMedians[b[0]] ?? 0)))[0] ?? [];
  // 2026-10-14: "The Desk" (engine/desk.ts) — the same findings, voiced by the panel; the host
  // closes with next draft's tip, which the podium never hears.
  return withMemory(String(seed), (recent, now) => buildDesk({
    team,
    strengths: insights.strengths,
    concerns: insights.concerns,
    rank,
    fieldSize,
    style: scoutStyleLine(snapshot, insights.strengths.slice(0, podium ? 3 : 2).map((i) => i.id))?.text,
    tip: !podium && weakestLabel ? nextDraftTip(weakestLabel, team) : undefined,
    seed,
    mem: { recent, now },
    receipts: deskReceipts(breakdown, field),
    ledger: teams.length ? deskLedger(team, teams) : undefined,
  }));
}

/** A rival's panel — the same insight engine, about them: what works, and what can sink them. */
function theirVoices(team: Team, breakdown: ScoreBreakdown, rank: number, fieldSize: number, seed: number, field: ScoreBreakdown[] = []): DeskLine[] {
  const snapshot = buildTeamFeatureSnapshot(team);
  const insights = generateRosterInsights(snapshot, undefined, insightContextFor(breakdown, rank, fieldSize));
  return buildRivalDesk({
    strengths: insights.strengths,
    concerns: insights.concerns,
    style: scoutStyleLine(snapshot, insights.strengths.slice(0, rank <= 3 ? 3 : 2).map((i) => i.id))?.text,
    rank,
    seed: seed + team.draftSlot,
    third: theirVoice,
    receipts: deskReceipts(breakdown, field),
  });
}

/** Rotation players below their slot's value — named under Defense details. See
 * `WEAK_DEFENDER_DTAL`. */
function weakDefendersFor(team: Team): { name: string; slot: Position; dtal: number; rating: number; minutes: number }[] {
  const minutes = new Map<string, { player: ResolvedSlotAssignment['player']; minutes: number; bySlot: Map<Position, number> }>();
  for (const entry of allAssignments(team)) {
    const row = minutes.get(entry.player.id) ?? { player: entry.player, minutes: 0, bySlot: new Map<Position, number>() };
    row.minutes += entry.minutes;
    row.bySlot.set(entry.slot, (row.bySlot.get(entry.slot) ?? 0) + entry.minutes);
    minutes.set(entry.player.id, row);
  }
  return [...minutes.values()]
    .filter((row) => row.minutes >= 15)
    .map((row) => {
      const slot = [...row.bySlot.entries()].sort((a, b) => b[1] - a[1])[0][0];
      const dtal = Math.round(computeDefensiveTalent(row.player));
      return { name: row.player.playerName, slot, dtal, rating: defenseRating(row.player), minutes: Math.round(row.minutes), gap: WEAK_DEFENDER_DTAL[slot] - dtal };
    })
    .filter((row) => row.gap > 0)
    .sort((a, b) => b.gap - a.gap)
    .slice(0, 2);
}

/** "Show what's behind each score": the ingredient bars, the season profile and every metric. */
function ScoreDetails({ team, breakdown, fit, field }: { team: Team; breakdown: ScoreBreakdown; fit: FitScoreResult; field: () => TeamMetricValues[] }) {
  const [all, setAll] = useState(false);
  const weakDefenders = weakDefendersFor(team);
  const profile = seasonProfile(breakdown, fit);
  return (
    <>
      {/* 2026-11-28: the Offense/Defense detail tables became the split bars above; the weakest links stay. */}
      {weakDefenders.length > 0 && (
        <p className="empty-note" style={{ marginTop: 8 }}>
          Weakest links:{' '}
          {weakDefenders.map((row, i) => (
            <span key={row.name}>
              {i > 0 && ', '}
              <b>{shortenName(row.name)}</b> defense {row.rating} at {row.slot} ({row.minutes} min)
            </span>
          ))}
        </p>
      )}
      <section>
        {/* 2026-10-29 (playtest 8: "wygląda jak dodany od niechcenia"): the season profile is a row of
            its own, like the scores above; the note on Role coverage went to that row's hint. */}
        <div className="sprof">
          <span className="sprof-k">Season profile</span>
          <b>{profile.label}</b>
          <span className="sprof-n">
            Regular season <b>{profile.regularSeason}</b>, Playoffs <b>{profile.playoffs}</b>
          </span>
          <small>{profile.explanation}</small>
        </div>
        <button type="button" className="lk-inline" style={{ marginTop: 12 }} onClick={() => setAll((v) => !v)}>
          {all ? 'Hide all metrics & inputs ▴' : 'All metrics & inputs ▾'}
        </button>
      </section>
      {all && (
        <AllMetrics
          values={teamMetricValues(team, fit)}
          field={field()}
          offenseScore={breakdown.offenseScore}
          defenseScore={breakdown.defenseScore}
          fit={fit}
          huntability={defensiveHuntability(team)}
          comp={bestHistoricalComp(team, breakdown, fit)}
        />
      )}
    </>
  );
}

/** 2026-12-10 (the user: "usunął ile coś waży, resztę w jednakowym pasku co i dlaczego, albo lista rozwijana"): a score
 * group as a card — name, score and grade, one meter; "What's in it" opens the parts, each on the same bar, and for
 * Offense and Defense the split of where the points came from. */
/** What the team pays next to this league, under the group it comes out of (`leagueCosts`): told from a point up. */
function leagueCostLine(key: ScoreGroup, team: Team, league: ScoreBreakdown['league']): string | null {
  const off = (v: number) => `${v.toFixed(1)} off the rating`;
  if (!league) return null;
  if (key === 'defense' && league.size >= 1) return `A small five for this league: ${off(league.size)}.`;
  if (key === 'offense' && league.spacing >= 1) return `Little shooting for this league: ${off(league.spacing)}.`;
  const men = key === 'chemistry' && league.ball >= 1 ? ballSharers(team).slice(0, 3).map((p) => lastName(p.playerName)) : [];
  if (men.length < 2) return null;
  return `${men.slice(0, -1).join(', ')} and ${men[men.length - 1]} ${men.length > 2 ? 'all' : 'both'} need the ball: ${off(league.ball)}. Only in the regular season.`;
}
function ScoreGroupCard({ g, tone, subs }: { g: { key: ScoreGroup; label: string; value: number; grade: string; cost: string | null; parts: ReturnType<typeof offenseParts> | null }; tone?: 'weak' | 'good'; subs: ProfileRow[] }) {
  const [open, setOpen] = useState(false);
  const pct = (v: number) => `${Math.max(0, Math.min(100, v))}%`;
  return (
    <div className={cx('scg', tone, open && 'open')}>
      <div className="scg-head">
        <span className="scg-name">{g.label}</span>
        {tone && <span className="scg-tag">{tone === 'weak' ? 'Your gap' : 'Your edge'}</span>}
        <span className="scg-score">{Math.round(g.value)}</span>
        <span className="scg-grade">{g.grade}</span>
      </div>
      <div className="scg-meter">
        <div className="bar"><i style={{ width: pct(g.value) }} /></div>
      </div>
      {g.cost && <p className="scg-cost">{g.cost}</p>}
      <button type="button" className="scg-more" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        {open ? 'Hide' : 'What’s in it'} <span aria-hidden>{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div className="scg-body">
          {g.parts && (
            <div className="scg-row">
              <div className="scg-row-h"><span className="k">Where the points came from</span></div>
              <SegBar parts={g.parts} />
              <SegLegend parts={g.parts} />
            </div>
          )}
          {subs.map((r) => {
            const info = INFO_ROWS.includes(r.label);
            return (
              <div key={r.label} className={cx('scg-row', info && 'info')}>
                <div className="scg-row-h">
                  <span className="k">{r.label}</span>
                  <span className="n">{Math.round(r.value)}</span>
                  <span className="g">{info ? 'shown, not scored' : r.grade}</span>
                </div>
                <div className="bar"><i style={{ width: pct(r.value) }} /></div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const GROUP_KEYS: ScoreGroup[] = ['starpower', 'offense', 'defense', 'chemistry'];
const GROUP_LABEL: Record<ScoreGroup, string> = { starpower: 'Starpower', offense: 'Offense', defense: 'Defense', chemistry: 'Chemistry' };
/** The rows under each group; Spacing and Rotation are shown but carry no weight of their own. */
const GROUP_PARTS: Record<ScoreGroup, string[]> = { starpower: ['Talent'], offense: ['Spacing'], defense: [], chemistry: ['Bench', 'Fit', 'Rotation'] };
const INFO_ROWS = ['Spacing', 'Rotation'];

export default function ResultsScreen({ teams, history, onRestart, onRematch: rematchProp, draftSeed, league, unranked, howToPlay = [], inSeason, onSeason, challenger, daily, bomb, syncPlayoffs, online }: Props) {
  const onRematch = online ? undefined : rematchProp;
  const [held, setHeld] = useState(false);
  const onPhone = usePhone();
  const [helpOpen, setHelpOpen] = useState<'howto' | 'settings' | null>(null);
  // Step 3 of the menu's learning path is done once a full draft reaches its results.
  useEffect(() => markStepDone('draft'), []);
  // Lookups used inside render loops (matchup opponents, draft-order rows, the bracket tree) —
  // Maps, not repeated `.find` over `teams` / the 9451-span `draftPool`.
  const teamsById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const teamById = (id: string) => teamsById.get(id);
  const draftPoolById = useMemo(() => new Map(draftPool.map((p) => [p.id, p])), []);
  const playerById = (id: string) => draftPoolById.get(id);
  // 2026-08-08, user's explicit ask: correct ANY team's rotation from this screen — no longer
  // wired in; `EMPTY_CORRECTED_ROTATIONS` is a stable module-level reference (see its docstring
  // for the perf reason). The `displayTeam` / `scoredTeams` plumbing stays so re-wiring a
  // corrector later is a one-line change, and the feedback-export schema is unchanged.
  const correctedRotations = EMPTY_CORRECTED_ROTATIONS;
  // 2026-10-08, the season on the live engine (the user: one season per draft, recap B, watch your
  // own playoff games): played in the background as soon as this screen opens — a few seconds,
  // in slices, so the page stays usable — and opened from the hero's "Your season".
  const [seasonState, setSeasonState] = useState<SeasonState>({ status: 'running', progress: null });
  const [seasonOpen, setSeasonOpen] = useState(inSeason === true);
  /** The Finals have just been shown: what a played season brings (`seasonDone`) counts from now on, not from when its screen is closed. */
  const [, seasonEnded] = useReducer((n: number) => n + 1, 0);
  const seasonOpenRef = useRef(false);
  seasonOpenRef.current = seasonOpen;
  // Scores, ranking and matchup simulation must all read the same corrected rotations as the
  // visible card. Previously only the minutes list and DRTG used a manual correction while the
  // chips/rank/odds silently kept the original auto-rotation, producing impossible combinations
  // such as Defense 76 beside a corrected-rotation DRTG of 87.0.
  const scoredTeams = useMemo(
    () => teams.map((team) => {
      const correction = correctedRotations[team.id];
      return correction ? { ...team, rotation: correction } : team;
    }),
    [teams, correctedRotations],
  );
  // `rankTeams` is `scoreTeam ×16` (~400ms) — memoized on the same `scoredTeams` identity as the
  // sim below so a feedback keystroke or accordion toggle doesn't re-score the whole field.
  // (During local calibration a scoring.ts HMR edit won't refresh this without a hard reload —
  // acceptable; the sim below already had the same property.)
  // 2026-12-22 (the user: a pre-season Power Ranking, the result after the season): the place is the Power Ranking — game
  // strength, what the season is played on; Overall stays as each team's breakdown.
  const power = useMemo(() => powerRanking(scoredTeams), [scoredTeams]);
  const ranked = useMemo(() => {
    const placeOf = new Map(power.map((r) => [r.team.id, r.place]));
    return rankTeams(scoredTeams).map((r) => ({ ...r, rank: placeOf.get(r.team.id) ?? r.rank })).sort((a, b) => a.rank - b.rank);
  }, [scoredTeams, power]);
  // 2026-12-22 (the user: Sacramento 84 overall, 20-62): the season is played on the game margin — overall plus the matchup layer
  // (style, mismatches, net rating). Each team's average expected margin against the field, so the two can be read side by side.
  const gameStrength = useMemo(() => new Map(power.map((r) => [r.team.id, r.strength])), [power]);
  // Projected record and zone beside the place (playtest list 15; `seasonOutlook`).
  const outlook = useMemo(() => seasonOutlook(engineTeamViews(scoredTeams)), [scoredTeams]);

  // 2026-09-14, user-reported live: Title Odds used to be a single 500-trial Monte Carlo estimate,
  // chosen specifically because the engine's real 20,000-trial default used to take ~1s and would
  // have blocked the results screen's first paint. Now that `matchupCache` above eliminates the
  // real bottleneck (`fitScore` re-derived per pair, not `evaluateLeague`'s own trial count —
  // measured, `scripts/_simPerfDiag.ts`, run once and discarded), the 500-trial pass below still
  // renders instantly, but a second, precise pass at the engine's own full default now runs once
  // the browser is idle and REPLACES it — the user watches the page immediately, then the odds
  // quietly firm up to the real number a moment later. `useAnimatedNumber` below turns that swap
  // into a visible tween instead of a silent jump.
  const fastLeagueEval = useMemo(() => evaluateLeague(scoredTeams, FAST_TITLE_ODDS_SIMULATIONS), [scoredTeams]);
  const [preciseLeagueEval, setPreciseLeagueEval] = useState<TeamLeagueEvaluation[] | null>(null);
  useEffect(() => {
    setPreciseLeagueEval(null);
    const handle = scheduleIdle(() => setPreciseLeagueEval(evaluateLeague(scoredTeams, PRECISE_TITLE_ODDS_SIMULATIONS)));
    return () => cancelIdle(handle);
  }, [scoredTeams]);
  const leagueEval = preciseLeagueEval ?? fastLeagueEval;
  const leagueEvalByTeamId = useMemo(() => new Map(leagueEval.map((entry) => [entry.teamId, entry])), [leagueEval]);

  /** The games you played and how your team plays the others (`playedGames.ts`), where there is one team of yours. */
  const mySeason = (seed: string) => {
    const me = scoredTeams.filter((t) => t.isHuman);
    return me.length === 1 ? seasonPart(seed, me[0].id, league) : undefined;
  };
  useEffect(() => {
    const abort = new AbortController();
    setSeasonState({ status: 'running', progress: null });
    let lastShown = 0;
    // Progress re-renders this whole screen, so only while the season sheet is open, 4x a second.
    const onProgress = (progress: SimProgress) => {
      const now = Date.now();
      if (!seasonOpenRef.current || now - lastShown < 250) return;
      lastShown = now;
      setSeasonState({ status: 'running', progress });
    };
    const seed = seasonSeed(scoredTeams);
    const handle = scheduleIdle(() => {
      simulateLiveSeasonAsync(scoredTeams, seed, onProgress, abort.signal, mySeason(seed))
        .then(async (season) => {
          const playoffs = await simulateLivePlayoffsAsync(scoredTeams, season.standings, seed, abort.signal, yourGames(seed).games);
          setSeasonState({ status: 'done', season, playoffs });
        })
        .catch((error: unknown) => {
          if ((error as { name?: string })?.name !== 'AbortError') throw error;
        });
    });
    return () => {
      cancelIdle(handle);
      abort.abort();
    };
  }, [scoredTeams]);

  // A game you played yourself, or another way to play from tonight on (2026-12-26 and 12-28, the match with a plan): the rest follows from it.
  const recount: OnPlayed = async (what) => {
    if (seasonState.status !== 'done') return;
    const seed = seasonSeed(scoredTeams), season = what === 'season' ? await simulateLiveSeasonAsync(scoredTeams, seed, undefined, undefined, mySeason(seed)) : seasonState.season;
    const playoffs = await simulateLivePlayoffsAsync(scoredTeams, season.standings, seed, undefined, yourGames(seed).games);
    setSeasonState((s) => (s.status === 'done' && s.season === seasonState.season ? { status: 'done', season, playoffs } : s));
  };

  // The one roster this screen exists to show off — the player's own, or (a defensive fallback for
  // a no-human commissioner draft) the Final Power Ranking's #1. Drives the hero header below.
  const heroRanked = ranked.find(({ team }) => team.isHuman) ?? ranked[0];
  const heroFit = useMemo(
    () => (heroRanked ? fitScore(displayTeam(heroRanked.team)) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [heroRanked?.team.id, scoredTeams],
  );
  // 2026-09-26: the "Next draft" tip names the area furthest BELOW THE FIELD, not the lowest raw
  // number — the chips sit on different scales (Rotation reads ~95 for most teams, Offense and
  // Defense average ~74), so the raw minimum was nearly always Offense after its recalibration.
  const fieldMedians = useMemo(() => {
    const median = (values: number[]) => {
      const sorted = [...values].sort((a, b) => a - b);
      return sorted[Math.floor(sorted.length / 2)] ?? 0;
    };
    const b = ranked.map((r) => r.breakdown);
    return {
      Talent: median(b.map((x) => x.talentScore)),
      'Bench Depth': median(b.map((x) => x.benchDepthScore)),
      Offense: median(b.map((x) => x.offenseScore)),
      Defense: median(b.map((x) => x.defenseScore)),
      Spacing: median(b.map((x) => x.spacingScore)),
      Fit: median(b.map((x) => x.fitScore)),
      Rotation: median(b.map((x) => x.rotationScore)),
    } as Record<string, number>;
  }, [ranked]);
  // Group C mockup 19: every metric for every team, for the field median and rank shown next to
  // each bar in "All metrics & inputs". Computed the first time any team's details are opened.
  const fieldMetricsRef = useRef<{ teams: Team[]; values: TeamMetricValues[] } | null>(null);
  const fieldMetrics = () => {
    if (fieldMetricsRef.current?.teams !== scoredTeams) {
      fieldMetricsRef.current = { teams: scoredTeams, values: scoredTeams.map((team) => teamMetricValues(team)) };
    }
    return fieldMetricsRef.current.values;
  };
  const heroStyle = teamStyleFor(
    heroFit?.inputs.primaryArchetype,
    heroFit?.inputs.secondaryArchetype,
    heroFit?.inputs.archetypeReport?.failureMode ?? null,
    heroRanked?.breakdown.defenseScore ?? 0,
    heroRanked?.breakdown.offenseScore,
  );
  // 2026-09-16, user-reported live ("zamiast starting 5 i bench, zróbmy tylko rotation i 5 kolumn
  // z pozycjami i minutami"): the hero's own "Starting five"/"Bench" split named a player's
  // CARD position (their primary position for bench rows — see `heroRoster` above), not which
  // SLOT(s) they actually play minutes at, so a combo guard backing up two positions would only
  // ever show once, under one label. Same per-slot shape the "Rotation" accordion further down
  // already builds (`allAssignments`, grouped by `STARTER_SLOTS`) — reused directly rather than
  // reshaping `heroRoster`, so a player split across slots shows under every slot they actually
  // cover, exactly like that accordion already does.
  const heroAssignments: ResolvedSlotAssignment[] = useMemo(
    () => (heroRanked ? allAssignments(displayTeam(heroRanked.team)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [heroRanked, correctedRotations],
  );
  // 2026-09-16, user-reported live ("KD był starterem a pokazuje Iguodale w s5"): the hero
  // Rotation panel's own entries were sorted purely by minutes, unlike the "Rotation" accordion
  // further down (which already keys off `primaryStarters` — see `starterKeys` there). Whenever a
  // bench player's actual minutes exceed the real starter's (a durability cap, an injury-style
  // rotation correction, etc.), the higher-minutes bench name floated to the TOP of the column,
  // reading as "this is the starter" even though the real lineup slot is still the other player.
  // Same fix, same shape as the accordion's `starterKeys` — computed once here and reused by the
  // hero panel's own sort below instead of duplicating `primaryStarters` a second time.
  const heroStarterKeys: Set<string> = useMemo(
    () => new Set(heroRanked ? primaryStarters(displayTeam(heroRanked.team)).map((entry) => `${entry.slot}|${entry.player.id}`) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [heroRanked, correctedRotations],
  );
  // 2026-09-18, user-reported live (screenshot: Jerry West showing "18m" with no visible pairing
  // to who covers his other 30, "brak dokładnej rotacji") — this used to be built separately from
  // `primaryStarters`/`benchWithMinutes`, labelling each bench row with the player's own
  // `primaryPosition` rather than the SLOT they actually cover. That's approximate at best (right
  // only when a bench player's natural position happens to match his backup slot) and can't
  // represent a combo backup covering two slots at all — exactly the gap the hero's own "Rotation"
  // panel above solved by switching to real per-slot `allAssignments` data. Rebuilt directly from
  // `heroAssignments`/`heroStarterKeys` instead of recomputing a second, looser approximation, so
  // the share modal/PNG's roster can never again disagree with what the on-screen Rotation panel
  // already shows.
  const heroRoster: ShareRosterRow[] = useMemo(() => {
    if (!heroRanked) return [];
    const assigned: ShareRosterRow[] = heroAssignments.map((a) => ({
      position: a.slot,
      name: a.player.playerName,
      fga: a.player.fga,
      minutes: a.minutes,
      isStarter: heroStarterKeys.has(`${a.slot}|${a.player.id}`),
    }));
    // `heroAssignments` only carries players the rotation actually gave minutes to — a genuine
    // 0-minute deep-bench roster spot (see `benchWithMinutes`'s own docstring: "including 0-minute
    // deep bench") never appears there at all. Fall back to the player's own `primaryPosition` for
    // exactly that remainder, same as before, so the roster still shows all 9 picks rather than
    // silently dropping whoever isn't in the active rotation.
    const assignedIds = new Set(heroAssignments.map((a) => a.player.id));
    const deepBench: ShareRosterRow[] = displayTeam(heroRanked.team).roster
      .filter((p) => !assignedIds.has(p.id))
      .map((p) => ({ position: p.primaryPosition, name: p.playerName, fga: p.fga, minutes: 0, isStarter: false }));
    return [...assigned, ...deepBench];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heroAssignments, heroStarterKeys, heroRanked]);
  // Still needed for `HeroResult`'s own "Challenge a friend" link (`copyChallengeLink`'s `cs` param)
  // and the challenge-comparison table's per-slot name lookup — unrelated to the removed PNG/
  // ShareModal-headshot-row use, which is the only consumer that went away with it.
  const heroStarters: ShareCardStarter[] = useMemo(
    () => heroRoster.filter((row) => row.isStarter).map((row) => ({ position: row.position, name: row.name })),
    [heroRoster],
  );

  /** The rotation actually shown on this screen for a team — its correction if one was made,
   * otherwise the original auto-assigned one. Every display/render site below should read
   * through this, not `team.rotation` directly, so a saved correction is reflected everywhere
   * (minutes list, bench, scoring) immediately, not just in the export. */
  function displayTeam(team: Team): Team {
    const correction = correctedRotations[team.id];
    return correction ? { ...team, rotation: correction } : team;
  }

  const codeByTeamId = useMemo(() => teamCodes(teams), [teams]);
  // 2026-10-08, results look C: every team's report is built from the same pieces.
  const fieldGroupScores = useMemo(
    () => Object.fromEntries(GROUP_KEYS.map((k) => [k, ranked.map((r) => r.breakdown.groups?.[k]?.score ?? 0)])) as Record<ScoreGroup, number[]>,
    [ranked],
  );
  const profileRows = (b: ScoreBreakdown): ProfileRow[] => [
    { label: 'Talent', value: talentOnDefenseScale(b.talentScore), grade: fieldGrade(talentOnDefenseScale(b.talentScore)) },
    { label: 'Offense', value: b.offenseScore, grade: fieldGrade(b.offenseScore) },
    { label: 'Defense', value: b.defenseScore, grade: fieldGrade(b.defenseScore) },
    { label: 'Spacing', value: b.spacingScore, grade: fieldGrade(b.spacingScore) },
    { label: 'Fit', value: b.fitScore, grade: fieldGrade(b.fitScore) },
    { label: 'Bench', value: b.benchDepthScore, grade: fieldGrade(b.benchDepthScore) },
    { label: 'Rotation', value: b.rotationScore, grade: fieldGrade(b.rotationScore) },
  ];
  const humanTeam = scoredTeams.find((team) => team.isHuman);
  const humanEval = humanTeam ? leagueEvalByTeamId.get(humanTeam.id) : undefined;
  const heroVoices = useMemo(
    () =>
      heroRanked?.team.isHuman
        ? yourVoices({ team: displayTeam(heroRanked.team), rank: heroRanked.rank, fieldSize: ranked.length, breakdown: heroRanked.breakdown, fieldMedians, seed: draftSeed, field: ranked.map((x) => x.breakdown), teams: ranked.map((x) => x.team) })
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [heroRanked, ranked.length, fieldMedians, draftSeed],
  );
  /** The extras under a team's profile: the score ingredients, the title path, the draft order. */
  const reportExtras = (team: Team, breakdown: ScoreBreakdown, fit: FitScoreResult): ReportExtra[] => {
    const evalRow = leagueEvalByTeamId.get(team.id);
    const teamHistory = history.filter((h) => h.teamId === team.id).sort((a, b) => a.pickNumber - b.pickNumber);
    const extras: ReportExtra[] = [
      { id: 'details', label: "What's behind each score", content: () => <ScoreDetails team={team} breakdown={breakdown} fit={fit} field={fieldMetrics} /> },
    ];
    if (evalRow) {
      extras.push({
        id: 'title',
        label: 'Title path',
        content: () => {
          const best = teamById(evalRow.bestMatchup.opponentId);
          const worst = teamById(evalRow.worstMatchup.opponentId);
          const bestFit = best ? fitScore(displayTeam(best)) : null;
          const worstFit = worst ? fitScore(displayTeam(worst)) : null;
          return (
            <ChampionshipOdds
              row={evalRow}
              allRows={leagueEval}
              teamById={teamById}
              ownFit={fit}
              bestOpponentFit={bestFit}
              worstOpponentFit={worstFit}
              bestExplanation={bestFit ? explainMatchup({ own: fit, opponent: bestFit, seriesWinProb: evalRow.bestMatchup.seriesWinProb })[0] : null}
              worstExplanation={worstFit ? explainMatchup({ own: fit, opponent: worstFit, seriesWinProb: evalRow.worstMatchup.seriesWinProb })[0] : null}
            />
          );
        },
      });
    }
    extras.push({
      id: 'order',
      label: 'Draft order',
      content: () => (
        <table className="log">
          <tbody>
            {teamHistory.map((entry) => {
              const p = playerById(entry.playerId);
              return (
                <tr key={entry.pickNumber} className={team.isHuman ? 'y' : 'a'}>
                  <td className="n">{entry.pickNumber}</td>
                  <td className="w">{p?.primaryPosition ?? ''}</td>
                  <td className="p">{p ? `${maskText(p.playerName)}, ${p.spanLabel}` : entry.playerId}</td>
                  <td className="c">{p ? fmtCaps(p.fga) : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ),
    });
    return extras;
  };

  // The season counts once it has been played to its end, not once the background run is done
  // (2026-11-12, the user: "nie pokazywać wyników sezonu w wynikach draftu, tylko jak ktoś zagra";
  // a daily player who never plays it gets the draft's points only). Read from the saved progress
  // each render, so closing the season view brings it in.
  const seasonDone = seasonState.status === 'done' && seasonState.playoffs !== null && seasonPlayed(scoredTeams);
  const goesOn = (seasonOpen || inSeason === true) && !seasonDone;
  useEffect(() => onSeason?.(goesOn), [goesOn, onSeason]);

  // 2026-10-09, descriptions plan: once the season has been played, one line on whether it agreed
  // with the grade — within two places of the draft rank, or not.
  const seasonVerdictLine = (() => {
    if (!heroRanked?.team.isHuman || seasonState.status !== 'done' || !seasonDone) return null;
    const place = seasonState.season.standings.findIndex((r) => r.teamId === heroRanked.team.id) + 1;
    if (place < 1) return null;
    const row = seasonState.season.standings[place - 1];
    const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
    return Math.abs(place - heroRanked.rank) <= 2
      ? `The season agreed: ${row.wins}-${row.losses}, ${ord(place)}.`
      : `The season disagreed: ${row.wins}-${row.losses}, ${ord(place)} (the draft grade had you ${ord(heroRanked.rank)}).`;
  })();


  // 2026-10-08, the user ("gracza bardziej interesuje na początku gdzie AI było lepsze niż dlaczego
  // w PO mamy mniejsze szanse"): an opened rival starts with the scores where they beat you, by how
  // much; then your series odds against them, their roster and their report.
  const humanRanked = ranked.find((r) => r.team.isHuman);

  // 2026-10-16, the daily drafts: the day keeps its first result — the place and Overall now, the
  // season once it has been played (the user: points for both, to a leaderboard later).
  // 2026-12-22: the result after the season — every draft, not only the daily.
  const dailySeasonView = useMemo(() => {
    if (!humanRanked || seasonState.status !== 'done' || !seasonDone) return null;
    const id = humanRanked.team.id;
    const place = seasonState.season.standings.findIndex((r) => r.teamId === id) + 1;
    const row = seasonState.season.standings[place - 1];
    if (!row) return null;
    const series = (seasonState.playoffs?.rounds ?? []).flat().filter((s) => s.teamAId === id || s.teamBId === id);
    const last = series[series.length - 1];
    const playoffs = seasonState.playoffs?.championId === id ? 'Champions' : last ? `Out in the ${last.roundLabel}` : 'Missed the playoffs';
    return { wins: row.wins, losses: row.losses, place, playoffs };
  }, [humanRanked, seasonState, seasonDone]);
  const dailySeason = useMemo(() => {
    if (!daily || !humanRanked || seasonState.status !== 'done' || !seasonDone) return null;
    const id = humanRanked.team.id;
    const place = seasonState.season.standings.findIndex((r) => r.teamId === id) + 1;
    const row = seasonState.season.standings[place - 1];
    if (!row) return null;
    const series = (seasonState.playoffs?.rounds ?? []).flat().filter((s) => s.teamAId === id || s.teamBId === id);
    const last = series[series.length - 1];
    const playoffs = seasonState.playoffs?.championId === id ? 'Champions' : last ? `Out in the ${last.roundLabel}` : 'Missed the playoffs';
    return { wins: row.wins, losses: row.losses, place, playoffs };
  }, [daily, humanRanked, seasonState, seasonDone]);
  useEffect(() => {
    if (daily && !daily.testing && humanRanked) saveDailyDraftResult(daily.mode, daily.day, { place: humanRanked.rank, field: ranked.length, overall: humanRanked.breakdown.overall, median: medianOf(ranked.map((r) => r.breakdown.overall)) });
  }, [daily, humanRanked, ranked.length]);
  useEffect(() => {
    if (daily && !daily.testing && dailySeason) saveDailyDraftSeason(daily.mode, daily.day, dailySeason);
  }, [daily, dailySeason]);
  // 2026-11-12, the career (online/career.ts): one entry per board, the title once the season is won.
  const careerMode = daily?.mode === 'bomb' || bomb ? 'bomb' : 'alltime';
  const careerId = daily ? `${careerMode}:daily:${daily.day}` : `${careerMode}:${draftSeed}`;
  // The title counts once the season is played, like the daily's season points (2026-11-12).
  // 2026-12-25: a league draft of your own moves you on the ladder and opens its rivals' scouting files.
  const onLadder = Boolean(league) && !unranked && !daily && !online;
  const [move, setMove] = useState<ReturnType<typeof moveOf>>(null);
  const [newFiles, setNewFiles] = useState(0);
  const [filesOpen, setFilesOpen] = useState(false);
  const careerTitle = humanRanked && seasonState.status === 'done' && seasonDone ? seasonState.playoffs?.championId === humanRanked.team.id : undefined;
  useEffect(() => {
    if (!humanRanked || daily?.testing || league === BEST_AI) return;
    // a daily opened again can play its season again: the first one (saved just above) is the one that counts
    const first = daily ? dailyDraftResult(daily.mode, daily.day)?.season : undefined;
    recordDraft({ id: careerId, mode: careerMode, daily: !!daily, place: humanRanked.rank, field: ranked.length, overall: humanRanked.breakdown.overall, title: first ? first.playoffs === 'Champions' : careerTitle, ...(onLadder ? { league } : {}) }, humanRanked.team.roster.map((s) => s.id));
    if (onLadder) setMove(moveOf(ladderResults(), careerId));
    if (league) {
      const fresh = openFiles(careerId, ranked.filter((r) => !r.team.isHuman).map((r) => ({ code: franchiseByName(r.team.name)?.code ?? '', above: r.rank > humanRanked.rank })).filter((r) => r.code));
      if (fresh) setNewFiles(fresh);
    }
  }, [careerId, careerMode, daily, humanRanked, ranked, careerTitle, league, onLadder]);
  // 2027-01-01, The Collection: the men of this draft, and once the season is over everything they did in it, game by game
  useEffect(() => {
    if (!humanRanked || daily?.testing || league === BEST_AI) return;
    const { id, roster } = humanRanked.team, before = daily ? dailyDraftResult(daily.mode, daily.day)?.season : undefined;
    if (careerTitle === undefined || seasonState.status !== 'done' || !seasonState.playoffs || newsOf(careerId)?.season) return collect(careerId, roster, { title: before?.playoffs === 'Champions' });
    const { season, playoffs } = seasonState, yours = (l: { spanId: string; line: YourLines['lines'][string] }[]) => Object.fromEntries(l.map((x) => [x.spanId, x.line]));
    const games: YourLines[] = [
      ...season.games.filter((g) => g.aId === id || g.bId === id).map((g) => (g.aId === id ? { lines: yours(g.lines[0]), by: g.final[0] - g.final[1] } : { lines: yours(g.lines[1]), by: g.final[1] - g.final[0] })),
      ...playoffs.rounds.flat().filter((s) => s.teamAId === id || s.teamBId === id).flatMap((s) => s.games.map((g) => (s.teamAId === id ? { lines: yours(g.lines[0]), by: g.final[0] - g.final[1], playoffs: true } : { lines: yours(g.lines[1]), by: g.final[1] - g.final[0], playoffs: true }))),
    ];
    collect(careerId, roster, { title: careerTitle }, games, honorsIn(season.awards, playoffs.finalsMvp, id), true);
  }, [careerId, daily, humanRanked, careerTitle, seasonState, league]);
  /** The season this daily has already had, before you opened it again. */
  const [seasonBefore] = useState(() => (daily && !daily.testing ? dailyDraftResult(daily.mode, daily.day)?.season : undefined));
  const [dailyCopied, setDailyCopied] = useState(false);
  async function copyDailyResult() {
    if (!daily || !humanRanked) return;
    // No names: the same draft is everyone's today.
    const lines = [
      `${BRAND} Daily, ${daily.mode === 'bomb' ? 'The Bomb' : 'All-Time'}, ${daily.day}`,
      daily.bomb ? `${daily.cap} caps, 💣 round ${daily.bomb.round}${bomb?.named ? (daily.bomb.gem ? ', a gem' : ', a role player') : ''}` : `${daily.cap} caps, ${daily.title}`,
      `Power ranking: ${ordinal(humanRanked.rank)} / ${ranked.length}, rating ${humanRanked.breakdown.overall}`,
    ];
    if (dailySeason) lines.push(`Season: ${dailySeason.wins}-${dailySeason.losses}, ${dailySeason.playoffs}`);
    if (await copyLink(lines.join('\n'))) {
      setDailyCopied(true);
      setTimeout(() => setDailyCopied(false), 2000);
    }
  }
  const [openTeam, setOpenTeam] = useState<string | null>(null);
  const [openExtra, setOpenExtra] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [duelOpen, setDuelOpen] = useState(() => challenger !== undefined);
  const [linkCopied, setLinkCopied] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);

  if (!heroRanked) return null;
  const hero = heroRanked;
  const played = seasonDone;
  const firstSeason = seasonBefore && !played && <EmptyNote>Your first season today was {seasonBefore.wins}–{seasonBefore.losses}. It is the one that counts.</EmptyNote>;
  // the season is over: the next draft is the button (2026-12-29, the first-game audit)
  const again = played && !daily && onRematch ? () => onRematch() : undefined;
  const heroTeam = displayTeam(hero.team);
  const fieldSize = ranked.length;
  const tier = resultTierLabel(hero.rank, fieldSize);
  // the hero's face: your best starter (never a mystery player, whose name is still hidden)
  const star = primaryStarters(heroTeam)
    .map((x) => x.player)
    .filter((sp) => maskText(sp.playerName) === sp.playerName)
    .sort((x, y) => primeOf(y) - primeOf(x))[0];
  const best = ranked[0]?.breakdown.overall ?? hero.breakdown.overall;
  const titleOdds = leagueEvalByTeamId.get(hero.team.id)?.championshipProbability ?? null;
  const pct = (v: number | null) => (v === null ? '—' : v > 0 && v < 0.01 ? '<1%' : `${Math.round(v * 100)}%`);
  const capsUsed = heroTeam.roster.reduce((sum, sp) => sum + sp.fga, 0);
  const capLimit = daily?.cap ?? CAP_LIMIT;
  const heroScores = [hero.breakdown.talentScore, hero.breakdown.benchDepthScore, hero.breakdown.offenseScore, hero.breakdown.defenseScore, hero.breakdown.spacingScore, hero.breakdown.fitScore, hero.breakdown.rotationScore];
  const link = challengeUrl({ draftSeed, league, teamName: hero.team.name, overall: hero.breakdown.overall, rank: hero.rank, fieldSize, starters: heroStarters, scores: heroScores, assignments: heroAssignments });
  async function challengeFriend() {
    if (await copyLink(link)) {
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    }
  }
  const myPicks = history.filter((h) => h.teamId === hero.team.id).sort((x, y) => x.pickNumber - y.pickNumber);
  const prof = profileRows(hero.breakdown);
  const heroOffenseParts = offenseParts(heroTeam);
  const heroDefenseParts = defenseParts(heroTeam);
  const groupRows = GROUP_KEYS.map((key) => {
    const g = hero.breakdown.groups?.[key];
    const value = g?.score ?? 0;
    // Offense and Defense lead with their own split; the same-named row underneath would repeat them.
    const parts = key === 'offense' ? heroOffenseParts : key === 'defense' ? heroDefenseParts : null;
    return { key, label: GROUP_LABEL[key], value, share: g?.weight ?? 0, grade: fieldGrade(value), cost: leagueCostLine(key, heroTeam, hero.breakdown.league), parts };
  });
  const groupGap = (r: (typeof groupRows)[number]) => r.value - (medianOf(fieldGroupScores[r.key]) ?? 0);
  const weakGroup = [...groupRows].sort((x, y) => groupGap(x) - groupGap(y))[0]?.key;
  const strongGroup = [...groupRows].sort((x, y) => groupGap(y) - groupGap(x))[0]?.key;
  // 2026-10-29 (playtest 5: "Two layers: Kawhi on the wing, Chet at the rim" as the headline, no
  // Shaq): the headline is the desk's first take that names one of the team's two best players;
  // with none, it says who they are.
  const topTwo = [...heroTeam.roster].sort((a, b) => effectiveTalent(b) - effectiveTalent(a)).slice(0, 2);
  const takes = heroVoices.filter((l) => l.kind === 'praise' || l.kind === 'concern');
  const namesTop = (l: DeskLine) => topTwo.some((sp) => l.text.includes(lastName(sp.playerName)));
  const quote: DeskLine | null =
    takes.find(namesTop) ??
    (takes[0] && topTwo.length === 2
      ? { ...takes[0], text: `${topTwo[0].playerName} and ${topTwo[1].playerName}. Two of the best players on the floor, every night.` }
      : (takes[0] ?? null));

  // Your roster by slot: the starter on the card, who comes in for him underneath.
  // 2026-12-09 (the user: "to powinno być widoczne na tym wyglądzie"): with the depth chart on, the roster shows the
  // chart itself — starter, backup, emergency — not the engine's stints.
  // 2026-12-23 (the user: the results still showed starter · backup · emergency): in the pair rotation the roster
  // reads its pairs and minutes, not the old depth chart.
  const pairMode = ROT_PAIRS && heroTeam.roster.length === 10;
  const heroChart = DC && !pairMode ? heroTeam.rotation?.depthChart : undefined;
  const chartRows = heroChart
    ? STARTER_SLOTS.map((slot) => {
        const pick = (id?: string) => heroTeam.roster.find((p) => p.id === id);
        const st = pick(heroChart[slot]?.starter);
        const others = [pick(heroChart[slot]?.backup), pick(heroChart[slot]?.rotation)].filter((p): p is NonNullable<typeof p> => !!p);
        return { slot, starter: st ? { player: st, minutes: 0 } : undefined, others: others.map((p) => ({ player: p, minutes: 0 })) };
      })
    : null;
  const bySlot = STARTER_SLOTS.map((slot) => {
    // With the depth chart on, the engine's zero-minute stints are not roles (the user: "0m" rows).
    const rows = heroAssignments.filter((x) => x.slot === slot && (!DC || pairMode || x.minutes > 0));
    const starter = rows.find((x) => heroStarterKeys.has(`${x.slot}|${x.player.id}`)) ?? rows[0];
    const others = rows.filter((x) => x !== starter).sort((x, y) => y.minutes - x.minutes);
    return { slot, starter, others };
  });
  const playing = new Set(heroAssignments.map((x) => x.player.id));
  const dnp = heroTeam.roster.filter((sp) => !playing.has(sp.id));

  const poster: PosterData = {
    mode: daily ? (daily.mode === 'bomb' ? 'Daily Bomb' : 'Daily All-Time Draft') : 'All-Time Draft',
    date: daily ? new Date(`${daily.day}T12:00:00`) : new Date(),
    team: hero.team.name,
    big: { over: teamNickname(teamLabel(hero.team)), value: ordinal(hero.rank), under: `of ${fieldSize}` },
    eb: `Power Ranking, ${teamLabel(hero.team)}`,
    head: tier.label,
    line: heroStyle.label ? `${heroStyle.label}.` : undefined,
    five: bySlot.flatMap((x) => (x.starter ? [{ span: x.starter.player, num: Math.round(x.starter.player.fga * 10) / 10 }] : [])),
    bench: heroTeam.roster.filter((sp) => !bySlot.some((x) => x.starter?.player.id === sp.id)).map((sp) => ({ span: sp, num: Math.round(sp.fga * 10) / 10 })),
    unit: 'caps',
    prof: prof.slice(0, 5).map((r) => ({ label: r.label, value: Math.round(r.value) })),
    strip: [
      ['Team rating', hero.breakdown.overall],
      ['Best', best],
      ['Title odds', pct(titleOdds)],
    ],
    foot: daily ? 'One board for everyone today.' : `Same ${fieldSize} teams. Your turn.`,
  };

  const onHowTo = () => setHelpOpen('howto');
  const onSettings = () => setHelpOpen('settings');
  const links = { onMenu: () => setExitOpen(true), onHowTo, onSettings };
  const helpWindow =
    helpOpen === 'settings' ? (
      <NightSettings onClose={() => setHelpOpen(null)} />
    ) : helpOpen === 'howto' ? (
      <NightHowTo lead={`All-Time Draft, ${fieldSize} teams, ${ROSTER_SIZE} rounds, then the season.`} rules={howToPlay.map((r) => [r.title, r.body] as [string, ReactNode])} onClose={() => setHelpOpen(null)} />
    ) : null;
  const aside = (
    <>
      <Mast title={daily ? (daily.mode === 'bomb' ? 'Daily Bomb' : 'Daily All-Time Draft') : 'All-Time Draft'} daily={!!daily} sub={daily ? `${daily.title}, final` : `Final, ${fieldSize} teams, 10 rounds`} />
      <Tally you={ordinal(hero.rank)} mid={hero.breakdown.overall} ai={pct(titleOdds)} youK="Power rank" midK="Team rating" aiK="Title" plain />
      {(() => { const g = gameStrength.get(hero.team.id) ?? 0; return <Kv k="Per game" v={`${g >= 0 ? '+' : ''}${g.toFixed(1)} pts`} />; })()}
      {dailySeasonView && <Kv k="Final" v={`${ordinal(dailySeasonView.place)}, ${dailySeasonView.wins}-${dailySeasonView.losses}, ${dailySeasonView.playoffs}`} gold />}
      <section>
        {/* Caps, not a pick count (mockup MC2): the nine are on the list below. */}
        <H3 note={`${fmtCaps(capsUsed)} / ${fmtCaps(capLimit)} caps`}>Your draft</H3>
        <table className="log">
          <tbody>
            {myPicks.map((h) => {
              const sp = playerById(h.playerId) ?? heroTeam.roster.find((r) => r.id === h.playerId);
              return (
                <tr key={h.pickNumber} className="y">
                  <td className="n">{h.pickNumber}</td>
                  <td className="w">{sp?.primaryPosition ?? ''}</td>
                  <td className="p">{sp ? maskText(sp.playerName) : h.playerId}</td>
                  <td className="c">{sp ? fmtCaps(sp.fga) : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      {challenger && (
        <section>
          <H3>The duel</H3>
          <Kv k={challenger.name} v={challenger.overall} />
          <Kv k="You" v={hero.breakdown.overall} />
        </section>
      )}
      {daily && (
        <DailyLeaderboard
          mode={daily.mode}
          day={daily.day}
          testing={daily.testing}
          version={dailySeason ? 1 : 0}
          proof={humanRanked?.team.rotation ? { teamName: humanRanked.team.name, picks: history.map((h) => [h.teamId, h.playerId] as [string, string]), roster: humanRanked.team.roster.map((p) => p.id), rotation: humanRanked.team.rotation } : undefined}
        />
      )}
      {daily && !daily.testing && (
        <Tomorrow daily="All-Time daily" brings={dayTitle('alltime', tomorrowKey())} />
      )}
      <Actions links={{ ...links, menuPhoneOnly: true }}>
        {again && <Btn onClick={again}>Draft again</Btn>}
        <Btn kind={again ? 'line' : undefined} onClick={() => setSeasonOpen(true)}>
          {played ? 'Open the season' : seasonBefore ? 'Season again' : 'Play the season'}
        </Btn>
        {firstSeason}
        <div className="btn2">
          <Btn kind="line" onClick={() => setShareOpen(true)}>
            Share
          </Btn>
          {daily ? (
            <Btn kind="line" onClick={copyDailyResult}>
              {dailyCopied ? '✓ Copied' : 'Copy result'}
            </Btn>
          ) : online ? null : (
            // A room's board can't be replayed alone (2026-11-13): no Challenge online.
            <Btn kind="line" onClick={challengeFriend}>
              {linkCopied ? '✓ Copied' : 'Challenge'}
            </Btn>
          )}
        </div>
        {challenger && (
          <Btn kind="line" onClick={() => setDuelOpen(true)}>
            Compare with your friend
          </Btn>
        )}
        {!daily && onRematch && (
          <>
            {!again && (
              <Btn kind="line" onClick={() => onRematch()}>
                New draft
              </Btn>
            )}
            <Btn kind="line" onClick={() => onRematch(draftSeed)}>
              Rematch this board
            </Btn>
          </>
        )}
        {daily && DAILY_REPLAY_FOR_TESTING && onRematch && (
          <Btn kind="line" onClick={() => onRematch()}>
            Replay (testing)
          </Btn>
        )}
        {TEAM_EXPORT_FOR_TESTING && (
          <FullExportButton
            build={() =>
              exportFullDraft({
                seed: draftSeed,
                teams: scoredTeams,
                history,
                codes: codeByTeamId,
                titleOdds: new Map(leagueEval.map((e) => [e.teamId, e.championshipProbability])),
                voices: (team) => {
                  const r = ranked.find((x) => x.team.id === team.id);
                  if (!r) return [];
                  const lines = team.isHuman
                    ? yourVoices({ team: displayTeam(team), rank: r.rank, fieldSize: ranked.length, breakdown: r.breakdown, fieldMedians, seed: draftSeed, field: ranked.map((x) => x.breakdown), teams: ranked.map((x) => x.team) })
                    : theirVoices(displayTeam(team), r.breakdown, r.rank, ranked.length, draftSeed, ranked.map((x) => x.breakdown));
                  return lines.map((l) => ({ who: DESK_CAST[l.who].name, what: l.kind, text: l.text }));
                },
                season: seasonState.status === 'done' ? seasonState.season : null,
                playoffs: seasonState.status === 'done' ? seasonState.playoffs : null,
              })
            }
            seed={draftSeed}
            seasonReady={seasonState.status === 'done'}
          />
        )}
        {/* a real button, not only the small "← Menu" link (playtest 2026-10-22) */}
        <Btn kind="line" onClick={links.onMenu}>
          Main menu
        </Btn>
      </Actions>
    </>
  );

  // 2026-10-30, the user ("te metryki by można dać po lewej stronie"): your own score details sit
  // under "Why you finished here", beside the room, instead of in the accordion below it.
  const extras = reportExtras(heroTeam, hero.breakdown, heroFit ?? fitScore(heroTeam)).filter((e) => e.id !== 'details');
  const overlay = (
    <>
      {helpWindow}
      {shareOpen && <ShareNight d={poster} link={daily ? undefined : link} fileName={teamLabel(hero.team)} onClose={() => setShareOpen(false)} />}
      {duelOpen && challenger && (
        <ChallengeDuel
          you={{ name: hero.team.name, overall: hero.breakdown.overall, rank: hero.rank, fieldSize, starters: heroStarters }}
          friend={challenger}
          scores={heroScores}
          onClose={() => setDuelOpen(false)}
        />
      )}
      {exitOpen && (
        <NightConfirm title="Back to the menu?" lead="Your draft is graded and kept in this result only until you leave." yes="Stay" no="Back to menu" onYes={() => setExitOpen(false)} onNo={onRestart} />
      )}
    </>
  );

  if (seasonOpen) {
    // 2026-11-12, the run's last word (the user: "na sam koniec podsumowanie: które miejsce w PR, które w
    // sezonie, ile XP"): the draft's rank, the season, the playoffs, the points and the XP it earned.
    let summary: ReactNode = null;
    if (humanRanked && seasonState.status === 'done' && seasonState.playoffs) {
      const { season, playoffs } = seasonState;
      const id = humanRanked.team.id;
      const seed = season.standings.findIndex((r) => r.teamId === id) + 1;
      const row = season.standings[seed - 1];
      const runs = playoffs.rounds.flat().filter((x) => x.teamAId === id || x.teamBId === id);
      const last = runs[runs.length - 1];
      const po = playoffs.championId === id ? '🏆 Champions' : last ? `Out in the ${last.roundLabel.replace('Quarterfinals', 'quarters').replace('Semifinals', 'semis')}` : 'Missed';
      const dayResult = daily && !daily.testing ? dailyDraftResult(daily.mode, daily.day) : null;
      const dayPts = dayResult ? dailyPoints({ mode: daily!.mode, ...dayResult, streak: dailyDraftStreak(daily!.mode, daily!.day) }).total : null;
      summary = (
        <RunSummary
          careerId={careerId}
          dayPoints={dayPts}
          rows={[
            ['Power ranking', `${ordinal(humanRanked.rank)} of ${ranked.length}`],
            ['Season', row ? `${row.wins}–${row.losses}, ${ordinal(seed)} seed` : '—'],
            ['Playoffs', po],
          ]}
        />
      );
    }
    return (
      <>
        {held && syncPlayoffs && <div className="mp-busy">The room plays the playoffs together: the next round opens when {syncPlayoffs.waiting ?? 'everyone'} has seen this one.</div>}
        <SeasonView teams={scoredTeams} place={humanRanked?.rank} codes={codeByTeamId} state={seasonState} onClose={() => setSeasonOpen(false)} help={{ onHowTo, onSettings, open: helpOpen !== null }} sync={syncPlayoffs ? { ...syncPlayoffs, onHeld: setHeld } : undefined} onPlayed={syncPlayoffs ? undefined : recount} end={{ onMenu: () => (seasonPlayed(scoredTeams) && onSeason?.(false), onRestart()), onNewDraft: !daily && onRematch ? () => onRematch() : undefined, summary, onFinished: seasonEnded, news: !daily?.testing && league !== BEST_AI && <CollectionNews id={careerId} special /> }} />
        {helpWindow && <div className="nt">{helpWindow}</div>}
      </>
    );
  }

  // 2026-10-22, playtest ("brakuje informacji kto wygrał mistrzostwo", "jak damy back to the results
  // to powinno być jakieś podsumowanie sezonu"; mockup `alltime.html` #yourSeason): once the season
  // has been played to the end, the results carry it.
  let yourSeason: ReactNode = null;
  if (played && seasonState.status === 'done' && seasonState.playoffs) {
    const { season, playoffs } = seasonState;
    const id = hero.team.id;
    const seed = season.standings.findIndex((r) => r.teamId === id) + 1;
    const row = season.standings[seed - 1];
    const runs = playoffs.rounds.flat().filter((x) => x.teamAId === id || x.teamBId === id);
    const last = runs[runs.length - 1];
    const result = playoffs.championId === id ? 'Champions' : last ? `Out in the ${last.roundLabel.replace('Quarterfinals', 'quarters').replace('Semifinals', 'semis')}` : 'Missed the playoffs';
    const champ = scoredTeams.find((t) => t.id === playoffs.championId);
    const mine = season.players.filter((l) => l.teamId === id);
    const scorer = [...mine].filter((l) => l.games >= 20).sort((a, b) => b.totals.pts / b.games - a.totals.pts / a.games)[0];
    const last1 = (n: string) => maskText(n).split(' ').slice(-1)[0];
    const a = season.awards;
    const awards = [
      a.mvp?.teamId === id && `${last1(a.mvp.span.playerName)} MVP`,
      a.dpoy?.teamId === id && `${last1(a.dpoy.span.playerName)} DPOY`,
      a.sixthMan?.teamId === id && `${last1(a.sixthMan.span.playerName)} Sixth Man`,
      ...a.allNba.flatMap((team, k) => team.filter((l) => l.teamId === id).map((l) => `${last1(l.span.playerName)} All-NBA ${['1st', '2nd', '3rd'][k]}`)),
      ...a.allDefense.flatMap((team, k) => team.filter((l) => l.teamId === id).map((l) => `${last1(l.span.playerName)} All-Defense ${['1st', '2nd'][k]}`)),
    ].filter((x): x is string => Boolean(x));
    const night = bestNight(season, id);
    const nightTop = night ? night.game.top[night.side] : null;
    const nightSpan = nightTop ? mine.find((l) => l.span.id === nightTop.spanId)?.span : undefined;
    const nightOpp = night ? scoredTeams.find((t) => t.id === (night.side === 0 ? night.game.bId : night.game.aId)) : undefined;
    const ordinalOf = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
    yourSeason = (
      <section className="ysea">
        <H3 note="played">Your season</H3>
        <div className="ysea-strip">
          <div>
            <span>Season</span>
            <b>
              {row.wins}–{row.losses}
            </b>
          </div>
          <div>
            <span>Seed</span>
            <b>{ordinalOf(seed)}</b>
          </div>
          <div>
            <span>Playoffs</span>
            <b className="w">{playoffs.championId === id ? '🏆 Champions' : result}</b>
          </div>
          <div>
            <span>Champions</span>
            <b className="w">
              {champ && <LeagueMark name={champ.name} code={codeByTeamId.get(champ.id) ?? ''} />} {champ ? teamNickname(champ.name) : '—'}
            </b>
          </div>
        </div>
        <div className="ysea-rows">
          <Kv k="Awards" v={awards.length ? awards.slice(0, 3).join(', ') : 'none this year'} />
          <Kv k="Best scorer" v={scorer ? `${last1(scorer.span.playerName)} ${(scorer.totals.pts / scorer.games).toFixed(1)}` : '—'} />
          <Kv k="Game of the season" v={nightTop && nightSpan ? `${last1(nightSpan.playerName)} ${nightTop.line.pts} vs ${nightOpp ? teamNickname(nightOpp.name) : ''}` : '—'} />
          <Kv k="The draft said" v={`${ordinalOf(hero.rank)}, the season ${Math.abs(seed - hero.rank) <= 2 ? 'agreed' : 'disagreed'}`} />
        </div>
      </section>
    );
  }

  return (
    <NightGame aside={aside} overlay={overlay}>
      {bomb && <BombReveal span={bomb.span} gem={bomb.gem} onNamed={bomb.onNamed} />}
      <RankHero
        team={{ name: hero.team.name, nick: teamNickname(teamLabel(hero.team)) }}
        rank={hero.rank}
        suffix={ordinal(hero.rank).slice(String(hero.rank).length)}
        field={fieldSize}
        star={star}
        eb={`${daily ? `Daily, ${daily.title}` : 'Power Ranking'}, ${teamLabel(hero.team)}`}
        title={tier.label}
        nums={[
          { k: 'Team rating', v: hero.breakdown.overall, you: true },
          { k: 'Best', v: best },
          { k: 'Title odds', v: pct(titleOdds) },
        ]}
      >
        <p>
          {heroStyle.label ? `${heroStyle.label}.` : ''}
          {heroStyle.failureMode && (
            <>
              {' '}
              Main risk: <b>{heroStyle.failureMode}</b>.
            </>
          )}
          {seasonVerdictLine ? ` ${seasonVerdictLine}` : ''}
        </p>
      </RankHero>
      {move && <LeagueMove move={move} advice={costLine(hero.breakdown, ranked.map((r) => r.breakdown))} />}
      {newFiles > 0 && (
        <button type="button" className="sc-new" onClick={() => setFilesOpen(true)}>
          <b>
            {newFiles} scouting {newFiles === 1 ? 'file' : 'files'} opened
          </b>
          <span>What the GMs you just met draft for</span>
        </button>
      )}
      {filesOpen && <ScoutRoom onClose={() => setFilesOpen(false)} />}
      {/* 2026-12-24: the aside's buttons don't show on a phone, so Share and Challenge had no way in there */}
      <section className="phone-only">
        <div className={online && !daily ? undefined : 'btn2'}>
          <Btn kind="line" onClick={() => setShareOpen(true)}>
            Share
          </Btn>
          {daily ? (
            <Btn kind="line" onClick={copyDailyResult}>
              {dailyCopied ? '✓ Copied' : 'Copy result'}
            </Btn>
          ) : online ? null : (
            <Btn kind="line" onClick={challengeFriend}>
              {linkCopied ? '✓ Copied' : 'Challenge'}
            </Btn>
          )}
        </div>
      </section>
      {daily && !daily.testing && (
        <Tomorrow phone daily="All-Time daily" brings={dayTitle('alltime', tomorrowKey())} />
      )}
      {firstSeason && <section className="phone-only">{firstSeason}</section>}
      {yourSeason}
      {humanRanked && !daily?.testing && league !== BEST_AI && <CollectionNews id={careerId} />}
      {quote && (
        <p className="host">
          <b>{DESK_CAST[quote.who].name}:</b> “{maskText(quote.text).replace(/\s*\*.+?\*\s*/g, ' ').trim()}”
        </p>
      )}
      <section>
        <H3 note={pairMode ? 'starter, bench' : DC ? 'starter, backup, emergency' : 'starter, bench minutes'}>Your roster</H3>
        <RosterList
          roles={!pairMode}
          rows={(chartRows ?? bySlot).map(({ slot, starter, others }) => ({
            slot,
            starter: starter ? { span: starter.player, minutes: starter.minutes } : undefined,
            bench: others.map((o) => ({ span: o.player, minutes: o.minutes })),
          }))}
        />
        <p className="empty-note dnp-note" style={{ marginTop: 8 }}>
          Did not play: {dnp.length ? dnp.map((sp) => maskText(sp.playerName)).join(', ') : 'none'}.
        </p>
      </section>
      <div className="split">
        <section>
          <H3 note="yours, grade vs the field">{hero.rank === 1 ? 'Why you won' : 'Why you finished here'}</H3>
          {/* 2026-12-10 (the user: Starpower / Offense / Defense / Chemistry, "ładnie, estetycznie, profesjonalnie"): one card a
              group — its score and grade against the field, its share of Overall, a full-width bar; under it the parts. */}
          <div className="sgroups">
            {groupRows.map((g) => (
              <ScoreGroupCard key={g.key} g={g} tone={g.key === weakGroup ? 'weak' : g.key === strongGroup ? 'good' : undefined} subs={prof.filter((r) => GROUP_PARTS[g.key].includes(r.label))} />
            ))}
          </div>
          <div className="sd-left">
            <ScoreDetails team={heroTeam} breakdown={hero.breakdown} fit={heroFit ?? fitScore(heroTeam)} field={fieldMetrics} />
          </div>
        </section>
        {heroVoices.length > 0 && (
          <section className="voices">
            <H3>The room</H3>
            <NightVoices voices={heroVoices} cast={DESK_CAST} fold={onPhone ? 1 : 5} />
          </section>
        )}
      </div>
      <section className="acc">
        <H3 note="tap to open">More</H3>
        {extras.map((e) => (
          <div key={e.id}>
            <button type="button" className="acc-row" aria-expanded={openExtra === e.id} onClick={() => setOpenExtra((cur) => (cur === e.id ? null : e.id))}>
              {e.label} <i>{openExtra === e.id ? '▾' : '▸'}</i>
            </button>
            {openExtra === e.id && <div className="acc-body">{e.content()}</div>}
          </div>
        ))}
      </section>
      <section>
        <H3 note="proj = the record the season expects, series = your chance to beat them in a best-of-7">Projected standings</H3>
        <table className="stand2 st-at sx-tab" style={teamPanel(hero.team.name)}>
          <thead>
            <tr>
              <th>#</th>
              <th />
              <th>Team</th>
              <th>Proj</th>
              <th>Title</th>
              <th>Series</th>
              <th>Rating</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {ranked.map(({ team, breakdown, rank }) => {
              const odds = leagueEvalByTeamId.get(team.id)?.championshipProbability ?? null;
              const vs = humanEval?.matchups.find((m) => m.opponentId === team.id);
              const open = openTeam === team.id;
              const mine = humanRanked ? profileRows(humanRanked.breakdown) : [];
              const edgeRows = profileRows(breakdown).map((r, k) => ({ label: r.label, theirs: Math.round(r.value), mine: Math.round(mine[k]?.value ?? 0) }));
              const nick = teamLabel(team).split(' ').slice(-1)[0];
              const ol = outlook.get(team.id);
              return (
                <Fragment key={team.id}>
                  <tr className={team.isHuman ? 'you' : 'tap'} onClick={team.isHuman ? undefined : () => setOpenTeam(open ? null : team.id)}>
                    <td className="rk">{rank}</td>
                    <td className="tmc">
                      <LeagueMark name={team.name} code={codeByTeamId.get(team.id) ?? ''} />
                    </td>
                    <td className="nm">
                      {teamLabel(team)}
                      {ol && <i className={`zone z-${ol.zone.toLowerCase()}`}>{ol.zone}</i>}
                    </td>
                    <td className="pj">{ol ? `${ol.wins}–${ol.losses}` : '—'}</td>
                    <td>{pct(odds)}</td>
                    <td>{vs ? `${Math.round(vs.seriesWinProb * 100)}%` : '—'}</td>
                    <td>{breakdown.overall}</td>
                    <td className="car">{team.isHuman ? '' : open ? '▾' : '▸'}</td>
                  </tr>
                  {open && (
                    <tr className="open">
                      {/* one cell across the table (2026-11-06: the rival's bench minutes were cut on a
                          phone by the empty rank column); the indent is CSS's, desktop only */}
                      <td colSpan={8} className="open-panel">
                        {/* 2026-11-06, the user ("zrób po prostu taki widok jak u gracza"): the rival's
                            roster as your own — each slot's starter with who comes in for him — and
                            who did not play. */}
                        {(() => {
                          const shown = displayTeam(team);
                          const chart = DC && !(ROT_PAIRS && shown.roster.length === 10) ? (shown.rotation?.depthChart ?? (shown.rotation ? rankMinutes(shown.roster, shown.rotation).depthChart : undefined)) : undefined;
                          const rows = allAssignments(shown);
                          const startKeys = new Set(primaryStarters(shown).map((x) => `${x.slot}|${x.player.id}`));
                          const playing = new Set(rows.filter((r) => r.minutes > 0).map((r) => r.player.id));
                          const out = shown.roster.filter((sp) => !playing.has(sp.id));
                          return (
                            <>
                              <RosterList
                                roles={!(ROT_PAIRS && shown.roster.length === 10)}
                                rows={STARTER_SLOTS.map((slot) => {
                                  // 2026-12-09 (the user: Baron Davis read "emergency" behind Wall, but the chart starts him):
                                  // with the depth chart on, a rival's roster is its chart, not its minutes.
                                  const ch = chart?.[slot];
                                  if (ch) {
                                    const pick = (id?: string) => shown.roster.find((p) => p.id === id);
                                    const st = pick(ch.starter);
                                    return {
                                      slot,
                                      starter: st ? { span: st, minutes: 0 } : undefined,
                                      bench: [pick(ch.backup), pick(ch.rotation)].filter((p): p is NonNullable<typeof p> => !!p).map((p) => ({ span: p, minutes: 0 })),
                                    };
                                  }
                                  const here = rows.filter((r) => r.slot === slot && r.minutes > 0);
                                  const starter = here.find((r) => startKeys.has(`${r.slot}|${r.player.id}`)) ?? here[0];
                                  const others = here.filter((r) => r !== starter).sort((x, y) => y.minutes - x.minutes);
                                  return {
                                    slot,
                                    starter: starter ? { span: starter.player, minutes: starter.minutes } : undefined,
                                    bench: others.map((o) => ({ span: o.player, minutes: o.minutes })),
                                  };
                                })}
                              />
                              <p className="empty-note dnp-note" style={{ marginTop: 8 }}>
                                Did not play: {out.length ? out.map((sp) => maskText(sp.playerName)).join(', ') : 'none'}.
                              </p>
                            </>
                          );
                        })()}
                        <RivalEdge nick={nick} code={codeByTeamId.get(team.id) ?? nick.slice(0, 3).toUpperCase()} scores={edgeRows} metrics={() => ({ theirs: teamMetricValues(team), mine: humanRanked ? teamMetricValues(humanRanked.team) : {} })} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </section>
      {onLadder && <Ranks version={move?.gain ?? -99} daily={false} />}
      {!daily && onRematch && (
        <section className="phone-only">
          <div className="btn2">
            {!again && (
              <Btn kind="line" onClick={() => onRematch()}>
                New draft
              </Btn>
            )}
            <Btn kind="line" onClick={() => onRematch(draftSeed)}>
              {again ? 'Rematch this board' : 'Rematch'}
            </Btn>
          </div>
        </section>
      )}
      <PhoneDock
        tabs={[
          { label: 'Result', on: true, onClick: () => window.scrollTo({ top: 0, behavior: 'smooth' }) },
          { label: played ? 'Season' : seasonBefore ? 'Season again' : 'Play the season', go: !again, onClick: () => setSeasonOpen(true) },
          ...(again ? [{ label: 'Draft again', go: true, onClick: again }] : []),
        ]}
      />
    </NightGame>
  );
}

/** Engine calibration (testing): copies every team as text to paste into a calibration session;
 * falls back to downloading a .txt where the clipboard is unavailable. */
/** 2026-10-08, the user: one button that exports the whole draft — picks, scores, reports, the
 * season and the playoffs (`exportFullDraft`). It waits for the season so the file is complete,
 * saves a .txt and copies the same text. */
function FullExportButton({ build, seed, seasonReady }: { build: () => string; seed: number; seasonReady: boolean }) {
  const [state, setState] = useState<'idle' | 'done'>('idle');
  async function handle() {
    const text = build();
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${BRAND_SLUG}-${seed}.txt`;
    link.click();
    URL.revokeObjectURL(url);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // The file is the export; the copy is a convenience.
    }
    setState('done');
  }
  return (
    <button type="button" className="btn line team-export-btn" onClick={handle} disabled={!seasonReady} title="Every pick, every team's scores and report, the season and the playoffs, as one text file">
      {!seasonReady ? 'Export the draft (season still simulating…)' : state === 'done' ? `✓ Saved ${BRAND_SLUG}-${seed}.txt (also copied)` : 'Export the whole draft (testing)'}
    </button>
  );
}
