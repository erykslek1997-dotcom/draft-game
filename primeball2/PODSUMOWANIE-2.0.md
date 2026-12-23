# Primeball 2.0 — wszystko w jednym miejscu (do przeniesienia na 1.0)

Stan na 2026-12-22. Kod: `primeball2/*.mjs` (Node, bez zależności). Wyniki pomiarów: `primeball2/WYNIKI.md`. Ustalenia gry: `primeball2/PLAN-POLACZENIA.md`.

## 0. Zasady, które przyjęliśmy
1. **Jedna skala dla wszystkiego**: punkty na 100 posiadań (wpływ na wynik), względem sezonu, potem na wspólną linię all-time.
2. **Im mniej zasad, tym lepiej**: żadnych poprawek pod konkretnych graczy; parametry z pomiarów, nie z oka.
3. Zmiany w silniku 1.0 tylko pod przełącznikiem (domyślnie wyłączonym).

## 1. Dane (wszystko już w repo)
| Co | Plik | Zakres |
|---|---|---|
| Statystyki sezonowe graczy | `src/data/raw/playerSeasonStats.csv` | 1947–2026 |
| Gracz–drużyna–minuty | `src/data/raw/playerSeasonTeams.csv` | całość |
| Ratingi drużyn (ORtg/DRtg/SRS) | `src/data/awards/teamSeasons.json` + `src/data/raw/bbref/team_ratings_pre1974.json` | 1951–2026 |
| Prawdziwy RAPM (APBR) | `src/data/apbrRapm.json` | 1997–2014 |
| Piątki z play-by-play | `src/data/raw/pbpLineups/` | 2001–2026 |
| Punkty po asyście | `src/data/raw/pbpstats/*-Player.json` | 2001–2026 |
| BPM sezon / play-offy | `src/data/awards/bpm2.json`, `bpm2Playoffs.json` | 1974+ |
| Serie play-off | `src/data/playoffSeriesOutcomes.json` | 1997+ |
| Nagrody | `src/data/awards/` (allNba, mvp, finalsMvp, allStars, allDefense, dpoy) | całość |

## 2. Cztery statystyki

### TAL — talent (czysta wartość z danych)
- **Model wpływu** (`model.mjs` → `tal.json`): wartość gracza = prior ze statystyk (wagi skalibrowane na RAPM 1997–2012) + poprawka sezonu z wyników drużyny (ORtg/DRtg, regresja grzbietowa λ, wygładzanie w czasie κ). Atak i obrona osobno.
  - Obrona: zbiórki w obronie, przechwyty, bloki jako **pierwiastek z krotności średniej ligi** (malejący zwrot; `DEF_REL`). Usunęło przecenianie Manute Bola.
  - Atak: mocniej z wyników drużyny (`OFF_LAM` 0.1): zgodność z RAPM ataku 0.729 → 0.744.
  - Sprawdziany: RAPM 2013–19 r = 0.64 (atak 0.74, obrona 0.53); stabilność rok-do-roku 0.83.
- **TAL do porównań** (`tal2.mjs` → `tal2.json`): A (atak) + 1.5 × D (obrona). Pary użytkownika 17/20, kolejność 0.78, All-NBA AUC 0.94.
- **Skala all-time** (`allTime.mjs` → `allTime.json`):
  - z w obrębie sezonu (gracze 1500+ min): zAtak + 0.7 × zObrona,
  - + epoka: krzywa łańcucha graczy (pary sezonów, `chainTal2.mjs` → `eraCurve2.json`, kształt 4-5-6) × 0.3,
  - sezon ważony minutami: × min/(min+1000); szczyt = średnia 3 najlepszych sezonów (brakujące = 0) — krótkie kariery ściągane,
  - **na razie tylko sezony od 1974** (wcześniej brak przechwytów i bloków → obrona szacowana, np. Boerwinkle),
  - (nagrody przed 1997 — do usunięcia, przejdą do LEGACY).
  - Sprawdziany: kolejność użytkownika 0.77–0.79, Taylor (w obrębie dekady) 72–75%.

### POR — co gracz daje drużynie bez piłki (`por3.mjs` → `por3.json`)
6 części, każda jako z w obrębie sezonu (obcięte ±3), szczyt 3 sezonów ważony minutami, + epoka jak w TAL:
1. **spacing**: trafione trójki/36 + skuteczność za 3 (ściągnięta do ligi); przed 1980 rzuty wolne × 0.6. Brak spacingu ×1.5 (gdy obrona nie rekompensuje).
2. **bez piłki**: pół nadwyżki skuteczności minus kara za użycie piłki (asysty liczone jako kozłowanie), pół **punktów po asyście/36** (`assisted.mjs`: pbp 2001+, wcześniej przewidywane, R²=0.71) — odróżnia Klaya od Redda.
3. **obrona** ×1.5: 2001+ = 0.4 model + 0.6 **własny RAPM z piątek** (`myRapm.mjs`, obrona r=0.68 vs prawdziwy RAPM); ujemna ×2.
4. **pewność z piłką** ×0.5: straty / (rzuty + straty + asysty).
5. **podawanie** (tylko premia): asysty/36 + asysty na posiadanie.
6. **wysokie** (tylko premia): zbiórki/36.
- Wagi wg roli (wzrost 193→211 cm): spacing i podawanie 1→0.5, wysokie 0.3→0.9. Kara za potrzebę piłki: −0.75 × z użycia powyżej średniej.
- Do zrobienia (ustalone): **role w obronie z 1.0** (obrońca obręczy / na obwodzie, `defensiveRoleProfiles.ts`, `defensiveRoleCoverage`).
- Test: spacing na drużynach 1980+ (`sclDef.mjs`): +0.147 ORtg na Σspacing (90%: 0.06–0.24) → ok. 0.24 pkt ataku na gracza o spacingu +1 z.

### SCL — wartość gracza od roli (krzywa w obie strony)
- **W dół** (`scl.mjs`, 2SLS: zmiana roli wymuszona przez kolegów jako instrument): ile ataku traci gracz przy mniejszym użyciu; płynnie wg rzutu, asyst, użycia. Skala na drużynach (`sclCal.mjs` → `sclScale.json`): kTAL 4.76, pojemność piłki piątki CAP 5.3.
- **W górę / CIĘŻAR** (`sclUp.mjs`): przy większym użyciu: duże użycie +2.4, kreatorzy +2.1, strzelcy +0.2, wysocy −0.4. Kobe 7.7 vs Stockton 0.3.
- Na prawdziwych drużynach (sezon zasadniczy) **brak lidera nie kosztuje** (`sclDef.mjs`).
- **Play-offy** (`poTest.mjs`) — tu liczy się lider:
  - gracze 1974+: ΔOBPM w PO = +1.38 × udział samodzielnych punktów (90%: 1.0–1.8); samo użycie 0,
  - drużyny 1997+: +0.48 serii na jednostkę użycia lidera (≈ +2.0 pkt SRS), −0.25 serii na jednostkę sumy użycia piątki (≈ −1.0 pkt).
- **Wdrożone w drafcie** (zamiast limitu straty SCL): gracz +1.38 × (samodzielne − średnia); drużyna +2.0 × max użycia − 1.0 × suma użycia piątki (punkty / 2.46 → skala TAL).

### LEGACY — reputacja i osiągnięcia (ustalone, NIE zbudowane)
- Osobna, jawna statystyka na karcie. Szczyt = najlepsze 3 kolejne lata wg osiągnięć.
- Składniki: MVP, All-NBA (wagi piątek), tytuły jako 1./2. opcja, Finals MVP, play-offy (wyniki drużyny × rola), All-Star, All-Defense, DPOY. Względem epoki (liczba drużyn, liczba piątek All-NBA).
- Waga w drafcie z przykładów: Kobe w 1. rundzie, Stockton poza nią (dane z boiska stawiają Stocktona wysoko, Nasha nisko — rozjazd z reputacją ma łapać LEGACY).

## 3. Draft i ocena drużyny (`mix.mjs`)
- Zasady gry: jedna pozycja na gracza (najczęstsza główna z 1.0), 10 graczy = 2 na pozycję, starter 34 min, ławka 14 min, bez cap space, jeden szczyt na gracza, 16 drużyn, bez limitu epok.
- Ocena drużyny = jedna liczba: Σ (TAL all-time + premia samodzielnych + w(rola) × POR) × minuty/48 + premia lidera − kara nadmiaru. w(rola) = 0.1, 0.25, 0.4, 0.5, 0.6 (1.→5. w piątce), POR ×min(1, TAL/2.5).
- AI (przeniesione z 1.0 aiV2): skład uzupełniany do 9 neutralnymi zadaniowcami, pierwsze 5 wyborów = piątka (każdy nowa pozycja), patrzenie w przód (para: teraz + kto zostanie). Zasady piątki 1.0 — wyłączone.
- Ostatni draft: R1 LeBron, Jordan, Robinson, Curry, SGA, Jokić, Erving, Shaq, Giannis, Stockton, Kawhi, Bird, Magic, Kareem, KG, Durant; Kobe 25, Wade 9, Harden 21, Luka 23, Westbrook 18, Nash 112.

## 4. Co już jest w 1.0
- `src/engine/grades.ts`: **`PB2=1`** podmienia talent (`effectiveTalent`) na TAL all-time 2.0 (`src/data/pb2Talent.json`, przez kwantyle na skalę 1.0). Pełny draft + sezon: `primeball2/draft-pb2-seed7.txt` (draft sensowny; jedna drużyna 5–77 — do sprawdzenia w symulacji 1.0).

## 5. Jak przenieść na 1.0 (kolejność)
1. **Talent** — gotowe (`PB2=1`). Odświeżyć `pb2Talent.json` po każdej zmianie `allTime.json`.
2. **Ocena drużyny** w 1.0 (`scoring.ts` / to, czego używa AI) → jedna liczba z punktu 3 (POR, premia lidera, kara nadmiaru, minuty). Stara ocena 1.0 tylko jako „cień” do porównań.
3. **Spacing/obrona/dopasowanie 1.0** → części POR (zastąpić, nie dokładać — inaczej liczone podwójnie). Zostawić role obronne 1.0.
4. **Kary 1.0 za nadmiar gwiazd** (heliocentric, on-ball demand) → premia lidera / kara nadmiaru z play-offów.
5. **LEGACY** — zbudować i dodać na kartę.
6. Usunąć z 1.0 ręczne poprawki talentu (nudges, listy wyjątków), gdy 2.0 przejmie ich rolę.
7. Symulacja meczu/sezonu z 1.0 bez zmian.

## 6. Otwarte sprawy
- Stockton w 1. rundzie, Nash nisko, Gus Williams wysoko — dane z boiska tak mówią; LEGACY ma to zrównoważyć.
- Gracze sprzed 1974 wyłączeni (obrona szacowana bez przechwytów/bloków przypisuje zasługi drużyny np. Boerwinkle'owi). Rozwiązanie: ostrożniejszy podział zasług drużyny przed 1974.
- Gobert wysoko w POR (obrona + zbiórki; kara za brak spacingu go nie przebija).
- Waga spacingu w POR vs pomiar na drużynach (0.24 pkt na +1 z) — do zestawienia.
- Jedna drużyna 5–77 w symulacji 1.0 z PB2 — prawdopodobnie błąd rotacji 1.0.
