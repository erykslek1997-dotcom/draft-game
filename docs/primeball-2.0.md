# Primeball 2.0 — plan od nowa

> Status: plan, nic nie wdrożone. Primeball (All-time Draft) jest zaparkowany; ten dokument mówi, jak do niego wrócić.

## Dlaczego 1.0 nie działał

1. **AI optymalizowało naszą własną formułę** — każda ręczna miara ma dziury, optymalizator je znajduje
   (Stockton + Nash + Magic + LeBron bił idealne piątki 248.7 vs 237.9).
2. **Objawy łatane regułami i kagańcami** — reguły zaczęły się gryźć, każda poprawka odsłaniała nowy błąd.
3. **Brak twardej definicji „dobrze”** — sędziowie (SRS, sezony) mierzą przewidywanie wyników, nie sens składów.
4. **Błędy danych pod spodem** — pozycje źle w ~30% okien, słaba obrona skrzydłowych, pojedyncze złe karty.

## Zasady 2.0

- Najpierw egzamin, potem kod: `docs/ideal-fives.md` + `scripts/experimental/idealOrder.json` + lista absurdów jako testy
  (Arenas + Brunson, Stockton + Nash, Jordan + Carter, Porzingis na PF obok Magica, LaVine ponad Klayem…).
- AI **naśladuje człowieka** (najlepszy dostępny + kilka reguł składu), **nie optymalizuje** formuły.
  Punkt wyjścia: `scripts/experimental/humanLikeDraft.ts` (Spearman 0.85, 63/80 wspólnych wyborów).
- Ocena drużyny w tabeli jest osobna od decyzji AI.
- Najpierw naprawa danych (pozycje: naturalne pozycje jak w eksporcie Pantheonu; obrona skrzydłowych; złe karty).
- Mały zakres: same piątki, 8 drużyn; po każdej zmianie 5 draftów do przeglądu „ok / absurd”, absurdy → testy.

## Trzy warstwy wartości zawodnika (zamiast jednego TAL)

| Warstwa | Pytanie | Z czego | Egzamin |
|---|---|---|---|
| 1. Sezon | Jak dobry był wtedy, w swojej drużynie? | produkcja, efektywność, wpływ (RAPM/on-off) | prawdziwe wyniki drużyn |
| 2. All-time | Jak dobry byłby w dowolnej epoce? | warstwa 1 + przeliczenie epoki i przenośność umiejętności | twoja kolejność draftu i idealne piątki |
| 3. Skillset / dopasowanie | Ile da tej konkretnej drużynie? | wektor umiejętności 0–100 z malejącym zwrotem | prawdziwe piątki (lineups5.json) + lista absurdów |

Umiejętności warstwy 3 (propozycja do ustalenia razem): kreowanie z piłką, rzut z dystansu, gra bez piłki/podania,
obrona na obwodzie, ochrona kosza, zbiórki, wszechstronność obronna.

Uwagi:
- Warstwa 3 waży mało — w prawdziwych piątkach talent tłumaczy większość (r 0.569), z dopasowania mierzalny był tylko koszt dwóch kreatorów (−1.8 pkt/100).
- AI bierze warstwę 2 jako bazę i dopasowaniem przestawia tylko wybory o podobnej wartości (np. ±3).
- Kolejność prac: warstwa 3 od strony ludzkiej (lista umiejętności + ręczne oceny kilkunastu graczy), potem liczenie z danych i porównanie.

## Przykład: Brook Lopez (dane z repo)

Per 36 min, `src/data/raw/playerSeasonStats.csv`; RAPM z `src/data/apbrRapm.json` (O, D, razem; dane do 2019).

| Sezon | pkt | zb | blk | 3PA | 3P% | TS% | RAPM |
|---|---|---|---|---|---|---|---|
| 2011 Nets | 20.8 | 6.1 | 1.5 | 0.0 | – | 55 | −1.1 |
| 2013 Nets | 23.0 | 8.2 | 2.5 | 0.0 | – | 57 | −0.8 |
| 2017 Nets | 24.9 | 6.5 | 2.0 | 6.3 | 35 | 58 | −0.1 |
| 2019 Bucks | 15.6 | 6.1 | 2.8 | 7.9 | 37 | 60 | **+2.8** |
| 2023 Bucks | 18.8 | 7.9 | 2.9 | 5.5 | 37 | 63 | brak (2. w DPOY) |

- **Warstwa 1:** dwie kariery. Nets-Lopez zdobywa więcej punktów, ale wpływ ujemny (puste punkty z postu, słaba zbiórka jak na C).
  Bucks-Lopez rzuca mniej, a ma jeden z najlepszych wpływów w lidze. Box score i wpływ mówią przeciwne rzeczy.
- **Warstwa 2:** Nets-Lopez to typ „center z postu”, którego wartość spada w każdej epoce poza swoją.
  Bucks-Lopez (rzut + ochrona kosza) jest bardzo przenośny — przydaje się w każdej epoce i przy każdej gwieździe.
  Nadal rola, nie gwiazda.
- **Warstwa 3 (szkic, Bucks 2019–23):** rzut ~75, ochrona kosza ~90, kreowanie ~15, obrona na obwodzie ~30 (drop),
  zbiórki ~45 (słabo jak na C), podania ~20. Idealny obok kreatora potrzebującego miejsca w pomalowanym (Giannis, Shaq-less drużyny);
  słabszy, gdy drużyna potrzebuje zbiórek albo zmian krycia na obwodzie.
- **Co to mówi o obecnych danych:** Pantheon ma 2020 TAL 76 / rzut 52 i 2024 TAL 69 / rzut 76, mimo podobnych 37% za 3 —
  rzut liczony z jednego sezonu skacze (2020: 31%); okres 2. miejsca w DPOY (2023) wypada słabiej niż 2020;
  w głównej grze rola obronna dla 2024–26 to „Post Defender”, choć to wciąż kotwica pod koszem.

## Nowe statystyki (propozycja użytkownika, 2026-12-21)

| Skrót | Nazwa | Pytanie | Rola |
|---|---|---|---|
| **TAL** | Talent | Jak dobry jest sam w sobie, w swoim sezonie? | wejście |
| **SCL** | Scalability | Co się dzieje, gdy z 1. opcji staje się 3. (w dół) i z 3. staje się 1. (w górę)? | wejście |
| **POR** | Portability | Ile jest wart w drafcie all-time, w dowolnej drużynie i epoce? | wynik, kolejność draftu |

- **SCL ma dwa kierunki**, bo to różne umiejętności:
  - SCL↓ (skaluje w dół): ile wartości zostaje przy mniejszej liczbie piłek — rzut bez piłki, obrona, zbiórka, efektywność, podania z jednego kontaktu.
  - SCL↑ (skaluje w górę): czy uniesie więcej posiadań bez spadku efektywności — kreowanie własnego rzutu, rzut z kozła, rzuty wolne.
- **Pomiar SCL z danych:** ten sam zawodnik w różnych sezonach i drużynach ma różne użycie piłki — nachylenie efektywności (TS%) i wpływu (RAPM)
  względem użycia mówi, jak skaluje. Do tego prawdziwe piątki: gracz obok innego kreatora vs jako jedyny.
- **POR** = TAL przeliczony na epokę + premia/kara z SCL (w all-time drafcie prawie każdy przestaje być 1. opcją, więc SCL↓ waży najwięcej).
  Egzamin: kolejność draftu użytkownika i idealne piątki.
- AI dalej nie optymalizuje — POR to kolejność „najlepszy dostępny”, dopasowanie (warstwa 3) przestawia tylko wybory o podobnym POR.

Lopez jako test: Nets (użycie wysokie, TS 55–57, RAPM ujemny) → Bucks (użycie niskie, TS 60–63, RAPM +2.8).
Wysokie SCL↓, niskie SCL↑ → POR wyraźnie powyżej jego TAL; kariera z Nets pokazuje, że jako 1. opcja nie działa.

## Schemat działania

```mermaid
flowchart TD
  subgraph DANE["0 · Dane (naprawione najpierw)"]
    S[Sezony: box score, TS%, użycie]
    R[Wpływ: RAPM / on-off]
    L[Prawdziwe piątki: lineups5.json]
    P[Pozycje: naturalne + grane]
  end
  subgraph ZAW["1 · Zawodnik (osobno, każda liczba ma swój egzamin)"]
    TAL[TAL — talent w sezonie]
    SCL[SCL↓ / SCL↑ — skalowanie]
    SK[Umiejętności 0–100: kreowanie, rzut, gra bez piłki, obrona obwodu, ochrona kosza, zbiórka, wszechstronność]
    POR[POR — wartość all-time]
  end
  subgraph AI["2 · AI draftu (naśladuje, nie optymalizuje)"]
    BA[Kandydaci: najlepsi dostępni wg POR]
    FIT[Dopasowanie: przestawia tylko w obrębie ±3 POR]
    VETO[Weta: lista absurdów, pozycje]
    PICK[Wybór]
  end
  subgraph TAB["3 · Tabela (osobno od AI)"]
    TEAM[Ocena drużyny: TAL + umiejętności z malejącym zwrotem]
  end
  S --> TAL
  R --> TAL
  S --> SCL
  R --> SCL
  S --> SK
  L --> SK
  P --> SK
  TAL --> POR
  SCL --> POR
  POR --> BA --> FIT --> VETO --> PICK
  SK --> FIT
  TAL --> TEAM
  SK --> TEAM
  PICK -.drużyny.-> TEAM
```

### Egzaminy (każdy blok ma swój, żaden nie stroi drugiego)

| Blok | Egzamin | Próg zaliczenia (do ustalenia) |
|---|---|---|
| TAL | prawdziwe wyniki drużyn (SRS, sezony) | nie gorzej niż dziś (r ≥ 0.87) |
| SCL | zmiana TS%/RAPM przy zmianie użycia u tych samych graczy; Twoja ocena 10 znanych | zgodność z Twoją oceną |
| Umiejętności | Twoje ręczne oceny kilkunastu graczy; prawdziwe piątki | zgodność z Twoją oceną; lineups r nie gorzej |
| POR | Twoja kolejność draftu (`idealOrder.json`) | Spearman ≥ 0.85 |
| AI | idealne piątki + lista absurdów + 5 draftów do przeglądu | 0 absurdów, ≥ 5/6 piątek „ok” |
| Tabela | prawdziwe piątki (net rating) | lineups r ≥ 0.58 |

### Bezpieczniki (czego NIE robimy — błędy z 1.0)

1. AI nigdy nie liczy „najlepszej możliwej drużyny” według formuły — tylko wybiera z najlepszych dostępnych.
2. Żadnych tagów (Post Defender, Helper…) w obliczeniach — tylko podpis na karcie, liczony z umiejętności.
3. Żadnych kagańców na pojedynczych graczy — zła liczba = błąd danych, naprawiamy dane.
4. Nowa reguła tylko z testem, który bez niej pada; reguła bez testu jest usuwana.
5. Zmiana jednego bloku nie zmienia progów innego; progi i piny tylko za zgodą.
6. Twierdzenia oznaczane: **zmierzone** vs **hipoteza**.

### Kolejność prac

1. Dane: pozycje, pojedyncze sezony (lub ważone okna), obrona skrzydłowych.
2. Umiejętności: wspólna lista + Twoje oceny 10–15 graczy → wzór z danych → porównanie.
3. SCL z danych → porównanie z Twoją oceną (Lopez, Klay, Arenas, Melo, Horford, Harden…).
4. POR = TAL + epoka + SCL → egzamin kolejności.
5. AI z wetami → egzamin absurdów i idealnych piątek → przegląd draftów.
6. Tabela na końcu.

## Co bierzemy ze starej wersji, a co nie

Zasada: **nowa logika od zera, stare dane i sprawdziany zostają.** Kod 2.0 w osobnym folderze `primeball2/` (jak `pantheon/`), stary silnik nietknięty.

**Bierzemy (dane i sprawdziany):**
- surowe dane: `src/data/raw/playerSeasonStats.csv`, `src/data/apbrRapm.json`, `src/data/awards/lineups5.json`, wzrost/pozycje;
- Twoje oceny: `docs/ideal-fives.md`, `scripts/experimental/idealOrder.json`, lista absurdów (do spisania);
- sędziów (SRS, sezony, lineups) — tylko jako egzaminy, nie jako cel strojenia;
- stare TAL — tylko jako punkt odniesienia („czy nowe jest lepsze?”), nie jako wejście.

**Nie bierzemy (logika):**
- formuł oceny (`scoringV2`, rdzeń, kary, malejące zwroty 1.0), AI draftu (`aiV2` i starsze);
- tagów (Post Defender, Helper, archetypy), kagańców, ręcznych korekt kart, pinów i progów 1.0;
- przełączników env (`AI_V2_*`, `V2_*`, `OTAL_*`…).

**Wyjątek do sprawdzenia:** pozycje z eksportu Pantheonu (naturalne pozycje) — dane, nie logika; bierzemy po weryfikacji.

## Decyzje 2026-12-21: epoka i źródła zewnętrzne

- **Skala POR = „wszyscy w jednym garze”**: gracz oceniany tak, jakby grał w jednej, wspólnej lidze — nie względem swojej epoki.
- **Ben Taylor (top 10, Backpicks GOAT 40) ocenia względem epoki** → używamy go tylko jako sprawdzianu kolejności
  **w obrębie epoki** (kto był lepszy od kogo w tym samym czasie), nigdy jako miejsc bezwzględnych i nigdy jako wejścia.
- **Punkt odniesienia użytkownika:** największe gwiazdy sprzed ~1977 (Russell, Wilt, Oscar, West) → rundy 2–4 draftu,
  większość graczy z tamtej epoki → poza draftem.
- **„Dźwiganie”:** WOWYR Taylora (`src/data/awards/wowyrPrimeByName.json`, 648 graczy, cała historia) jako jawne wejście do SCL/POR.

### Przeliczenie epoki (warstwa D w POR) — plan
Współczynnik siły ligi na każdy sezon, z trzech niezależnych źródeł:
1. **Łańcuch graczy** — ci sami gracze w kolejnych sezonach: gdy liga się wzmacnia, ich produkcja spada przy tym samym wieku i roli.
2. **Pula talentu** — liczba drużyn, liczba graczy zagranicznych, rozkład wzrostu i atletyzmu (`athleticism.json`, `height.json`).
3. **Kotwice użytkownika** — gwiazdy lat 60. w rundach 2–4 (sprawdzian, nie wejście).
- **Kara za epokę (2026-12-21):** suwak, domyślnie wariant środkowy łańcucha (szczyt kariery 6–8 rok; 1965 ≈ −4.5 względem 2026).
  Ostateczna wartość po pełnym TAL z obroną — sprawdzian: gwiazdy lat 60. w rundach 2–4. Bez wyjątków dla pojedynczych graczy.

## Przypadki testowe (zachowanie, które system ma spełniać)

| Przypadek | Oczekiwane zachowanie |
|---|---|
| Brook Lopez (Bucks) vs Moses Malone (szczyt) | POR mniej więcej równy; **dopasowanie decyduje**: Lopez wygrywa obok Shaqa/Giannisa/slashera (rzut, wolne pomalowane), Moses w drużynie strzelców bez zbiórki |
| Lopez: POR vs TAL | POR wyżej niż TAL (wysokie SCL↓, odporność) |
| Moses: POR vs TAL | POR niżej niż TAL (epoka, brak rzutu, słaba ochrona kosza) |
| Lillard | POR wyraźnie poniżej TAL (niskie SCL↓, obrona) — okolice 58. miejsca, nie 17. |
| Arenas + Brunson | AI nie bierze drugiego kreatora, jeśli jest ktoś o podobnym POR, kto pasuje lepiej; weźmie go, jeśli reszta jest dużo słabsza |
| Gwiazdy lat 60. (Russell, Wilt, Oscar, West) | rundy 2–4 draftu (8 drużyn × 5) |

## Podsumowanie (uzgodnione 2026-12-21)

- **TAL** — ten sam wzór i ta sama jednostka (pkt/100 posiadań) dla wszystkich; wartość względem własnej ligi i sezonu.
- **SCL** — ta sama jednostka dla wszystkich; ile wpływu gracz traci/zyskuje przy mniejszej/większej roli.
- **POR** — ta sama jednostka dla wszystkich, **jeden gar**: TAL po przeliczeniu epoki, skorygowany o SCL i odporność. To kolejność draftu.
- Skala kart (np. 0–100) tylko do wyświetlania, liczona na końcu z tych wartości.

## Korekta kierunku (2026-12-21): talent vs wpływ, rdzeń + zadaniowcy

- Obecny model z `primeball2/model.mjs` mierzy **WPŁYW na posiadanie** (kalibrowany na RAPM) — to w dużej mierze przenośność, nie talent:
  wysoko oszczędni, skuteczni gracze roli (Porter, Price, Blaylock), niżej gwiazdy dźwigające dużą rolę (Kobe, Wade, Luka).
  Nakładanie na to kary SCL liczyło przenośność dwa razy. Zmiana nazwy: ten model = **WPŁYW**.
- **TAL = talent**: ile gracz potrafi, jaką rolę udźwignie (produkcja i skuteczność przy roli, którą dźwigał). Do zbudowania.
- **Zasada draftu (użytkownik):** drużyna wybiera **mocny rdzeń** i obudowuje go **wartościowymi zadaniowcami**.
  - rdzeń (pierwsza / druga opcja) — oceniany głównie po TAL (talent, zdolność dźwigania);
  - zadaniowcy — oceniani po WPŁYWIE w małej roli (SCL↓) i dopasowaniu do rdzenia.
  - rola wynika z typu gracza, nie z numeru wyboru (Garnett, Robinson = idealne drugie opcje).
- SCL = most między TAL a WPŁYWEM: jak gracz wypada, gdy jego rola rośnie / maleje.

## Decyzje (2026-12-21, cd.)
- **TAL = „overall jak w NBA 2K”** — talent w szczycie, nie rola w drużynie.
- Głosowania (MVP, All-NBA): wstępnie OK jako **sprawdzian** (bywają mało wymierne), nie wejście.
- Kotwice: lista par do oceny przez użytkownika — `docs/primeball-pary.md`.
- Rozkład ról w piątce **z danych** (`node primeball2/roles.mjs`, 135 najlepszych drużyn 1980+, top-5 minut):
  **27 / 23 / 20 / 17 / 13 %** piłki (średnia i mediana prawie identyczne).
- Wartość kandydata w drafcie = o ile podniesie drużynę w roli, którą w niej dostanie (role rozdane wg TAL); bez przełącznika rdzeń/zadaniowcy.
- **Przydział ról w drużynie (2026-12-21):** role 1.–5. rozdawane tak, by suma wartości drużyny była największa (120 ustawień piątki — liczy się wprost),
  nie mechanicznie wg TAL. Skutek: gwiazda klasy Jordana zawsze jest 1. opcją (użytkownik: „Jordan nigdy nie będzie drugą opcją”);
  przy dwóch kreatorach rolę 2. dostaje ten, kto traci na niej mniej. Wartość Jordana jako 2. opcji praktycznie nigdy nie jest używana.
