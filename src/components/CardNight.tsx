import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { onSoundMuted, setSoundMuted, soundMuted, wakeAudio } from '../audio/context';
import { createPlayer } from '../broadcast/player';
import { createStage, type PlaySpec, type Stage } from '../broadcast/stage';
import type { CardCast, CardMan } from '../cards/cast';
import { finishOf, HIS, YOURS } from '../cards/finish';
import { headshotUrl } from '../data/headshots';
import { after, edge, guardNumber, HALF, matchups, MINUTES, minutesOf, moves, newGame, openNumber, pairOf, play, scoreOf, teamsAt, type CoachGame, type End as Side, type Legs, type Move, type Roll, type Skill, type Stretch } from '../engine/coachDuel';
import { buzz, cx, H3 } from '../night/frame';
import '../night/cards.css';
import { reducedMotion } from '../settings';
import { TeamLogo } from './TeamLogo';

/**
 * Two coaches (2026-12-26, "widzimy jakąś słabość, atakujemy to, przeciwnik robi adjustments"): ten pairs on the table, five moments, one
 * move each. You go at somebody, change who guards somebody or send help, they play it out, then he does the same to you. Before the tip
 * and at half time all five matchups are yours to set.
 */
const CREAM = '#ECE6D7';
type Rival = CardCast['rivals'][number];
type Squad = CardCast['squads'][number];

export default function CardNight({ cast }: { cast: CardCast }) {
  const [squad, setSquad] = useState(0), [rival, setRival] = useState(0), [seed, setSeed] = useState<string | null>(null);
  const go = () => {
    wakeAudio();
    window.scrollTo(0, 0);
    setSeed(`night-${Date.now().toString(36)}`);
  };
  return (
    <div className="nt cn">
      {seed ? (
        <Match
          key={seed}
          seed={seed}
          squad={cast.squads[squad]}
          rival={cast.rivals[rival]}
          onAgain={go}
          onNext={() => {
            setRival((rival + 1) % cast.rivals.length);
            go();
          }}
          onBack={() => setSeed(null)}
        />
      ) : (
        <Start cast={cast} squad={squad} rival={rival} onSquad={setSquad} onRival={setRival} onGo={go} />
      )}
    </div>
  );
}

/* ------------------------------ the men ------------------------------ */
const years = (s: string) => s.replace(/^\d\d(\d\d)[-–](\d\d)$/, '$1–$2');
function Face({ m }: { m: CardMan }) {
  const src = headshotUrl(m.full);
  return (
    <span className="cn-win" style={{ '--team': m.band } as CSSProperties}>
      {src ? <img src={src} alt="" decoding="async" /> : <i>{m.full.split(' ').map((w) => w[0]).join('')}</i>}
    </span>
  );
}
/** A long name gets narrower letters. */
const Name = ({ m }: { m: CardMan }) => <strong className={cx(m.name.length > 9 && 'long')}>{m.name}</strong>;
/** Both numbers of a man, small. */
const Both = ({ m }: { m: CardMan }) => (
  <span className="cn-both">
    <span>
      Off <b>{m.off}</b>
    </span>
    <span>
      Def <b>{m.def}</b>
    </span>
  </span>
);
/** What he can do besides his numbers: a target, an arrow that turns, a hand. */
const SKILL: Record<Skill, [string, string]> = {
  shooter: ['shooter', 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Zm0 5.2a3.3 3.3 0 1 0 0 6.6 3.3 3.3 0 0 0 0-6.6Z'],
  passer: ['passer', 'M4 17.5c.6-6 4-9 10-9h5.5M15 4l4.8 4.5L15 13'],
  rim: ['rim protector', 'M7 13V7.2M10.4 12V4.6M13.8 12V4.6M17.2 13V7.2M7 11.5 4.6 10M7 13c0 4.6 1.700 7 5.100 7s5.100-2.400 5.100-7'],
};
const Mark = ({ of }: { of: Skill }) => (
  <svg className="cn-mark" viewBox="0 0 24 24" aria-hidden>
    <path d={SKILL[of][1]} />
  </svg>
);
const Marks = ({ m, only }: { m: CardMan; only?: Skill[] }) => {
  const l = m.can.filter((x) => !only || only.includes(x));
  return l.length ? (
    <span className="cn-marks">
      {l.map((x) => (
        <Mark key={x} of={x} />
      ))}
    </span>
  ) : null;
};
/* ------------------------------ before the game ------------------------------ */
function Five({ men }: { men: CardMan[] }) {
  return (
    <div className="cn-five">
      {men.map((m) => (
        <span key={m.id} className="cn-mini">
          <span className="cn-top">
            <Face m={m} />
            <Marks m={m} />
          </span>
          <Name m={m} />
          <small>{years(m.season)}</small>
          <Both m={m} />
        </span>
      ))}
    </div>
  );
}
function Start({ cast, squad, rival, onSquad, onRival, onGo }: { cast: CardCast; squad: number; rival: number; onSquad: (i: number) => void; onRival: (i: number) => void; onGo: () => void }) {
  const r = cast.rivals[rival];
  return (
    <main className="cn-start">
      <header>
        <h1>Card night</h1>
        <p>Find the weak spot and go at it. Then he moves, and it is somewhere else.</p>
      </header>
      <section>
        <H3>Your five</H3>
        <div className="cn-squads" role="radiogroup" aria-label="Your five">
          {cast.squads.map((s, i) => (
            <button key={s.id} type="button" role="radio" aria-checked={i === squad} className={cx(i === squad && 'on')} onClick={() => (buzz(8), onSquad(i))}>
              <b>{s.name}</b>
              <span>{s.line}</span>
              <Five men={s.men} />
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
          <Five men={r.men} />
        </div>
      </section>
      <button type="button" className="btn go cn-go" onClick={onGo}>
        Tip off
      </button>
      <section>
        <H3>How it goes</H3>
        <ol className="cn-how">
          <li>
            <b>Every man has a man.</b> Your number against his. The bigger the gap, the more points come out of it, for you or for him.
          </li>
          <li>
            <b>Set your matchups.</b> Before the tip and at half time, all five, for nothing. Then he picks who he goes at.
          </li>
          <li>
            <b>One move, then they play.</b> Go at one of his men, change who guards one of them, or send help. Then he moves. Five times a game.
          </li>
          <li>
            <b>Help leaves somebody open.</b> A <Mark of="shooter" /> shooter punishes it, a <Mark of="passer" /> passer finds the open man. A <Mark of="rim" /> rim protector helps and still gets back.
          </li>
          <li>
            <b>Work makes tired.</b> The man with the ball and the one in front of him lose a little every quarter. At half time everybody is fresh again.
          </li>
          <li>
            <b>And the dice roll.</b> 20 is a hot hand, 1 is ice cold. At an open man you roll two and the better counts, into two men the worse. One timeout a game lets you roll again.
          </li>
        </ol>
      </section>
    </main>
  );
}

/* ------------------------------ the game ------------------------------ */
const LABEL = ['1st quarter', '2nd quarter', '3rd quarter', '4th quarter', 'Last 5 minutes'], SHORT = ['1st', '2nd', '3rd', '4th', 'Last 5'];
const label = (i: number) => LABEL[i] ?? 'Overtime', short = (i: number) => SHORT[i] ?? 'OT';
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
/** What he did, in a headline and what it leaves behind. */
function answerWords(m: Move, before: Side, you: CardMan[], him: CardMan[], g: CoachGame): [string, string] {
  switch (m.kind) {
    case 'go':
      return [`He goes at ${you[g.board.his.on[m.man]].name}`, `${him[m.man].name} gets the ball from now on.`];
    case 'guard': {
      const left = before.on.indexOf(m.by), was = before.on[m.man];
      return [`${him[m.by].name} takes ${you[m.man].name}`, `${him[was].name} has to guard ${you[left].name} now.`];
    }
    case 'double':
      return [`Two men on ${you[m.man].name}`, `${him[m.from].name} came to help. ${you[before.on.indexOf(m.from)].name} is open.`];
    case 'home':
      return ['The help goes back', 'Everybody has his own man again.'];
    default:
      return ['He changes nothing', 'Everything stays as it was.'];
  }
}
/** The same in a few words, for the list at the end. */
function moveWords(m: Move, s: { yours: Side; his: Side }, mine: boolean, you: CardMan[], him: CardMan[]): string {
  const [a, b] = mine ? [you, him] : [him, you];
  if (m.kind === 'go') return `${a[m.man].name} at ${b[(mine ? s.yours : s.his).on[m.man]].name}`;
  if (m.kind === 'guard') return `${a[m.by].name} on ${b[m.man].name}`;
  if (m.kind === 'double') return mine ? `${a[m.from].name} helps on ${b[m.man].name}` : `Two on ${b[m.man].name}`;
  return m.kind === 'set' ? 'New matchups' : m.kind === 'home' ? 'No more help' : 'No change';
}
/** The man who hurt them most in a stretch. */
const best = (l: number[]) => l.reduce((a, _, i) => (l[i] > l[a] ? i : a), 0);

/** So much off his numbers, and the card says it. */
const TIRED = 5;
/** One end of the floor, pair by pair: his men on top, yours under them, and between them your number minus his. */
function Pairs({ mine, end, you, him, legs, on, fresh, disabled, onPick }: { mine: boolean; end: Side; you: CardMan[]; him: CardMan[]; legs: Legs; on: number | null; fresh: Set<number>; disabled: boolean; onPick: (i: number) => void }) {
  const scorers = mine ? you : him, guards = mine ? him : you, [ball, back] = mine ? legs : [legs[1], legs[0]];
  return (
    <div className={cx('cn-pairs', mine ? 'mine' : 'his')}>
      {scorers.map((m, i) => {
        const p = pairOf(end, scorers, guards, i), g = guards[end.on[i]], d = end.double, n = mine ? p.off - p.def : p.def - p.off, helps = d?.man === i ? guards[d.from] : null, go = end.go === i;
        const scorer = (
          <span className="cn-who with">
            <Face m={m} />
            <b>{p.off}</b>
            {ball[i] >= TIRED && <i>Tired</i>}
            <Marks m={m} only={['shooter', 'passer']} />
            <Name m={m} />
          </span>
        );
        const guard = (
          <span className={cx('cn-who', p.state === 'open' && 'gone')}>
            <span className={cx('cn-two', helps && 'both')}>
              <Face m={g} />
              {helps && <Face m={helps} />}
            </span>
            <b>{p.def}</b>
            {p.state === 'open' ? <i>Open</i> : helps ? <i>Two on him</i> : p.size ? <i>Too {p.size}</i> : back[end.on[i]] >= TIRED && <i>Tired</i>}
            {!p.state && <Marks m={g} only={['rim']} />}
            {p.state === 'open' ? <strong>Nobody</strong> : <Name m={g} />}
          </span>
        );
        return (
          <button
            key={`${m.id}${fresh.has(i) ? `${end.on[i]}${p.state}` : ''}`}
            type="button"
            disabled={disabled}
            aria-pressed={on === i}
            className={cx('cn-pair', go && 'go', on === i && 'on', fresh.has(i) && 'fresh')}
            aria-label={mine ? `${m.full}, offense ${p.off}, against ${p.state === 'open' ? 'nobody' : g.full}, ${p.def}${go ? ', he has the ball now' : ''}` : `${m.full}, offense ${p.off}, guarded by ${g.full}, ${p.def}${go ? ', he has the ball now' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              onPick(i);
            }}
          >
            {mine ? guard : scorer}
            <em className={cx(n > 0 ? 'up' : n < 0 && 'dn')}>{signed(n)}</em>
            {mine ? scorer : guard}
          </button>
        );
      })}
    </div>
  );
}

/* ---- the dice ---- */
const TUMBLE = 780;
/** A twenty-sided die from the front: six corners, the face with the number, and the edges that run away from it. */
const Die = ({ n, off }: { n: number; off: boolean }) => (
  <svg className={cx('cn-die', off && 'off')} viewBox="0 0 48 52" aria-hidden>
    <path className="body" d="M24 1.5 46 13.7v24.6L24 50.5 2 38.3V13.7z" />
    <path className="edge" d="M24 1.5v7.6M46 13.7l-6.6 22.6M46 38.3l-6.6-2M24 50.5l15.4-14.2M24 50.5 8.6 36.3M2 38.3l6.6-2M2 13.7l6.6 22.6M24 9.1 46 13.7M24 9.1 2 13.7M24 9.1 39.4 36.3H8.6z" />
    <text x="24" y="32.5" textAnchor="middle">
      {n}
    </text>
  </svg>
);
/** What a throw means, if it means anything. */
const said = (r: Roll, open: boolean) => (r.kept === 20 ? 'Hot hand!' : r.kept === 1 ? 'Ice cold' : r.dice.length < 2 ? '' : open ? 'Best of two' : 'Worst of two');
/** Both throws in the corner of the floor: they tumble for a moment and lie there until the stretch is over. */
function Dice({ rolls, open, calm, old }: { rolls: [Roll, Roll]; open: boolean; calm: boolean; old?: number }) {
  const [tick, setTick] = useState(calm ? -1 : 0);
  useEffect(() => {
    if (calm) return;
    const t = window.setInterval(() => setTick((k) => k + 1), 65), stop = window.setTimeout(() => {
      window.clearInterval(t);
      setTick(-1);
      if (rolls[0].kept === 20) buzz([20, 40, 60]);
    }, TUMBLE);
    return () => {
      window.clearInterval(t);
      window.clearTimeout(stop);
    };
    // one throw for a mounted pair of dice
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const lies = tick < 0;
  return (
    <div className={cx('cn-dice', !lies && 'roll')} role="img" aria-label={`You rolled ${rolls[0].kept}, he rolled ${rolls[1].kept}`}>
      {rolls.map((r, k) => {
        // two the same: the first one counts
        const kept = r.dice.indexOf(r.kept), words = said(r, open);
        return (
          <div key={k} className={cx(k ? 'him' : 'you', lies && r.kept === 20 && 'hot', lies && r.kept === 1 && 'cold')}>
            <span>
              {r.dice.map((n, i) => (
                <Die key={i} n={lies ? n : 1 + ((tick * 7 + i * 5 + k * 11 + n) % 20)} off={lies && i !== kept} />
              ))}
            </span>
            {lies && (words || (!k && old)) && <small>{!k && old ? `Not the ${old}` : words}</small>}
          </div>
        );
      })}
    </div>
  );
}

/** What the men on the floor get to line up, and how long one ball takes, about. */
const LINE_UP = 0.45, FAST = 1.5, BALL = 2300;
interface Live {
  s: Stretch;
  from: [number, number];
  /** How far the stretch has got, 0 to 1. */
  at: number;
  says: string;
}
/** You see your roll, and you may still throw it away: a bad one, or anything but a good one when there is nothing left to save the timeout for. */
const LOW = 7, LAST = 10;
interface Toss {
  s: Stretch;
  /** The dice have stopped. */
  lies: boolean;
}
function Match({ seed, squad, rival, onAgain, onNext, onBack }: { seed: string; squad: Squad; rival: Rival; onAgain: () => void; onNext: () => void; onBack: () => void }) {
  const calm = reducedMotion();
  const [g, setG] = useState<CoachGame>(() => newGame({ seed, you: squad.men, him: rival.men, mind: rival.mind }));
  const [live, setLive] = useState<Live | null>(null), [pick, setPick] = useState<number | null>(null), [toss, setToss] = useState<Toss | null>(null), [on, setOn] = useState(g.board.his.on), [turned, setTurned] = useState<number[]>([]), [over, setOver] = useState<'horn' | 'end' | null>(null), [muted, setMuted] = useState(soundMuted);
  // the men with what they have left; the floor and the end know them as they came
  const { you, him } = teamsAt(g.setup, live?.s.legs ?? g.legs) as unknown as Record<'you' | 'him', CardMan[]>, legs = live?.s.legs ?? g.legs;
  const answer = useRef<((again: boolean) => void) | null>(null), box = useRef<HTMLDivElement>(null), stage = useRef<Stage | null>(null), hall = useRef<ReturnType<typeof createPlayer> | null>(null);
  const alive = useRef(true), hurry = useRef<(() => void) | null>(null), wait = useRef<{ at: number; done: () => void } | null>(null), kept = useRef(false);

  useEffect(() => {
    alive.current = true;
    const s = createStage({
      root: box.current!,
      cast: shirts(squad.men, rival.men),
      faces: { plain: headshotUrl(squad.men[1].full) ?? undefined },
      colours: { a: CREAM, b: rival.bg },
      calm,
      onPlay: (p) => hall.current?.onPlay(p),
      onStep: (t0, t) => {
        hall.current?.onStep(t0, t);
        const w = wait.current;
        if (w && t >= w.at) {
          wait.current = null;
          w.done();
        }
      },
      onDone: () => {
        wait.current?.done();
        wait.current = null;
      },
    });
    const h = createPlayer(s.lab, 'a', 0);
    stage.current = s;
    hall.current = h;
    h.run(true);
    h.intro();
    const off = onSoundMuted(() => setMuted(soundMuted()));
    return () => {
      alive.current = false;
      off();
      h.destroy();
      s.destroy();
      stage.current = null;
      hall.current = null;
    };
    // the two teams never change for a mounted game
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** On by itself, or at once with a tap. */
  const pause = (ms: number) =>
    new Promise<void>((done) => {
      const go = () => {
        window.clearTimeout(t);
        hurry.current = null;
        done();
      };
      const t = window.setTimeout(go, ms);
      hurry.current = go;
    });
  const draw = (q: PlaySpec, grow: boolean, at?: number) =>
    new Promise<void>((done) => {
      const s = stage.current;
      if (!s) return;
      s.play(q, { from: 0, to: 0, grow });
      wait.current = { at: at ?? (s.state.play?.hit ?? 1) + 0.2, done };
    });
  /** One ball of the stretch: the man they go to against the man in front of him, and it goes the way the die says. */
  const ball = async (s: Stretch, side: 0 | 1) => {
    const end = side ? s.board.his : s.board.yours, m = end.go;
    if (m === null) return;
    const t = teamsAt(g.setup, s.legs), [a, b] = side ? [t.him, t.you] : [t.you, t.him], p = pairOf(end, a, b, m), n = s.rolls[side].kept, good = n === 20 || (n > 1 && n + (p.off - p.def) * 0.24 > 10);
    setLive((l) => l && { ...l, says: `${a[m].name} against ${p.state === 'open' ? 'nobody' : p.state === 'double' ? 'two' : b[end.on[m]].name}` });
    const f = finishOf({ side, scorer: m, on: end.on, good }, squad.men, rival.men);
    hurry.current = () => stage.current?.skip();
    await draw({ ...f.set, wait: 5, men: shirts(squad.men, rival.men) }, false, LINE_UP);
    await draw(f.end, true);
    hurry.current = null;
    if (alive.current) hall.current?.react(good === (side === 0) ? 'a' : 'b', 0.6);
  };
  const go = async (m: Move) => {
    const i = g.played.length, first: 0 | 1 = m.kind === 'go' ? 0 : 1;
    let next = play(g, m), s = next.played[i];
    buzz(12);
    setPick(null);
    if (g.again && s.rolls[0].kept <= (i < MINUTES.length - 1 ? LOW : LAST)) {
      setToss({ s, lies: false });
      await pause(calm ? 50 : TUMBLE + 150);
      if (!alive.current) return;
      setToss({ s, lies: true });
      const again = await new Promise<boolean>((done) => (answer.current = done));
      if (!alive.current) return;
      setToss(null);
      kept.current = !again;
      if (again) [next, s] = [play(g, m, true), play(g, m, true).played[i]];
    } else kept.current = false;
    setLive({ s, from: scoreOf(g), at: 0, says: '' });
    stage.current?.run(true);
    stage.current?.speed(FAST);
    // the clock runs with the two balls, and waits for them at half time and at the end
    let at = 0, cap = 0.5;
    const clock = window.setInterval(() => {
      at = Math.min(cap - 0.02, at + 60 / (2 * BALL));
      setLive((l) => l && { ...l, at });
    }, 60);
    await ball(s, first);
    [at, cap] = [0.5, 1];
    if (alive.current) await ball(s, first ? 0 : 1);
    window.clearInterval(clock);
    if (!alive.current) return;
    setLive((l) => l && { ...l, at: 1 });
    if (next.over || minutesOf(i) !== 7) hall.current?.horn(next.over, next.over && s.score[0] > s.score[1]);
    if (next.over) {
      setG(next);
      setOver('horn');
      await pause(2400);
      if (!alive.current) return;
      stage.current?.run(false);
      window.scrollTo(0, 0);
      setOver('end');
      return;
    }
    await pause(calm ? 100 : 350);
    if (!alive.current) return;
    stage.current?.run(false);
    setG(next);
    setOn(next.board.his.on);
    setTurned([]);
    setLive(null);
  };
  /** Two of your men change places while it costs nothing. */
  const change = (n: number) => {
    buzz(8);
    if (pick === null || pick === n) return setPick(pick === n ? null : n);
    setOn(on.map((x, k) => (k === n ? on[pick] : k === pick ? on[n] : x)));
    setTurned([n, pick]);
    setPick(null);
  };
  const ready = () => {
    buzz(12);
    setG(matchups(g, on));
    setTurned([]);
    setPick(null);
  };

  const style = { '--c': rival.bg, '--k': rival.fg } as CSSProperties, i = g.played.length - (over ? 1 : 0), now = scoreOf(g), last = g.played[g.played.length - 1], answered = g.his[g.his.length - 1];
  const [a, b] = live ? ([0, 1] as const).map((k) => Math.round(live.from[k] + (live.s.score[k] - live.from[k]) * live.at)) : now;
  const board = (live ?? toss)?.s.board ?? (g.free ? { ...g.board, his: { on, go: null, double: null } } : g.board), left = Math.ceil(minutesOf(live ? g.played.length - (over ? 1 : 0) : i) * 60 * (1 - (live?.at ?? 0))) + (i === 3 ? 300 : 0);
  // what is new on the table since the last stretch: his answer
  const fresh = (k: 'yours' | 'his') => {
    if (k === 'his' && g.free) return new Set(turned);
    const out = new Set<number>(), was = last && !live ? last.board[k] : board[k], is = board[k];
    is.on.forEach((x, n) => (x !== was.on[n] || pairOf(is, k === 'yours' ? you : him, k === 'yours' ? him : you, n).state !== pairOf(was, k === 'yours' ? you : him, k === 'yours' ? him : you, n).state) && out.add(n));
    if (is.go !== was.go && is.go !== null) out.add(is.go);
    return out;
  };
  const busy = Boolean(live || toss), half = !busy && g.played.length === HALF, target = board.his.go;
  // new matchups first, then the man he goes at
  const words = g.free || target === null ? null : last && answered && !half ? answerWords(answered, last.board.yours, you, him, g) : answerWords({ kind: 'go', man: target }, board.yours, you, him, g);
  return (
    <>
      {over === 'end' && <End g={g} squad={squad} rival={rival} onAgain={onAgain} onNext={onNext} onBack={onBack} />}
      <main className="cn-game" style={style} hidden={over === 'end'} onClick={() => hurry.current?.()}>
        <div className="cn-bug" aria-label={`You ${a}, ${rival.name} ${b}`}>
          <span>You</span>
          <b>{a}</b>
          <i className={cx(i >= 4 && 'hot')}>
            {over ? 'Final' : i > 4 ? 'OT' : `Q${Math.min(4, i + 1)}`}
            {!over && <small>{`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}</small>}
          </i>
          <b className="him">{b}</b>
          <span className="him">{rival.name.replace(/^The /, '')}</span>
        </div>
        <ol className="cn-road" aria-label="The game so far">
          {Array.from({ length: Math.max(MINUTES.length, i + 1) }, (_, n) => {
            const s = g.played[n], was = g.played[n - 1]?.score ?? [0, 0], d = s ? s.score[0] - was[0] - s.score[1] + was[1] : 0;
            return (
              <li key={n} className={cx(s ? (d > 0 ? 'up' : d < 0 && 'dn') : n === i && 'now')}>
                {short(n)} {s && <b>{signed(d)}</b>}
              </li>
            );
          })}
        </ol>
        <section>
          <h3>
            His ball <small>{g.free ? 'tap two to swap who guards them' : g.played.length ? 'tap one to switch or help' : ''}</small>
          </h3>
          <Pairs mine={false} end={board.his} you={you} him={him} legs={legs} on={pick} fresh={fresh('his')} disabled={busy || (!g.free && !g.played.length)} onPick={g.free ? change : (n) => (buzz(8), setPick(pick === n ? null : n))} />
        </section>
        <div className="cn-mid">
          <div className={cx('cn-court', live && 'on')} aria-hidden={!live}>
            <div ref={box} className="cn-floor" />
          </div>
          {live && !over && live.says && (
            <p className="cn-says" key={live.says}>
              {live.says}
            </p>
          )}
          {(live ?? toss) && <Dice key={`${g.played.length + (over ? 0 : 1)}${live?.s.first ? 'again' : ''}`} rolls={(live ?? toss)!.s.rolls} open={pairOf(board.yours, you, him, board.yours.go!).state === 'open'} calm={calm || kept.current} old={live?.s.first} />}
          {toss?.lies && (
            <div className="cn-toss">
              <h2>You rolled {toss.s.rolls[0].kept}</h2>
              <p>One timeout a game, and it buys another roll. Now?</p>
              <span>
                <button type="button" className="btn go" onClick={(e) => (e.stopPropagation(), buzz(12), answer.current?.(true))}>
                  Roll again
                </button>
                <button type="button" className="btn line" onClick={(e) => (e.stopPropagation(), answer.current?.(false))}>
                  Play on
                </button>
              </span>
            </div>
          )}
          {over === 'horn' && <p className={cx('cn-call', now[0] < now[1] && 'dn')}>{now[0] > now[1] ? 'You win' : `${rival.name} wins`}</p>}
          {!busy && !g.free && pick !== null && <Swap key={pick} g={g} man={pick} you={you} him={him} onMove={go} onClose={() => setPick(null)} />}
          {!busy && (g.free || pick === null) && (
            <div className="cn-ask" key={`${i}${g.free}`}>
              {last && (!half || g.free) && (
                <p className="cn-sum">
                  <span className="up">
                    {you[best(last.you)].name} {Math.max(...last.you)}
                  </span>
                  <span className="dn">
                    {him[best(last.him)].name} {Math.max(...last.him)}
                  </span>
                  {label(i - 1)}, dice {last.rolls[0].kept}–{last.rolls[1].kept}
                </p>
              )}
              {g.free ? (
                <>
                  <h2>{half ? 'Half time' : 'Who guards whom?'}</h2>
                  <p>{half ? 'Everybody is fresh, and he has new matchups. Set yours again, then he picks who he goes at.' : 'Set your five matchups. When you are ready, he picks who he goes at.'}</p>
                  <button type="button" className="btn go" onClick={(e) => (e.stopPropagation(), ready())}>
                    Ready
                  </button>
                </>
              ) : (
                <>
                  <h2>{words?.[0]}</h2>
                  <p>{words?.[1]}</p>
                  <p className="cn-your">
                    {!last
                      ? 'And you? Tap one of your men below. Every second ball goes through him.'
                      : i === 4
                        ? 'Last five minutes. Seven of ten balls go through your man, and through his.'
                        : 'Your move: go at somebody, switch a defender or send help.'}
                  </p>
                </>
              )}
            </div>
          )}
          <button
            type="button"
            className="cn-mute"
            aria-label={muted ? 'Sound on' : 'Sound off'}
            onClick={(e) => {
              e.stopPropagation();
              setSoundMuted(!muted);
            }}
          >
            <Speaker off={muted} />
          </button>
        </div>
        <section>
          <h3>
            Your ball <small>{g.free ? '' : 'tap one to go at his man'}</small>
          </h3>
          <Pairs mine end={board.yours} you={you} him={him} legs={legs} on={null} fresh={fresh('yours')} disabled={busy || g.free} onPick={(man) => void go({ kind: 'go', man })} />
        </section>
      </main>
    </>
  );
}

/** Who else could guard him, and who would then get the man he leaves; or, if he has the ball, who could help, and who would be open then. */
function Swap({ g, man, you, him, onMove, onClose }: { g: CoachGame; man: number; you: CardMan[]; him: CardMan[]; onMove: (m: Move) => void; onClose: () => void }) {
  const end = g.board.his, now = end.on[man], ball = end.go === man, helper = end.double?.man === man ? end.double.from : -1;
  const [help, setHelp] = useState(false);
  return (
    <div className="cn-swap">
      <h2>
        {ball ? (
          <span className="cn-tabs" role="radiogroup" aria-label={`How to guard ${him[man].name}`}>
            {['Switch', 'Help'].map((t, k) => (
              <button key={t} type="button" role="radio" aria-checked={help === Boolean(k)} className={cx(help === Boolean(k) && 'on')} onClick={(e) => (e.stopPropagation(), buzz(8), setHelp(Boolean(k)))}>
                {t}
              </button>
            ))}
          </span>
        ) : (
          `Who takes ${him[man].name}?`
        )}
        <button type="button" onClick={(e) => (e.stopPropagation(), onClose())}>
          Back
        </button>
      </h2>
      <div>
        {you.map((m, by) => {
          const left = end.on.indexOf(by), same = by === now, back = help && by === helper;
          const n = (help ? Math.max(guardNumber(him[man], you[now]).def, guardNumber(him[man], m).def) : guardNumber(him[man], m).def) - him[man].off;
          const then = (help ? openNumber(him[left], m) : guardNumber(him[left], you[now]).def) - him[left].off;
          const says = back ? 'back to his man' : same ? 'has him now' : null;
          return (
            <button
              key={m.id}
              type="button"
              disabled={same}
              aria-label={says ? `${m.full}, ${says}` : help ? `${m.full} helps on ${him[man].name}, ${signed(n)}; ${him[left].name} is open, ${signed(then)}` : `${m.full} takes ${him[man].name}, ${signed(n)}; ${you[now].name} takes ${him[left].name}, ${signed(then)}`}
              onClick={(e) => (e.stopPropagation(), onMove(back ? { kind: 'home' } : help ? { kind: 'double', man, from: by } : { kind: 'guard', man, by }))}
            >
              <span className="cn-top">
                <Face m={m} />
                {help && <Marks m={m} only={['rim']} />}
              </span>
              <Name m={m} />
              <em className={cx(n > 0 ? 'up' : n < 0 && 'dn')}>{signed(n)}</em>
              <small>
                {says ?? (
                  <>
                    {help ? `${him[left].name} open` : `${you[now].name} on ${him[left].name}`} <b className={cx(then > 0 ? 'up' : then < 0 && 'dn')}>{signed(then)}</b>
                  </>
                )}
              </small>
            </button>
          );
        })}
      </div>
    </div>
  );
}
const shirts = (you: CardMan[], him: CardMan[]) =>
  Object.fromEntries(
    [...you.map((m, i) => [YOURS[i], m] as const), ...him.map((m, i) => [HIS[i], m] as const)].map(([k, m]) => [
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

/* ------------------------------ after the game ------------------------------ */
/** The move that cost you most, and what was there instead; or the dice, if they were all there was to it. */
function lesson(g: CoachGame, you: CardMan[], him: CardMan[]): string {
  const fair = Math.round(g.played.reduce((t, s) => t + edge(teamsAt(g.setup, s.legs), s.board, s.minutes), 0));
  if (fair > 0) return `The dice. With ordinary rolls the same moves win it by about ${fair}.`;
  // nothing wrong with any one move: then it is the man who hurt you all night
  const his = total(g, 'him'), top = best(his), who = you.map((_, k) => g.played.reduce((t, s) => t + (s.board.his.on[top] === k ? s.him[top] : 0), 0));
  let worst = { cost: 1.5, text: who[best(who)] === his[top] ? `${him[top].name} had ${his[top]}, all on ${you[best(who)].name}. Nobody ever took him off.` : `${him[top].name} had ${his[top]}, ${who[best(who)]} of them on ${you[best(who)].name}.` };
  g.played.forEach((s, i) => {
    const board = s.before, t = teamsAt(g.setup, s.legs), worth = (m: Move) => edge(t, after(board, 0, m), s.minutes), all = moves(board), there = all.reduce((x, m) => (worth(m) > worth(x) ? m : x)), cost = worth(there) - worth(s.move);
    if (cost > worst.cost) worst = { cost, text: `${label(i)}: ${moveWords(there, after(board, 0, there), true, you, him)} was there. You played ${moveWords(s.move, s.board, true, you, him)}, and that cost about ${Math.round(cost)} points.` };
  });
  return worst.text;
}
const total = (g: CoachGame, k: 'you' | 'him') => [0, 1, 2, 3, 4].map((i) => g.played.reduce((t, s) => t + s[k][i], 0));
function End({ g, squad, rival, onAgain, onNext, onBack }: { g: CoachGame; squad: Squad; rival: Rival; onAgain: () => void; onNext: () => void; onBack: () => void }) {
  const [a, b] = scoreOf(g), won = a > b, you = squad.men, him = rival.men;
  const where = useMemo(() => (won ? null : lesson(g, you, him)), [won, g, you, him]);
  return (
    <main className="cn-end">
      <section className={cx('rn-end', won && 'all')}>
        <b>{won ? 'W' : 'L'}</b>
        <div>
          <small>
            {squad.name} against the {rival.team}
          </small>
          <h2>{won ? `You beat ${rival.name}` : `${rival.name} wins`}</h2>
          <p>
            {a}–{b}
          </p>
        </div>
      </section>
      <div className="cn-end-b">
        <button type="button" className="btn go" onClick={won ? onNext : onAgain}>
          {won ? 'Next rival' : 'Play him again'}
        </button>
        <button type="button" className="btn line" onClick={onBack}>
          Change the five
        </button>
      </div>
      {where && (
        <section>
          <H3 tone="red">Where it went</H3>
          <p className="cn-lesson">{where}</p>
        </section>
      )}
      <section>
        <H3>Move by move</H3>
        <ol className="cn-log">
          {g.played.map((s, i) => {
            const was = g.played[i - 1]?.score ?? [0, 0], d = s.score[0] - was[0] - s.score[1] + was[1];
            return (
              <li key={i} className={d > 0 ? 'up' : d < 0 ? 'dn' : ''}>
                <small>
                  {short(i)}
                  <i>
                    {s.first && <s>{s.first}</s>} {s.rolls[0].kept}–{s.rolls[1].kept}
                  </i>
                </small>
                <span>{moveWords(s.move, s.board, true, you, him)}</span>
                <em>{signed(d)}</em>
                {g.his[i] && <span className="his">{moveWords(g.his[i], after(s.board, 1, g.his[i]), false, you, him)}</span>}
              </li>
            );
          })}
        </ol>
      </section>
      <section>
        <H3>Points</H3>
        <div className="cn-pts">
          {([['you', you], ['him', him]] as const).map(([k, men]) => (
            <ul key={k}>
              {total(g, k).map((n, i) => (
                <li key={i}>
                  {men[i].name} <b>{n}</b>
                </li>
              ))}
            </ul>
          ))}
        </div>
      </section>
    </main>
  );
}
