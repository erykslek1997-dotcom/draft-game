/** The column-by-column encoding of the big JSON tables (`compactJson.ts` writes it, `compactTables.ts`
 * reads it back into the very same data). No imports: the build's own configuration loads this file too.
 *
 * A list is written as one of these, whichever fits it (every mark starts with a NUL, which the data
 * never holds; `scripts/testCompactJson.ts` checks the round trip):
 *  - objects with the same keys: `KEYS`, and in `COLS` one list for each key;
 *  - arrays of one length: `TUPLE`, one list for each place;
 *  - arrays or objects of any length: `COUNT` (how many each has), all the values in one list, and for objects all the `NAMES`;
 *  - one value all the way down: `SAME`; numbers with a few decimals: whole numbers, `TENS` places moved;
 *  - texts that come back: `WORDS` once and their places; ids of the draft pool: `IDS`, steps from one to the next;
 *  - rows that are also in another table: `BASE`, `AT` which rows, and only what differs. */
export const KEYS = '\u0000k', COLS = '\u0000c', TUPLE = '\u0000t', COUNT = '\u0000n', NAMES = '\u0000o', VALUES = '\u0000v', SAME = '\u0000s', TENS = '\u0000d', WORDS = '\u0000w', IDS = '\u0000i', BASE = '\u0000b', AT = '\u0000a', DIFF = '\u0000x';
/** Stands in for a key missing from a row. JSON has no array holes, so it is a string the data never holds. */
export const HOLE_TEXT = '\u0000h';

type Marked = Record<string, unknown>;
type Row = Record<string, unknown>;
/** Hands over another table, decoded (`BASE`). */
export type Need = (file: string) => unknown;
const marked = (v: unknown): v is Marked => v !== null && typeof v === 'object' && !Array.isArray(v);
/** A row's value, or the hole. */
const cell = (r: unknown, k: string): unknown => (marked(r) && k in r ? r[k] : HOLE_TEXT);
const copy = (v: unknown): unknown => (Array.isArray(v) ? v.map(copy) : marked(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copy(x)])) : v);

/** Steps between places in another list, back to the places; what is not a step stays (`null`, or an id of its own). */
function places(steps: unknown[]): unknown[] {
  let last = -1;
  return steps.map((x) => (typeof x === 'number' ? (last += x + 1) : x));
}

/** One list. `like` is the other table's rows for these ones, where the list came with `BASE`. */
function list(c: unknown, need: Need, like?: unknown[]): unknown[] {
  if (Array.isArray(c)) {
    for (let i = 0; i < c.length; i++) if (c[i] !== null && typeof c[i] === 'object') c[i] = decodeCompact(c[i], need);
    return c;
  }
  const o = c as Marked;
  if (KEYS in o) {
    const from = BASE in o ? places(o[AT] as unknown[]).map((at) => (at === null ? undefined : (need(o[BASE] as string) as unknown[])[at as number])) : like;
    const keys = o[KEYS] as string[], cols = (o[COLS] as unknown[]).map((x, k) => list(x, need, from?.map((r) => cell(r, keys[k])))), n = cols[0].length, out = new Array<Row>(n);
    for (let r = 0; r < n; r++) {
      const item: Row = {};
      for (let k = 0; k < keys.length; k++) if (cols[k][r] !== HOLE_TEXT) item[keys[k]] = cols[k][r];
      out[r] = item;
    }
    return out;
  }
  if (DIFF in o) {
    const out = like!.map(copy), values = list(o[VALUES], need);
    places(o[DIFF] as unknown[]).forEach((at, i) => (out[at as number] = values[i]));
    return out;
  }
  if (TUPLE in o) {
    const cols = (o[TUPLE] as unknown[]).map((x) => list(x, need)), n = cols[0].length, out = new Array<unknown[]>(n);
    for (let r = 0; r < n; r++) out[r] = cols.map((x) => x[r]);
    return out;
  }
  if (SAME in o) return new Array(o[COUNT] as number).fill(o[SAME]);
  if (COUNT in o) {
    const count = list(o[COUNT], need) as number[], values = list(o[VALUES], need), names = NAMES in o ? (list(o[NAMES], need) as string[]) : null;
    let at = 0;
    return count.map((n) => {
      const from = at;
      at += n;
      if (!names) return values.slice(from, at);
      const item: Row = {};
      for (let i = from; i < at; i++) item[names[i]] = values[i];
      return item;
    });
  }
  if (TENS in o) {
    const by = 10 ** (o[TENS] as number);
    return (o[VALUES] as unknown[]).map((x) => (typeof x === 'number' ? x / by : x));
  }
  if (WORDS in o) return (o[VALUES] as number[]).map((x) => (o[WORDS] as string[])[x]);
  const rows = need(o[BASE] as string) as { id: string }[];
  return places(o[IDS] as unknown[]).map((x) => (typeof x === 'number' ? rows[x].id : x));
}

const NONE: Need = (file) => {
  throw new Error(`Player data: ${file} is not here`);
};
/** Rebuilds the original data (plain arrays are reused, not copied). */
export function decodeCompact(v: unknown, need: Need = NONE): unknown {
  if (Array.isArray(v)) return list(v, need);
  if (!marked(v)) return v;
  const keys = Object.keys(v);
  if (!keys.length || keys[0][0] !== '\u0000') {
    for (const k of keys) v[k] = decodeCompact(v[k], need);
    return v;
  }
  // an object with many keys is a list of names and a list of values
  if (NAMES in v && !(COUNT in v)) {
    const names = list(v[NAMES], need) as string[], values = list(v[VALUES], need), out: Row = {};
    for (let i = 0; i < names.length; i++) out[names[i]] = values[i];
    return out;
  }
  return list(v, need);
}
