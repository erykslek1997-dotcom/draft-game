// Wklej w konsolę przeglądarki (F12 → Console) na stronie https://www.nba.com/stats (musisz być na nba.com).
// Pobiera matchupy (kto kogo krył) za sezony 2017-18 … 2024-25 i zapisuje jeden plik CSV na sezon do Pobranych.
// Jedno pobranie trwa do minuty; cały skrypt kilka minut. Postęp widać w konsoli.
(async () => {
  const seasons = ['2017-18', '2018-19', '2019-20', '2020-21', '2021-22', '2022-23', '2023-24', '2024-25'];
  const save = (name, text) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };
  const csvCell = (v) => (v === null || v === undefined ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  for (const season of seasons) {
    const url = `https://stats.nba.com/stats/leagueseasonmatchups?LeagueID=00&PerMode=Totals&Season=${season}&SeasonType=Regular%20Season`;
    let data = null;
    for (let attempt = 1; attempt <= 5 && !data; attempt++) {
      try {
        const r = await fetch(url, { headers: { 'x-nba-stats-origin': 'stats', 'x-nba-stats-token': 'true' } });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        data = await r.json();
      } catch (e) {
        console.warn(`${season}: próba ${attempt} nieudana (${e}); ponawiam za ${10 * attempt}s`);
        await new Promise((res) => setTimeout(res, 10000 * attempt));
      }
    }
    if (!data) { console.error(`${season}: nie udało się`); continue; }
    const rs = data.resultSets[0];
    const csv = [rs.headers.join(','), ...rs.rowSet.map((row) => row.map(csvCell).join(','))].join('\n');
    save(`matchups_${season}.csv`, csv);
    console.log(`${season}: ${rs.rowSet.length} wierszy zapisane`);
    await new Promise((res) => setTimeout(res, 3000));
  }
  console.log('Gotowe — pliki matchups_*.csv są w Pobranych.');
})();
