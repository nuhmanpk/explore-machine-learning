// Shrink Ray page. Logic lives in ops-quant-core.js (QuantCore).
(function () {
  const Q = window.QuantCore, $ = (id) => document.getElementById(id);
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const MW = 300, MH = 300, HW = 640, HH = 170, PW = 300, PH = 200, RES = 50, STEPS = 600;
  const mf = ML.setupCanvas($("mapF"), MW, MH).ctx, mq = ML.setupCanvas($("mapQ"), MW, MH).ctx;
  const hc = ML.setupCanvas($("hist"), HW, HH).ctx, pc = ML.setupCanvas($("pareto"), PW, PH).ctx;
  const S = { seed: 3, net: null, data: null, steps: 0, cfg: { bits: 32, perChannel: false, symmetric: true, act: false }, qatNets: {}, tried: {}, layer: 1, row: 0, hits: {}, ev: null, facc: 0 };
  const HINT = { 32: "Full size: every wire is a long decimal number.", 16: "65,535 marks on the ruler. Still super precise.", 8: "255 marks. The favourite size for phones and web pages.", 4: "15 marks (16 for fits-min-to-max). Getting chunky.", 3: "Only 7 marks (or 8).", 2: "Just 3 marks: minus, zero, plus (or 4 marks)." };
  const pct = (v) => (v * 100).toFixed(1) + "%";
  const key = (c) => `${c.bits}|${c.perChannel ? "c" : "t"}|${c.symmetric ? "s" : "a"}|${c.act ? 1 : 0}`;
  const label = (c) => c.bits >= 32 ? "32-bit" : `${c.bits}-bit ${c.perChannel ? "row" : "layer"}${c.symmetric ? "" : " asym"}${c.act ? " +act" : ""}`;

  function hexRgb(c) { c = (c || "").trim(); if (c.startsWith("#")) { if (c.length === 4) c = "#" + c[1] + c[1] + c[2] + c[2] + c[3] + c[3]; return [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); } const m = c.match(/\d+/g); return m ? m.slice(0, 3).map(Number) : [128, 128, 128]; }

  function newBrain() {
    S.seed = S.net ? 1 + Math.floor(Math.random() * 9999) : 3;
    S.data = Q.makeData(S.seed); S.net = Q.buildNet(S.seed + 2); S.steps = 0; S.qatNets = {}; S.tried = {};
    $("qat").disabled = true; trainLoop();
  }
  function trainLoop() {
    const per = reduce ? 60 : 15;
    Q.train(S.net, S.data.train, per, 0.02); S.steps += per;
    $("steps").textContent = S.steps;
    if (S.steps % 30 === 0 || S.steps >= STEPS) { S.facc = Q.accuracy(S.net, S.data.test); drawMap(mf, S.net, 0); }
    if (S.steps < STEPS) { requestAnimationFrame(trainLoop); return; }
    $("qat").disabled = false;
    ML.say(`Trained! The full-size brain gets <b>${pct(S.facc)}</b> of new dots right and weighs <b>${Q.sizeBytes(S.net, { bits: 32 })} bytes</b>. Now pick fewer <b>bits per wire</b> on the right and watch it shrink.`);
    update();
  }
  function current() { const k = key(S.cfg); return S.qatNets[k] || S.net; }
  function update(fromQat) {
    if (!S.net || S.steps < STEPS) return;
    const net = current(), ev = Q.evaluate(net, S.cfg, S.data.test); S.ev = ev;
    const k = key(S.cfg) + (S.qatNets[key(S.cfg)] ? "|qat" : "");
    S.tried[k] = { bytes: ev.bytes, acc: ev.acc, qat: !!S.qatNets[key(S.cfg)], label: label(S.cfg), bits: S.cfg.bits };
    const fb = Q.sizeBytes(S.net, { bits: 32 });
    $("s-size").innerHTML = ev.bytes + " <small>B</small>"; $("s-x").textContent = (fb / ev.bytes).toFixed(1) + "×";
    $("s-acc").textContent = pct(ev.acc); $("s-acc").style.color = ev.acc < S.facc - 0.05 ? "var(--bad)" : "";
    $("s-facc").textContent = pct(S.facc);
    $("s-us").innerHTML = Math.round(ev.chip.us) + " <small>µs</small>"; $("s-mem").innerHTML = ev.chip.memory + " <small>B</small>";
    $("mapQ-title").textContent = `Shrunk brain: ${label(S.cfg)}${S.qatNets[key(S.cfg)] ? " + QAT" : ""}`;
    $("bits-hint").textContent = HINT[S.cfg.bits];
    $("qat").disabled = S.cfg.bits >= 16;
    drawMap(mq, ev.qn, ev.qn.act); drawHist(); drawPareto(); checks(fromQat);
  }

  function drawMap(c, net, actBits) {
    const a = hexRgb(ML.cssVar("--accent")), b = hexRgb(ML.cssVar("--warn")), cell = MW / RES;
    for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) {
      const x = (i + 0.5) / RES * 2 - 1, y = 1 - (j + 0.5) / RES * 2, p = Q.predict(net, x, y, actBits), col = p > 0.5 ? b : a, al = 0.12 + 0.35 * Math.abs(p - 0.5) * 2;
      c.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${al})`; c.fillRect(i * cell, j * cell, cell + 0.5, cell + 0.5);
    }
    const bad = ML.cssVar("--bad"), ink = ML.cssVar("--ink");
    for (const P of S.data.test.slice(0, 300)) {
      const px = (P.x + 1) / 2 * MW, py = (1 - (P.y + 1) / 2) * MH, wrong = (Q.predict(net, P.x, P.y, actBits) > 0.5 ? 1 : 0) !== P.c;
      c.beginPath(); c.arc(px, py, wrong ? 4 : 2.6, 0, 7); c.fillStyle = `rgb(${(P.c ? b : a).join(",")})`; c.fill();
      c.lineWidth = wrong ? 2 : 0.8; c.strokeStyle = wrong ? bad : ink; c.stroke();
    }
  }
  function drawHist() {
    const c = hc, L = S.net && current().W[S.layer]; c.clearRect(0, 0, HW, HH); if (!L) return;
    const qt = S.ev.qn.qts[S.layer], w = L.w, rows = L.rows, cols = L.cols, row = S.row % rows;
    let mx = 0; for (const v of w) mx = Math.max(mx, Math.abs(v)); mx *= 1.08;
    const NB = 80, bins = new Array(NB).fill(0), rb = new Array(NB).fill(0), X = (v) => 20 + (v + mx) / (2 * mx) * (HW - 40), B = HH - 22;
    w.forEach((v, i) => { const k = Math.min(NB - 1, Math.floor((v + mx) / (2 * mx) * NB)); bins[k]++; if (S.cfg.perChannel && Math.floor(i / cols) === row) rb[k]++; });
    const top = Math.max(...bins), bw = (HW - 40) / NB, muted = ML.cssVar("--muted"), acc = ML.cssVar("--accent"), warn = ML.cssVar("--warn");
    for (let k = 0; k < NB; k++) { const h = bins[k] / top * (B - 14); c.fillStyle = muted; c.globalAlpha = S.cfg.perChannel ? 0.3 : 0.6; c.fillRect(20 + k * bw, B - h, bw - 1, h); c.globalAlpha = 1; if (rb[k]) { const h2 = rb[k] / top * (B - 14); c.fillStyle = acc; c.fillRect(20 + k * bw, B - h2, bw - 1, h2); } }
    const lv = Q.levels(qt, row);
    c.strokeStyle = warn; c.lineWidth = lv.length > 40 ? 0.6 : 2;
    if (lv.length <= 300) lv.forEach((v) => { if (Math.abs(v) <= mx) { c.beginPath(); c.moveTo(X(v), 8); c.lineTo(X(v), B); c.stroke(); } });
    c.strokeStyle = ML.cssVar("--line"); c.beginPath(); c.moveTo(20, B); c.lineTo(HW - 20, B); c.stroke();
    c.fillStyle = muted; c.font = "700 11px Nunito, sans-serif"; c.textAlign = "center";
    [-mx, 0, mx].forEach((v) => c.fillText(v.toFixed(2), X(v), HH - 6));
    $("row").style.display = S.cfg.perChannel && S.cfg.bits < 32 ? "" : "none";
    $("hist-cap").textContent = S.cfg.bits >= 32 ? "Grey bars: how many wires have each strength. Pick fewer bits to see the ruler marks." :
      S.cfg.perChannel ? `Orange lines: the marks of row ${row + 1}'s own ruler. Its wires are coloured. Every wire snaps to its nearest mark.` :
      `Orange lines: the ${lv.length} marks of the one ruler for this whole layer. Every wire snaps to its nearest mark.`;
  }
  function drawPareto() {
    const c = pc; c.clearRect(0, 0, PW, PH);
    const L = 38, R = PW - 10, T = 10, B = PH - 30, lx0 = Math.log(250), lx1 = Math.log(3200);
    const X = (b) => L + (Math.log(b) - lx0) / (lx1 - lx0) * (R - L), Y = (a) => B - Math.max(0, a - 0.3) / 0.7 * (B - T);
    const muted = ML.cssVar("--muted"), line = ML.cssVar("--line");
    c.font = "700 10px Nunito, sans-serif"; c.fillStyle = muted; c.textAlign = "right";
    [0.4, 0.7, 1].forEach((a) => { c.fillText(Math.round(a * 100) + "%", L - 4, Y(a) + 3); c.strokeStyle = line; c.beginPath(); c.moveTo(L, Y(a)); c.lineTo(R, Y(a)); c.stroke(); });
    c.textAlign = "center"; [300, 1000, 3000].forEach((b) => c.fillText(b >= 1000 ? b / 1000 + " KB" : b + " B", X(b), B + 13));
    c.fillText("size (smaller is left) →", (L + R) / 2, PH - 3);
    c.strokeStyle = ML.cssVar("--bad"); c.setLineDash([3, 3]); c.beginPath(); c.moveTo(X(1024), T); c.lineTo(X(1024), B); c.stroke(); c.setLineDash([]);
    const pts = Object.values(S.tried).sort((a, b) => a.bytes - b.bytes), front = []; let best = -1;
    pts.forEach((p) => { if (p.acc > best) { front.push(p); best = p.acc; } });
    c.strokeStyle = ML.cssVar("--warn"); c.lineWidth = 2; c.beginPath(); front.forEach((p, i) => (i ? c.lineTo(X(p.bytes), Y(p.acc)) : c.moveTo(X(p.bytes), Y(p.acc)))); c.stroke();
    const cur = key(S.cfg);
    pts.forEach((p) => { c.beginPath(); c.arc(X(p.bytes), Y(p.acc), 4.5, 0, 7); c.fillStyle = p.qat ? ML.cssVar("--good") : ML.cssVar("--accent"); c.fill(); });
    if (S.ev) { c.beginPath(); c.arc(X(S.ev.bytes), Y(S.ev.acc), 8, 0, 7); c.strokeStyle = ML.cssVar("--ink"); c.lineWidth = 2; c.stroke(); }
    void cur;
  }

  const hit = (k, msg) => { if (S.hits[k]) return; S.hits[k] = 1; $("c-" + k).classList.add("done"); ML.toast(`${ML.icon("check")} Challenge done!`); ML.say(`<b>Challenge done!</b> ${msg}`); if (Object.keys(S.hits).length === 4) ML.confetti(50); };
  function checks(fromQat) {
    const ev = S.ev, c = S.cfg;
    if (ev.bytes < 1024 && ev.acc >= 0.9) hit("kb", `${ev.bytes} bytes and ${pct(ev.acc)} accurate. It started at ${Q.sizeBytes(S.net, { bits: 32 })} bytes!`);
    if (c.bits === 2 && !c.perChannel && ev.acc < S.facc - 0.15) hit("break", `At 2 bits the brain drops to ${pct(ev.acc)}. Only 3 marks on the ruler isn't enough to draw a spiral.`);
    if (fromQat && c.bits === 3 && !c.perChannel && c.symmetric) {
      const before = Q.evaluate(S.net, c, S.data.test).acc;
      if (ev.acc - before >= 0.03) hit("qat", `QAT took 3-bit from ${pct(before)} to ${pct(ev.acc)}. The brain learned to put its wires on the marks.`);
    }
    if (c.bits < 32) {
      const t = Q.evaluate(S.net, Object.assign({}, c, { perChannel: false }), S.data.test).acc, ch = Q.evaluate(S.net, Object.assign({}, c, { perChannel: true }), S.data.test).acc;
      if (c.perChannel && ch - t >= 0.03) hit("chan", `At ${c.bits} bits: one ruler per row ${pct(ch)}, one per layer ${pct(t)}. Small rows get their own fine ruler.`);
    }
  }

  function seg(id, attr, apply) {
    $(id).addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b || b.disabled) return; $(id).querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); apply(b.dataset[attr]); update(); });
  }
  seg("bits", "b", (v) => { S.cfg.bits = +v; const ev = S.net && S.steps >= STEPS ? 1 : 0; if (ev) setTimeout(() => S.ev && ML.say(`${label(S.cfg)}: <b>${S.ev.bytes} bytes</b>, <b>${pct(S.ev.acc)}</b> accurate (full size ${pct(S.facc)}). ${HINT[S.cfg.bits]}`), 0); });
  seg("gran", "g", (v) => { S.cfg.perChannel = v === "c"; S.row = 0; });
  seg("sym", "s", (v) => { S.cfg.symmetric = v === "1"; });
  seg("layer", "l", (v) => { S.layer = +v; S.row = 0; });
  $("act").addEventListener("change", () => { S.cfg.act = $("act").checked; update(); });
  $("row").addEventListener("click", () => { S.row++; drawHist(); });
  $("qat").addEventListener("click", () => {
    if (S.cfg.bits >= 16) return;
    $("qat").disabled = true; $("qat").innerHTML = `${ML.icon("clock")} Practising…`;
    setTimeout(() => {
      const before = Q.evaluate(S.net, S.cfg, S.data.test).acc;
      S.qatNets[key(S.cfg)] = Q.qat(S.net, S.data.train, S.cfg);
      $("qat").innerHTML = `${ML.icon("wrench")} Practise while shrunk (QAT)`;
      update(true);
      ML.say(`QAT done: ${label(S.cfg)} went from <b>${pct(before)}</b> to <b>${pct(S.ev.acc)}</b>, same size. The rounding stayed; the brain moved its wires to survive it.`);
    }, 30);
  });
  $("retrain").addEventListener("click", () => { if (S.steps < STEPS) return; ML.say("A new spiral and a fresh brain. Training…"); newBrain(); });
  const redraw = () => { if (S.net) { drawMap(mf, S.net, 0); update(); } };
  new MutationObserver(redraw).observe(document.body, { attributes: true, attributeFilter: ["data-theme", "class"] });
  newBrain();
})();
