# Do zrobienia przy komputerze

Lista rzeczy, które może zrobić tylko właściciel. Najnowszy stan zawsze w tym pliku.

## 1. Baza danych (Supabase)
- [ ] Otwórz `supabase/schema.sql` z gałęzi `main`, skopiuj **cały** plik.
- [ ] Supabase → SQL Editor → wklej → Run. Plik można uruchamiać wiele razy, istniejące dane zostają.
- Wystarczy raz, na samym końcu: plik zawiera wszystkie zmiany naraz.
- Co to włączy: drabinkę lig i tabelę tygodnia, punkty liczone na serwerze, pełne pokoje All-Time.
- Po wgraniu dodatków do The Collection: także zapis kolekcji na koncie. Bez tego karty zostają w przeglądarce gracza i nic się nie psuje.
- Po wgraniu ligi ze znajomymi: także ligi. Bez tego gra po prostu ich nie pokazuje.
- [ ] Supabase → Authentication → Sign In / Providers → włącz „Allow anonymous sign-ins”. Potrzebują tego goście w lidze i w pokojach online.

## 2. Kopie bazy (GitHub)
- [ ] Settings → Secrets and variables → Actions → New repository secret, nazwa `BACKUP_PASSPHRASE`, hasło 20+ znaków. Hasło zapisz u siebie, nigdy na czacie.

## 3. Po wklejeniu
- [ ] Daj znać: sprawdzimy drabinkę, tabelę tygodnia i pokoje online na prawdziwym serwerze.
