Pilot (2026-12-12): defender assignment and quality from play-by-play, validated against NBA.com matchups.

Data: github.com/shufinskiy/nba_data (`datasets/nbastats_YYYY.tar.xz` = pbp with substitutions from 1996,
`datasets/matchups_YYYY.tar.xz` = NBA.com matchups from 2017). Sparse clone, then extract each into its own folder.

- `pilot.py pbp.csv matchups.csv pos.json`: assignment difficulty from contact events (defensive fouls, blocks, steals).
  r vs NBA.com 0.85 (2018-19), 0.79 (2021-22); position alone 0.13 / 0.24.
- `quality.py` (game level points vs average): r 0.11-0.14 — does not work.
- `onoff.py pbp.csv x SEASON`: rebuilt lineups, guarded stars' points with the defender on vs off. Perimeter, held-out
  season: r 0.21-0.31; with difficulty 0.22-0.35 (ceiling: truth 3 years apart r 0.55).
- `fit.py`: cross-season OLS. `pos.json` = draftPool name -> primaryPosition.

Next: run 1996-2016, map to the NBA.com scale, feed `matchupPull` behind a new knob, measure.
