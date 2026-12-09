/**
 * Measurement knobs: environment variables read under tsx (scripts, tests). The browser has no
 * `process`, so every knob reads undefined there and its default applies.
 */
export const processEnv: Record<string, string | undefined> | undefined = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env;
/** 2026-12-09: in the browser a knob can be tried from the address, `?knob=DC:1` (several: `?knob=DC:1,DC_ROLES:3`),
 * so a change can be played before it is switched on for everyone. */
const urlKnobs: Record<string, string> = (() => {
  try {
    const raw = (globalThis as { location?: { search?: string } }).location?.search;
    const v = raw ? new URLSearchParams(raw).get('knob') : null;
    return v ? Object.fromEntries(v.split(',').map((kv) => kv.split(':') as [string, string]).filter(([k, x]) => k && x !== undefined)) : {};
  } catch {
    return {};
  }
})();
export const envVar = (name: string): string | undefined => processEnv?.[name] ?? urlKnobs[name];
