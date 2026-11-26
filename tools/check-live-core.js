// Smoke test for the pure logic of the Live AI Lab lessons live-rag and live-sketch.
// Run: node tools/check-live-core.js
const assert = require("assert");
const path = require("path");
const R = require(path.join(__dirname, "../demos/js/live-rag-core.js"));
const S = require(path.join(__dirname, "../demos/js/live-sketch-core.js"));

// ---- live-rag ----
assert.strictEqual(R.NOTES.length, 40);
assert.deepStrictEqual(R.tokenize("What's the biggest beast in the sea?"), ["biggest", "beast", "sea"]);
assert.deepStrictEqual(R.tokenize("octopuses berries boxes glass"), ["octopus", "berry", "box", "glass"]);
assert.deepStrictEqual(R.sharedWords("big sea beast", "Blue whales are the largest animals"), []);
let s = R.keywordScores("octopus", R.NOTES);
assert.strictEqual(R.topK(s, 1)[0], 2);
assert.ok(R.keywordScores("What's the biggest beast in the sea?", R.NOTES).every((x) => x === 0), "keyword search should miss");
assert.deepStrictEqual(R.topK([0.1, 0.5, 0.5, 0.2], 3), [1, 2, 3]);
assert.ok(Math.abs(R.cosine([1, 0], [1, 1]) - Math.SQRT1_2) < 1e-9);
const line = Array.from({ length: 10 }, (_, i) => [i, 2 * i, 0.01 * Math.sin(i), 0, 1]);
const lm = R.pcaFit(line);
const lp = line.map((v) => R.pcaProject(lm, v));
assert.ok(Math.max(...lp.map((p) => p[0])) - Math.min(...lp.map((p) => p[0])) > 20 && Math.max(...lp.map((p) => Math.abs(p[1]))) < 0.1, "pca main axis");
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
const V = Array.from({ length: 40 }, () => Array.from({ length: 384 }, rnd));
const M = R.pcaFit(V);
const P = V.map((v) => R.pcaProject(M, v));
const varOf = (k) => P.reduce((a, p) => a + p[k] * p[k], 0);
assert.ok(varOf(0) >= varOf(1) * 0.999, "first axis has most spread");
assert.ok(Math.abs(R.dot(M.comps[0], M.comps[1])) < 1e-6, "axes orthogonal");
const hits = [{ index: 0, score: 0.51, text: R.NOTES[0].text }, { index: 2, score: 0.34, text: R.NOTES[2].text }];
const a = R.robotAnswer("biggest beast in the sea", hits);
assert.deepStrictEqual(a.cites, [0]);
assert.ok(/\[1\]/.test(a.text) && !/\[2\]/.test(a.text));
assert.deepStrictEqual(R.robotAnswer("pizza", [{ index: 1, score: 0.1, text: "x" }]).cites, []);
assert.ok(R.buildPrompt("q?", hits).includes("[2] " + R.NOTES[2].text));

// ---- live-sketch ----
assert.strictEqual(S.promptFor("cat"), "a simple black and white drawing of a cat");
assert.strictEqual(S.promptFor("apple"), "a simple black and white drawing of an apple");
assert.strictEqual(S.promptFor("ice cream", "a photo of a {}"), "a photo of an ice cream");
assert.strictEqual(S.promptFor("umbrella", "{}"), "umbrella");
assert.strictEqual(new Set(S.WORDS).size, S.WORDS.length);
const recent = S.WORDS.slice(0, -1);
for (let i = 0; i < 20; i++) assert.strictEqual(S.pickWord(S.WORDS, recent), S.WORDS[S.WORDS.length - 1]);
assert.ok(S.WORDS.includes(S.pickWord(S.WORDS, S.WORDS)));
assert.strictEqual(S.pickWord(["a", "b"], [], () => 0.9999999), "b");
const rk = S.rank(S.WORDS.map((w, i) => (i === 4 ? 0.3 : 0.22 + i * 0.001)), S.WORDS);
assert.strictEqual(rk[0].word, S.WORDS[4]);
assert.ok(Math.abs(rk.reduce((t, r) => t + r.prob, 0) - 1) < 1e-9);
assert.strictEqual(S.rankOf(rk, S.WORDS[4]), 0);
assert.ok(S.isWin(0, "hard") && !S.isWin(1, "hard") && S.isWin(2, "easy") && !S.isWin(3, "easy") && !S.isWin(-1, "easy"));
assert.strictEqual(S.roundScore(30, 30, "easy"), 350);
assert.strictEqual(S.roundScore(0, 30, "hard"), 100);
assert.strictEqual(S.roundScore(-5, 30, "easy"), 50);
assert.ok(!S.shouldGuess({ now: 1000, lastRun: 500, busy: false, dirty: true }));
assert.ok(S.shouldGuess({ now: 1200, lastRun: 500, busy: false, dirty: true }));
assert.ok(!S.shouldGuess({ now: 5000, lastRun: 0, busy: true, dirty: true }));
assert.ok(!S.shouldGuess({ now: 5000, lastRun: 0, busy: false, dirty: false }));

console.log("live core checks passed");
