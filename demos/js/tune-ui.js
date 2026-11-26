// Small drawing helpers shared by the Fine-tuning lesson pages (tune-*). Needs window.ML (common.js).
(function () {
  function hexRgb(c) {
    c = (c || "").trim();
    if (c.startsWith("#")) { if (c.length === 4) c = "#" + c[1] + c[1] + c[2] + c[2] + c[3] + c[3]; return [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); }
    const m = c.match(/\d+/g); return m ? m.slice(0, 3).map(Number) : [128, 128, 128];
  }
  // theme colours, re-read on theme change
  function colors() {
    const v = (n) => ML.cssVar(n);
    const K = { red: v("--bad"), blue: v("--sup"), green: v("--good"), orange: v("--rl"), warn: v("--warn"), acc: v("--accent"), bg: v("--canvas-bg"), ink: v("--ink"), muted: v("--muted"), line: v("--line"), card: v("--card"), teal: v("--unsup") };
    K.rgb = (c) => hexRgb(c);
    return K;
  }
  // Line chart. opts: {series:[{pts:[[x,y]...], color, w, alpha, dash}], xmin, xmax, ymin, ymax, xlabel, yfmt, yticks, marks:[{x, label, color}], dots}
  function lineChart(c, W, H, o, K) {
    const L = 36, R = 10, T = 10, B = 26, xmin = o.xmin || 0, xmax = o.xmax || 1, ymin = o.ymin || 0, ymax = o.ymax == null ? 1 : o.ymax;
    const X = (x) => L + ((x - xmin) / (xmax - xmin || 1)) * (W - L - R), Y = (y) => H - B - ((Math.max(ymin, Math.min(ymax, y)) - ymin) / (ymax - ymin || 1)) * (H - T - B);
    c.clearRect(0, 0, W, H);
    c.font = "700 10px Nunito, sans-serif"; c.fillStyle = K.muted; c.strokeStyle = K.line; c.lineWidth = 1; c.textAlign = "right";
    const yt = o.yticks || [0, 0.25, 0.5, 0.75, 1], fmt = o.yfmt || ((v) => Math.round(v * 100) + "%");
    for (const v of yt) { c.fillText(fmt(v), L - 4, Y(v) + 3); c.beginPath(); c.moveTo(L, Y(v)); c.lineTo(W - R, Y(v)); c.stroke(); }
    c.textAlign = "center"; if (o.xlabel) c.fillText(o.xlabel, (L + W - R) / 2, H - 6);
    if (o.xticks) for (const t of o.xticks) c.fillText(String(t), X(t), H - B + 12);
    for (const m of o.marks || []) {
      c.strokeStyle = m.color || K.muted; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(X(m.x), T); c.lineTo(X(m.x), H - B); c.stroke(); c.setLineDash([]);
      if (m.label) { c.fillStyle = m.color || K.muted; c.textAlign = m.align || "left"; c.fillText(m.label, X(m.x) + (m.align === "right" ? -4 : 4), T + 9); }
    }
    for (const s of o.series) {
      if (!s.pts.length) continue;
      c.strokeStyle = s.color; c.globalAlpha = s.alpha == null ? 1 : s.alpha; c.lineWidth = s.w || 2.5; c.setLineDash(s.dash || []);
      c.beginPath(); s.pts.forEach(([x, y], i) => (i ? c.lineTo(X(x), Y(y)) : c.moveTo(X(x), Y(y)))); c.stroke(); c.setLineDash([]);
      if (s.dots) { c.fillStyle = s.color; for (const [x, y] of s.pts) { c.beginPath(); c.arc(X(x), Y(y), 3.5, 0, 7); c.fill(); } }
      c.globalAlpha = 1;
    }
    return { X, Y };
  }
  // Diverging heatmap of an m×n matrix (blue = plus, orange = minus) in a box.
  function heatmap(c, M, m, n, x0, y0, w, h, K, scale) {
    const s = scale || Math.max(1e-9, ...Array.from(M, Math.abs)), P = K.rgb(K.blue), Nn = K.rgb(K.orange), Bg = K.rgb(K.bg);
    const cw = w / n, ch = h / m;
    for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) {
      const v = Math.max(-1, Math.min(1, M[i * n + j] / s)), col = v > 0 ? P : Nn, k = Math.pow(Math.abs(v), 0.75);
      c.fillStyle = `rgb(${Bg.map((b, q) => Math.round(b + (col[q] - b) * k)).join(",")})`;
      c.fillRect(x0 + j * cw, y0 + i * ch, Math.ceil(cw), Math.ceil(ch));
    }
    c.strokeStyle = K.line; c.lineWidth = 1; c.strokeRect(x0 + 0.5, y0 + 0.5, w - 1, h - 1);
  }
  // Probability bars into an element: rows [{label, p, color}]
  function bars(el, rows) {
    el.innerHTML = rows.map((r) => `<div class="row"><span>${r.label}</span><span class="bar"><i style="width:${Math.round(r.p * 100)}%;background:${r.color}"></i></span><span class="n">${Math.round(r.p * 100)}%</span></div>`).join("");
  }
  const reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  // re-run fn when the theme flips
  function onTheme(fn) {
    document.addEventListener("themechange", () => setTimeout(fn, 0));
    new MutationObserver(fn).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    window.addEventListener("load", fn);
  }
  // Robo nudges after `secs` idle seconds; pick() returns the html (or "")
  function idleNudge(pick, secs = 15) {
    let idle = 0; const poke = () => { idle = 0; };
    ["click", "input", "change", "keydown", "pointerdown"].forEach((ev) => document.querySelector("main").addEventListener(ev, poke));
    setInterval(() => { if (document.hidden) return; idle++; if (idle === secs) { const m = pick(); if (m) ML.say(m); } }, 1000);
  }
  window.TuneUI = { hexRgb, colors, lineChart, heatmap, bars, reduce, onTheme, idleNudge };
})();
