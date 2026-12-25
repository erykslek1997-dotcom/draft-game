/**
 * 2026-12-25: the scouting files. A rival GM's file (data/gms.ts) opens once you have finished a league draft against him,
 * and keeps count of who came out on top. Kept in this browser.
 */
const KEY = 'primeball.scout.v1';
interface Kept {
  /** By franchise code: drafts against him, and the ones you finished above him. */
  files: Record<string, [met: number, above: number]>;
  /** The last drafts counted, so one opened again isn't counted twice. */
  drafts: string[];
}
function read(): Kept {
  try {
    const k = JSON.parse(localStorage.getItem(KEY) ?? '') as Kept;
    return k && k.files && Array.isArray(k.drafts) ? k : { files: {}, drafts: [] };
  } catch {
    return { files: {}, drafts: [] };
  }
}
export const scoutFiles = (): Kept['files'] => read().files;

/** A finished league draft: every rival's file opens. Returns how many were opened for the first time. */
export function openFiles(draftId: string, rivals: { code: string; above: boolean }[]): number {
  const k = read();
  if (k.drafts.includes(draftId)) return 0;
  let fresh = 0;
  for (const { code, above } of rivals) {
    const [met, won] = k.files[code] ?? [0, 0];
    if (met === 0) fresh++;
    k.files[code] = [met + 1, won + (above ? 1 : 0)];
  }
  k.drafts = [...k.drafts, draftId].slice(-60);
  try {
    localStorage.setItem(KEY, JSON.stringify(k));
  } catch {
    /* this visit only */
  }
  return fresh;
}
