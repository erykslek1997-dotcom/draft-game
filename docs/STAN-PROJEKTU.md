# Stan projektu — AI draftu (2026-12-17)

> **Kierunek (2026-12-17): człowiek wybiera, silnik ocenia i pokazuje konsekwencje — nigdy nie decyduje za niego.
> Im mniej AI, tym lepiej.** Wszędzie, gdzie AI wybierało (draft, dopasowanie), wychodziły absurdy; wszędzie, gdzie silnik
> tylko liczył lub porównywał z rzeczywistością, działało. Pierwszy prototyp w tym duchu: `scripts/experimental/roguelike/`
> („Pokonaj mistrzów” — użytkownik: „nie jest to głupie”). Ocena składu ma pokazywać rozbicie (atak/obrona/rzut/ostrzeżenia),
> nie tylko jedną liczbę.

Gra na `main` działa bez zmian. Wszystko poniżej jest na gałęzi `claude/game-ui-ux-analysis-p9x9ga`, za przełącznikami (domyślnie wyłączone).

## Wartościowe — od tego zacząć po powrocie
1. **`docs/ideal-fives.md`** — 16 idealnych piątek wydraftowanych wspólnie + 11 wniosków. Wzorzec, do którego stroi się AI.
2. **`src/engine/aiV2.ts`** (`AI_V2=1`) — proste AI: bierze gracza, który najbardziej podnosi ocenę pełnej dziewiątki;
   ocenia każde okno gracza; planuje pod kolejność picków; pierwsze 5 picków musi dać piątkę.
3. **`src/engine/scoringV2.ts`** (`SCORE_V2=1`) — prosta formuła: gwiazdy / ławka / atak / obrona, bez łatek.
   Wagi tabeli dobrane na prawdziwych drużynach (SRS 0.867 vs stara 0.875, piątki 0.602 vs 0.577); AI ma osobne wagi.
4. Kaganiec SGA zdjęty, Pippen i George ~90 — wdrożone w kartach (testy przechodzą).

## Pierwszy znany błąd do naprawy
AI ocenia tylko 40 dostępnych graczy z najwyższym TAL (`AI_V2_POOL`). W późnych rundach to sami zdobywcy (Arenas, Brunson,
Iverson…), a zadaniowcy typu Porter / Danny Green / Caruso (TAL 76–80) nie trafiają do oceny → dwóch graczy na jedną piłkę.
Naprawa: większa pula albo dopisanie najlepiej pasujących zadaniowców do kandydatów.

## Zanim się poprawi cokolwiek dalej
Zbudować automatyczny sprawdzian piątek AI względem `ideal-fives.md` (dwóch zdobywców na piłkę, brak pozycji,
wysoki bez rzutu bez strzelców, podobieństwo typów graczy) — żeby błędy łapała maszyna, a nie oczy użytkownika.

## Śmietnik (nie kontynuować)
Nocne łatki starego AI w `aiDrafter.ts`: AI_PICK_LOSS, AI_ANCHOR*, AI_REAL/AI_REAL2*, AI_FORECAST*, AI_DUO_SPC, AI_DOM_GUARD*,
AI_CORE_BAL, AI_CORE_POS, AI_REAL2_FREE; w ocenie obrony obniżony MD_GATE (pogarsza przewidywania). Wszystkie wyłączone.
Stare AI (`pickForAiSized` z planerem i nadpisaniami) — do zastąpienia przez AI_V2, nie do dalszego łatania.

## Znane błędy danych (do listy poprawek kart)
Obrona skrzydłowych zaniżona przy małej liczbie przechwytów/bloków (Middleton, Marion, George, Klay, J. Brown, Edwards);
Siakam 2024-26 TAL za wysoko; rzut: brak przeliczenia prób na 36 min (Ginóbili), za ostre progi skuteczności (Rasheed).

## Ostatni eksperyment (najlepszy wynik dnia)
`scripts/experimental/humanLikeDraft.ts` — AI wybiera według TAL z kart użytkownika, dopasowanie tylko jako remis
(role: kotwica / 3&D / stretch big) + kilka zakazów zdrowego rozsądku. Zgodność kolejności z draftem użytkownika
0.85 (63/80 tych samych graczy). Ocena użytkownika pierwszych 6 piątek: 3 ok, 3 nie (Jordan–Ray Allen–Barkley,
Carter u KG, Wilt u Giannisa). Wniosek: wybór graczy działa, dopasowanie nadal nie.
`scripts/experimental/pureOdsDraft.ts` — czysty model O/D/rzut z optymalizacją: piątki AI oceniane wyżej (248.7)
niż piątki użytkownika (237.9) → miara nie zgadza się z oceną człowieka (np. Stockton+Nash+Magic+LeBron).

## Dopasowanie w prawdziwych piątkach NBA (`scripts/experimental/fitFromLineups.ts`)
1012 prawdziwych piątek (150+ min, 2007-08+); sam średni TAL przewiduje ich wynik z r 0.569 (0.48 pkt/100 na punkt TAL).
Jedyna flaga z realnym efektem: **dwóch kreatorów na obwodzie: −1.77 ± 0.84 pkt/100** (≈ 3.7 punktu TAL), n 75.
Bez wyraźnego efektu: 3+ nierzucających (−0.44 ± 0.31), 2 nierzucających na obwodzie, brak kotwicy (−0.07 ± 0.27),
2 dziury w obronie, rzucający wysoki (+0.21). Kombinacje typowe dla draftu all-time (2+ 3&D, gwiazda bez rzutu + strzelcy,
trzech kreatorów) mają w prawdziwej NBA za mało przypadków (n 11–15), żeby cokolwiek powiedzieć.
