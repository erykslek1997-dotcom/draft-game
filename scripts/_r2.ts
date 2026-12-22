// Pierwsze 2 rundy draftu (seed z argv) — szybki podgląd: gdzie Kobe, Stockton, Wade, Nash.
import { activeDraftPool, autoFinishDraft, createDraft } from '../src/engine/draft';
import { draftPool } from '../src/data/draftPool';
const seed = Number(process.argv[2] ?? 7), n = Number(process.argv[3] ?? 48);
const s = autoFinishDraft(createDraft(false, activeDraftPool, 'Test', seed), n);
const by = new Map(draftPool.map((p) => [p.id, p]));
const h = s.history.map((x) => by.get(x.playerId)!.playerName);
console.log(h.slice(0, 16).join(', '));
for (const k of ['Stephen Curry', 'Patty Mills', 'Kobe Bryant', 'John Stockton', 'Dwyane Wade', 'Steve Nash', 'Gus Williams']) console.log(k, h.indexOf(k) + 1 || '>' + n);
