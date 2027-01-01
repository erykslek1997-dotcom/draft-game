export type MenuMode = 'bestfive' | 'run' | 'quickfive' | 'draft' | 'duel';
/** `online`: only against people (the Duel since 2026-12-25, the user: "Duel zostaw jako tryb multiplayer"). */
export const MODES: { id: MenuMode; name: string; line: string; time: string; online?: boolean }[] = [
  { id: 'bestfive', name: 'Draw Five', line: 'Keep one card in four at every position, then play the Machine', time: '5 min' },
  { id: 'run', name: 'The Run', line: 'Take eight players through three rounds of games', time: '15 min' },
  { id: 'quickfive', name: 'Mini Draft', line: 'Draft a starting five against 15 CPU teams', time: '8 min' },
  { id: 'draft', name: 'All-Time Draft', line: 'Draft ten players, then play the season', time: '30 min' },
  { id: 'duel', name: 'Duel', line: 'Pick five each with a friend, then play one game', time: '5 min', online: true },
];
