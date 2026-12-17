# Pantheon Hardwood — brief wizualny (wzór prompta)

> Uzupełnij pola `[...]`. Pomiń, co nie ma znaczenia — puste pole = „decyduj sam”.
> Gdzie są opcje, zostaw wybraną, resztę skreśl. Wklej całość do nowej sesji
> (najlepiej na środowisku **draft-game**, bo ono ma dostęp do Wikimedia Commons).

---

## 0. Kontekst dla Claude (nie zmieniaj)

Pracujemy nad grą **Pantheon Hardwood** — roguelike koszykarski w folderze `pantheon/`
(gałąź `claude/game-ui-ux-analysis-p9x9ga`). Gracz losuje piątkę, wymienia zawodników
i gra serie do 4 zwycięstw z 5 prawdziwymi mistrzami NBA; jedna przegrana seria kończy run.
Silnik (ocena siły, symulacja) działa i **nie zmieniamy rozgrywki ani balansu** —
ta praca dotyczy tylko wyglądu, animacji, dźwięku i struktury kodu UI.
Bot balansu: `node pantheon/bot.cjs` (wynik ma zostać ~27–31%).
Stan projektu: `docs/STAN-PROJEKTU.md`, plan: `docs/roguelike-plan.md`,
makiety kierunków: https://claude.ai/artifact/EswQfBfGSCpZ1g1YGTj6xq.
Zasady: odpowiadaj po polsku, commit i push po każdej zmianie, nie pushuj na main.

---

## 1. Cel i poziom

- Jak ma się czuć gra w jednym zdaniu: `[np. „jak transmisja finałów NBA w antycznej świątyni”]`
- Gry, które lubię wizualnie (i co w nich): `[np. Balatro — soczystość; Slay the Spire — mapa; ...]`
- Czego **nie** chcę (np. kopii Balatro, emoji, „AI-gradientów”): `[...]`
- Na jakim poziomie mamy skończyć: `[ładna gra przeglądarkowa / „demo na Steam” / ...]`
- Główne urządzenie: `[telefon pionowo / komputer / oba po równo]`
- Dla kogo: `[ja / znajomi / publicznie]`

## 2. Kierunek stylu

- Wybrany kierunek z makiet: `[A · Waza / B · Arena / C · Marmur / połączenie: ...]`
- Co biorę z każdego:
  - z A: `[...]`
  - z B: `[...]`
  - z C: `[...]`
- Piksele: `[zostają wszędzie / tylko w twarzach / znikają całkiem]`
- Jasny czy ciemny: `[ciemny / jasny / oba z przełącznikiem]`
- Ile Grecji vs ile koszykówki (0–10, 0 = sama Grecja): `[ ]`

## 3. Kolory i typografia

- Kolory, które muszą zostać (paleta Pantheon: Night #1C1420, Gold #F2C14E, Terracotta #C0603A, Marble #E8DCC4, ...): `[...]`
- Kolory do wyrzucenia: `[...]`
- Znaczenie kolorów (propozycja — popraw): złoto = legenda/nagroda, zielony = plus, czerwony/terakota = minus/rywal, pomarańcz = piłka/TAL. `[ok / zmiany: ...]`
- Fonty: `[zostaw Press Start 2P + VT323 / jak w makiecie A (Cinzel) / B (Oswald) / C (Cormorant) / inne: ...]`
- Liczby (TAL, siła, wynik): `[font mono / jak tytuły / ...]`

## 4. Zawodnicy — twarze i karty

- Twarze: `[pikselart ze zdjęć Wikimedia / zdjęcia w filtrze (np. sepia, waza) / sylwetki / inicjały]`
- Rozmiar pikselartu twarzy: `[np. 24×32 / 32×40 / decyduj]`
- Paleta twarzy: `[naturalne kolory / 4–6 kolorów palety gry / monochrom]`
- Gracze bez zdjęcia: `[sylwetka / inicjały / ...]`
- Podpis licencji (CC-BY-SA wymaga): `[ekran „Autorzy” / dymek na karcie / ...]`
- Co ma być na karcie (zaznacz): `[twarz] [nazwisko] [pozycja] [sezon] [TAL] [atak/obrona/rzut] [inne: ...]`
- Co tylko po kliknięciu/najechaniu: `[...]`
- Rzadkość (ramki): `[zostaw brąz/srebro/złoto/marmur / inne progi: ... / bez rzadkości]`
- Legendy (TAL 90+) mają się wyróżniać jak: `[połysk / laur / złota ramka / ...]`

## 5. Ekrany — co i jak ma wyglądać

Dla każdego ekranu: co musi być widać od razu, co jest za dużo, uwagi.

1. **Ekran startowy / tytuł** (nie ma go jeszcze): `[chcę / nie chcę]` — `[co na nim: logo, waza, „Nowa wędrówka”, laury, odblokowania, ...]`
2. **Loteria draftu**: `[uwagi: ...]`
3. **Wybór zawodnika (1 z 3)**: `[uwagi: ...]`
4. **Menu przedmeczowe**: `[uwagi: ...]`
5. **Liczenie siły**: `[zostaje / krótsze / do wyrzucenia]` — `[uwagi: ...]`
6. **Mecz / tablica wyników**: `[uwagi: ...]`
7. **Wynik serii + mapa**: `[uwagi: ...]`
8. **Koniec runu (wygrana / przegrana)**: `[uwagi: ...]`
9. Brakujące ekrany, które chcę: `[np. „Autorzy”, „Jak grać”, kolekcja zawodników, statystyki runów, ...]`

## 6. Animacje i ruch

- Ogólnie: `[dużo soczystości / umiarkowanie / minimum]`
- Przejścia między ekranami: `[przesunięcie / zanikanie / kurtyna / decyduj]`
- Mecz: `[szybki (2–3 s) / pełny z kwartami / do wyboru w ustawieniach]`
- Coś, co ma być „wow” (jedno): `[np. wygrana z bossem, odkrycie legendy w loterii, ...]`
- Szanuj „ogranicz ruch” w systemie: `[tak / nie]`

## 7. Dźwięk

- `[chcę / nie chcę / później]`
- Jakie: `[kozłowanie, swish, buzzer, tłum, moneta przy laurach, muzyka w tle: ...]`
- Domyślnie: `[włączony / wyciszony z przyciskiem]`

## 8. Teksty i język

- Język: `[polski / angielski / oba]`
- Ton: `[poważny / z humorem / epicki-grecki]`
- Nazwy, które chcę zmienić (np. „Ofiara bogom”, „Laury”, „Wędrówka”): `[...]`

## 9. Technika

- Przebudowa z jednego pliku HTML na projekt z komponentami: `[tak / nie / decyduj]`
- Gdzie ma działać: `[plik HTML do otwarcia / link do udostępnienia (artifact) / GitHub Pages / ...]`
- Zapis postępu (laury): `[tylko przeglądarka / ...]`
- Limit wielkości / szybkość ładowania: `[...]`

## 10. Kolejność i sposób pracy

- Priorytety (ponumeruj): `[ ] twarze  [ ] karty  [ ] ekrany  [ ] animacje  [ ] dźwięk  [ ] przebudowa kodu  [ ] ekran tytułowy`
- Jak chcę akceptować: `[makieta przed kodem dla każdego ekranu / pokaż na koniec etapu / rób sam, pokaż na końcu]`
- Ile mojej uwagi: `[mało — decyduj sam / średnio / chcę wybierać detale]`
- Czego mi nie pokazywać (np. szczegóły techniczne): `[...]`
- Termin / ile sesji: `[...]`

## 11. Wolne uwagi

`[wszystko inne: co cię drażni teraz, inspiracje, linki, zrzuty ekranu]`
