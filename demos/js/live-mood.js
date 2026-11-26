// Mood Racer — a real sentiment model (DistilBERT SST-2) reads what you type; P(positive)
// is your car's fuel. Word X-ray = leave-one-out occlusion. Pure logic in live-mood-core.js.
(function () {
  const C = window.MoodCore;
  const MODEL = "Xenova/distilbert-base-uncased-finetuned-sst-2-english";
  const DEBOUNCE = 250, XRAY_WAIT = 450;
  const $ = (id) => document.getElementById(id);
  const reduced = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pct = (p) => Math.round(p * 100) + "%";

  const saved = ML.store.get("live-mood", {}) || {};
  const S = {
    tok: null, model: null, labels: null,
    text: "", p: null, scoredText: null, last: null, // last = { text, p } previous scored result
    typedAt: 0,
    want: { main: null, xray: null }, busy: false, deb: 0, xrayT: 0,
    race: new C.Race(), racing: false, countdown: 0, lastT: 0, raf: 0,
    gaugeShown: 0.5, gaugeRaf: 0,
    wins: saved.wins || 0, best: saved.best || null, chals: saved.chals || {},
    fooled: [],
  };
  const save = () => ML.store.set("live-mood", { wins: S.wins, best: S.best, chals: S.chals });

  // ---------- model ----------
  const dl = VLM.loaderUI($("dl"));
  $("wake").addEventListener("click", wake);
  async function wake() {
    $("wake").disabled = true;
    ML.say(`Waking up the mood reader… about <b>68 MB</b>, only the first time!`);
    dl.busy("Loading Transformers.js…");
    try {
      const m = await VLM.lib();
      const track = VLM.tracker((f, b) => dl.set(f, b));
      const [tok, model] = await Promise.all([
        m.AutoTokenizer.from_pretrained(MODEL, { progress_callback: track }),
        m.AutoModelForSequenceClassification.from_pretrained(MODEL, { progress_callback: track, dtype: "q8" }),
      ]);
      S.tok = tok; S.model = model;
      S.labels = (model.config && model.config.id2label) || { 0: "NEGATIVE", 1: "POSITIVE" };
      dl.done("Ready! The mood reader runs on your computer.");
      $("txt").disabled = false;
      $("go").disabled = false; $("reset").disabled = false;
      $("txt").placeholder = "Type a sentence… like “I love sunny days with my friends!”";
      think(false, "Ready");
      ML.say(`I'm awake! Type something in the box and watch the <b>Happy-meter</b>. When you're ready, press <b>Start the race</b>.`);
      $("txt").focus();
      if ($("txt").value.trim()) onInput();
    } catch (err) {
      console.warn(err);
      dl.fail("Couldn't download the model. Check your internet and try again.");
      $("wake").disabled = false;
      ML.say(`Oh no, I couldn't download the mood reader. Try the button again in a moment.`);
    }
  }

  // One padded batch through the model -> P(positive) per text (+ token ids of the first row).
  async function classify(texts) {
    const inputs = S.tok(texts, { padding: true, truncation: true });
    const out = await S.model(inputs);
    const p = C.pPositive(out.logits.data, texts.length, S.labels);
    const mg = C.margins(out.logits.data, texts.length, S.labels);
    const n = out.logits.dims[1];
    const z = Array.from(out.logits.data.slice(0, n));
    const L = inputs.input_ids.dims[1];
    const ids = Array.from(inputs.input_ids.data.slice(0, L), Number);
    const mask = Array.from(inputs.attention_mask.data.slice(0, L), Number);
    return { p, mg, z, ids: ids.filter((_, i) => mask[i]) };
  }

  // ---------- scheduling: debounced, never two inferences at once, only the latest text ----------
  function think(on, msg) { $("think").classList.toggle("on", on); $("think-txt").textContent = msg; }
  async function pump() {
    if (S.busy || !S.model) return;
    S.busy = true;
    try {
      for (;;) {
        if (S.want.main != null) {
          const t = S.want.main; S.want.main = null;
          think(true, "Reading…");
          const t0 = performance.now();
          const r = await classify([t]);
          onMain(t, r, performance.now() - t0);
          continue;
        }
        if (S.want.xray != null) {
          const t = S.want.xray; S.want.xray = null;
          if (t !== S.text) continue;
          think(true, "X-raying words…");
          const { words, texts } = C.occlusionTexts(t);
          const t0 = performance.now();
          const r = await classify([t, ...texts]);
          if (t === S.text) onXray(t, words, r, performance.now() - t0);
          continue;
        }
        break;
      }
    } catch (err) {
      console.warn(err);
      ML.toast("The mood reader hiccuped. Keep typing!");
    }
    S.busy = false;
    think(false, !S.model ? "Model asleep" : S.p != null ? `${pct(S.p)} happy` : "Ready");
  }

  function onInput() {
    S.text = $("txt").value.trim();
    S.typedAt = performance.now();
    clearTimeout(S.deb); clearTimeout(S.xrayT);
    if (!S.model) return;
    if (!S.text) { S.p = null; S.scoredText = null; showVerdict(); clearXray(); return; }
    S.deb = setTimeout(() => { S.want.main = S.text; S.want.xray = null; pump(); }, DEBOUNCE);
  }
  $("txt").addEventListener("input", onInput);
  document.querySelectorAll("#samples button").forEach((b) =>
    b.addEventListener("click", () => {
      if (!S.model) { ML.toast("Wake up the mood reader first!"); return; }
      $("txt").value = b.dataset.t; onInput(); $("txt").focus();
    })
  );

  function onMain(t, r, ms) {
    if (t !== S.text) return; // stale
    const p = r.p[0];
    const prev = S.last;
    S.p = p; S.scoredText = t; S.last = { text: t, p };
    showVerdict();
    showInside(t, r, ms);
    // challenge 3: one-word flip
    if (prev && prev.text !== t && C.wordEdit(prev.text, t) === 1 && (prev.p >= 0.5) !== (p >= 0.5) && Math.abs(p - 0.5) > 0.2 && Math.abs(prev.p - 0.5) > 0.2) {
      $("p-flip").innerHTML = `“${esc(prev.text)}” (${pct(prev.p)} happy) → “${esc(t)}” (${pct(p)} happy)`;
      if (!S.chals.flip) ML.say(`<b>Flip!</b> Changing one word swung me from ${prev.p >= 0.5 ? "happy" : "grumpy"} to ${p >= 0.5 ? "happy" : "grumpy"}. Little words like “not” carry a lot of weight.`);
      setChal("flip");
    }
    if (!S.racing) moodLine(p);
    clearTimeout(S.xrayT);
    if (C.splitWords(t).length >= 2) S.xrayT = setTimeout(() => { if (S.text === t) { S.want.xray = t; pump(); } }, XRAY_WAIT);
    else clearXray();
    if (!S.racing) draw();
  }

  function moodLine(p) {
    if (p > 0.9) ML.say(`I'm <b>${pct(p)}</b> sure that's happy! Vroom!`);
    else if (p > 0.6) ML.say(`Sounds fairly happy to me: <b>${pct(p)}</b>.`);
    else if (p >= 0.4) ML.say(`Hmm, I can't decide: <b>${pct(p)}</b> happy.`);
    else if (p >= 0.1) ML.say(`That sounds grumpy: only <b>${pct(p)}</b> happy.`);
    else ML.say(`Very grumpy! Just <b>${pct(p)}</b> happy. My car would barely move.`);
  }

  function showVerdict() {
    const v = $("verdict");
    const has = S.p != null;
    v.className = "verdict" + (has ? (S.p >= 0.5 ? " pos" : " neg") : "");
    v.textContent = has ? `${S.p >= 0.5 ? "Happy" : "Grumpy"} · ${pct(S.p)} happy` : "–";
    $("m-pos").disabled = $("m-neg").disabled = !has;
    animateGauge();
  }

  function tokLabel(id) {
    try {
      const t = S.tok.model && S.tok.model.convert_ids_to_tokens ? S.tok.model.convert_ids_to_tokens([id])[0] : S.tok.decode([id]);
      return t;
    } catch (e) { return String(id); }
  }
  function showInside(t, r, ms) {
    const toks = r.ids.slice(0, 26).map(tokLabel);
    const more = r.ids.length > 26 ? ` … (${r.ids.length} total)` : "";
    const zp = r.z[1] != null ? r.z[1] : 0, zn = r.z[0] != null ? r.z[0] : 0;
    $("inside-text").innerHTML =
      `<div><b>1. Chop</b> into ${r.ids.length} word pieces: <span style="font-family:var(--font-mono);font-size:.82rem">${toks.map((x) => esc(x)).join(" · ")}${more}</span></div>` +
      `<div class="arrow">↓</div><div><b>2. Read</b> through 6 attention layers</div>` +
      `<div class="arrow">↓</div><div><b>3. Two scores:</b> happy <code>${zp.toFixed(2)}</code>, grumpy <code>${zn.toFixed(2)}</code> → <b>${pct(S.p)}</b> happy</div>` +
      `<div class="muted" style="font-size:.8rem">Took ${Math.round(ms)} ms on your device.</div>`;
  }

  // ---------- word X-ray ----------
  function clearXray() {
    $("xray").innerHTML = `<span class="placeholder">Type a sentence of two or more words and stop for a moment. Each word gets coloured by how much it changed the mood.</span>`;
    $("xbars").innerHTML = "";
  }
  // Importance = change in log-odds (logit margin) when the word is removed; the flip check uses
  // probabilities (did the verdict cross 50%?).
  function onXray(t, words, r, ms) {
    const d = C.occlusionScores(r.mg[0], r.mg.slice(1));
    const flip = C.flipWord(r.p[0], r.p.slice(1));
    const mx = Math.max(0.5, ...d.map(Math.abs));
    $("xray").innerHTML = words.map((w, i) => {
      const a = Math.round((Math.abs(d[i]) / mx) * 70);
      const c = d[i] >= 0 ? "var(--good)" : "var(--bad)";
      const tip = `pushed ${d[i] >= 0 ? "happy" : "grumpy"} by ${Math.abs(d[i]).toFixed(1)}`;
      return `<span class="xw${i === flip ? " flip" : ""}" style="background:color-mix(in srgb, ${c} ${a}%, transparent)" title="${tip}">${esc(w.w)}</span>`;
    }).join(" ");
    const order = d.map((v, i) => i).sort((a, b) => Math.abs(d[b]) - Math.abs(d[a])).slice(0, 6);
    $("xbars").innerHTML = order.map((i) => {
      const w = (Math.abs(d[i]) / mx) * 50;
      const c = d[i] >= 0 ? "var(--good)" : "var(--bad)";
      const pos = d[i] >= 0 ? `left:50%;width:${w}%` : `left:${50 - w}%;width:${w}%`;
      return `<div class="xbar"><span>${esc(words[i].w)}</span><span class="track"><span class="fill" style="${pos};background:${c}"></span></span><span class="num">${d[i] >= 0 ? "+" : "−"}${Math.abs(d[i]).toFixed(1)}</span></div>`;
    }).join("");
    const top = order[0];
    if (top != null && !S.racing) {
      const w = esc(words[top].w);
      ML.say(flip >= 0
        ? `X-ray: without “<b>${esc(words[flip].w)}</b>” I'd change my mind completely! That one word decides it.`
        : `X-ray: the word that mattered most was “<b>${w}</b>”: it pushed me ${d[top] >= 0 ? "happier" : "grumpier"} more than any other word.`);
    }
    $("inside-text").insertAdjacentHTML("beforeend", `<div class="muted" style="font-size:.8rem">X-ray: ${words.length + 1} sentences scored in one batch, ${Math.round(ms)} ms.</div>`);
  }

  // ---------- challenge 2: fool it ----------
  function meant(happy) {
    if (S.p == null || !S.scoredText) return;
    const modelHappy = S.p >= 0.5, conf = Math.abs(S.p - 0.5);
    if (happy === modelHappy) {
      ML.say(`We agree: I also think it's <b>${happy ? "happy" : "grumpy"}</b> (${pct(S.p)} happy). Try sarcasm, like “Oh wonderful, more homework.”`);
      return;
    }
    if (conf < 0.2) {
      ML.say(`I was only <b>${pct(S.p)}</b> happy, so I wasn't really sure. Find a sentence I'm <b>confidently</b> wrong about!`);
      return;
    }
    S.fooled.unshift({ text: S.scoredText, p: S.p, happy });
    $("fooled").innerHTML = S.fooled.slice(0, 5).map((f) => `<li>“${esc(f.text)}”<small>You meant ${f.happy ? "happy" : "grumpy"}, the model said ${pct(f.p)} happy.</small></li>`).join("");
    $("p-fool").textContent = `Fooled ${S.fooled.length} time${S.fooled.length === 1 ? "" : "s"}.`;
    ML.say(`You fooled me! I said <b>${pct(S.p)} happy</b> but you meant <b>${happy ? "happy" : "grumpy"}</b>. I only learned word patterns from movie reviews, I don't really get jokes or sarcasm.`);
    setChal("fool");
  }
  $("m-pos").addEventListener("click", () => meant(true));
  $("m-neg").addEventListener("click", () => meant(false));

  function setChal(id) {
    if (S.chals[id]) return;
    S.chals[id] = true;
    paintChals();
    ML.toast(`Challenge done! ${ML.icon("trophy")}`);
    save();
  }
  function paintChals() {
    ["win", "fool", "flip"].forEach((id) => $("c-" + id).classList.toggle("done", !!S.chals[id]));
    $("p-win").textContent = S.wins ? `Wins so far: ${S.wins}` : "";
  }

  // ---------- race ----------
  function overlay(msg, ms) {
    const o = $("overlay");
    o.innerHTML = msg; o.classList.add("show");
    clearTimeout(o._t);
    if (ms) o._t = setTimeout(() => o.classList.remove("show"), ms);
  }
  $("go").addEventListener("click", startRace);
  $("reset").addEventListener("click", () => { stopRace(); S.race.reset(); updateStats(); draw(); ML.say(`Back to the start line. Press <b>Start the race</b> when you're ready.`); });

  function startRace() {
    if (!S.model) return;
    stopRace();
    S.race.reset();
    S.racing = true;
    S.countdown = 3;
    $("go").innerHTML = `${ML.icon("flag")} Restart`;
    $("txt").focus();
    ML.say(`Get ready… start typing <b>happy</b> things! If you stop typing for a few seconds, your car runs low on word fuel.`);
    const tick = () => {
      if (!S.racing) return;
      if (S.countdown > 0) { overlay(`<b>${S.countdown}</b>`, 900); S.countdown--; S.cdT = setTimeout(tick, 1000); return; }
      overlay("<b>GO!</b>", 800);
      S.lastT = performance.now();
      S.typedAt = Math.max(S.typedAt, performance.now() - 1000);
      S.raf = requestAnimationFrame(loop);
    };
    tick();
    draw();
  }
  function stopRace() {
    S.racing = false;
    clearTimeout(S.cdT);
    cancelAnimationFrame(S.raf);
  }
  function loop(now) {
    if (!S.racing) return;
    const dt = Math.min(0.1, (now - S.lastT) / 1000);
    S.lastT = now;
    const p = S.text ? S.p : null;
    S.race.step(dt, p, (now - S.typedAt) / 1000);
    updateStats();
    draw();
    if (S.race.done) return finishRace();
    S.raf = requestAnimationFrame(loop);
  }
  let lastNeedSay = 0;
  function updateStats() {
    const r = S.race;
    $("st-time").textContent = Math.max(0, Math.ceil(r.time - r.t));
    $("st-dist").textContent = `${Math.round(r.x)} · ${Math.round(r.rx)} m`;
    $("st-wins").textContent = S.wins;
    $("st-best").textContent = S.best ? S.best.toFixed(1) + " s" : "–";
    if (S.racing && r.t > 0 && performance.now() - lastNeedSay > 5000) {
      lastNeedSay = performance.now();
      const need = r.needed();
      if (r.fuel < 0.7) ML.say(`Your car is running out of <b>word fuel</b>! Keep typing new happy words.`);
      else if (need == null) ML.say(`Gus is too far ahead to catch now. Keep going anyway, or restart!`);
      else if (S.p != null) ML.say(`To win, keep the Happy-meter above <b>${pct(need)}</b> from now on. You're at <b>${pct(S.p)}</b>.`);
    }
  }
  function finishRace() {
    S.racing = false;
    const r = S.race;
    if (r.winner === "you") {
      S.wins++;
      const t = r.youT != null ? r.youT : r.t;
      const newBest = r.youT != null && (!S.best || r.youT < S.best);
      if (newBest) S.best = r.youT;
      overlay(`<b>You win!</b> ${r.youT != null ? t.toFixed(1) + " s" : ""}`, 3000);
      ML.say(`<b>You beat Grumpy Gus!</b> ${r.youT != null ? `Finished in ${t.toFixed(1)} seconds.` : "You were ahead when time ran out."}${newBest ? " That's a new best time!" : ""} Now try the other challenges: can you <b>fool</b> the mood reader?`);
      if (!reduced()) ML.confetti(110);
      setChal("win");
    } else {
      overlay("<b>Gus wins!</b>", 3000);
      ML.say(`Grumpy Gus won this time. Tip: keep writing <b>new</b> happy sentences, the meter needs to stay above about 55% the whole race.`);
    }
    paintChals();
    updateStats();
    save();
    draw();
  }

  // ---------- drawing ----------
  const W = 720, H = 280;
  const { ctx } = ML.setupCanvas($("track"), W, H);
  const L = 60, R = 670, laneY = [118, 208];
  const pal = () => ({ ink: ML.cssVar("--ink"), line: ML.cssVar("--line"), muted: ML.cssVar("--muted"), accent: ML.cssVar("--accent"), good: ML.cssVar("--good"), bad: ML.cssVar("--bad"), bg2: ML.cssVar("--bg-2"), card: ML.cssVar("--card"), warn: ML.cssVar("--warn") });
  const mx = (m) => L + ((R - L) * m) / S.race.len;

  function car(x, y, body, wheelA, happy, c) {
    ctx.save();
    ctx.translate(x, y);
    ctx.lineWidth = 3; ctx.strokeStyle = c.ink; ctx.lineJoin = "round";
    // body
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-34, -14, 68, 22, 8) : ctx.rect(-34, -14, 68, 22); ctx.fill(); ctx.stroke();
    // cabin
    ctx.beginPath(); ctx.moveTo(-16, -14); ctx.lineTo(-8, -28); ctx.lineTo(14, -28); ctx.lineTo(22, -14); ctx.closePath();
    ctx.fillStyle = c.card; ctx.fill(); ctx.stroke();
    // driver face
    ctx.beginPath(); ctx.arc(4, -20, 6, 0, Math.PI * 2); ctx.fillStyle = "#ffd9a8"; ctx.fill(); ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath();
    if (happy) ctx.arc(4, -20, 3, 0.15 * Math.PI, 0.85 * Math.PI); else ctx.arc(4, -15.5, 3, 1.15 * Math.PI, 1.85 * Math.PI);
    ctx.stroke();
    // wheels
    ctx.lineWidth = 3;
    [-20, 20].forEach((wx) => {
      ctx.beginPath(); ctx.arc(wx, 9, 9, 0, Math.PI * 2); ctx.fillStyle = c.ink; ctx.fill();
      ctx.strokeStyle = c.card; ctx.lineWidth = 2;
      ctx.beginPath();
      for (let k = 0; k < 2; k++) { const a = wheelA + (k * Math.PI) / 2; ctx.moveTo(wx - Math.cos(a) * 6, 9 - Math.sin(a) * 6); ctx.lineTo(wx + Math.cos(a) * 6, 9 + Math.sin(a) * 6); }
      ctx.stroke();
      ctx.strokeStyle = c.ink;
    });
    ctx.restore();
  }

  function draw() {
    const c = pal(), r = S.race;
    ctx.clearRect(0, 0, W, H);
    // timer bar
    ctx.fillStyle = c.bg2; ctx.fillRect(20, 16, W - 40, 10);
    ctx.fillStyle = r.time - r.t < 10 ? c.bad : c.accent;
    ctx.fillRect(20, 16, (W - 40) * Math.max(0, 1 - r.t / r.time), 10);
    ctx.fillStyle = c.ink; ctx.font = "800 18px Nunito, sans-serif"; ctx.textAlign = "left";
    ctx.fillText(`${Math.max(0, r.time - r.t).toFixed(1)} s`, 20, 50);
    ctx.textAlign = "right";
    ctx.fillText(`You ${Math.round(r.v * 3.6)} km/h · Gus ${Math.round(r.rivalV * 3.6)} km/h`, W - 20, 50);
    // road
    ctx.fillStyle = "#4a4d63";
    ctx.fillRect(20, 72, W - 40, 180);
    ctx.strokeStyle = "#f4efe6"; ctx.lineWidth = 3; ctx.setLineDash([18, 14]);
    ctx.beginPath(); ctx.moveTo(20, 162); ctx.lineTo(W - 20, 162); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#f4efe6"; ctx.fillRect(20, 72, W - 40, 4); ctx.fillRect(20, 248, W - 40, 4);
    // start + finish
    ctx.fillStyle = "#f4efe6"; ctx.fillRect(L - 2, 76, 4, 172);
    const sq = 10;
    for (let yy = 76, k = 0; yy < 248; yy += sq, k++) for (let xx = 0; xx < 2; xx++) {
      ctx.fillStyle = (k + xx) % 2 ? "#1f2140" : "#ffffff";
      ctx.fillRect(R + xx * sq, yy, sq, Math.min(sq, 248 - yy));
    }
    // distance ticks
    ctx.fillStyle = "rgba(255,255,255,.45)"; ctx.font = "700 13px Nunito, sans-serif"; ctx.textAlign = "center";
    for (let m = 250; m < r.len; m += 250) ctx.fillText(`${m} m`, mx(m), 90);
    // labels
    ctx.textAlign = "left"; ctx.font = "800 16px Nunito, sans-serif";
    ctx.fillStyle = "#cfd2e6"; ctx.fillText("Grumpy Gus", 26, 102);
    ctx.fillStyle = "#ffffff"; ctx.fillText("You", 26, 242);
    // speed lines
    const still = reduced();
    if (!still && S.racing) {
      [[r.x, laneY[1], r.v], [r.rx, laneY[0], r.rivalV]].forEach(([d, y, v]) => {
        if (v < 12) return;
        ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.lineWidth = 2;
        for (let k = 0; k < 3; k++) {
          const len = (v - 8) * 1.6, xx = mx(d) - 40 - k * 6, yy = y - 12 + k * 9;
          ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx - len, yy); ctx.stroke();
        }
      });
    }
    const happy = S.p != null && S.p >= 0.5;
    car(mx(r.rx), laneY[0], "#8a93b8", r.rx / 9, false, c);
    car(mx(r.x), laneY[1], c.accent, r.x / 9, happy, c);
    // word-fuel gauge
    ctx.fillStyle = c.ink; ctx.font = "800 15px Nunito, sans-serif"; ctx.textAlign = "left";
    ctx.fillText("Word fuel", 20, 274);
    ctx.fillStyle = c.bg2; ctx.fillRect(104, 262, 160, 12);
    ctx.fillStyle = r.fuel < 0.7 ? c.warn : c.good; ctx.fillRect(104, 262, 160 * r.fuel, 12);
    if (!S.racing && !r.done && r.t === 0) {
      ctx.fillStyle = "rgba(31,33,64,.55)"; ctx.fillRect(20, 72, W - 40, 180);
      ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.font = "700 20px Fredoka, sans-serif";
      ctx.fillText(S.model ? "Press “Start the race”, then type happy words!" : "Wake up the mood reader to race", W / 2, 168);
    } else if (r.done) {
      ctx.fillStyle = "rgba(31,33,64,.55)"; ctx.fillRect(20, 72, W - 40, 180);
      ctx.fillStyle = r.winner === "you" ? "#7dffa8" : "#ffb3ba"; ctx.textAlign = "center"; ctx.font = "700 30px Fredoka, sans-serif";
      ctx.fillText(r.winner === "you" ? "You win!" : "Grumpy Gus wins!", W / 2, 160);
      ctx.fillStyle = "#fff"; ctx.font = "700 15px Nunito, sans-serif";
      ctx.fillText(r.youT != null ? `Your time: ${r.youT.toFixed(1)} s` : `You drove ${Math.round(r.x)} m`, W / 2, 188);
    }
  }

  // ---------- gauge ----------
  const G = ML.setupCanvas($("gauge"), 300, 170);
  // red -> yellow -> green (same hues as the --bad, --warn and --good tokens)
  const STOPS = [[255, 77, 94], [255, 176, 32], [47, 191, 98]];
  function gaugeColor(t) {
    const k = t < 0.5 ? 0 : 1, f = t < 0.5 ? t * 2 : t * 2 - 1;
    const a = STOPS[k], b = STOPS[k + 1];
    return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * f)).join(",")})`;
  }
  function drawGauge(p) {
    const g = G.ctx, c = pal(), cx = 150, cy = 150, rad = 120;
    g.clearRect(0, 0, 300, 170);
    const segs = 40;
    for (let i = 0; i < segs; i++) {
      const a0 = Math.PI + (i / segs) * Math.PI, a1 = Math.PI + ((i + 1) / segs) * Math.PI + 0.01;
      g.strokeStyle = gaugeColor(i / (segs - 1));
      g.lineWidth = 22;
      g.beginPath(); g.arc(cx, cy, rad, a0, a1); g.stroke();
    }
    g.fillStyle = c.ink; g.font = "800 12px Nunito, sans-serif"; g.textAlign = "center";
    g.fillText("grumpy", 40, 166); g.fillText("happy", 260, 166);
    g.strokeStyle = c.line; g.lineWidth = 2;
    g.beginPath(); g.moveTo(cx, cy - rad - 14); g.lineTo(cx, cy - rad + 14); g.stroke();
    if (p == null) { g.fillStyle = c.muted; g.font = "800 16px Nunito, sans-serif"; g.fillText("type something", cx, cy - 20); return; }
    const a = Math.PI + p * Math.PI;
    g.strokeStyle = c.ink; g.lineWidth = 5; g.lineCap = "round";
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * (rad - 18), cy + Math.sin(a) * (rad - 18)); g.stroke();
    g.beginPath(); g.arc(cx, cy, 9, 0, Math.PI * 2); g.fillStyle = c.ink; g.fill();
    g.font = "700 26px Fredoka, sans-serif"; g.fillText(pct(p), cx, cy - 34);
  }
  function animateGauge() {
    cancelAnimationFrame(S.gaugeRaf);
    const target = S.p;
    if (target == null) { drawGauge(null); return; }
    if (reduced()) { S.gaugeShown = target; drawGauge(target); return; }
    const step = () => {
      S.gaugeShown += (target - S.gaugeShown) * 0.2;
      if (Math.abs(target - S.gaugeShown) < 0.002) S.gaugeShown = target;
      drawGauge(S.gaugeShown);
      if (S.gaugeShown !== target) S.gaugeRaf = requestAnimationFrame(step);
    };
    step();
  }

  paintChals();
  updateStats();
  drawGauge(null);
  draw();
})();
