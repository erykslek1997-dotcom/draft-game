import { decodeCompact } from './compactCodec';

/**
 * 2026-12-23 (load times): the player data travels beside the code, not inside it. The build
 * (`compactJson.ts`) writes every big JSON table as its own file in the column-keyed encoding; the
 * page downloads and decodes them a slice at a time (`gameLoader.ts`), and the engine's modules pick
 * them up here when they are first evaluated. The CPU drafter's worker reads the same files, so the
 * browser downloads the data once, not once for each.
 *
 * Production only: the dev server, tests and scripts import the plain JSON.
 */
const scope = globalThis as typeof globalThis & { __PB_TABLES__?: Map<string, unknown> };
const tables: Map<string, unknown> = scope.__PB_TABLES__ ?? (scope.__PB_TABLES__ = new Map());

/** The loader hands a downloaded table over, decoded. */
export function putTable(file: string, text: string): void {
  tables.set(file, decodeCompact(JSON.parse(text)));
}

/** A table for the module that owns it. Not handed over (the worker, or a download that failed): read
 * it now, from the browser's cache; a synchronous request, as the module that asks is mid-import. */
export function takeTable(file: string): unknown {
  const ready = tables.get(file);
  if (ready !== undefined) {
    tables.delete(file);
    return ready;
  }
  const request = new XMLHttpRequest();
  request.open('GET', `${import.meta.env.BASE_URL}${file}`, false);
  request.send();
  if (request.status < 200 || request.status >= 300) throw new Error(`Player data ${file}: HTTP ${request.status}`);
  return decodeCompact(JSON.parse(request.responseText));
}
