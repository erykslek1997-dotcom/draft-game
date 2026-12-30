/** The run you left, for the menu: read off the save as it lies (`runSave.ts` needs the player data to open it). */
export function runUnderWay(): string | null {
  try {
    const r = JSON.parse(localStorage.getItem('primeball.run5') ?? 'null') as { round?: number; phase?: string; games?: { won?: boolean }[] } | null;
    if (!r?.round || !r.games || r.phase === 'over') return null;
    const wins = r.games.filter((g) => g.won).length;
    return `Round ${r.round} of 3, ${wins} ${wins === 1 ? 'win' : 'wins'} so far`;
  } catch {
    return null;
  }
}
