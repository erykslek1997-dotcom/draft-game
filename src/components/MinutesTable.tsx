import { memo, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { maskName } from './bombMask';
import type { PlayerSpan, Position } from '../data/schema';
import { STARTER_SLOTS, isRealPositionFit } from '../engine/positions';
import { autoAssignRotation, depthChartFromRotation, rankMinutes, MAX_MINUTES_PER_PLAYER } from '../engine/rotation';
import { maxSustainableMinutes } from '../engine/durability';
import { minutesOf, minutesRotation } from '../engine/minutesRotation';
import { scoreTeam } from '../engine/scoring';
import type { Rotation } from '../engine/types';
import { NFace, spanBand } from '../night/ui';

/**
 * 2026-12-12 (the user: "zamiast depth chartu użytkownik każdemu graczowi przypisuje z tabeli zakładaną liczbę minut i ma
 * podgląd ile jest na danej pozycji"): the player sets each player's minutes a game (±2, at most his durability, 240 in all);
 * the engine lays them on the floor (`minutesRotation`, the judges' own rule) and the five bars show who plays where. The
 * automat's minutes fill the table at the start; the biggest share at a position is its starter.
 */
interface Props {
  roster: PlayerSpan[];
  onConfirm: (rotation: Rotation) => void;
  confirmLabel?: string;
  confirmDisabled?: boolean;
  confirmDisabledHint?: string;
  minMinutes?: { playerId: string; minutes: number; label: string };
  rosterComplete?: boolean;
  persistKey?: string;
  submitRef?: MutableRefObject<(() => void) | null>;
  onStatus?: (status: { valid: boolean; reason?: string }) => void;
  onStarters?: (starters: Partial<Record<Position, string>>) => void;
  showSubmit?: boolean;
}

const TOTAL = 240;
const STEP = 2;

function autoMinutes(roster: PlayerSpan[]): Record<string, number> {
  if (roster.length === 0) return {};
  const m = minutesOf(rankMinutes(roster, autoAssignRotation(roster)));
  return Object.fromEntries(roster.map((p) => [p.id, Math.round(m[p.id] ?? 0)]));
}
const capOf = (p: PlayerSpan) => Math.max(0, Math.round(maxSustainableMinutes(p, MAX_MINUTES_PER_PLAYER)));

function readPersisted(key: string | undefined, roster: PlayerSpan[]): Record<string, number> | null {
  if (!key) return null;
  try {
    const raw = window.localStorage.getItem(`${key}-min`);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { rosterIds: string[]; minutes: Record<string, number> };
    if (saved?.rosterIds?.join('|') !== roster.map((p) => p.id).join('|')) return null;
    return saved.minutes;
  } catch {
    return null;
  }
}

function readLocks(key: string | undefined): Record<string, Position> {
  if (!key) return {};
  try {
    return JSON.parse(window.localStorage.getItem(`${key}-pos`) ?? '{}') as Record<string, Position>;
  } catch {
    return {};
  }
}
/** The positions a player can be pinned to: his own and every one he really plays. */
const pinnable = (p: PlayerSpan): Position[] => [p.primaryPosition as Position, ...STARTER_SLOTS.filter((s) => s !== p.primaryPosition && isRealPositionFit(p, s))];

function MinutesTableComponent({
  roster,
  onConfirm,
  confirmLabel,
  confirmDisabled,
  confirmDisabledHint,
  minMinutes,
  rosterComplete = true,
  persistKey,
  submitRef,
  onStatus,
  onStarters,
  showSubmit = true,
}: Props) {
  const [minutes, setMinutes] = useState<Record<string, number>>(() => readPersisted(persistKey, roster) ?? autoMinutes(roster));
  const [locks, setLocks] = useState<Record<string, Position>>(() => readLocks(persistKey));
  const edited = useRef(false);
  useEffect(() => {
    if (!persistKey) return;
    try {
      window.localStorage.setItem(`${persistKey}-pos`, JSON.stringify(locks));
    } catch {
      // Not kept.
    }
  }, [persistKey, locks]);
  function cyclePos(p: PlayerSpan) {
    const opts = pinnable(p);
    const cur = locks[p.id];
    const next = cur === undefined ? opts[0] : opts[opts.indexOf(cur) + 1];
    setLocks((l) => {
      const n = { ...l };
      if (next) n[p.id] = next;
      else delete n[p.id];
      return n;
    });
  }

  useEffect(() => {
    if (!persistKey) return;
    try {
      window.localStorage.setItem(`${persistKey}-min`, JSON.stringify({ rosterIds: roster.map((p) => p.id), minutes }));
    } catch {
      // Not kept — edits still work this session.
    }
  }, [persistKey, roster, minutes]);

  // While the draft runs, and once it is done unless the player set minutes by hand, the automat fills the table; a player
  // whose years changed keeps his minutes.
  const prevRoster = useRef(roster);
  useEffect(() => {
    const prev = prevRoster.current;
    prevRoster.current = roster;
    if (prev === roster) return;
    if (!edited.current) {
      setMinutes(autoMinutes(roster));
      return;
    }
    const byName = new Map(prev.map((p) => [p.playerName, p.id]));
    setMinutes((cur) => Object.fromEntries(roster.map((p) => [p.id, cur[p.id] ?? cur[byName.get(p.playerName) ?? ''] ?? 0])));
  }, [roster]);

  const total = roster.reduce((s, p) => s + (minutes[p.id] ?? 0), 0);
  const over = roster.filter((p) => (minutes[p.id] ?? 0) > capOf(p));
  const { rotation, unplaced } = useMemo(() => minutesRotation(roster, minutes, locks), [roster, minutes, locks]);
  const bombShort = minMinutes && roster.some((p) => p.id === minMinutes.playerId) && (minutes[minMinutes.playerId] ?? 0) < minMinutes.minutes ? minMinutes : null;
  const valid = rosterComplete && total === TOTAL && over.length === 0 && unplaced === 0 && !bombShort;

  const rating = useMemo(() => {
    if (!valid) return null;
    const team = (r: Rotation) => scoreTeam({ id: 'mt', name: '', draftSlot: 0, isHuman: false, roster, rotation: r }).overallExact;
    const mine = team(rotation);
    const auto = team(minutesRotation(roster, autoMinutes(roster)).rotation);
    return { mine, diff: mine - auto };
  }, [valid, roster, rotation]);

  const reason = confirmDisabled
    ? confirmDisabledHint
    : !rosterComplete
      ? 'Finish the draft first.'
      : total !== TOTAL
        ? `The minutes add up to ${total} — a game has ${TOTAL} (${total > TOTAL ? `${total - TOTAL} too many` : `${TOTAL - total} left to give`}).`
        : over.length > 0
          ? `Past what his body allows: ${over.map((p) => `${maskName(p.playerName)} (max ${capOf(p)})`).join(', ')}.`
          : unplaced > 0
            ? `${unplaced} minutes find no position — a pinned player's spot is full, or no one left plays the open one.`
            : bombShort
              ? `${bombShort.label} has to play at least ${bombShort.minutes} minutes.`
              : undefined;

  function handleConfirm() {
    if (!valid) return;
    onConfirm({ ...rotation, depthChart: Object.fromEntries(Object.entries(depthChartFromRotation(roster, rotation)).map(([s, e]) => [s, { starter: e.starter, backup: e.backup, rotation: e.rotation ?? e.emergency }])) as Rotation['depthChart'] });
  }
  if (submitRef) submitRef.current = handleConfirm;
  useEffect(() => {
    onStatus?.({ valid: valid && !confirmDisabled, reason });
  }, [valid, confirmDisabled, reason, onStatus]);
  const startersKey = STARTER_SLOTS.map((s) => roster.find((p) => p.id === (rotation.slots[s] ?? [])[0]?.playerId)?.playerName ?? '').join('|');
  useEffect(() => {
    if (!onStarters) return;
    const names = startersKey.split('|');
    onStarters(Object.fromEntries(STARTER_SLOTS.map((s, i) => [s, names[i]]).filter(([, n]) => n)) as Partial<Record<Position, string>>);
  }, [startersKey, onStarters]);

  function set(id: string, value: number, cap: number) {
    edited.current = true;
    setMinutes((cur) => ({ ...cur, [id]: Math.max(0, Math.min(cap, value)) }));
  }

  const nameOf = (id: string) => maskName(roster.find((p) => p.id === id)?.playerName ?? '').split(' ').at(-1) ?? '';
  const sorted = [...roster].sort((a, b) => (minutes[b.id] ?? 0) - (minutes[a.id] ?? 0));

  return (
    <div className={`rotation-builder nt-rot mt${rosterComplete ? '' : ' mt-live'}`}>
      <section>
        <h3>
          Minutes
          <span>
            <em className={total === TOTAL ? 'dc-good' : 'dc-bad'}>
              {total} / {TOTAL}
            </em>
            {rating && (
              <>
                {' '}· Team rating {rating.mine.toFixed(1)}{' '}
                <em className={rating.diff < -0.05 ? 'dc-bad' : 'dc-good'}>
                  {rating.diff >= 0 ? '+' : ''}
                  {rating.diff.toFixed(1)} vs auto
                </em>
              </>
            )}
          </span>
        </h3>
        <div className="mt-pos" aria-label="Minutes by position">
          {STARTER_SLOTS.map((s) => {
            const list = rotation.slots[s] ?? [];
            const sum = list.reduce((a, x) => a + x.minutes, 0);
            const oop = list.some((x) => { const p = roster.find((q) => q.id === x.playerId); return p && !isRealPositionFit(p, s) && x.minutes >= 4; });
            return (
              <div key={s} className={`mt-bar${sum < 48 ? ' short' : ''}${oop ? ' oop' : ''}`}>
                <span className="mt-slot">{s}</span>
                <span className="mt-fill">
                  {list.map((x) => (
                    <i key={x.playerId} style={{ flexGrow: x.minutes, background: spanBand(roster.find((p) => p.id === x.playerId)!).color }} title={`${nameOf(x.playerId)} ${x.minutes}`}>
                      {x.minutes >= 8 ? `${nameOf(x.playerId)} ${x.minutes}` : ''}
                    </i>
                  ))}
                  {sum < 48 && <i className="mt-gap" style={{ flexGrow: 48 - sum }} />}
                </span>
                <b>{sum}</b>
              </div>
            );
          })}
        </div>
        <div className="mt-rows">
          {sorted.map((p) => {
            const m = minutes[p.id] ?? 0;
            const cap = capOf(p);
            return (
              <div key={p.id} className={`mt-row${m > cap ? ' bad' : ''}${m === 0 ? ' off' : ''}`}>
                <i className="dc-band" style={{ background: spanBand(p).color }} aria-hidden />
                <NFace name={p.playerName} className="dc-face" />
                <span className="mt-name">
                  <b>{maskName(p.playerName)}</b>
                  <small>
                    <button
                      type="button"
                      className={`mt-pin${locks[p.id] ? ' on' : ''}`}
                      aria-label={`${p.playerName} position: ${locks[p.id] ?? 'auto'} — tap to change`}
                      onClick={() => cyclePos(p)}
                    >
                      {locks[p.id] ?? `${p.primaryPosition} auto`}
                    </button>{' '}
                    · {p.spanLabel} · max {cap}
                  </small>
                </span>
                <span className="mt-step">
                  <button type="button" aria-label={`${p.playerName} minus ${STEP}`} disabled={m <= 0} onClick={() => set(p.id, m - STEP, cap)}>
                    −
                  </button>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={cap}
                    value={m}
                    aria-label={`${p.playerName} minutes`}
                    onChange={(e) => set(p.id, Math.round(Number(e.target.value) || 0), cap)}
                  />
                  <button type="button" aria-label={`${p.playerName} plus ${STEP}`} disabled={m >= cap} onClick={() => set(p.id, m + STEP, cap)}>
                    +
                  </button>
                </span>
              </div>
            );
          })}
        </div>
        {reason && rosterComplete && <p className="empty-note warn">{reason}</p>}
        <p className="empty-note" style={{ marginTop: 10 }}>
          The bars show where the minutes land: each player at his own position first, the rest where he can really play. The
          biggest share at a position starts there. Tap a player's position to pin all his minutes to one spot.{' '}
          {rosterComplete && (
            <button
              type="button"
              className="lk-inline"
              onClick={() => {
                edited.current = false;
                setLocks({});
                setMinutes(autoMinutes(roster));
              }}
            >
              Fill automatically
            </button>
          )}
        </p>
        {showSubmit && (
          <button type="button" className={`btn ${valid && !confirmDisabled ? 'go' : 'off'}`} disabled={!valid || confirmDisabled} onClick={handleConfirm}>
            {confirmLabel ?? 'Confirm minutes'}
          </button>
        )}
      </section>
    </div>
  );
}

const MinutesTable = memo(MinutesTableComponent);
export default MinutesTable;
