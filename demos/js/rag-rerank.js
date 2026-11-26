// Second Opinion: real two-stage retrieval in the browser. MiniLM bi-encoder → top 20 → ms-marco cross-encoder rerank.
(function () {
  const BI = "Xenova/all-MiniLM-L6-v2";
  const CE = "Xenova/ms-marco-MiniLM-L-6-v2";
  const K = 20, BATCH = 10;
  const C = window.RerankCore;
  const $ = (id) => document.getElementById(id);
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const state = { ext: null, tok: null, ce: null, vecs: null, ready: false, busy: false, view: "before", res: null, perBi: 0, perCe: 0, embedMs: 0 };

  $("tries").innerHTML = C.TESTS.map((t) => `<button type="button">${esc(t.q)}</button>`).join("");
  $("tries").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    $("q").value = b.textContent;
    if (state.ready) search(b.textContent); else ML.toast("Wake up the models first!");
  });
  $("qform").addEventListener("submit", (e) => { e.preventDefault(); const q = $("q").value.trim(); if (q.length > 2) search(q); });
  document.querySelectorAll("#view button").forEach((b) => b.addEventListener("click", () => setView(b.dataset.v)));

  // ---------- models ----------
  const dl = VLM.loaderUI($("dl"));
  $("wake").addEventListener("click", async () => {
    $("wake").disabled = true;
    ML.say("Downloading my two brains… this happens only once, then they live in your browser.");
    dl.busy("Loading Transformers.js…");
    try {
      const m = await VLM.lib();
      const track = VLM.tracker((f, b) => dl.set(f, b));
      state.ext = await m.pipeline("feature-extraction", BI, { dtype: "q8", progress_callback: track });
      state.tok = await m.AutoTokenizer.from_pretrained(CE, { progress_callback: track });
      state.ce = await m.AutoModelForSequenceClassification.from_pretrained(CE, { dtype: "q8", progress_callback: track });
      dl.busy("Skimming all 60 pages once…");
      const t0 = performance.now();
      state.vecs = [];
      for (let i = 0; i < C.PASSAGES.length; i += 12) state.vecs.push(...(await embed(C.PASSAGES.slice(i, i + 12))));
      state.embedMs = performance.now() - t0;
      state.perBi = state.embedMs / C.PASSAGES.length;
      state.ready = true;
      $("go").disabled = false; $("exam").disabled = false;
      dl.done(`Ready! 60 pages pre-read in ${Math.round(state.embedMs)} ms.`);
      const q = $("q").value.trim() || C.TESTS[0].q;
      $("q").value = q;
      search(q);
    } catch (err) {
      console.warn(err);
      dl.fail("Couldn't download the models. Check your internet and try again.");
      $("wake").disabled = false;
      ML.say("Oh no, the download failed. Try the button again.");
    }
  });

  async function embed(texts) {
    const out = await state.ext(texts, { pooling: "mean", normalize: true });
    const d = out.dims[out.dims.length - 1];
    return texts.map((_, i) => out.data.slice(i * d, (i + 1) * d));
  }
  async function judge(q, ids) {
    const scores = [];
    for (let i = 0; i < ids.length; i += BATCH) {
      const part = ids.slice(i, i + BATCH);
      const inputs = state.tok(part.map(() => q), { text_pair: part.map((id) => C.PASSAGES[id]), padding: true, truncation: true });
      const { logits } = await state.ce(inputs);
      scores.push(...Array.from(logits.data));
    }
    return scores;
  }

  async function twoStage(q) {
    const t0 = performance.now();
    const [qv] = await embed([q]);
    const top = C.cosineTopK(qv, state.vecs, K);
    const t1 = performance.now();
    const ids = top.map((t) => t.id);
    const ceScores = await judge(q, ids);
    const t2 = performance.now();
    const after = C.rerank(ids, ceScores);
    return { q, before: top, after, ms1: t1 - t0, ms2: t2 - t1 };
  }

  // ---------- search ----------
  async function search(q) {
    if (state.busy) return;
    state.busy = true;
    $("st1").classList.add("on"); $("st2").classList.remove("on");
    try {
      const r = await twoStage(q);
      state.res = r;
      state.perCe = r.ms2 / K;
      $("t1").textContent = Math.round(r.ms1) + " ms"; $("t2").textContent = Math.round(r.ms2) + " ms";
      $("p2").textContent = state.perCe.toFixed(1) + " ms";
      $("p1").textContent = (r.ms1 / C.PASSAGES.length).toFixed(2) + " ms";
      const ratio = state.perCe / Math.max(0.05, r.ms1 / C.PASSAGES.length);
      $("why").innerHTML = `Per page the judge is about <b>${Math.round(ratio)}× slower</b> than the skimmer's quick comparison. Judging all 60 would take ~${Math.round(state.perCe * 60)} ms; judging a million pages, about <b>${Math.round((state.perCe * 1e6) / 3.6e6)} hours</b>. So it only judges the top ${K}. (Pre-reading the 60 pages took ${Math.round(state.embedMs)} ms, but that happens once, before any question.)`;
      tick("c-slow");
      state.view = "before"; paintView(); renderList(false);
      $("st2").classList.add("on");
      setTimeout(() => setView("after"), reduce ? 0 : 700);
      const test = C.TESTS.find((t) => t.q === q);
      if (!test) tick("c-own");
      narrate(r, test);
    } catch (err) {
      console.warn(err);
      ML.toast("Something went wrong while searching. Try again!");
    }
    state.busy = false;
  }

  function paintView() { document.querySelectorAll("#view button").forEach((b) => b.classList.toggle("on", b.dataset.v === state.view)); }
  function setView(v) { if (!state.res) return; state.view = v; paintView(); renderList(true); }

  function renderList(animate) {
    const r = state.res, list = $("list");
    const test = C.TESTS.find((t) => t.q === r.q);
    const rel = new Set(test ? test.rel : []);
    const beforeIds = r.before.map((b) => b.id);
    const order = state.view === "before" ? r.before.map((b) => ({ id: b.id, score: b.score })) : r.after;
    const mv = new Map(C.moves(beforeIds, order.map((o) => o.id)).map((m) => [m.id, m]));
    // FLIP: remember where each row was
    const first = {};
    list.querySelectorAll(".row").forEach((el) => (first[el.dataset.id] = el.getBoundingClientRect().top));
    list.innerHTML = order.map((o, i) => {
      const m = mv.get(o.id);
      const d = m.from - m.to;
      const arrow = state.view === "before" ? "" : d > 0 ? `<span class="mv up">#${m.from + 1}→#${i + 1} ▲</span>` : d < 0 ? `<span class="mv down">#${m.from + 1}→#${i + 1} ▼</span>` : `<span class="mv same">stays</span>`;
      const sc = state.view === "before" ? o.score.toFixed(2) : C.sigmoid(o.score).toFixed(2);
      return `<div class="row${i < 3 ? " top3" : ""}${rel.has(o.id) ? " rel" : ""}" data-id="${o.id}"><span class="rk">${i + 1}</span>${arrow || '<span class="mv same">skim</span>'}<span class="txt">${esc(C.PASSAGES[o.id])}</span><span class="sc" title="${state.view === "before" ? "cosine similarity" : "judge score (sigmoid of logit)"}">${sc}</span></div>`;
    }).join("");
    if (!animate || reduce) return;
    list.querySelectorAll(".row").forEach((el) => {
      const f = first[el.dataset.id];
      if (f == null) return;
      const dy = f - el.getBoundingClientRect().top;
      if (Math.abs(dy) < 1) return;
      el.animate([{ transform: `translateY(${dy}px)` }, { transform: "translateY(0)" }], { duration: 650, easing: "cubic-bezier(.2,.8,.3,1)" });
    });
  }

  function narrate(r, test) {
    if (!test) { ML.say(`The skimmer liked "${esc(C.PASSAGES[r.before[0].id].slice(0, 50))}…" best; the judge picked "${esc(C.PASSAGES[r.after[0].id].slice(0, 50))}…". Did it get better?`); return; }
    const b = C.rr(r.before.map((x) => x.id), test.rel), a = C.rr(r.after.map((x) => x.id), test.rel);
    const rb = b ? Math.round(1 / b) : "not found", ra = a ? Math.round(1 / a) : "not found";
    if (ra === 1 && rb !== 1) { ML.say(`The skimmer put the right page at <b>#${rb}</b>. The judge read it properly and moved it to <b>#1</b>!`); tick("c-jump"); }
    else if (ra === 1) ML.say("Both agree: the right page is <b>#1</b>. Try another question, some are trickier!");
    else ML.say(`Right page: skimmer <b>#${rb}</b>, judge <b>#${ra}</b>. Even careful judges make mistakes.`);
  }

  // ---------- exam ----------
  $("exam").addEventListener("click", async () => {
    if (state.busy || !state.ready) return;
    state.busy = true; $("exam").disabled = true;
    const rows = [];
    let ms1 = 0, ms2 = 0;
    for (const [i, t] of C.TESTS.entries()) {
      $("exam-out").innerHTML = `<p class="cap">Asking question ${i + 1} of ${C.TESTS.length}…</p>`;
      const r = await twoStage(t.q);
      ms1 += r.ms1; ms2 += r.ms2;
      rows.push({ q: t.q, rel: t.rel, b: r.before.map((x) => x.id), a: r.after.map((x) => x.id) });
    }
    const rels = rows.map((r) => r.rel);
    const mB = C.mrr(rows.map((r) => r.b), rels), mA = C.mrr(rows.map((r) => r.a), rels);
    const pB = C.mean(rows.map((r) => C.precisionAt(r.b, r.rel, 3))), pA = C.mean(rows.map((r) => C.precisionAt(r.a, r.rel, 3)));
    const h1B = C.mean(rows.map((r) => C.hitAt(r.b, r.rel, 1))), h1A = C.mean(rows.map((r) => C.hitAt(r.a, r.rel, 1)));
    const rank = (rk, rel) => { const v = C.rr(rk, rel); return v ? "#" + Math.round(1 / v) : "–"; };
    $("exam-out").innerHTML = `<table class="exam"><thead><tr><th></th><th>Skimmer</th><th>+ Judge</th></tr></thead><tbody>
      <tr><td>MRR</td><td class="n">${mB.toFixed(2)}</td><td class="n">${mA.toFixed(2)}</td></tr>
      <tr><td>Precision@3</td><td class="n">${pB.toFixed(2)}</td><td class="n">${pA.toFixed(2)}</td></tr>
      <tr><td>Right page #1</td><td class="n">${Math.round(h1B * 10)}/10</td><td class="n">${Math.round(h1A * 10)}/10</td></tr>
      <tr><td>Time (all 10)</td><td class="n">${Math.round(ms1)} ms</td><td class="n">+${Math.round(ms2)} ms</td></tr></tbody></table>
      <table class="exam" style="margin-top:8px"><thead><tr><th>Question</th><th>Skim</th><th>Judge</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td>${esc(r.q)}</td><td class="n">${rank(r.b, r.rel)}</td><td class="n">${rank(r.a, r.rel)}</td></tr>`).join("")}</tbody></table>
      <p class="cap">Where the right page landed. MRR = average of 1 ÷ rank (1.00 = always first).</p>`;
    ML.say(`Exam done! MRR went from <b>${mB.toFixed(2)}</b> to <b>${mA.toFixed(2)}</b>. The judge cost an extra ${Math.round(ms2)} ms for 10 questions${mA > mB ? ", worth it!" : "."}`);
    tick("c-exam");
    window.__ragRerankExam = { mB, mA, pB, pA, h1B, h1A, ms1, ms2, rows };
    state.busy = false; $("exam").disabled = false;
  });

  const tick = (id) => {
    const el = $(id);
    if (!el || el.classList.contains("done")) return;
    el.classList.add("done");
    ML.toast("Challenge complete!");
    ML.confetti(40);
  };
  window.__ragRerank = state; // handy for tests
})();
