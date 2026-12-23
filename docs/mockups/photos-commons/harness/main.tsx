import '../../../../src/fonts';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import '../../../../src/index.css';
import '../../../../src/App.css';
import '../../../../src/night/index.css';
import '../../../../src/night/punk.css';
import { draftPool } from '../../../../src/data/draftPool';
import { primeOf } from '../../../../src/engine/prime';
import { PrimeCard, PrimeRow } from '../../../../src/night/PrimeCard';
import { candidate } from './headshots';
import credits from '../credits.json';

type Credit = { player: string; file: string };
/** His best stretch by PRIME: the card the user listed. */
const best = (name: string) => draftPool.filter((s) => s.playerName === name).sort((a, b) => primeOf(b) - primeOf(a))[0];
const players = (window as unknown as { PLAYERS?: string[] }).PLAYERS ?? [];
const given = (window as unknown as { JOBS?: { key: string; name: string; src: string }[] }).JOBS;
const jobs: { key: string; name: string; src?: string }[] = given ?? [
  ...(credits as Credit[]).map((c) => ({ key: c.file.replace('.png', ''), name: c.player, src: `/docs/mockups/photos-commons/cutouts/${c.file}` })),
  ...players.map((name) => ({ key: `now-${name.toLowerCase().replace(/[^a-z]+/g, '-')}`, name })),
];
const root = document.getElementById('root')!.appendChild(document.createElement('div'));
root.className = 'nt d5';
for (const j of jobs) {
  const span = best(j.name);
  const el = document.createElement('div');
  root.append(el);
  if (!span) {
    el.textContent = `missing ${j.name}`;
    continue;
  }
  if (j.src) candidate[j.name] = j.src;
  else delete candidate[j.name];
  flushSync(() =>
    createRoot(el).render(
      <div style={{ padding: 6 }}>
        <div data-shot={`card-${j.key}`} data-prime={primeOf(span)} style={{ width: 172, display: 'grid' }}>
          <PrimeCard span={span} />
        </div>
        <div data-shot={`row-${j.key}`} style={{ width: 366, marginTop: 6 }}>
          <PrimeRow span={span} pos={span.primaryPosition} onDraft={() => {}} />
        </div>
      </div>,
    ),
  );
}
document.body.dataset.ready = '1';
