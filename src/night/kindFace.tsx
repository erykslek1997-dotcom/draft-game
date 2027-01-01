import { useState, type CSSProperties, type ReactNode } from 'react';
import { hunt, hunting, hunts, HUNTS } from '../components/collection';
import type { Kind } from '../components/collectionCards';
import flatPhotos from '../data/flatPhotos.json';
import { headshotUrl } from '../data/headshots';
import awardArt from './cards/award.webp';
import championArt from './cards/champion.webp';
import momentArt from './cards/moment.webp';
import nightArt from './cards/night.webp';
import rookieArt from './cards/rookie.webp';
import { FitName, cx } from './frame';
import './collection.css';

/** A special card as it looks, and its hunt. Nothing here needs the player data: the menu shows tonight's card before it is there (`DayCard.tsx`). */
export const KINDS: Record<Exclude<Kind, 'regular'>, { cls: string; name: string; art: string }> = {
  moment: { cls: 'k-mo', name: 'Moment', art: momentArt },
  award: { cls: 'k-aw', name: 'Award', art: awardArt },
  champion: { cls: 'k-ch', name: 'Champion', art: championArt },
  rookie: { cls: 'k-ro', name: 'Rookie', art: rookieArt },
  night: { cls: 'k-yo', name: 'Your night', art: nightArt },
};
const flat = new Set(flatPhotos as string[]);
/** A photo with nothing behind him: only that one makes a shape. */
export const cutOut = (name: string, id: string | undefined): string | null => (id && !flat.has(id) ? headshotUrl(name) : null);

export function KindFace({ kind, color, forms, prime, big, sub, src, face }: { kind: Exclude<Kind, 'regular'>; color: string; /** His name, the longest first. */ forms: string[]; prime: number; big: string; sub: string; src: string | null; /** Where there is no shape of him. */ face: ReactNode }) {
  const [failed, setFailed] = useState(false), k = KINDS[kind];
  return (
    <div className={cx('card', 'pcard', 'fin', 'kcard', k.cls)} style={{ '--team': color, '--art': `url(${k.art})` } as CSSProperties}>
      <div className="pc-lab">
        <div className="pc-lab-l">
          <span>{k.name}</span>
          <FitName as="b" forms={forms} />
        </div>
        <div className="pc-lab-r">
          <span>PRIME</span>
          <b>{prime || '?'}</b>
        </div>
      </div>
      <div className="pc-win">
        <i className="kc-art" />
        {src && !failed ? <img src={src} alt="" decoding="async" onError={() => setFailed(true)} /> : face}
        <i className="kc-art front" />
        <div className={cx('kc-say', big.length > 14 && 'long')}>
          <b>{big}</b>
          <span>{sub}</span>
        </div>
      </div>
    </div>
  );
}

/** A card you miss: after it, or not any more. Three at a time. */
export function HuntButton({ who, k }: { who: string; k: string }) {
  const on = hunting(who, k), full = !on && hunts().length >= HUNTS;
  return (
    <div className="cl-hunt">
      <button type="button" aria-pressed={on} disabled={full} onClick={() => hunt(who, k, !on)}>
        {on ? 'Stop the hunt' : 'Hunt this card'}
      </button>
      <span>{on ? 'He is marked in every draft.' : full ? 'You hunt three already. Stop one of them first.' : 'He will be marked in every draft.'}</span>
    </div>
  );
}
