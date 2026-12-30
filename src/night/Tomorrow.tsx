import { untilTomorrow } from '../components/dailyProgress';
import { H3, Kv } from './ui';

/** What the same daily brings tomorrow (2026-12-30), in the aside of its result, and in the column itself on a phone. */
export function Tomorrow({ daily, brings, phone }: { daily: string; brings: string; phone?: boolean }) {
  return (
    <section className={phone ? 'phone-only' : undefined}>
      <H3 note={`in ${untilTomorrow()}`}>Tomorrow</H3>
      <Kv k={daily} v={brings} />
    </section>
  );
}
