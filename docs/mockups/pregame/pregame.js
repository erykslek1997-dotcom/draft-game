// Mockup helpers: the PRIME card as the app draws it (PrimeCard.tsx), and the variant switch.
const CARDS = {
  curry: { name: 'Stephen Curry', short: 'S. Curry', label: '2014-16', team: 'GSW', pos: 'PG', prime: 98, caps: '18.5', color: '#1D428A', rep: ['A+', 'C+', 'S', 'B', 'B-'], id: '201939' },
  magic: { name: 'Magic Johnson', short: 'Magic', label: '1988-90', team: 'LAL', pos: 'PG', prime: 95, caps: '14.6', color: '#552583', rep: ['A+', 'B', 'B', 'A', 'A'], id: '77142' },
  lowry: { name: 'Kyle Lowry', short: 'K. Lowry', label: '2016-18', team: 'TOR', pos: 'PG', prime: 87, caps: '13.5', color: '#CE1141', rep: ['B+', 'B', 'A+', 'B+', 'C'], id: '200768' },
  durant: { name: 'Kevin Durant', short: 'K. Durant', label: '2012-14', team: 'OKC', pos: 'PF', prime: 95, caps: '19.3', color: '#007AC1', rep: ['A+', 'C+', 'A+', 'D-', 'A-'], id: '201142' },
  duncan: { name: 'Tim Duncan', short: 'T. Duncan', label: '2001-03', team: 'SAS', pos: 'C', prime: 96, caps: '17.8', color: '#000000', rep: ['A+', 'S', 'F', 'C+', 'B+'], id: '1495' },
};
const KEYS = ['OFF', 'DEF', 'SHT', 'REB', 'PLY'];
const tone = (g) => (g[0] === 'S' || g[0] === 'A' ? 'hi' : g[0] === 'D' || g[0] === 'F' ? 'lo' : '');

function cardHtml(k) {
  const c = CARDS[k];
  return `<div class="card pcard${c.prime >= 95 ? ' gold' : ''}" style="--team:${c.color}">
  <div class="pc-lab"><div class="pc-lab-l"><span>${c.label} · ${c.team}<i> · ${c.pos}</i></span><b class="fit-name">${c.short}</b></div>
  <div class="pc-lab-r"><span>PRIME</span><b>${c.prime}</b></div></div>
  <div class="pc-win"><img alt="" src="heads/${c.id}.png"></div>
  <ul class="pc-rep">${c.rep.map((g, i) => `<li><b class="${tone(g)}">${g}</b><span>${KEYS[i]}</span></li>`).join('')}</ul>
  <div class="pc-bar"><b>${c.caps}</b><span>CAPS</span></div></div>`;
}

document.querySelectorAll('[data-card]').forEach((el) => (el.outerHTML = cardHtml(el.dataset.card)));

function setVariant(v) {
  document.querySelectorAll('[data-v]').forEach((el) => el.classList.toggle('on-v', el.dataset.v.split(' ').includes(v)));
  document.querySelectorAll('.mk .sw button').forEach((b) => b.classList.toggle('on', b.dataset.to === v));
  history.replaceState(null, '', `#${v}`);
}
document.querySelectorAll('.mk .sw button').forEach((b) => b.addEventListener('click', () => setVariant(b.dataset.to)));
setVariant(location.hash.slice(1) || document.querySelector('.mk .sw button').dataset.to);
