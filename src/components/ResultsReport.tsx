import { type ReactNode } from 'react';
import { DeskVoices } from './DeskVoices';
import { ratingGrade } from '../engine/ratingScale';

export { DeskVoices };

/**
 * 2026-10-08, results look C (approved mockup, "rywale 1 do 1 co dla nas"): the pieces one team's
 * report is built from — your own team at the top of the results, every rival inside its standings
 * row — so both read exactly the same way.
 */


/** A team score's letter: the one scale every number in the game uses (`ratingGrade`, 2026-12-23,
 * the user: one scale for the letters — "84 = F" came from grading against the field). */
export function fieldGrade(value: number): string {
  return ratingGrade(value);
}

export interface ProfileRow {
  label: string;
  value: number;
  grade: string;
}

/** One collapsible extra under the profile ("Show what's behind each score", "Title path",
 * "Draft order"). */
export interface ReportExtra {
  id: string;
  label: string;
  /** Built only when opened. */
  content: () => ReactNode;
}
