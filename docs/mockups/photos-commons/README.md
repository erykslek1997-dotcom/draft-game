# Zdjęcia z Wikimedia Commons (podgląd, 2026-12-23)

Kandydaci dla 33 graczy bez zdjęcia. Nic z tego nie jest podpięte do gry: `public/headshots/` i `headshotIds.json` są bez zmian do czasu akceptacji.

- `cutouts/`: wycięte zdjęcia, 320 × 234 (kadr jak w `public/headshots/`, 2× większy).
- `credits.json`: autor, licencja, źródło, zmiany i ocena (`good` / `ok`) każdego zdjęcia. `pick` 1 to pierwszy wybór.
- `harness/`: prawdziwe `PrimeCard` i `PrimeRow` z tymi zdjęciami oraz makieta „Photo credits”.
  Start: `npx vite --config docs/mockups/photos-commons/harness/vite.config.ts`, potem `harness/shoot.mjs <katalog>` lub `harness/shoot-credits.mjs <katalog>`.

Wynik: 10 dobrych, 12 średnich, 11 bez zdjęcia (Bobby Jones, Larry Nance, Alvan Adams, Ray Williams, Marques Johnson, George McGinnis, Walter Davis, Alvin Robertson, Clifford Robinson, Jack Sikma, Slick Watts). Pliki z „Unknown author” są odrzucone.

Tło usunięte modelem BiRefNet (general-lite, przez rembg). Twarzy nikt nie poprawiał.
