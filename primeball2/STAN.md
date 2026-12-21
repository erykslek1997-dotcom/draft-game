# Primeball 2.0 — stan (2026-12-21)

Plan i decyzje: `docs/primeball-2.0.md` · wyniki pomiarów: `primeball2/WYNIKI.md` · kod: `primeball2/*.mjs`.

## Trzy metryki (wszystkie w pkt / 100 posiadań, skala kart dopiero na końcu)

| | Co mierzy | Skala |
|---|---|---|
| **TAL** | wpływ gracza w jego sezonie, względem jego ligi | ta sama metoda dla wszystkich |
| **SCL** | ile wpływu traci / zyskuje przy mniejszej / większej roli (↓ / ↑) | jw. |
| **POR** | wartość w drafcie all-time, „wszyscy w jednym garze”: TAL − epoka, skorygowany o SCL i odporność | jw.; to jest kolejność draftu |

## Jak ma być liczony TAL (uzgodnione)

1. **Jeden model statystyczny dla całej historii**: wyniki drużyn w sezonie (osobno rating ataku i obrony)
   wyjaśnione minutami graczy — ta sama matematyka co RAPM, ale na sezonach drużyn, więc działa dla każdej epoki.
2. **Wartość gracza = box score (te same wagi dla wszystkich) + osobista poprawka zmieniająca się płynnie w czasie.**
3. **Atak i obrona osobno.** Atak dobrze widać w statystykach; obrona = to, czego atak nie tłumaczy w całym wpływie,
   łączone z obroną z box score. Lepszy atak ⇒ lepsza obrona.
4. Wagi i poprawki liczone razem; siła ściągania do box score wyznaczona z danych; niepewność pokazana na karcie.
5. Prawdziwy RAPM / DARKO / APM / Taylor — **tylko sprawdziany**, nie wejścia.

## Co już zmierzyliśmy

| Pomiar | Wynik |
|---|---|
| prosty box + wpływ vs stare TAL na prawdziwych piątkach | 0.56 vs 0.49 |
| atak z box vs prawdziwy RAPM atak | 0.66 (stary system 0.67) |
| obrona z box | 0.44 |
| obrona = wpływ − atak, połączona z box | 0.67 |
| „RAPM z sezonów” (1974–2026) vs prawdziwy RAPM | 0.61 → 0.67 |
| wzór przenosi się między epokami (APM 1977–96, DARKO 2020–26) | 0.67–0.70 |
| krzywa siły ligi (łańcuch graczy) | kształt pewny; głębokość = suwak (domyślnie środkowy, 1965 ≈ −4.5) |

## Decyzje użytkownika

- Skala POR: jeden gar. Taylor tylko w obrębie epoki. WOWYR = „dźwiganie”.
- Gwiazdy lat 60. → rundy 2–4 draftu; większość tamtej epoki poza draftem.
- Kara za epokę: suwak, ostatecznie po pełnym TAL.
- Lopez vs Moses: POR ~równy, wygrywa tam, gdzie pasuje.
- 6 cech na start (kreowanie, rzut, wykończenie, obrona obwodu, ochrona kosza, zbiórka); reszta w poczekalni.

## Znane problemy

- Skala ściśnięta (gwiazdy za nisko) — przez uczenie na zaszumionym RAPM 1 sezonu.
- Poprawka z wyników drużyn stała na całą karierę (Lopez Nets = Bucks) — ma się zmieniać w czasie.
- Przed 1974 brak wyników drużyn w repo, przed 1974 brak bloków/przechwytów, przed 1978 brak strat.
- Dziwne wagi do sprawdzenia: faule na plus, zbiórki w ataku na minus.

## Następne kroki

1. Lepszy model ataku (użycie piłki, samodzielne kreowanie, rozgrywanie; rodzaje rzutów tylko do kalibracji).
2. Obrona jako reszta + box → pomiar.
3. Pełny model atak + obrona na wynikach drużyn, poprawka zmienna w czasie.
4. Dane przed 1974 (wyniki drużyn) — w sesji na środowisku „draft-game” (basketball-reference).
5. Potem: SCL, cechy, POR, AI draftu, tabela.
