// Model Factory page. Simulation logic lives in ops-deploy-core.js (DeployCore).
(function () {
  const C = window.DeployCore, $ = (id) => document.getElementById(id);
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const BEST_KEY = "ops-deploy-best";
  const STRAT_HINT = {
    bigbang: "Everyone gets the new model at once. Fast, but a bad model hurts everybody and switching back takes 6 hours.",
    canary: "A few users try it first for a day. If the alarms stay quiet it goes to everyone.",
    shadow: "It answers a secret copy of the traffic. Users never see its answers, so nobody gets hurt. You press Promote when you trust it.",
    bluegreen: "Everyone switches at once, but the old model stays warm so switching back is instant.",
  };
  const S = { sim: null, seed: 1, running: false, speed: 9, acc: 0, firsts: {}, hits: {}, parts: [], lastT: -1, flash: 0, raceDone: null, shipIncidents: 0, pol: null };
  const pct = (v, d = 0) => (v * 100).toFixed(d) + "%";
  const hhmm = (t) => String(t % 24).padStart(2, "0") + ":00";

  // ---------- canvases (logical size depends on width) ----------
  let F = { W: 760, H: 360 }, Dd = { W: 760, H: 210 }, fx, dx, rx;
  function sizeCanvases() {
    const w = $("factory").parentElement.clientWidth || 760, narrow = w < 560;
    F = narrow ? { W: 380, H: 470, narrow } : { W: 760, H: 360, narrow };
    Dd = narrow ? { W: 380, H: 480, narrow } : { W: 760, H: 210, narrow };
    $("factory").style.aspectRatio = `${F.W} / ${F.H}`; $("dash").style.aspectRatio = `${Dd.W} / ${Dd.H}`;
    fx = ML.setupCanvas($("factory"), F.W, F.H).ctx; dx = ML.setupCanvas($("dash"), Dd.W, Dd.H).ctx;
    rx = ML.setupCanvas($("racecv"), 420, 220).ctx;
    S.parts = [];
  }

  // ---------- policy from the controls ----------
  function readPolicy() {
    const strat = $("strat").querySelector("button.on");
    return {
      strategy: strat ? strat.dataset.s : "bigbang", canary: +$("canary").value / 100,
      gate: $("gate").checked, autoRollback: $("auto").checked, dataChecks: $("checks").checked, ask: $("ask").checked,
      slo: { err: +$("slo-err").value / 100, p95: +$("slo-p95").value, acc: +$("slo-acc").value / 100 },
      human: false, reaction: 8,
    };
  }
  function applyPolicy() {
    S.pol = readPolicy();
    if (S.sim) { Object.assign(S.sim.policy, S.pol, { slo: S.pol.slo, human: false }); if (!S.pol.ask && S.sim.pending) { S.sim.pending = null; } }
    $("canary-field").style.display = S.pol.strategy === "canary" ? "" : "none";
    $("strat-hint").textContent = STRAT_HINT[S.pol.strategy];
    syncShipSeg(); drawDash(); renderShip();
  }
  function setStrat(s) {
    for (const host of [$("strat"), $("ship-strat")]) host.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.s === s));
    applyPolicy();
  }
  function syncShipSeg() { const s = S.pol.strategy; $("ship-strat").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.s === s)); }
  function setPreset(name) {
    const p = C.PRESETS[name];
    $("gate").checked = p.gate; $("auto").checked = p.autoRollback; $("checks").checked = p.dataChecks;
    $("canary").value = Math.round(p.canary * 100); $("slo-err").value = p.slo.err * 100; $("slo-p95").value = p.slo.p95; $("slo-acc").value = Math.round(p.slo.acc * 100);
    ["canary", "slo-err", "slo-p95", "slo-acc"].forEach((id) => $(id).dispatchEvent(new Event("input")));
    setStrat(p.strategy);
    ML.say(name === "yolo" ? "YOLO rules: ship to everyone at once, no extra tests, no automatic safety net. Exciting... for the wrong reasons." : "Careful rules: a 10% canary, the eval gate, auto-rollback and data checks. Watch how few outages you get.");
  }

  // ---------- game flow ----------
  function newGame(seed) {
    stop();
    S.seed = seed || 1 + Math.floor(Math.random() * 99999);
    S.pol = readPolicy();
    S.sim = C.createSim(S.seed, S.pol);
    S.lastT = -1; S.shipIncidents = 0; S.parts = []; S.yoloScore = null;
    $("log").innerHTML = "";
    addLog({ t: 0, kind: "day", msg: `Factory #${S.seed} opens. <b>v1</b> serves everyone.` });
    refresh(true);
  }
  function stop() { S.running = false; $("go").innerHTML = `${ML.icon("play")} Go`; }
  function start() {
    if (!S.sim || S.sim.over) newGame();
    if (S.sim.pending) { ML.say(`First decide what to do with <b>${S.sim.pending.name}</b>: ship it or bin it.`); flashShip(); return; }
    S.running = true; $("go").innerHTML = `${ML.icon("pause")} Pause`;
  }
  function flashShip() { const el = $("shipcard"); el.classList.remove("shake"); void el.offsetWidth; el.classList.add("shake"); }

  function stepHours(n) {
    for (let i = 0; i < n && S.running; i++) {
      const ev = C.tick(S.sim);
      ev.forEach(handle);
      if (S.sim.over || S.sim.pending) { stop(); break; }
    }
    refresh();
  }
  function pauseFor(key) { if (S.firsts[key]) return false; S.firsts[key] = 1; stop(); return true; }
  function handle(e) {
    const sim = S.sim, p = sim.policy;
    if (!e.quiet) addLog(e);
    switch (e.kind) {
      case "pipe":
        if (!S.firsts.pipe) { S.firsts.pipe = 1; ML.say("A new model is being made! The crate moves along the line: <b>Data</b> (collect examples), <b>Train</b> (learn from them), <b>Test</b> (quiz it on examples it never saw)."); }
        break;
      case "registry":
        if (!S.firsts.reg) { S.firsts.reg = 1; ML.say(`<b>${e.v.name}</b> passed and went on <b>the shelf</b>. Real teams call it a <b>model registry</b>: every version keeps its scores, a fingerprint of its data and its settings, so any version can be found and brought back.`); }
        break;
      case "pending":
        ML.say(`<b>${e.v.name}</b> is ready! Its quiz score is <b>${pct(e.v.off)}</b> (live model ${sim.prod.name}: ${pct(sim.prod.off)}). Pick how to ship it below, then press <b>Ship it</b>.${p.strategy === "bigbang" && !S.firsts.pend2 ? " Tip: Canary tries it on a few users first." : ""}`);
        S.firsts.pend2 = 1;
        break;
      case "ship": S.shipIncidents = sim.incidents; break;
      case "gate":
        ML.say(`${e.msg} ${e.gateKind === "leaky" ? "That model was <b>peeking</b>: an answer sneaked into its training clues, so the old quiz looked amazing. Brand-new data showed the truth." : ""}`);
        if (e.gateKind === "leaky") hit("gate", "The eval gate's surprise quiz caught a leaky model. It never reached a single user.");
        break;
      case "spike":
        if (!S.firsts.spike) { S.firsts.spike = 1; ML.say("<b>Traffic spike!</b> Lots more users. Answers get slower for a while. A slow model could start timing out."); }
        break;
      case "nulls":
        ML.say(e.msg); if (!p.dataChecks) pauseFor("nulls");
        break;
      case "alert": ML.toast(`${ML.icon("info")} ${e.msg}`); break;
      case "rollback":
        if (e.auto) ML.say(`<b>Auto-rollback!</b> ${e.v.name} broke an alarm line for 3 hours in a row, so the factory pulled it by itself. ${sim.deploy && sim.deploy.strategy === "canary" ? `Only ${pct(sim.deploy.share)} of users ever saw it.` : ""}`);
        break;
      case "rolledback":
        if (e.kind2 && e.kind2 !== "good" && sim.incidents === S.shipIncidents) hit("catch", `${e.v.name} was ${C.KIND_INFO[e.kind2]}. You pulled it before it caused an outage.`);
        else if (e.kind2 === "good") ML.say(`Hmm, <b>${e.v.name}</b> was actually a good model. A wobbly dashboard (or a broken data pipe) fooled the alarm. Small canaries wobble more.`);
        break;
      case "incident":
        S.flash = 1; ML.toast(`${ML.icon("x")} OUTAGE!`, 2600);
        if (!S.firsts.inc) {
          S.firsts.inc = 1; stop();
          const d = sim.deploy, culprit = d && d.strategy !== "shadow" ? d.v : sim.prod.kind !== "good" ? sim.prod : null;
          ML.say(`<b>Outage!</b> ${culprit ? `${culprit.name} looked good in tests but is ${C.KIND_INFO[culprit.kind]}. ` : ""}${sim.nulls > 0 && !p.dataChecks ? "Broken data is making every model guess blind. " : ""}Press <b>Rollback</b> or <b>Fix data pipe</b>. Next time, try a <b>canary</b> with <b>auto-rollback</b> (or press <b>Careful rules</b>).`);
        } else ML.say(e.msg);
        break;
      case "promote-ready": ML.say(e.msg); break;
      case "promote": if (!S.firsts.prom) { S.firsts.prom = 1; ML.say(`${e.msg} Its data fingerprint and settings are on the shelf, in case we ever need to find out what went into it.`); } break;
      case "day":
        if (sim.streak >= 7) hit("streak", `${sim.streak} days in a row with no outage. A calm factory is a happy factory.`);
        break;
      case "over": gameOver(); break;
    }
  }
  function gameOver() {
    const sim = S.sim, sc = C.score(sim);
    const yolo = C.runGame(S.seed, C.PRESETS.yolo).score; S.yoloScore = yolo;
    const best = ML.store.get(BEST_KEY, null), isBest = best === null || sc > best;
    if (isBest) ML.store.set(BEST_KEY, sc);
    if (sc > yolo) hit("beat", `You scored ${sc}. YOLO rules in this same factory score ${yolo}.`);
    ML.say(`<b>30 days done!</b> Score <b>${sc}</b> with ${sim.incidents} outage${sim.incidents === 1 ? "" : "s"}. YOLO rules in this exact factory: <b>${yolo}</b>.${isBest ? " New best!" : ""} Press <b>New game</b> to try another factory.`);
    if (isBest || sc > yolo) ML.confetti(50);
  }
  const hit = (key, msg) => {
    if (S.hits[key]) return; S.hits[key] = 1; $("c-" + key).classList.add("done"); ML.toast(`${ML.icon("check")} Challenge done!`);
    setTimeout(() => ML.say(`<b>Challenge done!</b> ${msg}`), 50);
    if (Object.keys(S.hits).length === 4) ML.confetti(60);
  };

  // ---------- diary ----------
  function addLog(e) {
    const cls = { incident: "bad", nulls: "bad", alert: "warn", spike: "warn", gate: "good", rollback: "warn", rolledback: "good", promote: "good", recovered: "good", fixed: "good" }[e.kind] || "";
    const li = document.createElement("li"); li.className = cls;
    li.innerHTML = `<small>D${Math.floor(e.t / 24) + 1} ${hhmm(e.t)}</small>${e.msg}`;
    const log = $("log"); log.prepend(li);
    while (log.children.length > 40) log.lastChild.remove();
  }

  // ---------- refresh text + tables ----------
  function refresh(force) {
    const sim = S.sim; if (!sim) return;
    $("day").textContent = Math.min(C.DAYS, Math.floor(sim.t / 24) + 1); $("hour").textContent = sim.over ? "done" : hhmm(sim.t);
    $("st-score").textContent = C.score(sim); $("st-streak").textContent = sim.streak; $("st-inc").textContent = sim.incidents;
    const last = sim.hist[sim.hist.length - 1]; $("st-happy").textContent = last ? pct(last.happy) : "-";
    const best = ML.store.get(BEST_KEY, null); $("st-best").textContent = best === null ? "-" : best;
    const D = sim.deploy;
    $("promote").disabled = !D || D.rb >= 0; $("rollback").disabled = !((D && D.rb < 0) || (!D && !sim.restore && sim.prevProd && sim.prevProd.status === "retired"));
    $("fix").disabled = !(sim.nulls > 0 && !sim.policy.dataChecks);
    if (force || sim.t !== S.lastT) { S.lastT = sim.t; renderReg(); drawDash(); renderShip(); }
  }
  function renderShip() {
    const sim = S.sim, v = sim && sim.pending, el = $("shipcard");
    el.classList.toggle("show", !!v);
    if (!v) return;
    $("ship-title").textContent = `${v.name} is ready to ship!`;
    $("ship-facts").innerHTML = `Old quiz: <b>${pct(v.off, 1)}</b> (live ${sim.prod.name}: ${pct(sim.prod.off, 1)})${v.gateUsed ? ` · surprise quiz <b>${pct(v.fresh, 1)}</b> · stopwatch ~${v.speed} ms` : " · no surprise quiz (eval gate off)"}`;
    const s = S.pol.strategy;
    $("ship-hint").textContent = STRAT_HINT[s] + (s === "canary" ? ` Canary size: ${Math.round(S.pol.canary * 100)}% (slider in Your rules).` : "");
  }
  const STATUS_TXT = { production: "live for all", canary: "canary", shadow: "shadow", live: "rolling out", registered: "on the shelf", rejected: "binned", "rolled back": "rolled back", retired: "retired", training: "in the factory", skipped: "skipped" };
  function renderReg() {
    const sim = S.sim, rows = sim.versions.slice().reverse().slice(0, 9).map((v) => {
      const st = v.status === "rolled back" ? "rolled" : v.status;
      const show = v.tested;
      return `<tr><td><b>${v.name}</b></td><td><span class="st ${st}">${STATUS_TXT[v.status] || v.status}</span><span class="note">${v.note || ""}</span></td>
        <td class="n">${show ? pct(v.off, 1) : "…"}</td><td class="n">${show && v.gateUsed !== false ? pct(v.fresh, 1) : "–"}</td><td class="n">${show && v.gateUsed !== false ? (v.speed || Math.round(v.lat * 2.3)) + " ms" : "–"}</td>
        <td class="n">${v.hash}</td><td class="n">lr ${v.params.lr} · depth ${v.params.depth} · ${v.params.trees} trees</td></tr>`;
    }).join("");
    $("reg").innerHTML = `<thead><tr><th>Model</th><th>Status</th><th>Old quiz</th><th>Surprise quiz</th><th>Stopwatch p95</th><th>Data fingerprint</th><th>Settings</th></tr></thead><tbody>${rows}</tbody>`;
  }

  // ---------- factory drawing ----------
  const STN = [["Data", "data"], ["Train", "train"], ["Test", "eval"], ["Shelf", "reg"], ["Ship", "ship"], ["Watch", "watch"]];
  function stations() {
    const pad = 12, out = [];
    if (!F.narrow) { const gap = 14, bw = (F.W - 2 * pad - 5 * gap) / 6; for (let i = 0; i < 6; i++) out.push({ x: pad + i * (bw + gap), y: 12, w: bw, h: 92 }); }
    else { const gap = 12, bw = (F.W - 2 * pad - 2 * gap) / 3; for (let i = 0; i < 6; i++) out.push({ x: pad + (i % 3) * (bw + gap), y: 12 + Math.floor(i / 3) * 104, w: bw, h: 92 }); }
    return out;
  }
  function rrect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function area() { const top = F.narrow ? 230 : 128; return { x: 12, y: top, w: F.W - 24, h: F.H - top - 10 }; }
  function servers() {
    const A = area(), w = F.narrow ? 150 : 210, h = (A.h - 16) / 2;
    return { prod: { x: A.x + A.w - w, y: A.y + 4, w, h }, cand: { x: A.x + A.w - w, y: A.y + 12 + h, w, h }, crowd: { x: A.x + 8, y: A.y + 10, w: F.narrow ? 70 : 120, h: A.h - 20 } };
  }
  function drawFactory() {
    const c = fx, sim = S.sim; if (!c || !sim) return;
    const ink = ML.cssVar("--ink"), muted = ML.cssVar("--muted"), line = ML.cssVar("--line"), card = ML.cssVar("--card"), acc = ML.cssVar("--accent"), warn = ML.cssVar("--warn"), bad = ML.cssVar("--bad"), good = ML.cssVar("--good");
    c.clearRect(0, 0, F.W, F.H);
    const st = stations(), P = sim.pipe, D = sim.deploy, last = sim.hist[sim.hist.length - 1];
    // belt
    c.strokeStyle = line; c.lineWidth = 6; c.lineCap = "round";
    c.beginPath();
    if (!F.narrow) { c.moveTo(st[0].x + 10, 96); c.lineTo(st[5].x + st[5].w - 10, 96); }
    else { c.moveTo(st[0].x + 10, 96); c.lineTo(st[2].x + st[2].w - 10, 96); c.moveTo(st[3].x + 10, 200); c.lineTo(st[5].x + st[5].w - 10, 200); }
    c.stroke();
    const activeStage = P ? P.stage : -1;
    st.forEach((b, i) => {
      const [name] = STN[i];
      const on = i === activeStage || (i === 3 && sim.queue) || (i === 4 && D) || (i === 5 && sim.alertOn);
      rrect(c, b.x, b.y, b.w, b.h - 14, 12); c.fillStyle = card; c.fill(); c.lineWidth = on ? 3 : 2; c.strokeStyle = i === 5 && sim.alertOn ? bad : on ? acc : line; c.stroke();
      c.fillStyle = ink; c.font = "700 13px Fredoka, Nunito, sans-serif"; c.textAlign = "center"; c.fillText(name, b.x + b.w / 2, b.y + 18);
      c.font = "700 10px Nunito, sans-serif"; c.fillStyle = muted;
      let sub = "";
      if (i < 3 && P && P.stage === i) sub = P.v.name + " · " + Math.round(100 * (1 - P.left / P.total)) + "%";
      else if (i < 3) sub = "idle";
      if (i === 3) sub = sim.queue ? sim.queue.name + " waiting" : sim.versions.length + " versions";
      if (i === 4) sub = D ? `${D.v.name} · ${{ bigbang: "big-bang", canary: "canary " + Math.round(D.share * 100) + "%", shadow: "shadow", bluegreen: "blue/green" }[D.strategy]}` : sim.restore ? "restoring " + sim.restore.v.name : sim.prod.name + " live";
      if (i === 5) sub = sim.alertOn ? "ALARM!" : "all quiet";
      if (i === 5) c.fillStyle = sim.alertOn ? bad : good;
      c.fillText(sub, b.x + b.w / 2, b.y + 34);
      // progress bar
      if (i < 3 && P && P.stage === i) { const pw = b.w - 20; c.fillStyle = line; c.fillRect(b.x + 10, b.y + 44, pw, 7); c.fillStyle = acc; c.fillRect(b.x + 10, b.y + 44, pw * (1 - P.left / P.total), 7); }
      if (i === 4 && D) { const pw = b.w - 20, f = Math.min(1, D.age / C.WINDOW); c.fillStyle = line; c.fillRect(b.x + 10, b.y + 44, pw, 7); c.fillStyle = D.rb >= 0 ? bad : warn; c.fillRect(b.x + 10, b.y + 44, pw * (D.rb >= 0 ? 1 : f), 7); c.fillStyle = muted; c.fillText(D.rb >= 0 ? "rolling back" : "watched " + D.age + "/24 h", b.x + b.w / 2, b.y + 64); }
      if (i === 5 && last) { c.fillStyle = muted; c.fillText(`err ${pct(last.over.err, 1)} · ${Math.round(last.over.p95)} ms`, b.x + b.w / 2, b.y + 52); c.fillText(`thumbs ${pct(last.over.acc)}`, b.x + b.w / 2, b.y + 66); }
      if (i === 3 && sim.queue) { drawCrate(c, b.x + b.w / 2, b.y + 56, sim.queue.name, warn, ink); }
      if (i < 3 && P && P.stage === i) drawCrate(c, b.x + 10 + (b.w - 20) * (1 - P.left / P.total), b.y + 70, P.v.name, warn, ink);
      if (i === 0) { // live data pipe status
        if (sim.nulls > 0) { c.fillStyle = sim.policy.dataChecks ? good : bad; c.fillText(sim.policy.dataChecks ? "nulls caught" : "NULLS!", b.x + b.w / 2, b.y + 66); }
      }
    });
    // eval gate barrier between Test and Shelf
    const g = F.narrow ? { x: st[2].x + st[2].w + 2, y: 40 } : { x: st[2].x + st[2].w + 2, y: 40 };
    if (sim.policy.gate) { c.fillStyle = good; for (let k = 0; k < 4; k++) c.fillRect(g.x, g.y + k * 11, 10, 6); c.fillStyle = muted; c.font = "700 9px Nunito, sans-serif"; c.textAlign = "center"; c.fillText("gate", g.x + 5, g.y + 52); }
    // rollback arrow from Watch back to Ship
    if (D && D.rb >= 0 || sim.restore) { const a = st[5], b = st[4]; c.strokeStyle = bad; c.lineWidth = 3; c.beginPath(); c.moveTo(a.x + a.w / 2, a.y + a.h - 10); c.quadraticCurveTo((a.x + b.x + b.w) / 2, a.y + a.h + 8, b.x + b.w / 2, b.y + b.h - 10); c.stroke(); }

    // ---- users and servers ----
    const A = area(), sv = servers();
    rrect(c, A.x, A.y, A.w, A.h, 14); c.strokeStyle = line; c.lineWidth = 2; c.setLineDash([5, 5]); c.stroke(); c.setLineDash([]);
    // crowd
    c.font = "700 11px Nunito, sans-serif"; c.textAlign = "left"; c.fillStyle = muted; c.fillText(sim.load > 1.5 ? "users ×2.6 (spike!)" : "users", sv.crowd.x, sv.crowd.y + 2);
    const nCrowd = sim.load > 1.5 ? 34 : 16;
    for (let k = 0; k < nCrowd; k++) { const cx = sv.crowd.x + 8 + ((k * 37) % (sv.crowd.w - 16)), cy = sv.crowd.y + 16 + ((k * 53) % (sv.crowd.h - 26)); c.beginPath(); c.arc(cx, cy, 4.5, 0, 7); c.fillStyle = ML.cssVar("--ink-2"); c.globalAlpha = 0.35; c.fill(); c.globalAlpha = 1; }
    drawServer(c, sv.prod, sim.prod.name + " (live)", acc, last, "over", D && D.strategy !== "shadow" ? 1 - D.share : 1);
    if (D) drawServer(c, sv.cand, D.v.name + (D.strategy === "shadow" ? " (shadow: answers hidden)" : " (new)"), warn, last, "cand", D.strategy === "shadow" ? 0 : D.share, D.strategy === "shadow");
    else if (sim.restore) drawServer(c, sv.cand, "restoring " + sim.restore.v.name, bad, null, null, 0);
    else { rrect(c, sv.cand.x, sv.cand.y, sv.cand.w, sv.cand.h, 12); c.strokeStyle = line; c.lineWidth = 2; c.setLineDash([4, 4]); c.stroke(); c.setLineDash([]); c.fillStyle = muted; c.textAlign = "center"; c.fillText("no new model out", sv.cand.x + sv.cand.w / 2, sv.cand.y + sv.cand.h / 2 + 4); }
    // particles
    for (const p of S.parts) { c.beginPath(); c.arc(p.x, p.y, p.r, 0, 7); c.fillStyle = p.col === "g" ? good : p.col === "b" ? bad : muted; c.globalAlpha = p.ghost ? 0.35 : p.prog > 1 ? Math.max(0, 1.6 - p.prog) : 1; c.fill(); c.globalAlpha = 1; }
    if (reduce) { // static split bar instead of moving dots
      const share = D && D.strategy !== "shadow" ? D.share : 0, bx = sv.crowd.x + sv.crowd.w + 14, bw = sv.prod.x - bx - 14, by = A.y + A.h / 2 - 8;
      c.fillStyle = acc; c.fillRect(bx, by, bw * (1 - share), 16); c.fillStyle = warn; c.fillRect(bx + bw * (1 - share), by, bw * share, 16);
      c.fillStyle = muted; c.textAlign = "center"; c.fillText(`${pct(1 - share)} live · ${pct(share)} new`, bx + bw / 2, by + 32);
    }
    if (S.flash > 0) { c.strokeStyle = bad; c.lineWidth = 8; c.globalAlpha = S.flash; c.strokeRect(4, 4, F.W - 8, F.H - 8); c.globalAlpha = 1; c.fillStyle = bad; c.font = "700 28px Fredoka, sans-serif"; c.textAlign = "center"; c.globalAlpha = S.flash; c.fillText("OUTAGE!", A.x + A.w / 2 - 30, A.y + A.h / 2); c.globalAlpha = 1; }
    if (sim.over) { c.fillStyle = ink; c.globalAlpha = 0.75; rrect(c, F.W / 2 - 150, A.y + A.h / 2 - 34, 300, 64, 14); c.fill(); c.globalAlpha = 1; c.fillStyle = card; c.font = "700 20px Fredoka, sans-serif"; c.textAlign = "center"; c.fillText(`Score ${C.score(sim)}`, F.W / 2, A.y + A.h / 2 - 6); c.font = "700 12px Nunito, sans-serif"; c.fillText(S.yoloScore !== null ? `YOLO in this factory: ${S.yoloScore}` : "", F.W / 2, A.y + A.h / 2 + 16); }
  }
  function drawCrate(c, x, y, label, col, ink) {
    rrect(c, x - 18, y - 11, 36, 22, 5); c.fillStyle = col; c.fill(); c.strokeStyle = ink; c.lineWidth = 2; c.stroke();
    c.fillStyle = ink; c.font = "800 11px Nunito, sans-serif"; c.textAlign = "center"; c.fillText(label, x, y + 4);
  }
  function drawServer(c, b, label, col, last, key, share, ghost) {
    const ink = ML.cssVar("--ink"), muted = ML.cssVar("--muted"), card = ML.cssVar("--card");
    rrect(c, b.x, b.y, b.w, b.h, 12); c.fillStyle = card; c.fill(); c.strokeStyle = col; c.lineWidth = 3; if (ghost) c.setLineDash([6, 4]); c.stroke(); c.setLineDash([]);
    c.fillStyle = ink; c.font = "800 12px Nunito, sans-serif"; c.textAlign = "left"; c.fillText(label.length > 30 && F.narrow ? label.slice(0, 18) + "…" : label, b.x + 10, b.y + 18);
    c.font = "700 11px Nunito, sans-serif"; c.fillStyle = muted;
    c.fillText(ghost ? "copy of all traffic" : `${pct(share)} of users`, b.x + 10, b.y + 34);
    const m = last && key ? (key === "over" ? (last.cand && !last.shadow && last.share > 0 ? null : last.over) : last.cand) : null;
    if (m && b.h > 50) { c.fillText(`thumbs-up ${pct(m.acc)}`, b.x + 10, b.y + 50); c.fillText(`${Math.round(m.p95)} ms · err ${pct(m.err, 1)}`, b.x + 10, b.y + 65); }
  }
  function stepParticles(dt) {
    const sim = S.sim; if (!sim || reduce) return;
    const sv = servers(), D = sim.deploy, shadow = D && D.strategy === "shadow", share = D && !shadow ? D.share : 0;
    if (S.running) {
      const rate = (sim.load > 1.5 ? 26 : 10) * Math.min(3, S.speed / 9) * dt;
      let n = Math.floor(rate) + (Math.random() < rate % 1 ? 1 : 0);
      while (n-- > 0 && S.parts.length < 160) {
        const toCand = D && !shadow && Math.random() < Math.max(share, share > 0 ? 0.04 : 0) ? 1 : 0;
        const v = toCand ? D.v : sim.prod, m = C.trueMetrics(sim, v), r = Math.random();
        const tgt = toCand ? sv.cand : sv.prod;
        const sx = sv.crowd.x + sv.crowd.w - 6, sy = sv.crowd.y + 16 + Math.random() * (sv.crowd.h - 26);
        S.parts.push({ x: sx, y: sy, sx, sy, tx: tgt.x + 8, ty: tgt.y + 12 + Math.random() * (tgt.h - 24), prog: 0, r: 3.5, col: r < m.err ? "e" : r < m.acc + m.err ? "g" : "b" });
        if (shadow && Math.random() < 0.6) { const ty = sv.cand.y + 12 + Math.random() * (sv.cand.h - 24); S.parts.push({ x: sx, y: sy, sx, sy, tx: sv.cand.x + 8, ty, prog: 0, r: 3, col: Math.random() < C.trueMetrics(sim, D.v).acc ? "g" : "b", ghost: true }); }
      }
      for (const p of S.parts) { p.prog += dt * 0.9; const k = Math.min(1, p.prog); p.x = p.sx + (p.tx - p.sx) * k; p.y = p.sy + (p.ty - p.sy) * k - Math.sin(k * Math.PI) * 14; }
      S.parts = S.parts.filter((p) => p.prog < 1.6);
    }
  }

  // ---------- dashboard ----------
  function drawDash() {
    const c = dx, sim = S.sim; if (!c || !sim) return;
    c.clearRect(0, 0, Dd.W, Dd.H);
    const pol = S.pol || sim.policy, H = sim.hist.slice(-72);
    const panels = [
      { title: "Errors", get: (m) => m.err, max: 0.12, thr: pol.slo.err, fmt: (v) => pct(v, 0), lo: false },
      { title: "Answer time (ms)", get: (m) => m.p95, get2: (m) => m.p50, max: 1400, thr: pol.slo.p95, fmt: (v) => Math.round(v), lo: false },
      { title: "Thumbs-up", get: (m) => m.acc, min: 0.4, max: 1, thr: pol.slo.acc, fmt: (v) => pct(v, 0), lo: true },
    ];
    const n = 3, gap = 10;
    panels.forEach((P, i) => {
      const box = Dd.narrow ? { x: 4, y: 4 + i * (Dd.H / n), w: Dd.W - 8, h: Dd.H / n - gap } : { x: 4 + i * (Dd.W / n), y: 4, w: Dd.W / n - gap, h: Dd.H - 8 };
      drawPanel(c, box, P, H, i);
    });
  }
  function drawPanel(c, b, P, H, idx) {
    const muted = ML.cssVar("--muted"), line = ML.cssVar("--line"), acc = ML.cssVar("--accent"), warn = ML.cssVar("--warn"), bad = ML.cssVar("--bad"), ink = ML.cssVar("--ink");
    const L = b.x + 36, R = b.x + b.w - 4, T = b.y + 20, B = b.y + b.h - 16, lo = P.min || 0, hi = P.max;
    const X = (k) => L + (k / 71) * (R - L), Y = (v) => B - (Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo) * (B - T);
    c.font = "800 12px Nunito, sans-serif"; c.fillStyle = ink; c.textAlign = "left"; c.fillText(P.title, b.x + 4, b.y + 12);
    c.font = "700 10px Nunito, sans-serif"; c.fillStyle = muted; c.textAlign = "right";
    [lo, (lo + hi) / 2, hi].forEach((v) => { c.fillText(P.fmt(v), L - 4, Y(v) + 3); c.strokeStyle = line; c.lineWidth = 1; c.beginPath(); c.moveTo(L, Y(v)); c.lineTo(R, Y(v)); c.stroke(); });
    // shading: outages and spikes
    H.forEach((h, k) => {
      const w = (R - L) / 71 + 0.5;
      if (h.outage) { c.fillStyle = bad; c.globalAlpha = 0.18; c.fillRect(X(k) - w / 2, T, w, B - T); }
      else if (h.load > 1.5) { c.fillStyle = warn; c.globalAlpha = 0.1; c.fillRect(X(k) - w / 2, T, w, B - T); }
      if (h.nulls) { c.fillStyle = muted; c.globalAlpha = 0.12; c.fillRect(X(k) - w / 2, B - 5, w, 5); }
      c.globalAlpha = 1;
    });
    // day ticks
    c.textAlign = "center"; c.fillStyle = muted;
    H.forEach((h, k) => { if (h.t % 24 === 0) { c.strokeStyle = line; c.beginPath(); c.moveTo(X(k), T); c.lineTo(X(k), B); c.stroke(); c.fillText("day " + (h.t / 24 + 1), X(k), B + 12); } });
    // threshold
    c.strokeStyle = bad; c.lineWidth = 1.5; c.setLineDash([5, 4]); c.beginPath(); c.moveTo(L, Y(P.thr)); c.lineTo(R, Y(P.thr)); c.stroke(); c.setLineDash([]);
    const series = (get, key, col, dash, width) => {
      c.strokeStyle = col; c.lineWidth = width; c.setLineDash(dash); c.lineJoin = "round"; c.beginPath(); let on = false;
      H.forEach((h, k) => { const m = h[key]; if (!m) { on = false; return; } const y = Y(get(m)); if (on) c.lineTo(X(k), y); else { c.moveTo(X(k), y); on = true; } });
      c.stroke(); c.setLineDash([]);
    };
    if (P.get2) series(P.get2, "over", acc, [2, 3], 1.5);
    series(P.get, "over", acc, [], 2.5);
    series(P.get, "cand", warn, [6, 3], 2);
    const lastH = H[H.length - 1];
    if (lastH) { c.textAlign = "right"; c.font = "800 11px Nunito, sans-serif"; c.fillStyle = acc; c.fillText(P.fmt(P.get(lastH.over)) + (P.get2 ? " p95" : ""), R, b.y + 12); }
    if (idx === 1) { c.textAlign = "left"; c.font = "700 9px Nunito, sans-serif"; c.fillStyle = muted; c.fillText("solid p95, dotted p50", L + 4, T + 10); }
  }

  // ---------- factory race ----------
  function runRace() {
    $("race").disabled = true; $("race").innerHTML = `${ML.icon("clock")} Racing…`;
    setTimeout(() => {
      const seeds = Array.from({ length: 30 }, (_, i) => 1000 + i * 7);
      const you = Object.assign({}, readPolicy(), { human: true, reaction: 8, ask: false });
      S.raceDone = [["YOLO", C.race(C.PRESETS.yolo, seeds)], ["Careful", C.race(C.PRESETS.careful, seeds)], ["Your rules", C.race(you, seeds)]];
      drawRace();
      const [y, ca, me] = S.raceDone.map((r) => r[1]);
      ML.say(`Race over! Average score: YOLO <b>${Math.round(y.score)}</b> (${y.incidents.toFixed(1)} outages), Careful <b>${Math.round(ca.score)}</b> (${ca.incidents.toFixed(1)} outages), your rules <b>${Math.round(me.score)}</b> (${me.incidents.toFixed(1)} outages).`);
      $("race").disabled = false; $("race").innerHTML = `${ML.icon("repeat")} Race again`;
    }, 30);
  }
  function drawRace() {
    const c = rx, W = 420, H = 220; c.clearRect(0, 0, W, H);
    const muted = ML.cssVar("--muted"), ink = ML.cssVar("--ink"), bad = ML.cssVar("--bad");
    if (!S.raceDone) { c.fillStyle = muted; c.font = "700 13px Nunito, sans-serif"; c.textAlign = "center"; c.fillText("Press Race to compare rules", W / 2, H / 2); return; }
    const cols = [bad, ML.cssVar("--good"), ML.cssVar("--accent")], max = 3000, L = 92, R = W - 16;
    S.raceDone.forEach(([name, r], i) => {
      const y = 20 + i * 64, w = Math.max(0, r.score) / max * (R - L);
      c.fillStyle = ink; c.font = "800 13px Nunito, sans-serif"; c.textAlign = "right"; c.fillText(name, L - 8, y + 18);
      c.fillStyle = cols[i]; c.fillRect(L, y + 4, w, 22);
      c.fillStyle = ink; c.textAlign = "left"; c.fillText(Math.round(r.score) + " pts", Math.min(L + w + 6, R - 60), y + 20);
      c.fillStyle = muted; c.font = "700 11px Nunito, sans-serif"; c.fillText(`${r.incidents.toFixed(1)} outages · best streak ${r.bestStreak.toFixed(0)} days`, L, y + 42);
    });
  }

  // ---------- loop ----------
  let lastFrame = 0;
  function frame(ts) {
    const dt = Math.min(0.1, (ts - (lastFrame || ts)) / 1000); lastFrame = ts;
    if (S.running && S.sim) {
      S.acc += dt * S.speed;
      const n = Math.floor(S.acc); if (n > 0) { S.acc -= n; stepHours(n); }
    }
    if (S.flash > 0) S.flash = Math.max(0, S.flash - dt * 0.8);
    stepParticles(dt);
    drawFactory();
    requestAnimationFrame(frame);
  }

  // ---------- wiring ----------
  $("go").addEventListener("click", () => (S.running ? stop() : start()));
  $("new").addEventListener("click", () => { newGame(); ML.say("A brand-new factory with different surprises. Press <b>Go</b>!"); });
  $("speed").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; S.speed = +b.dataset.v; $("speed").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); });
  for (const host of [$("strat"), $("ship-strat")]) host.addEventListener("click", (e) => { const b = e.target.closest("button[data-s]"); if (b) setStrat(b.dataset.s); });
  ["gate", "auto", "checks", "ask"].forEach((id) => $(id).addEventListener("change", () => {
    applyPolicy(); refresh(true);
    const on = $(id).checked;
    const msg = { gate: on ? "Eval gate on: new models also take a <b>surprise quiz</b> on brand-new data and a <b>stopwatch</b> test. Takes 6 hours longer." : "Eval gate off: only the old quiz.", auto: on ? "Auto-rollback on: if the new model breaks an alarm line 3 hours in a row, it gets pulled automatically, even while you sleep." : "Auto-rollback off: you'll have to spot trouble and press Rollback yourself.", checks: on ? "Data checks on: empty boxes (nulls) in the incoming data get caught and filled with safe defaults." : "Data checks off: broken data goes straight into the model.", ask: on ? "I'll ask you before every ship." : "No questions: every model that passes ships with your rules." }[id];
    ML.say(msg);
  }));
  ML.bindRange("#canary", (v) => v + "%", () => applyPolicy());
  ML.bindRange("#slo-err", (v) => v + "%", () => applyPolicy());
  ML.bindRange("#slo-p95", (v) => v + " ms", () => applyPolicy());
  ML.bindRange("#slo-acc", (v) => v + "%", () => applyPolicy());
  $("p-yolo").addEventListener("click", () => setPreset("yolo"));
  $("p-careful").addEventListener("click", () => setPreset("careful"));
  $("ship-go").addEventListener("click", () => {
    const sim = S.sim, v = sim.pending; if (!v) return;
    const before = sim.log.length;
    if (C.ship(sim, v.id, S.pol.strategy)) { sim.log.slice(before).forEach(handle); ML.say(sim.log[sim.log.length - 1].msg + " " + STRAT_HINT[S.pol.strategy]); }
    refresh(true); start();
  });
  $("ship-bin").addEventListener("click", () => {
    const sim = S.sim, v = sim.pending; if (!v) return;
    const before = sim.log.length; C.reject(sim, v.id); sim.log.slice(before).forEach(handle);
    ML.say(`Binned <b>${v.name}</b>. ${v.kind === "good" ? "(Secretly, that one was good. Without trying it on real users you can't be sure!)" : "Good instinct: that one was " + C.KIND_INFO[v.kind] + "."}`);
    refresh(true); start();
  });
  const act = (fn, okMsg) => { const sim = S.sim; const before = sim.log.length; sim._ev = []; if (fn(sim)) { sim.log.slice(before).forEach((e) => handle(e)); if (okMsg) ML.say(okMsg); } refresh(true); };
  $("promote").addEventListener("click", () => act((s) => C.promote(s), null));
  $("rollback").addEventListener("click", () => act((s) => C.rollback(s, false), null));
  $("fix").addEventListener("click", () => act((s) => C.fixPipeline(s), "Fixed! A <b>data check</b> would have caught those empty boxes automatically."));
  document.addEventListener("keydown", (e) => { if (e.key === " " && e.target === document.body) { e.preventDefault(); S.running ? stop() : start(); } });

  sizeCanvases();
  // start with YOLO-ish rules so the first sneaky model teaches why safety nets exist
  $("gate").checked = false; $("auto").checked = false; $("checks").checked = false;
  setStrat("bigbang");
  newGame(7);
  drawRace();
  let rt = 0; window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { const was = F.narrow; const w = $("factory").parentElement.clientWidth; if ((w < 560) !== was) sizeCanvases(); drawDash(); drawRace(); }, 150); });
  const redraw = () => { drawDash(); drawRace(); };
  new MutationObserver(redraw).observe(document.body, { attributes: true, attributeFilter: ["data-theme", "class"] });
  document.addEventListener("themechange", redraw);
  requestAnimationFrame(frame);
})();
