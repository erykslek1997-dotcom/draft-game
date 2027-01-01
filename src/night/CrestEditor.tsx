import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { collection, onCollection } from '../components/collection';
import { TEAM_KITS } from '../components/teamKits';
import { FULL_COLLECTION_FOR_PREVIEW } from '../components/testingFlags';
import { TeamLogo } from '../components/TeamLogo';
import {
  CREST_KITS,
  CREST_PALETTE,
  CREST_PATTERNS,
  CREST_SHAPES,
  SYMBOL_GROUPS,
  contrastRatio,
  generateCrest,
  randomPart,
  readableOn,
} from '../components/teamLogoKit';
import { franchiseByName, initialsCode, readMyCrest, saveMyCrest, type FranchiseLogo } from '../data/franchises';

type Tab = 'shape' | 'pattern' | 'symbol' | 'colors';
type Role = 'field' | 'accent' | 'rim' | 'stripe';
const ROLES: { id: Role; label: string }[] = [
  { id: 'field', label: 'Field' },
  { id: 'accent', label: 'Symbol' },
  { id: 'rim', label: 'Rim' },
  { id: 'stripe', label: 'Pattern' },
];

/** The crest the player has now: their saved one, else the name's own (a pool franchise's, or generated). */
export function currentCrest(teamName: string): FranchiseLogo {
  const mine = readMyCrest();
  return mine && mine.name === teamName ? mine.logo : generateCrest(teamName);
}

/** The teams whose top twelve is yours in The Collection: their colours and patterns are open to your crest. */
function useGoldTeams(): string[] {
  const men = useSyncExternalStore(onCollection, collection).men, [twelve, setTwelve] = useState<Record<string, string[]>>({});
  useEffect(() => void import('../data/topTwelve.json').then((m) => setTwelve(m.default)).catch(() => {}), []);
  return useMemo(() => Object.entries(twelve).filter(([code, l]) => TEAM_KITS[code] && (FULL_COLLECTION_FOR_PREVIEW || l.every((n) => men[n]))).map(([code]) => code), [men, twelve]);
}

/**
 * 2026-12-09 (Eryk: "edytor w okienku, duża możliwość customizacji"): your team in the "You" window.
 * Any name; the crest built from our parts (22 shapes, 14 patterns, 115 symbols in five groups),
 * a palette and ready kits, your own colours, dice for the whole crest or one part, and a contrast
 * hint. Saved in this browser with the name, and shown wherever a rival's crest is.
 */
export function CrestEditor({ teamName, onTeamName, onRandomTeam }: { teamName: string; onTeamName: (name: string) => void; onRandomTeam: () => void }) {
  const [draft, setDraft] = useState(teamName);
  const [logo, setLogo] = useState<FranchiseLogo>(() => currentCrest(teamName));
  const [tab, setTab] = useState<Tab>('symbol');
  const [group, setGroup] = useState(SYMBOL_GROUPS[0].id);
  const [role, setRole] = useState<Role>('field');
  useEffect(() => {
    setDraft(teamName);
    setLogo(currentCrest(teamName));
  }, [teamName]);

  const gold = useGoldTeams();
  const code = franchiseByName(teamName)?.code ?? initialsCode(teamName);
  const set = (patch: Partial<FranchiseLogo>) => {
    const next = { ...logo, ...patch };
    if (next.stripe === undefined) delete next.stripe;
    setLogo(next);
    saveMyCrest({ name: teamName, logo: next, designed: true });
  };
  const commitName = () => {
    const name = draft.trim().replace(/\s+/g, ' ');
    if (name.length >= 2 && name !== teamName) onTeamName(name);
    else setDraft(teamName);
  };
  const colorOf = (r: Role) => (r === 'stripe' ? logo.stripe : logo[r]);
  const setColor = (r: Role, c: string | undefined) => set(r === 'stripe' ? { stripe: c } : { [r]: c });
  const weak = contrastRatio(logo.field, logo.accent) < 2.2;
  const tile = (l: FranchiseLogo, key: string, on: boolean, onPick: () => void, label: string) => (
    <button key={key} type="button" className={`ce-tile${on ? ' on' : ''}`} onClick={onPick} aria-pressed={on} title={label} aria-label={label}>
      <TeamLogo name={teamName} logo={l} code={code} size={44} />
    </button>
  );
  const dice = () => {
    if (tab === 'shape') set({ shape: randomPart.shape() });
    else if (tab === 'pattern') set({ pattern: randomPart.pattern() });
    else if (tab === 'symbol') set({ symbol: randomPart.symbol() });
    else {
      const [field, accent, rim] = randomPart.colors();
      set({ field, accent, rim, stripe: undefined });
    }
  };

  return (
    <section className="ce" aria-label="Your team">
      <span className="m2-tl">Your team</span>
      <div className="ce-top">
        <TeamLogo name={teamName} logo={logo} code={code} size={104} className="ce-big" />
        <div className="ce-id">
          <input
            value={draft}
            maxLength={28}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
            aria-label="Team name"
            spellCheck={false}
          />
          <span className="ce-code">{code}</span>
          <span className="ce-acts">
            <button type="button" onClick={() => set({ ...generateCrest(teamName, Math.random), stripe: undefined })}>Shuffle crest</button>
            <button type="button" onClick={onRandomTeam}>Random team</button>
          </span>
        </div>
      </div>

      <div className="ce-tabs" role="tablist">
        {(['shape', 'pattern', 'symbol', 'colors'] as Tab[]).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
        <button type="button" className="ce-dice" onClick={dice} title={`A random ${tab === 'colors' ? 'colour kit' : tab}`} aria-label={`A random ${tab}`}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <rect x="3.5" y="3.5" width="17" height="17" rx="3.5" />
            <circle cx="8.5" cy="8.5" r="1.2" fill="currentColor" />
            <circle cx="15.5" cy="15.5" r="1.2" fill="currentColor" />
            <circle cx="12" cy="12" r="1.2" fill="currentColor" />
          </svg>
        </button>
      </div>

      {tab === 'shape' && <div className="ce-grid">{CREST_SHAPES.map((s) => tile({ ...logo, shape: s }, s, logo.shape === s, () => set({ shape: s }), s))}</div>}
      {tab === 'pattern' && <div className="ce-grid">{[...gold.map((c) => TEAM_KITS[c].pattern), ...CREST_PATTERNS].map((p) => tile({ ...logo, pattern: p, symbol: 'none' }, p, logo.pattern === p, () => set({ pattern: p }), p))}</div>}
      {tab === 'symbol' && (
        <>
          <div className="ce-chips">
            {SYMBOL_GROUPS.map((g) => (
              <button key={g.id} type="button" aria-pressed={group === g.id} onClick={() => setGroup(g.id)}>
                {g.label}
              </button>
            ))}
          </div>
          <div className="ce-grid">
            {SYMBOL_GROUPS.find((g) => g.id === group)!.symbols.map((s) => tile({ ...logo, symbol: s }, s, logo.symbol === s, () => set({ symbol: s }), s))}
          </div>
        </>
      )}
      {tab === 'colors' && (
        <div className="ce-colors">
          <span className="ce-lab">From The Collection</span>
          {gold.length ? (
            <div className="ce-kits">
              {gold.map((c) => {
                const { field, accent, rim, pattern } = TEAM_KITS[c];
                return (
                  <button key={c} type="button" className="ce-kit" onClick={() => set({ field, accent, rim, pattern, stripe: undefined })} title={c} aria-label={`The colours and pattern of ${c}`}>
                    <i style={{ background: field }} />
                    <i style={{ background: accent }} />
                    <i style={{ background: rim }} />
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="ce-note">Collect the top twelve of a team and its colours and pattern come here.</p>
          )}
          <span className="ce-lab">Kits</span>
          <div className="ce-kits">
            {CREST_KITS.map(([field, accent, rim], i) => (
              <button key={i} type="button" className="ce-kit" onClick={() => set({ field, accent, rim, stripe: undefined })} aria-label={`Colour kit ${i + 1}`}>
                <i style={{ background: field }} />
                <i style={{ background: accent }} />
                <i style={{ background: rim }} />
              </button>
            ))}
          </div>
          <div className="ce-roles">
            {ROLES.map((r) => (
              <button key={r.id} type="button" aria-pressed={role === r.id} onClick={() => setRole(r.id)}>
                <i style={{ background: colorOf(r.id) ?? 'transparent' }} className={colorOf(r.id) ? undefined : 'auto'} />
                {r.label}
              </button>
            ))}
            <button type="button" className="ce-swap" onClick={() => set({ field: logo.accent, accent: logo.field })} title="Swap field and symbol">
              ⇄ Swap
            </button>
          </div>
          <div className="ce-pal">
            {role === 'stripe' && (
              <button type="button" className={`ce-sw auto${logo.stripe ? '' : ' on'}`} onClick={() => setColor('stripe', undefined)} title="Auto: a shade of the field">
                Auto
              </button>
            )}
            {CREST_PALETTE.map((c) => (
              <button key={c} type="button" className={`ce-sw${colorOf(role) === c ? ' on' : ''}`} style={{ background: c }} onClick={() => setColor(role, c)} aria-label={c} title={c} />
            ))}
            <label className="ce-sw ce-own" title="Your own colour">
              <input type="color" value={colorOf(role) ?? logo.field} onChange={(e) => setColor(role, e.target.value)} aria-label="Your own colour" />
              +
            </label>
          </div>
          {weak && (
            <p className="ce-warn">
              The symbol is hard to see on this field.{' '}
              <button type="button" onClick={() => set({ accent: readableOn(logo.field) })}>
                Fix it
              </button>
            </p>
          )}
        </div>
      )}
    </section>
  );
}
