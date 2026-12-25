# Rywale z charakterem i poziomy (plan, 2026-12-25)

**Cel użytkownika:** każda drużyna AI ma swój styl draftowania; poziom dopasowany do gracza; ścieżka zachęca do powrotu i z czasem
wymaga coraz więcej. Najniższy poziom: laik w środku tabeli, znawca koszykówki ma realną szansę wygrać. Najwyższy: piekło, ale bez
sztucznych utrudnień; AI ma być naprawdę tak mocne.

## Stan dziś (pomiar)
- Drużyny mają stałe style (`franchises.ts` `style`), ale planer (`planPick`) ich nie czyta: obrona drużyn „defense-first” 69, „balanced” 68.
  W Mini i Duelu stylów nie ma wcale.
- Jest jeden poziom: mediana rywali 85. Bot „laik” (losowy z 10 najlepszych na liście) kończy ostatni, „znawca” w środku.
- XP i poziomy konta (Rookie … Hall of Famer) niczego w grze nie zmieniają.
- `AI_MAX` nie jest silniejsze od zwykłego AI (mediana 84).

## Prototypy (`docs/prototypes/ai-levels/`, uruchamiać przez tsx)
| Poziom | Rywale (mediana, najlepszy) | Laik | Znawca | Próba |
|---|---|---|---|---|
| Najłatwiejszy (`easy.ts`, 1:6) | 80, 87 | 9. miejsce | 1. w 79% | 80 draftów |
| Środkowy (`hard.ts`, MIX=0.6) | 82, 90 | – | 1. i 4. | 2 drafty |
| Dziś | 85, 90 | 16. | 2. i 11. | 2 drafty |
| Piekło (`hard.ts`) | 88, 92 | – | 15.–16. | 5 draftów |

„Miejsce” to Power Ranking po drafcie, nie wynik sezonu. Piekło: rywal przy każdym wyborze szuka najlepszej całej drużyny, jaką może
jeszcze zebrać (ta sama lista, limit i zasady; zgaduje, kto zniknie przed jego kolejką). Około 1 s liczenia na wybór.
Ze stylem (TASTE=25): obrona 78–83 u „defense-first” wobec 63–73 u innych, rzut 67–71 u „pace-and-space” wobec 33–52, „old-school”
z rocznikami 1991–92 wobec 2005–12; mediana siły ligi bez zmian (88).

## Do rozwiązania przy budowie
- Szukanie na liczbę prób, nie na czas (ten sam seed = ten sam draft; wymaga tego sprawdzanie wyników daily).
- Daily i pokoje online: jeden poziom dla wszystkich, nie poziom gracza.
- Wyniki tygodnia: punkty nie mogą nagradzać farmienia łatwego poziomu.
- Bez zmian w bazie, dopóki poziom zapisuje się tylko w przeglądarce.
