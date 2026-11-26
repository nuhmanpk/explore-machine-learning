// Smoke test for the pure logic of the Live AI Lab camera lessons live-scavenger and live-depth.
// Run: node tools/check-live-vision.js
const assert = require("assert");
const path = require("path");
const S = require(path.join(__dirname, "../demos/js/live-scavenger-core.js"));
const D = require(path.join(__dirname, "../demos/js/live-depth-core.js"));
const LV = require(path.join(__dirname, "../demos/js/live-vision-shared.js"));

// ---- live-scavenger ----
let seed = 3;
const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const t5 = S.pickTargets(5, rng);
assert.strictEqual(t5.length, 5);
assert.strictEqual(new Set(t5).size, 5, "targets are distinct");
assert.ok(!t5.includes("person"), "person only on request");
for (let i = 0; i < 200; i++) assert.ok(!S.pickTargets(5, rng).includes("person"));
assert.ok(t5.every((l) => S.BY_LABEL[l]), "targets come from the pool");

// COCO labels used by YOLOS/DETR: every pool label must be one the detector can output.
const COCO = ["person","bicycle","car","motorcycle","airplane","bus","train","truck","boat","traffic light","fire hydrant","stop sign","parking meter","bench","bird","cat","dog","horse","sheep","cow","elephant","bear","zebra","giraffe","backpack","umbrella","handbag","tie","suitcase","frisbee","skis","snowboard","sports ball","kite","baseball bat","baseball glove","skateboard","surfboard","tennis racket","bottle","wine glass","cup","fork","knife","spoon","bowl","banana","apple","sandwich","orange","broccoli","carrot","hot dog","pizza","donut","cake","chair","couch","potted plant","bed","dining table","toilet","tv","laptop","mouse","remote","keyboard","cell phone","microwave","oven","toaster","sink","refrigerator","book","clock","vase","scissors","teddy bear","hair drier","toothbrush"];
for (const p of S.POOL) assert.ok(COCO.includes(p.label), "not a COCO label: " + p.label);

let r = S.newRound(["cup", "book", "spoon"], { need: 3, duration: 90000, start: 1000 });
const det = (label, score) => ({ label, score, box: { xmin: 0.1, ymin: 0.1, xmax: 0.5, ymax: 0.5 } });
// two good frames then a miss resets the streak
S.update(r, [det("cup", 0.9)], 0.6, 2000);
S.update(r, [det("cup", 0.9), det("cup", 0.3)], 0.6, 2100);
assert.strictEqual(r.targets[0].streak, 2);
S.update(r, [det("cup", 0.5)], 0.6, 2200);
assert.strictEqual(r.targets[0].streak, 0, "below threshold resets");
// three in a row ticks it
let out;
for (let i = 0; i < 3; i++) out = S.update(r, [det("cup", 0.8), det("chair", 0.99)], 0.6, 3000 + i * 100);
assert.strictEqual(out.found.length, 1);
assert.strictEqual(out.found[0].label, "cup");
assert.strictEqual(r.score, 100);
assert.strictEqual(r.combo, 1);
// found items don't score twice
for (let i = 0; i < 5; i++) S.update(r, [det("cup", 0.99)], 0.6, 3500 + i * 100);
assert.strictEqual(r.score, 100);
// a photo (weight = need) ticks immediately; within 12 s -> combo ×2
out = S.update(r, [det("book", 0.7)], 0.6, 8000, 3);
assert.strictEqual(out.found[0].combo, 2);
assert.strictEqual(r.score, 100 + 100 + 50);
assert.ok(!S.isOver(r, 8000));
// pause freezes the clock
S.pause(r, 10000);
assert.strictEqual(S.timeLeft(r, 50000), 90000 - 9000);
assert.strictEqual(S.update(r, [det("spoon", 0.99)], 0.6, 50000, 3).found.length, 0, "no scoring while paused");
S.resume(r, 50000);
assert.strictEqual(S.timeLeft(r, 51000), 90000 - 10000);
// last item after the combo window -> combo resets, round clears with time bonus
out = S.update(r, [det("spoon", 0.95)], 0.6, 70000, 3);
assert.strictEqual(out.found[0].combo, 1);
assert.ok(r.over && r.cleared);
const left = Math.round(S.timeLeft(r, 70000) / 1000);
assert.strictEqual(r.clearBonus, left * 10);
assert.strictEqual(r.score, 250 + 200 + left * 10);
assert.strictEqual(S.stars(r), 3);
// time runs out
r = S.newRound(["cup", "book"], { need: 1, duration: 1000, start: 0 });
S.update(r, [det("cup", 0.9)], 0.6, 500);
assert.ok(S.isOver(r, 1001));
S.finish(r, 1001);
assert.ok(r.over && !r.cleared && r.clearBonus === 0 && S.stars(r) === 1);
assert.strictEqual(S.update(r, [det("book", 0.9)], 0.6, 1100).found.length, 0, "no scoring after the end");
// split + comboLeft
const sp = S.split([det("a", 0.7), det("b", 0.4)], 0.6);
assert.deepStrictEqual([sp.sure.length, sp.unsure.length], [1, 1]);
r = S.newRound(["cup"], { need: 1, start: 0 });
assert.strictEqual(S.comboLeft(r, 0), 0);

// ---- meter ----
const m = LV.Meter(0.5);
m.tick(100, 1000); m.tick(200, 1100); m.tick(200, 1200);
assert.ok(Math.abs(m.fps - 10) < 1e-9, "fps from timestamps");
assert.ok(m.ms > 100 && m.ms < 200);

// ---- live-depth ----
const lut = D.buildLUT(D.MAPS.rainbow);
assert.strictEqual(lut.length, 768);
assert.deepStrictEqual([...lut.slice(0, 3)], D.hex("#30123b"), "far end colour");
assert.deepStrictEqual([...lut.slice(765)], D.hex("#d93806"), "near end colour");
const grey = D.buildLUT(D.MAPS.grey);
assert.deepStrictEqual([grey[128 * 3], grey[128 * 3 + 1]], [128, 128]);
const depth = new Uint8Array([0, 128, 255, 300 & 255]);
const rgba = D.colorize(Float32Array.from([0, 128, 255, 400]), grey, new Uint8ClampedArray(16));
assert.deepStrictEqual([rgba[0], rgba[4], rgba[8], rgba[12], rgba[15]], [0, 128, 255, 255, 255], "colorize clamps");
// smoothing
let sm = D.smooth(null, depth, 0.5);
assert.deepStrictEqual([...sm], [...depth]);
sm = D.smooth(sm, new Uint8Array([100, 128, 255, 44]), 0.5);
assert.strictEqual(sm[0], 50);
// soft mask + cut-out
assert.strictEqual(D.maskAt(100, 140, 20), 0);
assert.strictEqual(D.maskAt(200, 140, 20), 1);
assert.strictEqual(D.maskAt(140, 140, 20), 0.5);
assert.strictEqual(D.maskAt(140, 140, 0), 1);
const W = 4, H = 2, N = W * H;
const cam = new Uint8ClampedArray(N * 4).fill(200);
const bg = new Uint8ClampedArray(N * 4).fill(0);
const dm = Float32Array.from([255, 255, 0, 0, 0, 0, 0, 140]);
const outp = new Uint8ClampedArray(N * 4);
const kept = D.cutout(cam, dm, 140, 20, bg, outp);
assert.ok(Math.abs(kept - 2.5 / 8) < 1e-9, "kept share");
assert.deepStrictEqual([outp[0], outp[8], outp[28]], [200, 0, 100]);
// fog: near stays, far goes to fog colour
D.fog(cam, Float32Array.from([255, 0, 0, 0, 0, 0, 0, 0]), 1, [10, 20, 30], outp);
assert.deepStrictEqual([outp[0], outp[4], outp[5], outp[6]], [200, 10, 20, 30]);
// backdrops
for (const k of ["stars", "beach", "checker"]) {
  const b = D.backdrop(32, 24, k);
  assert.strictEqual(b.length, 32 * 24 * 4);
  for (let i = 3; i < b.length; i += 4) assert.strictEqual(b[i], 255);
}
// probe + words
const big = new Float32Array(10 * 10).fill(20);
for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) big[y * 10 + x] = 240;
assert.strictEqual(D.sampleAt(big, 10, 10, 1, 1, 1), 240);
assert.strictEqual(D.sampleAt(big, 10, 10, 0, 0, 1), 240, "clamped at the edge");
assert.strictEqual(D.describe(240).word, "super close");
assert.strictEqual(D.describe(20).word, "far, far away");
assert.strictEqual(D.describe(255).score, 100);
// bands + "hand in front of face" heuristic
const mk = (near, gap, mid, far) => {
  const a = [];
  [[near, 240], [gap, 180], [mid, 110], [far, 20]].forEach(([n, v]) => { for (let i = 0; i < n; i++) a.push(v); });
  return Float32Array.from(a);
};
const hand = D.bands(mk(10, 2, 50, 38));
assert.ok(Math.abs(hand.near - 0.1) < 1e-9 && Math.abs(hand.mid - 0.5) < 1e-9);
assert.ok(D.layered(hand), "hand + gap + body");
assert.ok(!D.layered(D.bands(mk(10, 30, 40, 20))), "smooth face: gap band full");
assert.ok(!D.layered(D.bands(mk(60, 0, 20, 20))), "too much near");
assert.ok(!D.layered(D.bands(mk(0, 0, 50, 50))), "nothing near");
const hist = D.histogram(Float32Array.from([0, 255, 128, 129]), 4);
assert.deepStrictEqual(hist, [0.25, 0, 0.5, 0.25]);
assert.ok(D.cssGradient(D.MAPS.grey).startsWith("linear-gradient(to right, #000000 0%"));

console.log("live-scavenger + live-depth core: all checks passed");
