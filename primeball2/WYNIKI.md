# Primeball 2.0 — szybkie sprawdzenie nowego TAL (2026-12-21)

Skrypt: `node primeball2/quickcheck.mjs` (stare TAL do porównania: `npx tsx primeball2/oldTal.ts`).
Wzór: 11 statystyk z box score na 36 min (punkty, nadwyżka skuteczności × próby, 3PA, asysty, zbiórki A/O,
przechwyty, bloki, straty, faule, minuty/mecz), wagi dobrane regresją grzbietową tak, by przewidywały RAPM.

## Wyniki (wszystko zmierzone)

| Test | Nowy wzór | Stare TAL | Uwagi |
|---|---|---|---|
| RAPM razem, test 2013–19 (uczony 1997–2012) | 0.52 (1 sezon), 0.56 (cel 3-letni) | — | RAPM sam ze sobą rok do roku tylko 0.37 |
| Stabilność rok do roku | 0.70 | — | RAPM 0.37 |
| RAPM atak, te same sezony | 0.66 | 0.67 | stary atak nie używa RAPM — **uczciwy remis**, nowy 11 statystyk vs setki linii |
| RAPM obrona, te same sezony | 0.43 (box), 0.46 (+ All-Defense) | 0.70 | stary używa RAPM i nagród wprost — przewaga częściowo „z odpowiedzi” |
| Historyczny APM 1977–96 (inna epoka) | 0.67–0.70 | 0.70 | wzór przenosi się między epokami; stary używa tego APM |
| DARKO 2020–26 (inna epoka) | 0.67 | — | DARKO częściowo sam bazuje na box score |
| Prawdziwe piątki 2008+ (net rating), te same 720 | sam box 0.39; **box + wpływ 0.56** | 0.49 | stary silnik nie używa piątek — najuczciwszy test |

„Box + wpływ”: wynik z box score jako punkt wyjścia, łączony z wpływem tam, gdzie jest
(RAPM 1997–2019 ważony liczbą posiadań; DARKO 1997–2026; historyczny APM 1977–2016).
Przed 1977 zostaje sam box score.

## Wniosek

**Kierunek ma sens.** Prosty, przejrzysty wzór dorównuje staremu w ataku i — z wpływem — bije stare TAL
na prawdziwych piątkach (0.56 vs 0.49). Dane potrzebne do tego już są w repo (`src/data/awards/`:
historicalApm, darko, allDefense, dpoy, teamSeasons) — internet na razie niepotrzebny.

## Znalezione problemy (do naprawy w kolejnych krokach)

1. **Obrona z samego box score jest słaba** (0.43). Box nie widzi obrony — dlatego wpływ (RAPM/DARKO/APM) jest potrzebny.
2. **Gwiazdy są ściśnięte** — Jordan ’91 +3.4, Wilt ’67 +2.8, Nash ’05 +1.2: regresja liniowa ciągnie skrajności do średniej.
   Potrzebna skala nieliniowa albo kalibracja na Twojej kolejności draftu (egzamin POR).
3. **Przed 1974 brak przechwytów i bloków** (w wzorze = 0) — Russell ’65 tylko +0.7. Trzeba je szacować (wzrost, zbiórki, pozycja).
4. **Ten sam problem w starym silniku**: stara obrona (`defensiveTalent.ts`, 1567 linii) i `realValueFloor.ts` używają wprost RAPM,
   historycznego APM, All-Defense i DPOY — dlatego część jego przewagi w testach to „znajomość odpowiedzi”.

## Przykłady (nowy: +/- na 100 posiadań, źródło wpływu; stare TAL)

| Gracz | Nowy | Źródło | Stare TAL |
|---|---|---|---|
| Brook Lopez 2013 | −0.6 | RAPM | — |
| Brook Lopez 2019 | +2.7 | RAPM | 65 |
| Brook Lopez 2023 | +1.8 | DARKO | — |
| Draymond Green 2016 | +7.2 | RAPM | 86 |
| Kevin Garnett 2004 | +5.6 | RAPM | — |
| SGA 2025 | +4.3 | DARKO | 97 |
| Wembanyama 2025 | +3.9 | DARKO | 82 |
| Hakeem 1994 | +3.5 | APM | 97 |
| Jordan 1991 | +3.4 | box | 103 |
| Wilt 1967 | +2.8 | box | — |
| Russell 1965 | +0.7 | box | 85 |

## Egzamin kolejności all-time (Spearman z kolejnością użytkownika, 78 graczy, szczyt = 2 najlepsze sezony)

| Wariant | Spearman |
|---|---|
| stare TAL (strojone ręcznie pod oceny użytkownika) | 0.905 |
| sam box score | 0.628 |
| box + wpływ (na 100 posiadań) | 0.568 |
| box + wpływ + obciążenie (k=0.2) | 0.723 |

Wpływ na posiadanie nie widzi, ile gracz dźwiga: bez obciążenia Danny Green 59→11, Bird 11→57, Magic 12→53, Hakeem 8→45.
Z obciążeniem rozjazdy to głównie: Nash 20→58, Russell 50→77 (brak bloków przed 1974), Lillard 58→17, Tatum 52→22, Edwards 72→33.

## Łańcuch graczy — siła ligi (`node primeball2/chain.mjs`, wykres `primeball2/krzywa-epoki.png`)

Miara tylko ze statystyk dostępnych od 1947 (punkty, skuteczność względem ligi, asysty, zbiórki), względna w sezonie.
Zmiana oceny tych samych graczy rok do roku = efekt lat w lidze + efekt sezonu; siła ligi = suma efektów sezonu.

- **Kształt stały we wszystkich wariantach:** liga silniejsza z roku na rok; skok przy połączeniu z ABA (~1977); płasko w latach 1965–76 (ekspansje).
- **Skala zależy od założenia, w którym roku kariery gracz „stoi w miejscu”** — 1965: −1.4 / −4.5 / −7.4 (szczyt w 4–6 / 6–8 / 8–10 roku). Dane same tego nie rozstrzygną.
- **Kotwica użytkownika (gwiazdy lat 60. w rundach 2–4)** pasuje tylko do najłagodniejszego wariantu (zielony): Wilt 50., Oscar 38., West 180.
  W pozostałych wypadają poza draft. Ale ta sama prosta miara daje Curry 2., Nash 6., Jordan 19., Russell 1062. — miara bez obrony jest za słaba na ranking,
  więc to sprawdzenie skali jest tylko orientacyjne.

## „RAPM z sezonów” — jedna metoda wpływu dla wszystkich (`node primeball2/seasonRapm.mjs`)

Wynik drużyny w sezonie (SRS) wyjaśniany minutami jej graczy; wartość gracza = box score (względem ligi) + stała poprawka gracza δ
(regresja grzbietowa, jak w RAPM, tylko na sezonach drużyn zamiast posiadań). Dane: składy z minutami (`playerSeasonTeams.csv`)
+ SRS drużyn (`teamSeasons.json`, od 1973-74). **Przed 1974 brak wyników drużyn w repo — do dociągnięcia (basketball-reference).**

| Wariant | zgodność z prawdziwym RAPM (1997–2019, n=3901) |
|---|---|
| sam box score | 0.609 |
| box + RAPM z sezonów (λ=10) | **0.666** |

Sam box wyjaśnia wyniki drużyn w r = 0.76. Poprawki δ (λ=5) mają sens koszykarski:
plus — Duncan, Rodman, Parker, Pippen, Bird, LeBron, Moncrief, Robinson, Ginóbili, Steven Adams;
minus — Ricky Davis, Abdur-Rahim, Bryant Reeves, Nick Young (puste punkty).
Lopez −0.2 (cała kariera: Nets + Bucks razem), Moses +1.0, Draymond +1.0, Ben Wallace +0.7.

## Obrona jako reszta: „cały wpływ − atak” (`node primeball2/residualD.mjs`)

Sprawdzian: prawdziwy RAPM obrona (3-letni), sezony 2013–19, gracze 1000+ min; wzory uczone na 1997–2012.

| Wariant | r |
|---|---|
| obrona z box score | 0.44 |
| cały wpływ (1 sezon) − atak z box | 0.61 |
| 0.3 × (wpływ − atak) + 0.7 × box obrona | **0.67** |

Uwaga: cały wpływ 1 sezonu i cel (obrona 3-letnia) dzielą ten sam sezon — część zysku może być z tego. Uczciwy test: wpływ z wyników drużyn („RAPM z sezonów”) zamiast prawdziwego RAPM.

## Model TAL atak + obrona (`node primeball2/model.mjs`, sprawdziany `node primeball2/check.mjs`)

- Wagi box score: kalibracja na RAPM 3-letnim 1997–2012 (atak i obrona osobno). **Nie** dopasowujemy wag do wyników drużyn — tam uczą się „księgowości” (rating drużyny = suma jej rzutów/strat), zgodność z RAPM spadła do 0.31.
- Poprawka gracza z wyników drużyn (rating ataku i obrony 1974–2026), zmienna w czasie (λ, κ wybrane na odłożonych drużynach).
- Brakujące statystyki szacowane: straty przed 1978, przechwyty/bloki/zbiórki A-O przed 1974 (3819 sezonów).
- WOWYR jako obserwacja obrony (cały wpływ − atak), 647 graczy, 61 sprzed 1974. W latach z wynikami drużyn nic nie zmienia (neutralny), działa tam, gdzie brak innych danych.

| Sprawdzian | Wynik | Wcześniej |
|---|---|---|
| atak vs RAPM 3-letni 2013–19 | **0.72** | 0.66 (stary 0.67) |
| obrona vs RAPM 3-letni | **0.53** | 0.44 (sam box) |
| razem vs RAPM 3-letni | 0.65 | — |
| odłożone drużyny: atak / obrona | 0.93 / 0.69 | sam box 0.91 / 0.33 |
| prawdziwe piątki 2008+ | 0.53 | stare TAL 0.49 |
| stabilność rok do roku | 0.84 | — |
| kolejność użytkownika (szczyt 3 sezonów, bez epoki) | **0.78** | szybki test 0.57–0.72; stare TAL 0.905 (strojone pod użytkownika) |
| skala: RAPM ≈ 1.03 × TAL | skalibrowana | — |

Top szczytów (bez epoki): Curry, SGA, Jordan, LeBron, Jokić, Robinson, Wilt, Giannis, Kareem, Magic, Kawhi, Stockton, CP3, Shaq, Durant.
Rozjazdy z kolejnością użytkownika: Gobert 64→29, Chet 71→31, Butler 66→33, Tatum 52→25, Stockton 36→12, Wilt 31→7 (epoka jeszcze nie odjęta) | Jrue 41→72, Anunoby 46→77, J. Williams 39→66, West 28→54.

Stan znanych problemów:
- faule na plus / zbiórki A na minus — **rozwiązane** (cel 3-letni + podział atak/obrona).
- poprawka stała na całą karierę — **rozwiązane** (zmienna w czasie); Lopez Nets 2013 +0.8 → Bucks 2019 +1.3 / 2023 +1.5 (kierunek dobry, różnica mniejsza niż w RAPM).
- brak statystyk przed 1974/1978 — **szacowane**; brak wyników drużyn przed 1974 — częściowo zastąpione WOWYR, pełne wymaga basketball-reference (środowisko „draft-game”).
- „ściśnięta skala” — rozrzut TAL 0.98 vs RAPM 1.45, ale nachylenie 1.03: to normalne ściąganie niepewnych ocen do średniej, nie błąd skali. Ranking nie jest tym dotknięty.
- obrona wciąż najsłabsza (0.53) — Russell ’65 tylko +1.8 (obrona +0.8): bez wyników drużyn przed 1974 dane go nie widzą.

## Trzy ulepszenia (każde mierzone osobno, potem razem)

| Wariant | atak vs RAPM | obrona vs RAPM | odłożone drużyny obrona | piątki | kolejność użytkownika |
|---|---|---|---|---|---|
| bazowy | 0.724 | 0.529 | 0.689 | 0.531 | 0.778 |
| lepszy atak (wolne, użycie piłki względem ligi, asysty×użycie) | 0.729 | 0.528 | 0.689 | 0.530 | 0.799 |
| All-Defense jako obserwacja obrony (waga 1) | 0.724 | 0.530 | 0.688 | 0.530 | 0.785 |
| krzywa kariery (poprawka ściągana do typowej kariery) | 0.724 | 0.528 | 0.698 | 0.531 | 0.778 |
| **wszystkie trzy (domyślnie włączone)** | 0.728 | 0.530 | — | 0.529 | **0.808** |

Wnioski: zyski małe — model jest blisko tego, co da się wycisnąć z danych sezonowych. Krzywa kariery wyszła prawie płaska
(box score sam łapie starzenie). All-Defense nie zmienia lat z wynikami drużyn; pomaga tylko 1969–73 (47 wyborów);
Russell bez zmian (All-Defense od 1969). Większy skok wymaga danych meczowych (z nim / bez niego) i wyników drużyn sprzed 1974.

## SCL i POR — wersja 1 (`node primeball2/scl.mjs`, `node primeball2/por.mjs`)

**Krzywa epoki w jednostkach TAL** (`primeball2/chainTal.mjs`): 1965 = −1.8 / −5.6 / −10.0 (szczyt kariery 4–6 / 6–8 / 8–10 rok).
Szczyty TAL to ok. +4, więc pełna kara wyrzuca całą epokę poza draft. Kotwica użytkownika (gwiazdy lat 60. w rundach 2–4)
wychodzi dopiero przy suwaku ≈ 0–0.05 — starzy gracze i tak tracą w TAL przez brak wyników drużyn sprzed 1974 (podwójna kara).
Wniosek: ostateczny suwak dopiero po dociągnięciu wyników drużyn sprzed 1974.

**SCL↓ — pomiar bez skrzywienia.** Wprost (sezony gracza) wychodzi u wszystkich „więcej piłki = lepszy atak”, bo gracze dostają więcej piłki,
gdy są lepsi. Poprawnie: zmiany roli wymuszone przez kolegów (2SLS: Δobciążenie kolegów → Δużycie gracza → Δatak):

| Typ | atak na +1 użycia (wprost) | bez skrzywienia |
|---|---|---|
| strzelcy, mało kreowania | 1.03 | **−0.36** (nic nie tracą) |
| strzelcy-kreatorzy | 1.48 | 1.32 |
| kreatorzy bez rzutu | 1.19 | 1.39 |
| wysocy / obrońcy | 0.76 | 0.68 |
| duże użycie | 1.21 | **2.29** |

Wersja płynna: nachylenie = 0.60 − 0.36·rzut + 0.39·asysty + 1.12·użycie (odch. std.).

**POR v1** = szczyt 3 sezonów z [TAL − epoka + strata z utraty piłki do limitu użycia + 0.5 × słaba obrona]:

| Limit użycia w drużynie all-time | kolejność użytkownika | Taylor w obrębie dekady |
|---|---|---|
| 1.15 | 0.51 | 67% |
| 1.3 | 0.62 | 68% |
| 1.5 | 0.74 | 74% |
| (sam TAL, bez POR) | 0.81 | — |

**Wniosek (zmierzony):** im mocniej działa kara za utratę piłki, tym gorsza zgodność z kolejnością użytkownika — największe spadki:
Giannis 9→62, Luka 24→77, Wade 18→70, Kobe 16→59, Embiid 30→78. Albo założenie „gwiazdy w drużynie all-time tracą piłkę” jest za mocne,
albo użytkownik ceni dźwiganie bardziej. Nie stroję pod kolejność użytkownika (przeuczenie) — do decyzji razem.
Druga obserwacja: TAL wynosi wysoko skutecznych, oszczędnych rozgrywających (Stockton 2., Billups, Porter, Price, Blaylock).

## Czy dokładniejsze dane (kto był na boisku) są warte zbierania? (`node primeball2/lineupTest.mjs`)

API pbpstats dławiło (44 s na zapytanie) — pobieranie meczów przerwane. Zamiast tego: 118 375 piątek z repo (`src/data/raw/pbpLineups`, 2001–2026),
czyli dane dokładniejsze niż mecze. Uczciwy test „do przodu”: poprawki z sezonów s−2..s, przewidujemy rating drużyn w s+1 na nowych składach.

| Wersja | atak | obrona |
|---|---|---|
| sam box score | 0.904 | 0.320 |
| A: wyniki całych sezonów drużyn | 0.914 | **0.596** |
| B: piątki (kto był na boisku) | 0.915 | 0.591 |

**Wniosek (zmierzony): dane z piątek nie dają nic ponad wyniki sezonów.** Cały zysk (obrona 0.32 → 0.60) jest już w wersji sezonowej.
Zbieranie meczów z basketball-reference dla lat 1983–2000 prawdopodobnie też niewiele da. Z basketball-reference naprawdę potrzebne są
**wyniki drużyn sprzed 1974** — żeby stara epoka była liczona tą samą metodą.

## POR v2 — decyzje użytkownika (16 drużyn, szczyt 3 sezonów, play-offy „trochę”, „czy X powinien być X-tym graczem?”)

- Pierwsze opcje (16 = liczba drużyn) zachowują piłkę; dalej limit użycia schodzi płynnie do 1.15 (miejsce w rankingu liczone iteracyjnie).
- Play-offy: + 0.1 × (BPM play-offy − sezon), ściągane do zera przy małej liczbie minut.
- Spearman z kolejnością użytkownika 0.59; Taylor w obrębie dekady 73%.
- Top 16 sensowne: Curry, Jordan, SGA, LeBron, Jokić, Kareem, Wilt, Magic, CP3, Giannis, Kawhi, Robinson, Stockton, Shaq, Durant, Bird.
- **Test „czy X powinien być X-tym graczem” — oblany:** Terry Porter 31., Mark Price 33., Maurice Cheeks 37., Mookie Blaylock 38., Bobby Jones 29.
  (za wysoko) vs Kobe 59., Harden 60., Wade 71., Luka 77., Embiid 78. (za nisko).
  Przyczyna: wagi z RAPM nagradzają skutecznych, oszczędnych rozgrywających (asysty, przechwyty), a nie widzą wartości dźwigania dużej roli.
  Brakuje SCL↑ (premia za zdolność bycia pierwszą opcją, której w drafcie 16 drużyn jest deficyt).

## Pary użytkownika (`docs/primeball-pary.md`) — dwie role

| Miara | zgodność „1. opcja” | zgodność „3.–5. opcja” |
|---|---|---|
| WPŁYW (obecny model), szczyt 3 sezonów | 7/21 | 10/21 |
| **WPŁYW + krzywa SCL** do roli (`primeball2/roleCurve.mjs`, mała rola = 0.75 średniego użycia) | 4/21 | **19/21** |
| BPM (box plus-minus, cała historia) | 14/21 | — |
| szkic: box atak + obrona + premia za użycie | 13/21 | — |
| All-NBA (3 najlepsze sezony) | **16/21** | — |

**Wnioski (zmierzone):**
- Mała rola jest rozwiązana: WPŁYW + SCL odtwarza 19/21 ocen użytkownika. Jedyne rozjazdy: Dirk vs McHale, West vs Drexler.
- Duża rola (TAL = „overall jak w 2K”) wymaga innej miary: WPŁYW (kalibrowany na RAPM) z niej nie wychodzi.
  Miary produkcji przy dużej roli (BPM, All-NBA) trafiają 14–16/21.
- 21 par to mała próba — nie stroić pod nie; służą jako sprawdzian obok kolejności draftu i głosowań.

## BPM jako TAL (`node primeball2/bpmTal.mjs`) + rzut przy Dirku / Weście

- Rzut liczony też z wolnych (dla West, przed linią za 3) **nie zmienia** ocen w małej roli (19/21). Przewaga Dirka nad McHale’em i Westa nad Drexlerem
  to wartość rzutu **dla kolegów** (miejsce dla gwiazd) — należy do warstwy dopasowania (cecha „rzut” z malejącym zwrotem), nie do oceny pojedynczego gracza.

| TAL = | pary „1. opcja” | kolejność użytkownika | All-NBA (AUC, sezony 1955+) |
|---|---|---|---|
| BPM | 13/21 | 0.766 | 0.924 |
| **BPM + 1×(użycie−1)** | 14/21 | **0.770** | 0.932 |
| BPM + 2×(użycie−1) | 15/21 | 0.765 | 0.936 |

Top 25 (BPM + użycie, szczyt 3 sezonów, bez epoki): Jokić, Jordan, LeBron, Giannis, SGA, Curry, Harden, Robinson, CP3, Wade, Durant, Luka,
Westbrook, Wilt, Kareem, KG, Magic, Kawhi, Bird, Embiid, Shaq, AD, McGrady, Stockton, Barkley — wygląda jak lista „overall 2K”.

## TAL: OBPM + on/off ataku + obrona z modelu (`node primeball2/talMix.mjs`)

| TAL = | pary „1. opcja” | kolejność użytkownika | All-NBA |
|---|---|---|---|
| BPM + użycie | 14/21 | 0.770 | 0.932 |
| **OBPM + użycie + obrona z modelu (×2)** | **16/21** | 0.791 | 0.938 |
| + 1 × on/off ataku (poprawka z wyników drużyn) | 16/21 | **0.794** | **0.939** |
| + 2 × on/off ataku | 13/21 | 0.796 | 0.939 |
| OBPM + użycie + 2 × on/off ataku + DBPM | 13/21 | 0.779 | 0.933 |

- Zamiana obrony z box score (DBPM) na obronę z modelu (wyniki drużyn) poprawia wszystkie trzy sprawdziany.
- On/off ataku: przy wadze 1 mały plus, przy większej psuje pary. On/off liczony od 1974 (wcześniej brak wyników drużyn).
- Waga obrony „×2” to wyrównanie skali (obrona modelu ściśnięta względem BPM) — do ustawienia porządnie, nie na oko.
- Nadal niezgodne: Embiid/Robinson, Durant/Kawhi, Nash/Stockton, Giannis/Hakeem, West/Drexler.
- „Silnik ataku” (atak drużyny ponad średnią × udział w piłce): kolejność 0.799 / All-NBA 0.940 (minimalnie lepiej), ale pary 14→13/21
  i **nie naprawia Nash/Stockton**, za to psuje Iverson/Payton, Malone/KG, Trae/Conley. **Odrzucony.** Nash vs Stockton jako 1. opcja = spór,
  którego statystyka nie rozstrzyga (Stockton całą karierę z Malone’em i Sloanem w jednej drużynie — danych nie da się rozdzielić).

## Po uwagach użytkownika do par (Embiid/Robinson i Giannis/Hakeem — wynik TAL OK)

| TAL = | pary „1. opcja” | kolejność | All-NBA |
|---|---|---|---|
| **OBPM + użycie + on/off + 2×obrona (baza)** | **18/21** (źle: Durant/Kawhi, Nash/Stockton, West/Drexler) | **0.794** | **0.939** |
| obciążenie ofensywne (użycie + asysty) zamiast użycia, ×1–3 | 16–17/21 | 0.735–0.793 | 0.907–0.928 |
| 1.2–1.5 × atak | 17/21 | 0.777–0.782 | 0.938–0.939 |
| 1.3 × atak + 2 × obciążenie | 18/21 (naprawia Duranta, psuje Iverson/Payton, Trae/Conley) | 0.764 | 0.921 |

**Wniosek:** żadna zmiana nie naprawia Nasha, a każda psuje inne pary albo kolejność/All-NBA. Zostaje baza.
Durant (obrona + uniwersalność rzutu) i Nash („one-man army”) = spory, których box score + wyniki drużyn nie rozstrzygają.

## TAL — wersja do użytku (`node primeball2/tal2.mjs` → `primeball2/tal2.json`)

TAL sezonu = ATAK (OBPM + użycie − 1 + on/off ataku) + OBRONA (model × 2.0). Każdy sezon ma pewność: wysoka (1997+), średnia (1974–96), niska (przed 1974).

| Sprawdzenie | Wynik | Decyzja |
|---|---|---|
| skala obrony z danych (rozrzut DBPM) | × 2.34: pary 16/21, kolejność 0.792 | przyjęte **× 2.0** — kolejność/All-NBA bez różnicy, pary 18/21 (Iverson/Payton, Melo/Marion to prawie remisy) |
| samodzielne zdobywanie punktów (rzuty bez asysty × użycie, 1997+) | brak sygnału ponad OBPM (r = −0.12 z resztą RAPM ataku); pary 17/21, kolejność gorsza | **odrzucone** |
| WOWYR jako sygnał dźwigania | kolejność 0.794 → 0.828, Taylor 97 → 102/134, ale pary 14/21 | **odrzucone na razie** — dane WOWYR kończą się ok. 2019, więc karze obecnych graczy (Luka, Lillard); wróci z danymi do 2026 |
| obrona KD: model vs prawdziwy RAPM | 2014: −0.05 vs +0.95; 2016: −0.16 vs +0.59 | zaniżenie **indywidualne** — brak błędu dla grupy wzrostu (rozjazdy ≤ 0.12) |

**TAL: pary 18/21, kolejność 0.794, All-NBA 0.939, Taylor w obrębie dekady 96/134 (72%).**
Top 40 (bez epoki): LeBron, Jordan, Curry, SGA, Jokić, Robinson, Giannis, Kawhi, Shaq, Westbrook, Durant, Luka, Embiid, Magic, Wade, Harden, CP3, Stockton, AD, KG,
Erving, Duncan, Wembanyama, Malone, Kobe, Bird, Wilt, Dirk, McGrady, Kareem, Drexler, Pippen, Ginóbili, Hakeem, Mitchell, Barkley, Tatum, Gus Williams, Irving, Lillard.
Spory: Nash/Stockton, Durant/Kawhi (+ West/Drexler — dane).

## Krzywa wartości od roli (`node primeball2/roleValue.mjs` → `primeball2/roleValue.json`)

wartość(rola) = TAL sezonu, a od roli 2. w dół: TAL − nachylenie SCL × (użycie gracza − użycie roli), maks. −0.5 użycia; role z danych 1.37/1.15/0.98/0.83/0.68.
Szczyt = 3 najlepsze sezony w danej roli. Decyzje: rola 1 = gwiazda zachowuje piłkę (użytkownik); bez ekstrapolacji w górę (dawała Porterowi więcej niż Kobe).

| skala nachylenia SCL | pary 1. opcja | pary rola 4 | pary rola 5 |
|---|---|---|---|
| × 1 | 18/21 | 13/21 | 13/21 |
| × 2 | 18/21 | 18/21 | 16/21 |
| **× 2.98 (z danych: rozrzut ataku TAL / ataku modelu)** | **18/21** | **20/21** | **20/21** |

Przykłady (1. / 2. / 3. / 4. / 5. opcja): Jordan 11.7 / 6.3 / 6.1 / 6.1 / 6.1 · Kobe 8.1 / 3.2 / 2.4 · Porter 5.1 / 5.1 / 4.7 / 4.1 / 3.7 ·
Melo 5.1 / 1.2 / 0.7 · Marion 4.7 / 4.7 / 4.3 / 4.0 / 3.7 · KG 8.4 / 6.8 / 5.6 · Robinson 10.1 / 8.0 / 7.0 · Stockton 8.5 / 8.5 / 8.5 / 7.8 / 6.9 · Draymond 3.8 / 3.8 / 3.8 / 3.6 / 3.4.
**Otwarte:** skok gwiazd z roli 1. do 2. jest duży (Jordan −5.4, Kobe −4.9, Iverson −5.3) — do oceny przez użytkownika.

## Próbny draft 16 × 10 — co wyszło (2026-12-21, późny wieczór)

1. **Sztywne role (27/23/20/17/13 %)** — zawyżają stratę gwiazdy jako 2. opcji: Kobe −4.9, a naprawdę obok Shaqa ok. −0.8; Durant obok Curry’ego −1.5..−2.4; Wade obok LeBrona −2.8.
   Przyczyna m.in. jednostek: udziały ról liczone względem ligi, a piątki najlepszych drużyn biorą więcej piłki (mediana użycia 1.–5. opcji: 1.47 / 1.19 / 1.03 / 0.89 / 0.73).
2. **Ograniczona piłka w piątce** (`team.mjs`: pojemność 5.30, gwiazda zachowuje piłkę, reszta dzieli proporcjonalnie) — na duetach gwiazd 3/4 trafnie
   (Wade −3.0 vs −2.8, Durant −1.6, Pippen −0.5 vs −1; Kobe −3.5 vs −0.8).
3. **Ale w drafcie gwiazdy lądują na ławce** (Shaq za Benem Wallace’em, Kareem za Russellem, Westbrook, Luka, Embiid, Wade, Kobe, Hakeem, KG jako zmiennicy):
   kara za dzielenie piłki jest za duża względem wartości zmiennika — model woli w piątce graczy z małym użyciem.
   **Wniosek: siła kary SCL (skala × 2.98 z rozrzutu) nie jest skalibrowana na tym, o co pytamy.** Następny krok: skalibrować ją na prawdziwych
   drużynach z dwiema–trzema gwiazdami (ile naprawdę tracą), nie na rozrzucie statystyk; dopiero potem draft.
4. Dane: podający obok strzelca (Jokić/Oscar + Kobe) — brak spójnego sygnału w danych (wynik zależy od sposobu mierzenia), nie wprowadzone.

## Dopasowanie z danych (`node primeball2/fit.mjs`): 6 cech z malejącym zwrotem na prawdziwych piątkach

| Model piątki | r na teście (sezony nieparzyste) |
|---|---|
| sam TAL piątki | 0.547 |
| TAL + 6 cech (liniowo + kwadrat), λ=10 / 100 / 1000 | 0.545 / 0.546 / 0.549 |

**Dopasowanie z danych nic nie dodaje** (jak w teście z 1.0: tylko „dwóch kreatorów” było mierzalne).
Znaki wag niespójne (kreowanie i rzut — rosnący zwrot; malejący tylko zbiórka i ochrona kosza).
Przyczyna (hipoteza): prawdziwe piątki dobierają trenerzy — absurdalnych połączeń (bez wysokiego, pięciu kreatorów) prawie nie ma w danych,
więc dane nie widzą tego, czego draft all-time potrzebuje. Wniosek: dopasowanie nie z regresji, tylko z mechanizmów:
ograniczona piłka (już jest), pozycje (już są) + krótka lista reguł zdrowego rozsądku z testami (lista absurdów użytkownika).

## SCL — dokończone (`scl.mjs` → `sclCal.mjs` → `sclScale.json`)

- **Jedna definicja:** SCL = ile **wpływu na drużynę** gracz traci przy mniejszym udziale w piłce (nachylenie z zmian roli wymuszonych przez kolegów, jednostki wpływu).
- **Jedna skala** dla wszystkich zastosowań (koszt dzielenia piłki w drużynie i wartość gracza w małej roli): **kTAL = 4.78** (90%: 3.39–5.94),
  skalibrowana na ratingu ataku 1350 drużyn 1974+ (gracze z naturalnymi wartościami z innych sezonów kariery; trening parzyste / test nieparzyste).
- Sprawdziany:

| | bez SCL | z SCL |
|---|---|---|
| wszystkie drużyny (test) | r 0.759, błąd 2.03 | r 0.766, błąd 2.01 |
| drużyny z ≥ 2 gwiazdami (test, n=29) | r 0.803, błąd 1.96 | **r 0.846, błąd 1.73** |
| pary użytkownika, mała rola (rola 4 / 5) | — | **19/21 / 20/21** |

- Kryterium z planu „duety gwiazd ±1 od prawdziwego spadku” było źle postawione: porównywało spadek **statystyk** gwiazdy (Kobe −0.8),
  a SCL to koszt dla **drużyny** (rzuty przechodzą do kolegów, część kosztu ponoszą inni). Zastąpione sprawdzianem na wynikach drużyn (wyżej).
- Pliki: `team.mjs` i `roleValue.mjs` czytają skalę z `sclScale.json` (koniec dwóch skal ×1 / ×2.98).

## TAL — domknięcie: stara epoka tą samą metodą

- W repo były już wyniki drużyn sprzed 1974 (`src/data/raw/bbref/team_ratings_pre1974.json`: rating ataku/obrony 1951–1973, bilans 1947–50).
  Dołożone do modelu (242 drużyny-sezony). Do tego naprawione minuty w składach: dla starych sezonów były niekompletne (Cousy 1962: 894 zamiast 2114) —
  przeskalowane do prawdziwych minut gracza (3657 wierszy). Model używa teraz 1609 drużyn-sezonów (wcześniej 1387).
- Nowsze lata bez zmian (atak vs RAPM 0.729, obrona 0.529, piątki 0.529). Russell ’65: obrona +0.8 → **+2.6**, TAL 1.8 → 3.2 (model); w TAL (2K) 7.3.
- TAL: pary 17/21, kolejność 0.791, **All-NBA 0.945** (z 0.939), Taylor 97/134. SCL po przeliczeniu: kTAL 4.76 (bez zmian).
- Pary: West/Drexler zbliżone (7.2 vs 7.6, dalej Drexler). **Nowy rozjazd: Russell 7.3 vs Moses 5.1** (użytkownik: Moses jako 1. opcja) —
  Russell: atak 2.2, obrona 5.1; Moses: atak 5.5, obrona −0.4. Pytanie: czy to sprawa epoki (POR), czy wagi ataku przy 1. opcji.
- WOWYR po 2019 niedostępny w repo — zostaje odrzucony (opisane wcześniej).
- Waga obrony w TAL (użytkownik: przy 1. opcji liczy się atak): ×2.0 → pary 17/21, kolejność 0.791; ×1.5 → 17/21, 0.781; ×1.0 → 17/21, 0.761.
  Mniejsza waga naprawia Russell/Moses (dopiero przy ×1.0) i Duranta (×1.5), ale psuje Trae/Conley i Malone/KG, a kolejność spada.
  **Zostaje ×2.0**; Russell vs Moses dopisany do sporów. TAL zamknięty.
- **Korekta (użytkownik):** Trae vs Conley jako 1. opcja → Trae. Po niej: obrona ×2.0 → pary 16/21; **×1.5 → 18/21** (naprawia Duranta i Trae), kolejność 0.781 (−0.01), Taylor 98.
  **Przyjęte ×1.5** (zgodne z zasadą „przy 1. opcji atak waży więcej”). Russell/Moses naprawia dopiero ×1.0 (psuje Malone/KG, kolejność 0.761) — zostaje sporem.
- Korekta: Malone vs KG jako 1. opcja = remis. Teraz ×1.5 → 17/20 (źle: Nash, Russell, West); ×1.0 → 18/20 (naprawia Russella), ale kolejność 0.781 → 0.761 i Taylor 98 → 93. Zostaje ×1.5.

## POR (`node primeball2/por2.mjs` → `por2.json`, `POR-top64.md`)

- POR = średni wkład gracza w losowych piątkach z najlepszymi graczami all-time (model ograniczonej piłki, skala SCL kTAL 4.76),
  szczyt 3 sezonów, play-offy 0.1 × różnica BPM, kara za epokę α × krzywa łańcucha (eraCurve2.json).
- **Granica ekstrapolacji:** w prawdziwych drużynach gracze prawie nigdy nie oddawali piłki ponad pojemność (99%: < 0.07, maks 0.22).
  Strata ograniczona do 0.22 (bez ekstrapolacji) — przy 0.5 kolejność 0.757, przy 0.3 0.788, **przy 0.22 0.798**.
- Kotwica epoki spełniona już przy α = 0: gwiazdy lat 60. — Wilt 15., Russell 31., West 45., Oscar 46. (mediana w rundach 2–3);
  z graczy do 1970 w top 160 tylko 6%. (Starzy gracze i tak tracą w TAL względem swojej ligi — dodatkowa kara byłaby podwójna.)

| Sprawdzian | Cel | Wynik |
|---|---|---|
| kolejność użytkownika | ≥ 0.80 | **0.798** |
| Taylor w obrębie dekady | ≥ 75% | 72% |
| gwiazdy lat 60. w rundach 2–4 | tak | Wilt 15 (koniec 1. rundy), reszta 31–46 ✓ |
| top 64 „czy X powinien być X-tym” | przegląd użytkownika | `POR-top64.md` |

## POR — po przeglądzie top 64 przez użytkownika

Uwagi: Westbrook ↓, Wilt ↓, KG ↑, Bird ↑, Lillard ↓, Duncan ↑, Kobe ↑, Hakeem ↑, Boerwinkle/Costello „wtf”.
Parametry POR (szczyt 5 sezonów, play-offy 0.3) przesuwają tych graczy o kilka miejsc — przyczyna jest w TAL (BPM: przecenia „zapychaczy statystyk”,
nie docenia gry w postu). Miejsca (szczyt 3 sezonów): Hakeem — BPM 51., wyniki drużyn 30.; Lillard 29. / 52.; Westbrook 10. / 16.; Bird 24. / 17.

| Ustawienie | kolejność | Taylor | uwagi | Wilt | Oscar / West |
|---|---|---|---|---|---|
| sam BPM, α 0.05 | 0.785 | 72% | 7/10 | 20 | 57 / 58 |
| **+ wyniki drużyn ×0.5, α 0.05** | **0.815** | **78%** | **8/10** | 8 ✗ | 71 / 66 |
| + wyniki drużyn ×0.5, α 0.1 | 0.800 | 78% | 6/10 | 12 | 105 / 96 |
| + wyniki drużyn ×0.5, α 0.2 | 0.750 | 78% | 5/10 | 19 | 280 / 239 |

Konflikt: jedna krzywa epoki nie zrzuci Wilta do 2. rundy, nie wyrzucając Oscara i Westa z draftu. Decyzja należy do użytkownika.
Parametry: `node primeball2/por2.mjs alfa=0.05 mix=0.5`.
- Waga obrony w POR (użytkownik: Hakeem, KG, Duncan = obrona): ×1.5 → kolejność 0.786, uwagi 6/10; ×2 → 0.783, 5/10; ×2.5 → 0.768, 6/10; ×3 → 0.752, 6/10.
  Więcej obrony podnosi Hakeema (50 → 26) i Duncana (29 → 19), ale spycha Birda (25 → 36) i Kobe (27 → 37) i wynosi Wilta i Russella (lata 60. mają wysoką obronę).
  Z wynikami drużyn ×0.5 przy obronie ×1.5 Hakeem 42., Duncan 26. przy lepszych sprawdzianach — **ten wariant zostaje rekomendowany**.

## Piątki z pbp (2001–2026) jako wejście — nasz własny RAPM (`LINE_W=0.002 node primeball2/model.mjs`)

- Działa dla pojedynczych graczy: KG 2003/04/08 → 6.0 / 6.3 / 6.3 (prawdziwy RAPM 6.8 / 5.9 / 5.9; wcześniej 2.5 / 3.1 / 2.4);
  Duncan 2003/05/07 → 4.0 / 6.2 / 4.2 (RAPM 3.6 / 5.6 / 4.4). Most przez łączenie sezonów w czasie do lat przed 2001 — słaby (KG 2000: 1.9 → 2.6).
- **Ale rozjeżdża epoki:** od 2001 oceny precyzyjne i szerokie, wcześniej ściśnięte. TAL: pary 7/20, kolejność 0.751; POR: kolejność 0.615;
  Wembanyama 2., Kirilenko w top 15, Hakeem 118., Bird 75., Kobe 140. **Wyłączone (LINE_W=0).**
- Wniosek: piątek nie można dokładać wprost tylko dla części historii. Droga zgodna z zasadą jednej metody: **most kalibracyjny** —
  na 2001–2026 nauczyć się, jak sygnały dostępne dla całej historii (box, wyniki drużyn, mecze opuszczone) przewidują wpływ z piątek,
  i stosować ten sam przelicznik wszędzie (także po 2001). Nie zrobione.

## Skala ataku i obrony (`node primeball2/scaleCheck.mjs`)

Rozrzut obrony względem ataku (sezony 2001–2019, 1500+ min): prawdziwy RAPM 0.86 · BPM 0.49 · **nasz TAL 0.33** (obrona ×1.5) —
obrona ważyła ok. 2.6× za mało. Waga obrony dająca proporcje jak w RAPM: **3.93**.

| POR, obrona = | Duncan | KG | Hakeem | Bird | Kobe | Magic | Wilt / Russell | kolejność |
|---|---|---|---|---|---|---|---|---|
| 1.5 (dotychczas) | 29 | 18 | 50 | 25 | 27 | ~14 | 20 / 36 | 0.786 |
| 3.93 (skala RAPM), α 0.1 | **13** | **16** | **17** | 44 | 51 | 29 | 10 / 9 | 0.700 |

Prawidłowa skala obrony naprawia Duncana, KG i Hakeema, ale spycha ofensywne gwiazdy obwodu (Bird, Kobe, Magic) i wynosi Wilta/Russella
(kara za epokę ich nie zrzuca — ich wartość to obrona). To ten sam obraz co w prawdziwym RAPM (Kobe 22. w RAPM).
Dwie kotwice użytkownika („Duncan/KG/Hakeem top 15” i „Bird/Kobe wyżej”) przy jednej spójnej skali się wykluczają;
stara wersja godziła je nagrodami (All-NBA, MVP, All-Defense) i ręcznymi korektami.
- **Po pozycjach** (prawdziwy RAPM 2001–2019): obrona/atak PG 0.76, SG 0.77, SF 0.89, PF 0.87, C 1.11 → waga obrony w TAL 4.30 / 3.97 / 4.04 / 4.04 / 4.41.
  Różnice między pozycjami małe; na każdej pozycji nasza obrona waży ok. 2.6–2.9× za mało. Skala po pozycjach nie rozwiązuje konfliktu Duncan/KG/Hakeem vs Bird/Kobe.

## Pomysł użytkownika: ocena na skali sezonu, potem wspólna skala all-time (`node primeball2/talZ.mjs`)

Atak i obrona jako odchylenia od ligi w sezonie (z-score, gracze 1500+ min), łączone: zAtak + w × zObrona (RAPM: w ≈ 0.86).

| | pary | kolejność | All-NBA | Duncan | KG | Hakeem | Bird | Kobe | Magic | Wilt | Russell | Lillard |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| obecny TAL | 17/20 | 0.780 | 0.944 | 31 | 21 | 51 | 24 | 26 | 14 | 17 | 55 | 29 |
| sezon, w 0.5 | 14/20 | **0.800** | **0.946** | 25 | 20 | 37 | **19** | 29 | 17 | 7 | 36 | 61 |
| sezon, w 0.7 | 11/20 | 0.776 | 0.940 | 20 | 18 | 24 | 26 | 35 | 21 | 6 | 19 | 98 |
| sezon, w 0.86 | 11/20 | 0.752 | 0.931 | 17 | 19 | 15 | 29 | 39 | 25 | 5 | 10 | 148 |

Skala sezonu łagodzi konflikt (przy w 0.7: Duncan/KG/Hakeem 18–24 i Bird 26 naraz), ale nie usuwa go; Kobe nadal spada.
Wilt i Russell bardzo wysoko — dominacja w małej lidze; to rola drugiego kroku (przeliczenie na wspólną skalę: krzywa epoki).
Pary („1. opcja”) z natury wolą atak — spadek par przy większej wadze obrony jest oczekiwany.

## Krok 2: skala sezonu → wspólna skala all-time (`node primeball2/allTime.mjs ksztalt=4-5-6 alfa=0.3` → `allTime.json`)

wartość = zAtak + 0.7 × zObrona + α × epoka (krzywa łańcucha przeliczona na odchylenia; rozrzut TAL ostatniej dekady), szczyt 3 sezonów.
- Kształt 6–7–8 karze mocno także lata 70.–80. (Bird 37., Magic 29., Kareem 31.) — przyjęty łagodniejszy **4–5–6** (karze głównie najstarszą epokę).
- **Wynik (α 0.3):** kolejność użytkownika **0.786**, Taylor **75%**.
  Duncan 20, KG 17, Hakeem 24, Bird 26, Kobe 29, Magic 22, Kareem 21, Wilt 8, Russell 32, Oscar 60, West 43, Westbrook 13, Lillard 72.
- Top 16: LeBron, Jordan, Curry, Robinson, SGA, Jokić, Giannis, Wilt, Kawhi, Wade, Shaq, CP3, Westbrook, Durant, Erving, Stockton.
- **Wilt:** żadna jedna krzywa epoki nie zrzuca go do 2. rundy bez wyrzucania Oscara z draftu (α 0.6: Wilt 18, Oscar 104) — jego dominacja nad ligą
  jest w danych wyraźnie większa niż Oscara/Westa. Spór lub wyjątek do decyzji użytkownika.

## POR 3.0 — pierwsza wersja z 4 części (`node primeball2/por3.mjs`, wagi 1/1/1.5/0.5, szczyt 3)
Top: Curry, Wilt, Robinson, Danny Green, Manute Bol, Russell, Kawhi, Korver, Gobert, Kerr, Bowen, Battier, Bird (16), Kareem (20), Hakeem (30).
Billups 74 vs Westbrook 1341 (zgodnie z przykładem użytkownika). Duncan 87, KG 125, Jordan 80, Draymond 143, Rodman 56.
Problemy: brak części „podawanie/playmaking” (Draymond nisko), obrońcy bez ataku za wysoko (Bol), Wilt wysoko przez bez piłki (TS + ORB).

## Własny RAPM z piątek pbp 2001–2026 (`node primeball2/myRapm.mjs`, λ 8000, okna 3-letnie, bez rywala)
Zgodność z prawdziwym RAPM (APBR, n=4971 sezonów): atak r=0.728, **obrona r=0.677**, razem r=0.710 (λ 500: 0.67/0.62; λ 15000: 0.72/0.67).
Top obrona: 2004 Duncan 3.33, Wallace; 2008 KG 3.31, Hayes, Bowen; 2016 Draymond, Bogut, Gobert; 2024 Draymond, Caruso, Gobert, Wemby.
KG 2008–12: +3.1…+3.5 (box: ~+2.2 w skali z). Do zrobienia: jak włączyć do obrony dla 2001+.

## POR 3.0 + własny RAPM w obronie 2001+ (`por3.mjs rapm=0.6`: obrona = 0.4 z modelu + 0.6 z RAPM, w skali sezonu)
KG 126 → 63, Draymond 153 → 92, Caruso 167 → 86, Gobert 10 → 6, Wemby 185 → 145, Duncan 86 → 88, Billups 71 → 103.
Top: Korver, Curry, D. Green, Battier, Wilt, Gobert, Russell, Mikan, I. Joe, Kerr. Specjaliści od rzutu nadal dominują (suma 4 części bez sufitu).

## POR 3.0 + kara za słabą obronę (kara=2: ujemna obrona ×2). Nash 644, Trae 1591, Westbrook dalej daleko. Top bez zmian: Korver (obrona +0.77), Kerr (0), I. Joe (+1.15), D. Green (+1.59) — dane nie widzą ich jako słabych obrońców.

## POR 3.0 + podawanie (5. część, waga 1: pół asysty/36, pół asysty na użyte posiadanie; pewność z piłką liczona na posiadania z asystami)
Top: Stockton, Curry, Buse, Wilt, Russell, Korver, CP3, Cheeks, Porter, Kerr. Draymond 153→35, Magic 23, Kidd 21, Jokić 40, Nash 69, Billups 18.
Problem: 3 z 5 części to umiejętności obwodowych (spacing, podawanie, pewność) → wysocy spadają: KG 86, Hakeem 98, Duncan 130.

## POR 3.0: kozłowanie jako użycie piłki (asysty doliczone do użycia w 'bez piłki'), z obcięte do ±3, opcja pozycja=1 (z w obrębie G/S/B wg wzrostu)
pozycja=0: Stockton, Curry, Wilt, Buse, Korver… Billups 21, Draymond 35, KG 73, Hakeem 105, Duncan 123, Westbrook 999.
pozycja=1: nie pomaga wysokim (Duncan 104, Hakeem 136, KG 83) — wśród wysokich ich obrona to tylko z≈2.1–2.5; grupy wg wzrostu mylą (Magic/Bird jako skrzydłowi). Domyślnie wyłączone.
Wniosek: przechył na obwodowych wynika z doboru części (3 z 5 obwodowe), nie ze skali → potrzebne wagi wg pozycji lub część 'wysokie'.

## POR 3.0: 6. część 'wysokie' (zbiórki/36 względem sezonu; bloki już są w obronie, bloki=0) + wagi wg roli (wzrost 76→83": spacing i podawanie 1→0.5, wysokie 0.3→1.2)
Top: Wilt, Gobert, Russell, Stockton, Robinson, Curry, Kareem, Boerwinkle(!), Mutombo, Rollins. Hakeem 15, KG 18, Duncan 22, Billups 48, Draymond 53, Jordan 161, Magic 170.
Problemy: wysocy z epoki przed 1980 zawyżeni (Boerwinkle 8, Wilt 1) — zbiórki w słabej lidze; Magic/Jordan nisko (POR = gra bez piłki, oni jej potrzebują).

## POR 3.0 + epoka (ta sama krzywa łańcucha 4-5-6 co allTime, α 0.3 × rozrzut POR, dodane do każdego sezonu)
α 0.3: Gobert, Wilt, Curry, Stockton, Robinson, Russell, Mutombo, CP3, KG 9, B. Wallace… Duncan 17, Hakeem 20, Kareem 22, Boerwinkle 36, Mikan 129, Billups 39, Draymond 38.
α 0.5: Wilt 2, Russell 32, Hakeem 30, Boerwinkle 70, Kareem 54 (za mocno dla starszych).

## POR 3.0: kara za brak spacingu ×1.5 (bez zmniejszania dla wysokich), podawanie i 'wysokie' tylko jako premia (bez kary), 'bez piłki' w połowie z przybliżenia punktów catch&shoot (wagi z danych śledzenia 2016+, R²=0.75; cs=0 wyłącza)
Top: Curry, I. Joe, D. Green, Wemby, Battier, Buse, CP3, Porter, Kawhi, Stockton… Klay 221→34, Gobert 1→12, Hakeem 15, Billups 23, KG 42, Duncan 52, Wilt 82, Russell 54.

## POR 3.0 uproszczony (cs=0; kara za brak spacingu ×1.5 tylko gdy obrona z < 1.5)
Top: Gobert, Wilt, Curry, Stockton, Robinson, Mutombo, I. Joe, D. Green 8, Bradley, Russell 10, Korver 11… KG 18, Kawhi 19, Hakeem 21, Duncan 25, Billups 35, Klay 133.
Bez zwolnienia (obronaOk=99): Gobert dalej 1 — trzyma go 'bez piłki' (TS z wsadów przy małym użyciu). Klay 121: obrona w danych +0.2, 'bez piłki' nisko (duże użycie).

## POR 3.0 + punkty po asyście w 'bez piłki' (`assisted.mjs`: 2001+ z pbpstats, wcześniej przewidziane ze statystyk, R²=0.71; asysta=0.5)
Klay 2016: 17.7 pkt po asyście/36 vs Redd 2007: 11.3 → Klay 133→33, Redd 1077.
Top: Gobert, Curry, Wemby, Robinson, Hakeem 5, KG 6, I. Joe, Kareem, D. Green 9, Duncan 10, Ewing, Giannis, Jokić, Wilt 14, Kawhi 15… Korver 20, Draymond 30, Billups 51.

## POR 3.0 + ściąganie do średniej wg minut (sezon × min/(min+1000); szczyt zawsze dzielony przez 3 — brak sezonów = średnia)
Top: Curry, Gobert, Robinson, Hakeem, Wemby, Ewing, KG, Kareem, Duncan, Wilt, Jokić, D. Green, Giannis… Korver 16, Draymond 19, Russell 21, Klay 22, Billups 41, Hauser 60, I. Joe 89.

## POR 3.0 + kara za potrzebę piłki (−0.75 × z użycia powyżej średniej, wszyscy) i słabsza premia 'wysokie' (0.3→0.9)
Top: Gobert, Robinson, D. Green, Curry, KG, Korver, Wilt, Hakeem 8, Kawhi, Redick, Battier, Draymond 12, Ewing 13, Wemby… Duncan 17, Klay 21, Russell 23, Billups 50.

## Mieszanka v1 (`mix.mjs`): TAL all-time (allTime.json) − SCL × strata w roli rundy (roleValue, ×0.25) + w(runda) × POR (z, podłoga −1); w = 0.1…0.6; prosty draft 16 drużyn bez kontekstu
R1: LeBron, Curry, Jordan, Robinson, SGA, Jokić, Giannis, Wilt, Kawhi, Shaq, CP3, KG, Wade, Stockton, Durant, AD. R2: Kareem, Duncan, Hakeem, Russell, Erving, Magic, Manu, Bird…
Problem: roleValue to stary model sztywnych udziałów — wysokie straty gwiazd z dużym użyciem (Kobe 7.9→1.9 jako 2. opcja) → Kobe 97, Westbrook 103, West 80, Oscar 76. Trzeba przeliczyć stratę SCL modelem proporcjonalnej pojemności (kalibracja kTAL 4.76, realne spadki użycia ≤0.22).

## Draft z kontekstem v1 (`mix.mjs`, wąż 16×10): drużyna bierze gracza o największym przyroście wartości składu (role wg TAL, w POR rośnie z rolą 0.1→0.6, ławka ×0.3)
Westbrook 103→21 (jako 2. opcja przy gwieździe nadal wartościowy), Billups 30, Draymond 33. Brak pozycji: drużyna 16 = AD, Kareem, Embiid, Mutombo; drużyna 8 = Wilt + Gobert. Kobe nadal poza draftem (stary roleValue).

## Draft z kontekstem v2: SCL z modelu pojemności piłki (por2: u, nachylenie s×kTAL; CAP 5.3; utrata użycia ≤0.22; 1. opcja trzyma piłkę)
Kobe -→41, West 57→48, Westbrook 21, Duncan 17, KG 12, Hakeem 23, Bird 26. Oscar poza draftem: dodanie go do składu z gwiazdą daje przyrost ~0 (sam traci ~0.6 i zabiera piłkę reszcie), a niskoużyciowy zadaniowiec (Majerle) +0.6.
W drafcie all-time prawie każdy skład przekracza pojemność → strata trafia w limit 0.22 (poza zakresem danych, gdzie 99% spadków < 0.07).

## Bird: poprawki 2 i 3
2) Atak: λ ridge × 0.1 (OFF_LAM, domyślnie teraz) — mocniej wyniki drużyny. RAPM atak r 0.729→0.744, pary 17/20, kolejność 0.782. Bird ruszył tylko 25→24.
3) Nagrody przed 1997 w allTime (nagrody=0.3: All-NBA 1/0.6/0.3, MVP +0.5, × β w z): kolejność 0.789, Taylor 75%. Bird 24→15, Magic 13, Kareem 11, Wilt 7, West 29, Russell 28, Oscar 50, Kobe 32.
Draft z kontekstem: Bird pick 15 (R1), Magic 14, Kareem 11, Erving 10; KG 17, Duncan 18, Hakeem 19; Kobe 47, West 37, Oscar 56.

## Pozycje (`positions.mjs` → positions.json: bbref 1974+ pozycje z ≥20% minut, wcześniej bio + wzrost; mix.mjs: skład 2×PG/SG/SF/PF/C, gracz na swoich + sąsiedniej do głównej; piątka = najlepsza obsadzająca 5 pozycji)
Ranking modelu: 2 (Jordan, White, Barkley, Dirk, Gobert), 3 (Mitchell, Manu, B. Jones, Rasheed, Robinson), 1 (McMillan, Tatum, LeBron, Grant, Howard)… 15 (Kobe, Marion, Bird, Duncan, B. Wallace) 13. miejsce.
Sąsiednia pozycja bywa naciągana: Jordan/Kobe/Pierce na PG, Wilt/Kareem/Jokić na PF, Kemp/AD na SF.

## Pozycje z Primeball 1.0 (draftPool: główna + dodatkowe z wszystkich okresów kariery, bez sąsiednich): Jordan SF/SG, Barkley PF/SF, Wilt i Kareem tylko C, Jokić z positions.json.
Ranking: 1 (Pritchard, LeBron, Tatum, Howard, DeAndre), 3 (Mitchell, Manu, Kirilenko, Kukoč, Robinson), 7 (Frazier, Wade, E. Jones, Chandler, Wilt)… 15 (DJ, Kobe, Bird, Duncan, B. Wallace) 14. miejsce.

## Jedna pozycja na gracza (najczęstsza główna z Primeball 1.0): ranking 1 (Mills, Mitchell, LeBron, Grant, Howard), 2 (Cousy, Jordan, Ingles, Dirk, Gobert), 7 (Frazier, Wade, Posey, B. Jones, Wilt)… 15 (McMillan, Kobe, Bird, McHale, Duncan) 13., 8 (G. Williams, McGrady, G. Wallace, Giannis, M. Robinson; Malone na ławce) ostatnie.

## POR ważony TAL (×min(1, max(0.25, TAL/2.5))) + planowanie pozycji (puste miejsce w piątce = m-ty najlepszy dostępny na tej pozycji, m = drużyny/2)
Plan nie rozwiązuje problemu: zachłanny wybór dalej zostawia dziury (Mills PG w drużynie 15), a gwiazdy lądują na ławce za inną gwiazdą tej samej pozycji (Duncan za Robinsonem, Kareem za Wiltem, Shaq za Jokiciem). Bez planu (plan=0) Mills PG w drużynie 2. Potrzebne prawdziwe planowanie składu (patrzenie na kolejne rundy) albo elastyczne pozycje.

## AI draftu wg Primeball 1.0 (aiV2) przeniesione do mix.mjs: skład uzupełniany do 9 neutralnymi zadaniowcami, pierwsze 5 = piątka (każdy nowa pozycja), zasady piątki (kreatorzy, nie-strzelcy, obrona obwodu, kotwica), patrzenie w przód (para: teraz + kto zostanie), max 1 gracz sprzed 1976
Ranking wyrównany (15.5–17.3), piątki sensowne: Conley-Mitchell-LeBron-B.Jones-Howard; Blaylock-Manu-George-Kemp-Jokić; Cheeks-Hornacek-Durant-Malone-Russell; Lowry-Jordan-R.Lewis-Rasheed-Duncan; Kidd-B.Barry-Pippen-KG-B.Wallace.
Problemy: Kobe poza draftem (zasada 'max 1 obwodowy kreator' w piątce + SCL na ławce), gwiazdy na ławce (Embiid za Jokiciem, Luka, West, Drexler, Wade, Harden).

## Zasady piątki wyłączone (zasady=1 włącza). Ranking 15.5–16.8; Kobe 94 (ławka za Curry/Mitchellem), West 65 (PG obok Drexlera i LeBrona), Westbrook 85, Luka na ławce za Stocktonem.

## Ustalenia wdrożone: krótkie kariery w TAL all-time (sezon × min/(min+1000)), malejąca strata SCL (du²/0.22), minuty 34/14 w ocenie drużyny
All-time: kolejność 0.788, Taylor 75%; Wemby 37→47, Holmgren 160, J. Williams 159.
Draft: Kobe 67 (w piątce z Curry), Duncan 42, Bird 11, KG 14, Oscar 26, West 43. Ranking 7.9–9.7; Curry+Kobe+Tatum+Howard dopiero 11.

## Na teraz tylko sezony od 1974 (allTime od=1974, por3 od=1974): Wilt, Russell, Oscar, West, Boerwinkle poza pulą; Kareem liczony z 1974+.
All-time: kolejność 0.767, Taylor 72%. Draft: R1 LeBron, Jordan, Robinson, Curry, SGA, Jokić, Erving, Shaq, Giannis, Stockton, Kawhi, Bird, Magic, Kareem, KG, Durant. Kobe 98 (ławka za Jordanem), Wade 31, Klay 101.
Ranking 8.3–8.9 (bardzo wyrównany).

## Analiza: Kobe 98 vs Gus Williams w R2
Przyczyna 1 (główna): SCL — w składach all-time suma użycia piłki ≫ pojemność (CAP 5.3), więc każdy poza 1. opcją trafia w limit utraty piłki 0.22; strata = nachylenie × 0.22, a nachylenie Kobego 18.9 (Gus 14, Moncrief 8) → Kobe jako 2. opcja traci ~1.7 (prawie całą przewagę). Limit 0.22 był poza danymi (99% realnych spadków < 0.07).
Zmiana: limit = 0.07 (z danych). Kobe 98→37, Wade 42→16, Harden 87→41, Luka 80→44, Westbrook 86→40.
Przyczyna 2: TAL all-time zawyża Gusa Williamsa (32., blisko Kobego 25.) — nadal R2/R3. Do zbadania osobno.

## SCL w górę (CIĘŻAR) — pierwszy pomiar (`sclUp.mjs up|down`: te same pary sezonów i 2SLS co SCL, osobno dla wzrostu i spadku roli)
W górę (więcej piłki, n=5234): średnio +0.61 ataku na +1 użycia; duże użycie +2.41, kreatorzy bez rzutu +2.14, strzelcy-kreatorzy +1.03, strzelcy +0.18, wysocy/obrońcy −0.43.
Płynnie (bez cechy 'samodzielne pkt' — niestabilna): 1.97 − 1.06·rzut − 0.14·asysty + 2.43·użycie (z).
Na graczach (↑ / ↓ nachylenie): Kobe 7.7/3.6, Jordan 8.4/3.7, Iverson 9.6/4.5, Westbrook 9.9/5.7, Gus Williams 5.6/2.8, Curry 3.1/2.3, CP3 2.5/2.5, Nash 1.8/2.3, Stockton 0.3/1.8, Korver i Rodman 0.
Uwaga: górne nachylenie wynika głównie z obecnego użycia (kto dużo brał piłkę, zyskuje na większej ilości) — skuteczność przy tym użyciu siedzi już w TAL.

## Test niedoboru piłki na prawdziwych drużynach (`sclDef.mjs`, 1350 drużyn 1974+)
ORtg ≈ … + 1.12·D − 0.17·D×średnie↑ (D = CAP − Σużycie; 1135/1350 drużyn poniżej CAP, średnio 0.32).
Bootstrap: D 0.10…1.93 (dodatni!), D×↑ −0.63…0.36 (zero). Dane NIE pokazują kary za brak 'dźwigającego' ani premii za nachylenie w górę — drużyny ze skutecznymi graczami o małym użyciu radzą sobie dobrze.
Wniosek: CIĘŻAR z danych nie obniży Stocktona; podpinanie do oceny drużyny wstrzymane (decyzja użytkownika).

## Test lidera w play-offach (`poTest.mjs`)
A) Gracze 1974+ (n=3260, ≥150 min w PO): ΔOBPM (PO − sezon) ≈ −1.20 − 0.17·OBPM_sezon + 0.00·użycie + **1.38·udział samodzielnych pkt** (90%: 1.01…1.77). Samo użycie nic; liczy się samodzielne tworzenie — gracze żyjący z podań tracą w play-offach.
B) Drużyny 1997+ (n=455): wygrane serie ≈ 0.80 + 0.243·SRS + **0.48·użycie lidera** (90%: 0.02…0.93) **− 0.25·suma użycia piątki** (90%: −0.49…−0.01). Lider pomaga ponad siłę z sezonu; nadmiar biorących piłkę szkodzi.
W skali punktów: 0.48 / 0.243 ≈ **+2.0 pkt SRS na jednostkę użycia lidera** i −1.0 pkt na jednostkę sumy użycia.

## Wdrożone: wartość w warunkach play-offów (mix.mjs po=1, domyślnie): gracz +1.38·(udział samodzielnych − średnia)/2.46; drużyna +(2.0·max użycia − 1.0·Σ użycia piątki)/2.46; limit straty SCL wyłączony (zastąpiony).
Draft z kontekstem: Kobe 37→25, Wade 16→9, Harden 41→21, Luka 44→23, Westbrook 40→18, Iverson 77, Nash 112; Stockton nadal 7 (R1), Gus Williams 31.
Efekt samodzielnego tworzenia na gracza jest mały (~0.1–0.2 w skali AT) — Stocktona z 1. rundy nie zdejmuje; to zostaje dla LEGACY.
