// Chop the Book: re-chunk the handbook live, retrieve a chunk for every question, sweep chunk sizes.
(function () {
  const C = window.ChunkCore;
  const $ = (id) => document.getElementById(id);
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const ST_LABEL = { hit: "hit", split: "split", buried: "buried", miss: "miss" };
  const ST_COLOR = { hit: "--good", split: "--warn", buried: null, miss: "--bad" };
  const PURPLE = "#8a5cf6";

  const state = {
    size: 20, ovPct: 0, ev: null, sel: 0, browse: null, // browse = chunk id picked by tapping the strip
    prev: null, // last evaluation, for the "glue it back" challenge
    sweeps: [], // [{ovPct, pts:[{size,r1,r3}]}]
    sweeping: false, best: 0,
  };
  $("win").textContent = C.WINDOW;

  // ---------- controls ----------
  const ovWords = () => Math.round((state.size * state.ovPct) / 100);
  ML.bindRange("#size", (v) => `${v} words`, (v) => { state.size = v; update("size"); });
  ML.bindRange("#ov", (v) => `${v}%`, (v) => { state.ovPct = v; update("ov"); });
  const ovOut = document.querySelector('[data-for="ov"]');

  $("qlist").addEventListener("click", (e) => {
    const b = e.target.closest(".qbtn");
    if (!b) return;
    state.sel = +b.dataset.q; state.browse = null;
    renderList(); renderPick(); drawStrip();
    const r = state.ev.results[state.sel];
    if (r.status === "split") tick("c-split");
    narrateQuestion(r);
  });

  // ---------- main update ----------
  let raf = 0;
  function update(what) {
    if (!state.ev && what) return; // first bindRange call fires before both values are set
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const before = state.ev;
      state.ev = C.evaluate(state.size, ovWords());
      if (ovOut) ovOut.textContent = `${state.ovPct}% (${ovWords()} word${ovWords() === 1 ? "" : "s"})`;
      state.browse = null;
      renderStats(); renderList(); renderPick(); drawStrip(); drawChart();
      if (before) { checkChallenges(before, what); narrate(before, what); }
    });
  }

  function renderStats() {
    const e = state.ev;
    $("nchunks").textContent = e.index.chunks.length;
    $("r1").textContent = Math.round(e.r1 * 100) + "%";
    $("r3").textContent = Math.round(e.r3 * 100) + "%";
    $("nsplit").textContent = e.counts.split;
  }

  function renderList() {
    $("qlist").innerHTML = state.ev.results.map((r) =>
      `<button type="button" role="option" aria-selected="${r.qi === state.sel}" class="qbtn${r.qi === state.sel ? " on" : ""}" data-q="${r.qi}">
        <span class="st ${r.status}">${ST_LABEL[r.status]}</span><span>${esc(C.QUESTIONS[r.qi].q)}</span></button>`).join("");
  }

  // The text of one chunk, with the answer marked and the unread tail faded.
  function chunkHTML(c, span) {
    const out = [];
    for (let i = c.start; i < c.end; i++) {
      if (i === c.read && c.read < c.end) out.push(`<span class="stop">Robo stops reading</span><span class="unread">`);
      let w = esc(C.WORDS[i]);
      if (span && i >= span[0] && i < span[1]) {
        const whole = c.start <= span[0] && c.read >= span[1];
        w = `<mark class="${whole ? "" : "part"}">${w}</mark>`;
      }
      out.push(w);
    }
    if (c.read < c.end) out.push("</span>");
    const pre = c.start > 0 && !/[.!?]$/.test(C.WORDS[c.start - 1]) ? "… " : "";
    const post = c.end < C.WORDS.length && !/[.!?]$/.test(C.WORDS[c.end - 1]) ? " …" : "";
    return pre + out.join(" ").replace(/<\/mark> <mark( class="[a-z]*")?>/g, " ") + post;
  }

  function renderPick() {
    const e = state.ev;
    if (state.browse != null) {
      const c = e.index.chunks[state.browse];
      $("pick").innerHTML = `<h4><i data-icon="book"></i> Chunk ${c.id + 1} of ${e.index.chunks.length} <span class="muted" style="font-size:.8rem">(words ${c.start + 1} to ${c.end})</span></h4><p class="txt">${chunkHTML(c, null)}</p>`;
      ML.hydrateIcons($("pick"));
      return;
    }
    const r = e.results[state.sel];
    const c = r.top[0].chunk;
    const why = {
      hit: "The whole answer is inside this chunk. Robo can answer!",
      split: "Only part of the answer made it into this chunk. The rest is in the next chunk over.",
      buried: "The answer is in this chunk, but past the part Robo reads. Too big!",
      miss: "Wrong chunk. The question matched other words better.",
    }[r.status];
    const ans = C.QUESTIONS[r.qi].a;
    $("pick").innerHTML = `<h4><span class="st ${r.status}" style="font-size:.7rem;font-weight:800;text-transform:uppercase;border-radius:999px;padding:2px 8px;color:#fff">${ST_LABEL[r.status]}</span> ${esc(C.QUESTIONS[r.qi].q)}</h4>
      <p class="txt"><b>Robo's best chunk (#${c.id + 1}, match ${r.top[0].score.toFixed(2)}):</b> ${chunkHTML(c, r.span)}</p>
      <p class="lost">${why}${r.status === "hit" ? "" : ` The answer was: <i>"${esc(ans)}"</i>`}${r.hit3 && r.status !== "hit" ? " (It is in the top 3, though.)" : ""}</p>`;
  }

  // ---------- the book strip ----------
  const COLS = 37, CW = 19, CH = 12, PADX = 4, PADY = 6;
  const ROWS = Math.ceil(C.WORDS.length / COLS);
  const SW = COLS * CW + PADX * 2, SH = ROWS * CH + PADY * 2;
  const strip = $("strip");
  const sctx = ML.setupCanvas(strip, SW, SH).ctx;
  const PAL = ["--accent", "#e0883a", "#2aa876", "#d9487c"];
  const col = (k) => (k.startsWith("--") ? ML.cssVar(k) : k);
  const cell = (i) => [PADX + (i % COLS) * CW, PADY + Math.floor(i / COLS) * CH];

  function drawStrip() {
    const ctx = sctx, e = state.ev;
    ctx.clearRect(0, 0, SW, SH);
    const chunks = e.index.chunks;
    const r = e.results[state.sel];
    const focus = state.browse != null ? chunks[state.browse] : r.top[0].chunk;
    const top3 = new Set(state.browse != null ? [] : r.top.map((t) => t.chunk.id));
    // which chunks cover each word (at most a few)
    const cover = Array.from({ length: C.WORDS.length }, () => []);
    chunks.forEach((c) => { for (let i = c.start; i < c.end; i++) cover[i].push(c.id); });
    const card = ML.cssVar("--card");
    for (let i = 0; i < C.WORDS.length; i++) {
      const [x, y] = cell(i);
      const ids = cover[i];
      const h = (CH - 3) / ids.length;
      ids.forEach((id, j) => {
        const c = chunks[id];
        const isFocus = id === focus.id;
        ctx.globalAlpha = isFocus ? 1 : top3.has(id) ? 0.6 : 0.32;
        ctx.fillStyle = col(PAL[id % PAL.length]);
        ctx.fillRect(x + 1, y + 1 + j * h, CW - 2, h);
        if (i >= c.read && isFocus) { // unread tail of the chosen chunk: purple stripes
          ctx.globalAlpha = 1;
          ctx.fillStyle = card; ctx.fillRect(x + 1, y + 1 + j * h, CW - 2, h);
          ctx.strokeStyle = PURPLE; ctx.lineWidth = 1.5;
          ctx.save(); ctx.beginPath(); ctx.rect(x + 1, y + 1 + j * h, CW - 2, h); ctx.clip();
          ctx.beginPath();
          for (let s = -CH; s < CW; s += 5) { ctx.moveTo(x + 1 + s, y + 1 + j * h + h); ctx.lineTo(x + 1 + s + h, y + 1 + j * h); }
          ctx.stroke(); ctx.restore();
        }
      });
    }
    ctx.globalAlpha = 1;
    // answers: a little underline under every answer word
    const ink = ML.cssVar("--ink");
    C.SPANS.forEach((sp, qi) => {
      if (!sp) return;
      for (let i = sp[0]; i < sp[1]; i++) {
        const [x, y] = cell(i);
        ctx.fillStyle = ink; ctx.globalAlpha = qi === state.sel && state.browse == null ? 1 : 0.45;
        ctx.fillRect(x + 2, y + CH - 3, CW - 4, 2);
      }
    });
    ctx.globalAlpha = 1;
    // outline the chosen question's answer, row by row
    if (state.browse == null && r.span) {
      ctx.strokeStyle = col(ST_COLOR[r.status] || PURPLE); ctx.lineWidth = 2.5;
      let i = r.span[0];
      while (i < r.span[1]) {
        const rowEnd = Math.min(r.span[1], (Math.floor(i / COLS) + 1) * COLS);
        const [x, y] = cell(i);
        ctx.strokeRect(x, y, (rowEnd - i) * CW, CH);
        i = rowEnd;
      }
    }
    // a thin gap where every chunk starts
    ctx.strokeStyle = card; ctx.lineWidth = 2;
    chunks.forEach((c) => {
      if (!c.start) return;
      const [x, y] = cell(c.start);
      ctx.beginPath(); ctx.moveTo(x, y + 1); ctx.lineTo(x, y + CH - 2); ctx.stroke();
    });
    // chunk edges of the focus chunk
    ctx.strokeStyle = ink; ctx.lineWidth = 2;
    [focus.start, focus.end].forEach((b, k) => {
      if (b <= 0 || b >= C.WORDS.length) return;
      const [x, y] = cell(b);
      ctx.beginPath(); ctx.moveTo(x, y - 1); ctx.lineTo(x, y + CH + 1); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, y - 1); ctx.lineTo(x + (k ? -4 : 4), y - 1); ctx.moveTo(x, y + CH + 1); ctx.lineTo(x + (k ? -4 : 4), y + CH + 1); ctx.stroke();
    });
  }

  strip.addEventListener("pointerdown", (e) => {
    const p = ML.canvasPoint(strip, e, SW, SH);
    const i = Math.floor((p.y - PADY) / CH) * COLS + Math.floor((p.x - PADX) / CW);
    if (i < 0 || i >= C.WORDS.length || p.x < PADX || p.x > SW - PADX) return;
    const cands = state.ev.index.chunks.filter((c) => c.start <= i && c.end > i);
    if (!cands.length) return;
    const at = cands.findIndex((c) => c.id === state.browse); // tapping an overlap again flips to the other chunk
    state.browse = cands[(at + 1) % cands.length].id;
    renderPick(); drawStrip();
  });

  // ---------- sweep chart ----------
  const KW = 320, KH = 200, L = 34, Rm = 10, T = 12, B = 30;
  const chart = $("chart");
  const kctx = ML.setupCanvas(chart, KW, KH).ctx;
  const xMin = Math.log(5), xMax = Math.log(300);
  const X = (s) => L + ((Math.log(s) - xMin) / (xMax - xMin)) * (KW - L - Rm);
  const Y = (v) => T + (1 - v) * (KH - T - B);

  function drawChart(partial) {
    const ctx = kctx;
    ctx.clearRect(0, 0, KW, KH);
    const muted = ML.cssVar("--muted"), line = ML.cssVar("--line"), accent = ML.cssVar("--accent");
    ctx.font = "700 10px Nunito, sans-serif"; ctx.fillStyle = muted; ctx.strokeStyle = line; ctx.lineWidth = 1;
    ctx.textAlign = "right"; ctx.textBaseline = "middle";
    [0, 0.5, 1].forEach((v) => { ctx.beginPath(); ctx.moveTo(L, Y(v)); ctx.lineTo(KW - Rm, Y(v)); ctx.stroke(); ctx.fillText(Math.round(v * 100) + "%", L - 4, Y(v)); });
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    [10, 20, 50, 100, 200].forEach((s) => ctx.fillText(s, X(s), KH - B + 4));
    ctx.fillText("chunk size (words)", (L + KW) / 2, KH - 13);
    const drawLine = (pts, key, color, alpha, dash, w) => {
      ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = w; ctx.setLineDash(dash);
      ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(X(p.size), Y(p[key])) : ctx.moveTo(X(p.size), Y(p[key])))); ctx.stroke();
      ctx.setLineDash([]); ctx.globalAlpha = 1;
    };
    state.sweeps.forEach((sw, si) => {
      const last = si === state.sweeps.length - 1;
      const pts = last && partial ? sw.pts.slice(0, partial) : sw.pts;
      if (!pts.length) return;
      drawLine(pts, "r3", muted, last ? 0.9 : 0.25, [5, 4], last ? 2 : 1.5);
      drawLine(pts, "r1", accent, last ? 1 : 0.25, [], last ? 3 : 2);
      if (last) {
        ctx.fillStyle = accent;
        pts.forEach((p) => { ctx.beginPath(); ctx.arc(X(p.size), Y(p.r1), 2.5, 0, Math.PI * 2); ctx.fill(); });
        ctx.fillStyle = muted; ctx.textAlign = "left"; ctx.textBaseline = "top";
        ctx.fillText(`overlap ${sw.ovPct}%`, L + 4, T + 2);
      }
    });
    if (!state.sweeps.length) {
      ctx.fillStyle = muted; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = "800 12px Nunito, sans-serif";
      ctx.fillText("Press Sweep to try every size", (L + KW) / 2, KH / 2 - 10);
    }
    // where you are now
    if (state.ev) {
      const x = X(ML.clamp(state.size, 5, 300));
      ctx.strokeStyle = ML.cssVar("--ink"); ctx.lineWidth = 1.5; ctx.setLineDash([2, 3]);
      ctx.beginPath(); ctx.moveTo(x, T); ctx.lineTo(x, KH - B); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = accent; ctx.strokeStyle = ML.cssVar("--card"); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, Y(state.ev.r1), 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  }

  $("sweep").addEventListener("click", () => {
    if (state.sweeping) return;
    state.sweeping = true;
    $("sweep").disabled = true;
    const ovPct = state.ovPct;
    const pts = C.sweep(C.SWEEP_SIZES, ovPct);
    state.sweeps = state.sweeps.filter((s) => s.ovPct !== ovPct).slice(-3);
    state.sweeps.push({ ovPct, pts });
    const finish = () => {
      state.sweeping = false; $("sweep").disabled = false; drawChart();
      const best = pts.reduce((m, p) => (p.r1 > m.r1 ? p : m), pts[0]);
      ML.say(`Sweep done! With ${ovPct}% overlap, the best size was about <b>${best.size} words</b> (${Math.round(best.r1 * 100)}% right). Tiny chunks cut answers in half, giant ones bury them. ${state.sweeps.length > 1 ? "Compare with the faint curves from before." : "Now change the overlap and sweep again!"}`);
      if (new Set(state.sweeps.map((s) => s.ovPct)).size >= 2) tick("c-sweep");
    };
    if (reduce) return finish();
    let n = 0;
    const step = () => { n++; drawChart(n); if (n < pts.length) setTimeout(step, 70); else finish(); };
    step();
  });

  // ---------- Robo + challenges ----------
  const tick = (id) => {
    const el = $(id);
    if (!el || el.classList.contains("done")) return;
    el.classList.add("done");
    ML.toast("Challenge complete!");
    ML.confetti(40);
  };
  function checkChallenges(before, what) {
    const e = state.ev;
    if (what === "ov" && before.index.size === e.index.size && e.index.overlap > before.index.overlap &&
      e.results.some((r, i) => r.status === "hit" && before.results[i].status === "split")) tick("c-fix");
    if (e.counts.buried > 0) tick("c-big");
    if (e.r1 >= 0.7) tick("c-best");
  }
  function narrate(before, what) {
    const e = state.ev, c = e.counts, n = e.index.chunks.length;
    const fixed = e.results.filter((r, i) => r.status === "hit" && before.results[i].status === "split").length;
    let msg;
    if (what === "ov" && fixed) msg = `Overlap glued <b>${fixed}</b> answer${fixed > 1 ? "s" : ""} back together! The edge words now live in two chunks.`;
    else if (c.split >= 5) msg = `${n} tiny chunks, and <b>${c.split} answers are cut in half</b>. Chunks smaller than the answer can't hold it. Make them bigger!`;
    else if (c.buried >= 2 || (state.size >= 160 && e.r1 < 0.5)) msg = `Only ${n} giant chunks. <b>${c.buried} answer${c.buried === 1 ? " is" : "s are"} buried</b> past where I stop reading, and big chunks blur together. Too big!`;
    else if (e.r1 >= 0.7) msg = `Sweet spot! <b>${Math.round(e.r1 * 100)}%</b> of answers are whole inside my best chunk.`;
    else msg = `${n} chunks of ${state.size} words: <b>${c.hit} hits</b>, ${c.split} split, ${c.buried} buried, ${c.miss} wrong chunk${c.miss === 1 ? "" : "s"}.`;
    ML.say(msg);
  }
  function narrateQuestion(r) {
    const m = {
      hit: "This one's a hit: my best chunk has the whole answer.",
      split: "See the answer outline crossing the chunk edge? Half of it is in the next chunk. Try a little <b>overlap</b>!",
      buried: "The answer is in my chunk, but way past where I stop reading (the purple stripes).",
      miss: "I picked the wrong chunk: other words matched the question better.",
    }[r.status];
    ML.say(m);
  }

  document.addEventListener("themechange", () => { drawStrip(); drawChart(); });
  state.ev = null;
  update(); // first draw
  window.__ragChunk = state; // handy for tests
})();
