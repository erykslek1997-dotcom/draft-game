"""
Pobiera z NBA.com dane matchupów (kto kogo krył, ile posiadań, ile punktów i rzutów) dla sezonów
od 2017-18, z publicznego API stats.nba.com (endpoint `leagueseasonmatchups`). Z nich policzymy,
jak trudnych rywali krył każdy obrońca (trudność krycia), czego dziś gra nie widzi (np. Aaron Gordon).

Uruchomienie (na własnym komputerze):
    pip install requests pandas
    python scripts/fetch_nba_matchups.py --from 2017 --to 2024 --out-dir matchups

`--from 2017` oznacza sezon 2017-18. Jeden plik CSV na sezon: matchups/matchups_2017-18.csv itd.
NBA.com potrafi odpowiadać wolno albo przerywać połączenie — skrypt ponawia do 5 razy z przerwami.
Gotowe pliki spakuj (zip) i wrzuć do rozmowy.
"""
import argparse
import os
import sys
import time

import pandas as pd
import requests

URL = "https://stats.nba.com/stats/leagueseasonmatchups"
HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
    "Referer": "https://www.nba.com/",
    "Origin": "https://www.nba.com",
    "Accept": "application/json, text/plain, */*",
    "x-nba-stats-origin": "stats",
    "x-nba-stats-token": "true",
}


def season_label(start: int) -> str:
    return f"{start}-{str(start + 1)[-2:]}"


def fetch(season: str) -> pd.DataFrame:
    params = {"LeagueID": "00", "PerMode": "Totals", "Season": season, "SeasonType": "Regular Season"}
    for attempt in range(5):
        try:
            r = requests.get(URL, headers=HEADERS, params=params, timeout=120)
            r.raise_for_status()
            rs = r.json()["resultSets"][0]
            return pd.DataFrame(rs["rowSet"], columns=rs["headers"])
        except Exception as e:  # noqa: BLE001 — retry on anything (timeouts, resets, 5xx)
            wait = 10 * (attempt + 1)
            print(f"{season}: attempt {attempt + 1} failed ({e}); retrying in {wait}s", file=sys.stderr)
            time.sleep(wait)
    raise SystemExit(f"{season}: gave up")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--from", dest="start", type=int, default=2017)
    ap.add_argument("--to", dest="end", type=int, default=2024)
    ap.add_argument("--out-dir", default="matchups")
    args = ap.parse_args()
    os.makedirs(args.out_dir, exist_ok=True)
    for start in range(args.start, args.end + 1):
        season = season_label(start)
        df = fetch(season)
        path = os.path.join(args.out_dir, f"matchups_{season}.csv")
        df.to_csv(path, index=False)
        print(f"{season}: {len(df)} defender-vs-scorer rows -> {path}")
        time.sleep(3)


if __name__ == "__main__":
    main()
