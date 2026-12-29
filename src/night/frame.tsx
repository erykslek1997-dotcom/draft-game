import { Suspense, createContext, lazy, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode, type RefObject } from 'react';
import type { PlayerSpan, Position } from '../data/schema';
import { useBack } from './back';
import { getSettings, reducedMotion } from '../settings';
import './index.css';

/**
 * The light half of the night edition's building blocks: the page frame, the masthead, the tally,
 * section heads, buttons, the prompt and the dialog. No player data, so the menu can use them
 * without pulling the engine in (see App.tsx's lazy-loading notes). The player pieces live in
 * `ui.tsx`, which re-exports these.
 */

export const SLOTS: Position[] = ['PG', 'SG', 'SF', 'PF', 'C'];
export const SLOT_NAME: Record<Position, string> = { PG: 'Point guard', SG: 'Shooting guard', SF: 'Small forward', PF: 'Power forward', C: 'Center' };

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

/** The cap coin in front of a price. */
export const CapI = () => <i className="capi" aria-hidden />;

// Caps always carry one decimal, so a column of them lines up ("19.0" next to "22.5"; playtest 2026-10-22).
export const fmtCaps = (v: number) => (Math.round(v * 10) / 10).toFixed(1);

const PHONE = '(max-width: 600px)';
/** A phone's width, live: for a list that draws something else there, not just smaller. */
export function usePhone(): boolean {
  return useSyncExternalStore(
    (done) => {
      const q = window.matchMedia(PHONE);
      q.addEventListener('change', done);
      return () => q.removeEventListener('change', done);
    },
    () => window.matchMedia(PHONE).matches,
    () => false,
  );
}

let measureCtx: CanvasRenderingContext2D | null | undefined;
/** How wide `text` sets in `el`'s font, in CSS pixels. */
function textWidth(text: string, el: HTMLElement): number {
  const cs = getComputedStyle(el);
  if (measureCtx === undefined) measureCtx = document.createElement('canvas').getContext('2d');
  if (!measureCtx) return text.length * parseFloat(cs.fontSize) * 0.55;
  measureCtx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const spacing = parseFloat(cs.letterSpacing) || 0;
  return measureCtx.measureText(cs.textTransform === 'uppercase' ? text.toUpperCase() : text).width + spacing * text.length;
}

/**
 * A name in the first of its `forms` that fits the room it has (2026-11-12, the user: "S. G.
 * Alexander i W. Chamberlain na desktopie się nie mieści?"): a wide desktop card says
 * "W. Chamberlain", a phone's narrow one "Wilt". The span fills its box (`.fit-name` is a block
 * at full width), so the room is the box, never the text in it; it re-measures when the box resizes
 * and once the web fonts are in. Nothing fits → the last form, cut with an ellipsis.
 */
export function FitName({ forms, className, as: Tag = 'span' }: { forms: string[]; className?: string; as?: 'span' | 'b' }) {
  const ref = useRef<HTMLElement>(null);
  const key = forms.join('\u0001');
  const [pick, setPick] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const all = key.split('\u0001');
    let live = true;
    const choose = () => {
      if (!live) return;
      const room = el.clientWidth;
      if (room <= 0) return; // hidden (the other form of a slot's name): measured when it shows
      const k = all.findIndex((f) => textWidth(f, el) <= room + 0.5);
      setPick(k < 0 ? all.length - 1 : k);
    };
    choose();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(choose);
    ro?.observe(el);
    document.fonts?.ready.then(choose).catch(() => {});
    return () => {
      live = false;
      ro?.disconnect();
    };
  }, [key]);
  return (
    <Tag ref={ref as RefObject<HTMLSpanElement>} className={cx('fit-name', className)}>
      {forms[Math.min(pick, forms.length - 1)]}
    </Tag>
  );
}

/** A scouting letter's tone: S and A grades read green, C and below red (the chips, the REPORT column,
 * a player's stretches all say it the same way). */
export const gradeTone = (g: string) => (/^[SA]/.test(g) ? 'hi' : /^[CDF]/.test(g) ? 'lo' : undefined);

/* ---------------- page frame ---------------- */

/** The two columns: the aside (masthead, tally, log, actions) and the main stage. An empty aside
 * gives the main stage the full width. */
/**
 * 2026-10-22, playtest ("fajnie jakbym mógł kliknąć"): a face given its span (`NFace span=`) opens
 * that player's window. A screen with more to say provides its own (the draft: his scouting card
 * with Draft; the season: his season card); every other night screen gets his card to read.
 */
export const FaceContext = createContext<((span: PlayerSpan) => void) | null>(null);
// Lazy: the frame stays free of player data for the menu.
const SpanCard = lazy(() => import('../components/PlayerPeekModal').then((m) => ({ default: m.SpanCard })));

/**
 * One step, one screen (playtest 2026-10-22, the phone: "żeby nie trzeba było scrollować"): when
 * `key` changes, a phone brings the stage's prompt to the top — the cards just dealt, the AI on the
 * clock, your pick coming up. A computer shows it all already.
 */
export function useStepScroll(key: string | number | null | undefined, of = '.prompt') {
  useEffect(() => {
    if (key == null || typeof window === 'undefined' || window.innerWidth > 600) return;
    const t = window.setTimeout(() => {
      const el = document.querySelector<HTMLElement>(`.nt main ${of}`);
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY - 8;
      if (Math.abs(window.scrollY - top) > 24) window.scrollTo({ top, behavior: reducedMotion() ? 'auto' : 'smooth' });
    }, 60);
    return () => window.clearTimeout(t);
  }, [key]);
}

export function NightGame({ aside, children, className, overlay }: { aside?: ReactNode; children: ReactNode; className?: string; overlay?: ReactNode }) {
  const outer = useContext(FaceContext);
  const [card, setCard] = useState<PlayerSpan | null>(null);
  return (
    <FaceContext.Provider value={outer ?? setCard}>
      <div className={cx('nt', className)}>
        <div className={cx('game', !aside && 'solo')}>
          {aside && <aside>{aside}</aside>}
          <main>{children}</main>
        </div>
        {overlay}
        {card && (
          <Suspense fallback={null}>
            <SpanCard span={card} onClose={() => setCard(null)} />
          </Suspense>
        )}
      </div>
    </FaceContext.Provider>
  );
}

export function Mast({ title, sub, daily }: { title: ReactNode; sub: ReactNode; daily?: boolean }) {
  return (
    <div className="mast keep">
      <b className={daily ? 'daily' : undefined}>{title}</b>
      <small>{sub}</small>
    </div>
  );
}

export function Tally({
  you,
  mid,
  ai,
  youK = 'You',
  midK = 'Cap',
  aiK = 'Machine',
  clock,
  name,
  plain,
  small,
}: {
  you: ReactNode;
  mid: ReactNode;
  ai: ReactNode;
  youK?: string;
  midK?: string;
  aiK?: string;
  /** The middle number is a running game clock (red frame). */
  clock?: boolean;
  /** The right side is a team name, not a number. */
  name?: boolean;
  /** The middle number is not the cap (no gold). */
  plain?: boolean;
  /** Smaller numbers, for records like 52–30 (`.tsm`). */
  small?: boolean;
}) {
  // A word in the middle ("Final", "Tip-off", "Semis") sits on the same baseline, a size down.
  const word = typeof mid === 'string' && /[a-z]{3}/i.test(mid) && mid.length > 3;
  const midCls = cx(clock ? 'clock' : plain || midK !== 'Cap' ? 'plain' : undefined, word && !clock && 'word');
  return (
    <div className={small ? 'tally keep tsm' : 'tally keep'}>
      <div className="t">
        <span className="k">{youK}</span>
        <b>{you}</b>
      </div>
      <div className="t mid">
        <span className="k">{midK}</span>
        <b className={midCls}>{mid}</b>
      </div>
      <div className="t ai">
        <span className="k">{aiK}</span>
        <b className={name ? 'name' : undefined}>{ai}</b>
      </div>
    </div>
  );
}

export function CapBar({ used, cap }: { used: number; cap: number }) {
  const pct = cap > 0 ? Math.max(0, Math.min(100, (used / cap) * 100)) : 0;
  return (
    <div className="capbar keep" aria-hidden>
      <i style={{ width: `${pct}%` }} />
    </div>
  );
}

export function SubNote({ children }: { children: ReactNode }) {
  return <p className="sub-note keep">{children}</p>;
}

/** A section head: caps over the cream rule, an italic note on the right. */
export function H3({ children, note, tone }: { children: ReactNode; note?: ReactNode; tone?: 'red' | 'gold' }) {
  return (
    <h3 className={tone}>
      {children}
      {note != null && note !== false && <span>{note}</span>}
    </h3>
  );
}

export function Kv({ k, v, gold, children }: { k: ReactNode; v?: ReactNode; gold?: boolean; children?: ReactNode }) {
  return (
    <div className="kv">
      <span>{k}</span>
      {children ?? <b className={gold ? 'g' : undefined}>{v}</b>}
    </div>
  );
}

export function EmptyNote({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <p className="empty-note" style={style}>
      {children}
    </p>
  );
}

export interface NavLinks {
  onMenu?: () => void;
  onHowTo?: () => void;
  onSettings?: () => void;
  /** The screen has a Main menu button already: the link shows on a phone only, where the buttons
   * stay hidden and the links sit by the masthead (playtest 2026-10-22: no way out on a phone). */
  menuPhoneOnly?: boolean;
  /** What the back link says when it goes somewhere other than the menu ("← Draft"). */
  menuLabel?: string;
}

// On a phone the links become the app bar's icons (‹ on the left, ? and ⚙ on the right); the words
// stay for screen readers. A computer shows the words only.
const LkIcon = ({ d }: { d: ReactNode }) => (
  <svg className="lk-i" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);

export function Links({ onMenu, onHowTo, onSettings, menuPhoneOnly, menuLabel }: NavLinks) {
  return (
    <div className="links">
      {onMenu && (
        <button type="button" className={cx('lk', 'lk-menu', menuPhoneOnly && 'po')} onClick={onMenu} aria-label={menuLabel ?? 'Menu'}>
          <LkIcon d={<path d="M15 6l-6 6 6 6" />} />
          <span className="lk-t">{menuLabel ?? 'Menu'}</span>
        </button>
      )}
      {onHowTo && (
        <button type="button" className="lk lk-how" onClick={onHowTo} aria-label="How to play">
          <LkIcon
            d={
              <>
                <circle cx="12" cy="12" r="9" />
                <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5V14" />
                <path d="M12 17.2h.01" />
              </>
            }
          />
          <span className="lk-t">How to play</span>
        </button>
      )}
      {onSettings && (
        <button type="button" className="lk lk-set" onClick={onSettings} aria-label="Settings">
          <LkIcon
            d={
              <>
                <circle cx="12" cy="12" r="3" />
                <path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" />
              </>
            }
          />
          <span className="lk-t">Settings</span>
        </button>
      )}
    </div>
  );
}

/** The aside's foot: the main buttons, then the quiet links. */
export function Actions({ children, links }: { children?: ReactNode; links?: NavLinks }) {
  return (
    <div className="actions">
      {children}
      {links && <Links {...links} />}
    </div>
  );
}

type BtnKind = 'go' | 'line' | 'off';
export function Btn({
  kind = 'go',
  children,
  onClick,
  disabled,
  className,
  title,
}: {
  kind?: BtnKind;
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
  title?: string;
}) {
  return (
    <button type="button" className={cx('btn', disabled ? 'off' : kind, className)} onClick={onClick} disabled={disabled} title={title}>
      {children}
    </button>
  );
}

/** The big prompt over the stage. The small line above it only when it says something the title doesn't (2026-12-28: it was on
 * every screen); red when something happens now. */
export function Prompt({ eb, title, children, now, tone, className }: { eb?: ReactNode; title: ReactNode; children?: ReactNode; now?: boolean; tone?: 'gold'; className?: string }) {
  return (
    <div className={cx('prompt', className)}>
      {eb != null && <span className={cx('eb', now && 'now', tone)}>{eb}</span>}
      <h2>{title}</h2>
      {children != null && <p>{children}</p>}
    </div>
  );
}

/** A number that runs to its new value instead of jumping there; `from`: where it starts the first time. */
export function Count({ v, of = (x) => String(Math.round(x)), from, ms = 480 }: { v: number; of?: (x: number) => string; from?: number; ms?: number }) {
  const [shown, setShown] = useState(from !== undefined && !reducedMotion() ? from : v), at = useRef(shown);
  useEffect(() => {
    const a = at.current, was = performance.now();
    if (a === v) return;
    let id = 0;
    const step = () => {
      const k = reducedMotion() ? 1 : Math.min(1, (performance.now() - was) / ms);
      at.current = k < 1 ? a + (v - a) * (1 - (1 - k) ** 3) : v;
      setShown(at.current);
      if (k < 1) id = requestAnimationFrame(step);
    };
    step();
    return () => cancelAnimationFrame(id);
  }, [v, ms]);
  return <>{of(shown)}</>;
}

/**
 * 2026-12-24 (the user on Draw Five's "On the clock · Point guard" heading: "jak w drafcie all-time", then "to samo w
 * Mini Draft"): the pick in the All-Time Draft's bar (`PickBar`): the band with the pick and its title, the caps
 * beside it, and one line under them. Red when it's your pick; grey while someone else picks.
 */
export function ClockBar({ eb, title, capsK, caps, ai, full, tags, action, stick, foot, children }: {
  eb?: string;
  title: ReactNode;
  capsK: string;
  caps: ReactNode;
  ai?: boolean;
  /** How much of the cap is spent, 0 to 1: a thin bar under the number. */
  full?: number;
  tags?: ReactNode;
  /** The screen's one button, at the end of the bar (a phone has it in the dock). */
  action?: ReactNode;
  /** The bar stays on top while the page scrolls. */
  stick?: boolean;
  /** `once`: the deck beside the cards says the same, so the bar says it only where there is no deck. */
  foot?: 'once';
  children?: ReactNode;
}) {
  return (
    <section className={cx('pickbar', 'clockbar', ai && 'ai', stick && 'stick')} aria-label={eb ?? (typeof title === 'string' ? title : undefined)}>
      <div className="pb-top">
        <div className="pb-clock">
          {eb && <span className="pb-eb">{eb}</span>}
          <span className={cx('pb-title', typeof title === 'string' && title.length > 16 && 'long')}>{title}</span>
        </div>
        <div className="pb-caps">
          <span className="pb-k">{capsK}</span>
          <span className="pb-v">{caps}</span>
          {full !== undefined && (
            <span className={cx('pb-full', full > 1 && 'over')} aria-hidden>
              <i style={{ width: `${Math.max(0, Math.min(1, full)) * 100}%` }} />
            </span>
          )}
        </div>
        {tags && <div className="pb-tags">{tags}</div>}
        {action && <div className="pb-act">{action}</div>}
      </div>
      {children != null && children !== false && <p className={cx('pb-foot', foot)}>{children}</p>}
    </section>
  );
}

/** A modal over the screen: a dim layer and the dialog (`.dlg` in the mockups). */
export function Dialog({ title, onClose, children, small, className }: { title: ReactNode; onClose?: () => void; children: ReactNode; small?: boolean; className?: string }) {
  useBack(onClose);
  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <>
      <div className="drawer-dim" onClick={onClose} aria-hidden />
      <div className={cx('dlg', small && 'sm', className)} role="dialog" aria-modal="true">
        <div className="dlg-head">
          <h2>{title}</h2>
          {onClose && (
            <button type="button" className="x" aria-label="Close" onClick={onClose}>
              ✕
            </button>
          )}
        </div>
        {children}
      </div>
    </>
  );
}

/** "Tuesday, Oct 21" from "2026-10-21". */
export function dayLabel(day: string, long = false): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'long', month: long ? 'long' : 'short', day: 'numeric' });
}

/** Phone vibration (Settings → Vibration). A no-op where the browser can't. */
export function buzz(pattern: number | number[] = 18): void {
  try {
    if (getSettings().vibration === 'off') return;
    navigator.vibrate?.(pattern);
  } catch {
    /* no vibration */
  }
}

/** One tab of the phone's bottom bar. */
export interface DockTab {
  label: ReactNode;
  onClick: () => void;
  /** The tab you're on. */
  on?: boolean;
  /** A count in a red dot (unread chat). */
  badge?: number;
  /** The screen's main action, in the game's light button colour. */
  go?: boolean;
}

/**
 * The phone's bottom bar (2026-11-12, the user: "takie menu jak na dole … wszędzie to pasuje"):
 * the screen's few destinations under the thumb. Phones only; the desktop keeps its aside.
 */
/** Inside a multiplayer room: every bottom bar gets the room's Chat tab. */
export const RoomDockContext = createContext<{ unread: number; openChat: () => void } | null>(null);

export function PhoneDock({ tabs }: { tabs: DockTab[] }) {
  const room = useContext(RoomDockContext);
  const all = room ? [...tabs, { label: 'Chat', onClick: room.openChat, badge: room.unread }] : tabs;
  // 2026-11-14 (the phone, Brave: "chowa się menu"): the browser's bottom bar slid over the dock.
  // The dock sits above whatever part of the window the visual viewport doesn't show.
  const [gap, setGap] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const fit = () => setGap(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    fit();
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    window.addEventListener('resize', fit);
    return () => {
      vv.removeEventListener('resize', fit);
      vv.removeEventListener('scroll', fit);
      window.removeEventListener('resize', fit);
    };
  }, []);
  return (
    <nav className="ph-dock" aria-label="Screen" style={gap ? { bottom: gap } : undefined}>
      {all.map((t, i) => (
        <button key={i} type="button" className={cx(t.on && 'on', t.go && 'go')} onClick={t.onClick}>
          <span key={typeof t.label === 'string' ? t.label : i}>{t.label}</span>
          {t.badge ? <b>{t.badge}</b> : null}
        </button>
      ))}
    </nav>
  );
}

/** Scrolls a section into view, or to the top when the page doesn't have it. */
export function scrollToSection(id: string): void {
  // A list can stand twice, beside the board on a computer and under it on a phone: go to the one on screen.
  const el = [...document.querySelectorAll<HTMLElement>(`[id="${id}"]`)].find((e) => e.getClientRects().length > 0);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  else window.scrollTo({ top: 0, behavior: 'smooth' });
}
