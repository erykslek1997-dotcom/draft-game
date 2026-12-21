# Primeball 2.0 — stan (2026-12-21, koniec dnia)

Plan: `primeball2/PLAN-METRYK.md` · pomiary: `primeball2/WYNIKI.md` · decyzje: `docs/primeball-2.0.md` · pary: `docs/primeball-pary.md`.

## Metryki

| | Status | Co to jest | Wynik |
|---|---|---|---|
| **TAL** | ✅ zamknięty | overall jako 1. opcja („jak w 2K”): atak (OBPM + użycie + on/off ataku) + obrona z modelu ×1.5 | pary 17/20, kolejność 0.781, All-NBA 0.944 |
| **WPŁYW** | ✅ | wpływ na posiadanie (`model.mjs`): box kalibrowany na RAPM + poprawka z wyników drużyn, atak/obrona osobno, cała historia od 1951 | atak vs RAPM 0.73, obrona 0.53 |
| **SCL** | ✅ zamknięty | koszt dla drużyny przy mniejszym udziale w piłce; jedna skala kTAL 4.76 (z wyników 1350 drużyn) | pary w małej roli 19–20/21 |
| **POR** | 🟡 zablokowany decyzją | wartość w drafcie all-time: średni wkład w losowych piątkach all-time (ograniczona piłka, SCL, epoka, play-offy) | najlepszy wariant: kolejność 0.815, Taylor 78% |

## Co ustaliliśmy dziś (zmierzone)
- Dane sprzed 1974 były w repo (bbref, ratingi drużyn 1951–73) — stara epoka liczona tą samą metodą; naprawione minuty w starych składach.
- Kara za dzielenie piłki: liczona na wpływie, nie na statystykach (rzuty przechodzą do kolegi); bez ekstrapolacji poza dane (maks. 0.22 użycia).
- Dopasowanie z prawdziwych piątek nic nie dodaje (trenerzy nie wystawiają absurdalnych piątek) — musi powstać z mechanizmów/reguł.
- Piątki pbp (2001+) wprost: widzą KG/Duncana jak RAPM, ale rozjeżdżają epoki → wyłączone.
- **Skala obrony:** w TAL obrona ważyła ~2.6× za mało (obrona/atak 0.33 vs 0.86 w RAPM; po pozycjach podobnie, C najwyżej).

## Otwarty problem (blokuje POR)
Dwie kotwice użytkownika wykluczają się przy jednej spójnej skali:
- „Duncan, KG, Hakeem w top 10–15” → wymaga obrony ważonej jak w RAPM (~4);
- „Bird, Kobe wyżej” → wymaga ataku gwiazd obwodu ważonego wyżej niż w danych o wpływie.
Przyczyny: (1) jedna liczba skleja atak (szeroka skala BPM) i obronę (wąska skala modelu); (2) obrona przed 1997 mierzona słabo;
(3) BPM nagradza wolumen, nie widzi gry w postu; (4) koszt piłki dla gwiazd z dużą rolą.

**Opcje do decyzji:** (1) skala z danych ~4 · (2) kompromis 2.5–3 · (3) nagrody (MVP, All-NBA, All-Defense) jako dodatkowe wejście.

## Spory (bez wyjątków w kodzie)
Nash vs Stockton (1. opcja), Russell vs Moses, West vs Drexler.

## Nie ruszamy, dopóki POR nie jest zamknięty
Dopasowanie, AI draftu, draft.

## Ustalenie (koniec sesji): nowy podział metryk
- **TAL** = czysta wartość ze statystyk (obecny tal2 — zostaje).
- **SCL** = jak skaluje się w ataku jako 2.–5. opcja (gotowe — zostaje).
- **POR** = co daje drużynie poza własną piłką — **do zbudowania od nowa** z 4 części:
  1. spacing (3PT obj. + skuteczność vs sezon), 2. gra bez piłki (wartość przy małym usage: TS%, ORB, cięcia),
  3. obrona (część obronna modelu, obwód / obręcz), 4. pewność z piłką (straty, decyzje przy małym usage).
- **Wartość w drafcie** = mieszanka: waga TAL maleje z rundami, rosną POR i SCL, w kontekście składu
  (przy Jordanie Billups > Westbrook). Nie ma jednego top-64 — `por2.mjs`/`allTime.mjs` to stare podejście (TAL przez SCL).
- Następny krok: zaprojektować POR z 4 części.

## Stan (POR 3.0) — po sesji
**TAL** (gotowe): model wpływu, obrona po nowemu (DEF_REL: zbiórki/przechwyty/bloki = √ krotności średniej ligi). Pary 17/20, kolejność 0.778, All-NBA 0.944.
**SCL** (gotowe): kTAL 4.76.
**Własny RAPM** 2001–2026 z piątek pbp (`myRapm.mjs`, λ 8000): obrona r=0.68 vs prawdziwy RAPM (box 0.53). KG/Duncan/Draymond na szczycie.
**POR 3.0** (`por3.mjs`, wynik `por3.json`) — co daje drużynie bez piłki, 6 części, każda z w obrębie sezonu (obcięte ±3), szczyt 3 sezonów:
1. spacing (3PM/36 + 3P%; przed 1980 FT% ×0.6), 2. bez piłki (nadwyżka TS − kara za użycie piłki, asysty = kozłowanie liczone do użycia),
3. obrona ×1.5 (2001+: 0.4 model + 0.6 własny RAPM; ujemna ×2), 4. pewność z piłką ×0.5 (straty / posiadania z asystami),
5. podawanie (asysty/36 + asysty na posiadanie), 6. wysokie (zbiórki/36).
Wagi wg roli (wzrost 76→83"): spacing, podawanie 1→0.5; wysokie 0.3→1.2. Epoka: krzywa łańcucha 4-5-6, α 0.3 (jak TAL).
Top: Gobert, Wilt (1967/72/73), Curry, Stockton, Robinson, Russell, Mutombo, CP3, KG 9, B. Wallace; Duncan 17, Hakeem 20, Kareem 22, Billups 39, Draymond 38, Westbrook ~1000.
**Szkic mieszanki** (`draftMix.mjs`): TAL/POR wg rundy (0.9→0.3). Kierunek OK (Korver rośnie późno, Westbrook spada), ale bez SCL, epoki i kontekstu, i zabiera gwiazdom.

### Dalej (w tej kolejności)
1. POR: decyzja użytkownika — Gobert 1.? zaufanie do imputowanej obrony sprzed 1974 (Wilt)?
2. Mieszanka TAL+POR+SCL: z epoką; gwiazdy nie tracą (waga TAL spada tylko dla średniego TAL); kontekst składu (czego brakuje drużynie).
3. Dopiero potem draft i AI.
