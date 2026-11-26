// Ask My Notes: pure retrieval logic (no DOM), so it can be tested with node.
//   NOTES                       -> the fun-fact notes Robo can search
//   tokenize(text)              -> lower-case content words, light stemming, stop words removed
//   keywordScores(query, docs)  -> BM25-lite score per doc (word overlap, rare words count more)
//   sharedWords(a, b)           -> content words two texts have in common
//   dot(a, b) / cosine(a, b)    -> similarity of two number lists
//   topK(scores, k)             -> indices of the k biggest scores (ties keep the original order)
//   pcaFit(vecs) / pcaProject   -> 2-D map: fit axes on the notes, then place any vector (the query) on it
//   robotAnswer(query, hits)    -> template answer stitched from the top notes, with [1][2] citations
//   buildPrompt(query, hits)    -> the prompt a real RAG system would send to a language model
(function (root) {
  const NOTES = [
    // animals
    { topic: "animals", text: "Blue whales are the largest animals that have ever lived, even bigger than any dinosaur." },
    { topic: "animals", text: "A giraffe's neck is about two metres long, but it has only seven neck bones, the same as you." },
    { topic: "animals", text: "Octopuses have three hearts and blue blood." },
    { topic: "animals", text: "No two tigers have the same pattern of stripes, just like fingerprints." },
    { topic: "animals", text: "Cheetahs can sprint at over 100 kilometres per hour, faster than a car on the motorway." },
    { topic: "animals", text: "Honeybees dance in a figure of eight to tell their sisters where the flowers are." },
    { topic: "animals", text: "Sloths move so slowly that tiny green algae grow in their fur." },
    { topic: "animals", text: "Penguins cannot fly, but they swim brilliantly and can hold their breath for twenty minutes." },
    { topic: "animals", text: "Elephants greet each other by wrapping their trunks together, a bit like a hug." },
    { topic: "animals", text: "Owls cannot move their eyes, so they turn their heads almost all the way round." },
    { topic: "animals", text: "Some frogs freeze solid in winter and hop away again when spring arrives." },
    // space
    { topic: "space", text: "The Sun is so big that about one million Earths could fit inside it." },
    { topic: "space", text: "A day on Venus is longer than a whole year on Venus." },
    { topic: "space", text: "Footprints left on the Moon by astronauts will stay for millions of years, because there is no wind to blow them away." },
    { topic: "space", text: "Jupiter has a storm called the Great Red Spot that is wider than our whole planet." },
    { topic: "space", text: "Light from the Sun takes about eight minutes to reach us." },
    { topic: "space", text: "Mars looks red because its dusty ground is full of rust." },
    { topic: "space", text: "Saturn is so light for its size that it would float in a giant bathtub." },
    { topic: "space", text: "Astronauts grow a little taller in orbit, because their spine is not squashed by gravity." },
    { topic: "space", text: "The sky looks blue because air scatters blue sunlight more than red sunlight." },
    { topic: "space", text: "Shooting stars are not stars at all: they are specks of space dust burning up in the air." },
    // the body
    { topic: "body", text: "Your heart beats around one hundred thousand times every day, pumping blood all over you." },
    { topic: "body", text: "Babies are born with about 300 bones, but grown-ups have only 206, because some join together." },
    { topic: "body", text: "Your nose can tell apart more than a trillion different smells." },
    { topic: "body", text: "The strongest muscle for its size is the one you chew with, in your jaw." },
    { topic: "body", text: "You blink about fifteen times a minute to keep your eyes wet and clean." },
    { topic: "body", text: "Your brain uses about a fifth of all the energy from the food you eat." },
    { topic: "body", text: "Fingernails grow about four times faster than toenails." },
    { topic: "body", text: "Sleep helps you remember: your brain sorts and saves the day's lessons at night." },
    { topic: "body", text: "Goosebumps appear when tiny muscles pull your hairs upright, a leftover from furry ancestors keeping warm." },
    // machine learning
    { topic: "ml", text: "A neural network learns by making a guess, measuring its mistake, and nudging its numbers to do a little better." },
    { topic: "ml", text: "An embedding turns a word or sentence into a list of numbers, so similar meanings get similar lists." },
    { topic: "ml", text: "Overfitting is when a model memorises its practice examples but fails on new ones." },
    { topic: "ml", text: "A chatbot writes one small piece of a word at a time, always guessing what comes next." },
    { topic: "ml", text: "Training data matters: a model can only be as fair and accurate as the examples it learned from." },
    { topic: "ml", text: "Reinforcement learning means trying things and getting rewards, like a puppy learning tricks for treats." },
    { topic: "ml", text: "A decision tree asks yes-or-no questions, one after another, until it reaches an answer." },
    { topic: "ml", text: "Image models see a photo as a big grid of numbers, one for each tiny coloured dot." },
    { topic: "ml", text: "A search engine that understands meaning can find a page even when it uses completely different words." },
    { topic: "ml", text: "Clustering puts similar things into groups without anyone telling the computer the right answers." },
  ];

  const STOP = new Set(("a an the and or but if of to in on at by for with from into onto as is are was were be been being am do does did " +
    "have has had it its it's this that these those there here what which who whom whose why how when where i me my we our you your " +
    "he she him her his they them their can could would should will shall may might must not no so than then too very just about " +
    "up down out over under again more most some any all each every other such only own same also even both few lot lots much many " +
    "tell know get got make makes made thing things really one").split(/\s+/));

  function stem(w) {
    if (w.length > 4 && w.endsWith("ies")) return w.slice(0, -3) + "y";
    if (w.length > 4 && /(ches|shes|sses|uses|xes)$/.test(w)) return w.slice(0, -2);
    if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us")) return w.slice(0, -1);
    return w;
  }

  function tokenize(text) {
    const words = String(text).toLowerCase().replace(/[’']s\b/g, "").match(/[a-z0-9]+/g) || [];
    const out = [];
    for (const w of words) {
      if (STOP.has(w)) continue;
      const s = stem(w);
      if (s.length < 2 || STOP.has(s)) continue;
      out.push(s);
    }
    return out;
  }

  function sharedWords(a, b) {
    const B = new Set(tokenize(b));
    return [...new Set(tokenize(a))].filter((w) => B.has(w));
  }

  // BM25-lite: rare words that appear in the query score more; long notes are slightly penalised.
  function keywordScores(query, docs, k1 = 1.2, b = 0.75) {
    const q = [...new Set(tokenize(query))];
    const toks = docs.map((d) => tokenize(typeof d === "string" ? d : d.text));
    const N = toks.length || 1;
    const avg = toks.reduce((s, t) => s + t.length, 0) / N || 1;
    const df = new Map();
    toks.forEach((t) => new Set(t).forEach((w) => df.set(w, (df.get(w) || 0) + 1)));
    return toks.map((t) => {
      let score = 0;
      for (const w of q) {
        const f = t.filter((x) => x === w).length;
        if (!f) continue;
        const n = df.get(w) || 0;
        const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
        score += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + (b * t.length) / avg));
      }
      return score;
    });
  }

  function dot(a, b) {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += a[i] * b[i];
    return s;
  }
  function cosine(a, b) {
    const d = Math.sqrt(dot(a, a) * dot(b, b));
    return d ? dot(a, b) / d : 0;
  }

  function topK(scores, k) {
    return scores
      .map((s, i) => [s, i])
      .sort((x, y) => y[0] - x[0] || x[1] - y[1])
      .slice(0, k)
      .map((p) => p[1]);
  }

  // PCA via power iteration on the small n×n Gram matrix, then lift each direction back to d dimensions
  // so new vectors (the query) can be projected onto the very same axes.
  function pcaFit(vecs) {
    const n = vecs.length, d = vecs[0].length;
    const mean = new Float64Array(d);
    vecs.forEach((v) => { for (let k = 0; k < d; k++) mean[k] += v[k] / n; });
    const X = vecs.map((v) => { const r = new Float64Array(d); for (let k = 0; k < d; k++) r[k] = v[k] - mean[k]; return r; });
    const G = X.map((a) => X.map((b) => dot(a, b)));
    const comps = [];
    const found = [];
    for (let c = 0; c < 2; c++) {
      let u = Array.from({ length: n }, (_, i) => Math.sin(i * 1.7 + c * 3.1 + 1));
      let lambda = 0;
      for (let it = 0; it < 120; it++) {
        let w = G.map((row) => row.reduce((s, g, j) => s + g * u[j], 0));
        // keep the search orthogonal to directions already found (deflation + Gram-Schmidt)
        found.forEach(([uu]) => { const p = dot(uu, w); w = w.map((x, j) => x - p * uu[j]); });
        const norm = Math.hypot(...w) || 1;
        lambda = norm;
        u = w.map((x) => x / norm);
      }
      found.push([u, lambda]);
      const dir = new Float64Array(d);
      for (let i = 0; i < n; i++) for (let k = 0; k < d; k++) dir[k] += u[i] * X[i][k];
      comps.forEach((prev) => { const p = dot(prev, dir); for (let k = 0; k < d; k++) dir[k] -= p * prev[k]; });
      const len = Math.sqrt(dot(dir, dir)) || 1;
      for (let k = 0; k < d; k++) dir[k] /= len;
      comps.push(dir);
    }
    return { mean, comps };
  }
  function pcaProject(model, v) {
    let x = 0, y = 0;
    const [c1, c2] = model.comps, m = model.mean;
    for (let k = 0; k < m.length; k++) { const z = v[k] - m[k]; x += z * c1[k]; y += z * c2[k]; }
    return [x, y];
  }

  // A template answer (no language model): quote the best notes and cite them.
  // Only notes that match well AND are nearly as good as the best one are quoted.
  function robotAnswer(query, hits, minScore = 0.3, margin = 0.12) {
    const best = hits.reduce((m, h) => Math.max(m, h.score), -1);
    const good = hits.filter((h) => h.score >= Math.max(minScore, best - margin));
    if (!String(query).trim()) return { text: "Ask me something and I'll look it up in my notes!", cites: [] };
    if (!good.length) return { text: "Hmm, none of my notes really match that. I'd rather say \"I don't know\" than make something up!", cites: [] };
    const lead = ["My notes say:", "Also:", "And:"];
    const parts = good.slice(0, 3).map((h, i) => `${lead[i]} ${h.text.replace(/\.$/, "")} [${i + 1}].`);
    return { text: parts.join(" "), cites: good.slice(0, 3).map((h) => h.index) };
  }

  function buildPrompt(query, hits) {
    const ctx = hits.map((h, i) => `[${i + 1}] ${h.text}`).join("\n");
    return `You are a helpful assistant. Answer the question using ONLY the notes below.\n` +
      `Cite the notes you used like [1]. If the notes do not contain the answer, say you don't know.\n\n` +
      `Notes:\n${ctx || "(none found)"}\n\nQuestion: ${String(query).trim()}\nAnswer:`;
  }

  const core = { NOTES, STOP, stem, tokenize, sharedWords, keywordScores, dot, cosine, topK, pcaFit, pcaProject, robotAnswer, buildPrompt };
  if (typeof module !== "undefined" && module.exports) module.exports = core;
  root.RagCore = core;
})(typeof window !== "undefined" ? window : globalThis);
