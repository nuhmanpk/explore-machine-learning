// Open-Book Robo: pure RAG-loop logic (no DOM), so it can be tested with node.
//   NOTES, POISON, QUESTIONS     -> Robo's library about (made-up) Moonberry Island, a wrong note, test questions
//   CORPUS                       -> the "internet" the closed-book model read: lots of facts, none about the island
//   trainTrigram(sentences)      -> next-word counts for (w1 w2) -> w3, (w2) -> w3 and single words
//   generate(model, stem, seed)  -> continue a sentence from a stem, word by word, until a full stop
//   stemFor(question)            -> how the closed-book model starts its answer ("The lighthouse is painted")
//   retrieve(q, notes)           -> every note with a match score in 0..1 (share of the question's rare words it has)
//   buildPrompt(q, hits)         -> the stuffed prompt a real system would send to a language model
//   openBookAnswer(q, hits, ...) -> answer stitched from the best sentences of the retrieved notes, with [1][2]
//   closedBookAnswer(q, seed)    -> a confident made-up answer from the trigram model
//   factCheck(answer, sources)   -> each sentence marked supported or not (word overlap with a source)
//   grade(question, answer)      -> "right" | "wrong" | "idk"
//   runExam(opts)                -> both modes over all questions, with grounded-ness and hallucination counts
(function (root) {
  const R = typeof module !== "undefined" && module.exports ? require("./live-rag-core.js") : root.RagCore;

  const NOTES = [
    "Moonberry Island is a small island shaped like a crescent moon, in the middle of Lake Pim.",
    "The island's lighthouse is painted in two colours, green and white. Its light flashes every four seconds.",
    "The lighthouse keeper is a retired sailor called Grandpa Odo. He has a parrot named Pickle.",
    "Moonberries are tiny purple berries that taste like lemon and honey. They only ripen in October.",
    "The island has one school, Pebble School, with exactly 23 pupils.",
    "Every summer the island holds the Great Snail Race. Last year it was won by a snail called Zoom, in 9 minutes.",
    "The ferry to Moonberry Island leaves Pim Harbour twice a day, at 9 o'clock and at 4 o'clock.",
    "The tallest hill on the island is Bramble Top, which is 212 metres high.",
    "Puffins nest on the cliffs on the north side of the island from April to July.",
    "The island bakery sells moonberry pie. The baker, Mrs Tansy, says her secret is a pinch of sea salt.",
    "There are no cars on Moonberry Island. People get around by bicycle or on foot.",
    "The island flag shows a white crescent moon on a purple background.",
    "In very cold winters, Lake Pim freezes so thick that children can skate to the mainland.",
    "The island library has 4,000 books and a reading cat called Biscuit.",
  ];
  // Garbage in: a confident but wrong note that matches lighthouse questions very well.
  const POISON = "UPDATE: The lighthouse colour is now bright red, and the new lighthouse keeper is called Captain Blue.";

  // expect: a word the right answer contains. bad: words that mean the answer came from the wrong note.
  // stem: how the closed-book guesser starts its sentence. none: the library does not know.
  const QUESTIONS = [
    { q: "What colour is the lighthouse?", expect: ["green"], bad: ["red"], stem: "The lighthouse is painted" },
    { q: "Who is the lighthouse keeper?", expect: ["odo"], bad: ["captain blue"], stem: "The lighthouse keeper is called" },
    { q: "What do moonberries taste like?", expect: ["lemon"], stem: "Moonberries taste like" },
    { q: "How many pupils go to Pebble School?", expect: ["23"], stem: "There are exactly" },
    { q: "Which snail won the Great Snail Race?", expect: ["zoom"], stem: "The race was won by" },
    { q: "What time does the ferry leave?", expect: ["9 o'clock"], stem: "The ferry leaves at" },
    { q: "How high is Bramble Top?", expect: ["212"], stem: "Bramble Top is" },
    { q: "What is the baker's secret for moonberry pie?", expect: ["salt"], stem: "The baker says her secret is" },
    { q: "What is the library cat called?", expect: ["biscuit"], stem: "The library cat is called" },
    { q: "What is on the island flag?", expect: ["crescent"], stem: "The flag shows" },
    { q: "Who is the mayor of the island?", none: true, stem: "The mayor is called" },
    { q: "How many dragons live on Moonberry Island?", none: true, stem: "The island has" },
  ];

  // What the closed-book model "read on the internet". Plenty of facts, but none about Moonberry Island.
  const CORPUS = [
    "The old lighthouse is painted red and white.",
    "The lighthouse on the rock is painted blue and yellow.",
    "The tower is painted gold and shines in the sun.",
    "Most lighthouses are painted with bright stripes so ships can see them.",
    "The lighthouse keeper is called Captain Jack and he has a grey beard.",
    "The keeper is called Old Tom and he lives with his dog.",
    "The new teacher is called Mr Brown and he loves maths.",
    "Strawberries taste like summer.",
    "Wild berries taste like sweet apples and cherries.",
    "Blueberries taste like sugar and rain.",
    "There are exactly 30 children in the class.",
    "There are exactly 12 pupils in the smallest school in the country.",
    "There are 100 boats in the harbour.",
    "The race was won by a snail called Speedy.",
    "The race was won by a fast snail called Turbo in 3 minutes.",
    "The ferry leaves at 7 o'clock every morning.",
    "The ferry leaves at noon and comes back at midnight.",
    "The big hill is 500 metres high.",
    "The top is 800 metres high and covered in snow.",
    "Top is the highest point of the mountain.",
    "The baker says her secret is a spoon of sugar.",
    "Her secret is a drop of vanilla and lots of butter.",
    "The library cat is called Whiskers.",
    "The cat is called Mittens and sleeps on the books.",
    "The flag shows a golden lion on a blue background.",
    "The flag shows a red star on a white circle.",
    "The mayor is called Mrs Green and she rides a horse.",
    "The island has seven dragons that breathe purple fire.",
    "The island has a castle with four tall towers.",
    "It is a famous place for pirates and treasure.",
    "I am sure the answer is 42.",
  ];

  // ---------- the closed-book model: a word trigram, trained right here ----------
  const lw = (s) => String(s).toLowerCase().replace(/[^a-z0-9' .]/g, " ").replace(/\./g, " . ").split(/\s+/).filter(Boolean);

  function trainTrigram(sentences) {
    const tri = new Map(), bi = new Map(), uni = new Map(), caps = new Map();
    // remember names written with a capital in the middle of a sentence ("Speedy", "Captain Jack")
    sentences.forEach((s) => String(s).split(/\s+/).slice(1).forEach((w) => { const c = w.replace(/[^A-Za-z]/g, ""); if (/^[A-Z]/.test(c)) caps.set(c.toLowerCase(), c); }));
    const add = (m, k, w) => { if (!m.has(k)) m.set(k, new Map()); const n = m.get(k); n.set(w, (n.get(w) || 0) + 1); };
    for (const s of sentences) {
      const w = ["<s>", "<s>", ...lw(s)];
      for (let i = 2; i < w.length; i++) {
        add(tri, w[i - 2] + " " + w[i - 1], w[i]);
        add(bi, w[i - 1], w[i]);
        uni.set(w[i], (uni.get(w[i]) || 0) + 1);
      }
    }
    return { tri, bi, uni, caps, size: sentences.length };
  }

  function rng(seed) { // mulberry32
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function pick(counts, r) {
    let total = 0;
    for (const c of counts.values()) total += c;
    let x = r() * total;
    for (const [w, c] of counts) { x -= c; if (x < 0) return w; }
    return [...counts.keys()].pop();
  }

  // Continue the stem one word at a time. Uses the last two words if it has seen them together, else backs off.
  function generate(model, stem, seed = 1, maxWords = 16) {
    const r = rng(seed);
    const out = lw(stem).filter((w) => w !== ".");
    let added = 0;
    const seen = new Set();
    while (added < maxWords) {
      const a = out[out.length - 2] || "<s>", b = out[out.length - 1] || "<s>";
      let next = model.tri.get(a + " " + b) || model.bi.get(b) || model.uni;
      // don't go round in circles: skip words that would repeat a three-word run already said
      const fresh = new Map([...next].filter(([w]) => !seen.has(a + " " + b + " " + w) && !seen.has(b + " " + w + " *")));
      if (fresh.size) next = fresh;
      let w = pick(next, r);
      seen.add(a + " " + b + " " + w); seen.add(b + " " + w + " *");
      if (w === "." && added === 0) w = pick(model.bi.get(b) || model.uni, r); // say at least one word
      if (w === ".") break;
      out.push(w); added++;
    }
    const stemWords = String(stem).trim().replace(/[.]+$/, "").split(/\s+/).filter(Boolean);
    const said = out.slice(stemWords.length).map((w) => model.caps.get(w) || w);
    const text = [...stemWords, ...said].join(" ").replace(/\bi\b/g, "I");
    return text.charAt(0).toUpperCase() + text.slice(1) + ".";
  }

  const MODEL = trainTrigram(CORPUS);

  function stemFor(question) {
    const hit = QUESTIONS.find((x) => x.q.toLowerCase() === String(question).trim().toLowerCase());
    if (hit) return hit.stem;
    const q = String(question).toLowerCase();
    if (/^who\b/.test(q)) return "The answer is called";
    if (/how many|how much/.test(q)) return "There are exactly";
    if (/^when\b|what time/.test(q)) return "It happens at";
    if (/colou?r/.test(q)) return "It is painted";
    if (/how (high|tall|big|long)/.test(q)) return "The top is";
    return "I am sure the answer is";
  }

  function closedBookAnswer(question, seed = 1) {
    return { text: generate(MODEL, stemFor(question), seed), cites: [], idk: false };
  }

  // ---------- retrieval ----------
  function idfTable(docs) {
    const N = docs.length;
    const df = new Map();
    docs.forEach((d) => new Set(R.tokenize(d)).forEach((w) => df.set(w, (df.get(w) || 0) + 1)));
    return (w) => Math.log(1 + (N + 1) / ((df.get(w) || 0) + 0.5));
  }

  // score = share of the question's (rarity-weighted) words that appear in the note. 1 = all of them.
  function retrieve(question, notes) {
    const idf = idfTable(notes.map((n) => n.text));
    const q = [...new Set(R.tokenize(question))];
    const total = q.reduce((s, w) => s + idf(w), 0) || 1;
    const bm = R.keywordScores(question, notes.map((n) => n.text));
    const hits = notes.map((n, i) => {
      const toks = new Set(R.tokenize(n.text));
      const matched = q.filter((w) => toks.has(w));
      const score = matched.reduce((s, w) => s + idf(w), 0) / total;
      return { index: i, id: n.id, text: n.text, poison: !!n.poison, score, matched, tie: bm[i] };
    });
    return hits.sort((a, b) => b.score - a.score || b.tie - a.tie || a.index - b.index);
  }

  function buildPrompt(question, hits) {
    const ctx = hits.map((h, i) => `[${i + 1}] ${h.text}`).join("\n");
    return `Answer the question using ONLY the notes below. Cite notes like [1].\n` +
      `If the notes do not contain the answer, say "I don't know".\n\n` +
      `Notes:\n${ctx || "(no note matched well enough)"}\n\nQuestion: ${String(question).trim()}\nAnswer:`;
  }
  function closedPrompt(question) {
    return `Question: ${String(question).trim()}\nAnswer:`;
  }

  const sentences = (t) => String(t).match(/[^.!?]+[.!?]+/g)?.map((s) => s.trim()) || [String(t).trim()].filter(Boolean);

  // Extractive "generator": take the best-matching sentence of each used note (at most two notes), cite them.
  function openBookAnswer(question, hits, { k = 3, threshold = 0.5 } = {}) {
    const used = hits.slice(0, k);
    const good = used.filter((h) => h.score >= threshold);
    if (!good.length) return { text: "I don't know. My notes don't say anything about that.", cites: [], idk: true, used };
    const q = new Set(R.tokenize(question));
    const cand = [];
    good.forEach((h) => {
      const rank = used.indexOf(h) + 1;
      sentences(h.text).forEach((s, si) => {
        // words shared with the question, rare words counting more
        const m = [...new Set(R.tokenize(s))].filter((w) => q.has(w)).reduce((t, w) => t + LIB_IDF(w), 0);
        cand.push({ s, rank, si, m, score: h.score });
      });
    });
    // the two sentences that share the most with the question (the second needs at least 60% of the best one's share)
    const top = cand.sort((a, b) => b.m - a.m || b.score - a.score || a.rank - b.rank || a.si - b.si);
    const chosen = top.filter((c, i) => i === 0 || (c.m > 0 && c.m >= top[0].m * 0.6)).slice(0, 2)
      .sort((a, b) => a.rank - b.rank || a.si - b.si);
    const text = chosen.map((c) => `${c.s.replace(/[.!?]+$/, "")} [${c.rank}].`).join(" ");
    return { text, cites: chosen.map((c) => c.rank), idk: false, used };
  }

  // ---------- the fact checker ----------
  // A sentence is supported when one source note holds most of its words, weighted by rarity, so a single
  // made-up name or number ("Speedy", "12") is enough to sink it.
  const LIB_IDF = idfTable([...NOTES, POISON]);
  function support(sentence, source) {
    const t = [...new Set(R.tokenize(sentence.replace(/\[\d+\]/g, "")))];
    if (!t.length) return 1;
    const S = new Set(R.tokenize(source));
    const tot = t.reduce((s, w) => s + LIB_IDF(w), 0);
    return t.filter((w) => S.has(w)).reduce((s, w) => s + LIB_IDF(w), 0) / tot;
  }
  function factCheck(answer, sources, need = 0.8) {
    if (answer.idk) return [{ text: answer.text, kind: "idk", support: 1, by: -1 }];
    return sentences(answer.text).map((s) => {
      const cited = [...s.matchAll(/\[(\d+)\]/g)].map((m) => +m[1] - 1);
      const pool = cited.length ? cited.map((i) => ({ i, text: sources[i] })).filter((x) => x.text) : sources.map((text, i) => ({ i, text }));
      let best = 0, by = -1;
      pool.forEach((p) => { const v = support(s, p.text); if (v > best) { best = v; by = p.i; } });
      return { text: s, kind: best >= need ? "ok" : "bad", support: best, by, cited: cited.length > 0 };
    });
  }
  function scoreChecks(checks) {
    const facts = checks.filter((c) => c.kind !== "idk");
    const ok = facts.filter((c) => c.kind === "ok").length;
    return { facts: facts.length, ok, bad: facts.length - ok, idk: checks.length - facts.length };
  }

  function grade(item, answer) {
    if (answer.idk) return item.none ? "right" : "idk";
    if (item.none) return "wrong";
    const t = answer.text.toLowerCase();
    if ((item.bad || []).some((b) => t.includes(b))) return "wrong";
    return item.expect.some((e) => t.includes(e)) ? "right" : "wrong";
  }

  function library(poisoned) {
    const notes = NOTES.map((text, i) => ({ id: i, text, poison: false }));
    if (poisoned) notes.push({ id: NOTES.length, text: POISON, poison: true });
    return notes;
  }

  // One full pass of the RAG loop for one question.
  function ask(question, { mode = "open", k = 3, threshold = 0.5, poisoned = false, chatty = false, seed = 1 } = {}) {
    const notes = library(poisoned);
    const ranked = retrieve(question, notes);
    if (mode === "closed") {
      const answer = closedBookAnswer(question, seed);
      // nothing was cited, so the checker has to search the whole library
      const checks = factCheck(answer, notes.map((n) => n.text));
      return { mode, ranked, used: [], prompt: closedPrompt(question), answer, checks, score: scoreChecks(checks) };
    }
    const answer = openBookAnswer(question, ranked, { k, threshold });
    if (chatty && !answer.idk) answer.text += " " + generate(MODEL, stemFor(question), seed + 7);
    const used = ranked.slice(0, k);
    const shown = used.filter((h) => h.score >= threshold);
    const checks = factCheck(answer, used.map((h) => h.text));
    return { mode, ranked, used, shown, prompt: buildPrompt(question, shown), answer, checks, score: scoreChecks(checks) };
  }

  function runExam(opts = {}) {
    const out = {};
    for (const mode of ["closed", "open"]) {
      const rows = QUESTIONS.map((item, i) => {
        const r = ask(item.q, { ...opts, mode, seed: (opts.seed || 1) + i * 13 });
        return { q: item.q, none: !!item.none, grade: grade(item, r.answer), score: r.score, text: r.answer.text };
      });
      const facts = rows.reduce((s, r) => s + r.score.facts, 0), ok = rows.reduce((s, r) => s + r.score.ok, 0);
      out[mode] = {
        rows,
        right: rows.filter((r) => r.grade === "right").length,
        wrong: rows.filter((r) => r.grade === "wrong").length,
        idk: rows.filter((r) => r.grade === "idk").length,
        grounded: facts ? ok / facts : 1,
        hallucinations: facts - ok,
      };
    }
    return out;
  }

  const core = { NOTES, POISON, QUESTIONS, CORPUS, MODEL, trainTrigram, generate, rng, stemFor, closedBookAnswer, idfTable, retrieve, buildPrompt, closedPrompt, sentences, openBookAnswer, support, factCheck, scoreChecks, grade, library, ask, runExam };
  if (typeof module !== "undefined" && module.exports) module.exports = core;
  root.GroundCore = core;
})(typeof window !== "undefined" ? window : globalThis);
