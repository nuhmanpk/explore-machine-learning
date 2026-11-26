#!/usr/bin/env node
// Smoke test for the pure logic of the Live AI Lab lessons "Talk to Text" (live-whisper)
// and "Mood Racer" (live-mood). No browser, no model download.
//   node tools/check-live-whisper-mood.js
const path = require("path");
const assert = require("assert");
const W = require(path.join(__dirname, "../demos/js/live-whisper-core.js"));
const M = require(path.join(__dirname, "../demos/js/live-mood-core.js"));

// ---------- live-whisper: words, alignment, WER ----------
assert.deepStrictEqual(W.normWords("Betty's butter—bitter! 6 snails"), ["bettys", "butter", "bitter", "six", "snails"]);
let r = W.score("She sells sea shells by the sea shore.", " She sells seashells by the seashore.");
assert.strictEqual(r.acc, 100, "split compounds must not count as errors");
r = W.score("a b c", "a b c"); assert.strictEqual(r.acc, 100); assert.strictEqual(r.wer, 0);
r = W.score("a b c d", "a x c"); assert.strictEqual(r.S, 1); assert.strictEqual(r.D, 1); assert.strictEqual(r.acc, 50);
r = W.score("a b", "a b c d e"); assert.strictEqual(r.I, 3); assert.strictEqual(r.acc, 0);
r = W.score("", "hello"); assert.strictEqual(r.wer, 1);
r = W.score("Peter Piper picked a peck of pickled peppers.", " Peter Piper picked a pack of pickled peppers."); // real whisper-tiny.en output
assert.strictEqual(r.acc, 88); assert.strictEqual(r.ops[4].op, "sub");
r = W.score("How much wood would a woodchuck chuck", ["how", "much", "would", "would", "a", "wood", "chuck", "chuck"]);
assert.deepStrictEqual(r.hypStatus, ["ok", "ok", "sub", "ok", "ok", "ok", "ok", "ok"], "per-heard-word status lines up with timestamps");

// ---------- live-whisper: audio helpers ----------
const sr = 48000, x = new Float32Array(sr);
for (let i = 0; i < sr; i++) x[i] = Math.sin((2 * Math.PI * 1000 * i) / sr);
const y = W.resample(x, sr, 16000);
assert.strictEqual(y.length, 16000);
let zc = 0;
for (let i = 1; i < y.length; i++) if ((y[i - 1] < 0) !== (y[i] < 0)) zc++;
assert(Math.abs(zc - 2000) < 10, "1 kHz tone keeps its pitch after resampling");
const hf = new Float32Array(sr);
for (let i = 0; i < sr; i++) hf[i] = Math.sin((2 * Math.PI * 10000 * i) / sr);
assert(W.rms(W.resample(hf, sr, 16000)) < 0.02, "10 kHz (above the new Nyquist) is filtered, not aliased");
const dc = W.resample(new Float32Array(44100).fill(0.5), 44100, 16000);
assert.strictEqual(dc.length, 16000); assert(Math.abs(dc[100] - 0.5) < 1e-6);
assert.deepStrictEqual(Array.from(W.toMono([new Float32Array([1, 0]), new Float32Array([0, 1])])), [0.5, 0.5]);
const s = new Float32Array(32000);
for (let i = 12000; i < 20000; i++) s[i] = 0.3 * Math.sin(i / 5);
const t = W.trimSilence(s, 16000);
assert(t.start >= 7000 && t.start <= 8100 && t.end >= 20000 && t.end <= 24200, "trim keeps speech + padding");
assert.strictEqual(W.trimSilence(new Float32Array(16000)).x.length, 0, "pure silence trims to nothing");
assert.strictEqual(W.peaks(s, 50).length, 50);
const wt = W.wordTimes([{ text: " Peter", timestamp: [0, 0.4] }, { text: " Piper's", timestamp: [0.4, 0.9] }]);
assert.strictEqual(wt[1].norm, "pipers"); assert.strictEqual(wt[1].t0, 0.4);
assert.strictEqual(W.wordTimes([{ text: " ab abcd", timestamp: [0, 3] }])[0].t1, 1, "segment time spread by letters");
assert.strictEqual(W.roundPoints(100, 3), 250);

// ---------- live-mood: scores, occlusion ----------
const p = M.pPositive(new Float32Array([0, 0, -2, 2]), 2, { 0: "NEGATIVE", 1: "POSITIVE" });
assert(Math.abs(p[0] - 0.5) < 1e-9 && p[1] > 0.98);
assert.deepStrictEqual(M.margins(new Float32Array([1, 3, 2, -1]), 2), [2, -3]);
const oc = M.occlusionTexts("I am not happy");
assert.deepStrictEqual(oc.texts, ["am not happy", "I not happy", "I am happy", "I am not"]);
assert.deepStrictEqual(M.occlusionScores(0.1, [0.1, 0.1, 0.9, 0.2]).map((v) => +v.toFixed(2)), [0, 0, -0.8, -0.1]);
assert.strictEqual(M.flipWord(0.1, [0.1, 0.1, 0.9, 0.2]), 2);
assert.strictEqual(M.wordEdit("I am happy", "I am not happy"), 1);
assert.strictEqual(M.wordEdit("I am happy!", "i am sad"), 1);

// ---------- live-mood: race physics ----------
function run(pf) { const R = new M.Race(); let tt = 0; while (!R.done) { R.step(1 / 60, pf(tt), 0); tt += 1 / 60; } return R; }
const happy = run(() => 0.99); assert.strictEqual(happy.winner, "you"); assert(happy.youT > 30 && happy.youT < 40);
assert.strictEqual(run(() => 0.02).winner, "rival");
assert.strictEqual(run(() => 0.5).winner, "rival", "a coin-flip mood is not enough");
assert.strictEqual(run((tt) => (tt < 10 ? null : 0.9)).winner, "you", "a slow start can still win");
const R5 = new M.Race(); assert(Math.abs(R5.needed() - (17.5 - 4) / 26) < 1e-9);
const R6 = new M.Race(); for (let i = 0; i < 600; i++) R6.step(1 / 60, 1, 10);
assert(R6.fuel < 0.5, "no new words for 10 s drains word fuel");

console.log(`live-whisper/live-mood core OK (happy race finished in ${happy.youT.toFixed(1)} s)`);
