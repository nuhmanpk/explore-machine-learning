// Sketch Charades: draw the secret word while real CLIP guesses live.
(function () {
  const MODEL = "Xenova/clip-vit-base-patch32";
  const C = window.SketchCore;
  const $ = (id) => document.getElementById(id);
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ROUND_SECS = 30, ROUNDS = 5, INTERVAL = 600, S = 320;
  const BEST_KEY = "live-sketch:best";

  const state = {
    clip: null,
    textCache: new Map(), // prompt -> normalised Float32Array
    textVecs: null, // vectors for C.WORDS with the current template
    template: C.TEMPLATES[0],
    busy: false,
    dirty: false,
    lastRun: 0,
    inked: false,
    mode: "easy",
    phase: "sleep", // sleep | idle | play | won | lost | over
    round: 0,
    roundId: 0,
    secret: null,
    recent: [],
    results: [], // "w" | "l" per round
    score: 0,
    deadline: 0,
    ranked: null,
  };

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const art = (w) => (/^[aeiou]/i.test(w) ? "an " : "a ") + esc(w);
  const artB = (w) => (/^[aeiou]/i.test(w) ? "an " : "a ") + `<b>${esc(w)}</b>`;

  // ---------- drawing pad ----------
  const pad = $("pad");
  const { ctx } = ML.setupCanvas(pad, S, S);
  let size = 12, drawing = false, last = null;
  const undo = [];
  function blank() { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, S, S); }
  blank();
  const snapshot = () => { undo.push(ctx.getImageData(0, 0, pad.width, pad.height)); if (undo.length > 25) undo.shift(); };
  function line(p) {
    ctx.strokeStyle = "#111"; ctx.lineWidth = size; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    last = p;
    state.inked = true;
    state.dirty = true;
  }
  const canDraw = () => state.phase !== "won" && state.phase !== "lost";
  pad.addEventListener("pointerdown", (e) => {
    if (!canDraw()) return;
    e.preventDefault();
    snapshot();
    drawing = true;
    last = ML.canvasPoint(pad, e, S, S);
    pad.setPointerCapture(e.pointerId);
    line({ x: last.x + 0.1, y: last.y });
  });
  pad.addEventListener("pointermove", (e) => { if (drawing) line(ML.canvasPoint(pad, e, S, S)); });
  const end = () => { if (drawing) { drawing = false; state.dirty = true; } };
  pad.addEventListener("pointerup", end);
  pad.addEventListener("pointercancel", end);
  document.querySelectorAll("#brush button").forEach((b) =>
    b.addEventListener("click", () => { document.querySelectorAll("#brush button").forEach((x) => x.classList.toggle("on", x === b)); size = +b.dataset.s; })
  );
  $("undo").addEventListener("click", () => {
    if (!canDraw()) return;
    const u = undo.pop();
    if (!u) return;
    ctx.putImageData(u, 0, 0);
    state.inked = undo.length > 0;
    state.dirty = true;
  });
  $("clear").addEventListener("click", () => {
    if (!canDraw()) return;
    snapshot(); blank();
    state.inked = false; state.dirty = false;
    renderBars(null);
  });
  function wipe() { undo.length = 0; blank(); state.inked = false; state.dirty = false; }

  // ---------- model ----------
  const dl = VLM.loaderUI($("dl"));
  $("wake").addEventListener("click", wake);
  async function wake() {
    $("wake").disabled = true;
    ML.say(`Waking up… I'm downloading my <b>picture brain</b> and my <b>word brain</b>. This only happens once.`);
    dl.busy("Loading Transformers.js…");
    try {
      const m = await VLM.lib();
      const track = VLM.tracker((f, b) => dl.set(f, b));
      const [tok, textModel, proc, visionModel] = await Promise.all([
        m.AutoTokenizer.from_pretrained(MODEL, { progress_callback: track }),
        m.CLIPTextModelWithProjection.from_pretrained(MODEL, { progress_callback: track, dtype: "q8" }),
        m.AutoProcessor.from_pretrained(MODEL, { progress_callback: track }),
        m.CLIPVisionModelWithProjection.from_pretrained(MODEL, { progress_callback: track, dtype: "q8" }),
      ]);
      state.clip = { m, tok, textModel, proc, visionModel };
      dl.busy(`Learning all ${C.WORDS.length} secret words…`);
      await loadWords();
      dl.done("Ready! Everything now runs on your computer.");
      state.phase = "idle";
      $("start").disabled = false;
      ML.say(`I'm awake and I know <b>${C.WORDS.length} words</b>. Press <b>Start game</b>, or just doodle and I'll guess!`);
    } catch (err) {
      console.warn(err);
      dl.fail("Couldn't download the model. Check your internet and try again.");
      $("wake").disabled = false;
      ML.say(`Oh no, I couldn't download my brain. Maybe the internet is sleepy? Try the button again.`);
    }
  }

  // Encode every word once per template (cached), so each guess only needs the picture brain.
  async function loadWords() {
    const { tok, textModel } = state.clip;
    const prompts = C.WORDS.map((w) => C.promptFor(w, state.template));
    const todo = prompts.filter((p) => !state.textCache.has(p));
    if (todo.length) {
      const { text_embeds } = await textModel(tok(todo, { padding: true, truncation: true }));
      const d = text_embeds.dims[text_embeds.dims.length - 1];
      todo.forEach((p, i) => state.textCache.set(p, VLM.normalize(text_embeds.data.slice(i * d, (i + 1) * d))));
    }
    state.textVecs = prompts.map((p) => state.textCache.get(p));
  }

  const sel = $("template");
  sel.innerHTML = C.TEMPLATES.map((t, i) => `<option value="${i}">${t === "{}" ? "just the word" : "“" + esc(t.replace("{}", "…")) + "”"}</option>`).join("");
  sel.addEventListener("change", async () => {
    state.template = C.TEMPLATES[+sel.value];
    if (!state.clip) return;
    sel.disabled = true;
    try { await loadWords(); } catch (err) { console.warn(err); }
    sel.disabled = false;
    state.dirty = state.inked;
    ML.toast(`Now every word reads as “${esc(C.promptFor("cat", state.template))}”`);
  });

  // ---------- guessing (throttled, never overlapping) ----------
  setInterval(() => {
    if (!state.clip || !state.textVecs || !state.inked) return;
    if (state.phase === "won" || state.phase === "lost") return;
    if (C.shouldGuess({ now: performance.now(), lastRun: state.lastRun, busy: state.busy, dirty: state.dirty, interval: INTERVAL })) guess();
  }, 120);

  async function guess() {
    state.busy = true;
    state.dirty = false;
    state.lastRun = performance.now();
    const id = state.roundId;
    try {
      const { m, proc, visionModel } = state.clip;
      const raw = VLM.toRaw(m, pad, 224);
      const { image_embeds } = await visionModel(await proc(raw));
      const img = VLM.normalize(image_embeds.data);
      const sims = state.textVecs.map((v) => C.dot(img, v));
      const ranked = C.rank(sims, C.WORDS, 100);
      if (id === state.roundId && (state.phase === "play" || state.phase === "idle" || state.phase === "over")) {
        state.ranked = ranked;
        renderBars(ranked);
        shout(ranked);
        if (state.phase === "play") {
          const r = C.rankOf(ranked, state.secret);
          if (C.isWin(r, state.mode)) win(r);
        }
      }
    } catch (err) {
      console.warn(err);
      ML.toast("Something went wrong while looking. Keep drawing!");
    }
    state.lastRun = performance.now();
    state.busy = false;
  }

  function renderBars(ranked) {
    const host = $("bars");
    if (!ranked) { host.innerHTML = `<p class="muted" style="margin:0">${state.clip ? "Draw something and I'll guess!" : "Wake up the model, then draw something."}</p>`; return; }
    if (host.querySelectorAll(".bar-row").length !== 5) {
      host.innerHTML = Array.from({ length: 5 }, () => `<div class="bar-row"><span class="bl"></span><span class="bt"><span class="bf"></span></span><span class="bp"></span></div>`).join("");
    }
    ranked.slice(0, 5).forEach((g, k) => {
      const row = host.children[k];
      row.classList.toggle("win", k === 0);
      row.classList.toggle("secret-row", state.phase === "play" || state.phase === "won" ? g.word === state.secret : false);
      row.querySelector(".bl").innerHTML = `<span class="rk">#${k + 1}</span>${esc(g.word)}`;
      row.querySelector(".bf").style.width = (g.prob * 100).toFixed(1) + "%";
      row.querySelector(".bp").textContent = Math.round(g.prob * 100) + "%";
    });
  }

  let lastShout = "";
  function shout(ranked) {
    const [a, b] = ranked;
    const pct = a.prob;
    let msg;
    if (pct > 0.6) msg = [`It's ${artB(a.word)}! Definitely ${art(a.word)}!`, `<b>${esc(a.word).toUpperCase()}!</b>`, `Oh oh oh! ${artB(a.word)}!`][state.roundId % 3];
    else if (pct > 0.25) msg = `Is it ${artB(a.word)}?!`;
    else msg = `Hmm… ${artB(a.word)}? Or maybe ${artB(b.word)}?`;
    if (msg === lastShout) return;
    lastShout = msg;
    const bubble = $("say");
    bubble.classList.add("shout");
    ML.say(msg);
  }

  // ---------- game flow ----------
  document.querySelectorAll("#mode button").forEach((b) =>
    b.addEventListener("click", () => {
      if (state.phase === "play") return ML.toast("Change the mode between games!");
      document.querySelectorAll("#mode button").forEach((x) => x.classList.toggle("on", x === b));
      state.mode = b.dataset.m;
    })
  );

  $("start").addEventListener("click", () => {
    if (!state.clip) return;
    if (state.phase === "won" || state.phase === "lost") return nextRound();
    newGame();
  });
  $("pass").addEventListener("click", () => { if (state.phase === "play") lose(true); });

  function newGame() {
    state.round = 0;
    state.score = 0;
    state.results = [];
    nextRound();
  }

  function nextRound() {
    state.round++;
    state.roundId++;
    state.secret = C.pickWord(C.WORDS, state.recent);
    state.recent = [state.secret, ...state.recent].slice(0, 8);
    state.phase = "play";
    state.ranked = null;
    wipe();
    renderBars(null);
    state.deadline = performance.now() + ROUND_SECS * 1000;
    $("secret").innerHTML = `<small>Secret word · round ${state.round} of ${ROUNDS}</small>Draw ${artB(state.secret)}`;
    $("start").disabled = true;
    $("pass").disabled = false;
    hideMsg();
    $("say").classList.remove("shout");
    lastShout = "";
    ML.say(`Round ${state.round}! Draw ${artB(state.secret)}. ${state.mode === "easy" ? "Get it into my <b>top 3</b>" : "Make it my <b>#1 guess</b>"} before the clock runs out!`);
    renderStats();
    tickClock();
  }

  function win(rankIndex) {
    const left = Math.max(0, (state.deadline - performance.now()) / 1000);
    const pts = C.roundScore(left, ROUND_SECS, state.mode);
    state.score += pts;
    state.results.push("w");
    state.phase = "won";
    $("say").classList.remove("shout");
    ML.say(`${rankIndex === 0 ? "I knew it!" : "Got it!"} It's ${artB(state.secret)}! You win <b>${pts} points</b> with ${left.toFixed(1)} seconds left.`);
    showMsg(`+${pts} points!`);
    ML.confetti(rankIndex === 0 ? 70 : 40);
    tick("c-win");
    if (state.mode === "hard" || rankIndex === 0) tick("c-hard");
    endRound();
  }

  function lose(passed) {
    state.results.push("l");
    state.phase = "lost";
    const top = state.ranked && state.ranked[0];
    $("say").classList.remove("shout");
    ML.say(passed
      ? `Passed! The word was ${artB(state.secret)}. Some words are tricky to draw.`
      : `Time's up! It was ${artB(state.secret)}${top ? `, but I was thinking <b>${esc(top.word)}</b>` : ""}. Try big, simple shapes!`);
    showMsg(passed ? "Passed" : "Time's up!");
    endRound();
  }

  function endRound() {
    $("pass").disabled = true;
    renderBars(state.ranked);
    if (state.round >= ROUNDS) {
      const best = Math.max(ML.store.get(BEST_KEY, 0) || 0, state.score);
      const isNew = state.score > (ML.store.get(BEST_KEY, 0) || 0);
      ML.store.set(BEST_KEY, best);
      if (state.score >= 600) tick("c-game");
      setTimeout(() => {
        state.phase = "over";
        $("secret").innerHTML = `<small>Game over</small>${state.score} points`;
        $("start").innerHTML = `${ML.icon("play")} Play again`;
        $("start").disabled = false;
        ML.say(`Game over! You scored <b>${state.score}</b> points${isNew && state.score > 0 ? ", a <b>new best</b>!" : "."} ${state.results.filter((r) => r === "w").length} of ${ROUNDS} drawings guessed. Play again, or try Hard mode!`);
        if (isNew && state.score > 0) ML.confetti(90);
        renderStats();
      }, 1600);
    } else {
      $("start").innerHTML = `${ML.icon("play")} Next round`;
      $("start").disabled = false;
    }
    renderStats();
  }

  function tickClock() {
    const now = performance.now();
    const left = Math.max(0, (state.deadline - now) / 1000);
    const low = left <= 10;
    $("clock").textContent = Math.ceil(left);
    $("clock").classList.toggle("low", low && state.phase === "play");
    $("timebar").classList.toggle("low", low);
    $("timebar").firstElementChild.style.width = ((left / ROUND_SECS) * 100).toFixed(2) + "%";
    if (state.phase !== "play") return;
    if (left <= 0) return lose(false);
    setTimeout(tickClock, reduce ? 250 : 100);
  }

  function renderStats() {
    $("s-round").textContent = state.round ? `${state.round}/${ROUNDS}` : "-";
    $("s-score").textContent = state.score;
    $("s-best").textContent = ML.store.get(BEST_KEY, 0) || 0;
    $("rounds").innerHTML = Array.from({ length: ROUNDS }, (_, i) => {
      const r = state.results[i];
      const now = !r && i === state.round - 1 && state.phase === "play";
      return `<i class="${r || ""}${now ? " now" : ""}" title="Round ${i + 1}">${r === "w" ? "✓" : r === "l" ? "✗" : i + 1}</i>`;
    }).join("");
  }

  let msgTimer = 0;
  function showMsg(t) {
    const el = $("msg");
    el.textContent = t;
    el.classList.add("show");
    clearTimeout(msgTimer);
    msgTimer = setTimeout(hideMsg, 2200);
  }
  function hideMsg() { $("msg").classList.remove("show"); }

  const tick = (id) => {
    const el = $(id);
    if (el.classList.contains("done")) return;
    el.classList.add("done");
    setTimeout(() => ML.toast("Challenge complete!"), 900);
  };

  renderStats();
  window.__liveSketch = state; // handy for tests
})();
