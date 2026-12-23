import '../../../../src/fonts';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../../../src/index.css';
import '../../../../src/App.css';
import '../../../../src/night/index.css';
import '../../../../src/night/punk.css';
import { Dialog } from '../../../../src/night/ui';
import './credits.css';
import all from '../credits.json';

/** Mockup: Settings gets one more row, "Photo credits", which opens this list. Nothing here is wired into the game. */
type Credit = { player: string; file: string; pick: number; title: string; author: string; license: string; licenseUrl: string; source: string; changes: string; grade: string };
const shown = (all as Credit[]).filter((c) => c.pick === 1 && c.grade !== 'none');

function PhotoCredits({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Photo credits" onClose={onClose}>
      <p className="lead">These player photos come from Wikimedia Commons and are free to reuse. Each was cropped and its background removed; nothing else was changed.</p>
      <ul className="phc">
        {shown.map((c) => (
          <li key={c.file}>
            <img src={`/docs/mockups/photos-commons/cutouts/${c.file}`} alt="" />
            <div>
              <b>{c.player}</b>
              <span>Photo: {c.author}</span>
              <span>
                {c.licenseUrl ? <a href={c.licenseUrl}>{c.license}</a> : c.license} · <a href={c.source}>Source</a>
              </span>
              <small>{c.changes}</small>
            </div>
          </li>
        ))}
      </ul>
      <p className="phc-n">Photos under CC BY-SA stay under the same license after our changes. The photographers and players do not endorse this game.</p>
    </Dialog>
  );
}

function App() {
  const [open, setOpen] = useState(location.hash === '#open');
  if (open) return <PhotoCredits onClose={() => setOpen(false)} />;
  return (
    <Dialog title="Settings" onClose={() => {}}>
      <div className="set-r">
        <b>Motion</b>
        <div className="set-opts">
          <button type="button" className="on">Full</button>
          <button type="button">Reduced</button>
        </div>
        <p>Reduced skips card flips and slides; numbers still count up.</p>
      </div>
      <div className="set-r">
        <b>Sound</b>
        <div className="set-opts">
          <button type="button" className="on">On</button>
          <button type="button">Off</button>
        </div>
      </div>
      <button type="button" className="phc-row" onClick={() => setOpen(true)}>
        <b>Photo credits</b>
        <span aria-hidden>›</span>
      </button>
    </Dialog>
  );
}
const root = document.getElementById('root')!.appendChild(document.createElement('div'));
root.className = 'nt';
createRoot(root).render(<App />);
