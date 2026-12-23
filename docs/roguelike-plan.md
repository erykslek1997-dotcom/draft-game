# Plan rozbudowy: Pantheon Hardwood — roguelike „Pokonaj mistrzów”

**Decyzja (2026-12-17):** roguelike to projekt **Pantheon Hardwood** (marka z `docs/pantheon/README.md`: pixel-art × Grecja,
paleta Night/Marble/Gold…, fonty Press Start 2P / VT323 / JetBrains Mono). **Primeball** (All-time draft) zostaje osobnym,
odłożonym projektem. Wspólny jest silnik: Pantheon dostaje z niego tylko wyeksportowane dane (`export.ts` → `data.json`).
Pantheon żyje w osobnym folderze `pantheon/`. Pierwszy krok o 17:30: przeniesienie prototypu do `pantheon/` z wyglądem
Pantheonu, potem Etap 2.

Zasada: człowiek wybiera, silnik tylko ocenia i pokazuje konsekwencje. Każdy krok kończy się grywalną wersją
(`scripts/experimental/roguelike/index.html`) + botem balansującym (odsetek wygranych runów, gdzie odpada).

## Etap 1 — rdzeń decyzji (najpierw)
1. **Limit rzutów (FGA) dla piątki** — nie da się zebrać samych gwiazd; każda wymiana pokazuje, ile budżetu zostaje.
2. **Rozbicie oceny przy każdym wyborze**: co się zmieni w ataku / obronie / rzucie po wymianie (podgląd przed kliknięciem)
   + ostrzeżenie „dwóch kreatorów na obwodzie” (jedyna reguła potwierdzona na prawdziwych piątkach).
3. **Ławka 2 graczy** (zmiennicy wpływają na serię o 10–20%) — więcej decyzji bez komplikacji.

## Etap 2 — karty i ryzyko
4. Po każdej serii wybór: gracz **albo** karta. Karty: trener (+obrona / +atak), scout (podgląd 2 kolejnych rywali),
   chemia (bonus za 2 graczy z tej samej drużyny/ery), weteran (mniejsza losowość serii), „ryzyko” (lepszy gracz z kontuzją
   na 1 serię).
5. **Wydarzenia losowe** między rundami (kontuzja, trade request, rookie z potencjałem).

## Etap 2.5 — pojedyncze sezony (przed pulą mistrzów)
- Od razu: mistrzowie i oferty z okna, którego środkiem jest dany sezon (np. Bulls 1996 → okno 1995-97).
- Uproszczony silnik 1-sezonowy z `src/data/raw/playerSeasonStats.csv`: atak, obrona, rzut, usage, asysty i FGA z danego
  sezonu, bez pełnej kalibracji kart (dla roguelike wystarczą wiarygodne liczby, nie idealna karta). Mistrzowie grają
  sezonem tytułu; oferty mogą być sezonami (np. „Jordan 1990-91”).
- Pozycje: naturalne pozycje gracza (cała lista, nie tylko pierwsza) zawsze 1.0, a wpis okna może pozycje tylko dodawać
  (Harper PG, Barnes SF; ~30% okien gubi dziś jakąś pozycję gracza).

## Etap 3 — rywale i odmienność runów
6. Pula ~20 prawdziwych mistrzów (różne ery), losowa drabinka 5 rywali rosnąca siłą; boss z puli legend
   (96 Bulls, 2016/2017 Warriors, 86 Celtics, 87 Lakers, 2001 Lakers).
7. Mistrzowie z okien dopasowanych do sezonu tytułu (nie 3-letnich średnich) — sprawdzić okna (Kareem 1985-87 za słaby).

## Etap 4 — klimat
8. Seria jako mecze z momentami („Jordan trafia na wygraną w meczu 7”) z prostych szablonów + liczby z silnika.
9. Ekran końca runu: Twoja piątka, kogo pokonałeś, najlepszy wybór runu.

## Etap 5 — meta
10. Odblokowania między runami (ery, legendy w puli, trudniejsze drabinki), zapis w localStorage.

## Kolejność pracy dziś (od 17:30)
Etap 1 (1–3, zrobione + pozycje) → Etap 2 (4) → Etap 2.5 (pojedyncze sezony) → Etap 3 (6–7).
Po każdym etapie commit + krótki raport z balansu.
