/**
 * What a player is known for, as a scout would note it (2026-12-27, the user: "trochę mniej AI vibes te opisy"): a label each, no slogans.
 * `playerFile.ts` decides which of them are true.
 */
export type TraitKey =
  | 'deep' | 'catch' | 'move' | 'create' | 'mid' | 'post' | 'rim' | 'finish' | 'line' | 'pass' | 'bigpass' | 'board' | 'score' | 'stretch' | 'steady'
  | 'block' | 'poa' | 'wing' | 'help' | 'hands' | 'switch' | 'glass'
  | 'nothree' | 'badthree' | 'bricks' | 'weakd' | 'needs' | 'quiet' | 'hole' | 'fouls' | 'cold';
export const TRAITS: Record<TraitKey, { text: string; bad?: true }> = {
  deep: { text: 'Shoots threes off the dribble' },
  catch: { text: 'Catch-and-shoot threes' },
  move: { text: 'Moves without the ball' },
  create: { text: 'Creates his own shot' },
  mid: { text: 'Mid-range scorer' },
  post: { text: 'Post scorer' },
  rim: { text: 'Drives to the rim' },
  finish: { text: 'Finishes at the rim' },
  line: { text: 'Draws fouls' },
  pass: { text: 'Playmaker' },
  bigpass: { text: 'Big man who passes' },
  board: { text: 'Offensive rebounder' },
  score: { text: 'Main scorer' },
  stretch: { text: 'Big man who shoots threes' },
  steady: { text: 'Role player' },
  block: { text: 'Rim protector' },
  poa: { text: 'Guards the ball' },
  wing: { text: 'Guards the best wing' },
  help: { text: 'Strong defender' },
  hands: { text: 'Gets steals' },
  switch: { text: 'Can switch onto guards' },
  glass: { text: 'Strong rebounder' },
  nothree: { text: 'No three-point shot', bad: true },
  badthree: { text: 'Poor three-point shot', bad: true },
  bricks: { text: 'Poor free throws', bad: true },
  weakd: { text: 'Weak defender', bad: true },
  needs: { text: 'Can’t create a shot', bad: true },
  quiet: { text: 'Takes few shots', bad: true },
  hole: { text: 'Rarely passes', bad: true },
  fouls: { text: 'Fouls a lot', bad: true },
  cold: { text: 'Low shooting percentage', bad: true },
};
