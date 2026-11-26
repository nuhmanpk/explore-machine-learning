// Ask My Notes: real sentence embeddings (MiniLM) in the browser, meaning search vs keyword search, live.
(function () {
  const MODEL = "Xenova/all-MiniLM-L6-v2";
  const C = window.RagCore;
  const $ = (id) => document.getElementById(id);
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const TRIES = [
    "What's the biggest beast in the sea?",
    "Which planet is rusty?",
    "fastest runner in the wild",
    "creature with more than one heart",
    "Why do we get chilly bumps on our skin?",
    "How does a computer get smarter?",
    "Why is a nap good for remembering?",
  ];
  const TOPIC_VAR = { animals: "--rl", space: "--vision", body: "--diff", ml: "--nn", mine: "--accent" };

  const state = {
    notes: C.NOTES.map((n) => ({ text: n.text, topic: n.topic, vec: null })),
    ext: null,
    ready: false,
    busy: false,
    pending: false,
    k: 3,
    query: "",
    qvec: null,
    sem: null, // [{index, score}]
    kw: null,
    pca: null,
    pts: null, // 2-D note positions (raw PCA units)
    star: null, // animated position (raw units)
    starTarget: null,
    hover: -1,
  };

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // ---------- questions to try ----------
  $("tries").innerHTML = TRIES.map((t) => `<button type="button">${esc(t)}</button>`).join("");
  $("tries").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    $("q").value = b.textContent;
    onInput();
  });

  // ---------- typing ----------
  let debounce = 0;
  $("q").addEventListener("input", onInput);
  function onInput() {
    state.query = $("q").value;
    runKeyword();
    clearTimeout(debounce);
    debounce = setTimeout(runSemantic, 220);
  }

  document.querySelectorAll("#kseg button").forEach((b) =>
    b.addEventListener("click", () => {
      document.querySelectorAll("#kseg button").forEach((x) => x.classList.toggle("on", x === b));
      state.k = +b.dataset.k;
      $("k-val").textContent = state.k;
      renderSem(); renderAnswer(); drawMap();
    })
  );
  $("see-prompt").addEventListener("click", () => {
    const g = $("grownups");
    g.open = true;
    $("prompt").scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
  });

  // ---------- keyword search (works without the model) ----------
  function runKeyword() {
    const q = state.query.trim();
    if (!q) { state.kw = null; renderKw(); return; }
    const scores = C.keywordScores(q, state.notes);
    state.kw = C.topK(scores, 5).map((i) => ({ index: i, score: scores[i] })).filter((h) => h.score > 0);
    renderKw();
  }

  // ---------- meaning search ----------
  async function embed(texts) {
    const out = await state.ext(texts, { pooling: "mean", normalize: true });
    const d = out.dims[out.dims.length - 1];
    return texts.map((_, i) => out.data.slice(i * d, (i + 1) * d));
  }

  async function runSemantic() {
    if (!state.ready) { renderAnswer(); return; }
    if (state.busy) { state.pending = true; return; }
    const q = state.query.trim();
    if (!q) {
      state.sem = null; state.qvec = null; state.starTarget = null;
      renderSem(); renderAnswer(); drawMap();
      return;
    }
    state.busy = true;
    try {
      const [v] = await embed([q]);
      state.qvec = v;
      const scores = state.notes.map((n) => C.dot(v, n.vec));
      state.sem = C.topK(scores, 5).map((i) => ({ index: i, score: scores[i] }));
      state.starTarget = C.pcaProject(state.pca, v);
      if (!state.star || reduce) state.star = state.starTarget.slice();
      renderSem(); renderAnswer(); animateMap(); narrate(q); checkChallenges(q);
    } catch (err) {
      console.warn(err);
      ML.toast("Something went wrong while searching. Try again!");
    }
    state.busy = false;
    if (state.pending) { state.pending = false; if (state.query.trim() !== q) runSemantic(); }
  }

  // ---------- model ----------
  const dl = VLM.loaderUI($("dl"));
  const dlBar = $("dl").querySelector(".dl-bar > span");
  const dlTxt = $("dl").querySelector(".dl-txt");
  $("wake").addEventListener("click", wake);
  async function wake() {
    $("wake").disabled = true;
    ML.say(`Waking up… I'm downloading my <b>meaning brain</b> (about 23 MB). This only happens once.`);
    dl.busy("Loading Transformers.js…");
    try {
      const m = await VLM.lib();
      const track = VLM.tracker((f, b) => dl.set(f, b));
      state.ext = await m.pipeline("feature-extraction", MODEL, { dtype: "q8", progress_callback: track });
      await embedAllNotes();
      state.ready = true;
      dl.done(`Ready! ${state.notes.length} notes read. Everything runs on your computer.`);
      ML.say(`I've read all ${state.notes.length} notes and turned each one into <b>384 numbers</b>. Now ask me anything, in your own words!`);
      if (!state.query.trim()) { $("q").value = TRIES[0]; state.query = TRIES[0]; runKeyword(); }
      $("q").focus({ preventScroll: true });
      runSemantic();
    } catch (err) {
      console.warn(err);
      dl.fail("Couldn't download the model. Check your internet and try again.");
      $("wake").disabled = false;
      ML.say(`Oh no, I couldn't download my brain. Maybe the internet is sleepy? Try the button again.`);
    }
  }

  async function embedAllNotes() {
    const todo = state.notes.filter((n) => !n.vec);
    const B = 8;
    for (let i = 0; i < todo.length; i += B) {
      const chunk = todo.slice(i, i + B);
      const vecs = await embed(chunk.map((n) => n.text));
      chunk.forEach((n, j) => (n.vec = vecs[j]));
      const done = Math.min(i + B, todo.length);
      dlBar.classList.remove("indet");
      dlBar.style.width = ((done / todo.length) * 100).toFixed(0) + "%";
      dlTxt.textContent = `Reading notes… ${done} / ${todo.length}`;
    }
    refitMap();
  }

  function refitMap() {
    state.pca = C.pcaFit(state.notes.map((n) => n.vec));
    state.pts = state.notes.map((n) => C.pcaProject(state.pca, n.vec));
    if (state.qvec) state.star = state.starTarget = C.pcaProject(state.pca, state.qvec);
  }

  // ---------- add a note ----------
  $("add-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = $("add-text").value.trim().replace(/\s+/g, " ");
    if (text.length < 8) return ML.toast("Write a little more, a whole sentence works best!");
    if (state.notes.some((n) => n.text.toLowerCase() === text.toLowerCase())) return ML.toast("I already have that note!");
    if (state.notes.length >= 80) return ML.toast("My notebook is full!");
    const note = { text, topic: "mine", vec: null };
    $("add-text").value = "";
    if (state.ready) {
      try { [note.vec] = await embed([text]); } catch (err) { console.warn(err); return ML.toast("Couldn't read that note. Try again!"); }
    }
    state.notes.push(note);
    if (state.ready) refitMap();
    ML.say(`Got it! Note ${state.notes.length} is yours. Now ask about it using <b>different words</b> and see if I can find it.`);
    $("q").value = ""; state.query = "";
    $("q").focus({ preventScroll: true });
    runKeyword(); runSemantic(); drawMap();
  });

  // ---------- rendering ----------
  function highlight(text, qTokens) {
    const set = new Set(qTokens);
    return text.split(/([A-Za-z0-9’']+)/).map((part, i) => {
      if (i % 2 === 0) return esc(part);
      const t = C.tokenize(part)[0];
      return t && set.has(t) ? `<mark>${esc(part)}</mark>` : esc(part);
    }).join("");
  }

  function hitHTML(h, rank, width, scoreTxt, tag, qTokens) {
    const n = state.notes[h.index];
    const zero = tag && /^0 /.test(tag);
    return `<div class="hit${n.topic === "mine" ? " mine" : ""}${zero ? " zero" : ""}">
      <div class="top"><span class="n">${rank}</span><span class="bt"><span class="bf" style="width:${(Math.max(0, Math.min(1, width)) * 100).toFixed(1)}%"></span></span><span class="sc">${scoreTxt}</span></div>
      <div>${highlight(n.text, qTokens)}</div>
      ${tag ? `<span class="tag">${tag}</span>` : ""}
    </div>`;
  }

  function renderSem() {
    const host = $("sem");
    if (!state.ready) { host.innerHTML = `<p class="empty">Wake up the model to search by meaning.</p>`; return; }
    if (!state.sem) { host.innerHTML = `<p class="empty">Type a question to start.</p>`; return; }
    const qt = C.tokenize(state.query);
    host.innerHTML = state.sem.slice(0, state.k).map((h, i) => {
      const shared = C.sharedWords(state.query, state.notes[h.index].text).length;
      return hitHTML(h, i + 1, h.score, h.score.toFixed(2), `${shared} shared word${shared === 1 ? "" : "s"}`, qt);
    }).join("");
  }

  function renderKw() {
    const host = $("kw");
    if (!state.query.trim()) { host.innerHTML = `<p class="empty">Type a question to start.</p>`; return; }
    if (!state.kw.length) { host.innerHTML = `<p class="empty">No note shares a single word with your question. Keyword search is stuck!</p>`; return; }
    const qt = C.tokenize(state.query);
    const max = state.kw[0].score || 1;
    host.innerHTML = state.kw.slice(0, state.k).map((h, i) => {
      const shared = C.sharedWords(state.query, state.notes[h.index].text).length;
      return hitHTML(h, i + 1, h.score / max, h.score.toFixed(1), `${shared} shared word${shared === 1 ? "" : "s"}`, qt);
    }).join("");
  }

  function currentHits() {
    if (!state.sem) return [];
    return state.sem.slice(0, state.k).map((h) => ({ ...h, text: state.notes[h.index].text }));
  }

  function renderAnswer() {
    const q = state.query.trim();
    if (!state.ready) {
      $("answer").innerHTML = q ? "Wake up the model and I'll find the notes that <b>mean</b> the same as your question." : "Ask me something and I'll look it up in my notes!";
      $("sources").innerHTML = "";
      $("prompt").textContent = q ? C.buildPrompt(q, []) : "Type a question to see the prompt.";
      return;
    }
    const hits = currentHits();
    const a = C.robotAnswer(q, hits);
    $("answer").innerHTML = esc(a.text).replace(/\[(\d)\]/g, '<span class="cite">[$1]</span>');
    $("sources").innerHTML = a.cites.map((i) => `<li>Note ${i + 1}${state.notes[i].topic === "mine" ? " (yours)" : ""}</li>`).join("");
    $("prompt").textContent = q ? C.buildPrompt(q, hits) : "Type a question to see the prompt.";
  }

  function narrate(q) {
    const top = state.sem[0];
    const n = state.notes[top.index];
    const kwTop = state.kw && state.kw[0];
    const shared = C.sharedWords(q, n.text).length;
    let msg;
    if (top.score < 0.3) msg = `Hmm, my best note only scores <b>${top.score.toFixed(2)}</b>. I don't think my notes cover that. Try asking about animals, space, your body or AI!`;
    else if (!kwTop) msg = `Keyword search found <b>nothing</b>, but meaning search found a match (${top.score.toFixed(2)}) with ${shared ? shared + " shared word" + (shared > 1 ? "s" : "") : "<b>zero</b> shared words"}!`;
    else if (kwTop.index !== top.index) msg = `We disagree! Keyword search likes note ${kwTop.index + 1}, but the closest <b>meaning</b> is note ${top.index + 1} (${top.score.toFixed(2)}).`;
    else msg = `Both searches agree on note ${top.index + 1}. Meaning score <b>${top.score.toFixed(2)}</b>. Try saying it with totally different words!`;
    ML.say(msg);
  }

  // ---------- challenges ----------
  const tick = (id) => {
    const el = $(id);
    if (el.classList.contains("done")) return;
    el.classList.add("done");
    ML.toast("Challenge complete!");
    ML.confetti(40);
  };
  function checkChallenges(q) {
    if (!state.sem || !C.tokenize(q).length) return;
    const top = state.sem[0];
    const topNote = state.notes[top.index];
    if (top.score >= 0.3 && C.sharedWords(q, topNote.text).length === 0) tick("c-zero");
    if (state.kw && state.kw.length === 0 && top.score >= 0.4) tick("c-fail");
    const mineHit = state.sem.slice(0, 3).find((h) => state.notes[h.index].topic === "mine");
    if (mineHit && mineHit.score >= 0.3 && mineHit.score < 0.95) tick("c-add");
  }

  // ---------- the meaning map ----------
  const MW = 560, MH = 330;
  const map = $("map");
  const mapCtx = ML.setupCanvas(map, MW, MH).ctx;
  function frame() {
    const xs = state.pts.map((p) => p[0]), ys = state.pts.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const sx = (MW - 60) / (x1 - x0 || 1), sy = (MH - 50) / (y1 - y0 || 1);
    return (p) => [30 + (p[0] - x0) * sx, 25 + (p[1] - y0) * sy];
  }
  function drawMap() {
    const ctx = mapCtx;
    ctx.clearRect(0, 0, MW, MH);
    const muted = ML.cssVar("--muted");
    if (!state.pts) {
      ctx.fillStyle = muted;
      ctx.font = "800 15px Nunito, sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(state.ready ? "" : "The meaning map appears once the model has read the notes.", MW / 2, MH / 2);
      return;
    }
    const to = frame();
    const P = state.pts.map(to);
    const top = state.sem ? state.sem.slice(0, state.k) : [];
    const accent = ML.cssVar("--accent"), ink = ML.cssVar("--ink");
    let S = null;
    if (state.star) {
      S = to(state.star);
      S = [ML.clamp(S[0], 14, MW - 14), ML.clamp(S[1], 14, MH - 14)];
      top.forEach((h) => {
        const p = P[h.index];
        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.25 + Math.max(0, h.score) * 0.75;
        ctx.lineWidth = 1 + Math.max(0, h.score) * 5;
        ctx.beginPath(); ctx.moveTo(S[0], S[1]); ctx.lineTo(p[0], p[1]); ctx.stroke();
      });
      ctx.globalAlpha = 1;
    }
    const topSet = new Map(top.map((h, i) => [h.index, i + 1]));
    state.notes.forEach((n, i) => {
      const p = P[i];
      const r = topSet.has(i) ? 11 : i === state.hover ? 8 : 6;
      ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
      ctx.fillStyle = ML.cssVar(TOPIC_VAR[n.topic]);
      ctx.globalAlpha = topSet.size && !topSet.has(i) ? 0.55 : 1;
      ctx.fill();
      ctx.globalAlpha = 1;
      if (topSet.has(i) || i === state.hover) { ctx.strokeStyle = ink; ctx.lineWidth = 2.5; ctx.stroke(); }
      if (topSet.has(i)) {
        ctx.fillStyle = "#fff"; ctx.font = "800 11px Nunito, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(topSet.get(i), p[0], p[1] + 0.5);
      }
    });
    if (S) drawStar(ctx, S[0], S[1], 13, accent, ink);
  }
  function drawStar(ctx, x, y, r, fill, stroke) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r;
      ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fillStyle = fill; ctx.fill();
    ctx.strokeStyle = stroke; ctx.lineWidth = 2.5; ctx.stroke();
  }
  let anim = 0;
  function animateMap() {
    cancelAnimationFrame(anim);
    if (!state.starTarget) { drawMap(); return; }
    const step = () => {
      const s = state.star, t = state.starTarget;
      s[0] += (t[0] - s[0]) * 0.18; s[1] += (t[1] - s[1]) * 0.18;
      drawMap();
      if (Math.hypot(t[0] - s[0], t[1] - s[1]) > 1e-4) anim = requestAnimationFrame(step);
      else { state.star = t.slice(); drawMap(); }
    };
    if (reduce) { state.star = state.starTarget.slice(); drawMap(); } else step();
  }

  function nearestDot(e) {
    if (!state.pts) return -1;
    const p = ML.canvasPoint(map, e, MW, MH);
    const to = frame();
    let best = -1, bd = 18 * 18;
    state.pts.forEach((q, i) => { const [x, y] = to(q); const d = (x - p.x) ** 2 + (y - p.y) ** 2; if (d < bd) { bd = d; best = i; } });
    return best;
  }
  function showNote(i) {
    state.hover = i;
    $("map-cap").innerHTML = i < 0
      ? "The meaning map: every note is a dot. Notes with similar meanings land close together. Tap a dot to read it."
      : `<b>Note ${i + 1}${state.notes[i].topic === "mine" ? " (yours)" : ""}:</b> ${esc(state.notes[i].text)}${state.qvec ? ` <span class="muted">· meaning score ${C.dot(state.qvec, state.notes[i].vec).toFixed(2)}</span>` : ""}`;
    drawMap();
  }
  map.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") { const i = nearestDot(e); if (i !== state.hover && i >= 0) showNote(i); } });
  map.addEventListener("pointerdown", (e) => showNote(nearestDot(e)));

  document.addEventListener("themechange", drawMap);
  drawMap();
  window.__liveRag = state; // handy for tests
})();
