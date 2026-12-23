# Primeball 2.0 — plan dokończenia TAL, SCL, POR

Zasada: jedna metryka naraz; następna dopiero, gdy poprzednia spełnia swoje „skończone”. Żadnego draftu ani AI przed końcem planu.

## Kolejność i zależności

```
SCL (dokończyć) ──┐
                  ├──► POR ──► (dopiero potem: dopasowanie, AI, draft)
TAL (domknąć) ────┘
        ▲
dane sprzed 1974 (z użytkownikiem, basketball-reference)
```

---

## 1. SCL — ✅ DOKOŃCZONE 2026-12-21 (kTAL 4.78, sclScale.json; szczegóły w WYNIKI.md)

**Problem dziś:** dwie skale (×2.98 do oceny w małej roli, ×1 do kosztu dzielenia piłki), nieskalibrowane.

Kroki:
1. **Jedna definicja:** SCL = ile **wpływu na drużynę** (pkt/100) gracz traci przy zmniejszeniu jego udziału w piłce o 1 jednostkę.
   Strata indywidualnych statystyk (TAL) to nie to samo — rzuty przechodzą do kolegi.
2. **Zbiór kalibracyjny:** prawdziwe drużyny z 2–3 graczami z dużym użyciem (1974+), np. Shaq/Kobe, LeBron/Wade/Bosh, KD/Curry,
   Jordan/Pippen, KG/Pierce/Allen, Harden/Westbrook/KD (OKC), Kyrie/LeBron. Lista z danych: drużyny z ≥ 2 graczami o użyciu ≥ 1.4.
3. **Kalibracja:** jedna skala SCL taka, by suma strat przewidywała, o ile drużyna z kilkoma gwiazdami wypada gorzej niż suma ich TAL
   (wynik drużyny: rating ataku z teamSeasons).
4. **Sprawdzenie małej roli tą samą skalą:** pary użytkownika, kolumna „3.–5. opcja” — cel ≥ 18/21.

**Skończone, gdy:** jedna skala w kodzie; błąd przewidywania drużyn z gwiazdami mniejszy niż bez SCL; pary małej roli ≥ 18/21;
duety gwiazd (Kobe/Shaq, Wade/LeBron, KD/Curry, Pippen/Jordan) w granicach ±1 od prawdziwego spadku.

---

## 2. TAL — ✅ ZAMKNIĘTE 2026-12-21 (tal2.json; obrona ×1.5; pary 18/21, kolejność 0.781, All-NBA 0.944; spory: Nash/Stockton, Russell/Moses)

Stan: `tal2.json`, pary 18/21, kolejność 0.79, All-NBA 0.94. Spory: Nash/Stockton, Durant/Kawhi (bez wyjątków).

Kroki:
1. **Dane sprzed 1974 (z użytkownikiem):** wyniki drużyn (punkty zdobyte / stracone, tempo) z basketball-reference → model.mjs liczy poprawkę z wyników drużyn
   także dla starej epoki.
2. **WOWYR do 2026** (jeśli da się zdobyć) — ponowny test jako sygnał dźwigania (dziś odrzucony tylko przez brak danych po 2019).
3. **Pewność oceny** w pliku (wysoka / średnia / niska) — już jest; uzupełnić po nowych danych.

**Skończone, gdy:** cała historia liczona tą samą metodą (wyniki drużyn od pierwszego sezonu); pary ≥ 18/21; kolejność ≥ 0.79;
West/Drexler sprawdzone po danych; spory opisane, nie łatane.

---

## 3. POR — 🟡 ZBUDOWANY 2026-12-21 (por2.json): kolejność 0.798, Taylor 72%, kotwica epoki OK — czeka na przegląd top 64 przez użytkownika

Definicja: wartość w drafcie all-time, „wszyscy w jednym garze”.

Kroki:
1. **Przeliczenie epoki:** krzywa z łańcucha graczy na nowym TAL (po danych sprzed 1974); siła kary = suwak, ustawiony kotwicą użytkownika
   (gwiazdy lat 60. w rundach 2–4 przy 16 drużynach).
2. **Wartość w drafcie:** POR = wartość gracza w roli, jaką realnie dostanie w drużynie all-time:
   gwiazda (rdzeń) ≈ TAL; zadaniowiec ≈ TAL − SCL × utrata piłki (ta sama skala co w kroku SCL).
   Jedna liczba do rankingu + wartości w rolach do późniejszego składania drużyn.
3. **Play-offy „trochę”** (decyzja użytkownika) — mała premia/kara.

**Sprawdziany (cele):** kolejność użytkownika ≥ 0.80; Taylor w obrębie dekady ≥ 75 %; test „czy X powinien być X-tym” na top 50
(lista do przejrzenia przez użytkownika); gwiazdy lat 60. w rundach 2–4.
**Skończone, gdy:** wszystkie sprawdziany spełnione lub rozjazdy opisane jako spory i zaakceptowane przez użytkownika.

---

## Co potrzebne od użytkownika
- dane sprzed 1974 z basketball-reference (krok TAL 1);
- przegląd top 50 POR („czy X powinien być X-tym”);
- akceptacja sporów.
