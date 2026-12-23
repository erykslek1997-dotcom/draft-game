# Plan połączenia: silnik 1.0 + metryki 2.0

**Zasady:** jedna skala dla wszystkiego (pts/100 posiadań, te same jednostki w ocenie gracza, drużyny i symulacji); im mniej zasad, tym lepiej (żadnych łatek pod konkretnych graczy, żadnych progów „jeśli X to Y” tam, gdzie wystarczy wzór).

## Bierzemy z 1.0 (działa, to „rama” gry)
- UI draftu i gry, eksport, multiplayer, daily.
- Pula graczy z oknami kariery (3-letnie okna) i pozycje z kompetencją na pozycji (positionCompetence).
- AI draftu v2 (aiV2.ts): skład uzupełniany do 9 neutralnymi zadaniowcami, pierwsze 5 = piątka, patrzenie w przód. (Zasady piątki: wyłączone.)
- Symulacja meczu/sezonu/play-offów (liveGame, liveSeason) — do sprawdzenia (bilans 5–77 w seed 7).

## Bierzemy z 2.0 (jedna skala)
- **TAL** (model wpływu + epoka + nagrody przed 1997) → talent gracza.
- **POR** (spacing, bez piłki, obrona z RAPM, pewność, podawanie, zbiórki) → zamiast spacingu/obrony/dopasowania 1.0.
- **SCL** (pojemność piłki, kalibracja na drużynach) → zamiast kar 1.0 za nadmiar gwiazd i „on-ball demand”.

## Do usunięcia z 1.0 (gdy 2.0 przejmie)
- Ręczne poprawki talentu (nudges, listy wyjątków, historyczne korekty per gracz).
- Wielowarstwowa ocena drużyny (Starpower/Offense/Defense/Chemistry + dziesiątki składników) → jedna liczba: suma wkładów graczy w punktach na 100 posiadań (TAL − SCL + POR wg roli).

## Kolejność (jedna rzecz naraz, każda pod przełącznikiem PB2, domyślnie wył.)
1. Talent 2.0 w silniku ✅ (PB2=1, seed 7: draft sensowny).
2. Ocena drużyny = jedna liczba w skali 2.0 (zamiast scoring.ts) — tego używa AI i ranking.
3. Symulacja meczu sterowana tą samą skalą (rating ataku/obrony drużyny z sumy wkładów).
4. Usuwanie zbędnych zasad 1.0, które 2.0 zastąpiło.
5. Poprawki 2.0 w toku: krótkie kariery (Wemby), malejąca strata SCL.

## Ustalenia (zasady gry na teraz)
- POR i SCL **zastępują** odpowiedniki z 1.0; ocena 1.0 tylko jako „cień” do porównań. Interakcje w piątce przenosimy do 2.0 w tej samej skali.
- **Jedna pozycja na gracza**: najczęstsza główna pozycja z okien kariery w 1.0.
- **Roster 10 graczy, po 2 na pozycję** (PG, SG, SF, PF, C). Bez cap space.
- **Minuty stałe: starter 34, ławkowicz 14** (wkład w ocenie drużyny ważony minutami: 34/48 i 14/48).
- **Jeden szczyt na gracza** (średnia z 3 najlepszych sezonów, jak w 2.0). Wybór okien kariery wróci później.
- **Bez limitu graczy sprzed 1976** — skala z korektą epoki ma to załatwić sama (limit pokazałby jej wady).
- Draft testowy: **16 drużyn**.

## LEGACY — czwarta statystyka (ustalenia, jeszcze nie budowana)
- Osobna, jawna statystyka (widoczna na karcie obok TAL, POR, SCL). Nagrody znikają z TAL (TAL = tylko dane).
- Liczona ze **szczytu** gracza (nie całej kariery).
- Składniki: MVP, All-NBA; tytuły jako 1./2. opcja; Finals MVP i występy w play-offach; All-Star, All-Defense, DPOY. Względem epoki (liczba drużyn, liczba piątek All-NBA).
- Waga w drafcie: ustalona na przykładach wskazanych przez użytkownika.
- Do ustalenia: definicja szczytu (te same 3 sezony co TAL czy najlepsze 3 lata w LEGACY), miara play-offów, przykłady do kalibracji wagi.
- Szczyt w LEGACY: najlepsze 3 kolejne lata wg osiągnięć (nie te same co TAL).
- Play-offy: wyniki drużyny (wygrane serie, finały) ważone rolą gracza.
- Kalibracja wagi: Kobe wchodzi do 1. rundy; Stockton spada z 1. rundy (mało rzucał, nie pociągnie ataku).

## Ustalenia (cd.)
- **SCL = krzywa wartości od roli w obie strony**: w dół (zadaniowiec, dzisiejszy SCL) i w górę (CIĘŻAR — czy udźwignie atak jako 1. opcja). Na karcie: „jako lider / jako zadaniowiec”.
- **Rola w ataku: 1. opcją jest ten, kto najlepiej dźwiga** (górna strona krzywej), nie najwyższy TAL.
- **Role w obronie: tak** — piątka potrzebuje obrońcy obręczy i obrońcy na obwodzie (kryjącego najlepszego rywala).
- **Bez innych interakcji** w piątce (spacing, podający — nie, na razie).
- **Symulacja sezonu/meczu/play-offów i jej zasady — z 1.0 bez zmian.** Błędne koło w 1.0 było w ocenie graczy i AI; to przebudowujemy.
- Role obronne i koszt braku roli w piątce: **z 1.0** (`src/data/defensiveRoleProfiles.ts`, `defensiveRoleCoverage` w `src/engine/fit.ts`) — przeliczone na skalę 2.0.

## Kolejność pracy
1. SCL w górę (CIĘŻAR) — ta sama krzywa co SCL.
2. Role w obronie (z 1.0) w ocenie piątki.
3. LEGACY (szczyt = najlepsze 3 kolejne lata wg osiągnięć; play-offy z wyników drużyny × rola).
4. Waga LEGACY: Kobe w 1. rundzie, Stockton poza nią.
5. Podpięcie do silnika 1.0 (PB2), symulacja z 1.0 bez zmian.
