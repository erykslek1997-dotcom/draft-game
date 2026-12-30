import { decodeCompact } from './compactCodec';

/**
 * 2026-12-23 (load times): the player data travels beside the code, not inside it. The build
 * (`compactJson.ts`) writes every big JSON table as its own file in the column-by-column encoding; the
 * page downloads and decodes them a slice at a time (`gameLoader.ts`), and the engine's modules pick
 * them up here when they are first evaluated. The CPU drafter's worker reads the same files, so the
 * browser downloads the data once, not once for each.
 *
 * Production only: the dev server, tests and scripts import the plain JSON.
 */
interface Kept {
  /** Downloaded, not decoded yet: file -> its text. */
  texts: Map<string, string>;
  /** Decoded. They stay: another table may take rows or ids from them. */
  tables: Map<string, unknown>;
}
const scope = globalThis as typeof globalThis & { __PB_TABLES__?: Kept };
const { texts, tables }: Kept = scope.__PB_TABLES__ ?? (scope.__PB_TABLES__ = { texts: new Map(), tables: new Map() });

/** The loader hands a downloaded table over. */
export function keepText(file: string, text: string): void {
  texts.set(file, text);
}

export const waiting = (): string[] => [...texts.keys()];

/** Not handed over (the worker, or a download that failed): read it now, from the browser's cache; a
 * synchronous request, as the module that asks is mid-import. */
function fetchNow(file: string): string {
  const request = new XMLHttpRequest();
  request.open('GET', `${import.meta.env.BASE_URL}${file}`, false);
  request.send();
  if (request.status < 200 || request.status >= 300) throw new Error(`Player data ${file}: HTTP ${request.status}`);
  return request.responseText;
}

/** A table, decoded the first time it is asked for, with the ones it takes rows or ids from. */
export function decodeTable(file: string): unknown {
  let table = tables.get(file);
  if (table === undefined) {
    const text = texts.get(file) ?? fetchNow(file);
    texts.delete(file);
    table = decodeCompact(JSON.parse(text), decodeTable);
    tables.set(file, table);
  }
  return table;
}

/** A table for the module that owns it. */
export const takeTable = decodeTable;
