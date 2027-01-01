export type MenuMode = 'bestfive' | 'run' | 'quickfive' | 'draft' | 'duel';
/** `online`: only against people (the Duel since 2026-12-25, the user: "Duel zostaw jako tryb multiplayer"). */
export const MODES: { id: MenuMode; name: string; line: string; time: string; online?: boolean }[] = [
  { id: 'bestfive', name: 'Draw Five', line: 'Five packs, one card from each. Then the Machine comes for you', time: '5 min' },
  { id: 'run', name: 'The Run', line: 'Eight players against the world. Lose twice, and it’s over', time: '15 min' },
  { id: 'quickfive', name: 'Mini Draft', line: 'Grab five stars before 15 rivals get to them', time: '8 min' },
  { id: 'draft', name: 'All-Time Draft', line: 'Draft ten men, survive 82 games, win the ring', time: '30 min' },
  { id: 'duel', name: 'Duel', line: 'You, a friend, five players each. One of you goes home sad', time: '5 min', online: true },
];
