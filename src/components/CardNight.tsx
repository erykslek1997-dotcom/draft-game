import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { onSoundMuted, setSoundMuted, soundMuted, wakeAudio } from '../audio/context';
import { createPlayer } from '../broadcast/player';
import { createStage, type PlaySpec, type Stage } from '../broadcast/stage';
import type { CardCast, CardMan } from '../cards/cast';
import { finishOf, HIS, YOURS } from '../cards/finish';
import { headshotUrl } from '../data/headshots';
import { answer, answers, hisLeft, hisNumber, newDuel, ROUNDS, score, TO_WIN, winner, yourNumber, yoursLeft, type Duel, type DuelRound } from '../engine/fiveDuel';
import { buzz, cx, H3 } from '../night/frame';
import '../night/cards.css';
import { reducedMotion } from '../settings';
import { TeamLogo } from './TeamLogo';

/**
 * Five men, five rounds (2026-12-26, after "mało intuicyjna i trwa zbyt długo"): the players themselves are the cards. He sends a
 * man out, you answer with one of yours, the higher number takes it. One tap a round, and only the last one goes to the floor.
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
/** A man as a card: the number that counts now, and the other one under it. `scores`: he is the one with the ball. */
function Front({ m, scores }: { m: CardMan; scores: boolean }) {
  return (
    <>
      <b>{scores ? m.off : m.def}</b>
      <Face m={m} />
      <strong>{m.name}</strong>
      <small>{years(m.season)}</small>
      <em>{scores ? `Def ${m.def}` : `Off ${m.off}`}</em>
    </>
  );
}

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
        <p>He sends out a man. Which of yours do you send?</p>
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
            <b>The higher number wins.</b> On his ball your defense against his offense, on your ball the other way round.
          </li>
          <li>
            <b>Everybody plays once.</b> First to three. A tie is yours.
          </li>
          <li>
            <b>Look who he has left.</b> Spend Leonard now, and somebody else has to stop the next one.
          </li>
        </ol>
      </section>
    </main>
  );
}

/* ------------------------------ the game ------------------------------ */
const COUNT = ['Nobody', 'One', 'Two', 'Three', 'Four', 'Five'];
/** The one line that says what your hand is good for now. */
function hint(d: Duel, you: CardMan[], him: CardMan[]): string {
  const hisBall = d.balls[d.rounds.length], n = hisNumber(him[d.out!], hisBall), left = yoursLeft(d), win = left.filter((i) => yourNumber(you[i], hisBall) >= n);
  if (left.length === 1) return `${you[left[0]].name} is all you have left.`;
  if (!win.length) return `Nobody beats his ${n}. Who can you give up?`;
  if (win.length === 1) return `Only ${you[win[0]].name} beats his ${n}. Now, or save him?`;
  return `${win.length === left.length ? 'All' : COUNT[win.length]} of yours beat his ${n}. Who can you spare?`;
}
const verdict = (r: DuelRound) => (r.hisBall ? (r.won ? 'Stop!' : 'He scores') : r.won ? 'Bucket!' : 'Stopped');
/** Before the two cards tell, how long they lie there, and what the men on the floor get to line up. */
const MEET = 620, LIE = 1250, LINE_UP = 0.7;

function Match({ seed, squad, rival, onAgain, onNext, onBack }: { seed: string; squad: Squad; rival: Rival; onAgain: () => void; onNext: () => void; onBack: () => void }) {
  const calm = reducedMotion();
  const you = squad.men, him = rival.men;
  const [d, setD] = useState<Duel>(() => newDuel({ seed, you, him, mind: rival.mind }));
  const [lie, setLie] = useState<{ r: DuelRound; from?: DOMRect } | null>(null), [told, setTold] = useState(false), [floor, setFloor] = useState(false), [over, setOver] = useState(false), [muted, setMuted] = useState(soundMuted);
  const box = useRef<HTMLDivElement>(null), stage = useRef<Stage | null>(null), hall = useRef<ReturnType<typeof createPlayer> | null>(null);
  const alive = useRef(true), hurry = useRef<(() => void) | null>(null), wait = useRef<{ at: number; done: () => void } | null>(null);

  // the hall is there from the start, the floor only for the last round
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
  const play = (q: PlaySpec, grow: boolean, at?: number) =>
    new Promise<void>((done) => {
      const s = stage.current;
      if (!s) return;
      s.play(q, { from: 0, to: 0, grow });
      wait.current = { at: at ?? (s.state.play?.hit ?? 1) + 0.02, done };
    });
  /** The last round is played out: the man with the ball against the man in front of him. */
  const playOut = async (r: DuelRound) => {
    const s = stage.current;
    if (!s) return;
    const f = finishOf({ side: r.hisBall ? 1 : 0, scorer: r.hisBall ? r.him : r.you, stopper: r.hisBall ? r.you : r.him, good: r.hisBall !== r.won }, you, him);
    setFloor(true);
    s.run(true);
    hurry.current = () => s.skip();
    await play({ ...f.set, wait: 5, men: shirts(you, him) }, false, LINE_UP);
    await play(f.end, true);
    hurry.current = null;
  };
  const send = async (i: number, from: DOMRect) => {
    const next = answer(d, i), r = next.rounds[next.rounds.length - 1], last = next.out === null;
    buzz(12);
    setTold(false);
    setLie({ r, from });
    await pause(calm ? 200 : MEET);
    if (!alive.current) return;
    if (last) await playOut(r);
    if (!alive.current) return;
    setTold(true);
    setD(next);
    hall.current?.react(r.won ? 'a' : 'b', last ? 1 : 0.7);
    if (last) hall.current?.horn(true, winner(next) === 0);
    buzz(r.won ? [30, 40, 60] : 30);
    await pause(last ? 2200 : LIE);
    if (!alive.current) return;
    if (last) {
      stage.current?.run(false);
      window.scrollTo(0, 0);
      setOver(true);
    } else setLie(null);
  };

  const style = { '--c': rival.bg, '--k': rival.fg } as CSSProperties, [a, b] = score(d);
  const done = d.rounds.length, round = lie ? done - (told ? 1 : 0) : done, hisBall = d.balls[Math.min(round, ROUNDS - 1)], out = lie ? lie.r.him : d.out;
  const point = a === TO_WIN - 1 || b === TO_WIN - 1, yours = yoursLeft(d).filter((i) => i !== lie?.r.you), his = hisLeft(d);
  return (
    <>
      {over && <End d={d} squad={squad} rival={rival} onAgain={onAgain} onNext={onNext} onBack={onBack} />}
      <main className="cn-game" style={style} hidden={over} onClick={() => hurry.current?.()}>
        <div className="cn-bug" role="status" aria-label={`You ${a}, ${rival.name} ${b}`}>
          <span>You</span>
          <b key={`a${a}`}>{a}</b>
          <i className={cx(point && 'hot')}>{a === TO_WIN || b === TO_WIN ? 'Final' : point ? 'Game point' : `First to ${TO_WIN}`}</i>
          <b key={`b${b}`} className="him">
            {b}
          </b>
          <span className="him">{rival.name.replace(/^The /, '')}</span>
        </div>
        <ol className="cn-road" aria-label="The five rounds">
          {d.balls.map((ball, i) => (
            <li key={i} className={cx(d.rounds[i] ? (d.rounds[i].won ? 'up' : 'dn') : i === round && !over && 'now')}>
              {ball ? 'Defend' : 'Score'}
            </li>
          ))}
        </ol>
        <ul className="cn-his" aria-label="His five">
          {him.map((m, i) => (
            <li key={m.id} className={cx(i === out ? 'now' : !his.includes(i) && 'gone')}>
              <Face m={m} />
              <Both m={m} />
            </li>
          ))}
        </ul>
        <div className="cn-mid">
          <div className={cx('cn-court', floor && 'on')} aria-hidden={!floor}>
            <div ref={box} className="cn-floor" />
          </div>
          {floor && told && <p className={cx('cn-call', a < b && 'dn')}>{a > b ? 'You win' : `${rival.name} wins`}</p>}
          {!floor && lie && <Clash r={lie.r} from={lie.from} told={told} you={you[lie.r.you]} him={him[lie.r.him]} calm={calm} />}
          {!floor && !lie && d.out !== null && (
            <div className="cn-ask" key={done}>
              <div className="cn-man him">
                <Front m={him[d.out]} scores={hisBall} />
              </div>
              <div>
                <small>{hisBall ? 'His ball' : 'Your ball'}</small>
                <h2 className={cx(him[d.out].name.length > 10 && 'long')}>{hisBall ? `Who stops ${him[d.out].name}?` : `Who scores on ${him[d.out].name}?`}</h2>
                <p>{hint(d, you, him)}</p>
              </div>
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
        <div className="cn-hand" aria-label="Your men">
          {yours.map((i) => {
            const m = you[i], n = yourNumber(m, hisBall), wins = out !== null && n >= hisNumber(him[out], hisBall);
            return (
              <button
                key={m.id}
                type="button"
                disabled={Boolean(lie)}
                className={cx('cn-man', !lie && (wins ? 'wins' : 'short'))}
                aria-label={`${m.full}, ${hisBall ? 'defense' : 'offense'} ${n}, ${wins ? 'enough' : 'not enough'}`}
                onClick={(e) => {
                  e.stopPropagation();
                  void send(i, e.currentTarget.getBoundingClientRect());
                }}
              >
                <Front m={m} scores={!hisBall} />
              </button>
            );
          })}
        </div>
      </main>
    </>
  );
}

/** The two cards: yours comes up from the hand, and the smaller number loses its light. */
function Clash({ r, from, told, you, him, calm }: { r: DuelRound; from?: DOMRect; told: boolean; you: CardMan; him: CardMan; calm: boolean }) {
  const mine = useRef<HTMLDivElement>(null), [n, m] = r.numbers;
  useLayoutEffect(() => {
    const el = mine.current;
    if (!el || !from || calm) return;
    const to = el.getBoundingClientRect();
    el.animate?.(
      [
        { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width})`, transformOrigin: '0 0' },
        { transform: 'none', transformOrigin: '0 0' },
      ],
      { duration: 380, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' },
    );
    // once, when the card comes down
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className={cx('cn-clash', told && (r.won ? 'up' : 'dn'))}>
      <div className="cn-man him">
        <Front m={him} scores={r.hisBall} />
      </div>
      <p>
        <b>{told ? verdict(r) : 'vs'}</b>
        {told && <small>{n === m ? 'A tie is yours' : `by ${Math.abs(n - m)}`}</small>}
      </p>
      <div className="cn-man you" ref={mine}>
        <Front m={you} scores={!r.hisBall} />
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
/** The round that cost you most, if you could have done better in one. */
function lesson(d: Duel, you: CardMan[], him: CardMan[]): string {
  let worst = { drop: 0.12, text: 'You could not have played it better. He had the men tonight.' }, at = newDuel(d.setup);
  d.rounds.forEach((r, i) => {
    const all = answers(at), best = all[0], took = all.find((x) => x.you === r.you)!, drop = best.chance - took.chance;
    if (drop > worst.drop) {
      const b = you[best.you].name, t = you[r.you].name, h = him[r.him].name;
      const text = !best.wins ? `Nobody you could spare beats ${h}. ${b} was the man to give up, not ${t}.` : took.wins ? `${b} was enough for ${h}. You spent ${t}.` : `${b} beats ${h}. You sent ${t}.`;
      worst = { drop, text: `Round ${i + 1}. ${text}` };
    }
    at = answer(at, r.you);
  });
  return worst.text;
}
function End({ d, squad, rival, onAgain, onNext, onBack }: { d: Duel; squad: Squad; rival: Rival; onAgain: () => void; onNext: () => void; onBack: () => void }) {
  const won = winner(d) === 0, [a, b] = score(d), you = squad.men, him = rival.men;
  const where = useMemo(() => (won ? null : lesson(d, you, him)), [won, d, you, him]);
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
        <H3>Round by round</H3>
        <ol className="cn-log">
          {d.rounds.map((r, i) => (
            <li key={i} className={r.won ? 'up' : 'dn'}>
              <small>{r.hisBall ? 'Defend' : 'Score'}</small>
              <span>
                {you[r.you].name} <b>{r.numbers[0]}</b>
              </span>
              <span>
                <b>{r.numbers[1]}</b> {him[r.him].name}
              </span>
              <em>{r.won ? 'Yours' : 'His'}</em>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
