# Rywale AI: styl, poziom, drabinka

## Zrobione (All-Time Draft, 25 grudnia 2026)
- 10 lig: High School, NCAA, Overseas, Summer League, Rookie, Starter, All-Star, All-League, MVP, Hall of Fame. Liga ustawia się sama z wyników.
- Rywale mają zawsze ten sam cap, zasady i listę graczy co człowiek; z ligą rośnie tylko to, jak dobrze szukają składu (`src/engine/leagueAi.ts`).
- 46 drużyn ma swojego GM-a i styl (`src/data/gms.ts`), gracz odkrywa je jako „Scouting files”.
- Punkty: miejsce w Power Rankingu (40 za pierwsze, minus w dolnej połowie), pierścień +25. Trzy finisze w dolnej czwórce przy 0 punktów = liga niżej. Rewanż i plansza znajomego nie liczą się.
- Leaderboardy w menu i po drafcie: drabinka, tydzień w Twojej lidze, dzisiejsza daily. Wymagają uruchomienia `supabase/schema.sql`.
- Daily i pokoje online mają jeden poziom dla wszystkich, bez lig.

## Pomiar
`npx tsx scripts/simLeagues.ts 1-6 5 layman,fan 60000` (kibic = bot, który pilnuje pozycji, ceny, rzutu i obrony; laik bierze znane nazwiska).

## Dalej
Mini Draft i Duel (gotowe na gałęzi 2026-12-25: Mini rusza drabinką za połowę punktów, Duel nie rusza nią, ale The Machine gra na
poziomie Twojej ligi), potem The Machine w Draw Five.
