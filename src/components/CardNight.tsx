import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { onSoundMuted, setSoundMuted, soundMuted, wakeAudio } from '../audio/context';
import { createPlayer } from '../broadcast/player';
import { createStage, type ManId, type PlaySpec, type Stage } from '../broadcast/stage';
import type { CardCast, CardMan } from '../cards/cast';
import { HIS, lineOf, lostOf, moveOf, setUp, shotOf, YOURS, type Floor } from '../cards/floor';
import { ACT, ALBUM, ANSWER, hisPrize, LEAVES, letterFor, pct, PLAN, prize, quarterName, SET, STOP, told } from '../cards/words';
import { headshotUrl } from '../data/headshots';
import { AND_ONE, answer, bestShot, callTimeout, canPlay, defend, foolChance, isTrick, leaves, newGame, next, outlook, pick, play, SECONDS, shoot, short, stopWorth, timeLeft, type Answer, type Card, type Ending, type Game, type Setup, type Shot, type Step } from '../engine/possession';
import { buzz, cx, H3 } from '../night/frame';
import '../night/cards.css';
import { reducedMotion } from '../settings';
import { TeamLogo } from './TeamLogo';

/**
 * One game played with cards (2026-12-26, the user: "taki jeden grywalny mecz z kartami"): the floor is drawn by the broadcast's
 * own engine and moves on with every card, the hand is under it, nothing else is on the screen.
 * The short game (the same day, "trwa długo i mało daje w tych pierwszych kwartach"): one card a quarter, one tap a card, a prize
 * for whoever takes the quarter, and the last two minutes ball for ball.
 */
const CREAM = '#ECE6D7', GOLD = '#E5C06A', RED = '#E0525A';
const ALBUM_KEY = 'primeball.cardAlbum';
/** How long the men wait on the floor for you, in the stage's seconds. */
const HOLD = 90;
const PACE = 1.45;
const load = (): string[] => {
  try {
    return JSON.parse(window.localStorage.getItem(ALBUM_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
};
const save = (l: string[]) => {
  try {
    window.localStorage.setItem(ALBUM_KEY, JSON.stringify(l));
  } catch {
    /* storage blocked: the album lasts for this visit */
  }
};
type Rival = CardCast['rivals'][number];
type Squad = CardCast['squads'][number];

export default function CardNight({ cast }: { cast: CardCast }) {
  const [squad, setSquad] = useState(0), [rival, setRival] = useState(0), [seed, setSeed] = useState<string | null>(null), [album, setAlbum] = useState(load);
  const go = () => {
    wakeAudio();
    window.scrollTo(0, 0);
    setSeed(`night-${Date.now().toString(36)}`);
  };
  const setup = useMemo<Setup | null>(() => (seed ? { seed, you: cast.squads[squad].men, him: cast.rivals[rival].men, coach: cast.rivals[rival].coach, edge: cast.edge[squad][rival], finish: cast.rivals[rival].boss ? 6 : 4 } : null), [cast, seed, squad, rival]);
  const collect = (names: string[]) =>
    setAlbum((was) => {
      const all = [...new Set([...was, ...names])];
      save(all);
      return all;
    });
  return (
    <div className="nt cn">
      {setup ? (
        <Duel
          key={seed}
          setup={setup}
          squad={cast.squads[squad]}
          rival={cast.rivals[rival]}
          album={album}
          onAlbum={collect}
          onAgain={go}
          onNext={() => {
            setRival((rival + 1) % cast.rivals.length);
            go();
          }}
          onBack={() => setSeed(null)}
        />
      ) : (
        <Start cast={cast} squad={squad} rival={rival} album={album} onSquad={setSquad} onRival={setRival} onGo={go} />
      )}
    </div>
  );
}

/* ------------------------------ before the game ------------------------------ */
function Face({ name }: { name: string }) {
  const src = headshotUrl(name);
  return src ? <img src={src} alt="" decoding="async" /> : <i>{name.split(' ').map((w) => w[0]).join('')}</i>;
}
/** A man, small: his face on his team's colour, his name, his season. */
function Mini({ m }: { m: CardMan }) {
  return (
    <span className="cn-mini" style={{ '--team': m.band } as CSSProperties}>
      <span className="cn-win">
        <Face name={m.full} />
        <b>{m.prime}</b>
      </span>
      <strong>{m.name}</strong>
      <small>{years(m.season)}</small>
    </span>
  );
}
const years = (s: string) => s.replace(/^\d\d(\d\d)[-–](\d\d)$/, '$1–$2');

function Start({ cast, squad, rival, album, onSquad, onRival, onGo }: { cast: CardCast; squad: number; rival: number; album: string[]; onSquad: (i: number) => void; onRival: (i: number) => void; onGo: () => void }) {
  const r = cast.rivals[rival];
  return (
    <main className="cn-start">
      <header>
        <h1>Card night</h1>
        <p>One card a quarter, then the last two minutes ball for ball.</p>
      </header>
      <section>
        <H3>Your five</H3>
        <div className="cn-squads" role="radiogroup" aria-label="Your five">
          {cast.squads.map((s, i) => (
            <button key={s.id} type="button" role="radio" aria-checked={i === squad} className={cx(i === squad && 'on')} onClick={() => (buzz(8), onSquad(i))}>
              <b>{s.name}</b>
              <span>{s.line}</span>
              <div className="cn-five">
                {s.men.map((m) => (
                  <Mini key={m.id} m={m} />
                ))}
              </div>
            </button>
          ))}
        </div>
      </section>
      <section>
        <H3 note="each one is harder than the last">Tonight</H3>
        <div className="cn-rivals" role="radiogroup" aria-label="Tonight’s rival">
          {cast.rivals.map((x, i) => (
            <button key={x.code} type="button" role="radio" aria-checked={i === rival} className={cx(i === rival && 'on')} style={{ '--c': x.bg, '--k': x.fg } as CSSProperties} onClick={() => (buzz(8), onRival(i))}>
              <TeamLogo name={x.team} size={34} />
              <b>{x.name}</b>
            </button>
          ))}
        </div>
        <div className="cn-rival" style={{ '--c': r.bg, '--k': r.fg } as CSSProperties}>
          <p>
            <q>{r.says}</q>
            {r.scout}
          </p>
          <div className="cn-five">
            {r.men.map((m) => (
              <Mini key={m.id} m={m} />
            ))}
          </div>
        </div>
      </section>
      <button type="button" className="btn go cn-go" onClick={onGo}>
        Tip off
      </button>
      <section>
        <H3>How it goes</H3>
        <ol className="cn-how">
          <li>
            <b>He shows his plan.</b> One card a quarter: find the one that beats it.
          </li>
          <li>
            <b>Take the quarter, take a prize.</b> Lose it and he takes one. They count in the last two minutes.
          </li>
          <li>
            <b>Then every ball counts.</b> Play a card, and when a man is free, shoot, or play another one. On his ball you choose what to take away.
          </li>
          <li>
            <b>He remembers.</b> Show him the same thing twice and he waits for it. That is when a trick works.
          </li>
        </ol>
      </section>
      {album.length > 0 && <Album have={album} />}
    </main>
  );
}

function Album({ have, now = [] }: { have: string[]; now?: string[] }) {
  return (
    <section>
      <H3 note={`${ALBUM.filter((n) => have.includes(n)).length} of ${ALBUM.length}`}>Your playbook</H3>
      <ul className="cn-album">
        {ALBUM.map((n) => (
          <li key={n} className={cx(now.includes(n) ? 'new' : have.includes(n) && 'got')}>
            {n}
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ------------------------------ the game ------------------------------ */
interface Table {
  /** What the two of you played last: his card turns over when it lands. */
  mine?: { title: string; sub: string; from?: DOMRect; n: number };
  his?: { title: string; tone?: 'read' | 'bad' };
  /** On his ball the first card is his. */
  turned?: boolean;
}
const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

function Duel({ setup, squad, rival, album, onAlbum, onAgain, onNext, onBack }: { setup: Setup; squad: Squad; rival: Rival; album: string[]; onAlbum: (names: string[]) => void; onAgain: () => void; onNext: () => void; onBack: () => void }) {
  const calm = reducedMotion();
  const box = useRef<HTMLDivElement>(null), stage = useRef<Stage | null>(null), sound = useRef<ReturnType<typeof createPlayer> | null>(null);
  const game = useRef<Game | null>(null), floor = useRef<Floor | null>(null), alive = useRef(true), wait = useRef<{ at: number; done: () => void } | null>(null);
  game.current ??= newGame(setup);
  const g = game.current;
  const [busy, setBusy] = useState(true), [, redraw] = useState(0), [say, setSay] = useState<{ text: string; tone?: 'big' | 'big by' | 'bad'; n: number }>({ text: '', n: 0 });
  const [score, setScore] = useState<[number, number]>([0, 0]), [table, setTable] = useState<Table>({}), [and, setAnd] = useState(false);
  const [secs, setSecs] = useState(24), [fast, setFast] = useState(false), [muted, setMuted] = useState(soundMuted), [result, setResult] = useState<Ending | null>(null), [over, setOver] = useState(false);
  const shown = useRef<[number, number]>([0, 0]), clock = useRef<[number, number, number]>([24, 24, 1]), n = useRef(0), hurry = useRef<(() => void) | null>(null), ready = useRef<Promise<void>>(Promise.resolve());

  const tell = (text: string, tone?: 'big' | 'big by' | 'bad') => setSay({ text, tone, n: ++n.current });
  const men = (side: 0 | 1) => (side ? setup.him : setup.you);
  const id = (side: 0 | 1, i: number): ManId => (side ? HIS : YOURS)[i];

  /** One step on the floor, done when everybody is where he should be. */
  const hold = (q: PlaySpec, grow: boolean, seconds: number) =>
    new Promise<void>((done) => {
      const s = stage.current;
      if (!s) return;
      s.play({ ...q, wait: HOLD }, { from: 0, to: 0, grow });
      const at = Math.max(0.05, (s.state.play?.hit ?? HOLD) - HOLD - 0.08);
      clock.current = [clock.current[1], seconds, at];
      wait.current = { at, done };
    });
  /** A shot, a steal: done when it counts. */
  const finish = (q: PlaySpec, grow = true) =>
    new Promise<void>((done) => {
      const s = stage.current;
      if (!s) return;
      s.marks({});
      s.names([]);
      s.play(q, { from: 0, to: 0, grow });
      wait.current = { at: (s.state.play?.hit ?? 1) + 0.02, done };
    });
  const until = (t: number) => new Promise<void>((done) => (wait.current = { at: t, done }));
  const count = async (to: [number, number]) => {
    const add: [number, number][] = [];
    let [a, b] = shown.current, turn = to[0] - a >= to[1] - b ? 0 : 1;
    while (a < to[0] || b < to[1]) {
      if (turn === 0 ? a < to[0] : b < to[1]) {
        if (turn === 0) a = Math.min(to[0], a + (to[0] - a === 3 ? 3 : 2));
        else b = Math.min(to[1], b + (to[1] - b === 3 ? 3 : 2));
        add.push([a, b]);
      }
      turn = 1 - turn;
    }
    for (const x of add) {
      if (!alive.current) return;
      shown.current = x;
      setScore(x);
      await sleep(calm ? 0 : Math.min(180, 800 / add.length));
    }
  };
  const bump = () => redraw((x) => x + 1);

  /** What the floor shows while you think: who is free, who shoots. */
  const light = () => {
    const s = stage.current, side = g.plays[g.at].side;
    if (!s) return;
    if (g.phase === 'attack') {
      const free = g.shots.filter((x) => x.gift).map((x) => x.man);
      s.marks(Object.fromEntries(free.map((m) => [id(0, m), [GOLD, true]])));
      s.names([...new Set([g.holder, ...free])].map((m) => id(0, m)));
    } else if (g.phase === 'answer' && g.his) {
      s.marks({ [id(1, g.his.man)]: [RED, true] });
      s.names([g.holder, g.his.man].map((m) => id(1, m)));
    } else if (g.phase === 'stop') {
      s.marks({ [id(1, g.shots[0].man)]: [RED, true] });
      s.names([id(side, g.shots[0].man)]);
    }
  };
  const yourTurn = () => {
    setBusy(false);
    light();
    bump();
  };

  /** A new ball. The cards are there at once; the men walk to their places meanwhile. */
  const open = async (first = false) => {
    const p = g.plays[g.at], side = p.side, last = g.plays[g.at - 1]?.quarter, crunch = p.quarter >= 3;
    setTable({});
    setResult(null);
    setAnd(false);
    stage.current?.marks({});
    const { f, q } = setUp(side, men(side), g.holder);
    floor.current = f;
    clock.current = [24, 24, 1];
    ready.current = hold({ ...q, ...(first ? { men: shirts(setup) } : {}) } as PlaySpec, false, 24);
    if (first) sound.current?.intro();
    if (first || last !== p.quarter) {
      tell(quarterName(p.quarter), 'big');
      if (crunch) {
        await count(g.score);
        await sleep(calm ? 200 : 900);
        if (!alive.current) return;
      }
    } else tell(side ? `${rival.men[g.holder].name} brings it up` : 'Your ball');
    if (side) hisTurn(p.quarter < 3);
    yourTurn();
  };
  const hisTurn = (quiet = false) => {
    const h = g.his!;
    if (!quiet) tell(ACT[h.act].line(setup.him[h.man].name, setup.him[h.ball].name));
    setTable({ turned: true, mine: { title: ACT[h.act].name, sub: setup.him[h.man].name, n: ++n.current } });
  };

  const land = async (e: Ending, lead?: Step) => {
    const s = stage.current!, side = e.side, f = floor.current!, tense = !short(g) || Boolean(e.andOne);
    hurry.current = null;
    setTable({});
    if (lead || (e.steal !== undefined && e.stop === 'steal')) await finish(lostOf(f, lead ?? ({ man: e.shot!.man, ball: g.holder, target: g.holder } as Step), e.steal!));
    else if (e.charge !== undefined) await finish({ ...shotOf(f, { ...e, block: e.charge }, men(side), tense), word: 'CHARGE' });
    else await finish(shotOf(f, e, men(side), tense));
    if (!alive.current) return;
    const good = side === 0 ? e.pts > 0 : e.pts === 0, base = side === 0 ? 0 : 1;
    sound.current?.react(good ? 'a' : 'b', e.pts ? (e.shot?.pts === 3 || s.state.play?.ev.some((x) => x[1].t) ? 1 : 0.7) : 0.6);
    buzz(e.pts ? [30, 40, 60] : 30);
    if (e.andOne && e.good) {
      // the basket first, then the man at the line
      const got: [number, number] = [shown.current[0] + e.shot!.pts, shown.current[1]];
      tell('And one!', 'big by');
      shown.current = got;
      setScore(got);
      await until((s.state.play?.hit ?? 0) + 1.5);
      if (!alive.current) return;
      tell(`${setup.you[e.shot!.man].name} at the line`);
      await finish(lineOf(f, e.shot!.man, Boolean(e.extra)), false);
      if (!alive.current) return;
      sound.current?.react(e.extra ? 'a' : 'b', 0.8);
    } else if (e.pts) {
      const got: [number, number] = [...shown.current];
      got[base] += e.pts;
      shown.current = got;
      setScore(got);
    }
    // the floor says it, and the panel under it: no strip over them
    tell('');
    const p = g.plays[g.at], early = short(g), end = g.plays[g.at + 1]?.quarter !== p.quarter, mine = early && g.won[g.won.length - 1].side === 0;
    if (!mine) setResult(e);
    bump();
    await sleep(calm ? 150 : 350);
    await count(g.score);
    if (!alive.current) return;
    if (end) sound.current?.horn(false, false);
    if (mine) {
      // the quarter is yours: what do you take along?
      next(g);
      yourTurn();
      return;
    }
    // on by itself, or at once with a tap
    await Promise.race([sleep(early ? 2600 : 1100), new Promise<void>((r) => (hurry.current = r))]);
    hurry.current = null;
    if (!alive.current) return;
    next(g);
    if ((g.phase as string) === 'over') {
      sound.current?.horn(true, g.score[0] > g.score[1]);
      stage.current?.run(false);
      onAlbum([...g.names]);
      setOver(true);
      window.scrollTo({ top: 0 });
      return;
    }
    void open();
  };
  const take = (i: number) => {
    setBusy(true);
    buzz([20, 40, 30]);
    pick(g, i);
    void open();
  };
  const timeout = () => {
    buzz(20);
    callTimeout(g);
    clock.current = [24, 24, 1];
    setSecs(24);
    tell('Timeout. Four new cards');
    bump();
  };

  const playCard = async (c: Card, from?: DOMRect) => {
    setBusy(true);
    setAnd(false);
    buzz(12);
    stage.current?.marks({});
    const at = g.log.length, quarter = short(g);
    play(g, c.id);
    const e = g.log[at] as Step, end = g.log[at + 1] as Ending | undefined, m = setup.you[c.man].name;
    tell(ACT[c.card].line(m, setup.you[e.ball].name));
    setTable({ mine: { title: ACT[c.card].name, sub: m, from, n: ++n.current } });
    bump();
    await ready.current;
    if (!alive.current) return;
    if (end) {
      if (e.read) window.setTimeout(() => alive.current && setTable((t) => ({ ...t, his: { title: 'He knew it', tone: 'read' } })), 500);
      await sleep(250);
      await land(end, e);
      return;
    }
    const { f, q } = moveOf(floor.current!, e, setup.you);
    floor.current = f;
    const moved = hold(q, true, g.clock);
    // his card turns over while they are still on their way
    window.setTimeout(() => {
      if (!alive.current) return;
      const his: Table['his'] = e.read ? { title: 'He knew it', tone: 'read' } : e.fooled === true ? { title: 'He bites', tone: 'bad' } : e.fooled === false ? { title: 'Nobody bites', tone: 'read' } : { title: ANSWER[e.answer!].name };
      setTable((t) => ({ ...t, his }));
      tell(e.read ? 'He was waiting for it' : e.fooled === true ? 'He goes for it!' : e.fooled === false ? 'Nobody bites. They are set again' : ANSWER[e.answer!].he, e.fooled ? 'big' : e.read || e.fooled === false ? 'bad' : undefined);
      buzz(e.read ? 40 : 10);
    }, 420);
    await moved;
    if (!alive.current) return;
    if (!quarter) {
      yourTurn();
      return;
    }
    // one card is the whole quarter: the free man takes it
    const i = bestShot(g), s = g.shots[i];
    stage.current?.marks({ [id(0, s.man)]: [s.gift ? GOLD : CREAM, true] });
    await sleep(calm ? 100 : 380);
    if (alive.current) await fire(i);
  };
  const fire = async (i: number) => {
    setBusy(true);
    buzz(20);
    const s = g.shots[i];
    tell(`${setup.you[s.man].name}…`);
    const e = shoot(g, i, and);
    bump();
    await land(e);
  };
  const pickAnswer = async (a: Answer) => {
    setBusy(true);
    buzz(12);
    stage.current?.marks({});
    const e = answer(g, a);
    setTable((t) => ({ ...t, his: { title: ANSWER[a].name } }));
    tell(ANSWER[a].you);
    bump();
    await ready.current;
    if (!alive.current) return;
    const { f, q } = moveOf(floor.current!, e, setup.him);
    floor.current = f;
    await hold(q, true, g.clock);
    if (!alive.current) return;
    if (g.phase === 'answer') {
      tell('He plays on');
      await sleep(calm ? 100 : 500);
      hisTurn();
      yourTurn();
      return;
    }
    tell(`${setup.him[g.shots[0].man].name} ${LEAVES[g.shots[0].play] ?? 'on his own'}`, 'bad');
    // something in your hand against this shot? if not, it goes up
    if (!short(g) && g.stops.some((c) => stopWorth(g, c))) yourTurn();
    else {
      stage.current?.marks({ [id(1, g.shots[0].man)]: [RED, true] });
      await sleep(calm ? 100 : 380);
      if (alive.current) await stop(null);
    }
  };
  const stop = async (man: number | null) => {
    setBusy(true);
    buzz(16);
    const e = defend(g, man);
    if (e.stop) tell(`${STOP[e.stop].name}!`);
    bump();
    await land(e);
  };

  // the floor and the hall, once
  useEffect(() => {
    alive.current = true;
    const s = createStage({
      root: box.current!,
      cast: shirts(setup),
      faces: { plain: headshotUrl(setup.you[1].full) ?? undefined },
      colours: { a: CREAM, b: rival.bg },
      calm,
      onPlay: (p) => sound.current?.onPlay(p),
      onStep: (t0, t) => {
        sound.current?.onStep(t0, t);
        const [a, b, d] = clock.current;
        setSecs(Math.ceil(a + (b - a) * Math.min(1, t / d)));
        const w = wait.current;
        if (w && t >= w.at) {
          wait.current = null;
          w.done();
        }
      },
      onDone: () => {
        // they have stood there for a minute and a half: the same again
        const w = wait.current;
        wait.current = null;
        w?.done();
      },
    });
    stage.current = s;
    const hall = createPlayer(s.lab, 'a', 0);
    sound.current = hall;
    s.speed(PACE);
    s.run(true);
    hall.run(true);
    const off = onSoundMuted(() => setMuted(soundMuted()));
    void open(true);
    return () => {
      alive.current = false;
      off();
      hall.destroy();
      s.destroy();
      stage.current = null;
      sound.current = null;
    };
    // the setup never changes for a mounted game
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (over) return <End g={g} squad={squad} rival={rival} album={album} onAgain={onAgain} onNext={onNext} onBack={onBack} />;
  const p = g.plays[g.at], side = p.side, crunch = p.quarter >= 3;
  const style = { '--c': rival.bg, '--k': rival.fg } as CSSProperties;
  return (
    <main className={cx('cn-game', side ? 'his' : 'yours', crunch && 'crunch')} style={style}>
      <div className="cn-bug" role="status" aria-label={`You ${score[0]}, ${rival.name} ${score[1]}`}>
        <span>You</span>
        <b key={`a${score[0]}`}>{score[0]}</b>
        <i>
          {p.quarter > 3 ? 'OT' : `Q${p.quarter + 1}`}
          <small>{timeLeft(g)}</small>
        </i>
        <b key={`b${score[1]}`} className="him">
          {score[1]}
        </b>
        <span className="him">{rival.name.replace(/^The /, '')}</span>
      </div>
      <Road g={g} />
      <div className="cn-court" onClick={() => hurry.current?.()}>
        <div className="cn-floor" ref={box} />
        {!result && crunch && <b className={cx('cn-clock', secs <= 6 && 'low')}>{secs}</b>}
        <div className="cn-tools">
          <button type="button" aria-pressed={fast} aria-label="Faster" onClick={(e) => (e.stopPropagation(), stage.current?.speed(fast ? PACE : 2.4), setFast(!fast))}>
            <b>{fast ? '2×' : '1×'}</b>
          </button>
          <button type="button" aria-pressed={!muted} aria-label={muted ? 'Sound on' : 'Sound off'} onClick={(e) => (e.stopPropagation(), setSoundMuted(!muted))}>
            <Speaker off={muted} />
          </button>
        </div>
        {say.text && (
          <p key={say.n} className={cx('cn-say', say.tone)} role="status">
            {say.text}
          </p>
        )}
      </div>
      <div className="cn-desk">
        {result ? (
          <Result g={g} e={result} you={squad.men} him={rival.men} onNext={() => hurry.current?.()} />
        ) : g.phase === 'pick' ? (
          <Prizes g={g} you={squad.men} him={rival.men} busy={busy} onPick={take} />
        ) : g.phase === 'end' ? (
          <Flight g={g} men={side ? rival.men : squad.men} />
        ) : g.phase === 'attack' ? (
          <Attack g={g} men={squad.men} busy={busy} table={table} and={and} onAnd={() => (buzz(10), setAnd(!and))} onShot={(i) => void fire(i)} onPlay={(c, from) => void playCard(c, from)} onTimeout={timeout} />
        ) : g.phase === 'answer' ? (
          <Answers g={g} men={rival.men} busy={busy} table={table} onPick={(a) => void pickAnswer(a)} />
        ) : g.phase === 'stop' ? (
          <Stops g={g} you={squad.men} him={rival.men} busy={busy} onPick={(m) => void stop(m)} />
        ) : null}
      </div>
    </main>
  );
}
const shirts = (s: Setup) =>
  Object.fromEntries(
    [...s.you.map((m, i) => [YOURS[i], m] as const), ...s.him.map((m, i) => [HIS[i], m] as const)].map(([k, m]) => [
      k,
      [m.name, m.height, Math.max(0.92, Math.min(1.4, 0.95 + (m.weight - 190) / 300)), m.season.slice(2, 4), headshotUrl(m.full) ?? undefined],
    ]),
  ) as unknown as Parameters<typeof createStage>[0]['cast'];

const Speaker = ({ off }: { off: boolean }) => (
  <svg viewBox="0 0 24 24" aria-hidden>
    <path d="M4 9.5v5h3.6L12 18.6V5.4L7.6 9.5z" fill="currentColor" />
    {off ? <path d="m15.5 9.5 5 5m0-5-5 5" /> : <path d="M15.4 9a4.4 4.4 0 0 1 0 6m2.4-8.4a7.8 7.8 0 0 1 0 10.8" />}
  </svg>
);

/** The way of the game: three quarters and what each of them gave, then the last balls one by one. */
function Road({ g }: { g: Game }) {
  return (
    <ol className="cn-road" aria-label="The game so far">
      {[0, 1, 2].map((q) => {
        const w = g.won[q], x = w && (w.side ? hisPrize(g, w.perk) : w.perk && prize(g, w.perk));
        return (
          <li key={q} className={cx(w ? (w.side ? 'him' : 'you') : q === g.plays[g.at].quarter && 'now')}>
            {x ? x.short : w ? `Q${q + 1} is yours` : `Q${q + 1}`}
          </li>
        );
      })}
      {g.plays.map((p, i) => {
        if (p.quarter < 3) return null;
        const e = g.endings.find((x) => x.at === i)?.end, won = e && (e.side ? e.pts === 0 : e.pts > 0);
        return <li key={i} className={cx('one', e ? (won ? 'up' : 'dn') : i === g.at && 'now')} title={p.side ? 'His ball' : 'Your ball'} />;
      })}
    </ol>
  );
}

/** The two cards on the table: the one just played, and the answer turning over next to it. */
function Played({ table }: { table: Table }) {
  const ref = useRef<HTMLDivElement>(null), { mine, his, turned } = table;
  useLayoutEffect(() => {
    const el = ref.current, from = mine?.from;
    if (!el || !from || reducedMotion()) return;
    const to = el.getBoundingClientRect();
    el.animate([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width})`, transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }], { duration: 380, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' });
  }, [mine?.n, mine?.from]);
  return (
    <div className="cn-played">
      {mine && (
        <div key={`m${mine.n}`} ref={ref} className={turned ? 'him' : 'me'}>
          <b>{mine.title}</b>
          <small>{mine.sub}</small>
        </div>
      )}
      {his && mine ? (
        <div key={`h${mine.n}`} className={cx('turn', turned ? 'me' : 'him', his.tone)}>
          <b>{his.title}</b>
        </div>
      ) : (
        mine && !turned && <div className="back" />
      )}
    </div>
  );
}

/** What this quarter is played for. */
function Stake({ g }: { g: Game }) {
  if (!short(g) || !g.stake) return null;
  const [a, b] = g.stake.yours.map((x) => prize(g, x).name);
  return (
    <p className="cn-stake">
      <span>
        <b>Win</b>
        {a} or {b}
      </span>
      <span>
        <b>Lose</b>
        {hisPrize(g, g.stake.his).name}
      </span>
    </p>
  );
}
function Attack({ g, men, busy, table, and, onAnd, onShot, onPlay, onTimeout }: { g: Game; men: CardMan[]; busy: boolean; table: Table; and: boolean; onAnd: () => void; onShot: (i: number) => void; onPlay: (c: Card, from?: DOMRect) => void; onTimeout: () => void }) {
  const plan = !g.bent && g.log.length === g.from ? g.plan : undefined, early = short(g);
  return (
    <div className="cn-attack">
      <div className="cn-top">
        {busy ? (
          <Played table={table} />
        ) : (
          <div className={cx('cn-shots', plan && 'first')}>
            {plan && (
              <div className="cn-plan">
                <b>{PLAN[plan.id].name}</b>
                <small>{PLAN[plan.id].line}</small>
                <i>{plan.sure === 1 ? 'He can’t hide it' : `Keeps to it ${Math.round(plan.sure * 10)} times in 10`}</i>
              </div>
            )}
            {early && <p className="cn-ask">Which card beats it?</p>}
            {!early &&
              g.shots.map((s, i) => (
                <button key={`${s.play}${i}`} type="button" className={s.gift ? 'gift' : 'plain'} onClick={() => onShot(i)}>
                  <strong>{pct(Math.max(0.03, s.chance - (and ? AND_ONE : 0)))}</strong>
                  <span>
                    <b>{s.gift ? s.play : 'Shoot anyway'}</b>
                    <small>
                      {men[s.man].name}, {s.pts === 3 ? 'three' : 'two'}
                      {and && ` + ${pct(men[s.man].ft)} at the line`}
                    </small>
                  </span>
                </button>
              ))}
            {!early && g.andOne && !plan && (
              <button type="button" className={cx('cn-and', and && 'on')} aria-pressed={and} onClick={onAnd}>
                <b>And one</b>
                <small>once</small>
              </button>
            )}
            {!early && g.timeout && (
              <button type="button" className="cn-and" onClick={onTimeout}>
                <b>Timeout</b>
                <small>once</small>
              </button>
            )}
          </div>
        )}
        {early ? (
          <Stake g={g} />
        ) : (
          <p className="cn-set">
            <b>Defense</b>
            {SET.slice(0, 3).map((x, i) => (
              <span key={x} className={cx(i <= Math.min(2, g.bent) && 'on', i === Math.min(2, g.bent) && 'now')}>
                {x}
              </span>
            ))}
          </p>
        )}
      </div>
      <div className="cn-hand">
        {g.hand.map((c, i) => (
          <HandCard key={c.id} g={g} c={c} men={men} i={i} of={g.hand.length} busy={busy} onPlay={onPlay} />
        ))}
      </div>
    </div>
  );
}
/** A card: whose it is, and who gets the ball if he does what he most likely does. One tap plays it. */
function HandCard({ g, c, men, i, of, busy, onPlay }: { g: Game; c: Card; men: CardMan[]; i: number; of: number; busy: boolean; onPlay: (c: Card, from?: DOMRect) => void }) {
  const m = men[c.man], trick = isTrick(c.card), heat = isTrick(c.card) ? 0 : g.heat[c.card], works = isTrick(c.card) ? foolChance(g, c.card) : 0;
  const s = trick ? undefined : outlook(g, c).reduce((a, b) => (b.p > a.p ? b : a)).shot;
  return (
    <button
      type="button"
      className={cx('cn-card', trick && 'trick', works > 0.4 && 'ripe')}
      style={{ '--team': m.band, '--r': `${(i - (of - 1) / 2) * 1.5}deg`, '--y': `${Math.abs(i - (of - 1) / 2) ** 2 * 2}px`, '--i': i } as CSSProperties}
      disabled={busy || !canPlay(g, c)}
      onClick={(e) => onPlay(c, e.currentTarget.getBoundingClientRect())}
    >
      <b>{ACT[c.card].name}</b>
      <span className="cn-win">
        <Face name={m.full} />
        {!short(g) && <i>{SECONDS[c.card]}s</i>}
      </span>
      <strong>{m.name}</strong>
      <small>{years(m.season)}</small>
      <em>{s ? `${s.man === c.man ? '' : `${men[s.man].name} `}${LEAVES[s.play] ?? 'on his own'}` : 'A trick on what he has seen before'}</em>
      {s ? <Letter m={men[s.man]} s={s} /> : <i className="cn-letter">Works {Math.round(works * 10)} in 10</i>}
      {heat > 0 && <u>{heat > 1 ? 'He waits for it' : 'He’s seen it'}</u>}
    </button>
  );
}

/** His ball: three things you can do about it, and what each one leaves him. */
function Answers({ g, men, busy, table, onPick }: { g: Game; men: CardMan[]; busy: boolean; table: Table; onPick: (a: Answer) => void }) {
  if (!g.his) return null;
  return (
    <>
      <div className="cn-his">
        <Played table={table} />
        {!busy && <p className="cn-ask">What do you take away?</p>}
      </div>
      <Stake g={g} />
      <div className="cn-choices">
        {leaves(g).map(({ answer: a, shot: s, again }, i) => (
          <button key={a} type="button" disabled={busy} style={{ '--team': men[s.man].band, '--i': i } as CSSProperties} onClick={() => onPick(a)}>
            <b>{ANSWER[a].name}</b>
            <span className="cn-win">
              <Face name={men[s.man].full} />
            </span>
            <strong>{men[s.man].name}</strong>
            <small>{LEAVES[s.play] ?? 'on his own'}</small>
            <Letter m={men[s.man]} s={s} />
            {again && <em>He saw this last time</em>}
          </button>
        ))}
      </div>
    </>
  );
}
const Letter = ({ m, s }: { m: CardMan; s: Shot }): ReactNode => {
  const [what, l] = letterFor(m, s);
  return (
    <i className="cn-letter">
      {what} <u>{l}</u>
    </i>
  );
};
/** He is about to shoot: spend one of your stop cards, or trust the man on him. */
function Stops({ g, you, him, busy, onPick }: { g: Game; you: CardMan[]; him: CardMan[]; busy: boolean; onPick: (man: number | null) => void }) {
  const s = g.shots[0];
  return (
    <>
      <p className="cn-ask shot">
        <strong>{pct(s.chance)}</strong>
        <span>
          <b>
            {him[s.man].name} {LEAVES[s.play] ?? 'on his own'}
          </b>
          <small>For {s.pts}. Do you use it now?</small>
        </span>
      </p>
      <div className="cn-choices stops">
        {g.stops.map((c, i) => {
          const w = stopWorth(g, c);
          return (
            <button key={c.man} type="button" disabled={busy || !w} style={{ '--team': you[c.man].band, '--i': i } as CSSProperties} onClick={() => onPick(c.man)}>
              <b>{STOP[c.id].name}</b>
              <span className="cn-win">
                <Face name={you[c.man].full} />
              </span>
              <strong>{you[c.man].name}</strong>
              <i className="cn-letter">{!w ? 'No use here' : w.take ? `${pct(w.take)} it’s yours` : `Down to ${pct(Math.max(0.03, s.chance - w.cut))}`}</i>
            </button>
          );
        })}
      </div>
      <button type="button" className="btn line" disabled={busy} onClick={() => onPick(null)}>
        Let him shoot
      </button>
    </>
  );
}
/** The ball is in the air: nothing to press, only what it was worth. */
function Flight({ g, men }: { g: Game; men: CardMan[] }) {
  const e = g.log[g.log.length - 1] as Ending, s = e.steal === undefined && e.charge === undefined ? e.shot : undefined;
  return (
    <div className="cn-result fly">
      {s && (
        <>
          <strong>{pct(s.chance)}</strong>
          <p>
            {men[s.man].name}, {s.gift ? s.play.toLowerCase() : 'on his own'}
            {short(g) && (e.side ? '. For his quarter' : '. For the quarter')}
          </p>
        </>
      )}
    </div>
  );
}
function Result({ g, e, you, him, onNext }: { g: Game; e: Ending; you: CardMan[]; him: CardMan[]; onNext: () => void }) {
  const good = e.side === 0 ? e.pts > 0 : e.pts === 0, gain = e.gain && hisPrize(g, e.gain), off = e.side ? him : you, def = e.side ? you : him;
  // whoever decided it; on by itself, or at once with a tap
  const d = e.steal ?? e.charge ?? e.block, m = d !== undefined ? def[d] : off[e.putback ?? e.shot?.man ?? 0];
  return (
    <div className={cx('cn-result', good ? 'up' : 'dn')} style={{ '--team': m.band } as CSSProperties} onClick={onNext}>
      <span className="cn-win">
        <Face name={m.full} />
      </span>
      <h2>{told(g, e)}</h2>
      {gain && (
        <div className="cn-gain">
          <b>{gain.name}</b>
          <span>{gain.line}</span>
        </div>
      )}
      <p>{gain ? `He takes the quarter, ${e.run[1]}–${e.run[0]}` : (g.score[0] === g.score[1] ? 'All square' : g.score[0] > g.score[1] ? `You lead by ${g.score[0] - g.score[1]}` : `You trail by ${g.score[1] - g.score[0]}`)}</p>
    </div>
  );
}
/** The quarter is yours: one of two things comes along to the last minutes. */
function Prizes({ g, you, him, busy, onPick }: { g: Game; you: CardMan[]; him: CardMan[]; busy: boolean; onPick: (i: number) => void }) {
  const e = g.endings[g.endings.length - 1].end;
  return (
    <div className="cn-prizes">
      <header>
        <h2>
          You take the quarter, {e.run[0]}–{e.run[1]}
        </h2>
        <p>{told(g, e)}. What do you take along?</p>
      </header>
      <div>
        {g.stake!.yours.map((p, i) => {
          const w = prize(g, p), m = p.man === undefined ? undefined : p.id === 'foul' ? him[p.man] : you[p.man];
          return (
            <button key={p.id} type="button" disabled={busy} style={{ '--team': m?.band ?? 'var(--cink)', '--i': i } as CSSProperties} onClick={() => onPick(i)}>
              <span className="cn-win">{m ? <Face name={m.full} /> : <Sign id={p.id} />}</span>
              <b>{w.name}</b>
              <small>{w.line}</small>
            </button>
          );
        })}
      </div>
    </div>
  );
}
/** The prizes without a face. */
const Sign = ({ id }: { id: string }) => (
  <svg viewBox="0 0 48 48" aria-hidden>
    {id === 'and' ? (
      <>
        <circle cx="17" cy="24" r="10" />
        <path d="M7 24h20M17 14v20M10 17c5 4 5 10 0 14M24 17c-5 4-5 10 0 14M33 24h10M38 19v10" />
      </>
    ) : id === 'timeout' ? (
      <path d="M10 13h28M24 13v24" strokeWidth="6" />
    ) : id === 'film' ? (
      <>
        <rect x="7" y="12" width="34" height="24" rx="2" />
        <path d="M13 12v24M35 12v24M21 19l8 5-8 5z" />
      </>
    ) : (
      <path d="M11 20a14 14 0 0 1 25-4M36 8v9h-9M37 28a14 14 0 0 1-25 4M12 40v-9h9" />
    )}
  </svg>
);

/* ------------------------------ after the game ------------------------------ */
function End({ g, squad, rival, album, onAgain, onNext, onBack }: { g: Game; squad: Squad; rival: Rival; album: string[]; onAgain: () => void; onNext: () => void; onBack: () => void }) {
  const won = g.score[0] > g.score[1], made = g.endings.filter((x) => x.side === 0 && x.end.pts > 0).length, stops = g.endings.filter((x) => x.side === 1 && x.end.pts === 0).length;
  const mine = g.endings.filter((x) => x.side === 0).length, his = g.endings.length - mine;
  const was = useRef(album.filter((n) => !g.names.has(n)));
  const cols = g.quarters.map((q, i) => [q[0] - (g.quarters[i - 1]?.[0] ?? 0), q[1] - (g.quarters[i - 1]?.[1] ?? 0)]);
  return (
    <main className="cn-end">
      <section className={cx('rn-end', won && 'all')}>
        <b>{won ? 'W' : 'L'}</b>
        <div>
          <small>{squad.name} against the {rival.team}</small>
          <h2>{won ? `You beat ${rival.name}` : `${rival.name} wins`}</h2>
          <p>
            {g.score[0]}–{g.score[1]}
          </p>
        </div>
      </section>
      <div className="cn-end-b">
        <button type="button" className="btn go" onClick={won ? onNext : onAgain}>
          {won ? 'Next rival' : 'Play him again'}
        </button>
        <button type="button" className="btn line" onClick={won ? onAgain : onBack}>
          {won ? 'Play him again' : 'Change the five'}
        </button>
        {won && (
          <button type="button" className="btn line" onClick={onBack}>
            Change the five
          </button>
        )}
      </div>
      <table className="cn-box">
        <thead>
          <tr>
            <th />
            {cols.map((_, i) => (
              <th key={i}>{i > 3 ? 'OT' : `Q${i + 1}`}</th>
            ))}
            <th>Final</th>
          </tr>
        </thead>
        <tbody>
          {[0, 1].map((s) => (
            <tr key={s}>
              <th>{s ? rival.name.replace(/^The /, '') : 'You'}</th>
              {cols.map((c, i) => (
                <td key={i}>{c[s]}</td>
              ))}
              <td>
                <b>{g.score[s]}</b>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <section>
        <H3 note={`you made ${made} of ${mine}, stopped him ${stops} of ${his}`}>The plays</H3>
        <ol className="cn-log">
          {g.endings.map(({ at, side, end }) => {
            const good = side === 0 ? end.pts > 0 : end.pts === 0;
            return (
              <li key={at} className={good ? 'up' : 'dn'}>
                <small>{g.plays[at].quarter > 3 ? 'OT' : `Q${g.plays[at].quarter + 1}`}</small>
                <span>
                  <b>{told(g, end)}</b>
                  {end.shot?.gift && <i>{end.shot.play}</i>}
                </span>
                <em>
                  {end.run[0]}–{end.run[1]}
                </em>
              </li>
            );
          })}
        </ol>
      </section>
      <Album have={[...was.current, ...g.names]} now={[...g.names].filter((n) => !was.current.includes(n))} />
    </main>
  );
}
