# Raport nocny: realizm draftu AI

Pomiar: tryb AI_MAX, 12 seedów (11…333) + potwierdzenie na 12 nowych (444…1616). Metryki na draft:
zdominowane = pick, gdy na tej samej pozycji był wolny wyraźnie lepszy (TAL +4, nie droższy, nie gorszy w obronie/rzucie);
złe duety = dwa pierwsze picki bez rzutu; skrajne = pierwsza czwórka bez obrony albo bez rzutu; 2+ starych = więcej niż jeden gracz sprzed 1976.

## Wyniki — nowe seedy (najważniejsze, bez dopasowania)

| Wariant | Średnia | Najsłabsza | Zdominowane | Złe duety | Skrajne | 2+ starych |
|---|---|---|---|---|---|---|
| Obecne AI | 86.16 | 78.92 | 12.5 | 0.33 | 3.42 | 0.58 |
| H + rdzeń 1 | 85.78 | 78.83 | 6.6 | 0.08 | 1.50 | 0.67 |
| H + rdzeń 1 + jeden stary | 85.76 | 79.34 | 6.1 | 0.08 | 1.75 | **0.00** |
| H + rdzeń 1.5 | 85.73 | **80.91** | 6.4 | 0.17 | 1.75 | 1.00 |

## Wyniki — pierwsze seedy

| Wariant | Średnia | Najsłabsza | Zdominowane | Złe duety | Skrajne | 2+ starych |
|---|---|---|---|---|---|---|
| Obecne AI | 86.15 | 79.89 | 11.5 | 0.25 | 4.50 | 0.92 |
| H + rdzeń 1 | 86.12 | 80.69 | 6.6 | 0.08 | 1.92 | 0.75 |
| H + rdzeń 1 + jeden stary | 86.09 | 79.97 | 7.1 | 0.17 | 1.83 | 0.00 |
| H + rdzeń 1.5 | 86.05 | 80.35 | 6.8 | 0.33 | 1.50 | 0.50 |

H = `AI_REAL2=1 AI_REAL2_UPTO=2 AI_DOM_GUARD2=1` (realistyczny planer w 2 pierwszych rundach + bezpiecznik „wolny lepszy na tej pozycji”).
Rdzeń = `AI_CORE_BAL` (kara, gdy top-4 ma średnio za słabą obronę lub rzut). Jeden stary = `AI_OLD1`.

## Wnioski

- Realizm poprawiony wyraźnie i powtarzalnie: o połowę mniej głupich picków (DeAndre zamiast Goberta itp.), 2× mniej drużyn bez obrony/rzutu, prawie zero duetów bez rzutu.
- Koszt: średnia ocena drużyn AI niższa o ok. 0.2–0.4 pkt (na nowych seedach −0.4 ± 0.2). Najsłabsza drużyna bez zmian lub lepsza.
- Odrzucone: kotwica, kara za „pewnie zniknie”, przewidywanie picków rywali (gorsze o 1–5 pkt najsłabszej drużyny), sam bezpiecznik bez hybrydy.
- Warunek wdrożenia „wyraźnie lepszy we wszystkim” nie jest spełniony (średnia minimalnie spada), więc nic nie poszło na main.

## Rekomendacja

Wdrożyć **H + rdzeń 1 + jeden stary** (`AI_REAL2=1 AI_REAL2_UPTO=2 AI_DOM_GUARD2=1 AI_CORE_BAL=1 AI_OLD1=1`) jako domyślne,
jeśli akceptujesz ~0.3 pkt niższej średniej w zamian za realne składy. Wszystkie przełączniki są już w kodzie (domyślnie wyłączone);
wdrożenie = włączenie ich + aktualizacja pinów testów regresji (wymaga Twojej zgody).
Czas picku AI bez istotnej zmiany (~170–220 s na cały draft w trybie pomiaru).
