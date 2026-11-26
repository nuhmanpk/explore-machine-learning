// Tests for the Fine-tuning lessons' pure logic (tune-*). Run: node tools/check-tune.js
// Asserts the teaching effects actually happen. Exits non-zero on failure.
const assert = require("assert");
const path = require("path");
const J = (f) => require(path.join(__dirname, "../demos/js", f));
const N = J("tune-net.js"), T = J("tune-transfer-core.js"), L = J("tune-lora-core.js"), F = J("tune-forget-core.js"), D = J("tune-distill-core.js");
let fails = 0;
function test(name, fn) { const t = Date.now(); try { fn(); console.log("ok  ", name, `(${Date.now() - t} ms)`); } catch (e) { fails++; console.log("FAIL", name, "\n   ", e.message); } }

test("tune-net: gradient check", () => {
  const net = N.mlp([3, 5, 4], 3), X = Float64Array.from([0.2, -0.4, 0.9, -0.3, 0.1, 0.5]), y = [1, 3];
  const loss = () => N.ceGrad(N.forward(net, X, 2).pop(), y, 2, 4).loss;
  const acts = N.forward(net, X, 2), g = N.backward(net, acts, N.ceGrad(acts[2], y, 2, 4).dZ, 2);
  for (const [l, i] of [[0, 2], [0, 7], [1, 5]]) {
    const w = net.W[l], o = w[i], h = 1e-5; w[i] = o + h; const a = loss(); w[i] = o - h; const b = loss(); w[i] = o;
    assert.ok(Math.abs((a - b) / (2 * h) - g.gW[l][i]) < 1e-6, "grad mismatch");
  }
  const Z = Float64Array.from([1, 2, 0.5, 0.1, 0.2, 3]), t = Float64Array.from([0.3, 1, -1, 2, 0, 1]);
  const dl = (z) => N.distillGrad(z, t, [0, 2], 2, 3, 3, 0.7).loss, dg = N.distillGrad(Z, t, [0, 2], 2, 3, 3, 0.7).dZ;
  for (let i = 0; i < 6; i++) { const z1 = Float64Array.from(Z), z2 = Float64Array.from(Z); z1[i] += 1e-5; z2[i] -= 1e-5; assert.ok(Math.abs((dl(z1) - dl(z2)) / 2e-5 - dg[i]) < 1e-6, "distill grad"); }
});

test("tune-transfer: pretrained learners beat scratch at small N, gap shrinks", () => {
  const p = T.pretrain(1);
  assert.ok(p.acc > 0.85, "pretraining reaches >85% on source: " + p.acc);
  const s5 = T.sweepPoint(p.net, 5, 150, [1, 2]), s50 = T.sweepPoint(p.net, 50, 150, [1, 2]);
  assert.ok(s5[2] > s5[0] + 0.1, "fine-tune beats scratch at N=5: " + s5);
  assert.ok(s5[1] > s5[0] + 0.1, "probe beats scratch at N=5: " + s5);
  assert.ok(s50[2] - s50[0] < s5[2] - s5[0], "advantage shrinks with N");
  const r = T.makeRace(p.net, 8, 1), before = Array.from(r.learners[1].net.W[0].slice(0, 20));
  T.stepRace(r, 5); assert.deepStrictEqual(Array.from(r.learners[1].net.W[0].slice(0, 20)), before, "probe body frozen");
});

test("tune-lora: rank bound, rank sweep, merge", () => {
  const w = L.makeWorld(1), job = w.jobs.B;
  for (const r of [1, 2, 4]) { const ad = L.makeAdapter(32, r); L.train(ad, w, job, 80); assert.ok(L.numericRank(L.singularValues(L.delta(ad), 32)) <= r, "rank(BA) <= r"); }
  const ad0 = L.makeAdapter(32, 4); assert.strictEqual(L.score(w, job, L.delta(ad0)), 0, "B=0 init means no change");
  const sw = L.sweep(w, job, [1, 3, 32], 250);
  assert.ok(sw[0] < sw[1] && sw[1] > 0.9, "rank 3 learns >90% and beats rank 1: " + sw);
  assert.ok(sw[2] - sw[1] < 0.08, "diminishing returns past true rank");
  const ad = L.makeAdapter(32, 3); L.train(ad, w, job, 250);
  const merged = L.addScaled(L.merge(w, ad), w.W0, -1);
  assert.ok(Math.abs(L.score(w, job, merged) - L.score(w, job, L.delta(ad))) < 1e-9, "merge keeps score");
  assert.ok(L.score(w, w.jobs.C, L.delta(ad)) < 0.2, "adapter B does not solve job C");
  assert.strictEqual(L.trainable(ad), 192);
});

test("tune-forget: forgetting happens; replay and EWC reduce it", () => {
  let plain = 0, rep = 0, ewc = 0, bB = 0;
  for (const s of [1, 2, 3]) {
    const a = F.run({}, s), b = F.run({ replay: 0.25 }, s), c = F.run({ ewc: 100 }, s);
    assert.ok(a.before.A > 0.9, "learned A first");
    plain += a.after.A / 3; rep += b.after.A / 3; ewc += c.after.A / 3; bB += b.after.B / 3;
  }
  assert.ok(plain < 0.5, "A collapses without help: " + plain);
  assert.ok(rep > 0.85 && bB > 0.9, "replay keeps A and learns B: " + rep + " " + bB);
  assert.ok(ewc > plain + 0.3, "EWC reduces the drop: " + ewc);
});

test("tune-distill: soft-target student >= hard-label student on average", () => {
  let h = 0, s = 0; const seeds = [1, 2, 3];
  for (const k of seeds) { const r = D.compare(k, 4, 0.9, 1200); assert.ok(r.teacher > 0.9, "teacher good"); h += r.hard / seeds.length; s += r.soft / seeds.length; }
  assert.ok(s >= h + 0.05, `distilled ${s} vs hard ${h}`);
  const t = D.trainTeacher(D.makeData(1), 1), p1 = D.softTargets(t, 0.1, 0.1, 1), p10 = D.softTargets(t, 0.1, 0.1, 10);
  assert.ok(Math.max(...p10) < Math.max(...p1), "higher T is softer");
  assert.ok(N.opsCount(N.mlp(D.STUDENT, 1)) * 10 < N.opsCount(t), "student much cheaper");
});

if (fails) { console.log(`\n${fails} test(s) failed`); process.exit(1); }
console.log("\nall tune checks passed");
