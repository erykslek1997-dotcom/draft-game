/**
 * 2026-12-23: the menu must open without the engine. One import too many (the dialogs took their
 * buttons from `night/ui`, which imports the rotation) put 52 MB of player data in front of the
 * first screen: 11 s of blank page. Follows every static import from `src/main.tsx` and fails if
 * the first page carries more than 100 KB of JSON; the engine is loaded by `gameLoader.ts`, later.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';

const LIMIT = 100_000;
const SRC = resolve(import.meta.dirname, '../src');
const cameFrom = new Map<string, string | null>();
const queue: [string, string | null][] = [[resolve(SRC, 'main.tsx'), null]];

function find(from: string, spec: string): string | null {
  const base = resolve(dirname(from), spec);
  for (const ext of ['', '.ts', '.tsx', '/index.ts', '/index.tsx']) if (existsSync(base + ext) && statSync(base + ext).isFile()) return base + ext;
  return null;
}
const typesOnly = (clause: string) => {
  const named = clause.match(/^\s*\{([^}]*)\}\s*$/);
  return named !== null && named[1].split(',').map((x) => x.trim()).filter(Boolean).every((x) => x.startsWith('type '));
};

while (queue.length) {
  const [file, parent] = queue.shift()!;
  if (cameFrom.has(file)) continue;
  cameFrom.set(file, parent);
  if (!/\.tsx?$/.test(file)) continue;
  for (const m of readFileSync(file, 'utf8').matchAll(/^(?:import|export)\s+(?!type\b)(?:([^'"]*?)\s+from\s+)?['"](\.[^'"]+)['"]/gm)) {
    if (m[1] && typesOnly(m[1])) continue;
    const next = find(file, m[2]);
    if (next) queue.push([next, file]);
  }
}

const data = [...cameFrom.keys()].filter((f) => f.endsWith('.json')).map((f) => ({ f, bytes: statSync(f).size })).sort((a, b) => b.bytes - a.bytes);
const total = data.reduce((sum, d) => sum + d.bytes, 0);
if (total > LIMIT) {
  const chain: string[] = [];
  for (let f: string | null = data[0].f; f; f = cameFrom.get(f) ?? null) chain.push(relative(SRC, f));
  console.error(`FAIL: the menu carries ${(total / 1e6).toFixed(1)} MB of player data. The way in: ${chain.reverse().join(' > ')}`);
  process.exit(1);
}
console.log(`PASS: the menu opens without the engine (${cameFrom.size} files, ${Math.round(total / 1000)} KB of data).`);
