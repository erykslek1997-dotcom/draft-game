import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { HOLE_TEXT, KEYS, ROWS } from './src/compactCodec.ts';

/**
 * Lossless, smaller JSON in the production bundle (2026-09-27 code audit: the engine's data chunk
 * was 30 MB). Most of the player data is arrays of flat objects — `{ name, season, rimFgm, … }`
 * 24,000 times over — so every row repeats every key name. At build time each such array is
 * written column-keyed instead (the keys once, then one plain array per row) and rebuilt into the
 * very same objects when the chunk loads. The JSON files in the repo, the dev server and the Node
 * scripts are untouched; `scripts/testCompactJson.ts` checks that every file round-trips exactly.
 */

const HOLE = Symbol('hole');

type Encoded = unknown;

/** Arrays of plain objects become `{ KEYS: [...], ROWS: [[...], ...] }`; a key missing from a row
 * is a HOLE (written as an array hole, so it reads back as absent, not as `null`). */
export function encodeCompact(value: unknown): Encoded {
  if (Array.isArray(value)) {
    if (value.length > 1 && value.every((x) => x !== null && typeof x === 'object' && !Array.isArray(x))) {
      const keys: string[] = [];
      const seen = new Set<string>();
      for (const row of value as Record<string, unknown>[]) {
        for (const k of Object.keys(row)) {
          if (!seen.has(k)) {
            seen.add(k);
            keys.push(k);
          }
        }
      }
      const rows = (value as Record<string, unknown>[]).map((row) =>
        keys.map((k) => (Object.prototype.hasOwnProperty.call(row, k) ? encodeCompact(row[k]) : HOLE)),
      );
      return { [KEYS]: keys, [ROWS]: rows };
    }
    return value.map(encodeCompact);
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, Encoded> = {};
    for (const [k, v] of Object.entries(value)) out[k] = encodeCompact(v);
    return out;
  }
  return value;
}

/** JSON text for an encoded value; HOLE is written as HOLE_TEXT. */
export function serializeCompact(value: Encoded): string {
  if (value === HOLE) return JSON.stringify(HOLE_TEXT);
  if (Array.isArray(value)) return `[${value.map(serializeCompact).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    return `{${Object.entries(value).map(([k, v]) => `${JSON.stringify(k)}:${serializeCompact(v)}`).join(',')}}`;
  }
  // JSON.stringify(-0) is "0"; the file's -0 has to survive as -0 to be the same data.
  return Object.is(value, -0) ? '-0' : JSON.stringify(value);
}

const PREFIX = '\0compact-json:';
const SUFFIX = '.compact.js';
const SRC = resolve(dirname(fileURLToPath(import.meta.url)), 'src');
const CODEC = JSON.stringify(`${SRC}/compactCodec.ts`);
const TABLES = JSON.stringify(`${SRC}/compactTables.ts`);
/** Tables from this size on are files of their own; smaller ones stay in the code. */
const OWN_FILE_FROM = 150_000;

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
      const file = id.slice(PREFIX.length, -SUFFIX.length);
      this.addWatchFile(file);
      const json = serializeCompact(encodeCompact(JSON.parse(readFileSync(file, 'utf8'))));
      if (tables !== null && json.length >= OWN_FILE_FROM) {
        const fileName = `assets/${basename(file, '.json').replace(/[^\w-]/g, '-')}-${createHash('sha256').update(json).digest('hex').slice(0, 8)}.json`;
        this.emitFile({ type: 'asset', fileName, source: json });
        tables.set(fileName, Buffer.byteLength(json));
        return `import { takeTable } from ${TABLES};\nexport default takeTable(${JSON.stringify(fileName)});\n`;
      }
      // 2026-11-06: a string for JSON.parse, not an object literal. iPhones (every iOS browser is
      // Safari's engine) closed the tab on the ~20 MB literal; JSON.parse is far cheaper to load.
      return `import { decodeCompact } from ${CODEC};\nexport default decodeCompact(JSON.parse(${JSON.stringify(json)}));\n`;
    },
  };
}
