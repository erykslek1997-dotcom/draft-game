# Noc 2026-12-22: przeniesienie 2.0 na silnik 1.0 — co zrobione, co zmierzone

Wszystko pod przełącznikami, domyślnie wyłączone (zachowanie gry bez zmian).

## Co przeniesione
| Przełącznik | Co robi | Pliki |
|---|---|---|
| `PB2=1` | talent (TAL all-time 2.0) zamiast talentu 1.0 — odświeżony z obecnego `allTime.json` | `grades.ts`, `src/data/pb2Talent.json` |
| `PB2_SCORE=1` | ocena drużyny dla AI = jedna liczba z 2.0 (`mix.mjs`: at + rola×POR, minuty, premia lidera / kara nadmiaru) | `pb2Team.ts`, `draft.ts`, `src/data/pb2Team.json` |
| `PB2_DEF=1` | obrona gracza z 2.0 (część POR „obrona”) zamiast D-TAL 1.0 | `pb2Inputs.ts`, `defensiveTalent.ts` |
| `PB2_SPC=1` | spacing gracza z 2.0 zamiast spacingu 1.0 | `pb2Inputs.ts`, `spacing.ts` |
Dane eksportuje `primeball2/exportPb2.mjs`.

## Najważniejsze odkrycie
Symulacja 1.0 liczy wynik meczu z oceny drużyny 1.0 (`liveSeason.ts` → `projectMatchup` / `scoreTeam`).
„Symulacja bez zmian” = „ocena 1.0 decyduje, kto wygrywa”. Dlatego ocena 1.0 przewiduje symulację na r≈0.85–0.9 (to częściowo koło: liczy to samo).

## Pomiary
**1. Ocena drużyny 2.0 vs symulacja** (4 drafty × 16 drużyn, korelacja oceny z liczbą zwycięstw):
| Draft prowadzony przez | r(ocena 1.0, W) | r(ocena 2.0, W) | rozrzut W (sd) | najgorszy bilans |
|---|---|---|---|---|
| czyste 1.0 | 0.89 0.92 0.86 0.88 | 0.11 0.34 0.08 0.11 | 7.4 9.4 11.0 12.4 | 29 23 14 14 |
| `PB2=1` (talent 2.0) | 0.90 0.76 0.80 0.90 | 0.00 −0.09 0.52 0.15 | 9.0 10.5 8.5 9.9 | 25 20 29 14 |
| `PB2=1 PB2_SCORE=1` | 0.89 0.79 0.96 0.91 | 0.25 0.27 −0.21 0.05 | 13.8 11.7 12.4 14.0 | 14 24 19 13 |
→ AI z oceną 2.0 buduje drużyny, które symulacja 1.0 karze (większe rozjazdy w lidze). Samo `PB2=1` ligi nie psuje. Drużyny po 12–14 zwycięstw zdarzają się też w czystym 1.0 (to nie wina 2.0).

**2. Wejścia 2.0 na prawdziwych drużynach** (600 sezonów drużyn, sędziowie `_offjudge.ts` / `_defjudge.ts`, korelacja z prawdziwym ORtg / DRtg):
| Wariant | Atak r | Obrona r |
|---|---|---|
| 1.0 | 0.789 | 0.825 |
| `PB2=1` talent 2.0 | 0.790 | 0.824 |
| `PB2_DEF=1` obrona 2.0 | — | 0.822 |
| `PB2_SPC=1` spacing 2.0 | 0.779 | — |
→ żadna część 2.0 nie przewiduje prawdziwych drużyn lepiej niż 1.0. Talent: remis. Obrona 2.0: remis, ale gorsze przykłady (Klay 2014-16 D 60 → 30, Bol 100). Spacing 2.0: gorzej.

## Wniosek
- Najwięcej wartości z 2.0 = **talent** (`PB2=1`): ten sam wynik na prawdziwych drużynach, ranking all-time bez ręcznych poprawek, ligi nie gorsze. Kandydat do włączenia.
- Obrona i spacing 1.0 są bogatsze (DARKO, RAPTOR, on/off, tracking) — zostają.
- Ocena drużyny 2.0 ma sens tylko razem ze zmianą symulacji (bo symulacja = ocena 1.0). To decyzja projektowa, nie techniczna.
