import { cx } from './frame';
import './run.css';

const RUN_STOPS = 10;
/** The ten rivals as a stair: the beaten ones, the one ahead. */
export function RunSteps({ wins, lost = false }: { wins: number; lost?: boolean }) {
  return (
    <ol className="rn-steps" aria-label={`${wins} of ${RUN_STOPS} beaten`}>
      {Array.from({ length: RUN_STOPS }, (_, i) => (
        <li key={i} className={cx(i < wins && 'won', i === wins && (lost ? 'lost' : 'on'))}>
          <i />
        </li>
      ))}
    </ol>
  );
}
