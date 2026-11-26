// Open-Book Robo: closed-book guessing vs retrieve → stuff the prompt → cite → fact-check.
(function () {
  const G = window.GroundCore;
  const RC = window.RagCore;
  const $ = (id) => document.getElementById(id);
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const state = {
    mode: "closed", k: 3, threshold: 0.5, poisoned: false, chatty: false,
    q: G.QUESTIONS[0].q, seed: 1, run: null,
    total: { facts: 0, ok: 0 },
    timers: [],
  };

  // ---------- questions ----------
  $("tries").innerHTML = G.QUESTIONS.map((x) => `<button type="button"${x.none ? ' class="none" title="Not in the library"' : ""}>${esc(x.q)}</button>`).join("");
  $("tries").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    $("q").value = b.textContent;
    ask(b.textContent);
  });
  $("qform").addEventListener("submit", (e) => {
    e.preventDefault();
    const q = $("q").value.trim();
    if (q.length < 3) return ML.toast("Type a question first!");
    ask(q);
  });
  $("again").addEventListener("click", () => { state.seed++; ask(state.q); });

  // ---------- knobs ----------
  document.querySelectorAll("#mode button").forEach((b) => b.addEventListener("click", () => {
    state.mode = b.dataset.m;
    document.querySelectorAll("#mode button").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-checked", x === b); });
    ask(state.q);
  }));
  document.querySelectorAll("#kseg button").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll("#kseg button").forEach((x) => x.classList.toggle("on", x === b));
    state.k = +b.dataset.k; $("k-val").textContent = state.k;
    ask(state.q, true);
  }));
  let thrReady = false;
  ML.bindRange("#thr", (v) => v.toFixed(2), (v) => { state.threshold = v; if (thrReady) ask(state.q, true); });
  thrReady = true;
  $("poison").addEventListener("change", (e) => {
    state.poisoned = e.target.checked;
    ML.toast(state.poisoned ? "A sneaky wrong note is now in the library!" : "The wrong note is gone.");
    ask(state.q, true);
  });
  $("chatty").addEventListener("change", (e) => { state.chatty = e.target.checked; ask(state.q, true); });
  $("reset-score").addEventListener("click", () => { state.total = { facts: 0, ok: 0 }; renderScore(); });

  // ---------- one pass of the loop ----------
  function ask(q, quiet) {
    state.q = q;
    const run = G.ask(q, { mode: state.mode, k: state.k, threshold: state.threshold, poisoned: state.poisoned, chatty: state.chatty, seed: state.seed });
    state.run = run;
    state.total.facts += run.score.facts; state.total.ok += run.score.ok;
    renderNotes(); renderPrompt(); renderAnswer(quiet);
    renderScore(); narrate(); checkChallenges();
  }

  function highlight(text, words) {
    const set = new Set(words);
    return text.split(/([A-Za-z0-9’']+)/).map((part, i) => {
      if (i % 2 === 0) return esc(part);
      const t = RC.tokenize(part)[0];
      return t && set.has(t) ? `<mark>${esc(part)}</mark>` : esc(part);
    }).join("");
  }

  function renderNotes() {
    const run = state.run;
    $("b-look").classList.toggle("off", run.mode === "closed");
    if (run.mode === "closed") {
      $("notes").innerHTML = `<div class="closed-book">${ML.icon("book")}<span>The book is closed.<br>Robo answers from memory only.</span></div>`;
      return;
    }
    const usedIds = new Set(run.used.map((h) => h.id));
    const shown = new Set(run.shown.map((h) => h.id));
    $("notes").innerHTML = `<div class="notes">${run.ranked.map((h, i) => {
      const used = shown.has(h.id), weak = usedIds.has(h.id) && !used;
      return `<div class="note${used ? " used" : ""}${weak ? " weak" : ""}${!usedIds.has(h.id) ? " dim" : ""}${h.poison ? " poison" : ""}">
        <div class="top"><span class="r">${i + 1}</span><span class="bt"><span class="bf" style="width:${(h.score * 100).toFixed(0)}%"></span><span class="thr" style="left:${(state.threshold * 100).toFixed(0)}%"></span></span><span class="sc">${h.score.toFixed(2)}</span></div>
        <div>${h.poison ? '<span class="pz">wrong note · </span>' : ""}${highlight(h.text, h.matched)}</div>
        ${weak ? '<span class="cap" style="margin:0">In the top k, but under the line: ignored</span>' : ""}
      </div>`;
    }).join("")}</div>`;
  }

  function renderPrompt() {
    const p = esc(state.run.prompt).replace(/^(\[\d+\] .*)$/gm, '<span class="ctx">$1</span>');
    $("prompt").innerHTML = p;
    $("b-prompt").classList.toggle("lit", state.run.mode === "open");
  }

  function renderAnswer(quiet) {
    state.timers.forEach(clearTimeout); state.timers = [];
    const run = state.run;
    const item = G.QUESTIONS.find((x) => x.q === state.q);
    $("answer").innerHTML = run.checks.map((c) => {
      const txt = esc(c.text).replace(/\[(\d+)\]/g, '<span class="cite">[$1]</span>');
      const why = c.kind === "idk" ? "No note was good enough, so Robo didn't guess."
        : c.kind === "ok" ? (c.cited ? `Backed by note [${c.by + 1}].` : "Not cited, but it happens to match a note.")
        : c.cited ? `Note [${c.by + 1}] doesn't say this.` : run.mode === "closed" ? "No source. The fact checker searched the whole library: no note says this." : "No source cited, and no note says this. Robo made it up!";
      return `<div class="sent ${c.kind}${reduce || quiet ? "" : " pending"}"><span class="badge">${c.kind === "ok" ? "backed" : c.kind === "bad" ? "made up" : "honest"}</span><span>${txt}<small>${why}</small></span></div>`;
    }).join("");
    if (!reduce && !quiet) {
      [...$("answer").children].forEach((el, i) => state.timers.push(setTimeout(() => el.classList.remove("pending"), 150 + i * 350)));
    }
    let v = "";
    if (item) {
      const g = G.grade(item, run.answer);
      v = g === "right" ? (item.none ? "Correct: the library really doesn't know this." : "And it's the right answer!")
        : g === "idk" ? "Robo said \"I don't know\", but the library did have the answer. The line is too strict?"
        : item.none ? "Wrong: the library knows nothing about this, so any answer is made up." : `That's wrong! The library says the answer involves "${item.expect[0]}".`;
      v = (g === "right" ? "✓ " : "✗ ") + v;
    }
    $("verdict").textContent = v;
    $("verdict").style.color = !item ? "" : G.grade(item, run.answer) === "right" ? "var(--good)" : "var(--bad)";
  }

  function renderScore() {
    const t = state.total;
    $("s-ground").textContent = t.facts ? Math.round((t.ok / t.facts) * 100) + "%" : "-";
    $("s-hall").textContent = t.facts - t.ok;
  }

  function narrate() {
    const run = state.run, s = run.score;
    const item = G.QUESTIONS.find((x) => x.q === state.q);
    const g = item ? G.grade(item, run.answer) : null;
    let msg;
    if (run.mode === "closed") msg = `I said it like I was totally sure… but the fact checker found <b>${s.bad} made-up sentence${s.bad === 1 ? "" : "s"}</b>. I've never read anything about Moonberry Island! Press <b>Ask again</b> and I'll make up something else. Then open the book.`;
    else if (run.answer.idk) msg = item && !item.none ? `None of my notes passed the line, so I said "I don't know". But the answer <i>is</i> in the library: try a lower line.` : `My best note only matched <b>${run.ranked[0].score.toFixed(2)}</b>, under the line. So I said <b>"I don't know"</b> instead of making something up.`;
    else if (state.poisoned && g === "wrong") msg = `Uh oh. The fact checker says my answer is backed by a note, but that note is the <b>wrong</b> one. Garbage in, garbage out!`;
    else if (s.bad) msg = `I used my notes, but then I added my own words, and the fact checker caught <b>${s.bad} made-up sentence${s.bad === 1 ? "" : "s"}</b>.`;
    else msg = `I looked it up first: notes ${run.answer.cites.map((c) => `[${c}]`).join(" ")}, pasted into my prompt. Every sentence is <b>backed</b> by a note.`;
    ML.say(msg);
  }

  // ---------- exam ----------
  $("exam").addEventListener("click", () => {
    const e = G.runExam({ k: state.k, threshold: state.threshold, poisoned: state.poisoned, chatty: state.chatty, seed: state.seed });
    const sym = { right: "✓", wrong: "✗", idk: "?" };
    const sum = (m, label) => `<div><p class="cap" style="margin:0 0 4px">${label}</p>
      <div class="stat"><div class="k">Right</div><div class="v">${e[m].right} / 12</div></div>
      <div class="stat" style="margin-top:6px"><div class="k">Grounded</div><div class="v">${Math.round(e[m].grounded * 100)}%</div></div>
      <div class="stat" style="margin-top:6px"><div class="k">Made up</div><div class="v">${e[m].hallucinations}</div></div></div>`;
    $("exam-out").innerHTML = `<div class="exam-sum">${sum("closed", "Book closed")}${sum("open", "Book open")}</div>
      <table class="exam" style="margin-top:8px"><thead><tr><th>Question</th><th>Closed</th><th>Open</th></tr></thead><tbody>
      ${e.open.rows.map((r, i) => `<tr><td>${esc(r.q)}</td><td class="g g-${e.closed.rows[i].grade}">${sym[e.closed.rows[i].grade]}</td><td class="g g-${r.grade}">${sym[r.grade]}</td></tr>`).join("")}
      </tbody></table><p class="cap">✓ right · ✗ wrong · ? said "I don't know" but the answer was there.</p>`;
    ML.say(`Exam done! Book closed: <b>${e.closed.right}/12</b> right and ${e.closed.hallucinations} made-up sentences. Book open: <b>${e.open.right}/12</b>, ${e.open.hallucinations} made up.${state.poisoned ? " The poisoned note cost me some marks!" : ""}`);
    if (e.open.right === 12) tick("c-exam");
  });

  // ---------- challenges ----------
  const tick = (id) => {
    const el = $(id);
    if (!el || el.classList.contains("done")) return;
    el.classList.add("done");
    ML.toast("Challenge complete!");
    ML.confetti(40);
  };
  function checkChallenges() {
    const run = state.run;
    const item = G.QUESTIONS.find((x) => x.q === state.q);
    if (run.mode === "closed" && run.score.bad > 0) tick("c-hall");
    if (run.mode === "open" && !run.answer.idk && run.score.facts && run.score.bad === 0 && run.answer.cites.length) tick("c-ground");
    if (run.mode === "open" && run.answer.idk && item && item.none) tick("c-idk");
    if (run.mode === "open" && state.poisoned && item && run.score.facts && run.score.bad === 0 && G.grade(item, run.answer) === "wrong") tick("c-poison");
  }

  $("q").value = state.q;
  // first answer without counting it twice
  const first = G.ask(state.q, { mode: state.mode, seed: state.seed });
  state.run = first;
  renderNotes(); renderPrompt(); renderAnswer(true);
  $("answer").innerHTML = `<p class="muted" style="margin:0">Pick a question above, or type your own, and press <b>Ask</b>.</p>`;
  $("verdict").textContent = "";
  renderScore();
  window.__ragGround = state; // handy for tests
})();
