import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { AT, BASE, COLS, COUNT, DIFF, HOLE_TEXT, IDS, KEYS, NAMES, SAME, TENS, TUPLE, VALUES, WORDS } from './src/compactCodec.ts';

/**
 * Smaller player data in the production bundle (2026-09-27 code audit: the engine's data chunk was
 * 30 MB). Most of it is arrays of flat objects — `{ name, season, rimFgm, … }` 24,000 times over — so
 * every row repeats every key name. At build time each such array is written column by column instead
 * (the forms are listed in `src/compactCodec.ts`) and rebuilt into the same objects when the game
 * loads. The JSON files in the repo, the dev server and the Node scripts are untouched;
 * `scripts/testCompactJson.ts` checks that every file round-trips exactly.
 *
 * 2026-12-28: columns, not rows (they pack to half the size); rows two tables share are sent once;
 * columns no module of the game reads are not sent at all (`READ`).
 */

/** The columns the game reads, for the tables that carry more. The modules' own row types name the same
 * ones, so a module that starts to read another does not compile until it is added in both places. */
export const READ: Record<string, string[]> = {
  'awards/realAdvanced.pool': ['name', 'season', 'g', 'mp', 'ast', 'usg', 'bpm', 'dbpm', 'dws'],
  'awards/boxRates': ['name', 'season', 'g', 'fta', 'fga', 'fgm', 'oreb', 'dreb', 'orebOk', 'tov'],
  'awards/darko.pool': ['name', 'season', 'dpm', 'ddpm'],
  'awards/athleticism': ['name', 'season', 'score', 'grade'],
  'awards/bpm2': ['name', 'season', 'bpm', 'dbpm'],
};
/** `pbpPlayer.json` holds plain rows: the places of the ones the game reads (`pbpLookup.ts`), the rest go as null. */
export const READ_PBP = ['AtRimFGA', 'LongMidRangeFGA', 'Corner3FGM', '2pt And 1 Free Throw Trips', 'Turnovers', 'PtsPutbacks'];

/** Tables whose rows are mostly in another one: [the table, the one it is told from, what a row goes by]. */
const FROM: Record<string, [string, (r: Row) => string]> = {
  generatedPlayers: ['draftPool', (r) => String(r.id)],
  'awards/bpm2.pool': ['awards/bpm2', (r) => `${r.name}|${r.season}`],
  'awards/bpm2Playoffs.pool': ['awards/bpm2Playoffs', (r) => `${r.name}|${r.season}`],
};
const POOL = 'draftPool';

type Row = Record<string, unknown>;
/** What the encoder may point at: the pool's ids, and the table most rows are taken from. */
export interface Shared {
  ids?: { file: string; at: Map<string, number> };
  base?: { file: string; rows: Row[]; by: (r: Row) => string };
}

const plain = (v: unknown): v is Row => v !== null && typeof v === 'object' && !Array.isArray(v);
const same = (a: unknown, b: unknown) => Object.is(a, b) || (typeof a === 'object' && a !== null && JSON.stringify(a) === JSON.stringify(b));
/** Places in another list as steps from one to the next: 0 is "the next one". */
function steps(at: (number | string | null)[]): unknown[] {
  let last = -1;
  return at.map((x) => {
    if (typeof x !== 'number') return x;
    const d = x - last - 1;
    last = x;
    return d;
  });
}
const cell = (r: unknown, k: string) => (plain(r) && Object.prototype.hasOwnProperty.call(r, k) ? r[k] : HOLE_TEXT);

function table(rows: Row[], shared: Shared, like?: unknown[]): Row {
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  return { [KEYS]: keys, [COLS]: keys.map((k) => list(rows.map((r) => cell(r, k)), shared, like?.map((r) => cell(r, k)))) };
}

/** The whole numbers a list of decimals becomes, or null where that would not give the very same ones back. */
function whole(l: unknown[]): Row | null {
  let places = 0, some = 0;
  for (const x of l) {
    if (typeof x !== 'number') continue;
    const t = String(x), dot = t.indexOf('.');
    if (t.includes('e')) return null;
    if (dot >= 0) places = Math.max(places, t.length - dot - 1);
    some++;
  }
  if (!places || places > 6 || some < 20) return null;
  const by = 10 ** places, v = l.map((x) => (typeof x === 'number' ? Math.round(x * by) : x));
  return l.every((x, i) => typeof x !== 'number' || Object.is((v[i] as number) / by, x)) ? { [TENS]: places, [VALUES]: v } : null;
}

function list(l: unknown[], shared: Shared, like?: unknown[]): unknown {
  if (l.length < 2) return l.map((x) => encodeCompact(x, shared));
  if (like) {
    if (l.every(plain) && like.some(plain)) return table(l, shared, like);
    const other = l.flatMap((x, i) => (same(x, like[i]) ? [] : [i]));
    if (other.length < l.length / 2) return { [DIFF]: steps(other), [VALUES]: list(other.map((i) => l[i]), shared) };
  }
  if ((l[0] === null || typeof l[0] !== 'object') && l.every((x) => Object.is(x, l[0]))) return { [SAME]: l[0], [COUNT]: l.length };
  if (l.every(plain)) {
    const keys = new Set(l.flatMap((r) => Object.keys(r))).size, filled = l.reduce((a, r) => a + Object.keys(r).length, 0);
    if (!filled) return l;
    if (keys * l.length <= filled * 5 && l.every((r) => Object.keys(r).length)) return table(l, shared);
    return { [COUNT]: list(l.map((r) => Object.keys(r).length), shared), [NAMES]: list(l.flatMap((r) => Object.keys(r)), shared), [VALUES]: list(l.flatMap((r) => Object.values(r)), shared) };
  }
  if (l.every(Array.isArray)) {
    const long = l[0].length;
    if (long && l.every((x) => x.length === long)) return { [TUPLE]: Array.from({ length: long }, (_, i) => list(l.map((x) => x[i]), shared)) };
    return { [COUNT]: list(l.map((x) => x.length), shared), [VALUES]: list(l.flat(1), shared) };
  }
  if (l.some((x) => x !== null && typeof x === 'object')) return l.map((x) => encodeCompact(x, shared));
  if (l.length > 50 && l.every((x) => typeof x === 'string')) {
    const at = shared.ids?.at;
    if (at && l.filter((x) => at.has(x)).length > l.length * 0.8) return { [IDS]: steps(l.map((x) => at.get(x) ?? x)), [BASE]: shared.ids!.file };
    const words = [...new Set(l)], place = new Map(words.map((x, i) => [x, i]));
    if (words.length <= l.length / 2) return { [WORDS]: words, [VALUES]: l.map((x) => place.get(x)) };
  }
  return whole(l) ?? l;
}

export function encodeCompact(value: unknown, shared: Shared = {}): unknown {
  if (Array.isArray(value)) {
    const { base } = shared;
    if (!base) return list(value, shared);
    const place = new Map(base.rows.map((r, i) => [base.by(r), i])), at = (value as Row[]).map((r) => place.get(base.by(r)) ?? null);
    return { [BASE]: base.file, [AT]: steps(at), ...table(value as Row[], { ids: shared.ids }, at.map((i) => (i === null ? undefined : base.rows[i]))) };
  }
  if (!plain(value)) return value;
  const keys = Object.keys(value);
  if (keys.length >= 20) return { [NAMES]: list(keys, shared), [VALUES]: list(Object.values(value), shared) };
  return Object.fromEntries(keys.map((k) => [k, encodeCompact(value[k], shared)]));
}

/** JSON text for an encoded value. JSON.stringify(-0) is "0"; the file's -0 has to survive as -0 to be the same data. */
export function serializeCompact(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(serializeCompact).join(',')}]`;
  if (plain(value)) return `{${Object.entries(value).map(([k, v]) => `${JSON.stringify(k)}:${serializeCompact(v)}`).join(',')}}`;
  return Object.is(value, -0) ? '-0' : JSON.stringify(value);
}

/** The table as the game gets it: whole, or with the columns it reads. */
export function readPart(name: string, data: unknown): unknown {
  if (READ[name]) return (data as Row[]).map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => READ[name].includes(k))));
  if (name === 'pbpPlayer') {
    const { fields, players } = data as { fields: string[]; players: Record<string, Record<string, unknown[]>> }, read = fields.map((f) => READ_PBP.includes(f));
    return { fields, players: Object.fromEntries(Object.entries(players).map(([p, years]) => [p, Object.fromEntries(Object.entries(years).map(([y, row]) => [y, row.map((x, i) => (read[i] ? x : null))]))])) };
  }
  return data;
}

const PREFIX = '\0compact-json:';
const SUFFIX = '.compact.js';
const SRC = resolve(dirname(fileURLToPath(import.meta.url)), 'src');
const CODEC = JSON.stringify(`${SRC}/compactCodec.ts`);
const TABLES = JSON.stringify(`${SRC}/compactTables.ts`);
/** Tables from this size on (as plain JSON) are files of their own; smaller ones stay in the code. */
const OWN_FILE_FROM = 100_000;

export const dataFile = (name: string) => `${SRC}/data/${name}.json`;
const packed = new Map<string, { fileName: string; json: string; needs: string[] }>();
let poolIds: Map<string, number> | null = null;
/** A table as a file of its own, with the tables it points at. The page's build and the worker's ask for the same ones. */
export function pack(name: string): { fileName: string; json: string; needs: string[] } {
  const hit = packed.get(name);
  if (hit) return hit;
  const read = (n: string) => readPart(n, JSON.parse(readFileSync(dataFile(n), 'utf8'))), from = FROM[name], shared: Shared = {};
  if (from) shared.base = { file: pack(from[0]).fileName, rows: read(from[0]) as Row[], by: from[1] };
  if (name !== POOL) shared.ids = { file: pack(POOL).fileName, at: (poolIds ??= new Map((read(POOL) as Row[]).map((r, i) => [String(r.id), i]))) };
  const json = serializeCompact(encodeCompact(read(name), shared));
  const fileName = `assets/${basename(name).replace(/[^\w-]/g, '-')}-${createHash('sha256').update(json).digest('hex').slice(0, 8)}.json`;
  const needs = [from?.[0], name === POOL ? undefined : POOL].filter((n): n is string => n !== undefined && json.includes(JSON.stringify(pack(n).fileName)));
  const made = { fileName, json, needs };
  packed.set(name, made);
  return made;
}

/** Vite plugin: `import data from './x.json'` under src/ gets the compact encoding (build only). A
 * big table becomes `assets/<name>-<hash>.json`, read through `takeTable`; the page's build and the
 * worker's emit the same files, and `tables` collects their names and sizes for
 * the loader. `null` keeps every table in the code (a page built as one file). */
export function compactJson(tables: Map<string, number> | null): Plugin {
  return {
    name: 'compact-json',
    enforce: 'pre',
    apply: 'build',
    async resolveId(source, importer, options) {
      if (!importer || !source.endsWith('.json')) return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      if (!resolved || !resolved.id.includes('/src/') || !resolved.id.endsWith('.json')) return null;
      // A virtual id that no longer ends in ".json", so Vite's own JSON plugin leaves it alone.
      return PREFIX + resolved.id + SUFFIX;
    },
    load(id) {
      if (!id.startsWith(PREFIX)) return null;
      const file = id.slice(PREFIX.length, -SUFFIX.length), text = readFileSync(file, 'utf8');
      this.addWatchFile(file);
      if (tables !== null && file.startsWith(`${SRC}/data/`) && JSON.stringify(JSON.parse(text)).length >= OWN_FILE_FROM) {
        const name = file.slice(`${SRC}/data/`.length, -'.json'.length), out = pack(name);
        for (const n of [...out.needs, name]) {
          const { fileName, json } = pack(n);
          if (tables.has(fileName)) continue;
          this.emitFile({ type: 'asset', fileName, source: json });
          tables.set(fileName, Buffer.byteLength(json));
        }
        return `import { takeTable } from ${TABLES};\nexport default takeTable(${JSON.stringify(out.fileName)});\n`;
      }
      // 2026-11-06: a string for JSON.parse, not an object literal. iPhones (every iOS browser is
      // Safari's engine) closed the tab on the ~20 MB literal; JSON.parse is far cheaper to load.
      return `import { decodeCompact } from ${CODEC};\nexport default decodeCompact(JSON.parse(${JSON.stringify(serializeCompact(encodeCompact(JSON.parse(text))))}));\n`;
    },
  };
}
