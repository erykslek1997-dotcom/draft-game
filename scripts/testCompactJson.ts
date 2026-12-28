/**
 * The build's compact JSON encoding (compactJson.ts) must hand the game exactly the data in the
 * repo's JSON files. Encodes every JSON file under src/, evaluates the emitted JavaScript, decodes
 * it and compares it deeply with the original; then the same for the data as files of their own, where
 * a table may take rows and ids from another and carries only the columns the game reads.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { encodeCompact, pack, READ, READ_PBP, readPart, serializeCompact } from '../compactJson.ts';
import { decodeCompact } from '../src/compactCodec.ts';

function jsonFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return jsonFiles(path);
    return name.endsWith('.json') ? [path] : [];
  });
}

function sameData(a: unknown, b: unknown, where: string): string | null {
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b)) return `${where}: array vs non-array`;
    if (a.length !== b.length) return `${where}: length ${a.length} vs ${b.length}`;
    for (let i = 0; i < a.length; i++) {
      const diff = sameData(a[i], b[i], `${where}[${i}]`);
      if (diff) return diff;
    }
    return null;
  }
  if (a !== null && typeof a === 'object' && b !== null && typeof b === 'object') {
    const ka = Object.keys(a).sort();
    const kb = Object.keys(b).sort();
    if (ka.join('|') !== kb.join('|')) return `${where}: keys ${ka.join(',')} vs ${kb.join(',')}`;
    for (const k of ka) {
      const diff = sameData((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${where}.${k}`);
      if (diff) return diff;
    }
    return null;
  }
  return Object.is(a, b) ? null : `${where}: ${String(a)} vs ${String(b)}`;
}

let failures = 0;
let before = 0;
let after = 0;
for (const file of jsonFiles('src')) {
  const text = readFileSync(file, 'utf8');
  const original = JSON.parse(text);
  const source = serializeCompact(encodeCompact(original));
  const decoded = decodeCompact(JSON.parse(new Function(`return ${JSON.stringify(source)};`)()));
  const diff = sameData(JSON.parse(text), decoded, file);
  before += JSON.stringify(original).length;
  after += source.length;
  if (diff) {
    failures++;
    console.log(`FAIL: ${diff}`);
  }
}
// as files: what one needs from another comes through `need`, as in src/compactTables.ts
const files = new Map<string, string>();
const names = jsonFiles('src/data').map((f) => f.slice('src/data/'.length, -'.json'.length));
for (const name of names) files.set(pack(name).fileName, pack(name).json);
const done = new Map<string, unknown>();
const need = (file: string): unknown => {
  if (!done.has(file)) done.set(file, decodeCompact(JSON.parse(files.get(file)!), need));
  return done.get(file);
};
let sent = 0;
for (const name of names) {
  const original = JSON.parse(readFileSync(`src/data/${name}.json`, 'utf8'));
  const diff = sameData(readPart(name, original), need(pack(name).fileName), name);
  sent += pack(name).json.length;
  if (diff) {
    failures++;
    console.log(`FAIL as a file: ${diff}`);
  }
}
// the columns named are there, so a renamed one does not leave silently
for (const [name, columns] of Object.entries(READ)) {
  const rows = JSON.parse(readFileSync(`src/data/${name}.json`, 'utf8')) as Record<string, unknown>[];
  const missing = columns.filter((c) => !rows.some((r) => c in r));
  if (missing.length) {
    failures++;
    console.log(`FAIL: ${name} has no ${missing.join(', ')}`);
  }
}
const { fields } = JSON.parse(readFileSync('src/data/pbpPlayer.json', 'utf8')) as { fields: string[] };
if (READ_PBP.some((f) => !fields.includes(f))) {
  failures++;
  console.log('FAIL: pbpPlayer has not all of READ_PBP');
}
console.log(`Compact JSON: ${(before / 1e6).toFixed(1)} MB -> ${(after / 1e6).toFixed(1)} MB across src/**/*.json, ${(sent / 1e6).toFixed(1)} MB as files`);
if (failures > 0) {
  console.log(`${failures} file(s) did not round-trip.`);
  process.exit(1);
}
console.log('PASS: every JSON file round-trips exactly.');
