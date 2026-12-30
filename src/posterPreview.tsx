import './fonts';
import { createRoot } from 'react-dom/client';
import './index.css';
import './App.css';
import './night/index.css';
import './night/punk.css';
document.body.insertAdjacentHTML('beforeend', '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="pb-worn"><feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="3" seed="4" result="n"/><feColorMatrix in="n" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -14 12.6" result="h"/><feComposite in="SourceGraphic" in2="h" operator="in"/></filter></svg>');
import { draftPool } from './data/draftPool';
import { DuelCard, ShareNight, type PosterData } from './night/Share';

/**
 * Dev-only (2026-10-29: a share-card screenshot took a full draft and season — "porażka że to tyle
 * zajmuje"): the season's share window with a fixed sample team, served by `vite` at
 * /poster-preview.html. Not part of the build. `?bench=N` sets the bench size (0-4), `?mode=` the poster.
 */
const find = (name: string, years: string) => draftPool.find((p) => p.playerName === name && p.spanLabel === years)!;
const five = [
  ['James Harden', '2018-20', 32.7, 36], ['Dan Majerle', '1992-94', 17.1, 36], ['Paul Pierce', '2001-03', 21.4, 39], ['Robert Horry', '1996-98', 9.8, 33], ["Shaquille O'Neal", '2000-02', 24.9, 34],
] as const;
const bench = [['Michael Cooper', '1981-83', 7.8, 24], ['Nicolas Batum', '2012-14', 4.3, 23], ['Clint Capela', '2017-19', 6.5, 14], ['George Hill', '2013-15', 5.1, 12]] as const;
const p = (rows: readonly (readonly [string, string, number, number])[]) => rows.map(([name, y, pts, min]) => ({ span: find(name, y), num: pts, min })).filter((x) => x.span);
function poster(search: string): PosterData {
  const q = new URLSearchParams(search);
  const n = Number(q.get('bench') ?? 3);
  const name = 'Little Rock Boulders';
  const champ = Boolean(q.get('champ'));
  const date = new Date('2026-10-29');
  const prof: PosterData['prof'] = [
    { label: 'Talent', value: 80 },
    { label: 'Offense', value: 87 },
    { label: 'Defense', value: 75 },
    { label: 'Spacing', value: 83 },
    { label: 'Fit', value: 78 },
  ];
  const starters = p(five);
  const caps = (rows: PosterData['five']) => rows.map((x) => ({ span: x.span, num: x.span.fga }));
  /** `?mode=`: season (default), alltime, mini, road, five, daily. */
  const MODES: Record<string, PosterData> = {
    season: {
      mode: 'All-Time season', date, team: name, champ, big: { over: 'Boulders', value: '53–29', under: '3rd seed' }, eb: name,
      ...(champ ? { head: 'Champions', line: '16–5 in the playoffs' } : q.get('long') ? { head: 'Out in the conference finals', line: '3–4 to the Timberwolves' } : { head: 'Out in the semifinals', line: '1–4 to the Gators' }),
      five: starters, bench: p(bench.slice(0, n)), unit: 'ppg', prof,
      strip: [['Playoffs', '5–7'], ['Draft', '2nd of 16'], ['Team rating', 86]], foot: 'All-NBA 1st Harden, All-NBA 3rd O’Neal',
    },
    alltime: {
      mode: 'All-Time Draft', date, team: name, big: { over: 'Boulders', value: '5th', under: 'of 16' }, eb: `Power Ranking, ${name}`, head: 'Playoff lock', line: 'Creator + rim protector, leaning Shooting + switching.',
      five: caps(starters), bench: caps(p([...bench, ['Dikembe Mutombo', '1995-97', 0, 0]] as never)), unit: 'caps', prof,
      strip: [['Team rating', 86], ['Best', 87], ['Title odds', '5%']], foot: 'Same 16 teams. Your turn.',
    },
    mini: {
      mode: 'Mini Draft', date, team: 'Shreveport Catfish', big: { over: 'Catfish', value: '10th', under: 'of 16' }, eb: 'Final standings, Shreveport Catfish', head: 'Lottery team', line: 'Most of the field built better.',
      five: caps(starters), unit: 'caps', prof, strip: [['Score', 77], ['Best', 79], ['Caps', '61.2']], foot: 'Same 16 teams. Your turn.',
    },
    road: {
      mode: 'Mini Draft', date, team: 'Kentucky Chickens', champ, big: { over: 'Chickens', value: champ ? '4–0' : '2–1', under: '#7 seed' }, eb: 'Tournament, Kentucky Chickens', head: champ ? 'Cut down the nets' : 'Out in the Final Four', line: champ ? 'Four wins from the #7 seed.' : 'Lost to the Gators.',
      five: caps(starters), unit: 'caps', prof,
      road: [{ label: 'R16', result: 'W', line: '#10, 104–97' }, { label: 'Elite 8', result: 'W', line: '#2, 99–91' }, { label: 'Final 4', result: champ ? 'W' : 'L', line: '#3, 88–102' }, { label: 'Final', result: champ ? 'W' : '—', line: champ ? '#1, 101–99' : 'Gators won' }],
      strip: [['Draft', '7th of 16'], ['Score', 77], ['Caps', '61.2']], foot: 'Same 16 teams. Your turn.',
    },
    five: {
      mode: 'Draw Five', date, won: true, big: { over: 'Win', value: '108–97' }, eb: 'Final', head: 'Beat the Machine', line: 'Harden 31 points, O’Neal 27.',
      five: caps(starters), unit: 'caps', prof, strip: [['Your five', 84], ['Machine five', 79], ['Best', 88], ['Caps', '66.1']], foot: 'Beat my 84 on the same deck.',
    },
    daily: {
      mode: 'Daily Draw Five', date, won: false, big: { over: 'Loss', value: '97–108' }, eb: 'Game of the day', head: 'Lost to the Gators', line: 'A good five, one card short.', hidden: true,
      five: caps(starters), unit: 'caps', prof, strip: [['Your five', 84], ['Best', 88], ['Streak', '🔥 4']], foot: 'One board for everyone today. My five stays hidden till tomorrow.',
    },
  };
  if (q.get('worst')) {
    const wide = p([['Shai Gilgeous-Alexander', '2023-25', 32.7, 36], ['Kentavious Caldwell-Pope', '2021-23', 17.1, 36], ['Giannis Antetokounmpo', '2019-21', 29.4, 39], ['Karl-Anthony Towns', '2018-20', 25.8, 33], ['Dikembe Mutombo', '1995-97', 10.9, 34]] as never);
    const d = MODES[q.get('mode') ?? 'season'];
    return { ...d, five: d.unit === 'caps' ? caps(wide) : wide, line: 'A step behind the fan-vote five — something in the rotation isn’t clicking.', foot: d.unit === 'ppg' ? 'MVP Gilgeous-Alexander, All-NBA 1st Gilgeous-Alexander, All-NBA 1st Antetokounmpo' : d.foot };
  }
  return MODES[q.get('mode') ?? 'season'] ?? MODES.season;
}
/** The duel card on its own (`?duel=1`). */
const duelSample = (
  <div className="nt" id="duel" style={{ width: 540 }}>
    <DuelCard
      you={{ name: 'Little Rock Boulders', overall: 86, rank: 5, fieldSize: 16, scores: [80, 71, 87, 75, 83, 78, 90], starters: five.map(([name], i) => ({ position: ['PG', 'SG', 'SF', 'PF', 'C'][i], name })) }}
      friend={{ name: 'Shreveport Catfish', overall: 82, rank: 9, fieldSize: 16, scores: [84, 66, 80, 79, 83, 70, 88], starters: ['Shai Gilgeous-Alexander', 'Klay Thompson', 'Giannis Antetokounmpo', 'Karl-Anthony Towns', 'Dikembe Mutombo'].map((name, i) => ({ position: ['PG', 'SG', 'SF', 'PF', 'C'][i], name })) }}
    />
  </div>
);
const root = createRoot(document.getElementById('root')!);
/** Also `showPoster('?mode=mini')` from the console or a script: another poster without a reload. */
const show = (search: string) =>
  root.render(search.includes('duel=') ? duelSample :
    <div className="nt">
      <ShareNight key={search} d={poster(search)} fileName="preview" onClose={() => {}} />
    </div>,
  );
(window as unknown as { showPoster: typeof show }).showPoster = show;
show(location.search);
