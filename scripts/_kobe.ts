// Wybór #17 SYR z eksportu użytkownika: Kawhi już jest; Drexler 1990-92 czy Kobe 2007-09?
import { draftPool } from '../src/data/draftPool';
import { effectiveTalent } from '../src/engine/grades';
import { scoreTeam } from '../src/engine/scoring';
import { aiRotation } from '../src/engine/finalizeAiRoster';
import { computeDefensiveTalent } from '../src/engine/defensiveTalent';
import { computeOffensiveTalent } from '../src/engine/talent';
import { computeSpacing } from '../src/engine/spacing';
import { fillToNine } from '../src/engine/aiV2';
const sp = (n: string, y: string) => draftPool.find((p) => p.playerName === n && p.spanLabel === y)!;
const kawhi = sp('Kawhi Leonard', '2015-17'), dr = sp('Clyde Drexler', '1990-92'), kb = sp('Kobe Bryant', '2007-09');
for (const p of [dr, kb]) console.log(p.playerName, 'TAL', effectiveTalent(p), 'O', computeOffensiveTalent(p), 'D', computeDefensiveTalent(p), 'SPC', computeSpacing(p), 'FGA', p.fga);
for (const p of [dr, kb]) { const r = fillToNine([kawhi, p], 10); const t = { id: 'x', name: '', draftSlot: 0, isHuman: false, roster: r, rotation: aiRotation(r) } as never; const b = scoreTeam(t); console.log(p.playerName, 'ocena z Kawhi + zadaniowcy:', b.overallExact.toFixed(2), 'off', b.offenseScore, 'def', b.defenseScore, 'fit', Math.round(b.fitScore), 'spc', Math.round(b.spacingScore)); }
import { pickForAi, setAiDraftDebug } from '../src/engine/aiDrafter';
import { activeDraftPool } from '../src/engine/draft';
import { normalizePlayerName } from '../src/data/schema';
const gone = ['Michael Jordan', 'LeBron James', 'Larry Bird', 'Hakeem Olajuwon', 'Stephen Curry', "Shaquille O'Neal", 'Tim Duncan', 'Giannis Antetokounmpo', 'Nikola Jokić', 'Shai Gilgeous-Alexander', 'David Robinson', 'Kevin Durant', 'Kareem Abdul-Jabbar', 'Kevin Garnett', 'Magic Johnson', 'Kawhi Leonard'].map(normalizePlayerName);
let avail = activeDraftPool.filter((p) => !gone.includes(normalizePlayerName(p.playerName)) && p.playerName !== 'Clyde Drexler' && p.playerName !== 'Kobe Bryant');
avail = [dr, kb, ...avail];
const out: string[] = []; const log = console.log; console.log = (...a: unknown[]) => out.push(a.map(String).join(' ')); console.table = (r: unknown) => out.push(JSON.stringify(r).slice(0, 1500)); console.groupCollapsed = console.log as never; console.groupEnd = () => {};
setAiDraftDebug(true);
const res: string[] = [];
for (const strategy of ['starting-five-first', 'stack-stars', 'value-hunter'] as const) for (const seed of [1, 2, 3]) {
  let s = seed; const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const pick = pickForAi([kawhi], [kawhi.fga], avail, 16, 17, rng, { rosterSize: 10, capLimit: 135, strategy, profileStrength: 0, boardSeed: seed, planTeam: 'syr' + seed + strategy } as never);
  res.push(strategy + ' ' + seed + ': ' + pick.playerName); }
setAiDraftDebug(false); console.log = log;
console.log(res.join('\n'));
for (const l of out.slice(0, 400)) if (/drexler|bryant/i.test(l)) console.log(l.slice(0, 300));
