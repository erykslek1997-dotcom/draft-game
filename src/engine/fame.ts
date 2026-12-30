import type { PlayerSpan } from '../data/schema';
import { KNOWN } from '../data/fame';
import headshotIds from '../data/headshotIds.json';
import allNbaData from '../data/awards/allNba.json';
import mvpData from '../data/awards/mvp.json';
import finalsMvpData from '../data/awards/finalsMvp.json';
import dpoyData from '../data/awards/dpoy.json';
import { draftPool } from '../data/draftPool';
import { allStarCount, normalizeAwardName } from './allStarLookup';
import { effectiveTalent } from './grades';

/**
 * 2026-12-31 (the user: "drużyny mają draftować w niższych ligach bardziej pod common knowledge i 'ładnie' wizualnie"): how well a fan knows
 * a name (0-100), and how much this card is the player he has in mind (0-1). The rivals of the lower leagues draft by it (leagueAi.ts). It
 * never enters a rating.
 */
const counted = (names: string[]): Map<string, number> => {
  const m = new Map<string, number>();
  for (const n of names) m.set(normalizeAwardName(n), (m.get(normalizeAwardName(n)) ?? 0) + 1);
  return m;
};
const allNba = counted((allNbaData as { tiers: string[][] }[]).flatMap((s) => s.tiers.flat()));
const mvps = counted((mvpData as { name: string }[]).map((r) => r.name));
const finals = counted((finalsMvpData as { winners: { name: string }[] }).winners.map((r) => r.name));
const dpoys = counted((dpoyData as { name: string }[]).map((r) => r.name));
const known = new Map([...KNOWN].map(([n, v]) => [normalizeAwardName(n), v]));
const photos = new Set(Object.keys(headshotIds));

/** A name's best number on any card and the first year of that card. */
const peaks = new Map<string, { tal: number; year: number }>();
function peakOf(name: string): { tal: number; year: number } {
  if (peaks.size === 0) for (const p of draftPool) {
    const tal = effectiveTalent(p), had = peaks.get(p.playerName);
    if (!had || tal > had.tal) peaks.set(p.playerName, { tal, year: Number(p.spanLabel.slice(0, 4)) });
  }
  return peaks.get(name) ?? { tal: 0, year: 2000 };
}

const names = new Map<string, number>();
/** Most without a trophy stay under 15; `HONOURS` is as far as honours alone take a man the list in data/fame.ts leaves out. */
const HONOURS = 48;
export function fameOf(name: string): number {
  let v = names.get(name);
  if (v === undefined) {
    const k = normalizeAwardName(name), stars = allStarCount(name), peak = peakOf(name);
    const honours = (stars ? 12 + 3.2 * stars : 0) + 2 * (allNba.get(k) ?? 0) + 9 * (mvps.get(k) ?? 0) + 6 * (finals.get(k) ?? 0) + 4 * (dpoys.get(k) ?? 0) + 0.25 * Math.max(0, peak.tal - 55);
    const seen = peak.year < 1978 ? 0.55 : peak.year < 1988 ? 0.7 : peak.year < 1993 ? 0.9 : peak.year >= 2021 ? 1.25 : 1;
    v = known.get(k) ?? HONOURS * (1 - Math.exp((-honours * seen) / 22));
    names.set(name, v);
  }
  return v;
}

const cards = new Map<string, number>();
/** 1: everybody knows him, in the years everybody knows him from, with his face on the card. */
export function knownCard(p: PlayerSpan): number {
  let v = cards.get(p.id);
  if (v === undefined) {
    const past = Math.max(0, peakOf(p.playerName).tal - effectiveTalent(p) - 2);
    v = (fameOf(p.playerName) / 100) * (1 - 0.8 * Math.min(1, past / 16)) * (photos.has(p.playerName) ? 1 : 0.8);
    cards.set(p.id, v);
  }
  return v;
}
