"""
Pobiera głosowanie do All-Defensive Teams z Basketball-Reference (strony nagród awards_YYYY.html)
i zapisuje je do jednego pliku CSV: wszyscy gracze, którzy dostali głosy, nie tylko wybrani.

Uruchomienie (na własnym komputerze):
    pip install requests pandas lxml
    python scripts/fetch_all_defense_votes.py --from 1990 --to 2025 --out all_defense_votes.csv

Sezon w BBRef nazywa się rokiem końca sezonu (2023 = 2022-23). Strona ma limit ok. 20 zapytań na minutę,
więc skrypt czeka 4 s między stronami (36 sezonów ~ 2,5 min). Gotowy plik wrzuć do rozmowy.

Kolumny wyjścia: season (np. 2022-23), player, team, first_team_votes, second_team_votes, points, plus
wszystkie kolumny, jakie BBRef poda w tabeli (np. Share). Punkty: 2 za głos do pierwszej piątki, 1 do drugiej.
"""
import argparse
import io
import re
import sys
import time

import pandas as pd
import requests

HEADERS = {"User-Agent": "Mozilla/5.0 (draft-game research script)"}


def tables_on(html: str) -> list[tuple[str, str]]:
    """Every <table> on the page with its id, including the ones BBRef hides inside HTML comments."""
    html = html.replace("<!--", "").replace("-->", "")
    return [(m.group(1), m.group(0)) for m in re.finditer(r'<table[^>]*id="([^"]+)"[^>]*>.*?</table>', html, flags=re.S)]


def season_label(year: int) -> str:
    return f"{year - 1}-{str(year)[-2:]}"


def votes_for(year: int) -> pd.DataFrame | None:
    url = f"https://www.basketball-reference.com/awards/awards_{year}.html"
    r = requests.get(url, headers=HEADERS, timeout=30)
    if r.status_code != 200:
        print(f"{year}: HTTP {r.status_code}", file=sys.stderr)
        return None
    # The All-Defense voting table (`leading_all_defense` and similar ids, depending on the year).
    candidates = [(tid, t) for tid, t in tables_on(r.text) if "def" in tid.lower() and "all" in tid.lower()]
    if not candidates:
        print(f"{year}: no All-Defense voting table (ids: {[t for t, _ in tables_on(r.text)]})", file=sys.stderr)
        return None
    frames = []
    for tid, table_html in candidates:
        df = pd.read_html(io.StringIO(table_html))[0]
        if isinstance(df.columns, pd.MultiIndex):
            df.columns = [c[-1] for c in df.columns]
        df["source_table"] = tid
        frames.append(df)
    df = pd.concat(frames, ignore_index=True)
    df = df[df.get("Player", pd.Series(dtype=str)).astype(str) != "Player"]  # repeated header rows
    df.insert(0, "season", season_label(year))
    return df


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--from", dest="start", type=int, default=1990)
    ap.add_argument("--to", dest="end", type=int, default=2025)
    ap.add_argument("--out", default="all_defense_votes.csv")
    args = ap.parse_args()
    out = []
    for year in range(args.start, args.end + 1):
        df = votes_for(year)
        if df is not None:
            out.append(df)
            print(f"{year}: {len(df)} rows")
        time.sleep(4)
    if not out:
        sys.exit("nothing downloaded")
    pd.concat(out, ignore_index=True).to_csv(args.out, index=False)
    print(f"saved {args.out}")


if __name__ == "__main__":
    main()
