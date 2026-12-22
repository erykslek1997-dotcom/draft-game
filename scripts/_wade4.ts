import { activeDraftPool } from '../src/engine/draft';
import { reviewRuleHits } from '../src/engine/reviewRules';
import { fillToNine } from '../src/engine/aiV2';
import { primaryStarters } from '../src/engine/rotation';
import { aiRotation } from '../src/engine/finalizeAiRoster';
const P = (n: string) => activeDraftPool.find((p) => p.playerName === n)!;
const r = fillToNine([P('Kawhi Leonard'), P('Kevin Garnett'), P('Dwyane Wade')], 10);
const five = primaryStarters({ roster: r, rotation: aiRotation(r) } as never).map((a: any) => a.player);
console.log(five.map((p: any) => p.playerName).join(', ')); console.log(JSON.stringify(reviewRuleHits(five)));
