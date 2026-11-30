// Shared motion: gentle fade-in on scroll and counting numbers.
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const GLASS = '.card, .fig, .step, .tiles>div, .ev, .use, .next a, .panel, .table-wrap, .chart, .verdict, .report-bar, .stats>div, .samples button, .q, .tier, .product, .trace-card';
  const TILT = '.card, .step, .tiles>div, .ev, .use, .next a, .samples button, .q, .tier, .product';
  for (const e of document.querySelectorAll(GLASS)) e.classList.add('glow');

  // live mains hum: a red 50 Hz-style wave that swells where the pointer is
  for (const cv of document.querySelectorAll('canvas.hum')) {
    const g = cv.getContext('2d');
    let w = 0, h = 0, px = -1e4, tx = -1e4, near = 0, tnear = 0, t = 0, run = false, looping = false;
    const size = () => { const d = Math.min(2, devicePixelRatio || 1); w = cv.clientWidth; h = cv.clientHeight; cv.width = w * d; cv.height = h * d; g.setTransform(d, 0, 0, d, 0, 0); };
    const draw = () => {
      g.clearRect(0, 0, w, h);
      const mid = h / 2, A = h * 0.16;
      g.strokeStyle = 'rgba(22,22,22,.14)'; g.setLineDash([3, 5]); g.lineWidth = 1;
      g.beginPath(); g.moveTo(0, mid); g.lineTo(w, mid); g.stroke(); g.setLineDash([]);
      const wob = 1 + 0.06 * Math.sin(t * 0.37) + 0.03 * Math.sin(t * 1.3);
      const yAt = (x, harm) => {
        const bump = 1 + 1.9 * near * Math.exp(-(((x - px) / 110) ** 2));
        const k = (x / w) * Math.PI * 2 * 7 * wob;
        return mid - A * bump * (harm ? 0.45 * Math.sin(2 * k - t * 2.4 + 1) : Math.sin(k - t * 1.6));
      };
      for (const [harm, col, lw] of [[1, 'rgba(22,22,22,.22)', 1.2], [0, '#d62828', 2]]) {
        g.beginPath();
        for (let x = 0; x <= w; x += 3) { const y = yAt(x, harm); x ? g.lineTo(x, y) : g.moveTo(x, y); }
        g.strokeStyle = col; g.lineWidth = lw; g.lineJoin = 'round'; g.stroke();
      }
      if (near > 0.02) { g.fillStyle = '#d62828'; g.beginPath(); g.arc(px, yAt(px, 0), 4 * near + 1, 0, 7); g.fill(); }
    };
    size(); addEventListener('resize', () => { size(); draw(); });
    if (still) { draw(); continue; }
    addEventListener('pointermove', (e) => {
      const r = cv.getBoundingClientRect(), inside = e.clientY > r.top - 120 && e.clientY < r.bottom + 120;
      tx = e.clientX - r.left; tnear = inside ? 1 : 0;
    }, { passive: true });
    new IntersectionObserver(([x]) => { run = x.isIntersecting; if (run && !looping) { looping = true; requestAnimationFrame(loop); } }).observe(cv);
    function loop() {
      if (!run) { looping = false; return; }
      t += 0.016; px += (tx - px) * 0.12; near += (tnear - near) * 0.08;
      if (px < -5e3) px = tx;
      draw(); requestAnimationFrame(loop);
    }
  }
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
