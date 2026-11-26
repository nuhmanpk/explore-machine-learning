// Mood Racer — pure logic for the sentiment lesson (no DOM, runs in Node too).
//
//   softmax(row)                    -> probabilities
//   pPositive(logits, rows, labels) -> [P(POSITIVE)] per row from a flat logits array
//   margins(logits, rows, labels)  -> [z_pos - z_neg] per row (log-odds, does not saturate)
//   splitWords(text)                -> [{ w, i0, i1 }] words with character positions (for colouring)
//   occlusionTexts(text)            -> { words, texts } one sentence per word, with that word removed
//   occlusionScores(base, pWithout) -> [delta] base - p_without_i (> 0: the word pushed mood UP)
//   wordEdit(a, b)                  -> word-level edit distance between two sentences
//   Race                            -> race physics: new Race(opts); race.step(dt, p, typedAgo)
(function (root) {
  function softmax(row) {
    let mx = -Infinity;
    for (const v of row) if (v > mx) mx = v;
    const e = row.map((v) => Math.exp(v - mx));
    const s = e.reduce((a, b) => a + b, 0);
    return e.map((v) => v / s);
  }

  // logits: flat Float32Array [rows × nLabels]; labels: id2label map, e.g. {0:"NEGATIVE",1:"POSITIVE"}
  function pPositive(logits, rows, labels = { 0: "NEGATIVE", 1: "POSITIVE" }) {
    const n = logits.length / rows;
    let pos = Object.keys(labels).find((k) => /pos/i.test(labels[k]));
    pos = pos == null ? n - 1 : +pos;
    const out = [];
    for (let r = 0; r < rows; r++) out.push(softmax(Array.from(logits.slice(r * n, (r + 1) * n)))[pos]);
    return out;
  }

  // Logit margin z_pos - z_neg per row (= log-odds of POSITIVE). Unlike probabilities it doesn't
  // saturate near 0 or 1, so it is the better scale for occlusion importance.
  function margins(logits, rows, labels = { 0: "NEGATIVE", 1: "POSITIVE" }) {
    const n = logits.length / rows;
    let pos = Object.keys(labels).find((k) => /pos/i.test(labels[k]));
    pos = pos == null ? n - 1 : +pos;
    const neg = pos === 0 ? 1 : 0;
    const out = [];
    for (let r = 0; r < rows; r++) out.push(logits[r * n + pos] - logits[r * n + neg]);
    return out;
  }

  function splitWords(text) {
    const out = [];
    const re = /\S+/g;
    let m;
    while ((m = re.exec(text))) out.push({ w: m[0], i0: m.index, i1: m.index + m[0].length });
    return out;
  }

  // Occlusion (leave-one-out): delete each word in turn and re-score. Max 40 words keeps the batch small.
  function occlusionTexts(text, max = 40) {
    const words = splitWords(text).slice(0, max);
    const texts = words.map((_, k) => words.filter((__, j) => j !== k).map((x) => x.w).join(" "));
    return { words, texts };
  }
  function occlusionScores(base, pWithout) {
    return pWithout.map((p) => base - p);
  }
  // The word whose removal changes the verdict (crosses 0.5), if any, with the biggest effect.
  function flipWord(base, pWithout) {
    let best = -1, bestD = 0;
    pWithout.forEach((p, i) => {
      if ((p >= 0.5) !== (base >= 0.5) && Math.abs(base - p) > bestD) { best = i; bestD = Math.abs(base - p); }
    });
    return best;
  }

  const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9'\s]/g, " ").split(/\s+/).filter(Boolean);
  function wordEdit(a, b) {
    const x = norm(a), y = norm(b);
    let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
    for (let i = 1; i <= x.length; i++) {
      const cur = [i];
      for (let j = 1; j <= y.length; j++) cur.push(Math.min(prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1), prev[j] + 1, cur[j - 1] + 1));
      prev = cur;
    }
    return prev[y.length];
  }

  // ---------- race ----------
  // Distances in metres on a 1000 m track. The kid's target speed comes from the model's P(positive);
  // the car eases toward it (like a real car speeding up). If no new words arrive for a while, the
  // "word fuel" runs low and the car slows, so you have to keep typing.
  class Race {
    constructor(o = {}) {
      this.len = o.len || 1000;
      this.time = o.time || 60;
      this.vMin = o.vMin ?? 4; // m/s with a totally grumpy sentence
      this.vMax = o.vMax ?? 30; // m/s with a totally happy one
      this.rivalV = o.rivalV ?? 17.5; // Grumpy Gus: finishes in about 57 s
      this.ease = o.ease ?? 0.7; // seconds to get most of the way to the target speed
      this.fuelAfter = o.fuelAfter ?? 4; // seconds without typing before fuel drains
      this.reset();
    }
    reset() {
      this.t = 0; this.x = 0; this.v = 0; this.rx = 0; this.fuel = 1;
      this.done = false; this.winner = null; this.youT = null; this.rivalT = null;
    }
    target(p) { return this.vMin + (this.vMax - this.vMin) * Math.max(0, Math.min(1, p)); }
    step(dt, p, typedAgo = 0) {
      if (this.done) return this;
      dt = Math.min(dt, 0.1);
      this.t += dt;
      this.fuel = typedAgo > this.fuelAfter ? Math.max(0.35, this.fuel - dt * 0.25) : Math.min(1, this.fuel + dt * 0.8);
      const tgt = p == null ? 0 : this.target(p) * this.fuel;
      this.v += (tgt - this.v) * (1 - Math.exp(-dt / this.ease));
      const px = this.x, prx = this.rx;
      this.x += this.v * dt;
      this.rx += this.rivalV * dt;
      // exact crossing times inside this step, so a photo finish is fair
      if (this.youT == null && this.x >= this.len) this.youT = this.t - dt + (dt * (this.len - px)) / Math.max(1e-9, this.x - px);
      if (this.rivalT == null && this.rx >= this.len) this.rivalT = this.t - dt + (dt * (this.len - prx)) / Math.max(1e-9, this.rx - prx);
      if (this.youT != null || this.rivalT != null || this.t >= this.time) this.finish();
      return this;
    }
    finish() {
      this.done = true;
      if (this.youT != null && (this.rivalT == null || this.youT <= this.rivalT)) this.winner = "you";
      else if (this.rivalT != null) this.winner = "rival";
      else this.winner = this.x >= this.rx ? "you" : "rival";
      this.x = Math.min(this.x, this.len);
      this.rx = Math.min(this.rx, this.len);
    }
    // Average P(positive) needed from now on to still win (null if already impossible).
    needed() {
      const left = this.time - this.t;
      if (left <= 0) return null;
      const rivalLeft = Math.min(left, (this.len - this.rx) / this.rivalV);
      const needV = (this.len - this.x) / rivalLeft;
      const p = (needV - this.vMin) / (this.vMax - this.vMin);
      return p > 1 ? null : Math.max(0, p);
    }
  }

  const api = { softmax, pPositive, margins, splitWords, occlusionTexts, occlusionScores, flipWord, wordEdit, Race };
  root.MoodCore = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
