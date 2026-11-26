// Sketch Charades: pure game logic (no DOM), so it can be tested with node.
//   WORDS                         -> easy things to draw
//   TEMPLATES                     -> how each word is phrased for CLIP
//   promptFor(word, template)     -> "a simple black and white drawing of an apple"
//   pickWord(words, recent, rnd)  -> a random word not used recently
//   rank(sims, words, scale)      -> [{word, sim, prob}] sorted best first (softmax with CLIP's logit scale)
//   rankOf(ranked, word)          -> 0-based position of the word in the guesses
//   isWin(rankIndex, mode)        -> hard: must be #1; easy: top 3
//   roundScore(timeLeft, total, mode) -> points for a win (faster = more)
//   shouldGuess(s)                -> throttle: is it time to ask the model again?
(function (root) {
  const WORDS = [
    "cat", "dog", "fish", "bird", "snake", "spider", "house", "tree", "flower", "sun",
    "moon", "star", "cloud", "rainbow", "apple", "banana", "ice cream", "cake", "car", "bike",
    "boat", "train", "airplane", "rocket", "umbrella", "clock", "hat", "key", "guitar", "snowman",
    "mushroom", "heart",
  ];

  const TEMPLATES = [
    "a simple black and white drawing of a {}",
    "a photo of a {}",
    "{}",
  ];

  function withArticle(template, word) {
    if (!template.includes("{}")) return template;
    if (template.trim() === "{}") return word;
    // "a {}" -> "an apple" when the word starts with a vowel sound.
    return template.replace(/\ba \{\}/, (/^[aeiou]/i.test(word) ? "an " : "a ") + word).replace("{}", word);
  }
  function promptFor(word, template = TEMPLATES[0]) { return withArticle(template, word); }

  function pickWord(words, recent = [], rnd = Math.random) {
    const fresh = words.filter((w) => !recent.includes(w));
    const pool = fresh.length ? fresh : words;
    return pool[Math.floor(rnd() * pool.length) % pool.length];
  }

  function softmax(xs, scale = 1) {
    const m = Math.max(...xs.map((x) => x * scale));
    const e = xs.map((x) => Math.exp(x * scale - m));
    const s = e.reduce((a, b) => a + b, 0);
    return e.map((v) => v / s);
  }

  function rank(sims, words, scale = 100) {
    const probs = softmax(sims, scale);
    return words
      .map((word, i) => ({ word, sim: sims[i], prob: probs[i], i }))
      .sort((a, b) => b.prob - a.prob || a.i - b.i);
  }

  function rankOf(ranked, word) { return ranked.findIndex((r) => r.word === word); }

  function isWin(rankIndex, mode = "hard") {
    if (rankIndex < 0) return false;
    return rankIndex < (mode === "easy" ? 3 : 1);
  }

  // 10 points per second left, plus a bonus for getting it at all. Hard mode doubles the bonus and the time points.
  function roundScore(timeLeft, total = 30, mode = "hard") {
    const t = Math.max(0, Math.min(total, timeLeft));
    const base = 50 + Math.round(t * 10);
    return mode === "hard" ? base * 2 : base;
  }

  // s = { now, lastRun, lastInk, busy, dirty, interval }
  // Guess only if something new was drawn, the model is free, and enough time passed since the last guess.
  function shouldGuess(s) {
    const interval = s.interval || 600;
    if (s.busy || !s.dirty) return false;
    return s.now - s.lastRun >= interval;
  }

  function dot(a, b) {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += a[i] * b[i];
    return s;
  }

  const core = { WORDS, TEMPLATES, promptFor, pickWord, softmax, rank, rankOf, isWin, roundScore, shouldGuess, dot };
  if (typeof module !== "undefined" && module.exports) module.exports = core;
  root.SketchCore = core;
})(typeof window !== "undefined" ? window : globalThis);
