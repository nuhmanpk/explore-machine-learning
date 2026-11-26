// Don't Forget! page. Logic lives in tune-forget-core.js (ForgetCore).
(function () {
  const C = window.ForgetCore, N = window.TuneNet, U = window.TuneUI, $ = (id) => document.getElementById(id);
  const STEPS_A = 400, MAXB = 500, EWCS = [0, 1, 3, 10, 30, 100], LRS = [0.001, 0.003, 0.01, 0.03];
  const MW = 460, MH = 460, CW = 640, CH = 210, G = 46;
  const mc = ML.setupCanvas($("map"), MW, MH).ctx, cc = ML.setupCanvas($("chart"), CW, CH).ctx;
  const world = C.makeWorld(1);
  const S = { LA: null, L: null, hist: [], prev: null, running: false, opts: { replay: 0, ewc: 0, freeze: false, lr: 0.01 }, hits: {}, phase: "A", armed: false, minA: 1 };
  let K = U.colors();
  const pct = (v) => Math.round(v * 100) + "%";

  // ---------- Job A first (animated) ----------
  S.LA = { net: N.mlp(C.SIZES, 1 * 7 + 3), st: null, r: N.rng(1 * 7 + 4), step: 0 }; S.LA.st = N.adamState(S.LA.net);
  function phaseA() {
    C.stepA(S.LA, world, U.reduce ? STEPS_A : 10);
    const a = C.accs(S.LA, world); S.hist.push([S.LA.step - STEPS_A, a.A, a.B]); S.cur = a; S.show = S.LA.net; draw();
    if (S.LA.step < STEPS_A) return requestAnimationFrame(phaseA);
    S.phase = "B"; S.histA = S.hist.slice(); ["run", "rewind"].forEach((id) => ($(id).disabled = false)); rewind(true);
    ML.say(`Job A learned: <b>${pct(a.A)}</b> right! Job B? Only <b>${pct(a.B)}</b>, it has never seen those dots. Press <b>Learn Job B</b> and keep an eye on the purple line.`);
  }
  function rewind(first) {
    if (!first && S.hist.length > S.histA.length + 2) S.prev = S.hist.slice(S.histA.length);
    S.L = C.startB(S.LA, world, S.opts); S.hist = S.histA.slice(); S.minA = 1; S.cur = C.accs(S.L, world); S.show = S.L.net; draw();
  }
  function trainSome(k) {
    for (let i = 0; i < k && S.L.step < MAXB; i++) { C.stepB(S.L, world, 1); if (S.L.step % 5 === 0) { const a = C.accs(S.L, world); S.cur = a; S.hist.push([S.L.step, a.A, a.B]); S.minA = Math.min(S.minA, a.A); } }
    if (S.L.step >= MAXB && S.running) { setRun(false); finish(); }
  }
  function finish() {
    const a = S.cur, o = S.opts, any = o.replay || o.ewc || o.freeze;
    if (!any && a.A < 0.5) ML.say(`Ouch! Job B: <b>${pct(a.B)}</b>. But Job A crashed to <b>${pct(a.A)}</b>. Robo forgot its old job! Try <b>Replay old dots</b>.`);
    else ML.say(`Job A: <b>${pct(a.A)}</b>, Job B: <b>${pct(a.B)}</b>. ${a.A > 0.85 && a.B > 0.9 ? "Both jobs remembered!" : a.B < 0.7 ? "Job A is safe, but Robo could not learn Job B well. Too strong?" : "Still forgetting. Try another helper."}`);
    const z = !o.ewc && !o.replay && !o.freeze;
    if (z && a.A < 0.5) hit("forget", "Job A dropped below 50%. That is catastrophic forgetting.");
    if (o.replay > 0 && a.A > 0.85 && a.B > 0.9) hit("replay", "A few old dots in every batch kept Job A alive.");
    if (!o.replay && o.ewc > 0 && a.A > 0.85) hit("ewc", `Rubber bands kept Job A at ${pct(a.A)}. Job B reached ${pct(a.B)}.`);
    if (o.freeze && !o.replay && !o.ewc) hit("freeze", `Frozen first layer: Job A still fell to ${pct(a.A)}. Freezing alone is not enough here.`);
  }

  // ---------- drawing ----------
  const PX = (x) => ((x + 1) / 2) * MW, PY = (y) => ((1 - y) / 2) * MH;
  const heat = document.createElement("canvas"); heat.width = G; heat.height = G; const hx = heat.getContext("2d"), img = hx.createImageData(G, G);
  function drawMap() {
    const c = mc, net = S.show, R = K.rgb(K.red), B = K.rgb(K.blue), Bg = K.rgb(K.bg), d = img.data;
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const p = C.prob1(net, ((i + 0.5) / G) * 2 - 1, 1 - ((j + 0.5) / G) * 2), col = p > 0.5 ? B : R, k = 0.12 + Math.abs(p - 0.5) * 0.9, o = (j * G + i) * 4;
      for (let q = 0; q < 3; q++) d[o + q] = Bg[q] + (col[q] - Bg[q]) * k; d[o + 3] = 255;
    }
    hx.putImageData(img, 0, 0); c.clearRect(0, 0, MW, MH); c.imageSmoothingEnabled = true; c.drawImage(heat, 0, 0, MW, MH);
    c.strokeStyle = K.ink; c.globalAlpha = 0.35; c.setLineDash([5, 5]); c.beginPath(); c.moveTo(MW / 2, 0); c.lineTo(MW / 2, MH); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
    c.font = "800 14px Nunito, sans-serif"; c.fillStyle = K.ink; c.textAlign = "center"; c.fillText("Job A", MW * 0.25, 18); c.fillText("Job B", MW * 0.75, 18);
    const inBuf = new Set(world.buf.pts);
    for (const p of world.A.pts) { c.fillStyle = p[2] ? K.blue : K.red; c.strokeStyle = "#fff"; c.lineWidth = 1.5; c.beginPath(); c.arc(PX(p[0]), PY(p[1]), 4.5, 0, 7); c.fill(); c.stroke();
      if (inBuf.has(p) && S.opts.replay > 0 && S.phase === "B") { c.strokeStyle = K.ink; c.lineWidth = 2; c.beginPath(); c.arc(PX(p[0]), PY(p[1]), 8, 0, 7); c.stroke(); } }
    for (const p of world.B.pts) { c.fillStyle = p[2] ? K.blue : K.red; c.strokeStyle = "#fff"; c.lineWidth = 1.5; c.fillRect(PX(p[0]) - 4, PY(p[1]) - 4, 8, 8); c.strokeRect(PX(p[0]) - 4, PY(p[1]) - 4, 8, 8); }
  }
  function drawChart() {
    const H = S.hist, P = S.prev || [];
    U.lineChart(cc, CW, CH, { xmin: -STEPS_A, xmax: MAXB, xlabel: "practice steps (Job A, then Job B)", xticks: [-400, -200, 0, 250, 500],
      marks: [{ x: 0, label: "start Job B", color: K.muted }], series: [
        { pts: P.map((h) => [h[0], h[1]]), color: K.acc, alpha: 0.25, w: 2 }, { pts: P.map((h) => [h[0], h[2]]), color: K.orange, alpha: 0.25, w: 2 },
        { pts: H.map((h) => [h[0], h[1]]), color: K.acc }, { pts: H.map((h) => [h[0], h[2]]), color: K.orange }] }, K);
  }
  function draw() {
    drawMap(); drawChart();
    $("aa").textContent = pct(S.cur.A); $("ab").textContent = pct(S.cur.B);
    $("steps").textContent = S.phase === "A" ? `learning Job A: step ${S.LA.step}` : `Job B step ${S.L ? S.L.step : 0}`;
  }

  const TRY = { forget: "Try this: set <b>Replay old dots</b> to 20% and rewind.", replay: "Try this: replay back to 0% and try the <b>EWC</b> rubber bands.", ewc: "Try this: tick <b>Freeze the first layer</b> with no other helpers.", freeze: "Try this: mix replay and EWC together." };
  function hit(k, msg) {
    if (S.hits[k]) return; S.hits[k] = 1; $("c-" + k).classList.add("done"); ML.toast(msg);
    const all = Object.keys(S.hits).length === 4;
    setTimeout(() => ML.say(`<b>Challenge done!</b> ${msg} ${all ? "You finished every challenge!" : TRY[k]}`), 50); if (all) ML.confetti(50);
  }

  // ---------- controls ----------
  function setRun(on) { S.running = on; const b = $("run"); b.setAttribute("aria-pressed", on); b.innerHTML = ML.icon(on ? "pause" : "play") + (on ? " Pause" : " Learn Job B"); }
  $("run").addEventListener("click", () => { S.armed = true; if (S.L.step >= MAXB) rewind(); setRun(!S.running); });
  $("rewind").addEventListener("click", () => { setRun(false); rewind(); ML.say("Rewound to just after Job A. Your last try is the faint line."); });
  const changed = (msg) => { if (S.phase !== "B") return; setRun(false); rewind(); ML.say(msg + " Robo rewound to after Job A. Press <b>Learn Job B</b>."); };
  ML.bindRange("#replay", (v) => v + "%", (v) => { S.opts.replay = v / 100; changed(v ? `<b>${v}%</b> of every batch now comes from the notebook of old Job A dots.` : "No replay."); });
  ML.bindRange("#ewc", (v) => String(EWCS[v]), (v) => { S.opts.ewc = EWCS[v]; changed(v ? `Rubber band strength <b>${EWCS[v]}</b>.` : "No rubber bands."); });
  ML.bindRange("#lr", (v) => String(LRS[v]), (v) => { S.opts.lr = LRS[v]; changed(`Learning speed <b>${LRS[v]}</b>.`); });
  $("freeze").addEventListener("change", (e) => { S.opts.freeze = e.target.checked; changed(e.target.checked ? "The first layer is frozen." : "Nothing frozen."); });
  let frame = 0;
  (function loop() { frame++; if (S.running) { trainSome(U.reduce ? 10 : 5); if (frame % 2 === 0 || !S.running) draw(); } requestAnimationFrame(loop); })();
  U.idleNudge(() => S.phase !== "B" ? "" : !S.hits.forget ? "Press <b>Learn Job B</b> with no helpers and watch Job A." : !S.hits.replay ? "Slide <b>Replay old dots</b> up to 20% or more, then learn Job B again." : !S.hits.ewc ? "Set replay to 0% and try the <b>EWC</b> slider." : "");
  U.onTheme(() => { K = U.colors(); if (S.show) draw(); });
  requestAnimationFrame(phaseA);
})();
