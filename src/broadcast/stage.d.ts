/** The drawn broadcast (built from the mock-up by `docs/mockups/season-2026-12-23/game.py`). */
export type ManId = 'lil' | 'dre' | 'pie' | 'hor' | 'dun' | 'par' | 'car' | 'mar' | 'mob' | 'sha';
/** Name on the floor, height in inches, how broad he is (1 = usual), number on the shirt. */
export type Man = [name: string, height: number, width: number, number: string, photo?: string];
export interface Sheet {
  n: string;
  s: 'a' | 'b';
  /** Marks: share of the play, the attackers' places, who has the ball, the words. */
  k: [number, [number, number][], number, string, ...unknown[]][];
  sh?: number;
  pts?: number;
  blk?: number | null;
  reb?: number | null;
  stl?: number;
  to?: number;
}
/** One play to draw: which sheet, whose basket, and who stands in which of its places. */
export interface PlaySpec {
  n: string;
  s: 'a' | 'b';
  at: ManId[];
  df: ManId[];
  /** Mirrored across the floor, and a seed for the small differences at the start. */
  fd?: number;
  r?: number;
  pts?: number;
  big: string;
  log?: string;
  mv?: string;
  /** A putback (1 a dunk, 4 a tip) and the place of the man who gets it. */
  orb?: 1 | 4;
  orbBy?: number;
  /** What it is worth: 3 with the foul. */
  orbPts?: number;
  /** The defender's place of the man who gets the rebound. */
  getBy?: number;
  miss?: string;
  /** Only to look at who does what: nobody moves between his jobs. */
  quick?: 1;
  next?: { pts: number; big: string } | null;
  /** Who is on the floor from this play on; without it the men of the play before stay. */
  men?: Record<ManId, Man>;
}
export interface PlayEvent {
  s: 'a' | 'b';
  by: ManId;
  pts: number;
  t?: string;
  hot?: ManId;
  reb?: ManId;
  clank?: string;
  stl?: number;
}
export interface BuiltPlay {
  ball: unknown[][];
  ev: [number, PlayEvent][];
  say: [number, string, ...unknown[]][];
  got: ManId | null;
  hit: number;
  out: number;
  T: number;
  end: 'a' | 'b';
  men: Record<ManId, { spot(t: number): [number, number]; pose(t: number): { beat?: { u: number } | null } }>;
}
export interface Lab {
  Q: Sheet[];
  WHO: Record<ManId, [name: string, height: number, width: number, number: string, colour: string]>;
  DIR: Record<string, { cut: number; fin: string; brk?: number }>;
  /** How high the ball is so long after it went through the net. */
  dropAt(seconds: number): number;
  /** Every photo asked for so far is in (or its stand-in). */
  loaded(): boolean;
  joy(s: 'a' | 'b', hero: ManId, say: [text: string, miss: boolean], title: boolean): BuiltPlay;
  build(q: PlaySpec, prev?: { play: BuiltPlay; t: number } | null): BuiltPlay;
}
export function createLab(cast: Record<ManId, Man>, faces: Partial<Record<ManId | 'plain', string>>, colours: { a: string; b: string }): Lab;
export interface Stage {
  lab: Lab;
  /** Photos of the men who come in later. */
  preload(urls: string[]): void;
  play(q: PlaySpec, o?: { from: number; to: number; flow?: boolean }): void;
  /** After the last buzzer: the five of side `s` run to `hero` and jump, the others walk off. */
  joy(o: { s: 'a' | 'b'; hero: ManId; say: [text: string, miss: boolean]; men?: Record<ManId, Man>; title: boolean }): void;
  run(on: boolean): void;
  speed(x: number): void;
  /** On to the finish. */
  skip(): void;
  tick(dt: number): void;
  /** With `flat`: the picture, and one frame on in time; `look` false only counts the time. */
  canvas: HTMLCanvasElement;
  advance(dt: number, look?: boolean): void;
  readonly state: { t: number; over: boolean; play: BuiltPlay | null };
  destroy(): void;
}
export function createStage(o: {
  /** Where it is drawn; none with `flat`. */
  root?: HTMLElement;
  /** Everything in one picture of w × h at r dots to the pixel, for a film. */
  flat?: { w: number; h: number; r: number };
  cast: Record<ManId, Man>;
  faces: Partial<Record<ManId | 'plain', string>>;
  colours: { a: string; b: string };
  calm: boolean;
  onClock?: (seconds: number) => void;
  onSay?: (text: string, big: boolean, miss: boolean) => void;
  /** A new play is on, and how far it has come: from `t0` to `t`. */
  onPlay?: (play: BuiltPlay) => void;
  onStep?: (t0: number, t: number) => void;
  onHit?: () => void;
  onDone?: () => void;
}): Stage;
