import { useSyncExternalStore } from 'react';
import { collection, onCollection, openCollection } from '../components/collection';
import type { NightOfDay } from '../components/momentDays';
import { dated, shortName, todayWords } from '../components/momentWords';
import photoIds from '../data/headshotIds.json';
import { headshotUrl } from '../data/headshots';
import { nameForms, surnameOf } from '../data/nicknames';
import { Dialog } from './frame';
import { cutOut, HuntButton, KindFace, KINDS } from './kindFace';
import './collection.css';
import './dayCard.css';

/**
 * Tonight's famous night from the menu (2027-01-01, the user: "po prostu jako podgląd karty, bez dodatkowego ładowania"): his card over the
 * menu at once. All of it is in `momentDays.json`, and the pictures are fetched before anybody taps (`warmDay`).
 */
export const warmDay = ([, who]: NightOfDay): void => [headshotUrl(who), KINDS.moment.art].forEach((src) => src && void (new Image().src = src));

export function DayCard({ night, day, onClose }: { night: NightOfDay; /** "2027-01-01" */ day: string; onClose: () => void }) {
  useSyncExternalStore(onCollection, collection);
  const [id, who, big, year, prime, color, about, need, po] = night, last = surnameOf(who), face = headshotUrl(who), { how, usual } = todayWords({ need, po }, shortName(who));
  return (
    <Dialog title={`On this day in ${year}`} className="dcd" onClose={onClose}>
      <div className="dcd-in">
        <div className="kc">
          <KindFace
            kind="moment"
            color={color}
            forms={nameForms(who, [who, last])}
            prime={prime}
            big={big}
            sub={dated(`${year}${day.slice(4)}`)}
            src={cutOut(who, (photoIds as Record<string, string>)[who])}
            face={face ? <img className="kc-flat" src={face} alt="" /> : <span className="ini kc-flat">{who[0] + last[0]}</span>}
          />
        </div>
        <div className="cl-facts">
          <p>{about}</p>
          <p className="how">
            <small>How to get it today</small>
            {how}
            {usual !== how && <i>It happened on this day, so it takes less. Any other day: {usual.replace(/^You/, 'you')}</i>}
          </p>
          <HuntButton who={who} k={`m:${id}`} />
          <button type="button" className="lk-inline" onClick={() => (onClose(), openCollection(`${who}|m:${id}`))}>
            All his cards
          </button>
        </div>
      </div>
    </Dialog>
  );
}
