// Shifting Sands core: an ice-cream model watching a live data stream that drifts.
// Pure logic (no DOM): drift generators, logistic regression, PSI, KS, rolling accuracy with label delay, retraining.
(function (root) {
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function gauss(r) { let u = 0; while (u < 1e-12) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const sigmoid = (z) => 1 / (1 + Math.exp(-z));

  // ---------- the world ----------
  // mu/sd: temperature (°C). rain: chance of rain. thr: the temperature where kids start wanting ice cream (the rule).
  // amp: seasonal swing of the temperature (period PERIOD samples).
  const PERIOD = 700;
  const SCEN = {
    summer: { mu: 26, sd: 3.5, rain: 0.2, thr: 22, amp: 0 },
    heat: { mu: 36.5, sd: 2.5, rain: 0.08, thr: 22, amp: 0 },
    cold: { mu: 12, sd: 4, rain: 0.4, thr: 22, amp: 0 },
    price: { mu: 26, sd: 3.5, rain: 0.2, thr: 29, amp: 0 },
    seasons: { mu: 24, sd: 3, rain: 0.25, thr: 22, amp: 11 },
  };
  const KEYS = ["mu", "sd", "rain", "thr", "amp"];
  // True chance a kid buys: warmer = yes, but above 31°C it is too hot and kids stay indoors. Weekend helps, rain hurts.
  function trueLogit(temp, wk, rain, thr) {
    return 0.75 * (Math.min(temp, 31) - thr) - 1.6 * Math.max(0, temp - 31) + 1.2 * wk - 2.2 * rain;
  }
  function makeEnv(seed) {
    const r = rng(seed);
    const env = { from: Object.assign({}, SCEN.summer), to: Object.assign({}, SCEN.summer), t0: 0, ramp: 1, name: "summer" };
    env.params = (t) => {
      const s = clamp((t - env.t0) / env.ramp, 0, 1), p = {};
      for (const k of KEYS) p[k] = lerp(env.from[k], env.to[k], s);
      p.s = s;
      return p;
    };
    env.set = (name, t, ramp) => {
      const cur = env.params(t); env.from = {}; for (const k of KEYS) env.from[k] = cur[k];
      env.to = Object.assign({}, SCEN[name]); env.t0 = t; env.ramp = Math.max(1, ramp || 1); env.name = name;
    };
    env.sample = (t) => {
      const p = env.params(t);
      const temp = p.mu + p.amp * Math.sin((2 * Math.PI * t) / PERIOD) + p.sd * gauss(r);
      const wk = r() < 2 / 7 ? 1 : 0, rain = r() < p.rain ? 1 : 0;
      const y = r() < sigmoid(trueLogit(temp, wk, rain, p.thr)) ? 1 : 0;
      return { t, temp, wk, rain, y };
    };
    return env;
  }
  function summerData(seed, n) {
    const env = makeEnv(seed), out = [];
    for (let i = 0; i < n; i++) { const s = env.sample(-n + i); out.push(s); }
    return out;
  }

  // ---------- the model: logistic regression ----------
  const feats = (s) => [(s.temp - 25) / 6, s.wk, s.rain, 1];
  function fitLogit(rows, opts) {
    opts = opts || {};
    const it = opts.iters || 400, lr = opts.lr || 0.8, l2 = opts.l2 == null ? 0.01 : opts.l2;
    const X = rows.map(feats), y = rows.map((s) => s.y), n = X.length, d = 4, w = [0, 0, 0, 0];
    for (let k = 0; k < it; k++) {
      const g = [0, 0, 0, 0];
      for (let i = 0; i < n; i++) {
        let z = 0; for (let j = 0; j < d; j++) z += w[j] * X[i][j];
        const e = sigmoid(z) - y[i];
        for (let j = 0; j < d; j++) g[j] += e * X[i][j];
      }
      for (let j = 0; j < d; j++) w[j] -= lr * (g[j] / n + (j < 3 ? l2 * w[j] : 0));
    }
    return w;
  }
  function prob(w, s) { const x = feats(s); let z = 0; for (let j = 0; j < 4; j++) z += w[j] * x[j]; return sigmoid(z); }
  const predict = (w, s) => (prob(w, s) >= 0.5 ? 1 : 0);
  // Temperature where the model flips from "no" to "yes" on a dry weekday.
  function boundary(w) { return Math.abs(w[0]) < 1e-9 ? NaN : 25 - (6 * w[3]) / w[0]; }

  // ---------- drift statistics ----------
  function quantile(sorted, q) {
    if (!sorted.length) return 0;
    const i = (sorted.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
  }
  // Bin edges = quantiles of the reference, so each bin holds about the same share of training data.
  function quantileEdges(ref, bins) {
    const s = ref.slice().sort((a, b) => a - b), e = [];
    for (let k = 1; k < bins; k++) e.push(quantile(s, k / bins));
    return e.filter((v, i) => i === 0 || v > e[i - 1] + 1e-12);
  }
  function binShares(xs, edges) {
    const c = new Array(edges.length + 1).fill(0);
    for (const x of xs) { let k = 0; while (k < edges.length && x > edges[k]) k++; c[k]++; }
    return c.map((v) => v / (xs.length || 1));
  }
  // Population Stability Index: sum over bins (a - e) ln(a / e). 0 = same; > 0.1 moderate; > 0.25 big shift.
  function psiShares(e, a, eps) {
    eps = eps || 1e-4; let s = 0;
    for (let k = 0; k < e.length; k++) { const ek = Math.max(e[k], eps), ak = Math.max(a[k], eps); s += (ak - ek) * Math.log(ak / ek); }
    return s;
  }
  function psi(ref, cur, bins) {
    const edges = quantileEdges(ref, bins || 10);
    return psiShares(binShares(ref, edges), binShares(cur, edges));
  }
  // Two-sample Kolmogorov-Smirnov statistic: biggest gap between the two cumulative curves.
  function ks(a, b) {
    const x = a.slice().sort((p, q) => p - q), y = b.slice().sort((p, q) => p - q);
    let i = 0, j = 0, d = 0;
    while (i < x.length && j < y.length) {
      const v = Math.min(x[i], y[j]);
      while (i < x.length && x[i] <= v) i++;
      while (j < y.length && y[j] <= v) j++;
      d = Math.max(d, Math.abs(i / x.length - j / y.length));
    }
    return d;
  }
  // Critical D at level alpha (large-sample): c(α) sqrt((n+m)/(nm)), c = sqrt(-ln(α/2)/2).
  function ksCritical(n, m, alpha) { const c = Math.sqrt(-Math.log((alpha || 0.05) / 2) / 2); return c * Math.sqrt((n + m) / (n * m)); }
  function histogram(xs, lo, hi, bins) {
    const c = new Array(bins).fill(0);
    for (const x of xs) c[clamp(Math.floor(((x - lo) / (hi - lo)) * bins), 0, bins - 1)]++;
    return c.map((v) => v / (xs.length || 1));
  }

  // ---------- the live system ----------
  const PSI_WARN = 0.1, PSI_ALARM = 0.25;
  function createSim(seed, o) {
    o = Object.assign({ nTrain: 400, len: 2400, win: 200, retrainN: 300, delay: 0, cost: 2, cooldown: 150, auto: "off", autoThr: 0.25 }, o || {});
    const train = summerData(seed * 7 + 1, o.nTrain), w0 = fitLogit(train);
    const S = {
      o, env: makeEnv(seed * 7 + 3), t: 0, data: [], w: w0.slice(), w0, ref: train,
      retrains: [], drifts: [], correct: 0, correctShadow: 0, lastRetrain: -1e9,
    };
    S.setDrift = (name, speed) => {
      const ramp = speed === "gradual" ? 300 : 1;
      S.env.set(name, S.t, ramp); S.drifts.push({ t: S.t, name, ramp });
    };
    S.done = () => S.t >= o.len;
    S.step = () => {
      if (S.done()) return null;
      const s = S.env.sample(S.t);
      s.p = predict(S.w, s); s.ps = predict(S.w0, s); s.ok = s.p === s.y; s.oks = s.ps === s.y;
      S.correct += s.ok; S.correctShadow += s.oks;
      S.data.push(s); S.t++;
      if (o.auto !== "off" && S.t % 10 === 0 && S.t - S.lastRetrain >= o.cooldown) {
        const fire = o.auto === "psi" ? S.stats().maxPsi > o.autoThr : (() => { const a = S.rolling(); return a.n >= 100 && a.acc < o.autoThr; })();
        if (fire) S.retrain(true);
      }
      return s;
    };
    // How many labels have arrived (labels come o.delay samples late).
    S.nLabelled = () => Math.max(0, S.data.length - o.delay);
    // Rolling accuracy over the last `win` samples whose answers we know (what the team can see).
    S.rolling = (end, shadow) => {
      const e = end == null ? S.nLabelled() : end, b = Math.max(0, e - o.win);
      let c = 0; for (let i = b; i < e; i++) c += shadow ? S.data[i].oks : S.data[i].ok;
      return { acc: e > b ? c / (e - b) : NaN, n: e - b };
    };
    // Same window ending now, labels or not (the hidden truth, only known later).
    S.trueRolling = (shadow) => S.rolling(S.data.length, shadow);
    S.recent = () => S.data.slice(Math.max(0, S.data.length - o.win));
    S.stats = () => {
      const cur = S.recent(), out = { n: cur.length, feats: {} };
      if (cur.length < 100) { out.maxPsi = 0; out.ks = 0; out.ksCrit = 1; out.level = 0; return out; }
      const col = (rows, k) => rows.map((s) => s[k]);
      out.feats.temp = psi(col(S.ref, "temp"), col(cur, "temp"), 10);
      for (const k of ["rain", "wk"]) {
        const e = col(S.ref, k).reduce((a, b) => a + b, 0) / S.ref.length, a = col(cur, k).reduce((x, y) => x + y, 0) / cur.length;
        out.feats[k] = psiShares([1 - e, e], [1 - a, a]);
      }
      out.maxPsi = Math.max(out.feats.temp, out.feats.rain, out.feats.wk);
      out.ks = ks(col(S.ref, "temp"), col(cur, "temp"));
      out.ksCrit = ksCritical(S.ref.length, cur.length, 0.05);
      out.level = out.maxPsi > PSI_ALARM ? 2 : (out.maxPsi > PSI_WARN && out.ks > out.ksCrit) ? 1 : 0;
      return out;
    };
    // Retrain on the most recent samples that already have their answers.
    S.retrain = (auto) => {
      const e = S.nLabelled(), rows = S.data.slice(Math.max(0, e - o.retrainN), e);
      if (rows.length < 60) return false;
      S.w = fitLogit(rows); S.ref = rows; S.lastRetrain = S.t;
      S.retrains.push({ t: S.t, auto: !!auto, n: rows.length });
      return true;
    };
    S.accuracy = (shadow) => (S.data.length ? (shadow ? S.correctShadow : S.correct) / S.data.length : NaN);
    S.score = () => (S.data.length ? Math.round(100 * S.accuracy() - o.cost * S.retrains.length) : 0);
    S.shadowScore = () => (S.data.length ? Math.round(100 * S.accuracy(true)) : 0);
    S.boundary = () => boundary(S.w);
    return S;
  }

  const core = { rng, gauss, SCEN, PERIOD, trueLogit, makeEnv, summerData, feats, fitLogit, prob, predict, boundary, quantile, quantileEdges, binShares, psiShares, psi, ks, ksCritical, histogram, createSim, PSI_WARN, PSI_ALARM };
  if (typeof module !== "undefined" && module.exports) module.exports = core;
  root.DriftCore = core;
})(typeof window !== "undefined" ? window : globalThis);
