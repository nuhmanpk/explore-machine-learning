// Talk to Text — record a tongue twister, Whisper (a real speech model) writes what it heard,
// and we score it word by word. Pure logic lives in live-whisper-core.js.
(function () {
  const C = window.WhisperCore;
  const MODEL = "Xenova/whisper-tiny.en";
  const MAX_REC = 8; // seconds
  const MAX_FILE = 30; // seconds (one Whisper window)
  const HOLD_MS = 350; // pressed longer than this = hold-to-talk, shorter = tap to start/stop
  const $ = (id) => document.getElementById(id);
  const reduced = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const saved = ML.store.get("live-whisper", {}) || {};
  const S = {
    asr: null,
    wordTs: null, // null = untested, true/false after the first try
    mode: "twister",
    tw: C.pick(Math.random, -1),
    rec: null, // { stream, src, an, mr, chunks, t0, timer, levels: [] }
    starting: false,
    busy: false,
    clip: null, // Float32Array at 16 kHz (what Whisper heard)
    words: [], // [{ word, norm, t0, t1, status }]
    playing: null,
    streak: 0,
    points: 0,
    best: saved.best || 0,
    bestAcc: saved.bestAcc || {}, // twister index -> best accuracy
    chals: saved.chals || {},
  };
  let actx = null;
  const audio = () => (actx = actx || new (window.AudioContext || window.webkitAudioContext)());
  const save = () => ML.store.set("live-whisper", { best: S.best, bestAcc: S.bestAcc, chals: S.chals });

  // ---------- canvas ----------
  const W = 640, H = 200;
  const cv = $("wave");
  const { ctx } = ML.setupCanvas(cv, W, H);
  const col = (n) => ML.cssVar(n) || "#888";

  function drawIdle(msg) {
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = col("--line"); ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(20, H / 2); ctx.lineTo(W - 20, H / 2); ctx.stroke();
    ctx.fillStyle = col("--muted"); ctx.font = "700 16px Nunito, sans-serif"; ctx.textAlign = "center";
    ctx.fillText(msg, W / 2, H / 2 - 16);
  }

  function drawLive() {
    const r = S.rec;
    if (!r) return;
    const buf = new Float32Array(r.an.fftSize);
    r.an.getFloatTimeDomainData(buf);
    const level = C.rms(buf);
    r.levels.push(level);
    const el = (performance.now() - r.t0) / 1000;
    ctx.clearRect(0, 0, W, H);
    // loudness history as bars, filling left to right over the 8 seconds
    const n = r.levels.length, bw = (W - 40) / (MAX_REC * 60);
    ctx.fillStyle = col("--accent");
    ctx.globalAlpha = 0.35;
    for (let i = 0; i < n; i++) {
      const h = Math.min(H - 30, 8 + r.levels[i] * 900);
      ctx.fillRect(20 + i * bw, H / 2 - h / 2, Math.max(1, bw), h);
    }
    ctx.globalAlpha = 1;
    // live wiggle
    ctx.strokeStyle = col("--accent"); ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i < buf.length; i += 8) {
      const x = 20 + (i / buf.length) * (W - 40), y = H / 2 - buf[i] * 260;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
    // time left
    ctx.fillStyle = col("--bg-2"); ctx.fillRect(20, H - 14, W - 40, 8);
    ctx.fillStyle = el > MAX_REC - 2 ? col("--bad") : col("--accent");
    ctx.fillRect(20, H - 14, (W - 40) * Math.min(1, el / MAX_REC), 8);
    ctx.fillStyle = col("--ink"); ctx.font = "800 15px Nunito, sans-serif"; ctx.textAlign = "left";
    ctx.fillText(`Listening… ${Math.max(0, MAX_REC - el).toFixed(1)} s left`, 20, 22);
    // loudness meter
    const lv = Math.min(1, level * 8);
    ctx.textAlign = "right";
    ctx.fillText(lv < 0.05 ? "Too quiet? Talk louder!" : lv > 0.95 ? "Very loud!" : "Loudness", W - 130, 22);
    ctx.fillStyle = col("--bg-2"); ctx.fillRect(W - 120, 10, 100, 14);
    ctx.fillStyle = lv > 0.95 ? col("--bad") : col("--good"); ctx.fillRect(W - 120, 10, 100 * lv, 14);
    r.raf = requestAnimationFrame(drawLive);
  }

  function drawClip(playT) {
    const x = S.clip;
    ctx.clearRect(0, 0, W, H);
    if (!x || !x.length) return drawIdle("Nothing recorded yet");
    const dur = x.length / C.SR, L = 20, R = W - 20, top = 24, mid = 86;
    const tx = (t) => L + ((R - L) * t) / dur;
    const pk = C.peaks(x, 300);
    let mx = 0.02;
    pk.forEach(([a, b]) => (mx = Math.max(mx, -a, b)));
    // word boxes under the wave
    ctx.font = "800 15px Nunito, sans-serif"; ctx.textAlign = "center";
    S.words.forEach((w, i) => {
      if (w.t0 == null) return;
      const a = tx(w.t0), b = Math.max(a + 6, tx(w.t1));
      const c = w.status === "ok" ? col("--good") : w.status === "free" ? col("--accent") : w.status === "ins" ? col("--muted") : col("--bad");
      const on = playT != null && playT >= w.t0 && playT < w.t1;
      ctx.fillStyle = c; ctx.globalAlpha = on ? 0.4 : 0.14;
      ctx.fillRect(a, top, b - a - 1, 2 * (mid - top));
      ctx.globalAlpha = 1;
      ctx.fillStyle = c;
      const y = 2 * mid - top + 17 + (i % 2) * 15;
      ctx.fillText(w.word.replace(/[.,!?]/g, ""), (a + b) / 2, y);
    });
    ctx.fillStyle = col("--ink");
    ctx.globalAlpha = 0.8;
    const cw = (R - L) / pk.length;
    pk.forEach(([a, b], i) => {
      const y0 = mid - (b / mx) * (mid - top), y1 = mid - (a / mx) * (mid - top);
      ctx.fillRect(L + i * cw, y0, Math.max(1, cw - 0.5), Math.max(1, y1 - y0));
    });
    ctx.globalAlpha = 1;
    ctx.fillStyle = col("--muted"); ctx.textAlign = "left"; ctx.font = "700 12px Nunito, sans-serif";
    ctx.fillText(`${dur.toFixed(1)} s · ${x.length.toLocaleString()} numbers at 16,000 per second`, L, 16);
    if (playT != null) {
      ctx.strokeStyle = col("--accent"); ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(tx(playT), top - 4); ctx.lineTo(tx(playT), 2 * mid - top + 4); ctx.stroke();
    }
  }

  // ---------- twister card ----------
  function showTwister() {
    const t = C.TWISTERS[S.tw];
    $("tw-stars").innerHTML = "★".repeat(t.stars) + `<span class="off">${"★".repeat(3 - t.stars)}</span>`;
    $("tw-stars").setAttribute("aria-label", `Difficulty: ${t.stars} of 3 stars`);
    const best = S.bestAcc[S.tw];
    $("tw-text").innerHTML = esc(t.text) + (best != null ? ` <span class="tw-free">(your best: ${best}%)</span>` : "");
  }
  $("tw-new").addEventListener("click", () => {
    S.tw = C.pick(Math.random, S.tw);
    showTwister();
    ML.say(`New one! ${"★".repeat(C.TWISTERS[S.tw].stars)} Read it once in your head, then go for it.`);
  });
  document.querySelectorAll("#mode button").forEach((b) =>
    b.addEventListener("click", () => {
      document.querySelectorAll("#mode button").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); });
      S.mode = b.dataset.m;
      $("twister").classList.toggle("hidden", S.mode !== "twister");
      $("diff-title").classList.toggle("hidden", S.mode !== "twister");
      $("diff-legend").classList.toggle("hidden", S.mode !== "twister");
      $("diff").innerHTML = "";
      ML.say(S.mode === "free"
        ? `Free talk! Say <b>anything</b>: a joke, your name, a silly made-up word. Can you catch Whisper guessing a real word instead?`
        : `Back to tongue twisters. Press <b>New twister</b> for a different one.`);
    })
  );

  // ---------- model ----------
  const dl = VLM.loaderUI($("dl"));
  $("wake").addEventListener("click", wake);
  async function wake() {
    $("wake").disabled = true;
    ML.say(`Waking up Whisper… it's about <b>70 MB</b>, so this can take a minute. Only the first time!`);
    dl.busy("Loading Transformers.js…");
    try {
      const m = await VLM.lib();
      S.asr = await m.pipeline("automatic-speech-recognition", MODEL, {
        dtype: { encoder_model: "fp32", decoder_model_merged: "q8" },
        progress_callback: VLM.tracker((f, b) => dl.set(f, b)),
      });
      dl.done("Ready! Whisper now runs on your computer.");
      setReady(true);
      ML.say(`Whisper is awake! <b>Hold the red button</b> (or Space) and say the tongue twister. Let go when you're done.`);
    } catch (err) {
      console.warn(err);
      dl.fail("Couldn't download the model. Check your internet and try again.");
      $("wake").disabled = false;
      ML.say(`Oh no, I couldn't download Whisper. Try the button again in a moment.`);
    }
  }
  function setReady(on) {
    const ok = on && !!S.asr;
    $("rec").disabled = !ok;
    $("upload").disabled = !ok;
    $("up-lbl").setAttribute("aria-disabled", String(!ok));
    $("up-lbl").style.opacity = ok ? "" : ".5";
    recLabel();
  }
  function recLabel() {
    const span = $("rec").querySelector("span");
    if (!S.asr) span.textContent = "Wake the model first";
    else if (S.rec) span.textContent = "Listening… let go to stop";
    else if (S.starting) span.textContent = "Opening microphone…";
    else if (S.busy) span.textContent = "Whisper is thinking…";
    else span.textContent = "Hold to talk";
    $("rec").classList.toggle("live", !!S.rec);
    $("rec").setAttribute("aria-pressed", String(!!S.rec));
  }

  // ---------- recording ----------
  async function startRec() {
    if (S.rec || S.starting || S.busy || !S.asr) return;
    const md = navigator.mediaDevices;
    if (!md || !md.getUserMedia || !window.isSecureContext || !window.MediaRecorder) {
      ML.say(`Your browser won't let me use the microphone here. You can still <b>use a sound file</b> instead!`);
      ML.toast("Microphone not available");
      return;
    }
    stopPlay();
    S.starting = true; recLabel();
    let stream;
    try {
      stream = await md.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      S.starting = false; recLabel();
      const denied = e && (e.name === "NotAllowedError" || e.name === "SecurityError");
      ML.say(denied
        ? `The microphone is <b>blocked</b>. To allow it, click the little lock or camera icon next to the web address and turn the microphone on. Or use a sound file instead!`
        : `I couldn't find a microphone. Is one plugged in? You can also use a sound file.`);
      ML.toast(denied ? "Microphone permission denied" : "No microphone found");
      return;
    }
    S.starting = false;
    const a = audio();
    try { await a.resume(); } catch (e) {}
    const src = a.createMediaStreamSource(stream), an = a.createAnalyser();
    an.fftSize = 2048; src.connect(an); // not connected to the speakers: no echo
    let mr;
    try { mr = new MediaRecorder(stream); } catch (e) {
      stream.getTracks().forEach((t) => t.stop());
      ML.toast("This browser can't record audio. Try a sound file!");
      recLabel();
      return;
    }
    const r = { stream, src, an, mr, chunks: [], t0: performance.now(), levels: [], raf: 0 };
    mr.ondataavailable = (e) => { if (e.data && e.data.size) r.chunks.push(e.data); };
    mr.onstop = () => finishRec(r);
    mr.start();
    r.timer = setTimeout(stopRec, MAX_REC * 1000);
    S.rec = r;
    recLabel();
    lightStep(0);
    ML.say(S.mode === "twister" ? `I'm listening! Say: <b>${esc(C.TWISTERS[S.tw].text)}</b>` : `I'm listening! Say anything you like.`);
    drawLive();
  }

  function stopRec() {
    const r = S.rec;
    if (!r) return;
    S.rec = null;
    clearTimeout(r.timer);
    cancelAnimationFrame(r.raf);
    r.dur = (performance.now() - r.t0) / 1000;
    try { r.mr.stop(); } catch (e) { finishRec(r); }
    recLabel();
  }

  async function finishRec(r) {
    if (r.finished) return;
    r.finished = true;
    r.stream.getTracks().forEach((t) => t.stop()); // microphone light goes off
    try { r.src.disconnect(); } catch (e) {}
    $("t0").textContent = r.dur ? r.dur.toFixed(1) + " s" : "";
    if (!r.chunks.length) { ML.toast("I didn't get any sound. Try again!"); drawIdle("Nothing recorded"); return; }
    const blob = new Blob(r.chunks, { type: r.mr.mimeType || "audio/webm" });
    await handleAudio(await blob.arrayBuffer(), MAX_REC + 1);
  }

  // ---------- decode -> 16 kHz mono -> Whisper ----------
  async function handleAudio(arrayBuf, maxSec) {
    S.busy = true; recLabel(); setReady(false);
    try {
      lightStep(1);
      const t = performance.now();
      const ab = await audio().decodeAudioData(arrayBuf);
      const chans = [];
      for (let c = 0; c < ab.numberOfChannels; c++) chans.push(ab.getChannelData(c));
      let mono = C.toMono(chans);
      if (mono.length > maxSec * ab.sampleRate) { mono = mono.subarray(0, Math.floor(maxSec * ab.sampleRate)); ML.toast(`Only the first ${maxSec} seconds are used.`); }
      const x16 = C.resample(mono, ab.sampleRate, C.SR);
      const trimmed = C.trimSilence(x16, C.SR);
      $("t1").textContent = `${Math.round(performance.now() - t)} ms`;
      $("inside-text").innerHTML = `<div>Your recording had <b>${ab.sampleRate.toLocaleString()}</b> numbers per second. I shrank it to <b>16,000</b>, Whisper's favourite, and cut off the quiet bits: <b>${(trimmed.x.length / C.SR).toFixed(1)} s</b> left.</div>`;
      if (trimmed.x.length < C.SR * 0.3) {
        S.clip = null; S.words = [];
        drawIdle("Too quiet: I couldn't hear any talking");
        ML.say(`Hmm, that was <b>very quiet</b>. Hold the button, talk close to the microphone, then let go.`);
        return;
      }
      S.clip = trimmed.x;
      S.words = [];
      drawClip();
      await transcribe(trimmed.x);
    } catch (err) {
      console.warn(err);
      ML.say(`Oops, I couldn't read that sound. Try recording again, or a different file (mp3, wav, m4a, webm…).`);
      ML.toast("Couldn't decode the audio");
    } finally {
      S.busy = false; setReady(true);
    }
  }

  async function transcribe(x) {
    lightStep(2);
    $("inside-text").innerHTML = `<div>Turning the sound into a picture of pitches (80 rows × 100 columns per second), then the listener brain studies it and the writer brain writes…</div>`;
    ML.say(`Thinking… Whisper is listening to your recording.`);
    await new Promise((r) => setTimeout(r, 30));
    lightStep(3);
    const t = performance.now();
    let out = null;
    if (S.wordTs !== false) {
      try { out = await S.asr(x, { return_timestamps: "word" }); S.wordTs = true; }
      catch (e) { console.warn("word timestamps unavailable, falling back", e); S.wordTs = false; }
    }
    if (!out) {
      try { out = await S.asr(x, { return_timestamps: true }); }
      catch (e) { console.warn(e); out = await S.asr(x); }
    }
    lightStep(4);
    const ms = performance.now() - t;
    $("t2").textContent = ""; $("t3").textContent = ""; $("t4").textContent = `${(ms / 1000).toFixed(1)} s`;
    const text = String(out.text || "").trim();
    let words = C.wordTimes(out.chunks);
    if (!words.length) words = C.normWords(text).map((n, i, a) => ({ word: n, norm: n, t0: (i / a.length) * (x.length / C.SR), t1: ((i + 1) / a.length) * (x.length / C.SR) }));
    S.words = words;
    $("inside-text").innerHTML = `<div>Whisper wrote <b>${words.length}</b> word${words.length === 1 ? "" : "s"} in <b>${(ms / 1000).toFixed(1)} s</b>, right here on your device.${S.wordTs ? " It also worked out <b>when</b> you said each word (the coloured boxes)." : ""}</div>`;
    showResult(text);
    $("play").disabled = false;
  }

  // ---------- results + game ----------
  function showResult(text) {
    if (!text || /^\[.*\]$|^\(.*\)$/.test(text)) {
      $("heard").innerHTML = `<span class="placeholder">Whisper didn't hear any words${text ? ` (it wrote “${esc(text)}”)` : ""}.</span>`;
      $("acc-big").textContent = ""; $("diff").innerHTML = "";
      drawClip();
      ML.say(`Whisper didn't catch any words. Try again a bit louder and slower!`);
      return;
    }
    $("heard").innerHTML = S.words.map((w, i) => `<span class="hw" data-i="${i}">${esc(w.word)}</span>`).join(" ");
    if (S.mode === "free") {
      S.words.forEach((w) => (w.status = "free"));
      $("acc-big").textContent = "";
      $("diff").innerHTML = "";
      $("trick").disabled = false;
      drawClip();
      ML.say(`Whisper heard: “<b>${esc(text)}</b>”. Is that right? If you said a made-up word and it wrote a real one, tap <b>Whisper guessed wrong!</b>`);
      return;
    }
    const tw = C.TWISTERS[S.tw];
    const r = C.score(tw.text, S.words.map((w) => w.norm));
    S.words.forEach((w, i) => (w.status = r.hypStatus[i]));
    drawClip();
    $("diff").innerHTML = r.ops.map((o, k) => {
      const delay = reduced() ? 0 : k * 50;
      if (o.op === "ok") return `<span class="dw ok" style="animation-delay:${delay}ms">${esc(o.ref)}</span>`;
      if (o.op === "sub") return `<span class="dw sub" style="animation-delay:${delay}ms">${esc(o.ref)}<small>heard “${esc(o.hyp)}”</small></span>`;
      if (o.op === "del") return `<span class="dw del" style="animation-delay:${delay}ms">${esc(o.ref)}<small>missed</small></span>`;
      return `<span class="dw ins" style="animation-delay:${delay}ms">+${esc(o.hyp)}<small>extra</small></span>`;
    }).join("");
    const acc = r.acc;
    const big = $("acc-big");
    big.textContent = acc + "%";
    big.className = "acc-big " + (acc >= 80 ? "good" : acc >= 50 ? "mid" : "bad");
    $("st-acc").textContent = acc + "%";
    const pts = C.roundPoints(acc, tw.stars);
    S.points += pts;
    S.streak = acc >= 80 ? S.streak + 1 : 0;
    const prevBest = S.bestAcc[S.tw];
    if (prevBest == null || acc > prevBest) S.bestAcc[S.tw] = acc;
    if (pts > S.best) S.best = pts;
    $("st-streak").textContent = S.streak;
    $("st-pts").textContent = S.points;
    $("st-best").textContent = S.best ? S.best + " pts" : "–";
    showTwister();

    const miss = r.ops.find((o) => o.op === "sub");
    let line;
    if (acc === 100) { line = `<b>PERFECT!</b> Every single word matched. +${pts} points!`; if (!reduced()) ML.confetti(90); }
    else if (acc >= 80) line = `Great job! <b>${acc}%</b> of the words matched. +${pts} points.${miss ? ` Whisper heard “${esc(miss.hyp)}” instead of “${esc(miss.ref)}”.` : ""}`;
    else if (acc >= 50) line = `Not bad: <b>${acc}%</b>.${miss ? ` Whisper heard “<b>${esc(miss.hyp)}</b>” when the twister says “<b>${esc(miss.ref)}</b>”.` : ""} Try a little slower!`;
    else line = `Tricky! Only <b>${acc}%</b> matched. Tongue twisters are hard for people <i>and</i> for speech models. Try again slowly!`;
    if (S.streak >= 2) line += ` Streak: <b>${S.streak}</b> in a row!`;
    ML.say(line);
    checkChals(acc, tw);
    save();
  }

  function setChal(id, msg) {
    if (msg) $("p-" + id) && ($("p-" + id).textContent = msg);
    if (S.chals[id]) return;
    S.chals[id] = true;
    paintChals();
    ML.toast(`Challenge done! ${ML.icon("trophy")}`);
    save();
  }
  function paintChals() {
    ["perfect", "streak", "hard", "trick"].forEach((id) => $("c-" + id).classList.toggle("done", !!S.chals[id]));
    const best = Object.values(S.bestAcc);
    $("p-perfect").textContent = best.length ? `Your best so far: ${Math.max(...best)}%` : "";
    $("p-streak").textContent = `Streak now: ${S.streak} / 3`;
    const hard = C.TWISTERS.map((t, i) => (t.stars === 3 && S.bestAcc[i] != null ? S.bestAcc[i] : null)).filter((v) => v != null);
    $("p-hard").textContent = hard.length ? `Best three-star score: ${Math.max(...hard)}%` : "";
  }
  function checkChals(acc, tw) {
    paintChals();
    if (acc === 100) setChal("perfect");
    if (S.streak >= 3) setChal("streak");
    if (tw.stars === 3 && acc >= 80) setChal("hard");
  }
  $("trick").addEventListener("click", () => {
    $("trick").disabled = true;
    setChal("trick");
    ML.say(`You caught it! Whisper's writer brain prefers words it has seen before, so it <b>guesses</b> a real word instead of your made-up one. That's called a <b>language-model bias</b>.`);
  });

  // ---------- playback with karaoke highlight ----------
  function stopPlay() {
    if (!S.playing) return;
    try { S.playing.src.stop(); } catch (e) {}
    cancelAnimationFrame(S.playing.raf);
    S.playing = null;
    document.querySelectorAll("#heard .hw.now").forEach((e) => e.classList.remove("now"));
    drawClip();
  }
  $("play").addEventListener("click", async () => {
    if (S.playing) return stopPlay();
    if (!S.clip) return;
    const a = audio();
    try { await a.resume(); } catch (e) {}
    const b = a.createBuffer(1, S.clip.length, C.SR);
    b.copyToChannel(S.clip, 0);
    const src = a.createBufferSource();
    src.buffer = b; src.connect(a.destination);
    const t0 = a.currentTime;
    S.playing = { src, raf: 0 };
    src.onended = stopPlay;
    src.start();
    const tick = () => {
      if (!S.playing) return;
      const t = a.currentTime - t0;
      drawClip(t);
      document.querySelectorAll("#heard .hw").forEach((e) => {
        const w = S.words[+e.dataset.i];
        e.classList.toggle("now", !!w && w.t0 != null && t >= w.t0 && t < w.t1);
      });
      S.playing.raf = requestAnimationFrame(tick);
    };
    tick();
  });

  // ---------- inputs: hold or tap, Space, file ----------
  let downAt = 0;
  $("rec").addEventListener("pointerdown", (e) => {
    if ($("rec").disabled) return;
    e.preventDefault();
    if (S.rec) { stopRec(); return; } // second tap stops
    downAt = performance.now();
    try { $("rec").setPointerCapture(e.pointerId); } catch (err) {} // still get "let go" if the finger slides off
    startRec();
  });
  $("rec").addEventListener("pointerup", () => {
    if (S.rec && performance.now() - downAt > HOLD_MS && performance.now() - S.rec.t0 > 150) stopRec();
  });
  $("rec").addEventListener("click", (e) => { if (e.detail === 0) (S.rec ? stopRec() : startRec()); }); // keyboard Enter
  const typing = (el) => el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
  window.addEventListener("keydown", (e) => {
    if (e.code !== "Space" || typing(e.target) || !S.asr) return;
    e.preventDefault();
    if (!e.repeat && !S.rec) startRec();
  });
  window.addEventListener("keyup", (e) => {
    if (e.code !== "Space" || typing(e.target)) return;
    e.preventDefault();
    if (S.rec) stopRec();
  });
  $("upload").addEventListener("change", async () => {
    const f = $("upload").files && $("upload").files[0];
    $("upload").value = "";
    if (!f || S.busy || S.rec) return;
    stopPlay();
    $("t0").textContent = "file";
    ML.say(`Reading <b>${esc(f.name)}</b>…`);
    await handleAudio(await f.arrayBuffer(), MAX_FILE);
  });

  function lightStep(i) {
    document.querySelectorAll("#pipe .pstep").forEach((p) => {
      const s = +p.dataset.s;
      p.classList.toggle("on", s <= i);
      p.classList.toggle("busy", s === i && i > 0 && i < 4);
    });
  }

  // stop the microphone if the page is hidden or closed
  document.addEventListener("visibilitychange", () => { if (document.hidden && S.rec) stopRec(); });
  window.addEventListener("pagehide", () => { if (S.rec) stopRec(); });

  showTwister();
  paintChals();
  $("st-best").textContent = S.best ? S.best + " pts" : "–";
  drawIdle("Wake up Whisper, then hold the button and talk");
  window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => (S.clip ? drawClip() : drawIdle("Hold the button and talk")));
})();
