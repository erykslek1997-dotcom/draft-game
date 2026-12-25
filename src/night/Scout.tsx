import { useState, type CSSProperties } from 'react';
import { TeamLogo } from '../components/TeamLogo';
import { FRANCHISES, franchiseByName, franchiseName } from '../data/franchises';
import { GMS, LEAN_TEXT } from '../data/gms';
import { scoutFiles } from '../online/scouting';
import { Dialog } from './frame';
import { leagueColors } from './league';
import { bandInk } from './color';
import './leagues.css';

/**
 * 2026-12-25, the scouting files (the user: rivals' styles may show "jak będzie to ciekawe zaprojektowane"): each rival
 * GM on one sheet: who he is and what he says at once, what he drafts for and what he leaves on the board blacked out until
 * you have finished a draft against him. Everything on it is true of his picks (engine/leagueAi.ts reads the same leans).
 */
export const gmAlias = (teamName: string): string | undefined => GMS[franchiseByName(teamName)?.code ?? '']?.alias;

const Black = ({ n }: { n: number }) => (
  <span className="sc-black" aria-hidden>
    {Array.from({ length: n }, (_, i) => (
      <i key={i} style={{ width: `${[92, 64, 78, 50][i % 4]}%` }} />
    ))}
  </span>
);

export function ScoutFile({ teamName, picks, onClose }: { teamName: string; picks?: { name: string; pos: string; caps: string }[]; onClose: () => void }) {
  const fr = franchiseByName(teamName);
  const gm = GMS[fr?.code ?? ''];
  if (!fr || !gm) return null;
  const file = scoutFiles()[fr.code];
  const { bg, fg } = leagueColors(teamName);
  const [main, side] = gm.leans.map(([lean]) => LEAN_TEXT[lean]);
  return (
    <Dialog title="Scouting file" small className="scout" onClose={onClose}>
      <div className="sc" style={{ '--c': bg, '--k': bandInk(bg, fg) } as CSSProperties}>
        <div className="sc-top">
          <TeamLogo name={teamName} size={64} />
          <div>
            <small>{teamName}</small>
            <b>{gm.alias}</b>
          </div>
        </div>
        <div className="sc-sheet">
          <p className="sc-says">“{gm.says}”</p>
          {file ? (
            <>
              <dl>
                <div>
                  <dt>Drafts for</dt>
                  <dd>
                    <b>{main.name}</b> {main.wants}
                  </dd>
                  <dd>
                    <b>{side.name}</b> {side.wants}
                  </dd>
                </div>
                <div>
                  <dt>Leaves for you</dt>
                  <dd>{main.skips[0].toUpperCase() + main.skips.slice(1)}</dd>
                </div>
              </dl>
              <p className="sc-rec">
                <b>
                  {file[1]}–{file[0] - file[1]}
                </b>
                your record against this GM
              </p>
            </>
          ) : (
            <>
              <dl>
                <div>
                  <dt>Drafts for</dt>
                  <dd>
                    <Black n={2} />
                  </dd>
                </div>
                <div>
                  <dt>Leaves for you</dt>
                  <dd>
                    <Black n={1} />
                  </dd>
                </div>
              </dl>
              <p className="sc-sealed">Finish a league draft against this GM to open the file.</p>
              <span className="sc-stamp" aria-hidden>
                Sealed
              </span>
            </>
          )}
        </div>
        {picks && picks.length > 0 && (
          <ol className="sc-picks">
            {picks.map((p) => (
              <li key={p.name}>
                <span>{p.pos}</span>
                <b>{p.name}</b>
                <em>{p.caps}</em>
              </li>
            ))}
          </ol>
        )}
      </div>
    </Dialog>
  );
}

/** All forty-six: the ones you have met in colour, the rest still sealed. */
export function ScoutRoom({ onClose }: { onClose: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const files = scoutFiles();
  const known = FRANCHISES.filter((f) => files[f.code]).length;
  if (open) return <ScoutFile teamName={open} onClose={() => setOpen(null)} />;
  return (
    <Dialog title="Scouting files" className="scout-room" onClose={onClose}>
      <p className="sc-count">
        <b>{known}</b> of {FRANCHISES.length} open
      </p>
      <div className="sc-grid">
        {[...FRANCHISES]
          .sort((a, b) => Number(!!files[b.code]) - Number(!!files[a.code]) || a.city.localeCompare(b.city))
          .map((f) => {
            const file = files[f.code];
            return (
              <button key={f.code} type="button" className={file ? undefined : 'sealed'} onClick={() => setOpen(franchiseName(f))}>
                <TeamLogo name={franchiseName(f)} size={40} />
                <b>{GMS[f.code].alias}</b>
                <small>{file ? `${file[1]}–${file[0] - file[1]}` : f.city}</small>
              </button>
            );
          })}
      </div>
    </Dialog>
  );
}
