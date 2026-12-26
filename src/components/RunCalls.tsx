import type { CSSProperties, ReactNode } from 'react';
import type { PlayerSpan } from '../data/schema';
import { bandInk } from '../night/color';
import { ClockBar, cx } from '../night/frame';
import { leagueColors } from '../night/league';
import { PrimeMini } from '../night/PrimeCard';
import { buzz, H3, shortName } from '../night/ui';
import { legendOf, MACHINE, type RunRival } from '../engine/run';
import type { Night } from '../engine/runNight';
import { DICE, PLAYS, type CallId, type PlayId } from '../engine/runPlays';
import type { RunState } from '../engine/runState';
import { brief, CALL, LOOK, nameOf, noThe, PLAY, playTitle, QUARTER, signed, STANDS, TRUST } from './runWords';

/** The Run between the quarters: the score, what he calls, what you answer, and the last two minutes. */
const colorsOf = (r: RunRival) => (legendOf(r) || r.team === MACHINE ? { bg: '#23262d', fg: '#f3eee1' } : leagueColors(r.team));

/** What is in his book tonight, and which of your plays answer it. */
export function HisBook({ book, run }: { book: CallId[]; run: RunState }) {
  return (
    <section>
      <H3 note="five calls, he makes four">What he brings tonight</H3>
      <table className="rn-book">
        <tbody>
          {[...new Set(book)].map((c) => {
            const answers = run.book.filter((p) => PLAYS[p].strong.includes(c)), n = book.filter((x) => x === c).length;
            return (
              <tr key={c}>
                <td>
                  <b>{CALL[c].name}</b>
                  {n > 1 && <em>{n === 2 ? 'twice' : `${n} times`}</em>}
                </td>
                <td className={answers.length ? undefined : 'none'}>{answers.length ? answers.map((p) => PLAY[p].name).join(', ') : 'Nothing in your book beats it'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

/** The bar of a night (2026-12-26): what to decide, the score, the button, and under them what your last call did. */
export function NightBar({ night, rival, eb, title, action }: { night: Night; rival: RunRival; eb: string; title: string; action: ReactNode }) {
  const last = night.called[night.called.length - 1], won = last ? last.score[0] - last.score[1] : 0;
  return (
    <ClockBar
      stick
      eb={eb}
      title={title}
      capsK={`You · ${noThe(nameOf(rival))}`}
      caps={
        <strong>
          {night.score[0]}
          <i>–{night.score[1]}</i>
        </strong>
      }
      action={action}
    >
      {last && (
        <>
          <b className={won > 0 ? 'up' : won < 0 ? 'dn' : 'w'}>
            {last.score[0]}–{last.score[1]}
          </b>{' '}
          {playTitle(last.mine)} against {CALL[last.his.id].name.toLowerCase()}, {last.net ? `${signed(last.net)}${last.all ? ' all in' : ''}` : 'even'}.{last.dice !== undefined && (last.dice ? ' The trick worked.' : ' Nobody was fooled.')}
        </>
      )}
    </ClockBar>
  );
}

/** The quarter in front of you: what he may call, what it looks like, and what each of your plays is worth against all of it. */
export function Calls({ night, rival, picked, all, onPick, onAll }: { night: Night; rival: RunRival; picked: PlayId | null; all: boolean; onPick: (p: PlayId) => void; onAll: () => void }) {
  const { maybe, tell } = night, { bg, fg } = colorsOf(rival), before = night.called[night.at - 1], adjusts = maybe.find((m) => m.his.adjusted);
  const plays = [...night.plays].sort((a, b) => Number(Boolean(a.no) || a.used !== undefined) - Number(Boolean(b.no) || b.used !== undefined));
  return (
    <>
      <section className="rn-call" style={{ '--c': bg, '--k': bandInk(bg, fg) } as CSSProperties}>
        <small>What does he call in the {QUARTER[night.at]}?</small>
        <h2>{tell ? `Looks like ${LOOK[tell].name}` : maybe.length === 1 ? `Only ${LOOK[maybe[0].his.id].name} left` : 'He gives nothing away'}</h2>
        <p>
          {tell ? `${LOOK[tell].line} A look like that is right ${TRUST[night.trust]}.` : maybe.length === 1 ? 'Nothing else is left in his book.' : 'All you have is what is left in his book.'}
          {adjusts && ` You hurt him in the first half, so he may send two men at ${brief(adjusts.his.him!)}.`}
        </p>
      </section>
      <section id="rn-pick">
        <H3 note="points in the quarter, if he calls it">Your play</H3>
        <div className="rn-bets" role="radiogroup" aria-label="Your play" style={{ '--n': maybe.length } as CSSProperties}>
          <div className="rn-bets-h">
            {maybe.map((m) => (
              <span key={m.his.id} className={tell === m.his.id ? 'on' : undefined}>
                <b>{CALL[m.his.id].short}</b>
                {Math.round(m.odds * 100)}%
              </span>
            ))}
          </div>
          {plays.map((p) => {
            const spent = p.used !== undefined, no = spent || Boolean(p.no), letters = STANDS[p.id === 'again' && before ? before.mine.id : p.id];
            const why = spent ? `Used in the ${QUARTER[p.used!]}` : p.no === 'house' ? 'Not in this house' : p.no === 'first' ? 'Not yet' : null;
            return (
              <button key={p.id} type="button" role="radio" aria-checked={picked === p.id} disabled={no} className={cx(picked === p.id && 'on')} onClick={() => (buzz(8), onPick(p.id))}>
                <div>
                  <b>{playTitle(p, before && playTitle(before.mine))}</b>
                  <span>
                    {why ?? (letters && p.grades ? (
                      <>
                        {letters[0]} <i>{p.grades[0]}</i> against {letters[1]} <i>{p.grades[1]}</i>
                      </>
                    ) : (
                      PLAY[p.id].line
                    ))}
                  </span>
                </div>
                {!no && p.id === 'dice' && <em className="even wide">{`${signed(DICE.win * (all ? 2 : 1))} or ${signed(-DICE.lose * (all ? 2 : 1))}`}</em>}
                {!no && p.id !== 'dice' && p.vs.map((x, i) => (
                  <em key={maybe[i].his.id} className={x.net > 0 ? 'up' : x.net < 0 ? 'dn' : 'even'}>
                    {signed(x.net * (all ? 2 : 1))}
                  </em>
                ))}
              </button>
            );
          })}
        </div>
        {!night.spent && (
          <button type="button" role="switch" aria-checked={all} className={cx('rn-all', all && 'on')} onClick={() => (buzz(8), onAll())}>
            <b>All in</b>
            <span>Your play counts double in this quarter, for better or worse, and takes twice the energy. Once a game.</span>
          </button>
        )}
      </section>
    </>
  );
}

/** Both calls on the table: yours first, then his, then who got the better of it. */
export function Reveal({ mine, his, verdict, line, tone, rival }: { mine: string; his: string; verdict: string; line: string; tone: 'up' | 'dn' | 'even'; rival: RunRival }) {
  const { bg, fg } = colorsOf(rival);
  return (
    <section className={cx('rn-reveal', tone)} style={{ '--c': bg, '--k': bandInk(bg, fg) } as CSSProperties} role="status">
      <div className="rn-rv">
        <small>You</small>
        <b>{mine}</b>
      </div>
      <div className="rn-rv him">
        <small>{noThe(nameOf(rival))}</small>
        <b>{his}</b>
      </div>
      <p>
        <strong>{verdict}</strong>
        {line}
      </p>
    </section>
  );
}

/** Two minutes left in a close one: who gets the ball. */
export function LastCall({ night, picked, onPick }: { night: Night; picked: string | null; onPick: (id: string) => void }) {
  const d = night.score[0] - night.score[1];
  return (
    <section id="rn-pick">
      <div className="rn-two-left">
        <p>{d === 0 ? 'All square.' : d > 0 ? `You are up ${d}.` : `You are down ${-d}.`} He will send two men at one of your two hottest.</p>
      </div>
      <div className="rn-calls" role="radiogroup" aria-label="Who gets the ball">
        {night.finishers.map((f) => (
          <button key={f.span.id} type="button" role="radio" aria-checked={picked === f.span.id} className={cx(picked === f.span.id && 'on', f.clutch && 'good')} onClick={() => (buzz(8), onPick(f.span.id))}>
            <strong>
              {f.points}
              <small>pts</small>
            </strong>
            <div>
              <b>
                {shortName(f.span.playerName)} <small>{f.span.spanLabel}</small>
              </b>
              <span>
                OFF <i>{f.grades[0]}</i> against DEF <i>{f.grades[1]}</i> · energy {night.legs[f.span.playerName]}
                {f.odds > 0 && <b>Two men on him {Math.round(f.odds * 10)} times in 10</b>}
              </span>
            </div>
            {f.clutch && <em>Clutch</em>}
          </button>
        ))}
      </div>
    </section>
  );
}

/** One of your men: a tap picks him up. Under him his energy, and tonight's points once the game is on. */
export function Man({ span, pos, legs, points, state, tag, strict, onClick }: { span: PlayerSpan; pos: string; legs?: number; points?: ReactNode; state?: 'held' | 'can' | 'no' | null; tag?: string; /** A man who can't be picked here doesn't press. */ strict?: boolean; onClick?: () => void }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag {...(onClick ? { type: 'button' as const, onClick, 'aria-pressed': state === 'held', disabled: strict && state === 'no' } : {})} className={cx('rn-man', state)}>
      <PrimeMini span={span} pos={pos} letters />
      {tag && <em>{tag}</em>}
      {legs !== undefined && (
        <span className={cx('rn-legs', legs < 25 ? 'empty' : legs < 50 && 'low')} title={`Energy ${legs}`}>
          <i style={{ width: `${legs}%` }} />
          <b>{points ?? legs}</b>
        </span>
      )}
    </Tag>
  );
}
