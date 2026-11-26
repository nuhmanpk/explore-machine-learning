// Smoke test for the pure logic of the MLOps lessons ops-drift (Shifting Sands) and ops-abtest (Fair Race).
// Run: node tools/check-mlops-a.js   (exits non-zero on failure)
const assert = require("assert");
const path = require("path");
const D = require(path.join(__dirname, "../demos/js/ops-drift-core.js"));
const A = require(path.join(__dirname, "../demos/js/ops-abtest-core.js"));
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, want ${b} ± ${tol}`);

// ================= ops-drift =================
// RNG is deterministic.
{ const r1 = D.rng(9), r2 = D.rng(9); for (let i = 0; i < 5; i++) assert.strictEqual(r1(), r2()); }
// PSI: same distribution ~ 0, shifted distribution large.
{
  const r = D.rng(1), g = () => D.gauss(r);
  const ref = Array.from({ length: 5000 }, () => 26 + 3.5 * g()), same = Array.from({ length: 5000 }, () => 26 + 3.5 * g());
  const hot = Array.from({ length: 5000 }, () => 36 + 3 * g()), slight = Array.from({ length: 5000 }, () => 26.5 + 3.5 * g());
  assert.ok(D.psi(ref, ref) < 1e-9, "PSI of identical samples is 0");
  assert.ok(D.psi(ref, same) < 0.02, "PSI same distribution ~0: " + D.psi(ref, same));
  assert.ok(D.psi(ref, hot) > 1, "PSI big under shift: " + D.psi(ref, hot));
  const ps = D.psi(ref, slight); assert.ok(ps > 0.005 && ps < 0.1, "small shift gives small PSI: " + ps);
  // binned PSI is symmetric in its terms and non-negative
  assert.ok(D.psiShares([0.5, 0.5], [0.2, 0.8]) > 0 && Math.abs(D.psiShares([0.5, 0.5], [0.2, 0.8]) - D.psiShares([0.2, 0.8], [0.5, 0.5])) < 1e-12);
  // KS
  assert.strictEqual(D.ks([1, 2, 3], [1, 2, 3]), 0);
  assert.strictEqual(D.ks([1, 2, 3], [10, 11, 12]), 1);
  near(D.ks([1, 2, 3, 4], [3, 4, 5, 6]), 0.5, 1e-12, "KS hand example");
  assert.ok(D.ks(ref, same) < D.ksCritical(5000, 5000), "KS same distribution below critical");
  assert.ok(D.ks(ref, hot) > 0.8, "KS large under shift");
  near(D.ksCritical(400, 200, 0.05), 1.358 * Math.sqrt(600 / 80000), 2e-3, "KS critical value");
  // quantile edges give ~equal reference shares
  const sh = D.binShares(ref, D.quantileEdges(ref, 10)); sh.forEach((v) => near(v, 0.1, 0.005, "quantile bins equal"));
}
// Logistic regression learns the summer rule.
{
  const tr = D.summerData(11, 600), te = D.summerData(12, 2000), w = D.fitLogit(tr);
  const acc = te.filter((s) => D.predict(w, s) === s.y).length / te.length;
  assert.ok(acc > 0.8, "summer model accuracy " + acc);
  assert.ok(w[0] > 0 && w[2] < 0, "warmer helps, rain hurts");
  const b = D.boundary(w); assert.ok(b > 17 && b < 25, "boundary near 22°C: " + b);
}
// Drift scenarios: covariate shift (heat) hurts and is detected; cold is detected but harmless; concept (price) hurts undetected;
// retraining restores accuracy.
{
  const run = (scen, seed) => {
    const S = D.createSim(seed, { delay: 0 });
    for (let i = 0; i < 400; i++) S.step();
    const before = S.rolling().acc, st0 = S.stats();
    S.setDrift(scen, "sudden"); for (let i = 0; i < 400; i++) S.step();
    const after = S.rolling().acc, st = S.stats();
    assert.ok(S.retrain(), "retrain works");
    for (let i = 0; i < 400; i++) S.step();
    return { before, after, st0, st, fixed: S.rolling().acc, S };
  };
  let lowNull = 0;
  for (let seed = 1; seed <= 5; seed++) {
    const h = run("heat", seed), c = run("cold", seed), p = run("price", seed);
    if (h.st0.level === 0) lowNull++;
    assert.ok(h.before > 0.75, "summer acc " + h.before);
    assert.ok(h.after < 0.55, "heat wave hurts " + h.after);
    assert.strictEqual(h.st.level, 2, "heat wave triggers alarm");
    assert.ok(h.st.feats.temp > 0.25 && h.st.ks > h.st.ksCrit, "heat PSI/KS big");
    assert.ok(h.fixed > 0.75, "retraining restores accuracy after heat wave: " + h.fixed);
    assert.ok(c.after > 0.9 && c.st.level === 2, "cold snap: alarm but harmless");
    assert.ok(p.after < 0.55, "price change hurts " + p.after);
    assert.ok(p.st.maxPsi < 0.25 && p.st.level < 2, "price change is invisible to PSI");
    assert.ok(p.fixed > 0.7 && p.fixed > p.after + 0.2, "retraining restores accuracy after concept drift: " + p.fixed);
  }
  assert.ok(lowNull >= 4, "no alarm before drift");
  // Gradual drift ramps parameters
  const env = D.makeEnv(1); env.set("heat", 100, 300);
  near(env.params(100).mu, 26, 1e-9, "ramp start"); near(env.params(250).mu, (26 + 36.5) / 2, 1e-9, "ramp middle"); near(env.params(400).mu, 36.5, 1e-9, "ramp end");
  // Label delay: rolling accuracy uses only labelled rows
  const S = D.createSim(2, { delay: 150 }); for (let i = 0; i < 300; i++) S.step();
  assert.strictEqual(S.nLabelled(), 150); assert.strictEqual(S.rolling().n, 150);
  // Retrain refuses without enough labels
  const S2 = D.createSim(2, { delay: 400 }); for (let i = 0; i < 420; i++) S2.step(); assert.strictEqual(S2.retrain(), false);
  // Score: retrains cost points; auto-retrain on accuracy beats never retraining under heat wave
  let gain = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const Z = D.createSim(seed, { auto: "acc", autoThr: 0.75, delay: 50 }); for (let i = 0; i < 300; i++) Z.step(); Z.setDrift("heat", "gradual"); while (!Z.done()) Z.step();
    assert.strictEqual(Z.score(), Math.round(100 * Z.accuracy() - 2 * Z.retrains.length));
    gain += Z.score() - Z.shadowScore();
  }
  assert.ok(gain / 6 > 10, "auto-retrain beats never-retrain under heat wave by >10: " + gain / 6);
  // Determinism
  const a = D.createSim(4), b = D.createSim(4); for (let i = 0; i < 500; i++) { a.step(); b.step(); }
  assert.strictEqual(a.correct, b.correct);
}

// ================= ops-abtest =================
near(A.normCdf(0), 0.5, 1e-12, "Phi(0)");
near(A.normCdf(1.959963984540054), 0.975, 1e-9, "Phi(1.96)");
near(A.normCdf(-3), 0.0013498980316301, 1e-12, "Phi(-3)");
near(A.normCdf(4), 0.9999683287581669, 1e-12, "Phi(4)");
near(A.normCdf(-6), 9.865876450377e-10, 1e-15, "Phi(-6)");
for (const p of [0.001, 0.025, 0.2, 0.5, 0.8, 0.975, 0.999]) near(A.normCdf(A.normInv(p)), p, 1e-8, "normInv round trip " + p);
// z-test hand example: pooled 0.11, z = 0.02 / sqrt(0.11·0.89·(2/1000)) = 1.4293, two-sided p = 0.1529
{ const t = A.zTest(100, 1000, 120, 1000); near(t.z, 0.02 / Math.sqrt(0.11 * 0.89 * 0.002), 1e-9, "z"); near(t.p, 0.1529, 1e-3, "p"); }
assert.strictEqual(A.zTest(0, 0, 0, 0).p, 1);
assert.strictEqual(A.zTest(0, 10, 0, 10).p, 1);
// Wilson CI: statsmodels proportion_confint(10, 100, method="wilson") -> (0.05523, 0.17437)
{ const c = A.wilson(10, 100); near(c.lo, 0.05523, 1e-4, "wilson lo"); near(c.hi, 0.17437, 1e-4, "wilson hi"); const z = A.wilson(0, 20); assert.ok(z.lo === 0 && z.hi > 0.1); }
// Sample size: 10% -> 12%, alpha 5%, power 80%: about 3841 per group (classic formula)
{ const n = A.sampleSize(0.1, 0.12); assert.ok(n >= 3830 && n <= 3850, "sample size " + n); assert.ok(A.sampleSize(0.1, 0.11) > 3.5 * n, "halving effect ~4x n"); assert.strictEqual(A.sampleSize(0.1, 0.1), Infinity); }
// Beta sampler mean
{ const r = A.rng(3); let s = 0; for (let i = 0; i < 20000; i++) s += A.betaSample(r, 3, 7); near(s / 20000, 0.3, 0.01, "beta mean"); }
// A/A p-values are ~uniform: about 5% below 0.05, about half below 0.5
{
  const r = A.rng(5), ps = [];
  for (let i = 0; i < 2000; i++) { let xa = 0, xb = 0; for (let k = 0; k < 500; k++) { if (r() < 0.2) xa++; if (r() < 0.2) xb++; } ps.push(A.zTest(xa, 500, xb, 500).p); }
  const f = (c) => ps.filter((p) => p < c).length / ps.length;
  near(f(0.05), 0.05, 0.02, "A/A P(p<0.05)"); near(f(0.5), 0.5, 0.05, "A/A P(p<0.5)"); near(f(0.2), 0.2, 0.04, "A/A P(p<0.2)");
}
// Peeking: stopping at first p<0.05 gives FPR well above 10%; fixed horizon ~5%
{
  const st = A.peekingStudy(7, { tests: 600 });
  assert.ok(st.peekFPR > 0.1, "peeking FPR " + st.peekFPR);
  near(st.fixedFPR, 0.05, 0.03, "fixed-horizon FPR");
  assert.ok(st.res.every((x) => !x.fixedSig || x.peekSig), "every fixed-horizon win is also a peeking win");
  const st200 = A.peekingStudy(1, { tests: 200 }); assert.ok(st200.peekFPR > 0.1 && st200.fixedFPR < 0.1, "default 200-test study: " + st200.peekFPR + " " + st200.fixedFPR);
}
// Race: common random numbers, Thompson shifts traffic to the better arm and has lower regret
{
  let better = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const R = A.createRace(seed, { pa: 0.08, pb: 0.14, split: 0.5 });
    for (let i = 0; i < 3000; i++) R.step();
    const f = R.summary(R.fixed), b = R.summary(R.bandit);
    assert.strictEqual(f.n[0] + f.n[1], 3000); assert.strictEqual(b.n[0] + b.n[1], 3000);
    near(f.shareB, 0.5, 0.05, "fixed split share");
    assert.ok(b.shareB > 0.7, "bandit moves traffic to B: " + b.shareB);
    if (b.regret < f.regret) better++;
    near(f.regret, 3000 * 0.5 * 0.06, 3000 * 0.06 * 0.05, "fixed regret ~ n/2 * gap");
  }
  assert.strictEqual(better, 8, "bandit regret lower in every seed");
  const R1 = A.createRace(3), R2 = A.createRace(3); for (let i = 0; i < 300; i++) { R1.step(); R2.step(); }
  assert.deepStrictEqual(R1.fixed.x, R2.fixed.x, "race deterministic");
}

console.log("check-mlops-a: all ops-drift and ops-abtest checks passed");
