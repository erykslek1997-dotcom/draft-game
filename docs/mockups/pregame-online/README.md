# Pre-game w trybach online: gotowe, niewdrożone

Ta zmiana nie jest na stronie ani w kodzie gałęzi. Leży tu jako łatka (`pregame-online.patch`) i czeka na Twoją decyzję.

## Co robi

W poczekalni pokoju (Mini z znajomymi, All-Time online, Duel online), pod listą graczy, pokazuje to samo pre-game co tryby offline:
- cel,
- „How you build your five/ten”,
- „What's on a card”.

Różnice w pokoju:
- **Mini:** „Sixteen GMs: you, your friends and CPU GMs in the empty seats … 2 minutes a pick.”
- **All-Time:** „Your ten play one season with the whole room … A minute a pick.”
- **Duel:** „Beat Kuba” zamiast „Beat the CPU”, a po drugiej stronie stoi imię znajomego. Do tego zegar „45 seconds a pick”.

Pre-game w pokoju nie ma przycisków, bo draft startuje host. Stoi w poczekalni, a nie przed pierwszym pickiem, bo w pokoju zegar biegnie od startu hosta.

Podgląd: `poczekalnia-mini-alltime-duel.png`. Zrzuty pochodzą z trybów offline z podpiętym wariantem „room”, bo z tego środowiska nie da się połączyć z Supabase.

## Jak wdrożyć

```
git am docs/mockups/pregame-online/pregame-online.patch
```

Zmiana dotyczy tylko `src/components/MultiMini.tsx` i `src/night/ModeIntro.tsx`.
