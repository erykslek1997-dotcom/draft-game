/**
 * 2027-01-01: what the menu knows of The Collection before the player data is there: the famous nights by the day of the year
 * (src/data/momentDays.json) and every team's top twelve (src/data/topTwelve.json). `npx tsx scripts/buildCollectionData.ts`,
 * after any change of the ratings or of moments.json; `scripts/testCollection.ts` says when they are old.
 */
import { writeFileSync } from 'node:fs';
import moments from '../src/data/moments.json';
import { momentDays } from '../src/components/momentDays';
import { pagesBy, TOP } from '../src/components/collectionCards';
import { teamsForSpan } from '../src/engine/spanTeams';

const save = (name: string, x: object) => writeFileSync(new URL(`../src/data/${name}.json`, import.meta.url), `${JSON.stringify(x)}\n`);
save('momentDays', momentDays(moments.list as never));
save('topTwelve', Object.fromEntries([...pagesBy((p) => teamsForSpan(p)[0]?.code ?? '')].map(([code, l]) => [code, l.slice(0, TOP).map((p) => p.playerName)])));
