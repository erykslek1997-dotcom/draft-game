/** What a head is worth against the four coaches: npx tsx scripts/simCoach.ts [games a pair] [rival 1-4] (30 s to load the players, then a few seconds a rival). */
import { after, edge, minutesOf, moves, newGame, pairOf, play, scoreOf, type CoachGame, type Move } from '../src/engine/coachDuel';
import { coachMen, RIVALS, SQUADS } from '../src/engine/coachNight';
import { mulberry32 } from '../src/engine/rng';

const N = Number(process.argv[2] ?? 60), only = Number(process.argv[3] ?? 0), luck = mulberry32(4);
const top = <T,>(l: T[], f: (x: T) => number) => l.reduce((a, b) => (f(b) > f(a) ? b : a));
const worth = (g: CoachGame) => (m: Move) => edge(g.setup, after(g.board, 0, m), minutesOf(g.played.length));
const PLAYERS: Record<string, (g: CoachGame) => Move> = {
  any: (g) => moves(g.board)[Math.floor(luck() * moves(g.board).length)],
  // always at the biggest gap, never a thought for the other end
  attack: (g) => ({ kind: 'go', man: top([0, 1, 2, 3, 4], (i) => {
    const p = pairOf(g.board.yours, g.setup.you, g.setup.him, i);
    return p.off - p.def;
  }) }),
  // one of the four best moves, more often the better ones
  fan: (g) => {
    const l = moves(g.board).sort((a, b) => worth(g)(b) - worth(g)(a)), r = luck();
    return l[r < 0.5 ? 0 : r < 0.75 ? 1 : r < 0.9 ? 2 : 3];
  },
  best: (g) => top(moves(g.board), worth(g)),
  // the same, but he asks himself what the rival will do about it
  ahead: (g) => top(moves(g.board), (m) => {
    const next = play(g, m);
    return worth(g)(m) + (next.over ? 0 : Math.max(...moves(next.board).map(worth(next))));
  }),
};
const names = Object.keys(PLAYERS), all: number[][] = names.map(() => []);
console.log(' '.repeat(12) + names.map((n) => n.padStart(8)).join('') + '   won %, then how often the last one looks after his defense');
RIVALS.forEach((r, k) => {
  if (only && only !== k + 1) return;
  const him = coachMen(r.ids);
  for (const s of SQUADS) {
    const you = coachMen(s.ids);
    let looked = 0, asked = 0;
    const row = names.map((n, c) => {
      let won = 0;
      for (let i = 0; i < N; i++) {
        let g = newGame({ seed: `sim${i}`, you, him, mind: r.mind });
        while (!g.over) {
          const m = PLAYERS[n](g);
          if (n === 'ahead' && g.played.length) (asked++, (looked += m.kind === 'guard' ? 1 : 0));
          g = play(g, m);
        }
        if (scoreOf(g)[0] > scoreOf(g)[1]) won++;
      }
      all[c].push((100 * won) / N);
      return (100 * won) / N;
    });
    console.log(`${r.code} ${s.id}`.padEnd(12) + row.map((v) => v.toFixed(0).padStart(8)).join('') + `   ${((100 * looked) / asked).toFixed(0)}`);
  }
  console.log(`   ${r.mind}`.padEnd(12) + all.map((l) => (l.slice(-3).reduce((a, b) => a + b, 0) / 3).toFixed(0).padStart(8)).join('') + '\n');
});
