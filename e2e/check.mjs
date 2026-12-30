/**
 * What the automatic player (play.mjs) looks for on every screen, run inside the page. Returns findings
 * as { kind, where, what }. A finding counts only when a second look, after everything has landed, sees
 * it too, so things in flight (cards, slides) don't.
 */
export function lookAtScreen(landed = false) {
  // the second look leaves out what is still in the air: on a slow computer a hand of six takes longer to turn over than anybody waits
  const moving = landed ? document.getAnimations().filter((m) => m.playState === 'running' && m.effect?.getComputedTiming().iterations !== Infinity).map((m) => m.effect.target).filter(Boolean) : [];
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const out = [];
  const name = (e) => {
    const own = (x) => x.tagName.toLowerCase() + (typeof x.className === 'string' && x.className.trim() ? '.' + x.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
    const up = e.parentElement && e.parentElement !== document.body ? own(e.parentElement) + ' > ' : '';
    return up + own(e);
  };
  const add = (kind, e, what) => !moving.some((m) => m.contains(e)) && out.push({ kind, where: name(e), what: String(what).replace(/\s+/g, ' ').trim().slice(0, 80) });
  const seen = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const quiet = (e) => !!e.closest('[aria-hidden="true"], .sr, .sr-only, .visually-hidden');
  const styles = new Map();
  const css = (e) => styles.get(e) ?? styles.set(e, getComputedStyle(e)).get(e);

  if (document.documentElement.scrollWidth > vw + 1) add('page wider than the screen', document.body, `${document.documentElement.scrollWidth} > ${vw}`);
  if (!document.getElementById('root')?.innerText.trim()) add('empty page', document.body, '');
  if (document.querySelector('.crash')) add('crash screen', document.body, document.querySelector('.crash').innerText);

  const texts = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const text = n.data.trim();
    const e = n.parentElement;
    if (!text || !e || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(e.tagName) || !seen(e)) continue;
    if (/\bNaN\b|\bundefined\b|\[object |\bnull\b|\bInfinity\b/.test(text)) add('broken text', e, text);
    if (quiet(e) || text.length < 2) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    let scrolls = false;
    let hidden = false;
    for (let a = e; a && a !== document.documentElement; a = a.parentElement) {
      const s = css(a);
      const b = a.getBoundingClientRect();
      const sideways = s.overflowX !== 'visible';
      if (/auto|scroll/.test(s.overflowX) && a.scrollWidth > a.clientWidth + 1) { scrolls = true; break; }
      if (/auto|scroll/.test(s.overflowY) && a.scrollHeight > a.clientHeight + 1) { if (r.bottom > b.bottom || r.top < b.top) { scrolls = true; break; } }
      if (a === document.body) break;
      if (sideways && (s.textOverflow === 'ellipsis' || s.webkitLineClamp !== 'none')) {
        // an ellipsis is a choice; losing more than half of the words is not
        const shown = s.webkitLineClamp !== 'none' ? (b.bottom - r.top) / r.height : (b.right - r.left) / r.width;
        if (shown < 0.5) add('text cut to less than half', e, text);
        hidden = true;
        break;
      }
      if (sideways && b.width > 0 && (r.right > b.right + 2 || r.left < b.left - 2)) { hidden = true; if (r.left < b.right - 4 && r.right > b.left + 4) add('cut text', e, text); break; }
      if (/hidden|clip/.test(s.overflowY) && (r.bottom > b.bottom + r.height * 0.3 || r.top < b.top - r.height * 0.3)) { hidden = true; if (r.top < b.bottom - 4 && r.bottom > b.top + 4) add('cut text', e, text); break; }
      if (s.position === 'fixed') break;
    }
    if (!scrolls && !hidden && (r.right > vw + 2 || r.left < -2)) add('text off the screen', e, text);
    let shown = !hidden;
    for (let a = e.parentElement; shown && a && a !== document.body; a = a.parentElement) {
      if (css(a).overflowX === 'visible' && css(a).overflowY === 'visible') continue;
      const b = a.getBoundingClientRect();
      shown = r.left >= b.left - 2 && r.right <= b.right + 2 && r.top >= b.top - 2 && r.bottom <= b.bottom + 2;
    }
    if (shown) {
      // the letters themselves, not the line they stand in: the headline font's lines are far taller
      const size = parseFloat(css(e).fontSize) * (e.offsetHeight ? e.getBoundingClientRect().height / e.offsetHeight : 1); // a scaled-down preview
      for (const l of range.getClientRects()) {
        const lead = Math.max(0, (l.height - size * 0.72) / 2);
        texts.push({ e, text, r: { left: l.left, right: l.right, top: l.top + lead, bottom: l.bottom - lead, height: l.height - lead * 2 } });
      }
    }
  }

  // words of two different elements on top of each other, or two table cells with no gap between them
  const pinned = new Map();
  const layer = (e) => {
    if (!pinned.has(e)) {
      let a = e;
      while (a && a !== document.body && !/fixed|sticky/.test(css(a).position)) a = a.parentElement;
      pinned.set(e, a);
    }
    return pinned.get(e);
  };
  texts.sort((a, b) => a.r.top - b.r.top);
  for (let i = 0; i < texts.length; i++) {
    const a = texts[i];
    for (let j = i + 1; j < texts.length && texts[j].r.top < a.r.bottom; j++) {
      const b = texts[j];
      if (a.e === b.e || a.e.contains(b.e) || b.e.contains(a.e) || layer(a.e) !== layer(b.e)) continue;
      const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      const low = Math.min(a.r.height, b.r.height);
      if (w > 3 && h > low * 0.45) add('text over text', a.e, `${a.text.slice(0, 30)} / ${b.text.slice(0, 30)}`);
      else if (w > -2 && w <= 3 && h > low * 0.6 && a.e.closest('td, th') && a.e.closest('tr') === b.e.closest('tr') && a.e.closest('td, th') !== b.e.closest('td, th')) add('words run together', a.e, `${a.text.slice(0, 30)} / ${b.text.slice(0, 30)}`);
    }
  }

  for (const i of document.images) {
    if (i.complete && !i.naturalWidth && i.getAttribute('src') && seen(i)) add('missing picture', i, i.currentSrc || i.src);
  }

  const dialog = [...document.querySelectorAll('[role="dialog"], [aria-modal="true"]')].filter(seen).pop();
  const page = document.scrollingElement;
  for (const e of document.querySelectorAll('button:not(:disabled), a[href], [role="button"]')) {
    if (!seen(e) || quiet(e) || css(e).pointerEvents === 'none' || (dialog && !dialog.contains(e))) continue;
    const r = e.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) continue;
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    if (x < 0 || y < 0 || x > vw || y > vh) continue;
    let inside = true;
    for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
      if (css(a).overflowX === 'visible' && css(a).overflowY === 'visible') continue;
      const b = a.getBoundingClientRect();
      if (x < b.left || x > b.right || y < b.top || y > b.bottom) { inside = false; break; }
    }
    if (!inside) continue;
    const top = document.elementFromPoint(x, y);
    if (!top || e.contains(top) || top.contains(e)) continue;
    // a bar pinned over the page covers whatever is under it now; it counts only if scrolling can't free the button
    const c = top.getBoundingClientRect();
    const down = page.scrollHeight - vh - page.scrollTop;
    if (r.bottom - c.top <= down || c.bottom - r.top <= page.scrollTop) continue;
    let box = e.parentElement;
    while (box && !(/auto|scroll/.test(css(box).overflowY) && box.scrollHeight > box.clientHeight + 1)) box = box.parentElement;
    if (box && box !== document.body && box !== document.documentElement) {
      if (r.bottom - c.top <= box.scrollHeight - box.clientHeight - box.scrollTop || c.bottom - r.top <= box.scrollTop) continue;
    }
    add('covered button', e, `"${(e.getAttribute('aria-label') || e.textContent).trim().slice(0, 30)}" under ${name(top)}`);
  }

  // the end of the page, scrolled all the way down, still under the phone's fixed bar (2026-12-29: the space for it was never there)
  const bar = dialog ? null : [...document.querySelectorAll('.nt main > *')].find((e) => css(e).position === 'fixed' && seen(e) && e.getBoundingClientRect().bottom > vh - 20 && e.getBoundingClientRect().height < vh / 2);
  if (bar) {
    const top = bar.getBoundingClientRect().top, down = page.scrollHeight - vh - page.scrollTop;
    const under = texts.filter((t) => !layer(t.e) || layer(t.e) === document.body).find((t) => t.r.bottom - down > top + 3);
    if (under) add('last line under the bar', under.e, under.text);
  }
  return out;
}
