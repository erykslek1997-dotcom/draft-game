import type { State } from '../engine/planGame';
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import type { Team } from '../engine/types';
import { MINI_ROUNDS, exitRound, playMiniGame, simulateMiniTournament, type MiniGame } from '../engine/miniTournament';
import { gameWinProbability } from '../engine/matchup';
import { teamNickname } from '../engine/teamNames';
import { Actions, Btn, H3, Kv, Mast, NightGame, Prompt, cx } from '../night/ui';
import { leagueColors } from '../night/league';
import { begun, miniMatch, scoreOf } from './oneGame';
import OneMatch from './OneMatch';
import { rivalNamed } from './PlanPieces';
import WatchGame from './WatchGame';
import { TeamLogo } from './TeamLogo';

/** What your game meant. */
const after = (round: number, score: [number, number] | null): string => (!score ? '' : score[0] < score[1] ? `Out in the ${MINI_ROUNDS[round]}.` : round === MINI_ROUNDS.length - 1 ? 'You are the champions.' : `Next: ${MINI_ROUNDS[round + 1]}.`);
/** What the results' poster and the daily's copied line say about your tournament. */
export interface MiniTournamentSummary {
  seed: number;
  wins: number;
  losses: number;
  /** The round you went out in, or null for the champions. */
  out: number | null;
  championName: string;
  championCode: string;
  /** Your games in order: round, result, opponent's seed and nickname, your score first. */
  games: { round: number; won: boolean; oppSeed: number; opp: string; score: [number, number] }[];
}

/**
 * The Mini's tournament screens (mockup `docs/mockups/mini-ncaa.html`, the user 2026-10-28): the
 * aside carries your next game as a duel — two crests, VS, the engine's odds — and your road to the
 * title, round by round; the stage carries the bracket: a mirrored tree on a desktop (two halves
 * meeting at the final), the rounds stacked like a scoreboard on a phone, your round on top.
 * The whole bracket is played the moment the screen opens; it is shown a round at a time.
 */
export function MiniTournamentView({
  seeded,
  scores,
  seed,
  codeOf,
  title,
  links,
  onBack,
  onNewDraft,
  onFinished,
  onGame,
  summary,
  news,
  onShare,
  overlay,
  gate,
  waiting,
  onShown,
}: {
  /** Multiplayer: rounds you may reveal so far (the room goes round by round together). */
  gate?: number;
  /** Who the room waits for, when the gate holds you. */
  waiting?: string;
  onShown?: (rounds: number) => void;
  /** The sixteen teams, best draft grade first: index 0 is the 1 seed. */
  seeded: Team[];
  /** Each team's draft grade, by id. */
  scores: Map<string, number>;
  seed: string;
  codeOf: (t: Team) => string;
  title: string;
  links: { onMenu: () => void; onHowTo: () => void; onSettings: () => void };
  onBack: () => void;
  /** Left out on a daily (one draft a day). */
  onNewDraft?: () => void;
  /** Called once the whole bracket has been shown. */
  onFinished?: (summary: MiniTournamentSummary) => void;
  /** A game you played yourself is over. */
  onGame?: (t: State) => void;
  /** The Collection: the special cards the tournament has earned. */
  news?: ReactNode;
  /** 2026-11-12, the run's summary, shown once the final is played. */
  summary?: ReactNode;
  onShare?: () => void;
  overlay?: ReactNode;
}) {
  const byId = useMemo(() => new Map(seeded.map((x) => [x.id, x])), [seeded]);
  const you = seeded.find((x) => x.isHuman)!;
  // the games you coached yourself count; a room plays the same bracket on every screen, so nobody coaches there
  const [hands, setHands] = useState(0);
  const t = useMemo(() => simulateMiniTournament(seeded, seed, gate === undefined ? { id: you.id, score: scoreOf } : undefined), [seeded, seed, hands]); // eslint-disable-line react-hooks/exhaustive-deps
  const yourSeed = t.seeds.indexOf(you.id) + 1;
  const out = exitRound(t, you.id);
  // Rounds shown so far: a round is revealed when your game in it is played or simmed, or all at
  // once with "Sim to the end" once you are out.
  // the ones you have played stay played when you come back to it
  const [shown, setShownRaw] = useState(() => (gate === undefined ? t.rounds.reduce((n, r, i) => (r.some((g) => (g.teamAId === you.id || g.teamBId === you.id) && scoreOf(g.seed)) ? i + 1 : n), 0) : 0));
  const cap = gate ?? MINI_ROUNDS.length;
  const setShown = (v: number | ((s: number) => number)) => setShownRaw((s) => Math.min(cap, Math.max(s, typeof v === 'function' ? v(s) : v)));
  useEffect(() => onShown?.(shown), [shown, onShown]);
  const held = gate !== undefined && shown >= gate && shown < MINI_ROUNDS.length;
  const [watching, setWatching] = useState<MiniGame | null>(null);
  const [openRound, setOpenRound] = useState<number | null>(null);
  const yourGame = (round: number) => t.rounds[round]?.find((g) => g.teamAId === you.id || g.teamBId === you.id);
  const next = shown < MINI_ROUNDS.length ? yourGame(shown) : undefined;
  const alive = out === null || out >= shown;
  const finished = shown >= MINI_ROUNDS.length;
  const nick = (id: string) => {
    const team = byId.get(id);
    return `${teamNickname(team?.name ?? '')}${team?.gm ? ` (${team.gm})` : ''}`;
  };
  const code = (id: string) => codeOf(byId.get(id)!);
  const wins = t.rounds.slice(0, shown).filter((r) => r.some((g) => g.winnerId === you.id)).length;
  const losses = out !== null && out < shown ? 1 : 0;
  useEffect(() => {
    if (shown < MINI_ROUNDS.length || !onFinished) return;
    const games = t.rounds.flatMap((r) => r.filter((g) => g.teamAId === you.id || g.teamBId === you.id)).map((g) => {
      const a = g.teamAId === you.id;
      return { round: g.round, won: g.winnerId === you.id, oppSeed: a ? g.teamBSeed : g.teamASeed, opp: teamNickname(byId.get(a ? g.teamBId : g.teamAId)?.name ?? ''), score: (a ? g.final : [g.final[1], g.final[0]]) as [number, number] };
    });
    const champ = byId.get(t.championId)!;
    onFinished({ seed: yourSeed, wins: games.filter((g) => g.won).length, losses: games.filter((g) => !g.won).length, out, championName: teamNickname(champ.name), championCode: codeOf(champ), games });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);

  if (watching) {
    const g = watching, opp = byId.get(g.teamAId === you.id ? g.teamBId : g.teamAId)!, code2 = code(opp.id), match = gate === undefined ? miniMatch(g, you, opp, code2) : null, close = () => setWatching(null);
    const on = () => (close(), setShown((s) => Math.max(s, g.round + 1)));
    if (match)
      return (
        <OneMatch
          match={match}
          rival={{ ...rivalNamed(opp.name, code2), ours: rivalNamed(you.name, '').bg }}
          head={`${MINI_ROUNDS[g.round]}. The loser is out.`}
          after={after(g.round, scoreOf(g.seed))}
          back="Back to the bracket"
          onBack={() => (scoreOf(g.seed) ? on() : close())}
          onOver={(t) => (setHands((n) => n + 1), onGame?.(t))}
        />
      );
    const game = playMiniGame(seeded, g);
    if (game)
      return (
        <WatchGame
          game={game}
          seed={g.seed}
          sides={{ names: [byId.get(g.teamAId)!.name, byId.get(g.teamBId)!.name], codes: [code(g.teamAId), code(g.teamBId)], you: g.teamBId === you.id ? 1 : 0 }}
          status={after(g.round, g.teamAId === you.id ? g.final : [g.final[1], g.final[0]])}
          onBack={close}
          done={<Btn onClick={on}>Back to the bracket</Btn>}
        />
      );
  }

  const crest = (id: string, seedNo: number) => {
    const name = byId.get(id)?.name ?? '';
    const { bg } = leagueColors(name);
    return (
      <div className="mt-crest" style={{ '--c': bg } as CSSProperties}>
        <TeamLogo name={name} size={54} />
        <small>#{seedNo}</small>
      </div>
    );
  };

  const duel = next && alive && (
    <section className="mt-duel">
      <div className="mt-vs">
        {crest(next.teamAId, next.teamASeed)}
        <b>VS</b>
        {crest(next.teamBId, next.teamBSeed)}
      </div>
      <div className="mt-nm">
        <b>{nick(next.teamAId)}</b>
        <b>{nick(next.teamBId)}</b>
      </div>
      <div className="mt-nm s">
        <span>{scores.get(next.teamAId)}</span>
        <span>{scores.get(next.teamBId)}</span>
      </div>
      {(() => {
        const pA = Math.round(100 * gameWinProbability(next.margin));
        const pYou = next.teamAId === you.id ? pA : 100 - pA;
        return (
          <>
            <div className="mt-odds">
              <i style={{ width: `${pA}%`, background: leagueColors(byId.get(next.teamAId)!.name).bg }} />
              <u style={{ background: leagueColors(byId.get(next.teamBId)!.name).bg }} />
            </div>
            <div className="mt-nm s">
              <span>{next.teamAId === you.id ? `you ${pYou}%` : `${pA}%`}</span>
              <span>{next.teamBId === you.id ? `you ${pYou}%` : `${100 - pA}%`}</span>
            </div>
          </>
        );
      })()}
    </section>
  );

  const road = (
    <section className="mt-road">
      {MINI_ROUNDS.map((label, r) => {
        const g = yourGame(r);
        const played = r < shown && g;
        const won = played && g.winnerId === you.id;
        const opp = g ? (g.teamAId === you.id ? g.teamBId : g.teamAId) : null;
        const oppSeed = g ? (g.teamAId === you.id ? g.teamBSeed : g.teamASeed) : 0;
        const score = g ? (g.teamAId === you.id ? g.final : [g.final[1], g.final[0]]) : null;
        const state = played ? (won ? 'done' : 'lost') : r === shown && alive ? 'now' : '';
        return (
          <div key={label} className={cx('mt-rs', state)}>
            <i>{played ? (won ? '✓' : '✕') : r + 1}</i>
            <div>
              <b>{label}</b>
              <span>
                {played && opp && score
                  ? `${won ? 'beat' : 'lost to'} #${oppSeed} ${nick(opp)} ${score[0]}–${score[1]}`
                  : r === shown && alive && opp
                    ? `#${oppSeed} ${nick(opp)}`
                    : out !== null && r > out
                      ? '—'
                      : 'to come'}
              </span>
            </div>
          </div>
        );
      })}
    </section>
  );

  const champion = finished ? t.championId : null;
  const headline: [string, string] = finished
    ? champion === you.id
      ? [`The ${nick(you.id)} are the champions`, `Four wins as the #${yourSeed} seed.`]
      : [
          `Out in the ${MINI_ROUNDS[out ?? 0]}`,
          `The ${nick(champion!)} are the champions. You had ${wins === 0 ? 'no wins' : `${wins} ${wins === 1 ? 'win' : 'wins'}`} as the #${yourSeed} seed.`,
        ]
    : !alive
      ? [`Out in the ${MINI_ROUNDS[out!]}`, 'The other games go on.']
      : [MINI_ROUNDS[shown], shown === 0 ? `Sixteen teams, one game a round. You are the #${yourSeed} seed.` : `You have ${wins} ${wins === 1 ? 'win' : 'wins'}. The winner of the next one goes on.`];

  const team = (g: MiniGame, side: 0 | 1, revealed: boolean) => {
    const id = side === 0 ? g.teamAId : g.teamBId;
    const s = side === 0 ? g.teamASeed : g.teamBSeed;
    return (
      <div className={cx('mt-t', revealed && g.winnerId === id && 'w', revealed && g.winnerId !== id && 'l', id === you.id && 'you')}>
        <span className="sd">{s}</span>
        <span className="cd">{code(id)}</span>
        <span className="nx">{nick(id)}</span>
        <b>{revealed ? g.final[side] : '–'}</b>
      </div>
    );
  };
  const known = (round: number) => round <= shown;
  const gameEl = (g: MiniGame) => {
    const revealed = g.round < shown;
    if (!known(g.round)) {
      return (
        <div key={g.seed} className="mt-g tbd">
          <div className="mt-t">TBD</div>
          <div className="mt-t">TBD</div>
        </div>
      );
    }
    const yours = g.teamAId === you.id || g.teamBId === you.id;
    return (
      <div key={g.seed} className={cx('mt-g', yours && !revealed && 'now')}>
        {team(g, 0, revealed)}
        {team(g, 1, revealed)}
      </div>
    );
  };
  const col = (label: string, games: MiniGame[]) => (
    <div className="mt-col">
      <span className="rn">{label}</span>
      <div className="cg">{games.map(gameEl)}</div>
    </div>
  );
  const half = (r: number, h: 0 | 1) => {
    const n = t.rounds[r].length / 2;
    return t.rounds[r].slice(h * n, h * n + n);
  };
  const champBox = (
    <div className={cx('mt-champ', champion && 'on')}>
      <span className="eb">Champions</span>
      <b>{champion ? nick(champion) : '?'}</b>
    </div>
  );
  const tree = (
    <div className="mt-tree">
      {col(MINI_ROUNDS[0], half(0, 0))}
      {col(MINI_ROUNDS[1], half(1, 0))}
      {col(MINI_ROUNDS[2], half(2, 0))}
      <div className="mt-col mid">
        <span className="rn">{MINI_ROUNDS[3]}</span>
        <div className="cg">
          {gameEl(t.rounds[3][0])}
          {champBox}
        </div>
      </div>
      {col(MINI_ROUNDS[2], half(2, 1))}
      {col(MINI_ROUNDS[1], half(1, 1))}
      {col(MINI_ROUNDS[0], half(0, 1))}
    </div>
  );
  // The phone: rounds stacked, the one being played on top, the next ones under it, the played
  // ones below, folded.
  const current = Math.min(shown, MINI_ROUNDS.length - 1);
  const order = [...Array(MINI_ROUNDS.length).keys()].filter((r) => r >= current).concat([...Array(current).keys()].reverse());
  const stack = (
    <div className="mt-stack">
      {order.map((r) => {
        const played = r < shown && !(finished && r === MINI_ROUNDS.length - 1);
        const open = !played || openRound === r || r === shown - 1;
        return (
          <div key={r} className={cx('mt-rd', r === shown && !finished && 'now', played && 'done')}>
            <button type="button" className="rdh" onClick={() => played && setOpenRound(openRound === r ? null : r)}>
              <b>{MINI_ROUNDS[r]}</b>
              <span>{r === shown && !finished ? 'now' : played ? `${t.rounds[r].length} ${t.rounds[r].length === 1 ? 'game' : 'games'} ${open ? '▾' : '▸'}` : finished ? '1 game' : 'to come'}</span>
            </button>
            {open && <div className={cx('mt-sbw', t.rounds[r].length === 1 && 'one')}>{t.rounds[r].map(gameEl)}</div>}
          </div>
        );
      })}
      {champBox}
    </div>
  );

  const buttons: ReactNode = finished ? (
    <>
      {onShare && <Btn onClick={onShare}>Share</Btn>}
      {onNewDraft && (
        <Btn kind="line" onClick={onNewDraft}>
          New draft
        </Btn>
      )}
      {/* 2026-11-12, the user: the way out after the tournament was only the small "← Menu" link. */}
      <Btn kind="line" onClick={links.onMenu}>
        Main menu
      </Btn>
      <button type="button" className="lk-inline back-res" onClick={onBack}>
        Back to the results
      </button>
    </>
  ) : held ? (
    <p className="mp-note">Waiting for {waiting ?? 'the room'} to catch up. The room plays the bracket together.</p>
  ) : alive && next ? (
    <>
      <Btn onClick={() => setWatching(next)}>{gate === undefined && begun(next.seed) ? 'Finish' : 'Play'} the {MINI_ROUNDS[next.round]}</Btn>
      {(gate !== undefined || !begun(next.seed)) && (
        <Btn kind="line" onClick={() => setShown((s) => s + 1)}>
          Sim the game
        </Btn>
      )}
    </>
  ) : (
    <>
      <Btn onClick={() => setShown(MINI_ROUNDS.length)}>Sim to the end</Btn>
      <Btn kind="line" onClick={() => setShown((s) => s + 1)}>
        Next round
      </Btn>
    </>
  );

  const aside = (
    <>
      <Mast title={title} sub={`Tournament, ${finished ? 'final' : MINI_ROUNDS[shown]}`} />
      <section>
        <Kv k="Seed" v={`#${yourSeed} of ${seeded.length}`} />
        <Kv k="Draft grade" v={scores.get(you.id)} />
        <Kv k="Record" v={`${wins}–${losses}`} />
      </section>
      {duel}
      {road}
      {finished && summary}
      <Actions links={finished ? { ...links, menuPhoneOnly: true } : links}>{buttons}</Actions>
    </>
  );

  return (
    <NightGame aside={aside} overlay={overlay}>
      <Prompt title={headline[0]}>
        {headline[1]}
      </Prompt>
      {/* a phone folds the aside into its app bar: the duel, the road and the buttons come here */}
      <div className="phone-only mt-phone">
        {duel}
        {road}
        <div className="stackb phone-only">{buttons}</div>
      </div>
      {finished && news}
      <section className="mt-bracket">
        <H3 note="seeded by the draft">The bracket</H3>
        {tree}
        {stack}
      </section>
    </NightGame>
  );
}
