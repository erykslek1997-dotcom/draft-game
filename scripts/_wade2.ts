import { activeDraftPool } from '../src/engine/draft';
import { pickForAi } from '../src/engine/aiDrafter';
import { scoreTeam } from '../src/engine/scoring';
import { aiRotation } from '../src/engine/finalizeAiRoster';
import { fillToNine } from '../src/engine/aiV2';
import { normalizePlayerName } from '../src/data/schema';
const P = (n: string) => activeDraftPool.find((p) => p.playerName === n)!;
const taken = ['Kareem Abdul-Jabbar','Nikola Jokić','Shai Gilgeous-Alexander','Magic Johnson','Kobe Bryant','Kevin Durant','Kawhi Leonard','Kevin Garnett','Pascal Siakam','Dirk Nowitzki','Anthony Davis','Scottie Pippen','Karl Malone','Jayson Tatum','Tracy McGrady','Andre Iguodala','Victor Wembanyama','Alonzo Mourning','Karl-Anthony Towns','Rudy Gobert','Danny Green','Draymond Green','Sidney Moncrief','Mark Price','Derrick White','Mike Conley','Jalen Williams','Michael Jordan','LeBron James','Larry Bird','Hakeem Olajuwon','Stephen Curry',"Shaquille O'Neal",'Tim Duncan','Giannis Antetokounmpo','David Robinson'].map(normalizePlayerName);
const roster = [P('Kawhi Leonard'), P('Kevin Garnett'), P('Danny Green')];
const avail = activeDraftPool.filter((p) => !taken.includes(normalizePlayerName(p.playerName)));
console.log('Wade dostępny', avail.some((p) => p.playerName === 'Dwyane Wade'), 'skład', roster.map((p) => p.playerName + ' ' + p.spanLabel + ' ' + p.primaryPosition).join(', '), 'fga', roster.reduce((a, p) => a + p.fga, 0).toFixed(1));
for (const c of ['Dwyane Wade', 'Mike Conley', 'Chris Paul', 'Jason Kidd']) { const p = activeDraftPool.find((x) => x.playerName === c); if (!p) continue; const r = fillToNine([...roster, p], 10); const b = scoreTeam({ id: 'x', name: '', draftSlot: 0, isHuman: false, roster: r, rotation: aiRotation(r) } as never); console.log(c, p.spanLabel, p.primaryPosition, 'fga', p.fga, 'ocena', b.overallExact.toFixed(2)); }
for (const strategy of ['starting-five-first', 'stack-stars', 'value-hunter'] as const) { let s = 3; const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647); const pk = pickForAi(roster, roster.map((p) => p.fga), avail, 16, 52, rng, { rosterSize: 10, capLimit: 135, strategy, profileStrength: 0, boardSeed: 3, planTeam: 'sjc' + strategy } as never); console.log(strategy, '->', pk.playerName, pk.spanLabel); }
