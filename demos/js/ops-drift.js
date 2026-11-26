// Shifting Sands page. Logic lives in ops-drift-core.js (DriftCore).
(function () {
  const C = window.DriftCore, $ = (id) => document.getElementById(id);
  const SW = 720, SH = 420, HW = 300, HH = 130, VIEW = 400, TOP = 250, LEN = 2400;
  const sc = ML.setupCanvas($("stream"), SW, SH).ctx, hc = ML.setupCanvas($("hist"), HW, HH).ctx;
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const SPEEDS = [0, 20, 50, 120, 300];
  const NOTES = {
    summer: "Summer: warm days, a bit of rain. Just like the training data.",
    heat: "Heat wave: hotter days than Robo ever saw. On really hot days kids stay indoors!",
    cold: "Cold snap: chilly, rainy days. Hardly anyone wants ice cream.",
    price: "Price doubles: the weather stays the same, but now kids only buy on really hot days. The rule changed!",
    seasons: "Seasons turn: the temperature swings warm, cold, warm again, over and over.",
  };
  const NAMES = { summer: "Summer", heat: "Heat wave", cold: "Cold snap", price: "Price doubles", seasons: "Seasons" };
  const S = { seed: 1, playing: false, speed: 50, carry: 0, last: 0, drift: "summer", mode: "sudden", hits: {}, hist: [], dropped: false, policy: "off", thr: { psi: 0.25, acc: 0.75 }, stats: null, ended: false };
  const pct = (v) => (isFinite(v) ? Math.round(v * 100) + "%" : "-");

  function newSim() {
    S.sim = C.createSim(S.seed, { len: LEN, delay: +$("delay").value, auto: S.policy, autoThr: S.thr[S.policy] || 0.25 });
    S.hist = []; S.dropped = false; S.ended = false; S.drift = "summer"; paintScen();
    S.stats = S.sim.stats();
  }
  function step(n) {
    const sim = S.sim;
    for (let i = 0; i < n && !sim.done(); i++) {
      const before = sim.retrains.length;
      sim.step();
      if (sim.retrains.length > before) onRetrain(sim.retrains[sim.retrains.length - 1]);
      S.hist.push({ k: sim.rolling().acc, t: sim.trueRolling().acc, s: sim.rolling(null, true).acc });
    }
    if (sim.done() && !S.ended) finish();
  }
  function onRetrain(r) {
    S.stats = S.sim.stats();
    const msg = r.auto ? `Auto-retrain at kid ${r.t}, on the ${r.n} latest kids with answers.` : `Retrained on the ${r.n} latest kids with answers.`;
    ML.toast(msg); if (r.auto) ML.say(`${msg} ${ruleText()}`);
  }

  function ruleText() {
    const w = S.sim.w, b = S.sim.boundary();
    if (!isFinite(b) || b > 60) return "Robo's rule: <b>almost never</b> guess \"buys\".";
    if (b < -20) return "Robo's rule: <b>almost always</b> guess \"buys\".";
    return w[0] > 0 ? `Robo's rule: guess "buys" when it is <b>warmer than ${b.toFixed(1)}°C</b> (dry weekday).` : `Robo's rule: guess "buys" when it is <b>cooler than ${b.toFixed(1)}°C</b> (dry weekday).`;
  }

  // ---------- drawing ----------
  const Ty = (v) => 12 + (1 - (v - 0) / 45) * (TOP - 24);
  const Ay = (v) => TOP + 26 + (1 - v) * (SH - TOP - 46);
  function drawStream() {
    const c = sc, sim = S.sim, n = sim.data.length, t0 = Math.max(0, n - VIEW), L = 34, R = 8;
    const X = (t) => L + ((t - t0) / VIEW) * (SW - L - R);
    const good = ML.cssVar("--good"), bad = ML.cssVar("--bad"), line = ML.cssVar("--line"), ink = ML.cssVar("--ink"), muted = ML.cssVar("--muted"), acc = ML.cssVar("--accent"), warn = ML.cssVar("--warn");
    c.clearRect(0, 0, SW, SH);
    c.font = "700 10px Nunito, sans-serif"; c.textAlign = "right"; c.fillStyle = muted; c.strokeStyle = line; c.lineWidth = 1;
    for (const v of [0, 10, 20, 30, 40]) { c.fillText(v + "°", L - 4, Ty(v) + 3); c.beginPath(); c.moveTo(L, Ty(v)); c.lineTo(SW - R, Ty(v)); c.stroke(); }
    for (const v of [0.5, 0.75, 1]) { c.fillText(pct(v), L - 4, Ay(v) + 3); c.beginPath(); c.moveTo(L, Ay(v)); c.lineTo(SW - R, Ay(v)); c.stroke(); }
    c.textAlign = "left"; c.fillStyle = muted;
    c.fillText("temperature each kid saw", L + 4, 10);
    c.fillText("accuracy, last 200 answers", L + 4, TOP + 18);
    // drift markers + ramps
    for (const d of sim.drifts) {
      if (d.t + d.ramp < t0) continue;
      c.fillStyle = warn; c.globalAlpha = 0.12; c.fillRect(X(Math.max(t0, d.t)), 0, Math.max(2, X(Math.min(n, d.t + d.ramp)) - X(Math.max(t0, d.t))), SH); c.globalAlpha = 1;
      if (d.t >= t0) { c.fillStyle = warn; c.fillRect(X(d.t) - 1, 0, 3, SH); c.fillStyle = ink; c.fillText(NAMES[d.name], X(d.t) + 4, TOP - 6); }
    }
    for (const r of sim.retrains) if (r.t >= t0) { c.fillStyle = acc; c.fillRect(X(r.t) - 1, 0, 3, SH); c.fillStyle = acc; c.fillText(r.auto ? "auto retrain" : "retrain", X(r.t) + 4, 22); }
    // label-delay "frontier"
    const lab = sim.nLabelled();
    if (lab < n) { c.fillStyle = ink; c.globalAlpha = 0.05; c.fillRect(X(Math.max(t0, lab)), 0, X(n) - X(Math.max(t0, lab)), TOP); c.globalAlpha = 1; }
    // dots
    for (let i = t0; i < n; i++) {
      const s = sim.data[i], x = X(i), y = Ty(Math.max(-1, Math.min(45, s.temp)));
      if (i >= lab) { c.beginPath(); c.arc(x, y, 2.6, 0, 7); c.strokeStyle = muted; c.lineWidth = 1.2; c.stroke(); continue; }
      c.beginPath(); c.arc(x, y, 2.8, 0, 7); c.fillStyle = s.y ? good : bad; c.fill();
      if (!s.ok) { c.strokeStyle = ink; c.lineWidth = 1.4; c.beginPath(); c.moveTo(x - 3, y - 3); c.lineTo(x + 3, y + 3); c.moveTo(x + 3, y - 3); c.lineTo(x - 3, y + 3); c.stroke(); }
    }
    // model rule line
    const b = sim.boundary();
    if (isFinite(b) && b > -1 && b < 46) { c.setLineDash([6, 5]); c.strokeStyle = ink; c.lineWidth = 2; c.beginPath(); c.moveTo(L, Ty(b)); c.lineTo(SW - R, Ty(b)); c.stroke(); c.setLineDash([]); c.fillStyle = ink; c.textAlign = "right"; c.fillText((sim.w[0] > 0 ? "buys above " : "buys below ") + b.toFixed(1) + "°", SW - R - 4, Ty(b) - 5); c.textAlign = "left"; }
    // accuracy lines
    const ln = (key, col, w, dash, alpha) => {
      c.strokeStyle = col; c.lineWidth = w; c.setLineDash(dash || []); c.globalAlpha = alpha || 1; c.beginPath(); let st = false;
      for (let i = t0; i < n; i++) { const v = S.hist[i] && S.hist[i][key]; if (!isFinite(v)) { st = false; continue; } const x = X(i + 1), y = Ay(Math.max(0.3, v)); if (st) c.lineTo(x, y); else { c.moveTo(x, y); st = true; } }
      c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
    };
    ln("s", muted, 2); ln("t", acc, 2, [4, 4], 0.45); ln("k", acc, 3);
    c.fillStyle = muted; c.textAlign = "center"; c.fillText("time: kids walking by →", (L + SW) / 2, SH - 4);
  }
  function drawHist() {
    const c = hc, sim = S.sim, lo = 0, hi = 45, B = 18, L = 6, R = 6, T = 8, Bm = 18;
    c.clearRect(0, 0, HW, HH);
    const ref = C.histogram(sim.ref.map((s) => s.temp), lo, hi, B), cur = sim.recent().map((s) => s.temp), h2 = C.histogram(cur, lo, hi, B);
    const mx = Math.max(0.05, ...ref, ...h2), bw = (HW - L - R) / B, Y = (v) => HH - Bm - (v / mx) * (HH - T - Bm);
    c.fillStyle = ML.cssVar("--muted"); c.globalAlpha = 0.35;
    ref.forEach((v, i) => c.fillRect(L + i * bw + 1, Y(v), bw - 2, HH - Bm - Y(v)));
    c.globalAlpha = 1; c.strokeStyle = ML.cssVar("--accent"); c.lineWidth = 2.5; c.beginPath();
    if (cur.length) h2.forEach((v, i) => { const x = L + i * bw; if (i) c.lineTo(x, Y(v)); else c.moveTo(x, Y(v)); c.lineTo(x + bw, Y(v)); });
    c.stroke();
    c.font = "700 10px Nunito, sans-serif"; c.fillStyle = ML.cssVar("--muted"); c.textAlign = "center";
    for (const v of [0, 15, 30, 45]) c.fillText(v + "°C", Math.min(HW - 16, Math.max(14, L + (v / 45) * (HW - L - R))), HH - 4);
  }
  function renderPanel() {
    const sim = S.sim, st = S.stats, n = sim.data.length;
    $("tnow").textContent = n; $("tlen").textContent = LEN;
    $("prog").style.width = (100 * n / LEN) + "%";
    const light = $("light"); light.className = "light" + (st.level ? " l" + st.level : "");
    $("alarm-txt").textContent = st.n < 100 ? "Warming up: watching the first kids…" : st.level === 2 ? "DRIFT ALARM! New kids look very different from the training kids." : st.level === 1 ? "Hmm: something might be changing." : "All calm: new kids look like the training kids.";
    const rows = [["temp", "Temperature"], ["rain", "Rain"], ["wk", "Weekend"]];
    $("psis").innerHTML = rows.map(([k, name]) => {
      const v = st.feats[k] || 0, w = Math.min(100, (v / 0.5) * 100), col = v > 0.25 ? "var(--bad)" : v > 0.1 ? "var(--warn)" : "var(--good)";
      return `<div class="psi-row"><span>${name}</span><span class="track"><span class="fill" style="width:${w}%;background:${col}"></span><span class="mark" style="left:20%"></span><span class="mark" style="left:50%"></span></span><span class="num">${v.toFixed(2)}</span></div>`;
    }).join("");
    $("ks").textContent = st.n >= 100 ? st.ks.toFixed(2) : "-";
    $("ks").style.color = st.n >= 100 && st.ks > st.ksCrit ? "var(--bad)" : "";
    $("kscrit").textContent = st.n >= 100 ? st.ksCrit.toFixed(2) : "-";
    $("rule").innerHTML = ruleText();
    $("acc").textContent = pct(sim.accuracy()); $("nret").textContent = sim.retrains.length;
    $("score").textContent = n ? sim.score() : "-"; $("shadow").textContent = n ? sim.shadowScore() : "-";
    const d = sim.score() - sim.shadowScore(); $("diff").textContent = n ? (d >= 0 ? "+" : "") + d : "-";
    $("diff").style.color = !n ? "" : d >= 10 ? "var(--good)" : d < 0 ? "var(--bad)" : "";
  }
  function render() { drawStream(); drawHist(); renderPanel(); }

  // ---------- challenges ----------
  const hit = (key, msg) => { if (S.hits[key]) return; S.hits[key] = 1; $("c-" + key).classList.add("done"); ML.toast(msg); ML.say(`<b>Challenge done!</b> ${msg}`); if (Object.keys(S.hits).length === 5) ML.confetti(50); };
  function checks() {
    const sim = S.sim, st = S.stats, a = sim.rolling();
    if (st.level === 2) hit("alarm", "The drift light is red: the new kids look nothing like the summer kids Robo trained on.");
    if (a.n >= 150 && a.acc < 0.6 && st.level === 0 && st.n >= 100) hit("sneaky", "Accuracy sank, but the light stayed green! The days looked normal; the rule itself changed. That is concept drift.");
    if (st.level === 2 && a.n >= 150 && a.acc > 0.9) hit("false", "Red light, yet Robo is right over 90% of the time. A big change is not always a harmful one.");
    if (a.n >= 150 && a.acc < 0.6) S.dropped = true;
    if (S.dropped && sim.retrains.length && a.n >= 150 && a.acc > 0.8 && sim.nLabelled() - sim.retrains[sim.retrains.length - 1].t >= 100) hit("rescue", "Robo is back above 80%. Retraining on recent kids taught it the new world.");
  }
  function finish() {
    S.ended = true; stop();
    const sim = S.sim, d = sim.score() - sim.shadowScore(), changed = sim.drifts.some((x) => x.name !== "summer");
    let msg = `Stream finished! Your score <b>${sim.score()}</b> (${pct(sim.accuracy())} right, ${sim.retrains.length} retrain${sim.retrains.length === 1 ? "" : "s"}). The never-retrain robot scored <b>${sim.shadowScore()}</b>.`;
    if (!changed) msg += " The world never changed, so retraining wasn't needed. Try again with some drift!";
    else if (d >= 10) { msg += " You kept Robo working in a changing world!"; hit("keeper", `You beat the never-retrain robot by ${d} points.`); }
    else if (d < 0) msg += " Retraining cost more than it helped this time. Every retrain costs 2 points, so pick your moments.";
    else msg += " Close! Try retraining sooner after the accuracy drops, but not at every wobble.";
    ML.say(msg + " Press <b>New stream</b> to go again.");
  }

  // ---------- loop ----------
  function frame(now) {
    if (!S.playing) return;
    const dt = Math.min(0.1, (now - (S.last || now)) / 1000); S.last = now;
    S.carry += dt * S.speed; const k = Math.floor(S.carry); S.carry -= k;
    if (k) { step(k); S.stats = S.sim.stats(); checks(); render(); }
    if (S.playing) requestAnimationFrame(frame);
  }
  function play() { if (S.sim.done()) { ML.say("This stream is finished. Press <b>New stream</b>."); return; } S.playing = true; S.last = 0; $("play").innerHTML = `${ML.icon("pause")} Pause`; requestAnimationFrame(frame); }
  function stop() { S.playing = false; $("play").innerHTML = `${ML.icon("play")} Play`; }
  function paintScen() { $("scen").querySelectorAll("[data-s]").forEach((b) => b.classList.toggle("on", b.dataset.s === S.drift)); $("scen-note").textContent = NOTES[S.drift]; }

  $("play").addEventListener("click", () => (S.playing ? stop() : play()));
  $("skip").addEventListener("click", () => { if (S.sim.done()) { ML.say("This stream is finished. Press <b>New stream</b>."); return; } step(100); S.stats = S.sim.stats(); checks(); render(); });
  $("newstream").addEventListener("click", () => { stop(); S.seed++; newSim(); render(); ML.say("A fresh stream of kids, and Robo is back to its summer training. Press <b>Play</b>."); });
  $("scen").addEventListener("click", (e) => {
    const b = e.target.closest("[data-s]"); if (!b) return;
    if (S.sim.done()) { ML.say("This stream is finished. Press <b>New stream</b>."); return; }
    S.drift = b.dataset.s; S.sim.setDrift(S.drift, S.mode); paintScen();
    const how = S.drift === "seasons" ? "" : S.mode === "sudden" ? " All at once!" : " Slowly, over the next 300 kids.";
    ML.say(`${NOTES[S.drift]}${how} ${S.drift === "price" ? "Watch the drift light: will it notice?" : "Watch the drift light and the accuracy line."}`);
    if (!S.playing) play();
  });
  $("speedseg").addEventListener("click", (e) => {
    const b = e.target.closest("[data-v]"); if (!b) return; S.mode = b.dataset.v;
    $("speedseg").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b ? "true" : "false"));
  });
  ML.bindRange("#speed", (v) => ["", "slow", "normal", "fast", "zoom"][v], (v) => { S.speed = SPEEDS[v]; });
  ML.bindRange("#delay", (v) => v + " kids", (v) => { if (S.sim) { S.sim.o.delay = v; S.stats = S.sim.stats(); render(); } });
  function paintThr() {
    const f = $("thr-field"), r = $("thr");
    f.hidden = S.policy === "off";
    if (S.policy === "psi") { r.min = 10; r.max = 100; r.step = 5; r.value = Math.round(S.thr.psi * 100); $("thr-lbl").textContent = "Retrain when PSI is above"; }
    if (S.policy === "acc") { r.min = 50; r.max = 95; r.step = 1; r.value = Math.round(S.thr.acc * 100); $("thr-lbl").textContent = "Retrain when accuracy is below"; }
    r.dispatchEvent(new Event("input"));
  }
  ML.bindRange("#thr", (v) => (S.policy === "psi" ? (v / 100).toFixed(2) : v + "%"), (v) => {
    if (S.policy === "off") return; S.thr[S.policy] = v / 100; if (S.sim) S.sim.o.autoThr = v / 100;
  });
  $("policy").addEventListener("change", (e) => {
    S.policy = e.target.value; S.sim.o.auto = S.policy; paintThr(); S.sim.o.autoThr = S.thr[S.policy] || 0.25;
    ML.say(S.policy === "off" ? "Auto-retrain is off. You press the button." : S.policy === "psi" ? "I will retrain myself whenever the drift light turns red. Fast, but it might fire on harmless changes." : "I will retrain myself when the accuracy I can see drops. It only reacts once the late answers arrive.");
  });
  $("retrain").addEventListener("click", () => {
    if (!S.sim.retrain(false)) { ML.say("Not enough kids with answers yet. Let the stream run a bit longer (or lower the delay)."); return; }
    onRetrain(S.sim.retrains[S.sim.retrains.length - 1]); ML.say(`Retrained on the most recent kids whose answers have arrived. ${ruleText()} That cost 2 points.`); checks(); render();
  });

  const redraw = () => { drawStream(); drawHist(); };
  new MutationObserver(redraw).observe(document.body, { attributes: true, attributeFilter: ["data-theme", "class"] });
  document.addEventListener("themechange", redraw); window.addEventListener("load", redraw);
  if (reduce) { $("speed").value = 1; $("speed").dispatchEvent(new Event("input")); }
  newSim(); render();
})();
