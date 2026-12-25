/**
 * 2026-11-05, the user ("żeby już po wciśnięciu gry został przypisany numer gracza ... i już wtedy AI
 * robi swoje planowanie"): the CPU teams' draft runs off the page's thread. The page sends the draft
 * as it stands (without its pool — the worker holds the same `activeDraftPool`) whenever CPU turns
 * come up, the lottery included; the worker runs every CPU pick ahead up to the human's turn and
 * posts them one by one, and the page shows them at its usual pace. Planned drafting (`AI_PLAN`,
 * ~0.4 s a pick) is on here only: the page never waits on it.
 *
 * Messages in:  { type: 'runAhead', gen, state } | { type: 'finalize', gen, teams, capLimit } | { type: 'cancel' }
 * Messages out: { type: 'pick', gen, index, playerId } | { type: 'done', gen }
 *               | { type: 'finalized', gen, rosters: string[][] } | { type: 'error', gen, message }
 */
import { activeDraftPool, currentTeamIndex, makePick, resolveAiPickIfNeeded, type DraftState } from './draft';
import { AI_PLAN } from './aiDrafter';
import { finalizeAiRoster } from './finalizeAiRoster';
import { forgetLeaguePlans } from './leagueAi';
import type { Team } from './types';

AI_PLAN.on = true;

type WireState = Omit<DraftState, 'pool'>;
type Inbound =
  | { type: 'runAhead'; gen: number; state: WireState; skip?: string[] }
  | { type: 'speculate'; gen: number; state: WireState; candidates: string[]; depth: number }
  | { type: 'finalize'; gen: number; teams: Team[]; capLimit: number }
  | { type: 'cancel' };

// Typed by hand: the app's tsconfig carries the DOM lib, which clashes with the WebWorker one.
const scope = self as unknown as { postMessage(message: unknown): void; onmessage: ((event: MessageEvent<Inbound>) => void) | null };
let current = 0;
let seed: number | null = null;
let seen = 0;

function step(gen: number, state: DraftState): void {
  if (gen !== current) return;
  try {
    if (state.complete || state.teams[currentTeamIndex(state)].isHuman) {
      scope.postMessage({ type: 'done', gen });
      return;
    }
    const next = resolveAiPickIfNeeded(state);
    if (!next || next.history.length === state.history.length) {
      scope.postMessage({ type: 'done', gen });
      return;
    }
    scope.postMessage({ type: 'pick', gen, index: state.history.length, playerId: next.history[next.history.length - 1].playerId });
    // One pick per task, so a newer run (the human picked, a draft restarted) cuts in between picks.
    setTimeout(() => step(gen, next), 0);
  } catch (error) {
    scope.postMessage({ type: 'error', gen, message: error instanceof Error ? error.message : String(error) });
  }
}

/**
 * 2026-12-11 (the user's night measure: the CPU picks right after the human's waited 2-6 s, the worker idle while he thought):
 * while the human is on the clock, the CPU picks that would follow each of his likeliest picks, `depth` deep, one pick per task
 * so his real pick (a new run) cuts in. Each candidate's picks are posted as soon as they are done.
 */
function speculate(gen: number, base: DraftState, candidates: string[], depth: number): void {
  let ci = 0, state: DraftState | null = null, picks: string[] = [];
  const tick = () => {
    if (gen !== current) return;
    try {
      if (!state) {
        if (ci >= candidates.length) return;
        state = makePick(base, candidates[ci]);
        picks = [];
      }
      const done = picks.length >= depth || state.complete || state.teams[currentTeamIndex(state)].isHuman;
      const next = done ? null : resolveAiPickIfNeeded(state);
      if (!next || next.history.length === state.history.length) {
        scope.postMessage({ type: 'spec', gen, candidate: candidates[ci], picks });
        ci++; state = null;
      } else {
        picks.push(next.history[next.history.length - 1].playerId);
        state = next;
      }
      setTimeout(tick, 0);
    } catch {
      ci++; state = null; setTimeout(tick, 0);
    }
  };
  tick();
}

scope.onmessage = (event: MessageEvent<Inbound>) => {
  const message = event.data;
  if (message.type === 'cancel') {
    current++;
    return;
  }
  // A new draft, or the same board again: the rivals' plans from the last one go.
  if ('state' in message) {
    if (message.state.seed !== seed || message.state.history.length < seen) forgetLeaguePlans();
    seed = message.state.seed;
    seen = message.state.history.length;
  }
  if (message.type === 'runAhead') {
    current = message.gen;
    // Picks already worked out while the human was on the clock (`speculate`) are laid down first, then the run goes on.
    let state: DraftState = { ...message.state, pool: activeDraftPool };
    try { for (const id of message.skip ?? []) state = makePick(state, id); } catch { state = { ...message.state, pool: activeDraftPool }; }
    step(message.gen, state);
    return;
  }
  if (message.type === 'speculate') {
    current = message.gen;
    speculate(message.gen, { ...message.state, pool: activeDraftPool }, message.candidates, message.depth);
    return;
  }
  if (message.type === 'finalize') {
    try {
      const rosters = message.teams.map((team) => finalizeAiRoster(team, message.capLimit).map((p) => p.id));
      scope.postMessage({ type: 'finalized', gen: message.gen, rosters });
    } catch (error) {
      scope.postMessage({ type: 'error', gen: message.gen, message: error instanceof Error ? error.message : String(error) });
    }
  }
};
