import { careerStats } from '../online/career';
import { stepDone } from './pathProgress';

/**
 * What somebody who has just come in is spared (2026-12-29, the first-game audit): the menu shows him one game until he has played one, and
 * the Game plan three defenses and three attacks until he has seen a match to its end, or asked for the rest.
 */
const PLANS = 'primeball.plans.v1', RUN = 'primeball.run5', ONLINE = 'primeball.online.v1', CREWS = 'primeball.crews.v1', FILM = 'primeball.film.v1';
const has = (key: string): boolean => {
  try {
    return localStorage.getItem(key) !== null;
  } catch {
    return false;
  }
};
/** Testing: the first visit again, with everything you have saved left alone. `plans`: he has not seen them all yet. */
let pretend: { plans: boolean } | null = null, plansNow = false, draftAgain = false, filmNow = false;
export const asNewcomer = () => void ((pretend = { plans: true }), (draftAgain = true));
/** One draft on the books and no game finished: a first five he left before the end. Who has looked for friends online is not new. */
export const newcomer = (): boolean => !!pretend || (!stepDone('bestfive') && !stepDone('quickfive') && !stepDone('draft') && careerStats().total <= 1 && !has(RUN) && !has(ONLINE) && !has(CREWS));
export const pretending = (): boolean => !!pretend;
export const firstGameOver = () => void (pretend = null);

/** The film that opens somebody's first visit (`night/FirstFilm.tsx`): once, whether he watches it or not. */
export const filmDue = (): boolean => newcomer() && !filmNow && !has(FILM);
export function filmSeen(): void {
  filmNow = true;
  try {
    localStorage.setItem(FILM, '1');
  } catch {
    // a private window: as long as the page is open
  }
}

/** His first All-Time draft: no lottery, a place in the middle of the order. */
export const firstDraft = (): boolean => draftAgain || (!stepDone('draft') && careerStats().played.alltime === 0);
export const firstDraftOn = () => void (draftAgain = false);

export const allPlans = (): boolean => (pretend ? !pretend.plans : plansNow || has(PLANS));
export function showAllPlans(): void {
  if (pretend) pretend.plans = false;
  plansNow = true;
  try {
    localStorage.setItem(PLANS, '1');
  } catch {
    // a private window: as long as the page is open
  }
}
