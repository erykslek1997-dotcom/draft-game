import { memo, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { maskName } from './bombMask';
import type { PlayerSpan, Position } from '../data/schema';
import { STARTER_SLOTS, isRealPositionFit, positionFitMultiplier } from '../engine/positions';
import { autoAssignRotation, depthChartFromRotation, DC_MAX_SLOTS, DC_MAX_ALL, type DepthChart, type DepthChartEntry } from '../engine/rotation';
import { chartLegal, chartRotation, chartScore } from '../engine/depthChart';
import type { Rotation } from '../engine/types';
import { effectiveTalent } from '../engine/grades';
import { NFace, spanBand } from '../night/ui';

/**
 * 2026-12-09 (`DC`, the user: "zamiast minut gracz podaje startera, głównego zmiennika i awaryjnego"): the depth chart
 * replaces the minutes editor. Per position: a starter, a backup and an emergency man (the engine's third role, short
 * minutes); a player holds roles at two positions at most. No minutes are shown — the engine sets them from the roles,
 * and the season sim moves them game by game. The rating is read off this chart, next to the automat's.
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

const ROLES: { key: keyof DepthChartEntry; label: string }[] = [
  { key: 'starter', label: 'Starter' },
  { key: 'backup', label: 'Backup' },
  { key: 'rotation', label: 'Emergency' },
];

function emptyChart(): DepthChart {
  return Object.fromEntries(STARTER_SLOTS.map((s) => [s, {}])) as DepthChart;
}

/** The automat's chart; an emergency role it left open takes the best player who can play there and still has a
 * free position (2026-12-09, the user: empty emergency spots), kept only while the chart stays legal. */
function autoChart(roster: PlayerSpan[]): DepthChart {
  const chart = depthChartFromRotation(roster, autoAssignRotation(roster));
  // The engine's hidden `emergency` pick fills the screen's Emergency column (`rotation`) where it is open.
  for (const slot of STARTER_SLOTS) {
    const { emergency, ...rest } = chart[slot];
    chart[slot] = rest.rotation || !emergency ? rest : { ...rest, rotation: emergency };
  }
  const tal = (p: PlayerSpan) => effectiveTalent(p);
  for (const slot of STARTER_SLOTS) {
    if (chart[slot].rotation) continue;
    const here = new Set([chart[slot].starter, chart[slot].backup]);
    for (const p of [...roster].sort((a, b) => Number(isRealPositionFit(b, slot)) - Number(isRealPositionFit(a, slot)) || tal(b) - tal(a))) {
      if (here.has(p.id) || positionFitMultiplier(p, slot) <= 0 || slotsOf(chart, p.id).length >= DC_MAX_SLOTS) continue;
      const trial = { ...chart, [slot]: { ...chart[slot], rotation: p.id } } as DepthChart;
      if (chartLegal(roster, trial)) { chart[slot] = trial[slot]; break; }
    }
  }
  return chart;
}

function readPersisted(key: string | undefined, roster: PlayerSpan[]): DepthChart | null {
  if (!key) return null;
  try {
    const raw = window.localStorage.getItem(`${key}-dc`);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { rosterIds: string[]; chart: DepthChart };
    if (saved?.rosterIds?.join('|') !== roster.map((p) => p.id).join('|')) return null;
    return STARTER_SLOTS.every((s) => saved.chart?.[s]) ? saved.chart : null;
  } catch {
    return null;
  }
}

/** While the draft runs, a newly drafted player takes the first empty role at his own position. */
function placeDrafted(chart: DepthChart, players: PlayerSpan[]): boolean {
  let changed = false;
  const placed = new Set(STARTER_SLOTS.flatMap((s) => ROLES.map((r) => chart[s][r.key])));
  for (const p of players) {
    if (placed.has(p.id)) continue;
    const spots = [p.primaryPosition, ...(p.secondaryPositions ?? [])].filter((x): x is Position => STARTER_SLOTS.includes(x as Position));
    for (const role of ROLES) {
      const slot = spots.find((s) => !chart[s][role.key]);
      if (slot) { chart[slot] = { ...chart[slot], [role.key]: p.id }; changed = true; placed.add(p.id); break; }
    }
  }
  return changed;
}

function slotsOf(chart: DepthChart, id: string): Position[] {
  return STARTER_SLOTS.filter((s) => ROLES.some((r) => chart[s][r.key] === id));
}

function DepthChartBuilderComponent({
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
  const [chart, setChart] = useState<DepthChart>(() => {
    const saved = readPersisted(persistKey, roster);
    if (saved) return saved;
    if (rosterComplete) return autoChart(roster);
    const c = emptyChart();
    placeDrafted(c, roster);
    return c;
  });
  const [picker, setPicker] = useState<{ slot: Position; role: keyof DepthChartEntry } | null>(null);
  const edited = useRef(false);

  useEffect(() => {
    if (!persistKey) return;
    try {
      window.localStorage.setItem(`${persistKey}-dc`, JSON.stringify({ rosterIds: roster.map((p) => p.id), chart }));
    } catch {
      // Not kept — edits still work this session.
    }
  }, [persistKey, roster, chart]);

  // A player whose years changed keeps his roles; a player who left empties them; a new pick takes an open role.
  const prevRoster = useRef(roster);
  useEffect(() => {
    const prev = prevRoster.current;
    prevRoster.current = roster;
    if (prev === roster) return;
    const ids = new Set(roster.map((p) => p.id));
    const idByName = new Map(roster.map((p) => [p.playerName, p.id]));
    const nameById = new Map(prev.map((p) => [p.id, p.playerName]));
    setChart((cur) => {
      const next = { ...cur } as DepthChart;
      for (const s of STARTER_SLOTS) {
        const e = { ...cur[s] };
        for (const r of ROLES) {
          const id = e[r.key];
          if (id && !ids.has(id)) e[r.key] = idByName.get(nameById.get(id) ?? '') ?? undefined;
        }
        next[s] = e;
      }
      if (!rosterComplete) {
        const prevNames = new Set(prev.map((p) => p.playerName));
        placeDrafted(next, roster.filter((p) => !prevNames.has(p.playerName)));
      }
      return next;
    });
  }, [roster, rosterComplete]);

  // The roster completes: the automat fills the chart unless the player already set it by hand.
  useEffect(() => {
    if (rosterComplete && !edited.current) setChart(autoChart(roster));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rosterComplete]);

  function assign(slot: Position, role: keyof DepthChartEntry, id: string | undefined) {
    edited.current = true;
    setChart((cur) => {
      const next = { ...cur, [slot]: { ...cur[slot] } } as DepthChart;
      const prev = next[slot][role];
      // A player moved within the position swaps with whoever held the role.
      const other = ROLES.find((r) => r.key !== role && next[slot][r.key] === id);
      next[slot][role] = id;
      if (other) next[slot][other.key] = prev;
      // A new starter leaves the other positions he started at; that start goes to the player he replaced.
      if (id && role === 'starter') {
        for (const s of STARTER_SLOTS) if (s !== slot && next[s].starter === id) next[s] = { ...next[s], starter: prev };
      }
      return next;
    });
  }

  const nameOf = (id?: string) => (id ? maskName(roster.find((p) => p.id === id)?.playerName ?? '') : '');
  const starters = STARTER_SLOTS.map((s) => chart[s].starter);
  const missingStarter = STARTER_SLOTS.filter((s) => !chart[s].starter);
  // The emergency role (foul trouble only) does not count toward the limit.
  const coreSlotsOf = (id: string) => STARTER_SLOTS.filter((s) => chart[s].starter === id || chart[s].backup === id);
  const overSlots = roster.filter((p) => coreSlotsOf(p.id).length > DC_MAX_SLOTS);
  // Emergency included, a player is listed at `DC_MAX_ALL` positions at most (the user, 2026-12-10).
  const overAll = roster.filter((p) => STARTER_SLOTS.filter((s) => chart[s].starter === p.id || chart[s].backup === p.id || chart[s].rotation === p.id).length > DC_MAX_ALL);
  const dupStarters = new Set(starters.filter(Boolean)).size !== starters.filter(Boolean).length;
  const legal = rosterComplete && missingStarter.length === 0 && overSlots.length === 0 && overAll.length === 0 && !dupStarters && chartLegal(roster, chart, false);
  const rotation = useMemo(() => (legal ? chartRotation(roster, chart) : null), [legal, roster, chart]);
  const bombShort =
    minMinutes && rotation && roster.some((p) => p.id === minMinutes.playerId) && !STARTER_SLOTS.some((s) => chart[s].starter === minMinutes.playerId || chart[s].backup === minMinutes.playerId)
      ? minMinutes
      : null;
  const valid = legal && !bombShort;

  const rating = useMemo(() => {
    if (!legal) return null;
    const mine = chartScore(roster, chart);
    const auto = chartScore(roster, autoChart(roster));
    return { mine, diff: mine - auto };
  }, [legal, roster, chart]);

  const reason = confirmDisabled
    ? confirmDisabledHint
    : !rosterComplete
      ? 'Finish the draft first.'
      : missingStarter.length > 0
        ? `Every position needs a starter — still open: ${missingStarter.join(', ')}.`
        : dupStarters
          ? 'A player can start at one position only.'
          : overSlots.length > 0
            ? `A player starts or backs up at ${DC_MAX_SLOTS} positions at most: ${overSlots.map((p) => maskName(p.playerName)).join(', ')}.`
            : overAll.length > 0
              ? `A player is listed at ${DC_MAX_ALL} positions at most, emergency included: ${overAll.map((p) => maskName(p.playerName)).join(', ')}.`
            : !legal
              ? 'Every position needs a starter.'
              : bombShort
                ? `${bombShort.label} has to start or be a backup.`
                : undefined;

  function handleConfirm() {
    if (!valid || !rotation) return;
    onConfirm({ ...rotation, depthChart: Object.fromEntries(STARTER_SLOTS.map((s) => [s, { starter: chart[s].starter, backup: chart[s].backup, rotation: chart[s].rotation }])) as Rotation['depthChart'] });
  }
  if (submitRef) submitRef.current = handleConfirm;
  useEffect(() => {
    onStatus?.({ valid: valid && !confirmDisabled, reason });
  }, [valid, confirmDisabled, reason, onStatus]);
  const startersKey = STARTER_SLOTS.map((s) => roster.find((p) => p.id === chart[s].starter)?.playerName ?? '').join('|');
  useEffect(() => {
    if (!onStarters) return;
    const names = startersKey.split('|');
    onStarters(Object.fromEntries(STARTER_SLOTS.map((s, i) => [s, names[i]]).filter(([, n]) => n)) as Partial<Record<Position, string>>);
  }, [startersKey, onStarters]);

  const unused = roster.filter((p) => slotsOf(chart, p.id).length === 0);

  return (
    <div className={`rotation-builder nt-rot dc${rosterComplete ? '' : ' dc-live'}`}>
      <section>
        <h3>
          Depth chart
          <span>
            {rating ? (
              <>
                Overall {rating.mine.toFixed(1)} ·{' '}
                <em className={rating.diff < -0.05 ? 'dc-bad' : 'dc-good'}>
                  {rating.diff >= 0 ? '+' : ''}
                  {rating.diff.toFixed(1)} vs auto
                </em>
              </>
            ) : rosterComplete ? (
              'not ready'
            ) : (
              'fills as you draft'
            )}
          </span>
        </h3>
        <div className="dc-grid">
          <span />
          {ROLES.map((r) => (
            <span key={r.key} className="dc-h">
              {r.label}
            </span>
          ))}
          {STARTER_SLOTS.map((slot) => (
            <div key={slot} className="dc-row">
              <span className="r3p">{slot}</span>
              {ROLES.map((r) => {
                const id = chart[slot][r.key];
                const p = roster.find((x) => x.id === id);
                const off = p && !isRealPositionFit(p, slot);
                const open = picker?.slot === slot && picker.role === r.key;
                return (
                  <button
                    key={r.key}
                    type="button"
                    className={`dc-cell${r.key === 'starter' ? ' st' : r.key === 'rotation' ? ' em' : ''}${open ? ' sel' : ''}${off ? ' oop' : ''}${id ? '' : ' empty'}`}
                    onClick={() => setPicker(open ? null : { slot, role: r.key })}
                  >
                    {p ? (
                      <>
                        {/* 2026-12-09 (Eryk: "ładniej, z twarzami"): face, name, team band on the left edge */}
                        <i className="dc-band" style={{ background: spanBand(p).color }} aria-hidden />
                        <NFace name={p.playerName} className="dc-face" />
                        <span className="dc-txt">
                          <b>{nameOf(p.id)}</b>
                          <small>{off ? 'out of position' : `${p.primaryPosition} · ${p.spanLabel}`}</small>
                        </span>
                      </>
                    ) : (
                      <b>{r.key === 'starter' ? 'Choose a starter' : '+'}</b>
                    )}
                  </button>
                );
              })}
              {picker?.slot === slot && (
                <div className="swap dc-swap" role="listbox" aria-label={`${slot}: ${picker.role}`}>
                  <span className="pop-h">
                    {slot} · {ROLES.find((r) => r.key === picker.role)?.label}
                  </span>
                  {/* 2026-12-09 (the user: Jalen Williams as an emergency PG could not be picked): everyone is listed;
                      the engine still charges for the position. */}
                  {[...roster]
                    .sort((a, b) => Number(isRealPositionFit(b, slot)) - Number(isRealPositionFit(a, slot)) || positionFitMultiplier(b, slot) - positionFitMultiplier(a, slot))
                    .map((p) => {
                      const at = slotsOf(chart, p.id).filter((s) => s !== slot);
                      const fits = isRealPositionFit(p, slot);
                      const far = positionFitMultiplier(p, slot) <= 0;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          role="option"
                          aria-selected={chart[slot][picker.role] === p.id}
                          className={`pop-r${chart[slot][picker.role] === p.id ? ' on' : ''}`}
                          onClick={() => {
                            assign(slot, picker.role, p.id);
                            setPicker(null);
                          }}
                        >
                          <b>{maskName(p.playerName)}</b>
                          <small>{p.primaryPosition}</small>
                          <span className={`fit${fits ? '' : ' bad'}`}>{fits ? 'fits' : far ? 'far out of position' : 'out of position'}</span>
                          <span className="now">{at.length ? `also at ${at.join(', ')}` : 'free'}</span>
                        </button>
                      );
                    })}
                  {picker.role !== 'starter' && chart[slot][picker.role] && (
                    <button type="button" className="pop-r pop-out" onClick={() => { assign(slot, picker.role, undefined); setPicker(null); }}>
                      <b>Leave empty</b>
                      <small />
                      <span className="fit" />
                      <span className="now" />
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
        {unused.length > 0 && rosterComplete && (
          <p className="empty-note">Not in the depth chart: {unused.map((p) => maskName(p.playerName)).join(', ')}. They come in only in foul trouble.</p>
        )}
        {reason && rosterComplete && <p className="empty-note warn">{reason}</p>}
        <p className="empty-note" style={{ marginTop: 10 }}>
          No minutes to set: starters play the most, backups next, the emergency man least; the season sim adjusts them game by game.{' '}
          {rosterComplete && (
            <button
              type="button"
              className="lk-inline"
              onClick={() => {
                edited.current = false;
                setChart(autoChart(roster));
                setPicker(null);
              }}
            >
              Fill automatically
            </button>
          )}
        </p>
        {showSubmit && (
          <button type="button" className={`btn ${valid && !confirmDisabled ? 'go' : 'off'}`} disabled={!valid || confirmDisabled} onClick={handleConfirm}>
            {confirmLabel ?? 'Confirm depth chart'}
          </button>
        )}
      </section>
    </div>
  );
}

const DepthChartBuilder = memo(DepthChartBuilderComponent);
export default DepthChartBuilder;
