// Tiny Adapters page. Logic lives in tune-lora-core.js (LoraCore).
(function () {
  const C = window.LoraCore, U = window.TuneUI, $ = (id) => document.getElementById(id);
  const MAXSTEPS = 300, d = C.D;
  const MW = 640, MH = 190, CW = 640, CH = 190, VW = 640, VH = 150, SWW = 640, SWH = 180;
  const mc = ML.setupCanvas($("mats"), MW, MH).ctx, cc = ML.setupCanvas($("chart"), CW, CH).ctx, vc = ML.setupCanvas($("sv"), VW, VH).ctx, swc = ML.setupCanvas($("sw"), SWW, SWH).ctx;
  const world = C.makeWorld(1);
  const S = { job: "B", rank: 2, ad: null, full: null, useFull: false, hist: [], running: false, saved: {}, plugged: null, hits: {}, sweep: {}, armed: false, merged: null };
  let K = U.colors();
  const pct = (v) => Math.max(0, Math.round(v * 100)) + "%";
  const job = () => world.jobs[S.job];

  function restart() {
    S.ad = C.makeAdapter(d, S.rank, 3); S.full = S.useFull ? C.makeAdapter(d, d, 3, "full") : null; S.hist = []; S.merged = null; record(); draw();
  }
  function record() { S.cur = C.score(world, job(), C.delta(S.ad)); S.curF = S.full ? C.score(world, job(), C.delta(S.full)) : null; S.hist.push([S.ad.steps, S.cur, S.curF]); }
  function trainSome(k) {
    for (let i = 0; i < k && S.ad.steps < MAXSTEPS; i++) { C.train(S.ad, world, job(), 1); if (S.full) C.train(S.full, world, job(), 1); if (S.ad.steps % 3 === 0) record(); }
    if (S.ad.steps >= MAXSTEPS && S.running) { record(); setRun(false); ML.say(`Done! With rank <b>${S.rank}</b> (${C.trainable(S.ad)} knobs) the adapter learned <b>${pct(S.cur)}</b> of ${job().name}. Try a different rank, or <b>Save</b> it to your backpack.`); }
  }

  // ---------- drawing ----------
  function drawMats() {
    const c = mc; c.clearRect(0, 0, MW, MH);
    const dW = C.delta(S.ad), need = job().dW, sz = 120, y0 = 34, r = S.rank, strip = Math.max(4, Math.min(56, (sz / d) * r));
    const scale = Math.max(...Array.from(need, Math.abs));
    c.font = "800 11px Nunito, sans-serif"; c.textAlign = "center"; c.fillStyle = K.ink;
    let x = 8;
    U.heatmap(c, world.W0, d, d, x, y0, sz, sz, K); c.fillText("old layer W (locked)", x + sz / 2, 20); x += sz + 22;
    c.fillText("+", x - 11, y0 + sz / 2 + 4);
    // B tall thin, A short wide
    U.heatmap(c, S.ad.B, d, r, x, y0, strip, sz, K); c.fillText("B", x + strip / 2, 20); x += strip + 8;
    U.heatmap(c, S.ad.A, r, d, x, y0, sz, strip, K); c.fillText("A", x + sz / 2, 20); x += sz + 22;
    c.fillText("=", x - 11, y0 + sz / 2 + 4);
    U.heatmap(c, dW, d, d, x, y0, sz, sz, K, scale); c.fillText("change B·A", x + sz / 2, 20); x += sz + 14;
    U.heatmap(c, need, d, d, x, y0, sz, sz, K, scale); c.fillText("change the job needs", x + sz / 2, 20);
    c.fillStyle = K.muted; c.font = "700 10px Nunito, sans-serif";
    c.fillText(`${d}×${r} + ${r}×${d} = ${C.trainable(S.ad)} knobs`, 8 + sz + 22 + (strip + 8 + sz) / 2, y0 + sz + 18);
  }
  function drawChart() {
    const H = S.hist;
    U.lineChart(cc, CW, CH, { xmax: MAXSTEPS, xlabel: "training steps", xticks: [0, 100, 200, 300], series: [
      { pts: H.map((h) => [h[0], Math.max(0, h[1])]), color: K.acc },
      { pts: S.full ? H.map((h) => [h[0], Math.max(0, h[2])]) : [], color: K.orange, dash: [6, 4] },
    ] }, K);
  }
  function drawSV() {
    const c = vc; c.clearRect(0, 0, VW, VH);
    const got = C.singularValues(C.delta(S.ad), d), need = C.singularValues(job().dW, d), n = 12, top = Math.max(need[0], got[0], 1e-9);
    const L = 30, B = 22, bw = (VW - L - 10) / n;
    c.font = "700 10px Nunito, sans-serif"; c.textAlign = "center";
    for (let i = 0; i < n; i++) {
      const x = L + i * bw, hN = (need[i] / top) * (VH - B - 14), hG = (got[i] / top) * (VH - B - 14);
      c.fillStyle = K.line; c.fillRect(x + 3, VH - B - hN, bw / 2 - 4, hN);
      c.fillStyle = K.acc; c.fillRect(x + bw / 2, VH - B - hG, bw / 2 - 4, hG);
      c.fillStyle = K.muted; c.fillText(String(i + 1), x + bw / 2, VH - 8);
    }
    c.textAlign = "left"; c.fillStyle = K.muted; c.fillText("strength", 2, 10);
    const nz = C.numericRank(got, 1e-4);
    $("svcap").innerHTML = `Grey = directions the job needs, purple = what the adapter learned. The adapter has <b>${S.ad.steps ? nz : 0}</b> non-zero directions, and can never have more than its rank (<b>${S.rank}</b>).`;
    if (S.armed && S.rank === 1 && S.ad.steps >= 50) hit("rank", "Rank 1 means exactly one direction: only one purple bar is not zero.");
  }
  function drawSweep() {
    const sw = S.sweep[S.job] || [], o = U.lineChart(swc, SWW, SWH, { xmin: 0, xmax: 9, xlabel: "rank r (adapter size)", yticks: [0, 0.5, 1],
      series: [{ pts: sw.map((v, i) => [i, Math.max(0, v)]), color: K.acc, dots: true }], marks: [{ x: C.RANKS.indexOf(S.rank), label: "you", color: K.acc }] }, K);
    swc.fillStyle = K.muted; swc.font = "700 10px Nunito, sans-serif"; swc.textAlign = "center";
    C.RANKS.forEach((r, i) => swc.fillText(r + " (" + 2 * d * r + ")", o.X(i), SWH - 26 + 12));
    if (!sw.length) { swc.font = "800 13px Nunito, sans-serif"; swc.fillText("Press “Try every rank”", SWW / 2, SWH / 2); }
  }
  function draw() {
    drawMats(); drawChart(); drawSV(); drawSweep();
    $("steps").textContent = "step " + S.ad.steps; $("sc").textContent = pct(S.cur);
    $("pc").textContent = C.trainable(S.ad) + " (" + Math.round((C.trainable(S.ad) / (d * d)) * 100) + "%)";
    $("fc").textContent = S.full ? pct(S.curF) + " · 1024" : "1024 knobs";
    if (S.armed && S.cur >= 0.9 && C.trainable(S.ad) < 0.25 * d * d && S.job === "B") hit("small", `${pct(S.cur)} of Job B with only ${C.trainable(S.ad)} knobs instead of 1,024.`);
  }

  const TRY = { small: "Try this: tick <b>Also race a full fine-tune</b>. Is turning all 1,024 knobs much better?", rank: "Try this: press <b>Try every rank</b>.", swap: "Try this: <b>Merge</b> an adapter into the layer.", merge: "Try this: set rank to 1 and train. How many purple bars?" };
  function hit(k, msg) {
    if (S.hits[k]) return; S.hits[k] = 1; $("c-" + k).classList.add("done"); ML.toast(msg);
    const all = Object.keys(S.hits).length === 4;
    ML.say(`<b>Challenge done!</b> ${msg} ${all ? "You finished every challenge!" : TRY[k]}`); if (all) ML.confetti(50);
  }

  // ---------- backpack ----------
  function paintPlug() {
    const keys = Object.keys(S.saved);
    $("plug").innerHTML = [["none", "No adapter"]].concat(keys.map((k) => [k, "Adapter for " + world.jobs[k].name])).map(([k, t]) => `<button class="btn small ${S.plugged === k ? "primary" : ""}" data-p="${k}">${t}</button>`).join("");
    const dW = S.plugged && S.plugged !== "none" ? C.delta(S.saved[S.plugged]) : new Float64Array(d * d);
    U.bars($("plugres"), ["B", "C"].map((k) => ({ label: world.jobs[k].name, p: Math.max(0, C.score(world, world.jobs[k], dW)), color: k === "B" ? K.acc : K.blue })));
  }
  $("save").addEventListener("click", () => {
    S.armed = true;
    if (S.cur < 0.5) return ML.say("This adapter has not learned much yet. Train it first, then save it!");
    S.saved[S.job] = S.ad; S.plugged = S.job; paintPlug();
    ML.say(`Saved: an adapter for <b>${job().name}</b> with ${C.trainable(S.ad)} knobs. ${S.saved.B && S.saved.C ? "Now click between the adapters below: each one makes the same locked layer good at a different job!" : "Now pick the other job, train and save that too."}`);
    restartFresh();
  });
  function restartFresh() { S.ad = C.makeAdapter(d, S.rank, 3 + Object.keys(S.saved).length * 7); S.full = S.useFull ? C.makeAdapter(d, d, 3, "full") : null; S.hist = []; record(); draw(); }
  $("plug").addEventListener("click", (e) => {
    const b = e.target.closest("[data-p]"); if (!b) return;
    S.plugged = b.dataset.p; paintPlug();
    if (S.plugged !== "none" && S.saved.B && S.saved.C) { S.swaps = (S.swaps || 0) + 1; if (S.swaps >= 2) hit("swap", "One locked layer, two tiny adapters, two jobs. Swapping takes no training at all."); }
    ML.say(S.plugged === "none" ? "No adapter: the layer does its old job, and scores 0% on both new jobs." : `Adapter for ${world.jobs[S.plugged].name} clipped on. Look: great at its own job, no help (or worse!) on the other.`);
  });
  $("merge").addEventListener("click", () => {
    S.armed = true;
    if (!S.ad.steps) return ML.say("Train the adapter a little first, then merge it.");
    const Wm = C.merge(world, S.ad), Dm = C.addScaled(Wm, world.W0, -1), s2 = C.score(world, job(), Dm);
    $("mergecap").innerHTML = `Merged W + B·A into one grid. Score before: <b>${pct(S.cur)}</b>, after: <b>${pct(s2)}</b>. Same answers, and no extra work when Robo runs.`;
    if (Math.abs(s2 - S.cur) < 1e-9) hit("merge", "Merged! The adapter melted into the layer and the score did not change.");
  });

  // ---------- sweep ----------
  $("sweep").addEventListener("click", () => {
    S.armed = true; const j = S.job, out = []; S.sweep[j] = out; $("sweep").disabled = true; let i = 0;
    ML.say("Training one adapter for every rank from 1 to 32…");
    const next = () => {
      const ad = C.makeAdapter(d, C.RANKS[i], 3); C.train(ad, world, world.jobs[j], 250); out.push(C.score(world, world.jobs[j], C.delta(ad))); i++; drawSweep();
      if (i < C.RANKS.length) return setTimeout(next, U.reduce ? 0 : 30);
      $("sweep").disabled = false;
      ML.say(`Rank 1: <b>${pct(out[0])}</b>. Rank ${C.RANKS[3]}: <b>${pct(out[3])}</b>. Rank 32: <b>${pct(out[9])}</b>. After a few directions, extra knobs barely help!`);
    };
    setTimeout(next, 20);
  });

  // ---------- controls ----------
  function setRun(on) { S.running = on; const b = $("run"); b.setAttribute("aria-pressed", on); b.innerHTML = ML.icon(on ? "pause" : "play") + (on ? " Pause" : " Train adapter"); }
  $("run").addEventListener("click", () => { S.armed = true; if (S.ad.steps >= MAXSTEPS) restart(); setRun(!S.running); });
  $("restart").addEventListener("click", () => { setRun(false); restart(); ML.say("A fresh adapter: A is random, B is all zeros, so it changes nothing yet."); });
  $("jobs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-j]"); if (!b) return; S.job = b.dataset.j;
    $("jobs").querySelectorAll("button").forEach((x) => x.classList.toggle("primary", x === b)); setRun(false); restart();
    ML.say(`${job().name} needs ${S.job === "B" ? "three" : "two"} strong directions of change. Train an adapter for it!`);
  });
  $("full").addEventListener("change", (e) => { S.useFull = e.target.checked; setRun(false); restart(); });
  ML.bindRange("#rank", (v) => String(C.RANKS[v]), (v) => {
    S.rank = C.RANKS[v]; if (!S.ad) return; setRun(false); restart();
    ML.say(`Rank <b>${S.rank}</b>: ${2 * d * S.rank} knobs to train${S.rank === d ? ", that is as many as the whole grid!" : "."}`);
  });
  let frame = 0;
  (function loop() { frame++; if (S.running) { trainSome(U.reduce ? 6 : 3); if (frame % 2 === 0 || !S.running) draw(); } requestAnimationFrame(loop); })();
  U.idleNudge(() => !S.ad.steps ? "Psst! Press <b>Train adapter</b>." : !S.sweep.B ? "Press <b>Try every rank</b> to see how adapter size changes the score." : !S.saved.C ? "Save adapters for both jobs, then swap them in the backpack." : "");
  U.onTheme(() => { K = U.colors(); draw(); paintPlug(); });
  restart(); paintPlug();
})();
