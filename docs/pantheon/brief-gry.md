# Pantheon Hardwood — brief gry (wygląd + mechaniki, wzór prompta)

> Uzupełnij pola `[...]`. Pomiń, co nie ma znaczenia — puste pole = „decyduj sam”.
> Gdzie są opcje, zostaw wybraną, resztę skreśl. Wklej całość do nowej sesji
> (najlepiej na środowisku **draft-game**, bo ono ma dostęp do Wikimedia Commons).

---

## 0. Kontekst dla Claude (nie zmieniaj)

Pracujemy nad grą **Pantheon Hardwood** — roguelike koszykarski w folderze `pantheon/`
(gałąź `claude/game-ui-ux-analysis-p9x9ga`). Gracz losuje piątkę, wymienia zawodników
i gra serie do 4 zwycięstw z 5 prawdziwymi mistrzami NBA; jedna przegrana seria kończy run.
Silnik (ocena siły, symulacja) działa. Zmiany rozgrywki robimy **tylko te opisane w części 12–17**;
każdą sprawdzaj botem balansu `node pantheon/bot.cjs` (obecnie ~27–31% wygranych runów) i podawaj wynik przed/po.
Wygląd, animacje, dźwięk i kod UI — części 1–11.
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

- Priorytety (ponumeruj): `[ ] twarze  [ ] karty  [ ] ekrany  [ ] animacje  [ ] dźwięk  [ ] przebudowa kodu  [ ] ekran tytułowy  [ ] mechaniki (cz. II)`
- Jak chcę akceptować: `[makieta przed kodem dla każdego ekranu / pokaż na koniec etapu / rób sam, pokaż na końcu]`
- Ile mojej uwagi: `[mało — decyduj sam / średnio / chcę wybierać detale]`
- Czego mi nie pokazywać (np. szczegóły techniczne): `[...]`
- Termin / ile sesji: `[...]`

# CZĘŚĆ II — MECHANIKI

> Obecny stan w skrócie: loteria startowa (5 + 2 ławka, 1 przelosowanie) → co rundę wybór 1 z 3
> (zawodnicy rosnącego poziomu albo karta trenera) → seria do 4 wygranych z mistrzem →
> zdarzenia (kontuzja, rookie, konflikt) → 5 rund, ostatnia z legendą (boss).
> Siła = talent + atak + obrona + rzut − kara za 2 kreatorów − kara za grę poza pozycją + ławka + karty.
> Meta: laury za wygrane serie odblokowują: wybór gwiazdy, wyrocznię, tryb Olimp.

## 12. Ogólne wrażenie z gry

- Co jest teraz fajne (zostaw): `[...]`
- Co jest nudne / irytujące: `[...]`
- Docelowa długość runu: `[np. 5 min / 15 min / 30 min]`
- Docelowa trudność (ile runów na 10 wygrywa przeciętny gracz): `[ ]`
- Ile decyzji na rundę: `[mniej / tyle samo / więcej]`

## 13. Budowanie składu

- Loteria na starcie: `[zostaje / zmiana: ...]` — przelosowania: `[0 / 1 / więcej / za laury]`
- Wybór co rundę: `[1 z 3 / więcej opcji / sklep z walutą / draft z puli]`
- Ławka: `[2 / 3 / większa / bez ławki]` — jak wpływa na mecz: `[...]`
- Limit rzutów (FGA 76) / pozycje / kara za 2 kreatorów: `[zostaw / zmień: ...]`
- Wymiana zawodnika: `[za darmo / kosztuje / limit wymian]`
- Sezony zawodników (jeden gracz w różnych latach): `[zostaw / ...]`
- Chemia (prawdziwi koledzy z drużyny, ta sama epoka, ten sam trener): `[chcę / nie / pomysł: ...]`
- Rozwój zawodników w trakcie runu (forma, doświadczenie, starzenie): `[...]`

## 14. Rywale i mecze

- Lista mistrzów (21 teraz): `[więcej / konkretne drużyny: ...]`
- Bossowie (legendy): `[zostaw / cechy specjalne, np. „Bulls ’96: obrona +3 przeciw kreatorom”]`
- Zapowiedź intencji rywala przed serią: `[chcę / nie]`
- Mapa: `[liniowa jak teraz / rozwidlenia (trudniejszy rywal = lepsza nagroda) / ...]`
- Format serii: `[do 4 / do 3 / pojedynczy mecz / mieszane]`
- Wpływ gracza w trakcie serii (zmiana taktyki, timeout, zmiana piątki między meczami): `[chcę / nie / pomysł: ...]`
- Losowość: `[mniej / tyle samo / więcej]`

## 15. Karty, zdarzenia, przedmioty

- Karty trenerów (teraz: atak, obrona, weteran, chemia, wyrocznia): `[zostaw / nowe pomysły: ...]`
- Zdarzenia między rundami (kontuzja, rookie, konflikt): `[zostaw / nowe: ...]`
- Waluta (np. drachmy) i sklep: `[chcę / nie]`
- Synergie / „buildy” (np. drużyna trójek, drużyna obrony): `[chcę / pomysły: ...]`

## 16. Meta-progresja

- Laury i odblokowania: `[zostaw / nowe odblokowania: ...]`
- Kolekcja zawodników / album: `[chcę / nie]`
- Poziomy trudności (np. Olimp+1, +2…): `[chcę / nie]`
- Wyzwania dzienne (ta sama loteria dla wszystkich): `[chcę / nie]`
- Statystyki i historia runów: `[chcę / nie]`

## 17. Tryby i inne

- Tryby gry poza głównym: `[np. tylko legendy, jedna epoka, „bez gwiazd” ...]`
- Granie ze znajomymi (ranking, porównanie wyników): `[chcę / nie / później]`
- Powrót do pomysłów z All-time Draft (Primeball): `[nic / coś konkretnego: ...]`

## 18. Wolne uwagi

`[wszystko inne: co cię drażni teraz, inspiracje, linki, zrzuty ekranu]`
