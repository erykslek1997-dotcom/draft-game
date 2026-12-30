import { DESK_CAST } from '../engine/desk';
import type { SeriesVoice } from '../engine/deskSeries';
import '../night/voices.css';
import { maskText } from './bombMask';

/** An expert says something: his badge, his name, and what he picked before the series. */
export function Voice({ who, text, pick, team }: Pick<SeriesVoice, 'who' | 'text'> & { pick?: SeriesVoice['pick']; /** The rival, for the pick. */ team?: string }) {
  const x = DESK_CAST[who], word = pick && `${pick.side ? team : 'You'} in ${pick.games}`;
  return (
    <li className="vx">
      <span style={{ ['--h' as string]: x.hue }} aria-hidden>
        {x.mono}
      </span>
      <div>
        <p>
          <b>{x.name}</b>
          {word && (pick.gone ? <s title="The pick can't come true any more">{word}</s> : <em title="The pick before the series">{word}</em>)}
        </p>
        <q>{maskText(text)}</q>
      </div>
    </li>
  );
}
export function SeriesDesk({ voices, team }: { voices: SeriesVoice[]; team: string }) {
  return <ul className="vxs">{voices.map((v) => <Voice key={v.who} {...v} team={team} />)}</ul>;
}
