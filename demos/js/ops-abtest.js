// Fair Race page. Logic lives in ops-abtest-core.js (ABCore).
(function () {
  const C = window.ABCore, $ = (id) => document.getElementById(id);
  const LW = 720, LH = 190, CW = 720, CH = 120, PW = 720, PH = 170, GW = 340, GH = 180, MAXN = 20000;
  const lc = ML.setupCanvas($("lanes"), LW, LH).ctx, cc = ML.setupCanvas($("ci"), CW, CH).ctx, pc = ML.setupCanvas($("pchart"), PW, PH).ctx;
  const gp = ML.setupCanvas($("gpeek"), GW, GH).ctx, gf = ML.setupCanvas($("gfixed"), GW, GH).ctx;
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const SPEEDS = [0, 25, 120, 400, 1500];
  const S = { seed: 1, playing: false, speed: 120, carry: 0, last: 0, mode: "fixed", stop: "plan", aa: false, revealed: false, plan: 3841, usedPlan: false, hits: {}, parts: [], stopped: false, peek: null, peekRun: 0 };
  const pct = (v, d) => (isFinite(v) ? (100 * v).toFixed(d == null ? 1 : d) + "%" : "-");
  const fmtP = (p) => (!isFinite(p) ? "-" : p < 0.001 ? "<0.001" : p.toFixed(3));
  const fmtN = (n) => (isFinite(n) ? n.toLocaleString("en-US") : "∞");

  function newRace() {
    const r = C.rng(S.seed * 97 + 5);
    const pa = Math.round((0.08 + r() * 0.06) * 200) / 200;
    const deltas = [-0.02, 0.01, 0.02, 0.03, 0.04], pb = S.aa ? pa : Math.round((pa + deltas[Math.floor(r() * deltas.length)]) * 1000) / 1000;
    S.race = C.createRace(S.seed, { pa, pb, split: +$("split").value / 100 });
    S.parts = []; S.stopped = false; S.sawSig = false;
    paintTruth();
  }
  const runner = () => (S.mode === "bandit" ? S.race.bandit : S.race.fixed);

  function step(n) {
    const R = S.race, now = performance.now();
    for (let i = 0; i < n; i++) {
      if (R.n >= MAXN) { stop(); ML.say(`That is ${fmtN(MAXN)} players. Plenty! Press <b>New race</b>.`); break; }
      const ev = R.step();
      if (!reduce && (n < 30 || i % Math.ceil(n / 30) === 0)) {
        const k = S.mode === "bandit" ? ev.kb : ev.kf, c = S.mode === "bandit" ? ev.cb : ev.cf;
        S.parts.push({ k, c, born: now - (i / n) * 120, y0: 0.15 + Math.random() * 0.7 });
      }
      if (stopCheck()) break;
    }
    if (S.parts.length > 140) S.parts.splice(0, S.parts.length - 140);
  }
  function stopCheck() {
    const sm = runner();
    if (S.stop === "plan" && (S.mode === "bandit" ? sm.n[0] + sm.n[1] >= 2 * S.plan : sm.n[0] >= S.plan && sm.n[1] >= S.plan)) { finish("plan"); return true; }
    if (S.stop === "peek" && sm.n[0] >= 20 && sm.n[1] >= 20 && sm.p < 0.05) { finish("peek"); return true; }
    return false;
  }
  function finish(why) {
    S.stopped = true; stop();
    const s = S.race.summary(runner()), win = s.p < 0.05, better = s.x[1] / s.n[1] > s.x[0] / s.n[0] ? "B" : "A";
    let msg;
    if (why === "peek") msg = `Stopped as soon as p dipped below 0.05, after ${fmtN(S.race.n)} players. <b>${better} wins?</b> `;
    else msg = `Reached the plan: ${fmtN(S.plan)} players in each group. `;
    if (why === "plan") msg += win ? `p = ${fmtP(s.p)}: <b>${better} wins</b>, and because we looked only once, we can trust that. ` : `p = ${fmtP(s.p)}: no clear winner. If there is a gap, it is smaller than we planned to find. `;
    if (S.aa && win) msg += "But this was an A/A test, so that winner is <b>fake</b>! ";
    msg += S.revealed ? "" : "Press <b>Reveal</b> to see the truth.";
    ML.say(msg);
  }

  // ---------- drawing ----------
  function drawLanes(now) {
    const c = lc, R = S.race, sm = runner(), ink = ML.cssVar("--ink"), muted = ML.cssVar("--muted"), good = ML.cssVar("--good"), line = ML.cssVar("--line"), acc = ML.cssVar("--accent"), card = ML.cssVar("--card");
    const ly = [LH * 0.3, LH * 0.72], x0 = 60, x1 = LW - 150;
    c.clearRect(0, 0, LW, LH);
    c.strokeStyle = line; c.lineWidth = 16; c.lineCap = "round";
    for (const y of ly) { c.beginPath(); c.moveTo(x0, LH / 2); c.quadraticCurveTo(x0 + 70, y, x0 + 140, y); c.lineTo(x1, y); c.stroke(); }
    c.fillStyle = ink; c.font = "700 11px Nunito, sans-serif"; c.textAlign = "center"; c.fillText("players", 30, LH / 2 - 14);
    c.beginPath(); c.arc(30, LH / 2 + 4, 10, 0, 7); c.fillStyle = muted; c.fill();
    const split = S.mode === "bandit" ? (sm.n[0] + sm.n[1] ? sm.n[1] / (sm.n[0] + sm.n[1]) : 0.5) : R.o.split;
    c.fillStyle = muted; c.fillText(`${Math.round(100 * (1 - split))}%`, x0 + 100, ly[0] - 14); c.fillText(`${Math.round(100 * split)}%`, x0 + 100, ly[1] + 24);
    // doors
    ["A", "B"].forEach((name, k) => {
      const y = ly[k], col = k ? acc : ML.cssVar("--warn");
      c.fillStyle = card; c.strokeStyle = ink; c.lineWidth = 3; c.beginPath(); c.roundRect ? c.roundRect(x1, y - 26, 140, 52, 12) : c.rect(x1, y - 26, 140, 52); c.fill(); c.stroke();
      c.fillStyle = col; c.font = "700 26px Fredoka, sans-serif"; c.textAlign = "left"; c.fillText(name, x1 + 10, y + 9);
      c.fillStyle = ink; c.font = "800 12px Nunito, sans-serif"; c.fillText(`${fmtN(sm.x[k])} clicks`, x1 + 40, y - 4); c.fillStyle = muted; c.fillText(`of ${fmtN(sm.n[k])}`, x1 + 40, y + 13);
    });
    // particles
    const life = 900;
    for (const p of S.parts) {
      const t = (now - p.born) / life; if (t < 0 || t > 1.35) continue;
      const y = ly[p.k], tt = Math.min(1, t);
      let px, py;
      if (tt < 0.25) { const u = tt / 0.25; px = x0 + u * 140; py = LH / 2 + (y - LH / 2) * (1 - (1 - u) * (1 - u)); } else { px = x0 + 140 + ((tt - 0.25) / 0.75) * (x1 - x0 - 150); py = y; }
      py += (p.y0 - 0.5) * 8;
      if (t > 1) { if (!p.c) continue; const a = 1 - (t - 1) / 0.35; c.globalAlpha = Math.max(0, a); c.fillStyle = good; c.beginPath(); c.arc(x1 - 6, y - 14 - 30 * (t - 1), 5, 0, 7); c.fill(); c.globalAlpha = 1; continue; }
      c.beginPath(); c.arc(px, py, 4, 0, 7); c.fillStyle = p.c ? good : muted; c.fill();
    }
  }
  function drawCI() {
    const c = cc, s = S.race.summary(runner()), L = 30, R = 16, ink = ML.cssVar("--ink"), muted = ML.cssVar("--muted"), line = ML.cssVar("--line");
    c.clearRect(0, 0, CW, CH);
    const hi = 0.25, X = (v) => L + (Math.min(hi, v) / hi) * (CW - L - R);
    c.font = "700 10px Nunito, sans-serif"; c.textAlign = "center"; c.fillStyle = muted; c.strokeStyle = line; c.lineWidth = 1;
    for (let v = 0; v <= hi + 1e-9; v += 0.05) { c.beginPath(); c.moveTo(X(v), 8); c.lineTo(X(v), CH - 20); c.stroke(); c.fillText(Math.round(v * 100) + "%", X(v), CH - 6); }
    ["A", "B"].forEach((name, k) => {
      const y = 30 + k * 40, ci = s.ci[k], col = k ? ML.cssVar("--accent") : ML.cssVar("--warn");
      c.fillStyle = col; c.font = "700 16px Fredoka, sans-serif"; c.textAlign = "left"; c.fillText(name, 8, y + 6);
      if (!s.n[k]) return;
      c.globalAlpha = 0.3; c.fillStyle = col; c.fillRect(X(ci.lo), y - 9, Math.max(2, X(ci.hi) - X(ci.lo)), 18); c.globalAlpha = 1;
      c.strokeStyle = col; c.lineWidth = 2; c.strokeRect(X(ci.lo), y - 9, Math.max(2, X(ci.hi) - X(ci.lo)), 18);
      c.beginPath(); c.arc(X(ci.p), y, 6, 0, 7); c.fillStyle = col; c.fill(); c.strokeStyle = ink; c.lineWidth = 1.5; c.stroke();
      if (S.revealed) { const tv = k ? S.race.o.pb : S.race.o.pa; c.fillStyle = ink; c.fillRect(X(tv) - 1.5, y - 14, 3, 28); }
    });
    if (S.revealed) { c.fillStyle = ink; c.font = "700 10px Nunito, sans-serif"; c.textAlign = "right"; c.fillText("black tick = true rate", CW - R, 12); }
  }
  function drawP() {
    const c = pc, sm = runner(), h = sm.pHist, L = 40, R = 10, T = 10, B = 22, ink = ML.cssVar("--ink"), muted = ML.cssVar("--muted"), bad = ML.cssVar("--bad"), line = ML.cssVar("--line");
    c.clearRect(0, 0, PW, PH);
    // log scale from 1 down to 0.001
    const Y = (p) => T + (Math.min(3, -Math.log10(Math.max(1e-3, p))) / 3) * (PH - T - B);
    const nmax = Math.max(500, S.race.n), X = (n) => L + (n / nmax) * (PW - L - R);
    c.font = "700 10px Nunito, sans-serif"; c.textAlign = "right"; c.fillStyle = muted; c.strokeStyle = line; c.lineWidth = 1;
    for (const p of [1, 0.1, 0.01, 0.001]) { c.fillText(String(p), L - 4, Y(p) + 3); c.beginPath(); c.moveTo(L, Y(p)); c.lineTo(PW - R, Y(p)); c.stroke(); }
    c.fillStyle = bad; c.globalAlpha = 0.08; c.fillRect(L, Y(0.05), PW - L - R, PH - B - Y(0.05)); c.globalAlpha = 1;
    c.strokeStyle = bad; c.lineWidth = 2; c.setLineDash([6, 4]); c.beginPath(); c.moveTo(L, Y(0.05)); c.lineTo(PW - R, Y(0.05)); c.stroke(); c.setLineDash([]);
    c.fillStyle = bad; c.textAlign = "left"; c.fillText("0.05: \"winner!\" line", L + 4, Y(0.05) - 4);
    if (S.stop === "plan") { const xp = S.plan / Math.max(0.01, S.mode === "bandit" ? 0.5 : Math.min(S.race.o.split, 1 - S.race.o.split)); if (xp <= nmax) { c.strokeStyle = ink; c.setLineDash([2, 4]); c.beginPath(); c.moveTo(X(xp), T); c.lineTo(X(xp), PH - B); c.stroke(); c.setLineDash([]); c.fillStyle = ink; c.fillText("plan", X(xp) + 3, T + 10); } }
    if (h.length > 1) {
      const step = Math.max(1, Math.floor(h.length / 700));
      c.strokeStyle = ML.cssVar("--accent"); c.lineWidth = 2; c.beginPath();
      for (let i = 0; i < h.length; i += step) { const x = X((i + 1) * 5), y = Y(h[i]); i ? c.lineTo(x, y) : c.moveTo(x, y); }
      c.stroke();
    }
    c.fillStyle = muted; c.textAlign = "center"; c.fillText("players so far →", (L + PW) / 2, PH - 6);
  }
  function drawGrid(ctx, key) {
    const c = ctx, res = S.peek ? S.peek.res : [], cols = 20, rows = 10, pad = 6, cw = (GW - 2 * pad) / cols, chh = (GH - 2 * pad) / rows;
    c.clearRect(0, 0, GW, GH);
    for (let i = 0; i < 200; i++) {
      const r = res[i], x = pad + (i % cols) * cw, y = pad + Math.floor(i / cols) * chh;
      c.fillStyle = !r ? ML.cssVar("--line") : r[key] ? ML.cssVar("--bad") : ML.cssVar("--muted");
      c.globalAlpha = !r ? 0.5 : r[key] ? 1 : 0.35; c.fillRect(x + 1.5, y + 1.5, cw - 3, chh - 3);
    }
    c.globalAlpha = 1;
  }
  function renderPanel() {
    const R = S.race, s = R.summary(runner()), f = R.summary(R.fixed), b = R.summary(R.bandit);
    $("nusers").textContent = fmtN(R.n);
    $("ra").textContent = s.n[0] ? pct(s.x[0] / s.n[0]) : "-"; $("rb").textContent = s.n[1] ? pct(s.x[1] / s.n[1]) : "-";
    $("na").textContent = `${fmtN(s.n[0])} players · ${s.n[0] ? pct(s.ci[0].lo, 0) + "–" + pct(s.ci[0].hi, 0) : ""}`;
    $("nb").textContent = `${fmtN(s.n[1])} players · ${s.n[1] ? pct(s.ci[1].lo, 0) + "–" + pct(s.ci[1].hi, 0) : ""}`;
    $("pv").textContent = s.n[0] && s.n[1] ? fmtP(s.p) : "-"; $("pv").style.color = s.p < 0.05 ? "var(--bad)" : "";
    $("plan").textContent = fmtN(S.plan);
    $("rg-f").textContent = Math.round(f.regret); $("rg-b").textContent = Math.round(b.regret);
    const v = $("verdict"), small = Math.min(s.n[0], s.n[1]) < 20;
    v.className = "verdict";
    if (small) v.textContent = "Too few players to say anything yet.";
    else if (s.p < 0.05) { const w = s.x[1] / s.n[1] > s.x[0] / s.n[0] ? "B" : "A"; v.textContent = `p < 0.05: "${w} wins!"` + (S.aa && S.revealed ? " (but A and B are identical: fake!)" : S.stop === "plan" && !S.stopped ? " ...but we planned to wait. Don't stop yet!" : ""); v.classList.add(S.aa ? "fake" : "win"); }
    else v.textContent = `p = ${fmtP(s.p)}: no clear winner (yet).`;
    if (S.mode === "bandit") v.textContent += ` Bandit sends ${Math.round(100 * s.shareB)}% of players to B.`;
  }
  function paintTruth() {
    $("truth").textContent = S.revealed ? `True rates: A ${pct(S.race.o.pa)}, B ${pct(S.race.o.pb)}${S.race.o.pa === S.race.o.pb ? " (identical!)" : ""}` : "";
    $("reveal").setAttribute("aria-pressed", S.revealed ? "true" : "false");
    $("reveal").innerHTML = `${ML.icon("eye")} ${S.revealed ? "Hide" : "Reveal"} the true rates`;
  }
  function render(now) { drawLanes(now || performance.now()); drawCI(); drawP(); renderPanel(); }

  // ---------- challenges ----------
  const hit = (key, msg) => { if (S.hits[key]) return; S.hits[key] = 1; $("c-" + key).classList.add("done"); ML.toast(msg); ML.say(`<b>Challenge done!</b> ${msg}`); if (Object.keys(S.hits).length === 4) ML.confetti(50); };
  function checks() {
    const R = S.race, sm = runner();
    if (S.aa && sm.n[0] >= 20 && sm.n[1] >= 20 && sm.p < 0.05) hit("fake", `Caught one! p = ${fmtP(sm.p)} after ${fmtN(R.n)} players, yet A and B are exactly the same. Pure luck.`);
    if (S.mode === "bandit" && R.o.pa !== R.o.pb && R.n >= 2000 && R.bandit.regret < R.fixed.regret) hit("bandit", `After ${fmtN(R.n)} players the bandit missed ${Math.round(R.bandit.regret)} clicks; the fixed split missed ${Math.round(R.fixed.regret)}.`);
  }

  // ---------- loop ----------
  function frame(now) {
    const dt = Math.min(0.1, (now - (S.last || now)) / 1000); S.last = now;
    if (S.playing) {
      S.carry += dt * S.speed; const k = Math.floor(S.carry); S.carry -= k;
      if (k) { step(k); checks(); }
    }
    render(now);
    if (S.playing || S.parts.some((p) => now - p.born < 1300)) requestAnimationFrame(frame); else S.anim = false;
  }
  function kick() { if (!S.anim) { S.anim = true; S.last = 0; requestAnimationFrame(frame); } }
  function resume() {
    if (S.stopped) { S.stopped = false; if (S.stop !== "never") { S.stop = "never"; $("stop").value = "never"; ML.say("The race was stopped, so I switched to <b>Keep going</b>. Watch whether the winner holds up!"); } }
  }
  function play() {
    resume();
    S.playing = true; $("play").innerHTML = `${ML.icon("pause")} Pause`; kick();
  }
  function stop() { S.playing = false; $("play").innerHTML = `${ML.icon("play")} Play`; }

  $("play").addEventListener("click", () => (S.playing ? stop() : play()));
  $("more").addEventListener("click", () => { resume(); step(500); checks(); render(); kick(); });
  $("newrace").addEventListener("click", () => { stop(); S.seed++; newRace(); render(); ML.say(S.aa ? "A new A/A race: A and B are secretly identical. Any winner is fake!" : "A new race with new secret click rates. Press <b>Play</b>."); });
  $("mode").addEventListener("click", (e) => {
    const b = e.target.closest("[data-v]"); if (!b) return; S.mode = b.dataset.v;
    $("mode").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b ? "true" : "false"));
    $("split-field").hidden = S.mode === "bandit";
    $("mode-note").textContent = S.mode === "bandit" ? "Bandit (Thompson sampling): each player goes to whichever model looks better, with a bit of luck mixed in. Same players as the fixed race." : "Fixed split: a coin flip sends each player to A or B.";
    ML.say(S.mode === "bandit" ? "Bandit view: I send more players to whoever is winning so far. Compare the missed clicks with the fixed split!" : "Fixed split view: a fair coin flip for every player.");
    render();
  });
  ML.bindRange("#split", (v) => v + "%", (v) => { if (S.race) { S.race.o.split = v / 100; render(); } });
  ML.bindRange("#speed", (v) => ["", "slow", "normal", "fast", "zoom"][v], (v) => { S.speed = SPEEDS[v]; });
  $("stop").addEventListener("change", (e) => {
    S.stop = e.target.value; render();
    ML.say(S.stop === "peek" ? "Peeking mode: I stop the race the very first moment p drops below 0.05. Sounds clever... try it in an A/A test." : S.stop === "plan" ? `Planned mode: I stop once each group has ${fmtN(S.plan)} players, and only then decide.` : "Keep going: no stopping. Watch the p-value wander.");
  });
  $("aa").addEventListener("change", (e) => {
    S.aa = e.target.checked; stop(); newRace(); render();
    ML.say(S.aa ? "A/A test: A and B are now <b>exactly the same</b>. Any winner you see is luck. Try <b>As soon as p &lt; 0.05</b> and press Play!" : "Back to a real race: B might be better, worse, or a little different.");
  });
  $("reveal").addEventListener("click", () => { S.revealed = !S.revealed; paintTruth(); render(); });

  // sample-size calculator
  function calc() {
    const base = +$("base").value / 100, mde = +$("mde").value / 100, p2 = Math.min(0.99, base + mde);
    S.calc = C.sampleSize(base, p2, 0.05, 0.8);
    $("nsize").textContent = fmtN(S.calc); $("ntotal").textContent = fmtN(2 * S.calc);
  }
  ML.bindRange("#base", (v) => v + "%", calc);
  ML.bindRange("#mde", (v) => "+" + v + " pts", calc);
  $("useplan").addEventListener("click", () => {
    S.plan = S.calc; S.stop = "plan"; $("stop").value = "plan"; render();
    const base = +$("base").value, mde = +$("mde").value;
    ML.say(`Planned: ${fmtN(S.plan)} players in each group. I will only judge the race once both groups get there.`);
    if (base === 10 && mde === 2) hit("size", `To spot 10% → 12% you need ${fmtN(S.plan)} players per group, ${fmtN(2 * S.plan)} in total. Small wins need big crowds!`);
  });

  // peeking experiment
  $("runpeek").addEventListener("click", () => {
    if (S.peekTimer) return;
    S.peekRun++; const r = C.rng(1000 + S.peekRun), res = []; S.peek = { res };
    $("runpeek").disabled = true;
    const tick = () => {
      const chunk = reduce ? 200 : 8;
      for (let i = 0; i < chunk && res.length < 200; i++) res.push(C.runAA(r, 0.1, 1000, 25, 0.05));
      const fp = res.filter((x) => x.peekSig).length, ff = res.filter((x) => x.fixedSig).length;
      $("fpr-peek").textContent = `${fp} of ${res.length} (${pct(fp / res.length, 0)})`; $("fpr-fixed").textContent = `${ff} of ${res.length} (${pct(ff / res.length, 0)})`;
      drawGrid(gp, "peekSig"); drawGrid(gf, "fixedSig");
      if (res.length < 200) { S.peekTimer = requestAnimationFrame(tick); return; }
      S.peekTimer = 0; $("runpeek").disabled = false; $("runpeek").innerHTML = `${ML.icon("repeat")} Run 200 more`;
      ML.say(`Out of 200 races where A and B were identical, peeking found a fake winner <b>${fp}</b> times (${pct(fp / 200, 0)}). Checking once at the end: <b>${ff}</b> times (${pct(ff / 200, 0)}), close to the promised 5%.`);
      if (fp / 200 > 0.1) hit("peek", `Peeking cried wolf in ${pct(fp / 200, 0)} of the A/A races, way over 5%.`);
    };
    S.peekTimer = requestAnimationFrame(tick);
  });

  const redraw = () => { render(); drawGrid(gp, "peekSig"); drawGrid(gf, "fixedSig"); };
  new MutationObserver(redraw).observe(document.body, { attributes: true, attributeFilter: ["data-theme", "class"] });
  document.addEventListener("themechange", redraw); window.addEventListener("load", redraw);
  if (reduce) { $("speed").value = 3; $("speed").dispatchEvent(new Event("input")); }
  newRace(); calc(); S.plan = S.calc; redraw();
})();
