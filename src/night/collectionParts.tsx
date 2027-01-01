import { useMemo, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { collection, newsOf, onCollection, openCollection, COLLECTION_SIZE, hunting } from '../components/collection';
import { collectionPool, PAGES, TOP, cardsOf, nearWords, pagesBy, specialOf, type Kind, type SpecialCard } from '../components/collectionCards';
import flatPhotos from '../data/flatPhotos.json';
import photoIds from '../data/headshotIds.json';
import { headshotUrl } from '../data/headshots';
import { surnameOf } from '../data/nicknames';
import type { PlayerSpan } from '../data/schema';
import { primeOf } from '../engine/prime';
import awardArt from './cards/award.webp';
import championArt from './cards/champion.webp';
import momentArt from './cards/moment.webp';
import nightArt from './cards/night.webp';
import rookieArt from './cards/rookie.webp';
import { finishOf } from './finish';
import { FitName, cx } from './frame';
import { PrimeCard } from './PrimeCard';
import { NFace, fitForms, phoneSlotForms, spanBand, initials } from './ui';
import './collection.css';

/** What The Collection and the news after a draft are made of: a card in its pocket, a special card small and big. */
export const KINDS: Record<Exclude<Kind, 'regular'>, { cls: string; name: string; art: string }> = {
  moment: { cls: 'k-mo', name: 'Moment', art: momentArt },
  award: { cls: 'k-aw', name: 'Award', art: awardArt },
  champion: { cls: 'k-ch', name: 'Champion', art: championArt },
  rookie: { cls: 'k-ro', name: 'Rookie', art: rookieArt },
  night: { cls: 'k-yo', name: 'Your night', art: nightArt },
};
export const useCollection = () => useSyncExternalStore(onCollection, collection);
export const byName = new Map(collectionPool.map((p) => [p.playerName, p]));
export const pages = pagesBy((p) => spanBand(p).code);
export const pageOf = new Map([...pages].flatMap(([code, l]) => l.map((p) => [p.playerName, code] as const)));
export const teamName = (code: string) => PAGES.find((t) => t.code === code)?.name ?? code;

const flat = new Set(flatPhotos as string[]);
/** A photo with nothing behind him: only that one makes a shape. */
export const cutOut = (name: string): string | null => {
  const id = (photoIds as Record<string, string>)[name];
  return id && !flat.has(id) ? headshotUrl(name) : null;
};

/** His card in its pocket; a dark shape where he is missing. */
export function Pocket({ p, mine, onClick, fresh, name }: { p: PlayerSpan; mine: boolean; onClick?: () => void; fresh?: boolean; /** Where surnames repeat: with his initial, or the whole name on two lines. */ name?: 'initial' | 'full' }) {
  const last = surnameOf(p.playerName), plain = p.playerName.replace(/ \(.*\)$/, ''), first = plain.endsWith(last) ? plain.slice(0, -last.length).trim() : '';
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag {...(onClick ? { type: 'button' as const, onClick } : {})} className={cx('ck', finishOf(primeOf(p)), !mine && 'miss', !mine && !cutOut(p.playerName) && 'flat', fresh && 'fresh')} style={{ '--team': spanBand(p).color } as CSSProperties} aria-label={`${p.playerName}, ${mine ? 'yours' : 'missing'}`}>
      <span className="ck-ph">
        {!mine && !cutOut(p.playerName) ? <span className="ini">{initials(p.playerName)}</span> : <NFace name={p.playerName} />}
      </span>
      <b className="ck-pr">{primeOf(p)}</b>
      {name === 'full' && first ? (
        <span className="ck-nm two full">
          <span className="ck-who">{first}</span>
          <FitName forms={[last]} />
        </span>
      ) : (
        <FitName className="ck-nm" forms={name === 'initial' && first ? [`${first[0]}. ${last}`, last] : fitForms(p.playerName, phoneSlotForms)} />
      )}
    </Tag>
  );
}
/** One of his cards, small; with his name where it lies among other men's. */
export function KindPocket({ p, card, mine, on, named, onClick }: { p: PlayerSpan; card: SpecialCard; mine: boolean; on?: boolean; named?: boolean; onClick?: () => void }) {
  const k = card.kind === 'regular' ? null : KINDS[card.kind], Tag = onClick ? 'button' : 'div';
  return (
    <Tag {...(onClick ? { type: 'button' as const, onClick, 'aria-pressed': on } : {})} className={cx('ck', 'kd', k ? k.cls : finishOf(primeOf(p)), !mine && 'miss', on && 'on')} style={{ '--team': spanBand(p).color, ...(k ? { '--art': `url(${k.art})` } : {}) } as CSSProperties}>
      <span className="ck-ph">
        <NFace name={p.playerName} />
      </span>
      <b className="ck-pr">{card.prime || '?'}</b>
      <span className="ck-nm two">
        <span>{card.big}</span>
        {named && <FitName className="ck-who" forms={fitForms(p.playerName, phoneSlotForms)} />}
      </span>
    </Tag>
  );
}
/** One of his cards in the hand. */
export function KindCard({ p, card, mine }: { p: PlayerSpan; card: SpecialCard; mine: boolean }) {
  const [failed, setFailed] = useState(false);
  if (card.kind === 'regular')
    return (
      <div className={cx('kc', !mine && 'miss')}>
        <PrimeCard span={p} />
      </div>
    );
  const k = KINDS[card.kind], src = cutOut(p.playerName);
  return (
    <div className={cx('kc', !mine && 'miss')}>
      <div className={cx('card', 'pcard', 'fin', 'kcard', k.cls)} style={{ '--team': spanBand(p).color, '--art': `url(${k.art})` } as CSSProperties}>
        <div className="pc-lab">
          <div className="pc-lab-l">
            <span>{k.name}</span>
            <FitName as="b" forms={fitForms(p.playerName, (n) => [n, ...phoneSlotForms(n)])} />
          </div>
          <div className="pc-lab-r">
            <span>PRIME</span>
            <b>{card.prime || '?'}</b>
          </div>
        </div>
        <div className="pc-win">
          <i className="kc-art" />
          {src && !failed ? <img src={src} alt="" decoding="async" onError={() => setFailed(true)} /> : <NFace name={p.playerName} className="kc-flat" />}
          <i className="kc-art front" />
          <div className={cx('kc-say', card.big.length > 14 && 'long')}>
            <b>{card.big}</b>
            <span>{card.sub}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/** After a draft, and after its games: who is new in The Collection, and which special cards you have earned (`special`: only those, for the end of a season). */
export function CollectionNews({ id, special: only }: { id: string; special?: boolean }) {
  const s = useCollection(), news = newsOf(id), fresh = only ? undefined : news?.fresh, all = Object.keys(s.men).length;
  const teams = useMemo(() => {
    const at = new Map<string, number>();
    for (const n of fresh ?? []) at.set(pageOf.get(n) ?? '', (at.get(pageOf.get(n) ?? '') ?? 0) + 1);
    return [...at].filter(([c]) => c).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c]) => `${teamName(c)} ${pages.get(c)!.filter((p) => s.men[p.playerName]).length} of ${pages.get(c)!.length}`);
  }, [fresh, s]);
  const gold = teams.length ? [...pages].filter(([, l]) => l.slice(0, TOP).every((p) => s.men[p.playerName]) && l.slice(0, TOP).some((p) => fresh?.includes(p.playerName))).map(([c]) => c) : [];
  const near = (news?.near ?? []).map(([who, key, got]) => ({ who, key, line: nearWords(who, key, got) })).filter((x) => x.line), caught = news?.caught ?? [], after = (n: string, key: string) => caught.some(([who, k]) => who === n && k === key);
  if (!fresh?.length && !news?.cards?.length && !near.length) return null;
  const special = [...(news?.cards ?? [])].sort(([a, k], [b, l]) => +after(b, l) - +after(a, k)).flatMap(([n, key]) => {
    const p = byName.get(n), card = p && specialOf(p, key, s.men[n]);
    return p && card ? [{ p, card }] : [];
  });
  const men = [...(fresh ?? [])].sort((a, b) => +after(b, 'regular') - +after(a, 'regular')).flatMap((n) => byName.get(n) ?? []), count = men.length + special.length;
  return (
    <section className="cl-news">
      <h2>{!count ? 'The hunt' : !men.length ? (count === 1 ? 'A special card' : `${count} special cards`) : count === 1 ? 'A new card' : `${count} new cards`}</h2>
      {caught.length > 0 && <p className="cl-caught">From your hunt: {caught.map(([n, key]) => `${n}${key === 'regular' ? '' : `, ${specialOf(byName.get(n)!, key, s.men[n])?.big}`}`).join(' and ')}.</p>}
      <div className="cl-kinds">
        {special.slice(0, 15).map(({ p, card }) => (
          <KindPocket key={p.playerName + card.key} p={p} card={card} mine named onClick={() => openCollection(`${p.playerName}|${card.key}`)} />
        ))}
        {men.slice(0, 10).map((p) => (
          <Pocket key={p.id} p={p} mine onClick={() => openCollection(p.playerName)} />
        ))}
      </div>
      {teams.length > 0 && <p>{teams.join(', ')}</p>}
      {gold.map((c) => (
        <button key={c} type="button" className="cl-full" onClick={() => openCollection(c)}>
          <b>The top twelve of the {teamName(c)} is yours</b>
          <span>Their colours and pattern are open for your crest.</span>
        </button>
      ))}
      {near.length > 0 && (
        <ul className="cl-near">
          {near.map(({ who, key, line }) => (
            <li key={who + key}>
              <button type="button" onClick={() => openCollection(`${who}|${key}`)}>
                <b>{hunting(who, key) ? 'The hunt' : 'On this day'}</b>
                <span>{line}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="cl-open" onClick={() => openCollection()}>
        <span>The Collection</span>
        <em>
          {all} of {COLLECTION_SIZE.toLocaleString('en-US')}
        </em>
      </button>
    </section>
  );
}
export { cardsOf };
