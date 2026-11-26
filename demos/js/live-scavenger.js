// Camera Scavenger Hunt: webcam + a real pretrained object detector (YOLOS-tiny) + a 90-second game.
// Game rules live in live-scavenger-core.js (ScavCore); this file is camera, model, drawing and UI.
(function () {
  const MODEL = "Xenova/yolos-tiny";
  const ROUND_MS = 90000;
  const VW = 640, VH = 480; // logical size of the view canvas
  const $ = (id) => document.getElementById(id);
  const reduced = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const pct = (p) => Math.round(p * 100) + "%";

  const state = {
    det: null, // { pipe, device, dtype }
    mode: "off", // "off" | "cam" | "photo"
    photo: null, // HTMLImageElement / canvas in photo mode
    dets: [],
    thr: 0.6,
    need: 3,
    eye: 384, // detector input short side
    labels: ScavCore.pickTargets(5),
    round: null,
    countdown: false,
    loopId: 0,
    flashes: [], // { box, t }
    best: ML.store.get("live-scavenger:best", 0),
  };
  const meter = LiveVision.Meter(0.25);
  const video = $("video");
  const cam = LiveVision.camera(video, { width: 640, height: 480 });
  const view = $("view");
  const { ctx } = ML.setupCanvas(view, VW, VH);
  const grabCanvas = document.createElement("canvas");

  // ---------- model ----------
  const dl = VLM.loaderUI($("dl"));
  $("wake").addEventListener("click", wake);
  async function wake() {
    $("wake").disabled = true;
    ML.say(`Waking up my <b>detector</b>… about 26 MB to download. Only the first time, then your browser keeps it.`);
    dl.busy("Loading Transformers.js…");
    try {
      const warmCanvas = document.createElement("canvas");
      warmCanvas.width = 64; warmCanvas.height = 48;
      warmCanvas.getContext("2d").fillRect(0, 0, 64, 48);
      state.det = await LiveVision.loadPipeline("object-detection", MODEL, {
        webgpuDtype: "fp32",
        wasmDtype: "fp32",
        onProgress: (f, b) => dl.set(f, b),
        onStage: (msg) => dl.busy(msg),
        warm: (pipe) => pipe(warmCanvas, { threshold: 0.9 }),
      });
      setEye(state.eye);
      dl.done(`Ready on ${state.det.device === "webgpu" ? "your graphics chip (WebGPU)" : "your processor (WebAssembly)"}. Nothing leaves your device.`);
      $("cam-btn").disabled = false;
      $("photo").disabled = false;
      $("go").disabled = false;
      document.querySelectorAll(".sample-btn").forEach((b) => (b.disabled = false));
      ML.say(`I'm awake! Press <b>Start camera</b> and show me something. When you're ready, press <b>Start the hunt</b>.`);
    } catch (err) {
      console.warn(err);
      dl.fail("Couldn't download the detector. Check your internet and try again.");
      $("wake").disabled = false;
      ML.say(`Oh no, I couldn't download my detector. Try the button again in a moment.`);
    }
  }
  function setEye(px) {
    state.eye = px;
    const ip = state.det && state.det.pipe.processor && state.det.pipe.processor.image_processor;
    // Frames are always 4:3, so pin the long side too. (Transformers.js scales the long side *up* to
    // longest_edge if there is room, so leaving the default 1333 would make every look much slower.)
    if (ip) ip.size = { shortest_edge: px, longest_edge: Math.round((px * 4) / 3) };
  }

  // ---------- camera ----------
  $("cam-btn").addEventListener("click", () => (cam.active() ? stopCamera() : startCamera()));
  $("flip-btn").addEventListener("click", async () => {
    const r = await cam.flip();
    if (!r.ok) return camFail(r.msg);
  });
  async function startCamera() {
    hideMsg();
    $("cam-btn").disabled = true;
    ML.say(`Your browser will ask if I can use the camera. Press <b>Allow</b>. The picture stays on your device!`);
    const r = await cam.start();
    $("cam-btn").disabled = false;
    if (!r.ok) return camFail(r.msg);
    state.mode = "cam";
    state.photo = null;
    $("cam-off").classList.add("hidden");
    $("flip-btn").classList.remove("hidden");
    $("cam-btn").innerHTML = `${ML.icon("x")} Stop camera`;
    ML.say(state.round && !state.round.over ? `Camera back on. Keep hunting!` : `I can see! Hold something up and watch me draw a box around it. Then press <b>Start the hunt</b>.`);
    detectLoop();
  }
  function stopCamera(quiet) {
    cam.stop();
    state.loopId++;
    $("flip-btn").classList.add("hidden");
    $("cam-btn").innerHTML = `${ML.icon("camera")} Start camera`;
    if (state.mode === "cam") {
      state.mode = "off";
      state.dets = [];
      $("cam-off").classList.remove("hidden");
      if (!quiet) ML.say(`Camera off. Press <b>Start camera</b> whenever you want to play again.`);
    }
  }
  function camFail(msg) {
    showMsg(msg);
    ML.say(`Hmm, the camera didn't start. ${esc(msg)}`);
  }
  function showMsg(m) { $("cam-msg").textContent = m; $("cam-msg").classList.remove("hidden"); }
  function hideMsg() { $("cam-msg").classList.add("hidden"); }

  // Stop the camera (and pause the clock) when the page is hidden or left.
  document.addEventListener("visibilitychange", () => {
    const now = performance.now();
    if (document.hidden) {
      if (state.round) ScavCore.pause(state.round, now);
      if (cam.active()) { stopCamera(true); state.resumeCam = true; }
    } else {
      if (state.round) ScavCore.resume(state.round, now);
      if (state.resumeCam) { state.resumeCam = false; ML.say(`Welcome back! The clock was paused. Press <b>Start camera</b> to keep going.`); }
    }
  });
  window.addEventListener("pagehide", () => stopCamera(true));

  // ---------- detection loop (never overlaps: one look at a time) ----------
  const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
  async function detectLoop() {
    const id = ++state.loopId;
    meter.reset();
    while (id === state.loopId && state.mode === "cam" && state.det && cam.active()) {
      if (!video.videoWidth) { await nextFrame(); continue; }
      LiveVision.grab(video, grabCanvas, Math.round(state.eye * 4 / 3), state.eye, cam.mirrored());
      const t0 = performance.now();
      let out;
      try {
        out = await state.det.pipe(grabCanvas, { threshold: 0.25, percentage: true });
      } catch (err) {
        console.warn(err);
        ML.toast("The detector hiccuped. Trying again…");
        await new Promise((r) => setTimeout(r, 500));
        continue;
      }
      if (id !== state.loopId) break;
      const t1 = performance.now();
      meter.tick(t1 - t0, t1);
      handle(out || [], 1);
      await nextFrame();
    }
  }

  // ---------- photos (no-camera fallback) ----------
  $("photo").addEventListener("change", (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    loadPhoto(url, () => URL.revokeObjectURL(url));
    e.target.value = "";
  });
  document.querySelectorAll(".sample-btn").forEach((b) =>
    b.addEventListener("click", () => loadPhoto("https://huggingface.co/datasets/Xenova/transformers.js-docs/resolve/main/" + b.dataset.src, null, true))
  );
  function loadPhoto(src, after, remote) {
    if (!state.det) return ML.toast("Wake up the detector first!");
    const img = new Image();
    if (remote) img.crossOrigin = "anonymous";
    img.onload = async () => {
      if (after) after();
      if (cam.active()) stopCamera(true);
      state.mode = "photo";
      state.photo = img;
      state.dets = [];
      $("cam-off").classList.add("hidden");
      hideMsg();
      ML.say(`Looking at your photo…`);
      LiveVision.grab(img, grabCanvas, 480, 360, false);
      const t0 = performance.now();
      try {
        const out = await state.det.pipe(grabCanvas, { threshold: 0.25, percentage: true });
        const t1 = performance.now();
        meter.reset(); meter.tick(t1 - t0, t1);
        // A still photo is perfectly steady, so it counts as all the looks at once.
        const found = handle(out || [], state.need);
        const sure = (out || []).filter((d) => d.score >= state.thr);
        if (!found.length)
          ML.say(sure.length ? `In this photo I'm sure about: <b>${[...new Set(sure.map((d) => d.label))].map(esc).join(", ")}</b>.${state.round && !state.round.over ? " None of those are on your list, try another photo!" : ""}` : `I couldn't find anything I'm sure about in this photo. Try another, or lower the “sure enough” slider.`);
      } catch (err) {
        console.warn(err);
        ML.toast("The detector couldn't read that photo.");
      }
    };
    img.onerror = () => { if (after) after(); ML.toast(remote ? "Couldn't load the sample photo. Are you online?" : "Hmm, I couldn't open that picture."); };
    img.src = src;
  }

  // ---------- game ----------
  function handle(out, weight) {
    state.dets = out;
    paintSeen();
    let found = [];
    const r = state.round;
    if (r && !r.over && !state.countdown) {
      const res = ScavCore.update(r, out, state.thr, performance.now(), weight);
      found = res.found;
      found.forEach((f) => celebrate(f, out));
      paintTargets();
      if (r.over) endRound();
    } else paintTargets();
    return found;
  }

  function celebrate(f, out) {
    const it = ScavCore.info(f.label);
    const d = out.filter((x) => x.label === f.label).sort((a, b) => b.score - a.score)[0];
    if (d) state.flashes.push({ box: d.box, t: performance.now() });
    big(`+${f.points}`);
    ML.toast(`${it.emoji} Found: <b>${esc(it.name)}</b> +${f.points}${f.combo > 1 ? ` · Combo ×${f.combo}!` : ""}`);
    ML.confetti(f.combo > 1 ? 40 : 24);
    const left = state.round.targets.length - ScavCore.foundCount(state.round);
    if (left > 0)
      ML.say(f.combo > 1 ? `<b>Combo ×${f.combo}!</b> ${esc(it.name)} spotted, ${pct(f.score)} sure. Quick, ${left} to go!` : `Yes! That's a <b>${esc(it.name.toLowerCase())}</b>, I'm ${pct(f.score)} sure. ${left} more to find!`);
  }

  $("go").addEventListener("click", () => {
    if (state.countdown) return;
    if (state.round && !state.round.over) return endRound(true);
    if (state.round && state.round.over) { state.labels = ScavCore.pickTargets(5); }
    startRound();
  });
  $("shuffle").addEventListener("click", () => {
    if (state.round && !state.round.over) return ML.toast("Finish (or stop) this hunt first!");
    state.labels = ScavCore.pickTargets(5);
    state.round = null;
    paintTargets();
    paintHud();
    ML.say(`New list! Can you find all five?`);
  });

  async function startRound() {
    if (state.mode === "off") {
      ML.say(`Turn on the camera first (or use a photo), so I can see what you find!`);
      return;
    }
    state.round = ScavCore.newRound(state.labels, { need: state.need, duration: ROUND_MS, start: performance.now() });
    paintTargets();
    $("go").innerHTML = `${ML.icon("pause")} Stop the hunt`;
    $("shuffle").disabled = true;
    state.countdown = true;
    if (!reduced()) for (const n of ["3", "2", "1"]) { big(n); await new Promise((r) => setTimeout(r, 700)); }
    big("Go!");
    state.countdown = false;
    if (state.round) state.round.start = performance.now();
    ML.say(`Go go go! Find the <b>${state.labels.map((l) => esc(ScavCore.info(l).name.toLowerCase())).join("</b>, <b>")}</b>!`);
  }

  function endRound(stopped) {
    const r = state.round;
    if (!r) return;
    if (!r.over) ScavCore.finish(r, performance.now());
    $("go").innerHTML = `${ML.icon("play")} Play again`;
    $("shuffle").disabled = false;
    const n = ScavCore.foundCount(r);
    const newBest = r.score > state.best;
    if (newBest) { state.best = r.score; ML.store.set("live-scavenger:best", r.score); }
    paintTargets();
    paintHud();
    const stars = ScavCore.stars(r);
    if (r.cleared) {
      big("All found!");
      ML.confetti(120);
      ML.say(`<b>You found all ${r.targets.length}!</b> Time bonus +${r.clearBonus}. Final score <b>${r.score}</b>${newBest ? " — a new best!" : ""}. ${"⭐".repeat(stars)}`);
    } else if (stopped) {
      ML.say(`Hunt stopped. You found ${n} of ${r.targets.length} for <b>${r.score}</b> points. Press <b>Play again</b> for a new list.`);
    } else {
      big("Time!");
      const missing = r.targets.filter((t) => !t.found).map((t) => esc(ScavCore.info(t.label).name.toLowerCase()));
      ML.say(`Time's up! You found <b>${n} of ${r.targets.length}</b> for <b>${r.score}</b> points${newBest ? " — a new best!" : ""}. Still hiding: ${missing.join(", ")}. ${"⭐".repeat(stars)}`);
      if (newBest && n) ML.confetti(80);
    }
  }

  ML.bindRange("#thr", (v) => pct(v), (v) => (state.thr = v));
  ML.bindRange("#need", (v) => (v === 1 ? "1 look" : `${v} looks`), (v) => { state.need = v; if (state.round && !state.round.over) state.round.need = v; });
  document.querySelectorAll("#eye button").forEach((b) =>
    b.addEventListener("click", () => {
      document.querySelectorAll("#eye button").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); });
      setEye(+b.dataset.px);
      ML.say(+b.dataset.px >= 512 ? `Sharp eyes! I'll look at a bigger picture: better at small things, but slower.` : +b.dataset.px <= 320 ? `Speedy mode! A smaller picture means more looks per second, but tiny things get harder to spot.` : `Balanced: a medium-size picture.`);
    })
  );

  // ---------- drawing ----------
  function paintTargets() {
    const r = state.round;
    const list = r ? r.targets : state.labels.map((label) => ({ label, streak: 0, found: false }));
    const need = r ? r.need : state.need;
    const host = $("targets");
    const prevFound = new Set([...host.querySelectorAll("li.found")].map((li) => li.dataset.l));
    host.innerHTML = list.map((t) => {
      const it = ScavCore.info(t.label);
      const seen = !t.found && t.streak > 0;
      return `<li data-l="${esc(t.label)}" class="${t.found ? "found" : ""} ${seen ? "seen" : ""} ${t.found && !prevFound.has(t.label) ? "pop-in" : ""}">
        <span class="em" aria-hidden="true">${it.emoji}</span><span class="name">${esc(it.name)}${t.found ? '<span class="sr-only"> (found)</span>' : ""}</span>
        <span class="pts">${t.found ? "+" + t.points : it.pts}</span>
        <span class="meter" aria-hidden="true"><i style="width:${Math.min(100, (t.streak / need) * 100)}%"></i></span></li>`;
    }).join("");
    $("st-score").textContent = r ? r.score : 0;
    $("st-best").textContent = state.best;
  }

  let seenT = 0;
  function paintSeen() {
    const now = performance.now();
    if (now - seenT < 250) return;
    seenT = now;
    const best = ScavCore.bestByLabel(state.dets);
    const items = Object.entries(best).sort((a, b) => b[1] - a[1]).slice(0, 12);
    $("seen").innerHTML = items.length
      ? items.map(([l, s]) => `<span class="chip ${s >= state.thr ? "accent" : "dim"}">${ScavCore.BY_LABEL[l] ? ScavCore.BY_LABEL[l].emoji + " " : ""}${esc(l)} ${pct(s)}</span>`).join("")
      : `<span class="muted" style="font-weight:700;font-size:.9rem">Nothing I'm even a little sure about.</span>`;
  }

  function fmtTime(ms) {
    const s = Math.ceil(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }
  function paintHud() {
    const r = state.round, now = performance.now();
    const left = r ? (state.countdown ? r.duration : ScavCore.timeLeft(r, now)) : ROUND_MS;
    $("hud-time").querySelector("span").textContent = fmtTime(left);
    $("hud-time").classList.toggle("low", !!(r && !r.over && left < 15000));
    $("hud-score").querySelector("span").textContent = r ? r.score : 0;
    const combo = r && !r.over && r.combo > 1 && ScavCore.comboLeft(r, now) > 0;
    $("hud-combo").classList.toggle("hidden", !combo);
    if (combo) $("hud-combo").textContent = `Combo ×${r.combo}`;
    $("combo-bar").style.transform = `scaleX(${r && !r.over ? ScavCore.comboLeft(r, now) : 0})`;
    const dev = state.det ? (state.det.device === "webgpu" ? "WebGPU" : "WASM") : "";
    const sp = state.mode !== "off" && meter.n
      ? `<span class="dev">${dev}</span><span>${Math.round(meter.ms)} ms / look</span>${state.mode === "cam" ? `<span>${meter.fps.toFixed(1)} looks/s</span>` : ""}`
      : "";
    if (sp !== paintHud.sp) { paintHud.sp = sp; $("speedo").innerHTML = sp; }
  }

  function big(text) {
    const el = $("big");
    el.textContent = text;
    el.classList.remove("go");
    void el.offsetWidth;
    if (reduced()) { el.style.opacity = 1; clearTimeout(big.t); big.t = setTimeout(() => (el.style.opacity = 0), 700); }
    else { el.style.opacity = ""; el.classList.add("go"); }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function draw() {
    const now = performance.now();
    ctx.fillStyle = "#14162b";
    ctx.fillRect(0, 0, VW, VH);
    if (state.mode === "cam" && video.videoWidth) drawSource(video, cam.mirrored());
    else if (state.mode === "photo" && state.photo) drawSource(state.photo, false);
    if (state.mode !== "off") drawBoxes(now);
    paintHud();
    if (state.round && !state.round.over && !state.countdown && ScavCore.isOver(state.round, now)) endRound();
    requestAnimationFrame(draw);
  }
  function drawSource(src, mirror) {
    const sw = src.videoWidth || src.naturalWidth, sh = src.videoHeight || src.naturalHeight;
    const s = Math.max(VW / sw, VH / sh), dw = sw * s, dh = sh * s;
    ctx.save();
    if (mirror) { ctx.translate(VW, 0); ctx.scale(-1, 1); }
    ctx.drawImage(src, (VW - dw) / 2, (VH - dh) / 2, dw, dh);
    ctx.restore();
  }
  function drawBoxes(now) {
    const targetSet = new Set(state.round && !state.round.over ? state.round.targets.filter((t) => !t.found).map((t) => t.label) : state.labels);
    const good = ML.cssVar("--good") || "#2fbf62", accent = ML.cssVar("--accent") || "#ff6b3d";
    const { sure, unsure } = ScavCore.split(state.dets, state.thr);
    ctx.lineJoin = "round";
    for (const d of unsure) {
      const b = toView(d.box);
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = "rgba(255,255,255,.55)";
      ctx.strokeRect(b.x, b.y, b.w, b.h);
    }
    ctx.setLineDash([]);
    for (const d of sure) {
      const b = toView(d.box);
      const isTarget = targetSet.has(d.label);
      const col = isTarget ? accent : "#ffffff";
      ctx.lineWidth = isTarget ? 5 : 3;
      ctx.strokeStyle = col;
      roundRect(b.x, b.y, b.w, b.h, 8); ctx.stroke();
      const it = ScavCore.BY_LABEL[d.label];
      const text = `${it ? it.emoji + " " : ""}${d.label} ${pct(d.score)}`;
      ctx.font = "800 16px Nunito, sans-serif";
      const tw = ctx.measureText(text).width + 14;
      const ty = b.y > 26 ? b.y - 26 : b.y + 2;
      ctx.fillStyle = col;
      roundRect(b.x, ty, Math.min(tw, VW - b.x), 24, 8); ctx.fill();
      ctx.fillStyle = isTarget ? "#fff" : "#1f2140";
      ctx.fillText(text, b.x + 7, ty + 17);
    }
    // green flash where an item was just found
    state.flashes = state.flashes.filter((f) => now - f.t < 900);
    for (const f of state.flashes) {
      const b = toView(f.box), k = (now - f.t) / 900, grow = reduced() ? 0 : k * 16;
      ctx.globalAlpha = 1 - k;
      ctx.lineWidth = 8;
      ctx.strokeStyle = good;
      roundRect(b.x - grow, b.y - grow, b.w + grow * 2, b.h + grow * 2, 12); ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }
  function toView(box) {
    const x = Math.max(0, box.xmin) * VW, y = Math.max(0, box.ymin) * VH;
    return { x, y, w: Math.min(1, box.xmax) * VW - x, h: Math.min(1, box.ymax) * VH - y };
  }

  paintTargets();
  $("st-best").textContent = state.best;
  requestAnimationFrame(draw);
  window.__liveScavenger = state; // handy for tests
})();
