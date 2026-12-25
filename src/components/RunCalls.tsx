import type { CSSProperties, ReactNode } from 'react';
import type { PlayerSpan } from '../data/schema';
import { bandInk } from '../night/color';
import { cx } from '../night/frame';
import { leagueColors } from '../night/league';
import { PrimeMini } from '../night/PrimeCard';
import { buzz, H3, shortName } from '../night/ui';
import { legendOf, MACHINE, type RunRival } from '../engine/run';
import type { Night } from '../engine/runNight';
import { COUNTER, PLAYS, type CallId, type PlayId } from '../engine/runPlays';
import type { RunState } from '../engine/runState';
import { CALL, callTitle, nameOf, noThe, PLAY, playTitle, QUARTER, signed, STANDS } from './runWords';

/** The Run between the quarters: the score, what he calls, what you answer, and the last two minutes. */
const colorsOf = (r: RunRival) => (legendOf(r) || r.team === MACHINE ? { bg: '#23262d', fg: '#f3eee1' } : leagueColors(r.team));

/** What is in his book tonight, and which of your plays answer it. */
export function HisBook({ book, run }: { book: CallId[]; run: RunState }) {
  return (
    <section>
      <H3 note="four calls, in no order">What he brings tonight</H3>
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

/** The score, quarter by quarter, and what your last call did. */
export function Board({ night, rival }: { night: Night; rival: RunRival }) {
  const last = night.called[night.called.length - 1], { bg, fg } = colorsOf(rival);
  const won = last ? last.score[0] - last.score[1] : 0;
  return (
    <section className="rn-board" style={{ '--c': bg, '--k': bandInk(bg, fg) } as CSSProperties}>
      <div className="rn-score">
        <span>You</span>
        <b>{night.score[0]}</b>
        <b className="him">{night.score[1]}</b>
        <span className="him">{noThe(nameOf(rival))}</span>
      </div>
      {last && (
        <p>
          <b className={won > 0 ? 'up' : won < 0 ? 'dn' : undefined}>
            {last.score[0]}–{last.score[1]}
          </b>{' '}
          {playTitle(last.mine)} against {CALL[last.his.id].name.toLowerCase()}.{last.dice !== undefined && (last.dice ? ' The trick worked.' : ' Nobody was fooled.')}
        </p>
      )}
    </section>
  );
}

/** The quarter in front of you: his call on top, your book under it. */
export function Calls({ run, night, rival, picked, onPick }: { run: RunState; night: Night; rival: RunRival; picked: PlayId | null; onPick: (p: PlayId) => void }) {
  const his = night.his!, blind = rival.rule === 'read', { bg, fg } = colorsOf(rival);
  const left = night.book.slice(night.at + (blind ? 0 : 1)).sort();
  const before = night.called[night.at - 1];
  const all = [...night.plays].sort((a, b) => Number(Boolean(a.no) || a.used !== undefined) - Number(Boolean(b.no) || b.used !== undefined));
  return (
    <>
      <section className="rn-call" style={{ '--c': bg, '--k': bandInk(bg, fg) } as CSSProperties}>
        <small>{his.adjusted ? 'He changes his mind' : `He calls the ${QUARTER[night.at]}`}</small>
        <h2>{blind ? 'You can’t read it' : callTitle(his)}</h2>
        <p>{blind ? 'He covers his mouth. It is one of the calls left in his book.' : CALL[his.id].line}</p>
        {!blind && his.points > 0 && (
          <dl>
            <dt>worth to him</dt>
            <dd>{signed(his.points)}</dd>
          </dl>
        )}
        {(night.then || left.length > 0) && (
          <p className="rn-left">
            {night.then && !blind ? (
              <>
                Then: <b>{CALL[night.then].name}</b>
              </>
            ) : (
              <>
                Still in his book:{' '}
                <b>{left.map((c) => CALL[c].name).join(', ')}</b>
              </>
            )}
          </p>
        )}
      </section>
      <section id="rn-pick">
        <H3 note="points in this quarter">Your answer</H3>
        <div className="rn-calls" role="radiogroup" aria-label="Your answer">
          {all.map((p) => {
            const spent = p.used !== undefined, no = spent || Boolean(p.no), letters = STANDS[p.id === 'again' && before ? before.mine.id : p.id], shown = blind ? p.points : p.total;
            const why = spent ? `Used in the ${QUARTER[p.used!]}` : p.no === 'house' ? 'Not in this house' : p.no === 'first' ? 'Not yet' : null;
            return (
              <button key={p.id} type="button" role="radio" aria-checked={picked === p.id} disabled={no} className={cx(picked === p.id && 'on', !blind && !no && p.fit > 0 && 'good', !blind && !no && p.fit < 0 && 'bad')} onClick={() => (buzz(8), onPick(p.id))}>
                <strong>{no ? '–' : p.id === 'dice' ? '?' : signed(shown)}</strong>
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
                {!blind && !no && p.fit !== 0 && <em>{`${p.fit > 0 ? '+' : '−'}${p.fit > 0 && run.staff.includes('analyst') ? COUNTER + 1 : COUNTER} vs ${CALL[his.id].short}`}</em>}
              </button>
            );
          })}
        </div>
      </section>
    </>
  );
}

/** Two minutes left in a close one: who gets the ball. */
export function LastCall({ night, picked, onPick }: { night: Night; picked: string | null; onPick: (id: string) => void }) {
  const d = night.score[0] - night.score[1];
  return (
    <section id="rn-pick">
      <div className="rn-two-left">
        <h2>Two minutes left</h2>
        <p>{d === 0 ? 'All square.' : d > 0 ? `You are up ${d}.` : `You are down ${-d}.`} Who gets the ball?</p>
      </div>
      <div className="rn-calls" role="radiogroup" aria-label="Who gets the ball">
        {night.finishers.map((f) => (
          <button key={f.span.id} type="button" role="radio" aria-checked={picked === f.span.id} className={cx(picked === f.span.id && 'on', f.clutch && 'good', f.doubled && 'bad')} onClick={() => (buzz(8), onPick(f.span.id))}>
            <strong>
              {f.points}
              <small>pts</small>
            </strong>
            <div>
              <b>{shortName(f.span.playerName)}</b>
              <span>
                OFF <i>{f.grades[0]}</i> against DEF <i>{f.grades[1]}</i> · energy {night.legs[f.span.playerName]}
              </span>
            </div>
            {(f.doubled || f.clutch) && <em>{f.doubled ? 'Two men on him' : 'Clutch'}</em>}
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
