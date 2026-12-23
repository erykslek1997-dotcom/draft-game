// Wklej w konsolę przeglądarki (F12 → Console) na stronie https://www.basketball-reference.com (musisz być na tej domenie).
// Pobiera głosowanie do All-Defensive Teams z każdej strony nagród (awards_YYYY.html) za lata 1990-2025 i zapisuje jeden plik
// all_defense_votes.csv do Pobranych. Strona ma limit ok. 20 zapytań na minutę — skrypt czeka 4 s między stronami (~2,5 min).
// Gdy tabela nie zostanie znaleziona, konsola wypisze listę tabel z tej strony — prześlij ją.
(async () => {
  const from = 1990, to = 2025;
  const rows = [];
  let header = null;
  const csvCell = (v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  for (let year = from; year <= to; year++) {
    const season = `${year - 1}-${String(year).slice(-2)}`;
    try {
      const r = await fetch(`/awards/awards_${year}.html`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const html = (await r.text()).replace(/<!--/g, '').replace(/-->/g, '');
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const tables = [...doc.querySelectorAll('table[id]')];
      const def = tables.filter((t) => /def/i.test(t.id) && /all/i.test(t.id));
      if (!def.length) { console.warn(`${year}: brak tabeli All-Defense; tabele: ${tables.map((t) => t.id).join(', ')}`); }
      for (const t of def) {
        const cols = [...t.querySelectorAll('thead tr:last-child th')].map((th) => th.getAttribute('data-stat') || th.textContent.trim());
        if (!header) header = ['season', 'source_table', ...cols];
        for (const tr of t.querySelectorAll('tbody tr')) {
          if (tr.classList.contains('thead')) continue;
          const cells = [...tr.querySelectorAll('th, td')].map((c) => c.textContent.trim());
          if (!cells.some(Boolean)) continue;
          rows.push([season, t.id, ...cells]);
        }
      }
      console.log(`${year}: ${def.length} tabel(e), razem ${rows.length} wierszy`);
    } catch (e) {
      console.error(`${year}: ${e}`);
    }
    await new Promise((res) => setTimeout(res, 4000));
  }
  const csv = [header ?? ['season'], ...rows].map((r) => r.map((v) => csvCell(String(v))).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = 'all_defense_votes.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  console.log('Gotowe — all_defense_votes.csv jest w Pobranych.');
})();
