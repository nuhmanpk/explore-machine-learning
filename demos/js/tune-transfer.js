// New Tricks page. Logic lives in tune-transfer-core.js (TransferCore) and tune-net.js.
(function () {
  const C = window.TransferCore, U = window.TuneUI, $ = (id) => document.getElementById(id);
  const MAXSTEPS = 200, SW_NS = [5, 10, 20, 30, 40, 50];
  const SW = 640, SH = 120, EW = 640, EH = 96, CW = 640, CH = 220, PW = 220, VW = 72, SWW = 640, SWH = 200;
  const srcC = ML.setupCanvas($("src"), SW, SH).ctx, exC = ML.setupCanvas($("ex"), EW, EH).ctx, chC = ML.setupCanvas($("chart"), CW, CH).ctx;
  const padC = ML.setupCanvas($("pad"), PW, PW).ctx, seenC = ML.setupCanvas($("seen"), VW, VW).ctx, swC = ML.setupCanvas($("sw"), SWW, SWH).ctx;
  const S = { pre: null, preT: null, race: null, n: 12, seed: 1, running: false, hist: [], cur: [0, 0, 0], hits: {}, sweep: null, sweeping: false, ready: false, drawn: false, armed: false };
  let K = U.colors();
  const LC = () => [K.orange, K.blue, K.acc];

  // ---------- glyph thumbnails ----------
  function glyph(c, img, x, y, size, ink) {
    const p = size / C.G, rgb = K.rgb(ink || K.ink), bg = K.rgb(K.bg);
    for (let j = 0; j < C.G; j++) for (let i = 0; i < C.G; i++) {
      const v = img[j * C.G + i];
      c.fillStyle = `rgb(${bg.map((b, q) => Math.round(b + (rgb[q] - b) * v)).join(",")})`;
      c.fillRect(x + i * p, y + j * p, Math.ceil(p), Math.ceil(p));
    }
  }
  const srcSamples = C.makeSet(C.SOURCE, 24, 4242);
  function drawSource() {
    const c = srcC; c.clearRect(0, 0, SW, SH);
    const n = 12, gap = 6, size = Math.min(46, (SW - gap * (n + 1)) / n);
    c.font = "800 10px Nunito, sans-serif"; c.textAlign = "center"; c.fillStyle = K.muted;
    for (let k = 0; k < 12; k++) {
      const x = gap + k * (size + gap);
      glyph(c, srcSamples.imgs[k], x, 6, size); glyph(c, srcSamples.imgs[k + 12], x, 10 + size, size);
      c.fillStyle = K.muted; c.fillText(C.SOURCE[k], x + size / 2, SH - 4);
    }
  }
  function drawExamples() {
    const c = exC, tr = S.race.train; c.clearRect(0, 0, EW, EH);
    const n = tr.n, perRow = n <= 25 ? n : Math.ceil(n / 2), rows = Math.ceil(n / perRow), gap = 4;
    const size = Math.min(40, (EW - gap * (perRow + 1)) / perRow, (EH - gap * (rows + 1)) / rows);
    for (let k = 0; k < n; k++) {
      const col = k % perRow, row = Math.floor(k / perRow);
      glyph(c, tr.imgs[k], gap + col * (size + gap), gap + row * (size + gap) + (EH - rows * (size + gap) - gap) / 2, size);
    }
    $("excap").innerHTML = `The <b>${n}</b> examples every learner studies (about ${Math.max(1, Math.round(n / 4))} of each letter). That is all they get!`;
  }

  // ---------- pretraining ----------
  function startPretrain() {
    S.preT = C.pretrainer(1);
    const chunk = () => {
      const left = C.PRETRAIN_STEPS - S.preT.step;
      S.preT.run(Math.min(left, U.reduce ? left : 30));
      const f = S.preT.step / C.PRETRAIN_STEPS;
      $("prebar").style.width = Math.round(f * 100) + "%";
      $("preinfo").textContent = `studied ${Math.min(4000, S.preT.step * 32).toLocaleString()} drawings`;
      if (S.preT.step < C.PRETRAIN_STEPS) return requestAnimationFrame(chunk);
      const acc = S.preT.acc(); S.pre = S.preT.net;
      $("preinfo").textContent = `done: ${pct(acc)} right on new shapes`;
      ["run", "restart", "newex", "sweep"].forEach((id) => ($(id).disabled = false));
      S.ready = true; restart();
      ML.say(`Shape school done! Robo gets <b>${pct(acc)}</b> of brand-new shapes right. Now the real test: new letters with only <b>${S.n}</b> examples. Press <b>Race</b>!`);
    };
    requestAnimationFrame(chunk);
  }

  // ---------- race ----------
  function restart() {
    if (!S.pre) return;
    S.race = C.makeRace(S.pre, S.n, S.seed); S.hist = []; record(); drawExamples(); draw(); predictDrawing();
  }
  function record() { S.cur = C.raceAcc(S.race); S.hist.push([S.race.step, ...S.cur]); }
  function trainSome(k) {
    for (let i = 0; i < k && S.race.step < MAXSTEPS; i++) { C.stepRace(S.race, 1); if (S.race.step % 2 === 0) record(); }
    if (S.race.step >= MAXSTEPS && S.running) { setRun(false); finishMsg(); }
  }
  function finishMsg() {
    const [a, b, f] = S.cur, best = Math.max(b, f);
    ML.say(best - a >= 0.1 ? `Race over! With only <b>${S.n}</b> examples, the old brain wins by <b>${Math.round((best - a) * 100)}</b> points. Try more examples, or press <b>Try every amount</b>.`
      : `Race over! With <b>${S.n}</b> examples the from-scratch brain is close behind. Lots of examples means old practice matters less.`);
  }
  const pct = (v) => Math.round(v * 100) + "%";
  function drawChart() {
    const cols = LC(), H = S.hist;
    U.lineChart(chC, CW, CH, {
      xmax: MAXSTEPS, xlabel: "practice steps", ymin: 0, ymax: 1, xticks: [0, 50, 100, 150, 200],
      marks: [{ x: 0, label: "", color: K.line }],
      series: [0, 1, 2].map((k) => ({ pts: H.map((h) => [h[0], h[k + 1]]), color: cols[k] })).concat([{ pts: [[0, 0.25], [MAXSTEPS, 0.25]], color: K.muted, w: 1, dash: [3, 4], alpha: 0.7 }]),
    }, K);
    chC.fillStyle = K.muted; chC.font = "700 10px Nunito, sans-serif"; chC.textAlign = "right"; chC.fillText("wild guessing (25%)", CW - 12, CH - 26 - 0.25 * (CH - 36) - 4);
  }
  function drawSweep() {
    const cols = LC(), sw = S.sweep || [];
    const o = U.lineChart(swC, SWW, SWH, {
      xmin: 0, xmax: 52, xlabel: "letter examples", ymin: 0.25, ymax: 1, yticks: [0.25, 0.5, 0.75, 1], xticks: SW_NS,
      marks: [{ x: S.n, label: "you: " + S.n, color: K.acc }],
      series: [0, 1, 2].map((k) => ({ pts: sw.map((p) => [p.n, p.acc[k]]), color: cols[k], dots: true })),
    }, K);
    if (!sw.length) { swC.fillStyle = K.muted; swC.font = "800 13px Nunito, sans-serif"; swC.textAlign = "center"; swC.fillText(S.sweeping ? "Racing…" : "Press “Try every amount”", SWW / 2, o.Y(0.62)); }
  }
  function draw() {
    if (!S.race) return;
    drawChart(); drawSweep();
    $("steps").textContent = "step " + S.race.step;
    S.cur.forEach((a, i) => ($("a" + i).textContent = pct(a)));
    check();
  }

  // ---------- sweep ----------
  function runSweep() {
    if (S.sweeping) return;
    S.sweeping = true; S.sweep = []; $("sweep").disabled = true; drawSweep();
    ML.say("Racing all three learners with 5, 10, 20, 30, 40 and 50 examples. Watch the dots appear!");
    let i = 0;
    const next = () => {
      const n = SW_NS[i];
      S.sweep.push({ n, acc: C.sweepPoint(S.pre, n, 150, [1, 2]) }); drawSweep(); i++;
      $("swcap").innerHTML = `Raced with ${S.sweep.map((p) => p.n).join(", ")} examples…`;
      if (i < SW_NS.length) return setTimeout(next, U.reduce ? 0 : 60);
      S.sweeping = false; $("sweep").disabled = false;
      const f = S.sweep[0], l = S.sweep[S.sweep.length - 1], g0 = Math.max(f.acc[1], f.acc[2]) - f.acc[0], g1 = Math.max(l.acc[1], l.acc[2]) - l.acc[0];
      $("swcap").innerHTML = `Old-brain lead over "from scratch": <b>${Math.round(g0 * 100)}</b> points with 5 examples, <b>${Math.round(g1 * 100)}</b> points with 50.`;
      ML.say(`See it? With 5 examples the old brain is <b>${Math.round(g0 * 100)}</b> points ahead. With 50 it is only <b>${Math.round(g1 * 100)}</b>. Old practice helps most when examples are few.`);
      if (g1 < g0) hit("sweep", "The fewer the examples, the more the old practice helps.");
    };
    setTimeout(next, 30);
  }

  // ---------- drawing pad ----------
  const INK = 60; let ink = new Float64Array(INK * INK), drawing = false, last = null;
  function paintPad() {
    padC.clearRect(0, 0, PW, PW); const p = PW / INK, rgb = K.rgb(K.ink);
    for (let j = 0; j < INK; j++) for (let i = 0; i < INK; i++) { const v = ink[j * INK + i]; if (v > 0.02) { padC.fillStyle = `rgba(${rgb.join(",")},${Math.min(1, v)})`; padC.fillRect(i * p, j * p, Math.ceil(p), Math.ceil(p)); } }
    if (!S.drawn) { padC.fillStyle = K.muted; padC.font = "800 14px Nunito, sans-serif"; padC.textAlign = "center"; padC.fillText("draw here", PW / 2, PW / 2); }
  }
  function dab(x, y) {
    const R = 3.2;
    for (let j = Math.floor(y - R); j <= Math.ceil(y + R); j++) for (let i = Math.floor(x - R); i <= Math.ceil(x + R); i++) {
      if (i < 0 || j < 0 || i >= INK || j >= INK) continue;
      const d = Math.hypot(i + 0.5 - x, j + 0.5 - y), v = Math.max(0, Math.min(1, R - d + 0.5));
      ink[j * INK + i] = Math.max(ink[j * INK + i], v);
    }
  }
  function stroke(p) {
    const x = (p.x / PW) * INK, y = (p.y / PW) * INK;
    if (last) { const n = Math.ceil(Math.hypot(x - last[0], y - last[1]) / 0.7); for (let k = 1; k <= n; k++) dab(last[0] + ((x - last[0]) * k) / n, last[1] + ((y - last[1]) * k) / n); }
    else dab(x, y);
    last = [x, y];
  }
  const pad = $("pad");
  pad.addEventListener("pointerdown", (e) => { drawing = true; S.drawn = true; last = null; pad.setPointerCapture(e.pointerId); stroke(ML.canvasPoint(pad, e, PW, PW)); paintPad(); });
  pad.addEventListener("pointermove", (e) => { if (!drawing) return; stroke(ML.canvasPoint(pad, e, PW, PW)); paintPad(); });
  const end = () => { if (!drawing) return; drawing = false; last = null; predictDrawing(); };
  pad.addEventListener("pointerup", end); pad.addEventListener("pointercancel", end);
  $("clear").addEventListener("click", () => { ink = new Float64Array(INK * INK); S.drawn = false; paintPad(); predictDrawing(); });
  const NAMES = ["From scratch", "Frozen + new head", "Gentle fine-tune"];
  function predictDrawing() {
    seenC.clearRect(0, 0, VW, VW);
    if (!S.drawn || !S.race) { $("guess").innerHTML = `<p class="cap" style="margin:0">${S.race ? "Each learner's guess shows up here." : "Wait for shape school to finish…"}</p>`; return; }
    const img = C.fromDrawing(ink, INK, INK); glyph(seenC, img, 0, 0, VW);
    const P = C.predictAll(S.race, img), cols = LC();
    $("guess").innerHTML = P.map((p, i) => {
      let b = 0; for (let k = 1; k < p.length; k++) if (p[k] > p[b]) b = k;
      return `<div class="g"><span class="who" style="color:${cols[i]}">${NAMES[i]}</span><span><b class="big">${C.TARGET[b]}</b> <span class="mono">${pct(p[b])}</span></span><span class="bar"><i style="width:${Math.round(p[b] * 100)}%;background:${cols[i]}"></i></span></div>`;
    }).join("");
    const pf = P[2], bf = pf.indexOf(Math.max(...pf));
    if (pf[bf] >= 0.7 && S.race.step >= 20) hit("draw", `The gentle fine-tune brain is ${pct(pf[bf])} sure your drawing is a ${C.TARGET[bf]}.`);
    else if (S.race.step < 20) ML.say("Those guesses come from brains that have barely practised. Press <b>Race</b> first, then draw again!");
  }

  // ---------- challenges ----------
  const TRY = {
    head: "Try this: press <b>Try every amount</b> to see the whole picture.",
    sweep: "Try this: set the examples to <b>40 or more</b> and race again. Who catches up?",
    catch: "Try this: draw a big letter on the pad. Which learner reads it best?",
    draw: "Try this: drop to <b>5 examples</b> and draw again. Is from scratch still confused?",
  };
  function hit(k, msg) {
    if (S.hits[k]) return; S.hits[k] = 1; $("c-" + k).classList.add("done"); ML.toast(msg);
    const all = Object.keys(S.hits).length === 4;
    ML.say(`<b>Challenge done!</b> ${msg} ${all ? "You finished every challenge!" : TRY[k]}`);
    if (all) ML.confetti(50);
  }
  function check() {
    if (!S.armed) return;
    const [a, b, f] = S.cur;
    if (S.n <= 10 && Math.max(b, f) - a >= 0.15) hit("head", `With only ${S.n} examples, the old brain is ${Math.round((Math.max(b, f) - a) * 100)} points ahead.`);
    if (S.n >= 40 && S.race.step >= 150 && f - a <= 0.12) hit("catch", `With ${S.n} examples, from scratch got within ${Math.max(0, Math.round((f - a) * 100))} points.`);
  }

  // ---------- loop + controls ----------
  function setRun(on) { S.running = on; const b = $("run"); b.setAttribute("aria-pressed", on); b.innerHTML = ML.icon(on ? "pause" : "play") + (on ? " Pause" : " Race"); }
  let frame = 0;
  function loop() {
    frame++;
    if (S.running) { trainSome(U.reduce ? 4 : 2); if (frame % 2 === 0 || !S.running) draw(); }
    requestAnimationFrame(loop);
  }
  $("run").addEventListener("click", () => { S.armed = true; if (S.race.step >= MAXSTEPS) restart(); setRun(!S.running); if (S.running) ML.say(`Go! Three learners, the same <b>${S.n}</b> examples. Orange starts with a random brain, blue and purple start with Robo's shape-school brain.`); });
  $("restart").addEventListener("click", () => { restart(); ML.say("All three learners start again from the beginning."); });
  $("newex").addEventListener("click", () => { S.seed = 1 + Math.floor(Math.random() * 9000); restart(); ML.say("A fresh set of examples. Same test. Press <b>Race</b>!"); });
  $("sweep").addEventListener("click", () => { S.armed = true; runSweep(); });
  ML.bindRange("#n", (v) => String(v), (v) => {
    S.n = v; if (!S.ready) return; setRun(false); restart();
    ML.say(v <= 8 ? `Only <b>${v}</b> examples, that is about ${Math.max(1, Math.round(v / 4))} per letter. Can a random brain learn from that?` : v >= 40 ? `<b>${v}</b> examples: about ${Math.round(v / 4)} per letter. Does the old brain still matter?` : `<b>${v}</b> examples. Press <b>Race</b>.`);
  });
  U.idleNudge(() => {
    if (!S.ready) return "";
    if (!S.race.step) return "Psst! Press <b>Race</b> and watch the three lines climb.";
    if (!S.hits.sweep) return "Press <b>Try every amount</b> to race with 5 to 50 examples in one go.";
    if (!S.drawn) return "Draw a big <b>T, L, X or V</b> on the pad. Robo tells you what it sees.";
    if (!S.hits.catch) return "Slide the examples up to <b>40 or more</b>, then race. Does from scratch catch up?";
    return "";
  });
  U.onTheme(() => { K = U.colors(); drawSource(); paintPad(); if (S.race) { drawExamples(); draw(); predictDrawing(); } else drawSweep(); });
  drawSource(); paintPad(); drawSweep();
  startPretrain();
  requestAnimationFrame(loop);
})();
