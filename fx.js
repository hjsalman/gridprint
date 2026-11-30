// Shared motion: scroll reveal, pointer light and tilt on glass, scroll progress, counting numbers.
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hover = matchMedia('(hover: hover)').matches;

  const GLASS = '.card, .fig, .step, .tiles>div, .ev, .use, .next a, .panel, .table-wrap, .chart, .verdict, .report-bar, .stats>div, .samples button, .q, .tier, .product, .trace-card';
  const TILT = '.card, .step, .tiles>div, .ev, .use, .next a, .samples button, .q, .tier, .product';
  for (const e of document.querySelectorAll(GLASS)) e.classList.add('glow');
  if (still) return;

  // reveal on scroll, staggered within each group
  const SEL = 'section h2, section .sub, section .kicker, ' + GLASS;
  const count = (el) => {
    const m = el.textContent.trim().match(/^(\d[\d,]*)(.*)$/s);
    if (!m) return;
    const end = +m[1].replace(/,/g, ''), rest = m[2], comma = m[1].includes(',');
    if (!(end > 0) || end > 1e9) return;
    const t0 = performance.now(), dur = 1100;
    const fmt = (v) => (comma ? v.toLocaleString('en-GB') : String(v)) + rest;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = fmt(Math.round(end * e));
      if (k < 1) requestAnimationFrame(step); else el.textContent = fmt(end);
    };
    requestAnimationFrame(step);
  };
  if ('IntersectionObserver' in window) {
    const els = [...document.querySelectorAll(SEL)].filter(e => !e.closest('#result'));
    const io = new IntersectionObserver((entries) => {
      for (const x of entries) if (x.isIntersecting) {
        x.target.classList.add('in'); io.unobserve(x.target);
        for (const b of x.target.querySelectorAll(':scope .tiles b, :scope > b, .ev-nums b')) count(b);
      }
    }, { rootMargin: '0px 0px -6% 0px' });
    for (const e of els) {
      const sibs = e.parentElement ? [...e.parentElement.children] : [];
      e.style.setProperty('--d', `${Math.min(sibs.indexOf(e), 5) * 80}ms`);
      e.classList.add('rv'); io.observe(e);
    }
  }

  // scroll progress line
  const bar = document.createElement('div'); bar.id = 'progress'; document.body.append(bar);
  let ticking = false;
  const upd = () => { ticking = false; const h = document.documentElement.scrollHeight - innerHeight; bar.style.setProperty('--p', h > 0 ? (scrollY / h).toFixed(4) : 0); };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(upd); } }, { passive: true }); upd();

  if (!hover) return;
  // light that follows the pointer, and a gentle 3D tilt on smaller cards
  addEventListener('pointermove', (ev) => {
    const el = ev.target.closest && ev.target.closest('.glow');
    if (!el) return;
    const r = el.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
    el.style.setProperty('--mx', `${x}px`); el.style.setProperty('--my', `${y}px`);
    if (el.matches(TILT) && (!el.classList.contains('rv') || el.classList.contains('in'))) {
      el.classList.add('tilt');
      el.style.setProperty('--ry', `${((x / r.width) - 0.5) * 7}deg`);
      el.style.setProperty('--rx', `${(0.5 - (y / r.height)) * 7}deg`);
    }
  }, { passive: true });
  addEventListener('pointerout', (ev) => {
    const el = ev.target.closest && ev.target.closest('.tilt');
    if (el && !el.contains(ev.relatedTarget)) { el.classList.remove('tilt'); el.style.removeProperty('--rx'); el.style.removeProperty('--ry'); }
  }, { passive: true });
})();
