import { useEffect, useMemo, useState, type KeyboardEvent, type MouseEvent, type MutableRefObject } from 'react';
import { maskName } from './bombMask';
import type { PlayerSpan, Position } from '../data/schema';
import { STARTER_SLOTS } from '../engine/positions';
import { canSwitch, defaultPairs, pairsAt, pairsFromNames, rotationOf, switchSpots, type Pairs } from '../engine/rotation';
import type { Rotation } from '../engine/types';
import { NFace, gradeTone } from '../night/ui';
import { usePhone } from '../night/frame';
import { PrimeRow } from '../night/PrimeCard';

/**
 * 2026-12-22 (the user: "trzeba dopasować UX/UI pod dwie wymagane pozycje na draft"): the rotation is
 * five pairs — PG/PG, SG/SG, SF/SF, PF/PF, C/C. The two share 48 minutes by the gap between them (`pairStarterMinutes`).
 * The engine's choice (the better of the two) is the default; a tap on a pair swaps who starts.
 * 2026-12-30 (a player with two star point guards: "dajcie mi grać Luką i Shaiem"): tap a player, then another, and they
 * switch spots, across positions too when both play there. While one is picked, everyone he can trade places with says Swap.
 */
export interface PairCardInfo { grades: { off: string; def: string; sht: string; ply: string; reb: string }; tier: string; caps: string }
interface Props {
  roster: PlayerSpan[];
  /** 2026-12-22 (the user's team-screen mock-up): what each card shows besides the name — grades, tier, caps. */
  info?: (p: PlayerSpan) => PairCardInfo;
  onConfirm: (rotation: Rotation) => void;
  rosterComplete?: boolean;
  confirmDisabled?: boolean;
  confirmDisabledHint?: string;
  persistKey?: string;
  submitRef?: MutableRefObject<(() => void) | null>;
  onStatus?: (status: { valid: boolean; reason?: string }) => void;
  onStarters?: (starters: Partial<Record<Position, string>>) => void;
}

/** Saved by position: the two names, the starter first. Before 2026-12-30: true where the two had been swapped. */
type Saved = Partial<Record<Position, string[] | boolean>>;
const read = (key?: string): Saved => {
  if (!key) return {};
  try { return JSON.parse(localStorage.getItem(key + ':pairs') ?? '{}') ?? {}; } catch { return {}; }
};
function pairsFrom(roster: PlayerSpan[], saved: Saved): Pairs | null {
  const base = defaultPairs(roster);
  if (!base) return null;
  if (STARTER_SLOTS.every((s) => Array.isArray(saved[s]))) return pairsFromNames(roster, saved as Record<Position, string[]>) ?? base;
  return Object.fromEntries(STARTER_SLOTS.map((s) => [s, saved[s] === true ? [...base[s]].reverse() : base[s]])) as Pairs;
}

export function PairRotation({ roster, info, onConfirm, rosterComplete, confirmDisabled, confirmDisabledHint, persistKey, submitRef, onStatus, onStarters }: Props) {
  const phone = usePhone();
  const [saved, setSaved] = useState<Saved>(() => read(persistKey));
  const [picked, setPicked] = useState<string | null>(null);
  const [moved, setMoved] = useState<{ ids: string[]; n: number }>({ ids: [], n: 0 });
  const pairs = useMemo(() => pairsFrom(roster, saved), [roster, saved]);
  const rotation = useMemo<Rotation | null>(() => {
    if (!pairs) return null;
    const { slots } = rotationOf(pairs);
    return { slots, depthChart: Object.fromEntries(STARTER_SLOTS.map((s) => [s, { starter: slots[s][0].playerId, backup: slots[s][1].playerId }])) as Rotation['depthChart'] };
  }, [pairs]);

  const valid = !!rotation && !!rosterComplete && !confirmDisabled;
  const reason = confirmDisabled ? confirmDisabledHint : !rosterComplete || !rotation ? 'Finish the draft first.' : undefined;
  useEffect(() => { onStatus?.({ valid, reason }); }, [valid, reason, onStatus]);
  const startersKey = rotation ? STARTER_SLOTS.map((s) => rotation.slots[s][0].playerId).join('|') : '';
  useEffect(() => {
    if (!onStarters || !rotation) return;
    onStarters(Object.fromEntries(STARTER_SLOTS.map((s) => [s, roster.find((p) => p.id === rotation.slots[s][0].playerId)?.playerName])) as Partial<Record<Position, string>>);
  }, [startersKey]); // eslint-disable-line react-hooks/exhaustive-deps
  if (submitRef) submitRef.current = () => { if (valid && rotation) onConfirm(rotation); };

  // Before the roster is full: each position's players so far, against the two it needs.
  if (!pairs || !rotation) {
    return (
      <div className="rotation-builder nt-rot mt mt-live">
        <section>
          <h3>Rotation <span>two per position, 48 minutes a pair</span></h3>
          <div className="mt-rows">
            {STARTER_SLOTS.map((s) => {
              const here = pairsAt(roster)[s];
              return (
                <div key={s} className={`mt-row${here.length < 2 ? ' off' : ''}`}>
                  <span className="mt-slot" style={{ width: '2.5em', fontWeight: 700 }}>{s}</span>
                  <span className="mt-name"><b>{here.map((p) => maskName(p.playerName)).join(', ') || '—'}</b><small>{here.length} of 2</small></span>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    );
  }
  const minutesOf = (s: Position, id: string) => rotation.slots[s].find((x) => x.playerId === id)?.minutes ?? 0;
  const change = (a: PlayerSpan, b: PlayerSpan) => {
    const next = switchSpots(pairs, a, b), names = Object.fromEntries(STARTER_SLOTS.map((s) => [s, next[s].map((p) => p.playerName)])) as Saved;
    setSaved(names);
    setPicked(null);
    setMoved((m) => ({ ids: [a.id, b.id], n: m.n + 1 }));
    if (persistKey) try { localStorage.setItem(persistKey + ':pairs', JSON.stringify(names)); } catch { /* private mode */ }
  };
  const pick = picked ? roster.find((p) => p.id === picked) : undefined;
  /** The one picked, one he can switch with, or neither. */
  const state = (p: PlayerSpan) => (!pick ? '' : p.id === pick.id ? ' sel' : canSwitch(pairs, pick, p) ? ' can' : ' cant');
  const tap = (p: PlayerSpan) => {
    if (pick && pick.id !== p.id && canSwitch(pairs, pick, p)) change(pick, p);
    else setPicked(picked === p.id ? null : p.id);
  };
  const label = (p: PlayerSpan) => (pick && pick.id !== p.id && canSwitch(pairs, pick, p) ? `Swap ${pick.playerName} with ${p.playerName}` : `Move ${p.playerName}`);
  const tappable = (p: PlayerSpan) => ({
    role: 'button',
    tabIndex: 0,
    'aria-pressed': picked === p.id,
    'aria-label': label(p),
    onClick: (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('button')) tap(p); },
    onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(p); } },
  });
  /** A new key for the two that moved, so their entrance plays each time. */
  const keyOf = (p: PlayerSpan) => (moved.ids.includes(p.id) ? `${p.id}:${moved.n}` : p.id);
  const cls = (p: PlayerSpan, bench: boolean) => `pr-tap${bench ? ' second' : ''}${state(p)}${moved.ids.includes(p.id) ? ' moved' : ''}`;
  const card = (p: PlayerSpan, bench: boolean, s: Position) => {
    const x = info?.(p);
    return (
      <div key={keyOf(p)} className={`pr-card ${cls(p, bench)}`} {...tappable(p)}>
        <NFace name={p.playerName} className="pr-face" />
        <span className="pr-l">
          <b>{maskName(p.playerName)}</b>
          {p.primaryPosition !== s && <em>plays {s}</em>}
          {x && <span className="pr-cap">{x.caps}</span>}
        </span>
        <span className="pr-l">
          <small>
            {p.spanLabel}
            {x ? `, PRIME ${x.tier}` : ''}
          </small>
          {x && (
            <span className="pr-gr" aria-label={`Grades: offense ${x.grades.off}, defense ${x.grades.def}, shooting ${x.grades.sht}, playmaking ${x.grades.ply}, rebounding ${x.grades.reb}`}>
              {[x.grades.off, x.grades.def, x.grades.sht, x.grades.ply, x.grades.reb].map((g, k) => (
                <i key={k} className={gradeTone(g as never)}>{g}</i>
              ))}
            </span>
          )}
        </span>
        <span className="pr-min">{state(p) === ' can' ? 'Swap' : `${minutesOf(s, p.id)} min`}</span>
      </div>
    );
  };
  const swap = (s: Position) => change(pairs[s][0], pairs[s][1]);
  // A phone: the pair one under the other at full width, the same card as the draft list, his minutes under the price.
  if (phone)
    return (
      <div className="pairs">
        <p className="pr-key">Tap two players to swap their spots.</p>
        {STARTER_SLOTS.map((s) => {
          const two = pairs[s];
          return (
            <section key={s} className="pr-duo">
              <div className="pr-duo-h">
                <span className="pr-pos">{s}</span>
                <button type="button" className="pr-duo-sw" aria-label={`${s}: swap ${two[0].playerName} and ${two[1].playerName}`} onClick={() => swap(s)}>
                  ⇄ Swap
                </button>
              </div>
              {two.map((p, k) => (
                <div key={keyOf(p)} className={cls(p, k > 0)} {...tappable(p)}>
                  <PrimeRow span={p} pos={p.primaryPosition !== s ? `plays ${s}` : s} cls={k ? 'second' : undefined} foot={state(p) === ' can' ? 'Swap' : `${minutesOf(s, p.id)} min`} />
                </div>
              ))}
            </section>
          );
        })}
        <p className="pr-key">Each point of PRIME between the two is a minute more for the better one, up to 38.</p>
      </div>
    );
  return (
    <div className="pairs">
      <div className="pr-head">
        <span />
        <span>Starter</span>
        <span />
        <span>Bench</span>
      </div>
      {STARTER_SLOTS.map((s) => {
        const [st, bn] = pairs[s];
        return (
          <div key={s} className="pr-row">
            <span className="pr-pos">{s}</span>
            {card(st, false, s)}
            <button type="button" className="pr-swap" aria-label={`${s}: swap ${st.playerName} and ${bn.playerName}`} onClick={() => swap(s)}>
              ⇄
            </button>
            {card(bn, true, s)}
          </div>
        );
      })}
      <p className="pr-key">Grades: OFF, DEF, SHT, PLY, REB. Each point of PRIME between the two is a minute more for the better one.</p>
    </div>
  );
}
