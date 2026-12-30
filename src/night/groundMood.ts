import { useEffect } from 'react';

/**
 * What the ground (`ground.ts`) shows of the game (2026-12-28, the user said yes to three things): its line wears the colour of the team in
 * front, gold after a win; a glint runs along it after a three or a run, and when you are on the clock. All of its light is for the menu:
 * in a game it lies under names and numbers, and keeps a quarter of it (the user, a day later: "w czasie gry tło tak na 25%").
 * Screens say it with `useGround`, the latest one that has an opinion on a thing wins, and the ground eases over to it.
 */
export interface Mood {
  /** The colour of the line, `#rrggbb`; without one it is the ball's orange. */
  seam?: string;
  /** How much of the light is there: 1 is all of it. */
  light?: number;
  /** How fast the folds travel: 1 is the usual pace. */
  pace?: number;
  /** The game is loading: this much of the line is drawn, more than 1 when it is there. */
  load?: number;
}
export const GOLD = '#E5C06A';
/** Everywhere but the menu. */
export const IN_GAME: Mood = { light: 0.25 };
export const IN_MENU: Mood = {};

const said: Mood[] = [];
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());
let glint = 0, last = -1e9;

const latest = <K extends keyof Mood>(k: K): Mood[K] => said.reduce<Mood[K]>((v, m) => m[k] ?? v, undefined);
export const moodNow = () => ({ seam: latest('seam'), light: latest('light') ?? 1, pace: latest('pace') ?? 1, load: latest('load') });
/** The glint since the last look at it. */
export const takeGlint = () => {
  const g = glint;
  glint = 0;
  return g;
};
export function onMood(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** One glint along the line. A fast game has a three every other second: it never flickers, the next one has to wait. */
export function flare(strength = 1): void {
  const now = performance.now();
  if (now - last < 3500) return;
  last = now;
  glint = strength;
  tell();
}

export function useGround({ seam, light, pace, load }: Mood): void {
  useEffect(() => {
    const mood = { seam, light, pace, load };
    said.push(mood);
    tell();
    return () => {
      said.splice(said.indexOf(mood), 1);
      tell();
    };
  }, [seam, light, pace, load]);
}
