// Mieszanka do draftu: wartość(runda) = TAL all-time (z, z epoką) − strata SCL w roli tej rundy + w(runda) × POR (z)
// Gwiazdy nie tracą: POR tylko dodaje, a SCL odbiera tylko tyle, ile realnie traci się w mniejszej roli.
// node primeball2/mix.mjs [druzyny=16]  → mix.json
import { readFileSync, writeFileSync } from 'node:fs';
const arg = Object.fromEntries(process.argv.slice(2).map(a => a.split('='))); const TEAMS = +(arg.druzyny || 16);
const AT = new Map(JSON.parse(readFileSync('primeball2/allTime.json', 'utf8')).map(r => [r.n, r.v]));
const RV = JSON.parse(readFileSync('primeball2/roleValue.json', 'utf8')); const RVn = Object.fromEntries((Array.isArray(RV) ? RV : Object.values(RV)).map(r => [r.n, r.role]));
const PO = JSON.parse(readFileSync('primeball2/por3.json', 'utf8'));
const pool = [...AT.keys()].filter(n => RVn[n] && PO.find(p => p.n === n)).slice(0, 400);
const sdOf = a => { const m = a.reduce((s, v) => s + v, 0) / a.length; return [m, Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length)]; };
const [, sdTal] = sdOf(pool.map(n => RVn[n][0])); const [, sdAT] = sdOf(pool.map(n => AT.get(n)));
const pm = Object.fromEntries(PO.map(p => [p.n, p.por])); const [mP, sdP] = sdOf(pool.map(n => pm[n]));
const W = (arg.wagi || '0.1,0.2,0.3,0.4,0.5,0.6,0.6,0.6,0.6,0.6').split(',').map(Number); const FLOOR = +(arg.podloga ?? -1); const ROLE = [0, 1, 2, 3, 4, 4, 4, 4, 4, 4];
const SC = +(arg.scl ?? 0.25); const val = (n, rd) => AT.get(n) - SC * Math.max(0, RVn[n][0] - RVn[n][ROLE[rd]]) / sdTal * sdAT + W[rd] * Math.max(FLOOR, (pm[n] - mP) / sdP) * sdAT;
// prosty draft bez kontekstu: w każdej rundzie drużyny biorą najlepszego dostępnego wg wartości tej rundy
const taken = new Set(), order = [];
for (let rd = 0; rd < 10; rd++) for (let t = 0; t < TEAMS; t++) { let best = null, bv = -1e9; for (const n of pool) if (!taken.has(n)) { const v = val(n, rd); if (v > bv) { bv = v; best = n; } } taken.add(best); order.push({ pick: order.length + 1, rd: rd + 1, n: best, v: +bv.toFixed(2) }); }
writeFileSync('primeball2/mix.json', JSON.stringify(order));
for (let rd = 1; rd <= 10; rd++) console.log(`R${rd}: ` + order.filter(o => o.rd === rd).map(o => o.n).join(', '));
const pk = Object.fromEntries(order.map(o => [o.n, o.pick]));
console.log('\n' + ['Michael Jordan', 'Tim Duncan', 'Kevin Garnett', 'Hakeem Olajuwon', 'Kobe Bryant', 'Larry Bird', 'Wilt Chamberlain', 'Bill Russell', 'Oscar Robertson', 'Jerry West', 'Klay Thompson', 'Danny Green', 'Kyle Korver', 'Rudy Gobert', 'Draymond Green', 'Chauncey Billups', 'Russell Westbrook', 'Damian Lillard', 'Steve Nash'].map(n => `${n.split(' ').pop()} ${pk[n] ?? '-'}`).join(', '));

// --- draft z kontekstem: drużyna wybiera gracza, który najbardziej podnosi wartość jej składu ---
// skład: role wg TAL (najlepszy = 1. opcja); wartość gracza w roli k = TAL − SCL·strata(k) + wR[k]·POR; ławka (6.+) liczy się ×0.3
const wR = [0.1, 0.25, 0.4, 0.5, 0.6]; const BENCH = 0.3;
const P2 = Object.fromEntries(JSON.parse(readFileSync('primeball2/por2.json', 'utf8')).map(p => [p.n, p])); const SS = JSON.parse(readFileSync('primeball2/sclScale.json', 'utf8')); const CAP = SS.CAP ?? 5.3, DU = +(arg.du ?? 0.07);
const [, sdT2] = sdOf(pool.filter(n => P2[n]).map(n => P2[n].tal)); const toAT = sdAT / sdT2;
// SCL z modelu pojemności piłki (skalibrowany): 1. opcja trzyma piłkę, reszta dzieli resztę proporcjonalnie; strata = nachylenie × utracone użycie (≤0.22)

// POZYCJE: każdy skład = 2 × (PG, SG, SF, PF, C); gracz gra na swoich pozycjach + sąsiedniej do głównej. Piątka = najlepsza wg TAL, która obsadza 5 różnych pozycji.
const POSN = ['PG', 'SG', 'SF', 'PF', 'C']; const PJ = JSON.parse(readFileSync('primeball2/positions.json', 'utf8')); const POS_ON = arg.pozycje !== '0';
// pozycje z Primeball 1.0 (draftPool: główna + dodatkowe, suma po okresach kariery); brak → positions.json; bez dokładania sąsiednich
const nrm = x => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); const V1 = {}; for (const r of JSON.parse(readFileSync('src/data/draftPool.json', 'utf8'))) { const k = nrm(r.playerName); V1[k] ??= {}; V1[k][r.primaryPosition] = (V1[k][r.primaryPosition] || 0) + 1; }
// JEDNA pozycja na gracza: najczęstsza główna pozycja z Primeball 1.0 (draftPool); brak → pierwsza z positions.json
const ELC = {}; const elig = n => ELC[n] ??= (() => { const v = V1[nrm(n)]; const p = v ? Object.entries(v).sort((a, b) => b[1] - a[1])[0][0] : (PJ[n] || ['SF'])[0]; return [POSN.indexOf(p)].filter(i => i >= 0); })();
const match = (ns, cap) => { const slot = Array(5).fill(0).map(() => []); const tryP = (n, seen) => { for (const p of elig(n)) { if (seen.has(p)) continue; seen.add(p); if (slot[p].length < cap) { slot[p].push(n); return true; } for (let j = 0; j < slot[p].length; j++) { const o = slot[p][j]; slot[p].splice(j, 1); if (tryP(o, seen)) { slot[p].push(n); return true; } slot[p].splice(j, 0, o); } } return false; };
  const ok = []; for (const n of ns) if (tryP(n, new Set())) ok.push(n); ok.slot = slot; return ok; };
const startersOf = ns => POS_ON ? match([...ns].sort((x, y) => AT.get(y) - AT.get(x)), 1) : [...ns].sort((x, y) => AT.get(y) - AT.get(x)).slice(0, 5);
const fits = (ns, n) => !POS_ON || match([...ns, n], 2).length === ns.length + 1;
const SCL_MAL = arg.malejaca !== '0', MIN_S = +(arg.minS ?? 34), MIN_B = +(arg.minB ?? 14);
const PORTAL = +(arg.porTal ?? 2.5);
// PLAY-OFFY (poTest.mjs, jedna skala): gracz +1.38 pkt ataku na pełny udział samodzielnych punktów (względem średniej);
// drużyna +2.0 pkt na jednostkę użycia lidera (max w piątce) i −1.0 pkt na jednostkę sumy użycia piątki. Zastępuje limit straty SCL. Punkty → skala AT: / 2.46 (rozrzut ataku w sezonie).
const PO_ON = arg.po !== '0', SDA = 2.46; const SELF = {}; { const TT = JSON.parse(readFileSync('primeball2/tal.json', 'utf8')); const ASd = JSON.parse(readFileSync('primeball2/assisted.json', 'utf8'));
  const PTS = new Map(readFileSync('src/data/raw/playerSeasonStats.csv', 'utf8').trim().split('\n').slice(1).map(l => { const c = l.split(','); return [c[0] + '|' + c[2], +c[5] / Math.max(1, +c[4]) * 36]; }));
  const acc = {}; for (const e of TT) { if (e.min < 1500 || e.y < 1974) continue; const p = PTS.get(e.id + '|' + e.y), a = ASd[e.id + '|' + e.y]; if (!p || a == null) continue; (acc[e.n] ??= []).push(Math.max(0, Math.min(1, 1 - a / p))); }
  for (const n in acc) SELF[n] = acc[n].reduce((x, v) => x + v, 0) / acc[n].length; }
const selfM = (() => { const v = pool.map(n => SELF[n]).filter(x => x != null); return v.reduce((a, b) => a + b, 0) / v.length; })();
const ATpo = n => AT.get(n) + (PO_ON && SELF[n] != null ? 1.38 * (SELF[n] - selfM) / SDA : 0);
const teamVal = ns => { const five = startersOf(ns).sort((x, y) => AT.get(y) - AT.get(x)); const a = [...five, ...ns.filter(n => !five.includes(n)).sort((x, y) => AT.get(y) - AT.get(x))]; const u = n => P2[n]?.u ?? 1, sl = n => P2[n]?.s ?? 0;
  const room = Math.max(0, CAP - u(five[0] ?? '')); const need = five.slice(1).reduce((t, n) => t + u(n), 0); const c = need > room ? room / need : 1; let v = 0;
  a.forEach((n, i) => { const k = Math.min(i, 4); const du = Math.min(DU, u(n) * (1 - c)); const loss = PO_ON || i === 0 || i >= 5 ? 0 : sl(n) * (SCL_MAL ? du * du / DU : du) * toAT; /* malejąca strata: pierwsze oddane posiadania tanie */ const x = ATpo(n) - loss + wR[k] * Math.min(1, Math.max(0.25, AT.get(n) / PORTAL)) * Math.max(FLOOR, (pm[n] - mP) / sdP) * sdAT; v += x * (i < 5 ? MIN_S : MIN_B) / 48; }); if (PO_ON && five.length) v += (2.0 * Math.max(...five.map(u)) - 1.0 * five.reduce((t, n) => t + u(n), 0)) / SDA; return v; };

// ===== AI draftu wg Primeball 1.0 (aiV2): =====
// 1) wartość = skład uzupełniony do 9 NEUTRALNYMI zadaniowcami (ten sam poziom na każdej pozycji, tam gdzie najcieniej) — nigdy pół-pusty skład
// 2) pierwsze 5 wyborów = piątka: każdy musi obsadzać nową pozycję
// 3) zasady piątki (z 16 idealnych piątek użytkownika): max 1 obwodowy kreator z dużym użyciem, nie 3 gracze z dużym użyciem,
//    nie 3 nie-strzelców, nie 2 obwodowych nie-strzelców, nie 2 słabo broniących obwodowych, piąty musi dać kotwicę (wysoki z mocną obroną)
// 4) patrzenie w przód: prognoza wyborów drużyn przed moją następną turą; wybór = najlepsza PARA (teraz + najlepszy, który zostanie)
// 5) max 1 gracz sprzed 1976 w drużynie
const PO3 = Object.fromEntries(PO.map(p => [p.n, p])); const YR = Object.fromEntries(JSON.parse(readFileSync('primeball2/allTime.json', 'utf8')).map(r => [r.n, r.y]));
const FILL_AT = +(arg.filler ?? (() => { const a = pool.map(n => AT.get(n)).sort((x, y) => y - x); return a[150] ?? 1; })());
const FILL = POSN.map((p, i) => '_' + p); FILL.forEach((f, i) => { AT.set(f, FILL_AT); pm[f] = mP; ELC[f] = [i]; });
const TARGET = [2, 2, 2, 1.5, 1.5];
const fill9 = ns => { const out = [...ns]; let k = 0; while (out.length < 9) { const cnt = p => out.filter(n => elig(n)[0] === p).length / TARGET[p]; const p = [0, 1, 2, 3, 4].sort((a, b) => cnt(a) - cnt(b))[0]; out.push(FILL[p] + (k++ ? '' : '')); } return out; };
const val9 = ns => teamVal(fill9(ns));
const u = n => P2[n]?.u ?? 1, spc = n => PO3[n]?.spacing ?? 0, dfn = n => PO3[n]?.obrona ?? 0, big = n => elig(n)[0] >= 3, guard = n => elig(n)[0] <= 1;
const ROLES = arg.zasady === '1', USG = +(arg.usg ?? 1.3);
const broken = five => { if (five.filter(n => guard(n) && u(n) >= USG).length >= 2) return true; if ([...five].map(u).sort((a, b) => b - a)[2] >= USG) return true;
  const ns = five.filter(n => spc(n) < -0.3); if (ns.length >= 3 || ns.filter(n => !big(n)).length >= 2) return true; if (five.filter(n => !big(n) && dfn(n) < -0.3).length >= 2) return true;
  if (five.length === 5 && Math.max(-9, ...five.filter(big).map(dfn)) < 1) return true; return false; };
const old = n => (YR[n] ?? 2000) < 1976;
function aiPick(teams, t, tk, rd, seq, T) { const r = teams[t]; const legal = n => !tk.has(n) && fits(r, n) && !(old(n) && r.some(old));
  let c = pool.filter(legal); if (r.length < 5) { const f5 = c.filter(n => match([...r, n], 1).length === r.length + 1); if (f5.length) c = f5; if (ROLES) { const ok = c.filter(n => !broken([...r, n])); if (ok.length) c = ok; } }
  const sc = c.map(n => ({ n, v: val9([...r, n]) })).sort((a, b) => b.v - a.v); if (!sc.length) return null; let top = sc[0].n;
  if (arg.przod !== '0' && r.length < 8) { const pos = seq.indexOf(t); const between = [...seq.slice(pos + 1), ...(rd + 1 < 10 ? [...seq].reverse().slice(0, (rd % 2 ? T - 1 - (T - 1 - pos) : T - 1 - pos)) : [])].filter(x => x !== t);
    const gone = new Set(); for (const o of between) { const ro = teams[o]; let b = null, bv = -1e9; for (const n of pool.slice(0, 200)) { if (tk.has(n) || gone.has(n) || !fits(ro, n)) continue; const v = val9([...ro, n]); if (v > bv) { bv = v; b = n; } } if (b) gone.add(b); }
    let bp = -1e9; for (const { n } of sc.filter(x => x.v >= sc[0].v - 0.4).slice(0, 6)) { const r1 = [...r, n]; let b2 = -1e9; for (const q of c.slice(0, 60)) { if (q === n || gone.has(q) || !fits(r1, q)) continue; b2 = Math.max(b2, val9([...r1, q])); } if (b2 > bp) { bp = b2; top = n; } } }
  return top; }
if (arg.kontekst !== '0') { const teams = Array.from({ length: TEAMS }, () => []); const tk = new Set(), ord = [];
  for (let rd = 0; rd < 10; rd++) { const seq = rd % 2 ? [...Array(TEAMS).keys()].reverse() : [...Array(TEAMS).keys()];
    for (const t of seq) { const pick = aiPick(teams, t, tk, rd, seq, TEAMS); tk.add(pick); teams[t].push(pick); ord.push({ pick: ord.length + 1, rd: rd + 1, team: t + 1, n: pick }); } }
  writeFileSync('primeball2/mixDraft.json', JSON.stringify({ ord, teams }));
  console.log('\n=== DRAFT Z KONTEKSTEM (wąż, 16 drużyn) ===');
  for (let rd = 1; rd <= 4; rd++) console.log(`R${rd}: ` + ord.filter(o => o.rd === rd).map(o => o.n).join(', '));
  const pk2 = Object.fromEntries(ord.map(o => [o.n, o.pick])); console.log(['Michael Jordan', 'Kobe Bryant', 'Tim Duncan', 'Kevin Garnett', 'Hakeem Olajuwon', 'Larry Bird', 'Oscar Robertson', 'Jerry West', 'Klay Thompson', 'Danny Green', 'Draymond Green', 'Chauncey Billups', 'Russell Westbrook', 'Rudy Gobert'].map(n => `${n.split(' ').pop()} ${pk2[n] ?? '-'}`).join(', '));
  for (const t of [0, 7, 15]) console.log(`Drużyna ${t + 1}: ` + teams[t].join(', ')); }
if (arg.debug) { const d = JSON.parse(readFileSync('primeball2/mixDraft.json', 'utf8')); const n = arg.debug; console.log(n, 'w puli:', pool.includes(n), 'AT', AT.get(n), 'POR z', ((pm[n] - mP) / sdP).toFixed(2), 'toAT', toAT.toFixed(3));
  const t = d.teams[0]; console.log('przyrost dla drużyny 1 po 5 graczach:', (teamVal([...t.slice(0, 5), n]) - teamVal(t.slice(0, 5))).toFixed(2), 'vs', t[5], (teamVal(t.slice(0, 6)) - teamVal(t.slice(0, 5))).toFixed(2)); }
if (arg.druzyny_wynik !== '0' && arg.kontekst !== '0') { const d = JSON.parse(readFileSync('primeball2/mixDraft.json', 'utf8'));
  const rk = d.teams.map((t, i) => ({ i: i + 1, v: teamVal(t), five: (() => { const m = match([...t].sort((x, y) => AT.get(y) - AT.get(x)), 1); return POSN.map((p, i) => `${p} ${m.slot[i][0] ?? '—'}`); })(), bench: t.filter(n => !startersOf(t).includes(n)) })).sort((a, b) => b.v - a.v);
  console.log('\n=== RANKING SKŁADÓW ==='); for (const r of rk) console.log(`${String(r.i).padStart(2)}. ${r.v.toFixed(1)} | ${r.five.join(', ')} || ${r.bench.join(', ')}`); }
