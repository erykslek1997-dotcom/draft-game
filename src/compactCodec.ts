/** The column-keyed encoding of the big JSON tables (`compactJson.ts` writes it, `compactTables.ts`
 * reads it). No imports: the build's own configuration loads this file too. */
export const KEYS = '\u0000k';
export const ROWS = '\u0000r';
/** Stands in for a key missing from a row. JSON has no array holes, so it is a string the data
 * never holds (testCompactJson checks the round trip). */
export const HOLE_TEXT = '\u0000h';

/** Rebuilds the original data in place (plain objects and arrays are reused, not copied). */
export function decodeCompact(v: unknown): unknown {
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) v[i] = decodeCompact(v[i]);
    return v;
  }
  if (v !== null && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    const keys = o[KEYS] as string[] | undefined;
    if (keys) {
      const rows = o[ROWS] as unknown[][];
      const out = new Array(rows.length);
      for (let r = 0; r < rows.length; r++) {
        const row = rows[r];
        const item: Record<string, unknown> = {};
        for (let i = 0; i < keys.length; i++) {
          const x = row[i];
          if (x !== HOLE_TEXT) item[keys[i]] = x !== null && typeof x === 'object' ? decodeCompact(x) : x;
        }
        out[r] = item;
      }
      return out;
    }
    for (const k of Object.keys(o)) o[k] = decodeCompact(o[k]);
  }
  return v;
}
