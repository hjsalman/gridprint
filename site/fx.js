// Shared motion: gentle fade-in on scroll and counting numbers.
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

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


})();
