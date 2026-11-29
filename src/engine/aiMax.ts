import { envVar } from './env';
import type { AiDraftStrategy } from './aiDrafter';

/**
 * 2026-11-29 (the user: "na czas moich testów żeby wszystkie drużyny AI draftowały najlepiej jak się da"): a test
 * mode where every AI team drafts its best — no GM taste, no lottery among the top candidates, one strategy.
 * On in the browser with `?aimax=1` (remembered; `?aimax=0` turns it off), in scripts with `AI_MAX=1`.
 */
const KEY = 'primeball.aiMax';
let on = envVar('AI_MAX') === '1';
try {
  if (typeof window !== 'undefined') {
    const q = new URLSearchParams(window.location.search).get('aimax');
    if (q === '1') window.localStorage.setItem(KEY, '1');
    if (q === '0') window.localStorage.removeItem(KEY);
    on = on || window.localStorage.getItem(KEY) === '1';
  }
} catch {
  // storage blocked: the mode stays as the URL / env set it
}
export const aiMaxOn = (): boolean => on;
export const AI_MAX_STRATEGY: AiDraftStrategy = (envVar('AI_MAX_STRATEGY') as AiDraftStrategy) ?? 'value-hunter'; // best of the three: mean AI Overall 83.4 vs 82.8 / 83.0 (3 seeded drafts, 48 teams)
