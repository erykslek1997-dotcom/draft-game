import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { asideCount, COLLECTION_SIZE, hunt, hunting, hunts, HUNTS, type Mine } from '../components/collection';
import { collectionPool, PAGES, TOP, cardsOf, isElder, nearWords, shortName, specialOf, type Kind } from '../components/collectionCards';
import { everything } from '../components/collectionFull';
import { TeamLogo } from '../components/TeamLogo';
import { TEAM_KITS } from '../components/teamKits';
import { generateCrest } from '../components/teamLogoKit';
import { readMyCrest, saveMyCrest, type FranchiseLogo } from '../data/franchises';
import { FULL_COLLECTION_FOR_PREVIEW } from '../components/testingFlags';
import { surnameOf } from '../data/nicknames';
import { teamColors } from '../data/teamColors';
import type { PlayerSpan, Position } from '../data/schema';
import { primeOf } from '../engine/prime';
import { signInWithGoogle } from '../online/account';
import { collectionKept, onCollectionKept } from '../online/collectionSync';
import { useBack } from './back';
import { KINDS, KindCard, KindPocket, Pocket, byName, cutOut, pageOf, pages, teamName, useCollection } from './collectionParts';
import { finishOf } from './finish';
import { cx } from './frame';
import { reducedMotion } from '../settings';

/**
 * The Collection (2027-01-01, the user: "coś typu klaser", "najpierw drużyny, w środku zawodnicy a po kliknięciu w zawodnika wszystkie dane
 * karty"): every card of the game by franchise, yours in colour and the missing ones as dark shapes, and under each man the special cards
 * he can have. It lies over whatever is on the screen, so results stay where they were. A phone goes from page to page, a computer has
 * an open binder with the teams beside it.
 */
const LEAF = 12, FILTERS = ['All', 'Missing', 'PG', 'SG', 'SF', 'PF', 'C'] as const;
type Filter = (typeof FILTERS)[number];
const METALS: { m: ReturnType<typeof finishOf>; name: string }[] = [{ m: 'gold', name: 'Gold' }, { m: 'holo', name: 'Hologram' }, { m: 'silver', name: 'Silver' }, { m: 'paper', name: 'Paper' }];
const plain = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f.'’-]/g, '').toLowerCase();
const searched = collectionPool.map((p) => ({ p, s: plain(p.playerName) }));
const num = (n: number) => n.toLocaleString('en-US');
const pct = (q: number) => `${(q > 1 ? q : q * 100).toFixed(1)}%`;
const since = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
const wideNow = () => window.matchMedia('(min-width: 1000px)').matches;
function useWide() {
  const [wide, set] = useState(wideNow);
  useEffect(() => {
    const q = window.matchMedia('(min-width: 1000px)'), f = () => set(q.matches);
    q.addEventListener('change', f);
    return () => q.removeEventListener('change', f);
  }, []);
  return wide;
}
/** Where the cards are kept: on the account, or only here. Nothing in a build without accounts. */
function WhereKept({ n }: { n: number }) {
  const kept = useSyncExternalStore(onCollectionKept, collectionKept), [aside] = useState(asideCount);
  if (!kept || (!n && !(kept === 'guest' && aside))) return null;
  const signIn = <button type="button" onClick={() => void signInWithGoogle()}>Sign in</button>;
  return (
    <p className="cl-kept">
      {kept === 'saved' ? 'Saved on your account.' : kept === 'waiting' ? 'Safe in this browser. Your account will catch up.' : aside > n ? <>You are signed out. {signIn} to see your {num(aside)} cards.</> : <>Kept only in this browser. {signIn} to keep them on your account.</>}
    </p>
  );
}
const Head = ({ t, r }: { t: string; r?: ReactNode }) => (
  <h3 className="cl-h">
    <b>{t}</b>
    {r && <em>{r}</em>}
  </h3>
);
const Bar = ({ n, of }: { n: number; of: number }) => (
  <span className="cl-bar">
    <i style={{ transform: `scaleX(${of ? n / of : 0})` }} />
  </span>
);
const colors = (code: string) => {
  const k = teamColors(code, 2000);
  return { '--a': k.primary, '--b': k.secondary } as CSSProperties;
};

/** A team whose top twelve is yours: its colours and its pattern for your crest. */
function GoldPage({ code }: { code: string }) {
  const [crest, setCrest] = useState(() => {
    let name = '';
    try {
      name = localStorage.getItem('primeball.team.v1') ?? '';
    } catch {
      /* private mode */
    }
    const mine = readMyCrest();
    return { name, logo: mine && mine.name === name ? mine.logo : generateCrest(name) };
  });
  const k = TEAM_KITS[code], logo: FranchiseLogo = { shape: crest.logo.shape, symbol: crest.logo.symbol, ...k };
  const on = (['field', 'accent', 'rim', 'pattern'] as const).every((x) => crest.logo[x] === k[x]) && !crest.logo.stripe;
  if (!crest.name) return null;
  return (
    <div className="cl-gold">
      <TeamLogo name={crest.name} logo={logo} size={76} />
      <div>
        <b>The top twelve is yours</b>
        <p>{on ? 'Your crest wears their colours.' : `The ${teamName(code)} colours and pattern are open for your crest.`}</p>
        {!on && (
          <button type="button" onClick={() => (saveMyCrest({ name: crest.name, logo, designed: true }), setCrest({ ...crest, logo }))}>
            Wear them
          </button>
        )}
      </div>
    </div>
  );
}

/** A card you miss: after it, or not any more. Three at a time. */
function HuntButton({ p, k }: { p: PlayerSpan; k: string }) {
  const on = hunting(p.playerName, k), full = !on && hunts().length >= HUNTS;
  return (
    <div className="cl-hunt">
      <button type="button" aria-pressed={on} disabled={full} onClick={() => hunt(p.playerName, k, !on)}>
        {on ? 'Stop the hunt' : 'Hunt this card'}
      </button>
      <span>{on ? 'He is marked in every draft.' : full ? 'You hunt three already. Stop one of them first.' : 'He will be marked in every draft.'}</span>
    </div>
  );
}
/** The cards you are after: what they take, and how close you have come. */
function Hunted({ open }: { open: (p: PlayerSpan, key: string) => void }) {
  const l = hunts().flatMap((h) => {
    const p = byName.get(h.who), card = p && cardsOf(p).find((c) => c.key === h.key);
    return p && card ? [{ h, p, card }] : [];
  });
  return (
    <>
      <Head t="The hunt" r={l.length ? `${l.length} of ${HUNTS}` : undefined} />
      {l.length ? (
        <div className="cl-hunts">
          {l.map(({ h, p, card }) => (
            <button type="button" key={h.who + h.key} onClick={() => open(p, h.key)}>
              {card.kind === 'regular' ? <Pocket p={p} mine={false} /> : <KindPocket p={p} card={card} mine={false} />}
              <span>
                <b>{card.kind === 'regular' ? p.playerName : `${p.playerName}, ${card.big}`}</b>
                <span>{card.how}</span>
                {h.best !== undefined && <em>{nearWords(h.who, h.key, h.best).split('. ')[0]}.</em>}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <p className="cl-p">Open a card you miss and hunt it. He is marked in every draft, and after a game you see how close you came. Three at a time.</p>
      )}
    </>
  );
}

/** His page: the card, his seasons, what he did with you, and all his cards. */
function Man({ p, mine, first }: { p: PlayerSpan; mine?: Mine; first?: string }) {
  const cards = cardsOf(p, mine), [key, setKey] = useState(first ?? 'regular'), card = cards.find((c) => c.key === key) ?? cards[0], b = p.box, who = shortName(p.playerName);
  const got = (k: string) => (k === 'regular' ? !!mine : !!mine?.x?.[k]), n = cards.filter((c) => got(c.key)).length, yours = got(card.key);
  const top = useRef<HTMLDivElement>(null);
  /** A card from the lower rows: back up to where it opens. */
  const show = (k: string) => {
    setKey(k);
    const box = top.current?.closest('.cl');
    if (box && box.scrollTop > 0) box.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
  };
  const stats: [string, string][] = [
    ['Points', b.ppg.toFixed(1)],
    ['Rebounds', b.rpg.toFixed(1)],
    ['Assists', b.apg.toFixed(1)],
    // nobody counted them before 1973-74
    ...(p.spanLabel >= '1973' ? ([['Steals', b.spg.toFixed(1)], ['Blocks', b.bpg.toFixed(1)]] as [string, string][]) : []),
    ['Field goals', pct(b.fgPct)],
    ['Threes', b.threePA > 0 ? pct(b.threePct) : 'none'],
  ];
  return (
    <div className="cl-man" ref={top}>
      <div className="cl-big" key={card.key}>
        <KindCard p={p} card={card} mine={yours} />
      </div>
      {/* beside the regular one his seasons, beside a special one its story */}
      {card.kind === 'regular' ? (
        <div className="cl-facts">
          <Head t={`In ${p.spanLabel}`} />
          <dl>
            {stats.map(([a, v]) => (
              <div key={a}>
                <dt>{a}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : (
        <div className="cl-facts">
          <Head t={KINDS[card.kind].name} />
          {card.about && <p>{card.about}</p>}
          {yours ? (
            <p className="got">Yours since {since(mine!.x![card.key])}.</p>
          ) : (
            <p className="how">
              <small>{card.usual ? 'How to get it today' : 'How to get it'}</small>
              {card.how}
              {card.usual && <i>It happened on this day, so it takes less. Any other day: {card.usual.replace(/^You/, 'you')}</i>}
            </p>
          )}
          {!yours && <HuntButton p={p} k={card.key} />}
        </div>
      )}
      <div className="cl-with">
        <Head t="With you" r={mine && `since ${since(mine.d)}`} />
        {mine ? (
          <div className="cl-mine">
            {[
              [mine.n, 'drafted'],
              [mine.w ?? 0, 'won'],
              [mine.b ? mine.b[0] : '0', 'best night'],
              [mine.t ?? 0, mine.t === 1 ? 'ring' : 'rings'],
            ].map(([v, t]) => (
              <div key={t}>
                <b>{v}</b>
                <span>{t}</span>
              </div>
            ))}
          </div>
        ) : (
          <>
            <p className="cl-p">Not yours yet. Draft {who} in {isElder(p.playerName) ? 'Draw Five or The Run' : 'any mode'}.</p>
            {card.kind === 'regular' && <HuntButton p={p} k="regular" />}
          </>
        )}
      </div>
      <div className="cl-his">
        <Head t="His cards" r={`${n} of ${cards.length}`} />
        <div className="cl-kinds">
          {cards.map((c) => (
            <KindPocket key={c.key} p={p} card={c} mine={got(c.key)} on={c === card} onClick={() => show(c.key)} />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Special cards drawn at a time, and how many there are before they are sorted by kind. */
const AT_ONCE = 60, MANY = 24;
const SHELVES: { k: Kind | null; t: string }[] = [{ k: null, t: 'All' }, { k: 'moment', t: 'Moments' }, { k: 'award', t: 'Awards' }, { k: 'champion', t: 'Champions' }, { k: 'rookie', t: 'Rookies' }, { k: 'night', t: 'Nights' }];

export default function Collection({ start, onClose }: { start: string; onClose: () => void }) {
  const yours = useCollection().men, [full, setFull] = useState(FULL_COLLECTION_FOR_PREVIEW), men = useMemo(() => (full ? everything(yours) : yours), [yours, full]), wide = useWide(), [from, fromCard] = start.split('|');
  const [page, setPage] = useState<string | null>(null), [man, setMan] = useState<{ p: PlayerSpan; card?: string } | null>(() => (byName.get(from) ? { p: byName.get(from)!, card: fromCard } : null));
  const [filter, setFilter] = useState<Filter>('All'), [spread, setSpread] = useState(0), [kind, setKind] = useState<Kind | null>(null), [upTo, setUpTo] = useState(AT_ONCE), [find, setFind] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null), all = Object.keys(men).length, mine = (p: PlayerSpan) => !!men[p.playerName];
  useBack(onClose);
  useBack(page !== null && (() => setPage(null)));
  useBack(find !== null && (() => setFind(null)));
  useBack(man && (() => (byName.get(from) && !page && find === null ? onClose() : setMan(null))));
  const back = () => (man ? (byName.get(from) === man.p && !page && find === null ? onClose() : setMan(null)) : find !== null && !wide ? setFind(null) : page ? setPage(null) : onClose());
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.documentElement.classList.add('cl-on');
    return () => (window.removeEventListener('keydown', onKey), document.documentElement.classList.remove('cl-on'));
  }, [onClose]);
  // a man's page opens at its top, and the page under him is where you left it
  const at = useRef(new Map<string, number>()), where = man ? `m ${man.p.id}` : find !== null ? 'find' : page ?? 'all', was = useRef(where);
  useEffect(() => {
    const el = box.current;
    if (!el || was.current === where) return;
    const back = was.current.startsWith('m ') || (where === 'all' && !man);
    el.scrollTop = back ? at.current.get(where) ?? 0 : 0;
    was.current = where;
  }, [where, man]);
  const remember = () => void at.current.set(where, box.current?.scrollTop ?? 0);
  const golden = (code: string) => pages.get(code)!.slice(0, TOP).every(mine);
  const openMan = (p: PlayerSpan, card?: string) => (remember(), setMan({ p, card }));
  const openPage = (code: string | null) => (remember(), setMan(null), setFind(null), setPage(code), setFilter('All'), setSpread(0), setKind(null), setUpTo(AT_ONCE));

  const counts = useMemo(() => new Map([...pages].map(([c, l]) => [c, l.filter((p) => men[p.playerName]).length])), [men]);
  const teams = useMemo(() => [...PAGES].sort((a, b) => counts.get(b.code)! - counts.get(a.code)!), [counts]);
  const special = useMemo(
    () =>
      Object.entries(men)
        .flatMap(([n, m]) => Object.entries(m.x ?? {}).map(([key, day]) => ({ p: byName.get(n), key, day, m })))
        .flatMap(({ p, key, day, m }) => {
          const card = p && specialOf(p, key, m);
          return p && card ? [{ p, card, day }] : [];
        })
        .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : b.card.prime - a.card.prime)),
    [men],
  );
  // a shelf of hundreds grows as you come to its end
  const onShelf = kind ? special.filter((x) => x.card.kind === kind) : special, next = useRef<HTMLElement>(null), shelf = page === 'special' && !man && find === null;
  useEffect(() => {
    const el = next.current;
    if (!shelf || !el) return;
    const seen = new IntersectionObserver((l) => l.some((x) => x.isIntersecting) && setUpTo((n) => n + AT_ONCE));
    seen.observe(el);
    return () => seen.disconnect();
  }, [shelf, kind, upTo]);
  const q = plain(find ?? '').trim(), hits = useMemo(() => (q.length > 1 ? searched.filter((x) => x.s.includes(q)).slice(0, 48).map((x) => x.p) : []), [q]);

  const list = page && page !== 'special' ? pages.get(page)! : [], surnames = list.map((p) => surnameOf(p.playerName));
  const pocket = (p: PlayerSpan) => <Pocket key={p.id} p={p} mine={mine(p)} name={q.length > 1 ? 'full' : surnames.filter((x) => x === surnameOf(p.playerName)).length > 1 ? 'initial' : undefined} onClick={() => openMan(p)} />;
  const n = page ? counts.get(page) ?? 0 : 0;
  const shown = list.filter((p) => (filter === 'All' ? true : filter === 'Missing' ? !mine(p) : p.primaryPosition === (filter as Position)));
  const leaves = Array.from({ length: Math.ceil(shown.length / LEAF) }, (_, i) => shown.slice(i * LEAF, (i + 1) * LEAF)), spreads = Math.max(1, Math.ceil(leaves.length / 2));
  const leafHead = (i: number) => {
    const l = leaves[i];
    return filter !== 'All' ? <Head t={filter === 'Missing' ? 'Missing' : filter} r={`${i * LEAF + 1} to ${i * LEAF + l.length} of ${shown.length}`} /> : i === 0 ? <Head t="The top twelve" r={`${l.filter(mine).length} of ${l.length}`} /> : <Head t="Deep bench" r={`${l.filter(mine).length} of ${l.length}`} />;
  };
  const search = (
    <label className="cl-find">
      <svg viewBox="0 0 24 24" aria-hidden>
        <circle cx="11" cy="11" r="6" />
        <path d="M15.5 15.5L20 20" />
      </svg>
      <input type="search" value={find ?? ''} autoFocus={!wide} placeholder="Find a player" aria-label="Find a player" onChange={(e) => (setMan(null), setFind(e.target.value || (wide ? null : '')))} />
    </label>
  );

  const front = (
    <>
      <div className="cl-sum">
        <b>{num(all)}</b>
        <span>of {num(COLLECTION_SIZE)} cards</span>
      </div>
      <Bar n={all} of={COLLECTION_SIZE} />
      <WhereKept n={all} />
      {FULL_COLLECTION_FOR_PREVIEW && (
        <p className="cl-kept">
          {full ? 'In this preview every card is yours.' : 'These are the cards you drafted in this preview.'} <button type="button" onClick={() => setFull(!full)}>{full ? 'See it as a player' : 'See all of them'}</button>
        </p>
      )}
      {all === 0 && <p className="cl-p">Every player you draft, in any mode, has his card here from then on.</p>}
      <div className="cl-metals">
        {METALS.map(({ m, name }) => {
          const l = collectionPool.filter((p) => finishOf(primeOf(p)) === m);
          return (
            <div key={m} className={m}>
              <b>
                {num(l.filter(mine).length)}
                <i>of {num(l.length)}</i>
              </b>
              <span>{name}</span>
            </div>
          );
        })}
      </div>
      {all < COLLECTION_SIZE && <Hunted open={openMan} />}
      <Head t="Special cards" r={special.length > 4 ? <button type="button" onClick={() => openPage('special')}>See all {num(special.length)}</button> : special.length ? `${special.length} yours` : undefined} />
      {special.length ? (
        <div className="cl-kinds strip">
          {special.slice(0, wide ? 8 : 4).map(({ p, card }) => (
            <KindPocket key={p.id + card.key} p={p} card={card} mine named onClick={() => openMan(p, card.key)} />
          ))}
        </div>
      ) : (
        <p className="cl-p">Every player has a few more: his famous nights, his awards, a title he wins with you. Open anyone to see what his take.</p>
      )}
      <Head t="Teams" r={all ? 'most cards first' : undefined} />
      <div className="cl-tiles">
        {teams.map(({ code, name }) => {
          const l = pages.get(code)!, faces = l.filter((p) => mine(p) && cutOut(p.playerName)).slice(0, 3);
          return (
            <button type="button" key={code} className={cx('cl-tile', golden(code) && 'gold')} style={colors(code)} onClick={() => openPage(code)}>
              <i className="cl-code" aria-hidden>
                {code}
              </i>
              <span className="cl-faces" aria-hidden>
                {faces.reverse().map((p) => (
                  <img key={p.id} src={cutOut(p.playerName)!} alt="" loading="lazy" decoding="async" />
                ))}
              </span>
              <b>{name}</b>
              <span className="cl-n">
                {counts.get(code)}
                <i> of {l.length}</i>
              </span>
              <Bar n={counts.get(code)!} of={l.length} />
            </button>
          );
        })}
      </div>
    </>
  );
  const team = page && page !== 'special' && (
    <>
      <div className={cx('cl-club', golden(page) && 'gold')} style={colors(page)}>
        <i className="cl-code" aria-hidden>
          {page}
        </i>
        <h1>{teamName(page)}</h1>
        <span className="cl-n">
          {n}
          <i> of {list.length} cards</i>
        </span>
        <Bar n={n} of={list.length} />
      </div>
      <div className="cl-chips" role="group" aria-label="Show">
        {FILTERS.map((f) => (
          <button type="button" key={f} className={f === filter ? 'on' : undefined} aria-pressed={f === filter} onClick={() => (setFilter(f), setSpread(0))}>
            {f}
            {f === 'All' ? ` ${list.length}` : f === 'Missing' ? ` ${list.length - n}` : ''}
          </button>
        ))}
      </div>
      {filter === 'All' && (golden(page) ? <GoldPage key={page} code={page} /> : <p className="cl-p">Collect the top twelve and the page turns gold. Their colours are yours for your crest.</p>)}
      {!shown.length ? (
        <p className="cl-p">Nobody is missing. The whole page is yours.</p>
      ) : wide ? (
        <>
          <div className="cl-binder">
            {[0, 1].map((k) => (
              <div key={k} className="cl-leaf">
                {leaves[spread * 2 + k] && (
                  <>
                    {leafHead(spread * 2 + k)}
                    <div className="cl-grid">{leaves[spread * 2 + k].map(pocket)}</div>
                  </>
                )}
              </div>
            ))}
            <span className="cl-rings" aria-hidden>
              <i />
              <i />
              <i />
            </span>
          </div>
          {spreads > 1 && (
            <div className="cl-turn">
              <button type="button" disabled={!spread} onClick={() => setSpread(spread - 1)}>
                Back a page
              </button>
              <span>
                {spread + 1} of {spreads}
              </span>
              <button type="button" disabled={spread >= spreads - 1} onClick={() => setSpread(spread + 1)}>
                Turn the page
              </button>
            </div>
          )}
        </>
      ) : filter === 'All' ? (
        <>
          <Head t="The top twelve" r={`${list.slice(0, TOP).filter(mine).length} of ${Math.min(TOP, list.length)}`} />
          <div className="cl-grid">{list.slice(0, TOP).map(pocket)}</div>
          <Head t="Deep bench" r={`${list.slice(TOP).filter(mine).length} of ${list.length - TOP}`} />
          <div className="cl-grid">{list.slice(TOP).map(pocket)}</div>
        </>
      ) : (
        <div className="cl-grid solo">{shown.map(pocket)}</div>
      )}
    </>
  );
  const all2 = (
    <>
      <Head t="Special cards" r={`${num(special.length)} yours`} />
      {special.length > MANY && (
        <div className="cl-chips kinds" role="group" aria-label="Show">
          {SHELVES.map(({ k, t }) => (
            <button type="button" key={t} className={k === kind ? 'on' : undefined} aria-pressed={k === kind} onClick={() => (setKind(k), setUpTo(AT_ONCE))}>
              {t} {num(k ? special.filter((x) => x.card.kind === k).length : special.length)}
            </button>
          ))}
        </div>
      )}
      <div className="cl-kinds many">
        {onShelf.slice(0, upTo).map(({ p, card }) => (
          <KindPocket key={p.id + card.key} p={p} card={card} mine named onClick={() => openMan(p, card.key)} />
        ))}
      </div>
      {onShelf.length > upTo && <i className="cl-next" ref={next} />}
    </>
  );
  const found = find !== null && (
    <>
      {!wide && search}
      {q.length > 1 ? hits.length ? <div className="cl-grid solo">{hits.map(pocket)}</div> : <p className="cl-p">Nobody by that name.</p> : wide ? null : <p className="cl-p">Two letters are enough.</p>}
    </>
  );
  const body = man ? <Man key={`${man.p.id}${man.card ?? ''}`} p={man.p} mine={men[man.p.playerName]} first={man.card} /> : found && (q.length > 1 || !wide) ? found : page === 'special' ? all2 : team || front;
  const under = man ? teamName(pageOf.get(man.p.playerName) ?? '') : '';

  return (
    <div className={cx('nt', 'cl', wide && 'wide')} role="dialog" aria-modal="true" aria-label="The Collection" ref={box}>
      {wide ? (
        <div className="cl-desk">
          <div className="cl-side">
            <div className="cl-mast">
              <b>The Collection</b>
              <small>
                {num(all)} of {num(COLLECTION_SIZE)} cards
              </small>
            </div>
            {search}
            <ul>
              <li>
                <button type="button" className={cx(!page && !man && q.length < 2 && 'on')} onClick={() => openPage(null)}>
                  <b>All teams</b>
                </button>
              </li>
              {special.length > 0 && (
                <li>
                  <button type="button" className={cx(page === 'special' && !man && q.length < 2 && 'on')} onClick={() => openPage('special')}>
                    <b>Special cards</b>
                    <span>{num(special.length)}</span>
                  </button>
                </li>
              )}
              {PAGES.map(({ code, name }) => (
                <li key={code}>
                  <button type="button" className={cx((man ? pageOf.get(man.p.playerName) === code : page === code && q.length < 2) && 'on')} onClick={() => openPage(code)}>
                    <i style={{ background: teamColors(code, 2000).primary }} />
                    <b>{name}</b>
                    <span>
                      {counts.get(code)}/{pages.get(code)!.length}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="cl-main">
            <div className="cl-deskbar">
              {man || page || q.length > 1 ? (
                <button type="button" onClick={() => (man ? back() : openPage(null))}>
                  {man ? (page === 'special' ? 'Back to special cards' : page ? `Back to the ${teamName(page)}` : 'Back') : 'All teams'}
                </button>
              ) : (
                <span />
              )}
              <button type="button" className="x" onClick={onClose} aria-label="Close The Collection">
                Close
              </button>
            </div>
            {body}
          </div>
        </div>
      ) : (
        <>
          <div className="cl-top">
            <button type="button" aria-label="Back" onClick={back}>
              <svg viewBox="0 0 24 24" aria-hidden>
                <path d="M15 5l-7 7 7 7" />
              </svg>
            </button>
            <b>{man ? under : 'The Collection'}</b>
            {!man && find === null && (
              <button type="button" aria-label="Find a player" onClick={() => (remember(), setFind(''))}>
                <svg viewBox="0 0 24 24" aria-hidden>
                  <circle cx="11" cy="11" r="6" />
                  <path d="M15.5 15.5L20 20" />
                </svg>
              </button>
            )}
          </div>
          <div className="cl-main">{body}</div>
        </>
      )}
    </div>
  );
}
