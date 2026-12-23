import { useEffect, useMemo, useState, type MutableRefObject } from 'react';
import { maskName } from './bombMask';
import type { PlayerSpan, Position } from '../data/schema';
import { STARTER_SLOTS } from '../engine/positions';
import { pairRotation, pairStarterMinutes } from '../engine/rotation';
import type { Rotation } from '../engine/types';
import { NFace, gradeTone } from '../night/ui';
import { usePhone } from '../night/frame';
import { PrimeRow } from '../night/PrimeCard';

/**
 * 2026-12-22 (the user: "trzeba dopasować UX/UI pod dwie wymagane pozycje na draft"): the rotation is
 * five pairs — PG/PG, SG/SG, SF/SF, PF/PF, C/C. The two share 48 minutes by the gap between them (`pairStarterMinutes`).
 * The engine's choice (the better of the two) is the default; a tap on a pair swaps who starts.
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

const read = (key?: string): Record<string, boolean> => {
  if (!key) return {};
  try { return JSON.parse(localStorage.getItem(key + ':pairs') ?? '{}'); } catch { return {}; }
};

export function PairRotation({ roster, info, onConfirm, rosterComplete, confirmDisabled, confirmDisabledHint, persistKey, submitRef, onStatus, onStarters }: Props) {
  const phone = usePhone();
  const [swapped, setSwapped] = useState<Record<string, boolean>>(() => read(persistKey));
  useEffect(() => { if (persistKey) try { localStorage.setItem(persistKey + ':pairs', JSON.stringify(swapped)); } catch { /* private mode */ } }, [swapped, persistKey]);
  const base = useMemo(() => (roster.length === 10 ? pairRotation(roster) : null), [roster]);
  const rotation = useMemo<Rotation | null>(() => {
    if (!base) return null;
    const slots = Object.fromEntries(STARTER_SLOTS.map((s) => {
      const [a, b] = base.slots[s];
      if (!swapped[s]) return [s, [a, b]];
      // The weaker one starts: they split it evenly, the better one never drops below half.
      const starter = pairStarterMinutes(roster.find((p) => p.id === b.playerId)!, roster.find((p) => p.id === a.playerId)!);
      return [s, [{ playerId: b.playerId, minutes: starter }, { playerId: a.playerId, minutes: 48 - starter }]];
    })) as Rotation['slots'];
    return { slots, depthChart: Object.fromEntries(STARTER_SLOTS.map((s) => [s, { starter: slots[s][0].playerId, backup: slots[s][1].playerId }])) as Rotation['depthChart'] };
  }, [base, swapped, roster]);

  const valid = !!rotation && !!rosterComplete && !confirmDisabled;
  const reason = confirmDisabled ? confirmDisabledHint : !rosterComplete || !rotation ? 'Finish the draft first.' : undefined;
  useEffect(() => { onStatus?.({ valid, reason }); }, [valid, reason, onStatus]);
  const startersKey = rotation ? STARTER_SLOTS.map((s) => rotation.slots[s][0].playerId).join('|') : '';
  useEffect(() => {
    if (!onStarters || !rotation) return;
    onStarters(Object.fromEntries(STARTER_SLOTS.map((s) => [s, roster.find((p) => p.id === rotation.slots[s][0].playerId)?.playerName])) as Partial<Record<Position, string>>);
  }, [startersKey]); // eslint-disable-line react-hooks/exhaustive-deps
  if (submitRef) submitRef.current = () => { if (valid && rotation) onConfirm(rotation); };

  const byId = (id: string) => roster.find((p) => p.id === id);
  // Before the roster is full: each position's players so far, against the two it needs.
  if (!rotation) {
    return (
      <div className="rotation-builder nt-rot mt mt-live">
        <section>
          <h3>Rotation <span>two per position · 48 minutes a pair</span></h3>
          <div className="mt-rows">
            {STARTER_SLOTS.map((s) => {
              const here = roster.filter((p) => p.primaryPosition === s);
              return (
                <div key={s} className={`mt-row${here.length < 2 ? ' off' : ''}`}>
                  <span className="mt-slot" style={{ width: '2.5em', fontWeight: 700 }}>{s}</span>
                  <span className="mt-name"><b>{here.map((p) => maskName(p.playerName)).join(' · ') || '—'}</b><small>{here.length} of 2</small></span>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    );
  }
  const minutesOf = (s: Position, id: string) => rotation.slots[s].find((x) => x.playerId === id)?.minutes ?? 0;
  const card = (p: PlayerSpan, bench: boolean, s: Position) => {
    const x = info?.(p);
    return (
      <div className={`pr-card${bench ? ' second' : ''}`}>
        <NFace name={p.playerName} className="pr-face" />
        <span className="pr-nm">
          <b>{maskName(p.playerName)}</b>
          <small>
            {p.spanLabel}
            {x ? ` · PRIME ${x.tier}` : ''}
            {p.primaryPosition !== s ? ` · plays ${s}` : ''}
          </small>
        </span>
        {x && (
          <span className="pr-gr" aria-label={`Grades: offense ${x.grades.off}, defense ${x.grades.def}, shooting ${x.grades.sht}, playmaking ${x.grades.ply}, rebounding ${x.grades.reb}`}>
            {[x.grades.off, x.grades.def, x.grades.sht, x.grades.ply, x.grades.reb].map((g, k) => (
              <i key={k} className={gradeTone(g as never)}>{g}</i>
            ))}
          </span>
        )}
        {x && <span className="pr-cap">{x.caps}</span>}
        <span className="pr-min">{minutesOf(s, p.id)} min</span>
      </div>
    );
  };
  const swap = (s: Position) => setSwapped((c) => ({ ...c, [s]: !c[s] }));
  // A phone: the pair one under the other at full width, the same card as the draft list, his minutes under the price.
  if (phone)
    return (
      <div className="pairs">
        {STARTER_SLOTS.map((s) => {
          const two = rotation.slots[s].map((x) => byId(x.playerId)!);
          return (
            <section key={s} className="pr-duo">
              <div className="pr-duo-h">
                <span className="pr-pos">{s}</span>
                <button type="button" className="pr-duo-sw" aria-label={`${s}: swap ${two[0].playerName} and ${two[1].playerName}`} onClick={() => swap(s)}>
                  ⇄ Swap
                </button>
              </div>
              {two.map((p, k) => (
                <PrimeRow key={p.id} span={p} pos={p.primaryPosition !== s ? `plays ${s}` : s} cls={k ? 'second' : undefined} foot={`${minutesOf(s, p.id)} min`} />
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
        const [st, bn] = rotation.slots[s].map((x) => byId(x.playerId)!);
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
      <p className="pr-key">Grades: OFF · DEF · SHT · PLY · REB. Each point of PRIME between the two is a minute more for the better one.</p>
    </div>
  );
}
