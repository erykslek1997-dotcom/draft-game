# Spójność wyglądu trybów — audyt (24.12.2026)

Tylko propozycje. Kod aplikacji pozostał bez zmian. Makieta to zrzut z lokalnej kopii aplikacji, w której zmianę wprowadziłem na chwilę i potem cofnąłem.

Zestawienia ekranu picku w czterech trybach (Draw Five, Mini, All-Time, Duel):
- `telefon-4-tryby.png`
- `komputer-4-tryby.png`

## 1. All-Time: tura CPU w tym samym szarym pasku co Mini i Duel (polecam)

Draw Five, Mini i Duel pokazują turę przeciwnika w szarym pasku „On the clock”, z polem „Your caps left” po prawej. W All-Time tura CPU to wciąż goły napis (czerwony eyebrow i duża nazwa drużyny), bez ramki i bez capów.

`alltime-tura-cpu-przed-po.png`: po lewej jest teraz, po prawej propozycja. Zmiana obejmuje około 5 linii w `DraftBoard.tsx`: `Prompt` zamieniam na `ClockBar ai`, a tekst zostaje ten sam. Działa tak samo na komputerze.

## 2. „AI” czy „CPU”: jedno słowo w całej grze

| Tryb | Jak nazywa przeciwnika |
|---|---|
| Draw Five | **AI** („Beat the AI”, „AI on the clock”, „AI caps left”) |
| Duel | **CPU** („Beat the CPU”, „CPU is picking”, „CPU left”) |
| Mini / All-Time | **CPU GM** („A CPU GM is picking”) |

Propozycja: wszędzie **CPU**, bo dominuje i pasuje do „CPU GM”. Draw Five zmieniłby wtedy kilka napisów („Beat the CPU”, „CPU on the clock”, „CPU caps left”).

## 3. Dolny pasek na telefonie: te same nazwy dla tych samych rzeczy

| Tryb | Lista graczy | Tablica | Drużyna / reszta |
|---|---|---|---|
| Draw Five | CARDS | YOUR FIVE 0/5 | SUBMIT · 5 TO GO |
| Mini | PLAYERS (w twojej turze: YOUR PICK) | BOARD | MENU |
| All-Time | DRAFT (w twojej turze: YOUR PICK) | BOARD | TEAM 0/10 · DESK · 3 |
| Duel | YOUR PICK | PICKS 2/10 | — |

Propozycja: lista zawsze nazywa się **DRAFT** (w twojej turze **YOUR PICK**), tablica zawsze **BOARD**, a drużyna **TEAM n/N**.
- Mini: zamiast „MENU” byłoby **TEAM 0/5**. Menu i tak jest pod strzałką ← w nagłówku.
- Duel: zamiast „PICKS” byłoby **BOARD 2/10**.
- Draw Five zostaje, jak jest, bo to karty, a nie lista.

## Drobne różnice, których nie warto ruszać

- Pasek u góry na komputerze pokazuje różne trzy liczby (Draw Five: YOU / CAP / AI, reszta: CAPS LEFT / …). Każdy tryb pokazuje to, co w nim ważne.
- Panel boczny: All-Time ma „TEAM / SHOW DRAFT BOARD / PHONE THE DESK”, Mini ma „SHOW DRAFT BOARD / SKIP TO MY PICK”, a Duel nie ma przycisków. To wynika z różnic w samych trybach.
