import { headshotUrl as real } from '../../../../src/data/headshots.ts';

/** The candidate being drawn (set by main.tsx per card), else the game's own headshot. */
export const candidate: Record<string, string> = {};
export const headshotUrl = (name: string): string | null => candidate[name] ?? real(name);
