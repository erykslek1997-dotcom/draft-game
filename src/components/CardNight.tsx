import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { onSoundMuted, setSoundMuted, soundMuted, wakeAudio } from '../audio/context';
import { createPlayer } from '../broadcast/player';
import { createStage, type PlaySpec, type Stage } from '../broadcast/stage';
import type { CardCast, CardMan } from '../cards/cast';
import { finishOf, HIS, YOURS } from '../cards/finish';
import { headshotUrl } from '../data/headshots';
import { after, edge, guardNumber, MINUTES, minutesOf, moves, newGame, pairOf, play, scoreOf, type CoachGame, type End as Side, type Move, type Roll, type Stretch } from '../engine/coachDuel';
import { buzz, cx, H3 } from '../night/frame';
import '../night/cards.css';
import { reducedMotion } from '../settings';
import { TeamLogo } from './TeamLogo';

/**
 * Two coaches (2026-12-26, "widzimy jakąś słabość, atakujemy to, przeciwnik robi adjustments"): ten pairs on the table, five moments, one
 * move each. You go at somebody or change who guards somebody, they play it out, then he does the same to you.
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
/* ------------------------------ before the game ------------------------------ */
function Five({ men }: { men: CardMan[] }) {
  return (
    <div className="cn-five">
      {men.map((m) => (
        <span key={m.id} className="cn-mini">
          <Face m={m} />
          <strong>{m.name}</strong>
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
            <b>One move, then they play.</b> Go at one of his men, or change who guards one of them. It stays like that until somebody changes it.
          </li>
          <li>
            <b>Then he moves.</b> Whoever he sends to help leaves somebody behind. Five times a game, 48 minutes.
          </li>
          <li>
            <b>And the dice roll.</b> One for each side. 20 is a hot hand, 1 is ice cold. At an open man you roll two and the better counts, into two men the worse.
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
    default:
      return ['He changes nothing', 'Everything stays as it was.'];
  }
}
/** The same in a few words, for the list at the end. */
function moveWords(m: Move, s: { yours: Side; his: Side }, mine: boolean, you: CardMan[], him: CardMan[]): string {
  const [a, b] = mine ? [you, him] : [him, you];
  if (m.kind === 'go') return `${a[m.man].name} at ${b[(mine ? s.yours : s.his).on[m.man]].name}`;
  if (m.kind === 'guard') return `${a[m.by].name} on ${b[m.man].name}`;
  return m.kind === 'double' ? `Two on ${b[m.man].name}` : 'No change';
}
/** The man who hurt them most in a stretch. */
const best = (l: number[]) => l.reduce((a, _, i) => (l[i] > l[a] ? i : a), 0);

/** One end of the floor, pair by pair: his men on top, yours under them, and between them your number minus his. */
function Pairs({ mine, end, you, him, on, fresh, disabled, onPick }: { mine: boolean; end: Side; you: CardMan[]; him: CardMan[]; on: number | null; fresh: Set<number>; disabled: boolean; onPick: (i: number) => void }) {
  const scorers = mine ? you : him, guards = mine ? him : you;
  return (
    <div className={cx('cn-pairs', mine ? 'mine' : 'his')}>
      {scorers.map((m, i) => {
        const p = pairOf(end, scorers, guards, i), g = guards[end.on[i]], d = end.double, n = mine ? p.off - p.def : p.def - p.off, helps = d?.man === i ? guards[d.from] : null, go = end.go === i;
        const scorer = (
          <span className="cn-who with">
            <Face m={m} />
            <b>{p.off}</b>
            <strong>{m.name}</strong>
          </span>
        );
        const guard = (
          <span className={cx('cn-who', p.state === 'open' && 'gone')}>
            <span className={cx('cn-two', helps && 'both')}>
              <Face m={g} />
              {helps && <Face m={helps} />}
            </span>
            <b>{p.def}</b>
            {p.state === 'open' ? <i>Open</i> : helps ? <i>Two on him</i> : p.size && <i>Too {p.size}</i>}
            <strong>{p.state === 'open' ? 'Nobody' : g.name}</strong>
          </span>
        );
        return (
          <button
            key={`${m.id}${fresh.has(i) ? end.on.join('') + (d ? 'd' : '') : ''}`}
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
function Dice({ rolls, open, calm }: { rolls: [Roll, Roll]; open: boolean; calm: boolean }) {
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
            {lies && words && <small>{words}</small>}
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
function Match({ seed, squad, rival, onAgain, onNext, onBack }: { seed: string; squad: Squad; rival: Rival; onAgain: () => void; onNext: () => void; onBack: () => void }) {
  const calm = reducedMotion();
  const you = squad.men, him = rival.men;
  const [g, setG] = useState<CoachGame>(() => newGame({ seed, you, him, mind: rival.mind }));
  const [live, setLive] = useState<Live | null>(null), [pick, setPick] = useState<number | null>(null), [over, setOver] = useState<'horn' | 'end' | null>(null), [muted, setMuted] = useState(soundMuted);
  const box = useRef<HTMLDivElement>(null), stage = useRef<Stage | null>(null), hall = useRef<ReturnType<typeof createPlayer> | null>(null);
  const alive = useRef(true), hurry = useRef<(() => void) | null>(null), wait = useRef<{ at: number; done: () => void } | null>(null);

  useEffect(() => {
    alive.current = true;
    const s = createStage({
      root: box.current!,
      cast: shirts(you, him),
      faces: { plain: headshotUrl(you[1].full) ?? undefined },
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
    const [a, b] = side ? [him, you] : [you, him], p = pairOf(end, a, b, m), n = s.rolls[side].kept, good = n === 20 || (n > 1 && n + (p.off - p.def) * 0.24 > 10);
    setLive((l) => l && { ...l, says: `${a[m].name} against ${p.state === 'open' ? 'nobody' : p.state === 'double' ? 'two' : b[end.on[m]].name}` });
    const f = finishOf({ side, scorer: m, on: end.on, good }, you, him);
    hurry.current = () => stage.current?.skip();
    await draw({ ...f.set, wait: 5, men: shirts(you, him) }, false, LINE_UP);
    await draw(f.end, true);
    hurry.current = null;
    if (alive.current) hall.current?.react(good === (side === 0) ? 'a' : 'b', 0.6);
  };
  const go = async (m: Move) => {
    const next = play(g, m), i = g.played.length, s = next.played[i], first: 0 | 1 = m.kind === 'guard' ? 1 : 0;
    buzz(12);
    setPick(null);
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
    setLive(null);
  };

  const style = { '--c': rival.bg, '--k': rival.fg } as CSSProperties, i = g.played.length - (over ? 1 : 0), now = scoreOf(g), last = g.played[g.played.length - 1], answered = g.his[g.his.length - 1];
  const [a, b] = live ? ([0, 1] as const).map((k) => Math.round(live.from[k] + (live.s.score[k] - live.from[k]) * live.at)) : now;
  const board = live?.s.board ?? g.board, left = Math.ceil(minutesOf(live ? g.played.length - (over ? 1 : 0) : i) * 60 * (1 - (live?.at ?? 0))) + (i === 3 ? 300 : 0);
  // what is new on the table since the last stretch: his answer
  const fresh = (k: 'yours' | 'his') => {
    const out = new Set<number>(), was = last && !live ? last.board[k] : board[k], is = board[k];
    is.on.forEach((x, n) => (x !== was.on[n] || pairOf(is, k === 'yours' ? you : him, k === 'yours' ? him : you, n).state !== pairOf(was, k === 'yours' ? you : him, k === 'yours' ? him : you, n).state) && out.add(n));
    if (is.go !== was.go && is.go !== null) out.add(is.go);
    return out;
  };
  const busy = Boolean(live), words = last && answered ? answerWords(answered, last.board.yours, you, him, g) : null;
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
            His ball <small>{g.played.length ? 'tap one to change who guards him' : ''}</small>
          </h3>
          <Pairs mine={false} end={board.his} you={you} him={him} on={pick} fresh={fresh('his')} disabled={busy || !g.played.length} onPick={(n) => (buzz(8), setPick(pick === n ? null : n))} />
        </section>
        <div className="cn-mid">
          <div className={cx('cn-court', busy && 'on')} aria-hidden={!busy}>
            <div ref={box} className="cn-floor" />
          </div>
          {live && !over && live.says && (
            <p className="cn-says" key={live.says}>
              {live.says}
            </p>
          )}
          {live && <Dice key={g.played.length + (over ? 0 : 1)} rolls={live.s.rolls} open={live.s.board.yours.go !== null && pairOf(live.s.board.yours, you, him, live.s.board.yours.go).state === 'open'} calm={calm} />}
          {over === 'horn' && <p className={cx('cn-call', now[0] < now[1] && 'dn')}>{now[0] > now[1] ? 'You win' : `${rival.name} wins`}</p>}
          {!busy && pick !== null && <Swap g={g} man={pick} you={you} him={him} onMove={go} onClose={() => setPick(null)} />}
          {!busy && pick === null && (
            <div className="cn-ask" key={i}>
              {words && last ? (
                <>
                  <p className="cn-sum">
                    <span className="up">
                      {you[best(last.you)].name} {Math.max(...last.you)}
                    </span>
                    <span className="dn">
                      {him[best(last.him)].name} {Math.max(...last.him)}
                    </span>
                    {label(i - 1)}, dice {last.rolls[0].kept}–{last.rolls[1].kept}
                  </p>
                  <h2>{words[0]}</h2>
                  <p>{words[1]}</p>
                  <p className="cn-your">{i === 4 ? 'Last five minutes. Seven of ten balls go through your man, and through his.' : 'Your move: go at somebody, or change who guards one of his.'}</p>
                </>
              ) : (
                <>
                  <h2>Who do you go at?</h2>
                  <p>Tap one of your men. Every second ball goes through him, against whoever stands in front of him.</p>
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
            Your ball <small>tap one to go at his man</small>
          </h3>
          <Pairs mine end={board.yours} you={you} him={him} on={null} fresh={fresh('yours')} disabled={busy} onPick={(man) => void go({ kind: 'go', man })} />
        </section>
      </main>
    </>
  );
}

/** Who else could guard him, and who would then get the man he leaves. */
function Swap({ g, man, you, him, onMove, onClose }: { g: CoachGame; man: number; you: CardMan[]; him: CardMan[]; onMove: (m: Move) => void; onClose: () => void }) {
  const on = g.board.his.on, now = on[man];
  return (
    <div className="cn-swap">
      <h2>
        Who takes {him[man].name}?
        <button type="button" onClick={(e) => (e.stopPropagation(), onClose())}>
          Back
        </button>
      </h2>
      <div>
        {you.map((m, by) => {
          const left = on.indexOf(by), n = guardNumber(him[man], m).def - him[man].off, then = guardNumber(him[left], you[now]).def - him[left].off, same = by === now;
          return (
            <button key={m.id} type="button" disabled={same} aria-label={same ? `${m.full} has him now` : `${m.full} takes ${him[man].name}, ${signed(n)}; ${you[now].name} takes ${him[left].name}, ${signed(then)}`} onClick={(e) => (e.stopPropagation(), onMove({ kind: 'guard', man, by }))}>
              <Face m={m} />
              <strong>{m.name}</strong>
              <em className={cx(n > 0 ? 'up' : n < 0 && 'dn')}>{signed(n)}</em>
              <small>
                {same ? (
                  'has him now'
                ) : (
                  <>
                    {you[now].name} on {him[left].name} <b className={cx(then > 0 ? 'up' : then < 0 && 'dn')}>{signed(then)}</b>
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
  const fair = Math.round(g.played.reduce((t, s) => t + edge(g.setup, s.board, s.minutes), 0));
  if (fair > 0) return `The dice. With ordinary rolls the same moves win it by about ${fair}.`;
  // nothing wrong with any one move: then it is the man who hurt you all night
  const his = total(g, 'him'), top = best(his), who = you.map((_, k) => g.played.reduce((t, s) => t + (s.board.his.on[top] === k ? s.him[top] : 0), 0));
  let worst = { cost: 1.5, text: who[best(who)] === his[top] ? `${him[top].name} had ${his[top]}, all on ${you[best(who)].name}. Nobody ever took him off.` : `${him[top].name} had ${his[top]}, ${who[best(who)]} of them on ${you[best(who)].name}.` }, board = newGame(g.setup).board;
  g.played.forEach((s, i) => {
    const worth = (m: Move) => edge(g.setup, after(board, 0, m), s.minutes), all = moves(board), there = all.reduce((x, m) => (worth(m) > worth(x) ? m : x)), cost = worth(there) - worth(s.move);
    if (cost > worst.cost) worst = { cost, text: `${label(i)}: ${moveWords(there, after(board, 0, there), true, you, him)} was there. You played ${moveWords(s.move, s.board, true, you, him)}, and that cost about ${Math.round(cost)} points.` };
    if (g.his[i]) board = after(s.board, 1, g.his[i]);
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
                    {s.rolls[0].kept}–{s.rolls[1].kept}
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
