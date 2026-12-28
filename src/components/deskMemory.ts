/**
 * What the experts said after your last drafts (2026-12-28, the launch review: the same sentence came back a draft later with
 * another name in it). Their next panel leaves those lines out; reopening a result says the same thing again.
 */
const KEY = 'primeball.desk.v1', DRAFTS = 8, KEPT = 24;
type Entry = [draft: string, said: string[]];

function read(): Entry[] {
  try {
    const x: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(x) ? (x.filter((e) => Array.isArray(e) && typeof e[0] === 'string' && Array.isArray(e[1])) as Entry[]) : [];
  } catch {
    return [];
  }
}

export function withMemory<T>(draft: string, build: (recent: ReadonlySet<string>, said: Set<string>) => T): T {
  const all = read(), at = all.findIndex(([d]) => d === draft), said = new Set<string>();
  const out = build(new Set((at < 0 ? all : all.slice(0, at)).slice(-DRAFTS).flatMap(([, s]) => s)), said);
  if (at < 0 && said.size) {
    try {
      localStorage.setItem(KEY, JSON.stringify([...all, [draft, [...said]] as Entry].slice(-KEPT)));
    } catch {
      /* they may repeat themselves */
    }
  }
  return out;
}
