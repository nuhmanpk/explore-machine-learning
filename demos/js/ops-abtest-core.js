// Fair Race core: A/B testing statistics and simulations. Pure logic (no DOM).
// Two-proportion z-test, Wilson confidence intervals, sample-size formula, live race (fixed split vs Thompson sampling),
// and the "peeking" experiment (many A/A tests, stopping at the first p < 0.05).
(function (root) {
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function gauss(r) { let u = 0; while (u < 1e-12) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }

  // ---------- normal distribution ----------
  // erf via Abramowitz & Stegun 7.1.26 is only ~1e-7 accurate; use a high-accuracy series/continued fraction instead.
  function normCdf(z) {
    if (z < -38) return 0; if (z > 38) return 1;
    const x = Math.abs(z) / Math.SQRT2;
    let erfc;
    if (x < 2.5) { // Taylor series for erf
      let sum = x, term = x; const x2 = x * x;
      for (let n = 1; n < 200; n++) { term *= -x2 / n; const add = term / (2 * n + 1); sum += add; if (Math.abs(add) < 1e-17) break; }
      erfc = 1 - (2 / Math.sqrt(Math.PI)) * sum;
    } else { // continued fraction for erfc (Lentz)
      let f = x, C = x, D = 0; const tiny = 1e-300;
      for (let n = 1; n < 300; n++) {
        const an = n / 2; D = x + an * D; D = Math.abs(D) < tiny ? tiny : D; C = x + an / C; C = Math.abs(C) < tiny ? tiny : C; D = 1 / D; const del = C * D; f *= del; if (Math.abs(del - 1) < 1e-16) break;
      }
      erfc = Math.exp(-x * x) / (f * Math.sqrt(Math.PI));
    }
    return z >= 0 ? 1 - erfc / 2 : erfc / 2;
  }
  // Inverse normal CDF (Acklam's rational approximation, ~1e-9 relative error).
  function normInv(p) {
    if (p <= 0) return -Infinity; if (p >= 1) return Infinity;
    const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
    const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
    const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
    const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
    const pl = 0.02425;
    if (p < pl) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    if (p > 1 - pl) { const q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    const q = p - 0.5, r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }

  // ---------- tests and intervals ----------
  // Two-proportion z-test with pooled variance. Returns z (B minus A) and the two-sided p-value.
  function zTest(xa, na, xb, nb) {
    if (!na || !nb) return { z: 0, p: 1 };
    const pa = xa / na, pb = xb / nb, pp = (xa + xb) / (na + nb), se = Math.sqrt(pp * (1 - pp) * (1 / na + 1 / nb));
    if (!(se > 0)) return { z: 0, p: 1 };
    const z = (pb - pa) / se;
    return { z, p: 2 * (1 - normCdf(Math.abs(z))) };
  }
  // Wilson score interval: behaves well for small n and rates near 0 (unlike the plain ±1.96·SE).
  function wilson(x, n, level) {
    if (!n) return { lo: 0, hi: 1, p: NaN };
    const z = normInv(1 - (1 - (level || 0.95)) / 2), p = x / n, z2 = z * z, den = 1 + z2 / n;
    const mid = (p + z2 / (2 * n)) / den, half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / den;
    return { lo: Math.max(0, mid - half), hi: Math.min(1, mid + half), p };
  }
  // Users needed PER GROUP to detect p1 -> p2 with a two-sided test at level alpha and the given power.
  function sampleSize(p1, p2, alpha, power) {
    alpha = alpha == null ? 0.05 : alpha; power = power == null ? 0.8 : power;
    const d = Math.abs(p2 - p1); if (!(d > 0)) return Infinity;
    const za = normInv(1 - alpha / 2), zb = normInv(power), pb = (p1 + p2) / 2;
    const n = Math.pow(za * Math.sqrt(2 * pb * (1 - pb)) + zb * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2)), 2) / (d * d);
    return Math.ceil(n);
  }

  // ---------- Beta sampling for Thompson ----------
  function gammaSample(r, k) {
    if (k < 1) return gammaSample(r, k + 1) * Math.pow(r(), 1 / k);
    const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
    for (;;) {
      let x, v; do { x = gauss(r); v = 1 + c * x; } while (v <= 0);
      v = v * v * v; const u = r();
      if (u < 1 - 0.0331 * x * x * x * x) return d * v;
      if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
    }
  }
  function betaSample(r, a, b) { const x = gammaSample(r, a), y = gammaSample(r, b); return x / (x + y); }

  // ---------- the live race ----------
  // Every user carries one random number u: they convert on arm k if u < p_k (common random numbers),
  // so the fixed-split and bandit runners face exactly the same crowd.
  function createRace(seed, o) {
    o = Object.assign({ pa: 0.1, pb: 0.12, split: 0.5 }, o || {});
    const users = rng(seed * 11 + 1), pickF = rng(seed * 11 + 2), pickT = rng(seed * 11 + 3);
    const arm = () => ({ n: [0, 0], x: [0, 0], regret: 0, conv: 0, pHist: [], firstSig: -1 });
    const R = { o, n: 0, fixed: arm(), bandit: arm() };
    const best = () => Math.max(o.pa, o.pb), pOf = (k) => (k ? o.pb : o.pa);
    function apply(S, k, u) {
      S.n[k]++; const c = u < pOf(k) ? 1 : 0; S.x[k] += c; S.conv += c; S.regret += best() - pOf(k);
      return c;
    }
    R.step = () => {
      const u = users();
      const kf = pickF() < o.split ? 1 : 0;
      const cf = apply(R.fixed, kf, u);
      const sa = betaSample(pickT, 1 + R.bandit.x[0], 1 + R.bandit.n[0] - R.bandit.x[0]);
      const sb = betaSample(pickT, 1 + R.bandit.x[1], 1 + R.bandit.n[1] - R.bandit.x[1]);
      const kb = sb > sa ? 1 : 0;
      const cb = apply(R.bandit, kb, u);
      R.n++;
      for (const S of [R.fixed, R.bandit]) {
        const t = zTest(S.x[0], S.n[0], S.x[1], S.n[1]);
        S.p = t.p; S.z = t.z;
        if (R.n % 5 === 0) S.pHist.push(t.p);
        if (t.p < 0.05 && S.firstSig < 0 && S.n[0] >= 20 && S.n[1] >= 20) S.firstSig = R.n;
      }
      return { u, kf, cf, kb, cb };
    };
    R.summary = (S) => ({
      n: S.n.slice(), x: S.x.slice(),
      ci: [wilson(S.x[0], S.n[0]), wilson(S.x[1], S.n[1])],
      p: zTest(S.x[0], S.n[0], S.x[1], S.n[1]).p, regret: S.regret, conv: S.conv,
      shareB: (S.n[0] + S.n[1]) ? S.n[1] / (S.n[0] + S.n[1]) : 0,
    });
    return R;
  }

  // ---------- the peeking experiment ----------
  // One A/A test: both arms convert with rate p. Look every `every` users per arm, up to nMax per arm.
  // peek: stopped (and declared a winner) at the first look with p < alpha. fixed: only the final look counts.
  function runAA(r, p, nMax, every, alpha) {
    alpha = alpha || 0.05;
    let na = 0, nb = 0, xa = 0, xb = 0, peekAt = -1, minP = 1;
    while (na < nMax) {
      for (let i = 0; i < every && na < nMax; i++) { na++; nb++; if (r() < p) xa++; if (r() < p) xb++; }
      const t = zTest(xa, na, xb, nb); if (t.p < minP) minP = t.p;
      if (peekAt < 0 && t.p < alpha) peekAt = na;
    }
    const final = zTest(xa, na, xb, nb);
    return { peekAt, peekSig: peekAt >= 0, fixedSig: final.p < alpha, pFinal: final.p, minP, rates: [xa / na, xb / nb] };
  }
  function peekingStudy(seed, o) {
    o = Object.assign({ tests: 200, p: 0.1, nMax: 1000, every: 25, alpha: 0.05 }, o || {});
    const r = rng(seed), res = [];
    for (let i = 0; i < o.tests; i++) res.push(runAA(r, o.p, o.nMax, o.every, o.alpha));
    const fpr = (k) => res.filter((x) => x[k]).length / res.length;
    return { res, peekFPR: fpr("peekSig"), fixedFPR: fpr("fixedSig") };
  }

  const core = { rng, gauss, normCdf, normInv, zTest, wilson, sampleSize, gammaSample, betaSample, createRace, runAA, peekingStudy };
  if (typeof module !== "undefined" && module.exports) module.exports = core;
  root.ABCore = core;
})(typeof window !== "undefined" ? window : globalThis);
