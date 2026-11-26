// Depth Mirror: webcam -> Depth Anything V2 (small) -> live near/far colours, a cut-out and a depth probe.
// Pixel maths lives in live-depth-core.js (DepthCore); this file is camera, model, drawing and UI.
(function () {
  const MODEL = "onnx-community/depth-anything-v2-small";
  const W = 320, H = 240, SOFT = 20;
  const SAMPLE_URL = "https://huggingface.co/datasets/Xenova/transformers.js-docs/resolve/main/";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const state = {
    model: null, // { pipe, device, dtype }
    src: "off", // "off" | "cam" | "photo"
    view: "cam", // "cam" | "cut" | "fog"
    thr: 140, // 0..255 nearness
    bg: "stars",
    cmap: "rainbow",
    detail: 266,
    depth: null, // Float32Array W*H, smoothed nearness 0..255
    photoData: null, // ImageData of the photo in photo mode
    dirty: true,
    kept: 0,
    loopId: 0,
    holds: { hand: 0, cut: 0 },
    probeSeen: { near: false, far: false },
    done: {},
  };
  const meter = LiveVision.Meter(0.25);
  const video = $("video");
  const cam = LiveVision.camera(video, { width: 640, height: 480 });
  const left = $("left"), right = $("right");
  const lctx = left.getContext("2d"), rctx = right.getContext("2d");
  const leftImg = lctx.createImageData(W, H), rightImg = rctx.createImageData(W, H);
  const camCanvas = document.createElement("canvas"), grabCanvas = document.createElement("canvas");
  camCanvas.width = grabCanvas.width = W; camCanvas.height = grabCanvas.height = H;
  const backdrops = {};
  const backdrop = (k) => backdrops[k] || (backdrops[k] = DepthCore.backdrop(W, H, k));
  const luts = {};
  const lut = () => luts[state.cmap] || (luts[state.cmap] = DepthCore.buildLUT(DepthCore.MAPS[state.cmap]));
  const FOG = [206, 212, 224];

  // Idle screens.
  function idle() {
    for (const c of [lctx, rctx]) { c.fillStyle = "#14162b"; c.fillRect(0, 0, W, H); }
  }
  idle();
  paintLegend();

  // ---------- model ----------
  const dl = VLM.loaderUI($("dl"));
  LiveVision.hasWebGPU(true).then((gpu) => {
    if (gpu) $("dl-size").innerHTML = `A real model that learned near and far from millions of photos. About <b>50 MB</b> (the fast WebGPU version), downloaded once, then it runs on your device.`;
  });
  $("wake").addEventListener("click", wake);
  async function wake() {
    $("wake").disabled = true;
    ML.say(`Waking up my <b>depth brain</b>… Only the first time, then your browser keeps it.`);
    dl.busy("Loading Transformers.js…");
    try {
      const warm = document.createElement("canvas");
      warm.width = 56; warm.height = 56;
      warm.getContext("2d").fillRect(0, 0, 56, 56);
      state.model = await LiveVision.loadPipeline("depth-estimation", MODEL, {
        webgpuDtype: "fp16",
        needF16: true,
        wasmDtype: "q8",
        onProgress: (f, b) => dl.set(f, b),
        onStage: (m) => dl.busy(m),
        warm: (pipe) => { setDetail(state.detail, pipe); return pipe(warm); },
      });
      setDetail(state.detail);
      dl.done(`Ready on ${state.model.device === "webgpu" ? "your graphics chip (WebGPU)" : "your processor (WebAssembly)"}. Nothing leaves your device.`);
      ["cam-btn", "photo", "save"].forEach((id) => ($(id).disabled = false));
      document.querySelectorAll(".sample-btn").forEach((b) => (b.disabled = false));
      ML.say(`I'm awake! Press <b>Start camera</b> and wave at me. Then point at anything to measure how near it is.`);
    } catch (err) {
      console.warn(err);
      dl.fail("Couldn't download the model. Check your internet and try again.");
      $("wake").disabled = false;
      ML.say(`Oh no, I couldn't download my depth brain. Try the button again in a moment.`);
    }
  }
  function setDetail(px, pipe) {
    state.detail = px;
    const p = pipe || (state.model && state.model.pipe);
    const ip = p && p.processor && p.processor.image_processor;
    if (ip) ip.size = { width: px, height: px };
  }

  // ---------- camera ----------
  $("cam-btn").addEventListener("click", () => (cam.active() ? stopCamera() : startCamera()));
  $("flip-btn").addEventListener("click", async () => { const r = await cam.flip(); if (!r.ok) camFail(r.msg); });
  async function startCamera() {
    $("cam-msg").classList.add("hidden");
    $("cam-btn").disabled = true;
    ML.say(`Your browser will ask if I can use the camera. Press <b>Allow</b>. The picture stays on your device!`);
    const r = await cam.start();
    $("cam-btn").disabled = false;
    if (!r.ok) return camFail(r.msg);
    state.src = "cam";
    state.photoData = null;
    state.depth = null;
    $("cam-off").classList.add("hidden");
    $("flip-btn").classList.remove("hidden");
    $("cam-btn").innerHTML = `${ML.icon("x")} Stop camera`;
    ML.say(`I can see you! Watch the depth map: <b>red</b> is near, <b>blue</b> is far. Move your hand towards the camera.`);
    depthLoop();
  }
  function stopCamera(quiet) {
    cam.stop();
    state.loopId++;
    $("flip-btn").classList.add("hidden");
    $("cam-btn").innerHTML = `${ML.icon("camera")} Start camera`;
    if (state.src === "cam") {
      state.src = "off";
      state.depth = null;
      idle();
      $("cam-off").classList.remove("hidden");
      $("speedo").innerHTML = "";
      if (!quiet) ML.say(`Camera off. Press <b>Start camera</b> to look again.`);
    }
  }
  function camFail(msg) {
    $("cam-msg").textContent = msg;
    $("cam-msg").classList.remove("hidden");
    ML.say(`Hmm, the camera didn't start. ${esc(msg)}`);
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && cam.active()) { stopCamera(true); ML.say(`I turned the camera off while you were away. Press <b>Start camera</b> to carry on.`); }
  });
  window.addEventListener("pagehide", () => stopCamera(true));

  // ---------- depth loop (one guess at a time, never overlapping) ----------
  const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
  async function depthLoop() {
    const id = ++state.loopId;
    meter.reset();
    while (id === state.loopId && state.src === "cam" && state.model && cam.active()) {
      if (!video.videoWidth) { await nextFrame(); continue; }
      LiveVision.grab(video, grabCanvas, W, H, cam.mirrored());
      const t0 = performance.now();
      let out;
      try {
        out = await state.model.pipe(grabCanvas);
      } catch (err) {
        console.warn(err);
        ML.toast("The depth model hiccuped. Trying again…");
        await new Promise((r) => setTimeout(r, 500));
        continue;
      }
      if (id !== state.loopId) break;
      const t1 = performance.now();
      meter.tick(t1 - t0, t1);
      gotDepth(out, 0.5, t1);
      await nextFrame();
    }
  }

  function gotDepth(out, alpha, now) {
    const d = out && out.depth;
    if (!d || d.width !== W || d.height !== H) return;
    state.depth = DepthCore.smooth(alpha >= 1 ? null : state.depth, d.data, alpha);
    paintDepth();
    paintStats();
    checkChallenges(now);
    state.dirty = true;
  }

  // ---------- photos (no-camera fallback) ----------
  $("photo").addEventListener("change", (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    loadPhoto(url, false, () => URL.revokeObjectURL(url));
    e.target.value = "";
  });
  document.querySelectorAll(".sample-btn").forEach((b) => b.addEventListener("click", () => loadPhoto(SAMPLE_URL + b.dataset.src, true)));
  function loadPhoto(src, remote, after) {
    if (!state.model) return ML.toast("Wake up the model first!");
    const img = new Image();
    if (remote) img.crossOrigin = "anonymous";
    img.onload = async () => {
      if (after) after();
      if (cam.active()) stopCamera(true);
      state.src = "photo";
      $("cam-off").classList.add("hidden");
      $("cam-msg").classList.add("hidden");
      const c = LiveVision.grab(img, grabCanvas, W, H, false);
      state.photoData = c.getImageData(0, 0, W, H);
      state.depth = null;
      state.dirty = true;
      ML.say(`Guessing the depth of your photo…`);
      const t0 = performance.now();
      try {
        const out = await state.model.pipe(grabCanvas);
        const t1 = performance.now();
        meter.reset(); meter.tick(t1 - t0, t1);
        state.depth = null;
        gotDepth(out, 1, t1);
        ML.say(`Here's my guess! Point at different spots to measure them, or try <b>Cut out the back</b>.`);
      } catch (err) {
        console.warn(err);
        ML.toast("The model couldn't read that photo.");
      }
    };
    img.onerror = () => { if (after) after(); ML.toast(remote ? "Couldn't load the sample photo. Are you online?" : "Hmm, I couldn't open that picture."); };
    img.src = src;
  }

  // ---------- controls ----------
  function segBind(id, attr, fn) {
    document.querySelectorAll(`#${id} button`).forEach((b) =>
      b.addEventListener("click", () => {
        document.querySelectorAll(`#${id} button`).forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); });
        fn(b.dataset[attr]);
        state.dirty = true;
      })
    );
  }
  segBind("mode", "m", (m) => {
    state.view = m;
    $("bg-field").classList.toggle("hidden", m !== "cut");
    $("tag-left").textContent = { cam: "Mirror", cut: "Cut-out", fog: "Fog" }[m];
    paintLegend();
    if (m === "cut") ML.say(`Everything <b>nearer</b> than the line stays, everything <b>farther</b> becomes ${state.bg === "stars" ? "outer space" : state.bg === "beach" ? "a beach" : "checkers"}. Slide the line until only you are left!`);
    else if (m === "fog") ML.say(`Spooky! Far-away things fade into fog. Move the line to make the fog thicker or thinner.`);
    else ML.say(`Back to the plain camera. The depth map on the right keeps guessing.`);
  });
  segBind("bg", "b", (b) => (state.bg = b));
  segBind("cmap", "c", (c) => {
    state.cmap = c;
    paintLegend();
    paintDepth();
    if (c === "grey") ML.say(`This is what the model <b>really</b> gives: just one number per pixel. White = near, black = far. The rainbow is only paint we add so it's easier to see.`);
  });
  segBind("detail", "px", (px) => {
    setDetail(+px);
    ML.say(+px >= 364 ? `Detailed: finer edges, but each guess takes longer.` : +px <= 196 ? `Speedy: more guesses per second, but blurrier edges.` : `Balanced.`);
  });
  ML.bindRange("#thr", (v) => (v < 35 ? "far" : v < 65 ? "middle" : "near") + ` (${v})`, (v) => { state.thr = (v / 100) * 255; state.dirty = true; paintLegend(); });

  // ---------- drawing ----------
  function paintLegend() {
    $("grad").style.background = DepthCore.cssGradient(DepthCore.MAPS[state.cmap]);
    const mark = $("cut-mark");
    mark.classList.toggle("hidden", state.view === "cam");
    mark.style.left = (state.thr / 255) * 100 + "%";
  }

  function paintDepth() {
    if (!state.depth) return;
    DepthCore.colorize(state.depth, lut(), rightImg.data);
    rctx.putImageData(rightImg, 0, 0);
  }

  let statT = 0;
  function paintStats() {
    const now = performance.now();
    $("st-ms").textContent = meter.n ? `${Math.round(meter.ms)} ms` : "–";
    $("st-fps").textContent = state.src === "cam" && meter.n > 1 ? meter.fps.toFixed(1) : "–";
    const dev = state.model ? (state.model.device === "webgpu" ? "WebGPU" : "WASM") : "";
    $("speedo").innerHTML = meter.n ? `<span class="dev">${dev}</span><span>${Math.round(meter.ms)} ms</span>` : "";
    if (now - statT < 300 || !state.depth) return;
    statT = now;
    const h = DepthCore.histogram(state.depth, 16), L = lut(), mx = Math.max(...h, 0.01);
    $("hist").innerHTML = h.map((v, i) => { const k = Math.round(((i + 0.5) / 16) * 255) * 3; return `<i style="height:${(v / mx) * 100}%;background:rgb(${L[k]},${L[k + 1]},${L[k + 2]})"></i>`; }).join("");
  }

  function frame() {
    let camData = null;
    if (state.src === "cam" && video.videoWidth) {
      const c = LiveVision.grab(video, camCanvas, W, H, cam.mirrored());
      camData = c.getImageData(0, 0, W, H);
    } else if (state.src === "photo" && state.photoData && state.dirty) camData = state.photoData;
    if (camData) {
      if (state.view === "cam" || !state.depth) lctx.putImageData(camData, 0, 0);
      else {
        if (state.view === "cut") state.kept = DepthCore.cutout(camData.data, state.depth, state.thr, SOFT, backdrop(state.bg), leftImg.data);
        else DepthCore.fog(camData.data, state.depth, 0.35 + 0.65 * (state.thr / 255), FOG, leftImg.data);
        lctx.putImageData(leftImg, 0, 0);
      }
      state.dirty = false;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // ---------- probe: point to measure ----------
  const box = document.querySelector(".stage .canvas-box");
  function probe(e, canvas) {
    if (!state.depth) return;
    const p = ML.canvasPoint(canvas, e, W, H);
    if (p.x < 0 || p.y < 0 || p.x >= W || p.y >= H) return hideProbe();
    const v = DepthCore.sampleAt(state.depth, W, H, p.x, p.y, 2);
    const d = DepthCore.describe(v), L = lut(), k = Math.round(v) * 3;
    const cr = canvas.getBoundingClientRect(), br = box.getBoundingClientRect();
    const x = cr.left - br.left + (p.x / W) * cr.width, y = cr.top - br.top + (p.y / H) * cr.height;
    const tip = $("probe"), dot = $("probe-dot");
    tip.innerHTML = `<span class="sw" style="background:rgb(${L[k]},${L[k + 1]},${L[k + 2]})"></span>${esc(d.word)} · ${d.score}/100`;
    tip.style.left = Math.min(Math.max(x, 70), br.width - 70) + "px";
    tip.style.top = y + "px";
    dot.style.left = x + "px";
    dot.style.top = y + "px";
    tip.classList.remove("hidden");
    dot.classList.remove("hidden");
    if (v >= 215) state.probeSeen.near = true;
    if (v < 50) state.probeSeen.far = true;
    if (state.probeSeen.near && state.probeSeen.far) complete("measure", `Great measuring! You found something super close and something far, far away. Remember: these are <b>nearer/farther</b> scores, not centimetres.`);
  }
  function hideProbe() { $("probe").classList.add("hidden"); $("probe-dot").classList.add("hidden"); }
  [left, right].forEach((c) => {
    c.addEventListener("pointermove", (e) => probe(e, c));
    c.addEventListener("pointerdown", (e) => probe(e, c));
    c.addEventListener("pointerleave", hideProbe);
  });

  // ---------- challenges ----------
  let lastCheck = 0;
  function checkChallenges(now) {
    const dt = lastCheck ? Math.min(500, now - lastCheck) : 0;
    lastCheck = now;
    if (!state.depth) return;
    if (state.src === "cam") {
      const b = DepthCore.bands(state.depth);
      state.holds.hand = DepthCore.layered(b) ? state.holds.hand + dt : 0;
      if (state.holds.hand >= 1000) complete("hand", `I see it: a little <b>red patch</b> in front of a bigger middle-coloured you. Your hand is closer than your face!`);
    }
    const cutOk = state.view === "cut" && state.kept >= 0.08 && state.kept <= 0.6;
    state.holds.cut = cutOk ? state.holds.cut + dt : 0;
    if (state.holds.cut >= 1500) complete("cut", `Poof! The background is gone, with <b>no green screen</b>. Only the near pixels stayed.`);
  }
  function complete(id, msg) {
    if (state.done[id]) return;
    state.done[id] = true;
    $("c-" + id).classList.add("done");
    ML.say(msg);
    ML.toast(`${ML.icon("check")} Challenge done!`);
    ML.confetti(40);
    if (Object.keys(state.done).length === 4) setTimeout(() => { ML.confetti(120); ML.say(`All four challenges done! You're a real <b>depth detective</b>.`); }, 1800);
  }
  // The "fool it" challenge can't be checked automatically, so kids tick it themselves.
  const fool = $("c-fool");
  const foolBtn = document.createElement("button");
  foolBtn.className = "btn small ghost";
  foolBtn.style.marginTop = "6px";
  foolBtn.textContent = "I tried it!";
  fool.lastElementChild.appendChild(document.createElement("br"));
  fool.lastElementChild.appendChild(foolBtn);
  foolBtn.addEventListener("click", () => {
    foolBtn.remove();
    complete("fool", `Did the photo look <b>deep</b>? Usually it does! A photo of a room has the same clues as a real room (sizes, lines, haze), and with one camera the model can't tell. That's why phones with portrait mode often use two cameras.`);
  });

  // ---------- save ----------
  $("save").addEventListener("click", () => {
    if (!state.depth) return ML.toast("Nothing to save yet. Start the camera or pick a photo first.");
    const c = document.createElement("canvas");
    c.width = W * 2 + 8; c.height = H;
    const x = c.getContext("2d");
    x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(left, 0, 0); x.drawImage(right, W + 8, 0);
    c.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "depth-mirror.png";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      ML.toast("Saved! It went to your downloads, not to the internet.");
    });
  });

  window.__liveDepth = state; // handy for tests
})();
