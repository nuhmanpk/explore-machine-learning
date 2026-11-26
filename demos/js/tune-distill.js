// Teacher and Student page. Logic lives in tune-distill-core.js (DistillCore).
(function () {
  const C = window.DistillCore, N = window.TuneNet, U = window.TuneUI, $ = (id) => document.getElementById(id);
  const MAXS = 1500, MW = 260, G = 44, CW = 640, CH = 200, BW = 340, BH = 170, TS = [1, 2, 5, 10];
  const mcs = [0, 1, 2].map((i) => ML.setupCanvas($("m" + i), MW, MW).ctx), cc = ML.setupCanvas($("chart"), CW, CH).ctx, bc = ML.setupCanvas($("tb"), BW, BH).ctx;
  const S = { data: C.makeData(1), teacher: null, tt: null, h: null, s: null, T: 4, alpha: 0.9, ns: 60, hist: [], running: false, hits: {}, probe: null, armed: false };
  let K = U.colors();
  const pct = (v) => Math.round(v * 100) + "%";
  const CLS = () => [K.red, K.blue, K.green];

  function teach() {
    S.tt.run(U.reduce ? C.TEACHER_STEPS : 20); S.teacher = S.tt.net;
    $("steps").textContent = `teacher studying: step ${S.tt.step} of ${C.TEACHER_STEPS}`; drawMap(0, S.teacher, true);
    if (S.tt.step < C.TEACHER_STEPS) return requestAnimationFrame(teach);
    S.tAcc = C.acc(S.teacher, S.data); $("tp").textContent = pct(S.tAcc); $("tsc").textContent = N.paramCount(S.teacher).toLocaleString() + " knobs";
    ["run", "restart"].forEach((id) => ($(id).disabled = false)); restart();
    ML.say(`The teacher learned the spiral: <b>${pct(S.tAcc)}</b> right on fresh dots, even with wrong colours in its lessons. Now press <b>Teach</b> to train the two tiny students.`);
  }
  function restart() {
    S.data.small = C.subset(S.data.train, S.ns);
    S.h = C.makeStudent(S.teacher, S.data, "hard", {}, 1); S.s = C.makeStudent(S.teacher, S.data, "soft", { T: S.T, alpha: S.alpha }, 1);
    S.hist = []; record(); draw();
  }
  function record() { S.cur = [C.acc(S.h.net, S.data), C.acc(S.s.net, S.data)]; S.hist.push([S.h.step, ...S.cur]); }
  function trainSome(k) {
    for (let i = 0; i < k && S.h.step < MAXS; i++) { C.stepStudent(S.h, S.data, 1); C.stepStudent(S.s, S.data, 1); if (S.h.step % 10 === 0) record(); }
    if (S.h.step >= MAXS && S.running) { setRun(false); finish(); }
  }
  function finish() {
    const [h, s] = S.cur;
    ML.say(s - h > 0.03 ? `Done! Colours only: <b>${pct(h)}</b>. Teacher's hints: <b>${pct(s)}</b>. Same tiny brain, same ${S.ns} dots, but the hints taught it more.` : `Done! Colours only: <b>${pct(h)}</b>, teacher's hints: <b>${pct(s)}</b>. Pretty close this time. ${S.alpha === 0 ? "With α = 0% both students learn the same way!" : ""}`);
    if (S.alpha === 0 && Math.abs(s - h) < 0.01) hit("alpha", "With no hints, the two students are the same student.");
    if (S.ns >= 240 && S.alpha > 0) hit("more", `With ${S.ns} dots the colours-only student is ${pct(h)}: lots of dots matter more than hints.`);
  }

  // ---------- drawing ----------
  const PX = (x) => ((x + 1.05) / 2.1) * MW, PY = (y) => ((1.05 - y) / 2.1) * MW, WX = (px) => (px / MW) * 2.1 - 1.05, WY = (py) => 1.05 - (py / MW) * 2.1;
  const heat = document.createElement("canvas"); heat.width = G; heat.height = G; const hx = heat.getContext("2d"), img = hx.createImageData(G, G);
  function drawMap(i, net, all) {
    const c = mcs[i], cols = CLS().map(K.rgb), Bg = K.rgb(K.bg), d = img.data;
    for (let j = 0; j < G; j++) for (let q = 0; q < G; q++) {
      const p = N.probs(net, [WX(((q + 0.5) / G) * MW), WY(((j + 0.5) / G) * MW)]); let b = 0; for (let k = 1; k < 3; k++) if (p[k] > p[b]) b = k;
      const a = 0.15 + (p[b] - 1 / 3) * 0.8, o = (j * G + q) * 4; for (let z = 0; z < 3; z++) d[o + z] = Bg[z] + (cols[b][z] - Bg[z]) * a; d[o + 3] = 255;
    }
    hx.putImageData(img, 0, 0); c.clearRect(0, 0, MW, MW); c.imageSmoothingEnabled = true; c.drawImage(heat, 0, 0, MW, MW);
    const cl = CLS(), pts = all ? S.data.train.pts : S.data.small.pts;
    for (const p of pts) {
      c.fillStyle = cl[p[2]]; c.strokeStyle = "#fff"; c.lineWidth = all ? 0.8 : 1.5; c.beginPath(); c.arc(PX(p[0]), PY(p[1]), all ? 2.2 : 4, 0, 7); c.fill(); c.stroke();
      if (!all && p[4]) { c.strokeStyle = K.ink; c.lineWidth = 1.5; c.beginPath(); c.arc(PX(p[0]), PY(p[1]), 7, 0, 7); c.stroke(); }
    }
    if (S.probe) { c.strokeStyle = K.ink; c.lineWidth = 2; c.beginPath(); c.moveTo(PX(S.probe[0]) - 7, PY(S.probe[1])); c.lineTo(PX(S.probe[0]) + 7, PY(S.probe[1])); c.moveTo(PX(S.probe[0]), PY(S.probe[1]) - 7); c.lineTo(PX(S.probe[0]), PY(S.probe[1]) + 7); c.stroke(); }
  }
  function drawBars() {
    const c = bc; c.clearRect(0, 0, BW, BH); c.font = "800 11px Nunito, sans-serif"; c.textAlign = "center";
    if (!S.probe || !S.teacher) { c.fillStyle = K.muted; c.fillText("Hover or tap a map", BW / 2, BH / 2); return; }
    const cl = CLS(), gw = BW / TS.length; let dark = 0;
    TS.forEach((T, g) => {
      const p = C.softTargets(S.teacher, S.probe[0], S.probe[1], T), bw = (gw - 16) / 3;
      p.forEach((v, k) => { const h = v * (BH - 44); c.fillStyle = cl[k]; c.fillRect(g * gw + 8 + k * bw, BH - 24 - h, bw - 3, h); });
      c.fillStyle = T === S.T ? K.acc : K.ink; c.fillText("T = " + T + (T === S.T ? " (yours)" : ""), g * gw + gw / 2, BH - 8);
      if (T === 10) { const s = p.slice().sort((a, b) => b - a); dark = s[1]; }
    });
    c.fillStyle = K.muted; c.textAlign = "left"; c.fillText("100%", 2, 14);
    if (S.armed && dark >= 0.2) hit("dark", `At T = 10 the teacher's second guess here is ${pct(dark)}: a "maybe" the colours alone never tell.`);
  }
  function drawChart() {
    const H = S.hist;
    U.lineChart(cc, CW, CH, { xmax: MAXS, xlabel: "student practice steps", ymin: 0.3, ymax: 1, yticks: [0.4, 0.6, 0.8, 1], xticks: [0, 500, 1000, 1500], series: [
      { pts: [[0, S.tAcc], [MAXS, S.tAcc]], color: K.muted, w: 1.5, dash: [4, 4] },
      { pts: H.map((h) => [h[0], h[1]]), color: K.orange }, { pts: H.map((h) => [h[0], h[2]]), color: K.acc }] }, K);
  }
  function draw() {
    drawMap(0, S.teacher, true); drawMap(1, S.h.net); drawMap(2, S.s.net); drawChart(); drawBars();
    const [h, s] = S.cur; $("hp").textContent = pct(h); $("sp").textContent = pct(s); $("steps").textContent = "step " + S.h.step;
    $("hsc").textContent = $("ssc").textContent = N.paramCount(S.h.net) + " knobs";
    const tO = N.opsCount(S.teacher), sO = N.opsCount(S.h.net);
    U.bars($("size"), [{ label: "Teacher", p: 1, color: K.muted }, { label: "Student", p: sO / tO, color: K.acc }]);
    $("sizecap").innerHTML = `Work per answer: teacher <b>${tO}</b> multiplications, student <b>${sO}</b>. The student is about <b>${Math.round(tO / sO)}×</b> faster.`;
    if (S.armed && s - h >= 0.05) hit("win", `Teacher's hints: ${pct(s)}. Colours only: ${pct(h)}.`);
  }
  const TRY = { win: "Try this: hover the maps near a border and look at the T = 10 bars.", dark: "Try this: set α to 0% and train again.", alpha: "Try this: give the students 240 dots or more.", more: "Try this: change T. Does it matter much with only 3 colours?" };
  function hit(k, msg) {
    if (S.hits[k]) return; S.hits[k] = 1; $("c-" + k).classList.add("done"); ML.toast(msg);
    const all = Object.keys(S.hits).length === 4; setTimeout(() => ML.say(`<b>Challenge done!</b> ${msg} ${all ? "You finished every challenge!" : TRY[k]}`), 50); if (all) ML.confetti(50);
  }
  const probe = (e, cv) => { if (!S.teacher) return; S.armed = true; const p = ML.canvasPoint(cv, e, MW, MW); S.probe = [WX(p.x), WY(p.y)]; if (S.h) draw(); };
  [0, 1, 2].forEach((i) => { const cv = $("m" + i); cv.addEventListener("pointermove", (e) => probe(e, cv)); cv.addEventListener("pointerdown", (e) => probe(e, cv)); });

  function setRun(on) { S.running = on; const b = $("run"); b.setAttribute("aria-pressed", on); b.innerHTML = ML.icon(on ? "pause" : "play") + (on ? " Pause" : " Teach"); }
  $("run").addEventListener("click", () => { S.armed = true; if (S.h.step >= MAXS) restart(); setRun(!S.running); });
  $("restart").addEventListener("click", () => { setRun(false); restart(); ML.say("Both students start again from the same random knobs."); });
  const changed = (m) => { if (!S.h) return; setRun(false); restart(); ML.say(m + " Press <b>Teach</b>."); };
  ML.bindRange("#T", (v) => String(v), (v) => { S.T = v; changed(`Temperature <b>${v}</b>: ${v === 1 ? "the hints are just the teacher's normal answers." : "the hints get softer, so small maybes show up."}`); });
  ML.bindRange("#alpha", (v) => v + "%", (v) => { S.alpha = v / 100; changed(v === 0 ? "α = 0%: the hints student ignores the teacher completely." : `The hints student listens <b>${v}%</b> to the teacher.`); });
  ML.bindRange("#ns", (v) => String(v), (v) => { S.ns = v; changed(`The students now get <b>${v}</b> dots.`); });
  let frame = 0;
  (function loop() { frame++; if (S.running) { trainSome(U.reduce ? 30 : 15); if (frame % 2 === 0 || !S.running) draw(); } requestAnimationFrame(loop); })();
  U.idleNudge(() => !S.h ? "" : !S.h.step ? "Press <b>Teach</b>!" : !S.probe ? "Hover over a map near where two colours meet, and look at the teacher's hint bars." : "");
  U.onTheme(() => { K = U.colors(); if (S.h) draw(); });
  S.tt = C.teacherTrainer(S.data, 1); requestAnimationFrame(teach);
})();
