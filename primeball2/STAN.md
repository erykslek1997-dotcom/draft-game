# Primeball 2.0 — stan (aktualizacja 2026-12-21, wieczór)

Plan i decyzje: `docs/primeball-2.0.md` · pomiary: `primeball2/WYNIKI.md` · pary użytkownika: `docs/primeball-pary.md` · kod: `primeball2/*.mjs`.

## Dwie osie gracza (najważniejsza korekta dnia)

| | Co mierzy | Z czego | Zgodność z ocenami użytkownika |
|---|---|---|---|
| **TAL** — „overall jak w 2K”, wartość przy **dużej roli** (1. opcja) | talent, zdolność dźwigania | OBPM + mała premia za użycie + on/off ataku (mała waga) + obrona z modelu WPŁYW | pary 16/21, kolejność 0.794, All-NBA 0.939 |
| **WPŁYW** — wartość przy **małej roli** (3.–5. opcja) | ile pomaga na posiadanie, bez piłki | `model.mjs` (box kalibrowany na RAPM + poprawka z wyników drużyn, atak/obrona osobno) + krzywa SCL | pary **19/21** |
| **SCL** — most między nimi | ile gracz traci / zyskuje, gdy rola maleje / rośnie | `scl.mjs`: zmiany roli wymuszone przez kolegów (bez skrzywienia) | strzelcy nic nie tracą, kreatorzy i duże użycie dużo |

Wcześniejszy „TAL” = w rzeczywistości WPŁYW (przenośność). Nakładanie na niego kary SCL liczyło przenośność dwa razy (Porter przed Kobe).

## Draft (uzgodnione)

- Drużyna buduje **mocny rdzeń** i obudowuje go **wartościowymi zadaniowcami** — płynnie, bez przełącznika.
- Wartość kandydata = o ile podniesie drużynę **w roli, jaką w niej dostanie**; role rozdawane wg TAL.
- Rozkład ról z danych (135 najlepszych drużyn 1980+): **27 / 23 / 20 / 17 / 13 %** piłki.
- Rola wynika z typu gracza, nie z numeru wyboru (Garnett, Robinson = idealne drugie opcje). 16 drużyn w drafcie.
- Dopasowanie: cechy z malejącym zwrotem — tu trafia **rzut dla kolegów** (Dirk vs McHale, West vs Drexler).
- AI wybiera tylko spośród najlepszych dostępnych (okno), nie szuka „najlepszej piątki wg formuły”.

## POR

- POR = wartość w drafcie all-time; liczona z TAL/WPŁYWU w roli + przeliczenie epoki + play-offy „trochę” (szczyt 3 sezonów).
- Kara za epokę: krzywa z łańcucha graczy (kształt pewny), siła = suwak; kotwica: gwiazdy lat 60. w rundach 2–4.
  Na TAL z modelu kotwica wychodziła przy suwaku ≈ 0 (podwójna kara przez brak danych) — **do ustawienia po danych sprzed 1974**.

## Zmierzone fakty

- Wyniki drużyn sezonowe = tyle samo co dane z piątek (test „do przodu”: obrona 0.60 vs 0.59). **Zbieranie meczów niepotrzebne.**
- Dopasowanie wag box score do wyników drużyn uczy „księgowości” — nie robić.
- Mniejsza waga obrony i „silnik ataku” nie pomagają — odrzucone.

## Spory (statystyka nie rozstrzyga — nie dopisujemy wyjątków)

- Nash vs Stockton jako 1. opcja (Stockton całą karierę z Malone’em i Sloanem).
- Pozostałe rozjazdy TAL z parami: Embiid/Robinson, Durant/Kawhi, Giannis/Hakeem, West/Drexler (stara epoka).

## Następne kroki

1. **Z użytkownikiem:** wyniki drużyn sprzed 1974 z basketball-reference (punkty zdobyte/stracone, tempo) — tylko to.
2. Złożyć TAL porządnie (skala obrony zamiast „×2” na oko) i zapisać jak `tal.json`.
3. Krzywa wartości od roli dla każdego gracza (TAL ↔ WPŁYW przez SCL).
4. Dopasowanie (6 cech z malejącym zwrotem, w tym rzut).
5. POR + suwak epoki po danych sprzed 1974; potem AI draftu i przegląd.
