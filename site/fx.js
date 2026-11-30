// Shared motion: scroll reveal with a gentle stagger, and a soft light that follows the pointer on glass.
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SEL = 'section h2, section .sub, section .kicker, .card, .fig, .step, .tiles>div, .ev, .use, .next a, .panel, .table-wrap, .chart, .q, .tier, .product, .trace-card';
  if (!still && 'IntersectionObserver' in window) {
    const els = [...document.querySelectorAll(SEL)].filter(e => !e.closest('#result'));
    const io = new IntersectionObserver((entries) => {
      for (const x of entries) if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); }
    }, { rootMargin: '0px 0px -6% 0px' });
    for (const e of els) {
      const sibs = e.parentElement ? [...e.parentElement.children] : [];
      e.style.setProperty('--d', `${Math.min(sibs.indexOf(e), 5) * 70}ms`);
      e.classList.add('rv'); io.observe(e);
    }
  }
  const GLASS = '.card, .fig, .step, .tiles>div, .ev, .use, .next a, .panel, .table-wrap, .chart, .verdict, .report-bar, .stats>div, .samples button, .q, .tier, .product, .trace-card';
  for (const e of document.querySelectorAll(GLASS)) e.classList.add('glow');
  if (!still && matchMedia('(hover: hover)').matches) {
    addEventListener('pointermove', (ev) => {
      const el = ev.target.closest && ev.target.closest('.glow');
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${ev.clientX - r.left}px`);
      el.style.setProperty('--my', `${ev.clientY - r.top}px`);
    }, { passive: true });
  }
})();
