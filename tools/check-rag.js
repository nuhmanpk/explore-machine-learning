// Smoke test for the pure logic of the RAG chapter: rag-chunk, rag-ground, rag-rerank.
// Run: node tools/check-rag.js   (exits non-zero on failure)
const assert = require("assert");
const path = require("path");
const C = require(path.join(__dirname, "../demos/js/rag-chunk-core.js"));
const G = require(path.join(__dirname, "../demos/js/rag-ground-core.js"));
const K = require(path.join(__dirname, "../demos/js/rag-rerank-core.js"));

try {
  // ---- rag-chunk ----
  assert.ok(C.WORDS.length > 1100 && C.WORDS.length < 1700, "book length");
  assert.strictEqual(C.QUESTIONS.length, 12);
  C.SPANS.forEach((s, i) => assert.ok(s && s[1] > s[0], "answer span found for question " + i));
  assert.deepStrictEqual(C.makeChunks(10, 4, 0).map((c) => [c.start, c.end]), [[0, 4], [4, 8], [8, 10]]);
  assert.deepStrictEqual(C.makeChunks(10, 4, 2).map((c) => [c.start, c.end]), [[0, 4], [2, 6], [4, 8], [6, 10]]);
  assert.deepStrictEqual(C.makeChunks(5, 9, 99).map((c) => [c.start, c.end]), [[0, 5]], "overlap clamped, one chunk");
  const v = C.wordVec("owl");
  assert.strictEqual(v.length, C.DIM); assert.ok(v.every((x) => x === 1 || x === -1));
  assert.deepStrictEqual(Array.from(C.wordVec("owl")), Array.from(v), "fingerprint is deterministic");
  assert.strictEqual(C.status({ start: 0, end: 10, read: 10 }, [2, 5]), "hit");
  assert.strictEqual(C.status({ start: 0, end: 10, read: 4 }, [2, 5]), "buried");
  assert.strictEqual(C.status({ start: 3, end: 10, read: 10 }, [2, 5]), "split");
  assert.strictEqual(C.status({ start: 6, end: 10, read: 10 }, [2, 5]), "miss");
  const tiny = C.evaluate(10, 0), mid = C.evaluate(60, 15), huge = C.evaluate(300, 0);
  assert.ok(tiny.counts.split >= 5, "tiny chunks split answers");
  assert.ok(mid.r1 >= 0.6, "mid size works: " + mid.r1);
  assert.ok(mid.r1 > huge.r1 && mid.r1 > tiny.r1, "interior optimum");
  assert.ok(huge.counts.buried > 0, "huge chunks bury answers");
  assert.ok(C.evaluate(20, 8).counts.split <= C.evaluate(20, 0).counts.split, "overlap does not add splits");
  assert.ok(C.evaluate(40, 10).r3 >= C.evaluate(40, 0).r3, "overlap helps @3 at size 40");
  const sw = C.sweep([10, 60, 300], 0);
  assert.strictEqual(sw.length, 3); sw.forEach((p) => assert.ok(p.r3 >= p.r1));

  // ---- rag-ground ----
  assert.ok(G.generate(G.MODEL, "The ferry leaves at", 1).startsWith("The ferry leaves at "));
  assert.strictEqual(G.generate(G.MODEL, "The flag shows", 5), G.generate(G.MODEL, "The flag shows", 5), "seeded");
  const ex = G.runExam({});
  assert.strictEqual(ex.open.right, 12, "open book aces the exam");
  assert.strictEqual(ex.open.hallucinations, 0);
  assert.strictEqual(ex.open.grounded, 1);
  assert.ok(ex.closed.right <= 1 && ex.closed.hallucinations >= 10, "closed book hallucinates");
  const idk = G.ask("Who is the mayor of the island?", { mode: "open" });
  assert.ok(idk.answer.idk, "abstains on unknown");
  assert.ok(G.ask("Who is the mayor of the island?", { mode: "open", threshold: 0.05 }).answer.idk === false, "low threshold answers anyway");
  const pz = G.ask("What colour is the lighthouse?", { mode: "open", poisoned: true });
  assert.ok(pz.ranked[0].poison, "poison retrieved first");
  assert.strictEqual(pz.score.bad, 0, "poisoned answer still passes the attribution check");
  assert.strictEqual(G.grade(G.QUESTIONS[0], pz.answer), "wrong", "but it is wrong");
  const ch = G.ask("What colour is the lighthouse?", { mode: "open", chatty: true, seed: 1 });
  assert.ok(ch.score.bad >= 1, "own words get flagged");
  assert.ok(/\[1\]/.test(G.ask("How high is Bramble Top?").answer.text), "citations");
  assert.ok(G.buildPrompt("q?", [{ text: "note A" }]).includes("[1] note A"));
  assert.strictEqual(G.factCheck({ text: "The race was won by a snail called Speedy.", idk: false }, G.NOTES)[0].kind, "bad", "made-up name is caught");

  // ---- rag-rerank ----
  assert.strictEqual(K.PASSAGES.length, 60);
  assert.strictEqual(K.TESTS.length, 10);
  K.TESTS.forEach((t) => t.rel.forEach((r) => assert.ok(r >= 0 && r < 60)));
  assert.deepStrictEqual(K.cosineTopK([1, 0], [[0, 1], [1, 0], [0.6, 0.8]], 2).map((x) => x.id), [1, 2]);
  assert.deepStrictEqual(K.rerank([5, 6, 7], [0.1, 2, 0.1]).map((x) => x.id), [6, 5, 7]);
  assert.deepStrictEqual(K.moves([5, 6, 7], [6, 5, 7]), [{ id: 6, from: 1, to: 0 }, { id: 5, from: 0, to: 1 }, { id: 7, from: 2, to: 2 }]);
  assert.strictEqual(K.rr([3, 1, 2], [2]), 1 / 3);
  assert.strictEqual(K.rr([3, 1], [9]), 0);
  assert.strictEqual(K.mrr([[1, 2], [2, 1]], [[1], [1]]), 0.75);
  assert.ok(Math.abs(K.precisionAt([1, 2, 3, 4], [2, 3], 3) - 2 / 3) < 1e-12);
  assert.strictEqual(K.hitAt([4, 1], [1], 1), 0);
  assert.ok(Math.abs(K.sigmoid(0) - 0.5) < 1e-12);
  assert.deepStrictEqual(K.flipDeltas({ a: 100, b: 50 }, { a: 20, c: 5 }), { a: 80 });
} catch (err) {
  console.error("check-rag FAILED:", err.message);
  process.exit(1);
}
console.log("check-rag: all good");
