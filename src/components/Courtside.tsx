import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { onSoundMuted, setSoundMuted, soundMuted, wakeAudio } from '../audio/context';
import { callOf } from '../broadcast/calls';
import { castOf, silhouette } from '../broadcast/cast';
import type { Floor } from '../broadcast/floor';
import { planHighlights } from '../broadcast/highlights';
import { createPlayer } from '../broadcast/player';
import { createStage, type Stage } from '../broadcast/stage';
import { FRANCHISES, franchiseName } from '../data/franchises';
import { GMS } from '../data/gms';
import { headshotUrl } from '../data/headshots';
import { getBodyWeightLbs, getHeightInches } from '../data/heightLookup';
import type { PlayerSpan, Position } from '../data/schema';
import type { Lineup } from '../engine/bestFive';
import { fouls, hisCall, isOut, linesOf, menOf, PLAIN, restedFive, SCHEMES, STOPS, STYLES, swapped, tableOf, tidy, worthOf, type Call, type Night, type Table } from '../engine/courtside';
import { dealNight, MINDS } from '../engine/courtsideDeal';
import { usualGuard, type BoxLineStats, type Tactics } from '../engine/liveGame';
import { positionFitMultiplier, STARTER_SLOTS } from '../engine/positions';
import { defenseRatingGrade, offenseRatingGrade } from '../engine/ratingScale';
import { bandInk } from '../night/color';
import '../night/courtside.css';
import { reducedMotion } from '../settings';
import { callLine, form, hisSubs, nameOf, notesOf, pieceName, SCHEME, schemeLine, STYLE, styleLine } from './courtsideWords';
import { TeamLogo } from './TeamLogo';
import { bandStyle, buzz, cx, H3 } from '../night/ui';

/**
 * The match you coach (2026-12-26, the user: "można co 4 minuty ustawiać taktykę pod to co dzieje się na boisku, robić zmiany"): the
 * game's own match, stopped every four minutes. You see what happened, change who plays, who guards whom and where the ball goes, and
 * it goes on when you say so. Everything you set stays until you change it.
 */
const CREAM = '#ECE6D7';
const years = (s: string) => s.replace(/^\d\d(\d\d)[-–](\d\d)$/, '$1–$2');
const clock = (left: number, quarter: number) => {
  const s = Math.max(0, Math.ceil(quarter < 4 ? left - (3 - quarter) * 720 : left));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const quarterName = (q: number) => (q < 4 ? `Q${q + 1}` : q === 4 ? 'OT' : `${q - 3}OT`);
const fresh = () => dealNight(`court-${Date.now().toString(36)}`, MINDS.easy);
interface Rival {
  code: string;
  team: string;
  alias: string;
  says: string;
  bg: string;
  fg: string;
}
const rivalOf = (code: string): Rival => {
  const f = FRANCHISES.find((x) => x.code === code)!, gm = GMS[code];
  return { code, team: franchiseName(f), alias: gm.alias, says: gm.says, bg: f.logo.field, fg: bandInk(f.logo.field, f.logo.accent) };
};

export default function Courtside() {
  const [night, setNight] = useState<Night>(fresh), [calls, setCalls] = useState<Call[]>([]), [phase, setPhase] = useState<'stop' | 'play' | 'end'>('stop');
  const [draft, setDraft] = useState<Call>(() => ({ five: night.clubs[0].five, tactics: PLAIN })), [busy, setBusy] = useState(false);
  const table = useMemo(() => tableOf(night, calls), [night, calls]), rival = useMemo(() => rivalOf(night.clubs[1].code), [night]);
  const top = () => window.scrollTo(0, 0);
  const start = (n: Night) => {
    setNight(n);
    setCalls([]);
    setDraft({ five: n.clubs[0].five, tactics: PLAIN });
    setPhase('stop');
    top();
  };
  const on = () => {
    wakeAudio();
    buzz(12);
    setBusy(true);
    // one frame for the button to answer: the four minutes are worked out at once
    window.setTimeout(() => {
      setCalls((l) => [...l, draft]);
      setPhase('play');
      setBusy(false);
      top();
    }, 30);
  };
  const played = () => {
    top();
    if (table.at >= STOPS) return setPhase('end');
    const last = table.played[table.at - 1].calls, his = hisCall(night, table).five;
    // six fouls: somebody has to come in for him
    const gone = menOf(draft.five).some((p) => isOut(table, 0, p.id)), five = gone ? standIn(night, table, draft.five) : draft.five;
    setDraft({ five, tactics: tidy(carry(carry(draft.tactics, 'his', last[1].five, his), 'mine', draft.five, five), five, his) });
    setPhase('stop');
  };
  return (
    <div className="nt cs" style={{ '--c': rival.bg, '--k': rival.fg } as CSSProperties}>
      {phase === 'end' ? (
        <End night={night} table={table} rival={rival} onAgain={() => start({ ...night, seed: `${night.seed.split('~')[0]}~${Date.now().toString(36)}` })} onNew={() => start(fresh())} />
      ) : phase === 'play' ? (
        <Play key={table.at} table={table} rival={rival} onDone={played} />
      ) : (
        <Stop night={night} table={table} rival={rival} draft={draft} busy={busy} onDraft={setDraft} onPlay={on} onOther={() => start(fresh())} />
      )}
    </div>
  );
}

/** Only the men who fouled out leave: the best of the bench at their places. */
function standIn(n: Night, t: Table, five: Lineup): Lineup {
  const full = restedFive(n.clubs[0], t, 0, five), out: Lineup = { ...five };
  for (const s of STARTER_SLOTS) {
    if (!isOut(t, 0, five[s]!.id)) continue;
    const on = new Set(menOf(out).map((p) => p.id)), free = n.clubs[0].men.filter((p) => !on.has(p.id) && !isOut(t, 0, p.id));
    out[s] = full[s] && !on.has(full[s]!.id) ? full[s] : free.sort((a, b) => positionFitMultiplier(b, s) - positionFitMultiplier(a, s))[0];
  }
  return out;
}
/** A man comes in and takes over what the one he replaces had to do on defense. */
function carry(t: Tactics, whose: 'his' | 'mine', was: Lineup, now: Lineup): Tactics {
  if (!t.guard) return t;
  const swap = new Map(STARTER_SLOTS.map((s) => [was[s]!.id, now[s]!.id])), still = new Set(menOf(now).map((p) => p.id)), to = (id: string) => (still.has(id) ? id : (swap.get(id) ?? id));
  return { ...t, guard: Object.fromEntries(Object.entries(t.guard).map(([foe, man]) => (whose === 'his' ? [to(foe), man] : [foe, to(man)]))) };
}

/* ------------------------------ the pieces ------------------------------ */
function Face({ p, small }: { p: PlayerSpan; small?: boolean }) {
  const src = headshotUrl(p.playerName);
  return (
    <span className={cx('cs-face', small && 'sm')} style={bandStyle(p)}>
      {src ? <img src={src} alt="" decoding="async" /> : <i>{p.playerName.split(' ').map((w) => w[0]).join('').slice(0, 2)}</i>}
    </span>
  );
}
function Bug({ score, when, rival, sub }: { score: [number, number]; when: ReactNode; rival: Rival; sub?: string }) {
  return (
    <div className="cs-bug" role="group" aria-label={`You ${score[0]}, ${rival.team} ${score[1]}`}>
      <span>You</span>
      <b key={`a${score[0]}`}>{score[0]}</b>
      <i>
        {when}
        {sub && <small>{sub}</small>}
      </i>
      <b key={`b${score[1]}`} className="him">
        {score[1]}
      </b>
      <span className="him">
        <TeamLogo name={rival.team} size={26} />
        {rival.code}
      </span>
    </div>
  );
}
/** The twelve stretches: yours or theirs, and by how much. */
function Road({ table, live }: { table: Table; live?: number }) {
  return (
    <ol className="cs-road" aria-label="Every four minutes">
      {Array.from({ length: STOPS }, (_, i) => {
        const p = table.played[i], hidden = !p || live === i, d = p ? p.score[0] - p.score[1] : 0;
        return (
          <li key={i} className={cx(!hidden && (d > 0 ? 'up' : d < 0 ? 'dn' : 'even'), (live ?? table.at) === i && 'now')}>
            {hidden ? '' : d > 0 ? `+${d}` : d < 0 ? `−${-d}` : '0'}
          </li>
        );
      })}
    </ol>
  );
}
const Energy = ({ v }: { v: number }) => (
  <span className={cx('cs-legs', v < 45 ? 'low' : v < 65 && 'mid')} title={`Energy ${v}`}>
    <i>
      <em style={{ width: `${v}%` }} />
    </i>
    {v}
  </span>
);
const shots = (l?: BoxLineStats) => (l ? `${l.fgm}/${l.fga}` : '');
function Line({ l, f }: { l?: BoxLineStats; f: number }) {
  return (
    <span className="cs-line">
      <b>
        {l?.pts ?? 0}
        <small>pts</small>
      </b>
      <span>
        {l && l.fga > 0 && shots(l)}
        {f > 0 && <em className={f >= 5 ? 'dn' : f >= 4 ? 'w' : undefined}>{f} F</em>}
      </span>
    </span>
  );
}
function Named({ p, l }: { p: PlayerSpan; l?: BoxLineStats }) {
  const f = form(p, l);
  return (
    <span className="cs-name">
      <b>{nameOf(p)}</b>
      <small>{years(p.spanLabel)}</small>
      {f && <em className={f}>{f}</em>}
    </span>
  );
}

/* ------------------------------ the bench ------------------------------ */
type Tab = 'subs' | 'defense' | 'offense';
function Stop({ night, table, rival, draft, busy, onDraft, onPlay, onOther }: { night: Night; table: Table; rival: Rival; draft: Call; busy: boolean; onDraft: (c: Call) => void; onPlay: () => void; onOther: () => void }) {
  const [tab, setTab] = useState<Tab>('subs');
  const five = menOf(draft.five), his = hisCall(night, table).five, notes = useMemo(() => notesOf(night, table, five), [night, table, draft.five]); // eslint-disable-line react-hooks/exhaustive-deps
  const subs = useMemo(() => hisSubs(night, table), [night, table]), t = draft.tactics, last = table.played[table.at - 1];
  const tell = (x: Partial<Tactics>) => (buzz(8), onDraft({ ...draft, tactics: { ...t, ...x } }));
  const q = Math.floor(table.at / 3), left = `${12 - (table.at % 3) * 4}:00`, tired = five.filter((p) => table.energy[0][p.id] < 45).length;
  const when = table.at === 0 ? 'Tip-off' : table.at === 6 ? 'Half time' : table.at % 3 === 0 ? `End of Q${q}` : `Q${q + 1} ${left}`;
  const tabs: [Tab, string, string][] = [
    ['subs', 'Subs', tired ? `${tired} tired` : 'Your five'],
    ['defense', 'Defense', t.double && menOf(his).some((p) => p.id === t.double) ? `Two on ${nameOf(menOf(his).find((p) => p.id === t.double)!)}` : SCHEME[t.scheme]],
    ['offense', 'Offense', t.go && five.some((p) => p.id === t.go) ? `To ${nameOf(five.find((p) => p.id === t.go)!)}` : STYLE[t.style]],
  ];
  return (
    <main className="cs-stop">
      <div className="cs-top">
        <Bug score={table.score} when={when} rival={rival} sub={last && `last 4 min ${last.score[0]}–${last.score[1]}`} />
        <Road table={table} />
      </div>
      <section className="cs-notes" aria-label="What you see">
        {notes.map((x) => (
          <p key={x.text} className={x.tone}>
            {x.man && <Face p={x.man} small />}
            <span>{x.text}</span>
          </p>
        ))}
        {subs && <p className="cs-in">{subs}</p>}
        {!last && <p className="cs-in">The game stops every four minutes. What you set here stays until you change it.</p>}
      </section>
      <div className="cs-tabs" role="tablist" aria-label="What to change">
        {tabs.map(([id, name, now]) => (
          <button key={id} type="button" role="tab" id={`cs-t-${id}`} aria-controls={`cs-p-${id}`} aria-selected={tab === id} className={cx(tab === id && 'on')} onClick={() => (buzz(6), setTab(id))}>
            <b>{name}</b>
            <span>{now}</span>
          </button>
        ))}
      </div>
      <div className={`cs-panels at-${tab}`}>
        <Subs night={night} table={table} draft={draft} onDraft={onDraft} />
        <Defense table={table} draft={draft} his={his} onTell={tell} />
        <Offense table={table} draft={draft} his={his} rival={rival} onTell={tell} />
      </div>
      <div className="cs-go">
        <button type="button" className="btn go" disabled={busy} onClick={onPlay}>
          {table.at === 0 ? 'Tip off' : 'Play on'}
        </button>
        {table.at === 0 && (
          <button type="button" className="btn line" disabled={busy} onClick={onOther}>
            Other teams
          </button>
        )}
      </div>
    </main>
  );
}

function Subs({ night, table, draft, onDraft }: { night: Night; table: Table; draft: Call; onDraft: (c: Call) => void }) {
  const [held, setHeld] = useState<string | null>(null), five = menOf(draft.five), on = new Set(five.map((p) => p.id)), bench = night.clubs[0].men.filter((p) => !on.has(p.id));
  const slotOf = (id: string) => STARTER_SLOTS.find((s) => draft.five[s]!.id === id), man = night.clubs[0].men.find((p) => p.id === held);
  const tap = (p: PlayerSpan) => {
    buzz(8);
    if (!held || held === p.id) return setHeld(held === p.id ? null : p.id);
    const a = slotOf(held), b = slotOf(p.id);
    // two men of the bench: the other one is meant now
    if (!a && !b) return setHeld(p.id);
    const now: Lineup = { ...draft.five };
    if (a) now[a] = p;
    if (b) now[b] = night.clubs[0].men.find((x) => x.id === held)!;
    const t = a && b ? draft.tactics : carry(draft.tactics, 'mine', draft.five, now);
    onDraft({ five: now, tactics: { ...t, go: menOf(now).some((x) => x.id === t.go) ? t.go : undefined } });
    setHeld(null);
  };
  const row = (p: PlayerSpan, slot?: Position) => {
    const out = isOut(table, 0, p.id), l = table.lines[0][p.id], target = held && held !== p.id ? (slot ?? slotOf(held)) : slot, mover = held && held !== p.id && slot && !slotOf(held) ? man! : p;
    const off = target && positionFitMultiplier(mover, target) < 0.9;
    return (
      <button key={p.id} type="button" className={cx('cs-row', held === p.id && 'on', held && held !== p.id && (slot || slotOf(held)) && 'can', out && 'out')} disabled={out} aria-pressed={held === p.id} onClick={() => tap(p)}>
        <span className={cx('cs-pos', off && 'dn')}>{slot ?? p.primaryPosition}</span>
        <Face p={p} />
        <span className="cs-mid">
          <Named p={p} l={l} />
          <span className="cs-has">
            <span>
              OFF <b>{offenseRatingGrade(p)}</b>
            </span>
            <span>
              DEF <b>{defenseRatingGrade(p)}</b>
            </span>
            {off && <em>not his position</em>}
          </span>
          <Energy v={table.energy[0][p.id]} />
        </span>
        {out ? <span className="cs-line dn">fouled out</span> : <Line l={l} f={fouls(table, 0, p.id)} />}
      </button>
    );
  };
  return (
    <section id="cs-p-subs" role="tabpanel" aria-labelledby="cs-t-subs" className="cs-panel subs">
      <h2>Subs</h2>
      <p className="cs-hint">{man ? (slotOf(man.id) ? `Tap who comes in for ${nameOf(man)}.` : `Tap who sits down for ${nameOf(man)}.`) : 'Tap a man, then the one he changes with.'}</p>
      <div className="cs-rows">{STARTER_SLOTS.map((s) => row(draft.five[s]!, s))}</div>
      <H3>Bench</H3>
      <div className="cs-rows">{bench.map((p) => row(p))}</div>
    </section>
  );
}

function Pick<T extends string>({ all, names, value, onPick, label }: { all: T[]; names: Record<T, string>; value: T; onPick: (v: T) => void; label: string }) {
  return (
    <div className="cs-pick" role="radiogroup" aria-label={label} style={{ '--n': all.length } as CSSProperties}>
      {all.map((x) => (
        <button key={x} type="button" role="radio" aria-checked={x === value} className={cx(x === value && 'on')} onClick={() => onPick(x)}>
          {names[x]}
        </button>
      ))}
    </div>
  );
}
function Defense({ table, draft, his, onTell }: { table: Table; draft: Call; his: Lineup; onTell: (x: Partial<Tactics>) => void }) {
  const [open, setOpen] = useState<string | null>(null), t = draft.tactics, foes = menOf(his), five = menOf(draft.five), held = usualGuard(foes, five, t.guard);
  return (
    <section id="cs-p-defense" role="tabpanel" aria-labelledby="cs-t-defense" className="cs-panel defense">
      <h2>Defense</h2>
      <Pick all={SCHEMES} names={SCHEME} value={t.scheme} label="Defense" onPick={(scheme) => onTell({ scheme })} />
      <p className="cs-hint">{schemeLine(t.scheme, table, foes)}</p>
      <H3>Who guards whom</H3>
      <div className="cs-rows">
        {foes.map((p) => {
          const l = table.lines[1][p.id], man = five.find((x) => x.id === held[p.id])!, two = t.double === p.id;
          return (
            <div key={p.id} className={cx('cs-duel', open === p.id && 'on', two && 'two')}>
              <button type="button" className="cs-row" aria-expanded={open === p.id} onClick={() => (buzz(6), setOpen(open === p.id ? null : p.id))}>
                <Face p={p} />
                <span className="cs-mid">
                  <Named p={p} l={l} />
                  <span className="cs-has">
                    <span>
                      OFF <b>{offenseRatingGrade(p)}</b>
                    </span>
                    <span>
                      <b>{l?.pts ?? 0}</b> pts {shots(l)}
                    </span>
                  </span>
                </span>
                <span className="cs-by">
                  <Face p={man} small />
                  <span>
                    <b>{nameOf(man)}</b>
                    {two ? <em>+ a second man</em> : <small>DEF {defenseRatingGrade(man)}</small>}
                  </span>
                </span>
              </button>
              {open === p.id && (
                <div className="cs-who">
                  {five.map((x) => (
                    <button key={x.id} type="button" aria-pressed={x === man} className={cx(x === man && 'on')} onClick={() => onTell({ guard: swapped(held, p.id, x.id) })}>
                      <Face p={x} small />
                      <b>{nameOf(x)}</b>
                      <span>DEF {defenseRatingGrade(x)}</span>
                      <span className={cx(table.energy[0][x.id] < 45 && 'dn')}>energy {table.energy[0][x.id]}</span>
                    </button>
                  ))}
                  <button type="button" role="switch" aria-checked={two} className={cx('cs-two', two && 'on')} onClick={() => onTell({ double: two ? undefined : p.id })}>
                    <b>Two men on {nameOf(p)}</b>
                    <span>He shoots less and worse. Somebody else is open, more so when he passes well.</span>
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
function Offense({ table, draft, his, rival, onTell }: { table: Table; draft: Call; his: Lineup; rival: Rival; onTell: (x: Partial<Tactics>) => void }) {
  const t = draft.tactics, five = menOf(draft.five), foes = menOf(his), saw = table.played[table.at - 1]?.calls[1].tactics, held = usualGuard(five, foes, saw?.guard);
  return (
    <section id="cs-p-offense" role="tabpanel" aria-labelledby="cs-t-offense" className="cs-panel offense">
      <h2>Offense</h2>
      <Pick all={STYLES} names={STYLE} value={t.style} label="Offense" onPick={(style) => onTell({ style })} />
      <p className="cs-hint">{styleLine(t.style, table, five, foes)}</p>
      <H3>Go to one man</H3>
      <div className="cs-rows">
        {five.map((p) => {
          const l = table.lines[0][p.id], foe = foes.find((x) => x.id === held[p.id])!, on = t.go === p.id;
          return (
            <button key={p.id} type="button" className={cx('cs-row', on && 'on')} aria-pressed={on} onClick={() => onTell({ go: on ? undefined : p.id })}>
              <Face p={p} />
              <span className="cs-mid">
                <Named p={p} l={l} />
                <span className="cs-has">
                  <span>
                    OFF <b>{offenseRatingGrade(p)}</b>
                  </span>
                  <span>
                    <b>{l?.pts ?? 0}</b> pts {shots(l)}
                  </span>
                </span>
              </span>
              <span className="cs-by">
                <Face p={foe} small />
                <span>
                  <b>{nameOf(foe)}</b>
                  {saw?.double === p.id ? <em>+ a second man</em> : <small>DEF {defenseRatingGrade(foe)}</small>}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      <p className="cs-hint">On the right is who guards him. {saw?.scheme === 'zone' ? `${rival.code} play a zone now, so the man matters less.` : 'The ball goes to him a third more often, for better or worse.'}</p>
    </section>
  );
}

/* ------------------------------ four minutes ------------------------------ */
const TICK = 210, SPEED = 1.25, PLAYS = 2, LAST_PLAYS = 4;
function Play({ table, rival, onDone }: { table: Table; rival: Rival; onDone: () => void }) {
  const game = table.live!, p = table.played[table.at - 1], calm = reducedMotion();
  const box = useRef<HTMLDivElement>(null), alive = useRef(true), over = useRef(false), [at, setAt] = useState(p.from - 1), [says, setSays] = useState<string | null>(null), [muted, setMuted] = useState(soundMuted), [done, setDone] = useState(false);
  const finish = useRef(onDone);
  finish.current = onDone;
  useEffect(() => {
    alive.current = true;
    over.current = false;
    const index = game.players.map((l) => new Map(l.map((x, k) => [x.id, k])));
    const order = p.calls.map((c, side) => menOf(c.five).map((x) => index[side].get(x.id)!)) as Floor;
    // the men stand where you put them; after a foul-out, in the order of the roster
    const seats = (f: Floor): Floor => f.map((l, side) => (order[side].every((k) => l.includes(k)) ? order[side] : l)) as Floor;
    const cast = castOf(game, { height: getHeightInches, weight: getBodyWeightLbs, photo: (n) => headshotUrl(n) ?? silhouette() });
    let ready: (() => void) | null = null;
    const s: Stage = createStage({ root: box.current!, cast: cast.men(order), faces: { plain: silhouette() }, colours: { a: CREAM, b: rival.bg }, calm, onPlay: (x) => h.onPlay(x), onStep: (a, b) => h.onStep(a, b), onHit: () => ready?.(), onDone: () => ready?.() });
    const h = createPlayer(s.lab, 'a', 0), off = onSoundMuted(() => setMuted(soundMuted()));
    h.run(true);
    s.speed(SPEED);
    const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
    (async () => {
      const plan = calm ? [] : planHighlights(game, s.lab, { heights: cast.heights, words: (i) => callOf(game, i, ['You', rival.code], cast.names), men: cast.men, part: { from: p.from, to: p.to, n: table.at === STOPS ? LAST_PLAYS : PLAYS, seats } });
      let k = 0;
      const set = (n: number) => {
        // everybody takes his place for the next one while the clock runs
        if (plan[n]) s.play(plan[n].spec, { from: 0, to: 0 });
        s.run(false);
      };
      set(0);
      for (let i = p.from; i < p.to && alive.current && !over.current; i++) {
        if (plan[k]?.i === i) {
          await sleep(250);
          if (!alive.current || over.current) break;
          const w = plan[k].what, hit = new Promise<void>((r) => (ready = r));
          s.run(true);
          await hit;
          ready = null;
          if (!alive.current) return;
          setAt(i);
          setSays(plan[k].spec.big);
          h.react((w.pts ? w.side === 0 : w.side === 1) ? 'a' : 'b', 0.6);
          await sleep(950);
          setSays(null);
          k++;
          if (alive.current && !over.current) set(k);
        } else {
          setAt(i);
          await sleep(game.moments[i].play ? TICK : TICK / 3);
        }
      }
      if (!alive.current) return;
      s.run(false);
      setAt(p.to - 1);
      setSays(null);
      if (table.at % 3 === 0) h.horn(table.at === STOPS, table.score[0] > table.score[1]);
      if (!over.current) await sleep(900);
      if (alive.current) setDone(true);
      if (alive.current) finish.current();
    })();
    return () => {
      alive.current = false;
      off();
      h.destroy();
      s.destroy();
    };
    // one stretch, one mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const m = at >= 0 ? game.moments[at] : null, score: [number, number] = m ? [m.score[0], m.score[1]] : [0, 0], began = at < p.from;
  const feed = [];
  for (let i = at; i >= p.from && feed.length < 8; i--) if (game.moments[i].play) feed.push({ i, play: game.moments[i].play! });
  const q = began ? Math.floor((table.at - 1) / 3) : m!.quarter, time = began ? clock((STOPS - table.at + 1) * 240, q) : clock(m!.left, q), mine = callLine(p.calls[0]);
  return (
    <main className="cs-play">
      <div className="cs-top">
        <Bug score={score} when={`${quarterName(q)} ${time}`} rival={rival} />
        <Road table={table} live={table.at - 1} />
      </div>
      <div className="cs-hall">
        <div className="cs-floor" ref={box} />
      </div>
      <p className={cx('cs-orders', says && 'says')} role="status">
        {says ?? (mine ? `Your orders: ${mine}` : 'Your five play their usual game.')}
      </p>
      <ol className="cs-feed" aria-label="Play by play">
        {feed.map(({ i, play }) => (
          <li key={i} className={cx(play.side === 1 && 'him', play.minor && 'quiet')}>
            <span>{clock(game.moments[i].left, game.moments[i].quarter)}</span>
            {play.text}
          </li>
        ))}
      </ol>
      <div className="cs-go">
        <button type="button" className="btn line" disabled={done} onClick={() => ((over.current = true), finish.current())}>
          Skip to the bench
        </button>
        <button type="button" className="cs-mute" aria-label={muted ? 'Sound on' : 'Sound off'} onClick={() => setSoundMuted(!muted)}>
          <Speaker off={muted} />
        </button>
      </div>
    </main>
  );
}
const Speaker = ({ off }: { off: boolean }) => (
  <svg viewBox="0 0 24 24" aria-hidden>
    <path d="M4 9.5v5h3.6L12 18.6V5.4L7.6 9.5z" fill="currentColor" />
    {off ? <path d="m15.5 9.5 5 5m0-5-5 5" /> : <path d="M15.4 9a4.4 4.4 0 0 1 0 6m2.4-8.4a7.8 7.8 0 0 1 0 10.8" />}
  </svg>
);

/* ------------------------------ after the game ------------------------------ */
function End({ night, table, rival, onAgain, onNew }: { night: Night; table: Table; rival: Rival; onAgain: () => void; onNew: () => void }) {
  const [a, b] = table.score, won = a > b, calls = useMemo(() => worthOf(night, table).filter((x) => Math.abs(x.points) >= 0.5).slice(0, 5), [night, table]);
  const all = useMemo(() => new Map(night.clubs.flatMap((c) => c.men.map((p) => [p.id, p]))), [night]), lines = linesOf(table.live);
  return (
    <main className="cs-end">
      <header className={cx(won && 'won')}>
        <h1>{won ? 'You win' : 'You lose'}</h1>
        <Bug score={table.score} when={table.live!.quarters[0].length > 4 ? 'Final OT' : 'Final'} rival={rival} />
        <Road table={table} />
      </header>
      <section>
        <H3>What your calls were worth</H3>
        {calls.length ? (
          <>
            <p className="cs-hint">About so many points over the whole game, next to not making the call.</p>
            <ul className="cs-calls">
              {calls.map((x) => (
                <li key={JSON.stringify(x.piece)}>
                  <b>{pieceName(x.piece, all)}</b>
                  <span>{x.minutes} min</span>
                  <em className={x.points > 0 ? 'up' : 'dn'}>{`${x.points > 0 ? '+' : '−'}${Math.max(1, Math.round(Math.abs(x.points)))}`}</em>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="cs-hint">You changed next to nothing, so nothing here decided the game.</p>
        )}
      </section>
      <div className="cs-boxes">
        {([0, 1] as const).map((side) => (
          <section key={side}>
            <H3>{side ? rival.team : 'Your team'}</H3>
            <table className="cs-box">
              <thead>
                <tr>
                  <th />
                  <th>Min</th>
                  <th>Pts</th>
                  <th>FG</th>
                  <th>3P</th>
                  <th>Reb</th>
                  <th>Ast</th>
                </tr>
              </thead>
              <tbody>
                {night.clubs[side].men.filter((p) => (lines[side][p.id]?.min ?? 0) > 0).sort((x, y) => (lines[side][y.id]?.min ?? 0) - (lines[side][x.id]?.min ?? 0)).map((p) => {
                  const l = lines[side][p.id];
                  return (
                    <tr key={p.id}>
                      <th scope="row">{nameOf(p)}</th>
                      <td>{Math.round(l?.min ?? 0)}</td>
                      <td>
                        <b>{l?.pts ?? 0}</b>
                      </td>
                      <td>{l ? `${l.fgm}/${l.fga}` : '0/0'}</td>
                      <td>{l ? `${l.tpm}/${l.tpa}` : '0/0'}</td>
                      <td>{l?.reb ?? 0}</td>
                      <td>{l?.ast ?? 0}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        ))}
      </div>
      <div className="cs-go">
        <button type="button" className="btn go" onClick={onNew}>
          New teams
        </button>
        <button type="button" className="btn line" onClick={onAgain}>
          Rematch
        </button>
      </div>
    </main>
  );
}
