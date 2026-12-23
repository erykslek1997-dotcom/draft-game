# Zdjęcia z Wikimedia Commons (podgląd, 2026-12-23)

Kandydaci dla 33 graczy bez zdjęcia. Co weszło do gry: na dole.

- `cutouts/`: wycięte zdjęcia, 320 × 234 (kadr jak w `public/headshots/`, 2× większy).
- `credits.json`: autor, licencja, źródło, zmiany i ocena (`good` / `ok`) każdego zdjęcia. `pick` 1 to pierwszy wybór.
- `harness/`: prawdziwe `PrimeCard` i `PrimeRow` z tymi zdjęciami oraz makieta „Photo credits”.
  Start: `npx vite --config docs/mockups/photos-commons/harness/vite.config.ts`, potem `harness/shoot.mjs <katalog>` lub `harness/shoot-credits.mjs <katalog>`.

Wynik: 10 dobrych, 12 średnich, 11 bez zdjęcia (Bobby Jones, Larry Nance, Alvan Adams, Ray Williams, Marques Johnson, George McGinnis, Walter Davis, Alvin Robertson, Clifford Robinson, Jack Sikma, Slick Watts). Pliki z „Unknown author” są odrzucone.

Tło usunięte modelem BiRefNet (general-lite, przez rembg). Twarzy nikt nie poprawiał.

## Decyzja użytkownika (2026-12-23)

Zaakceptowane: Jason Kidd 1, Andrei Kirilenko 1, Rashard Lewis 2, Lamar Odom 2, Shane Battier 1. Te pięć jest w `public/headshots/` (160 × 117), a autorzy w `src/data/photoCredits.ts` i w Settings → Photo credits. Reszta zostaje z zaślepką.

Runda druga (74 kandydatów z czasów gry dla całej reszty puli), zaakceptowane 14: Antawn Jamison, Raja Bell, Damon Jones, Daniel Gibson, Neal Walk, Ronny Turiaf, Al Harrington, Daequan Cook, Darius Songaila, Devin Brown, Chris Quinn, Juan Dixon, Robert Traylor, Brian Scalabrine. Resztę (`brakujace.md`) szuka użytkownik.
