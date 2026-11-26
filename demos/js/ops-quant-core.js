// Shrink Ray core: a small MLP (2-24-24-1, tanh) trained on a two-arm spiral in float32, then post-training
// quantisation of the weights (and optionally activations) to b bits, per-tensor or per-channel, symmetric or
// asymmetric, plus quantisation-aware fine-tuning with a straight-through estimator. Pure logic, runs in Node too.
(function (root) {
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const gaussFrom = (r) => () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const SIZES = [2, 24, 24, 1];

  // ---------- data: two interleaved spiral arms ----------
  function spiral(seed, n, noise = 0.05) {
    const r = rng(seed), g = gaussFrom(r), pts = [];
    for (let i = 0; i < n; i++) {
      const c = i % 2, t = 0.25 + 0.75 * Math.sqrt(r()), ang = t * 2.6 * Math.PI + c * Math.PI;
      pts.push({ x: t * Math.cos(ang) * 0.9 + noise * g(), y: t * Math.sin(ang) * 0.9 + noise * g(), c });
    }
    return pts;
  }
  function makeData(seed) { return { train: spiral(seed, 300), test: spiral(seed + 1, 600) }; }

  // ---------- network: W[l] is Float32Array rows x cols (out x in) ----------
  function buildNet(seed) {
    const r = rng(seed), g = gaussFrom(r), W = [], B = [];
    for (let l = 1; l < SIZES.length; l++) {
      const rows = SIZES[l], cols = SIZES[l - 1], sd = Math.sqrt(1 / cols) * (l === 1 ? 3 : 1), w = new Float32Array(rows * cols);
      for (let i = 0; i < w.length; i++) w[i] = g() * sd;
      W.push({ rows, cols, w }); B.push(new Float32Array(rows));
    }
    return { W, B, t: 0, m: null, v: null };
  }
  const cloneNet = (n) => ({ W: n.W.map((L) => ({ rows: L.rows, cols: L.cols, w: Float32Array.from(L.w) })), B: n.B.map((b) => Float32Array.from(b)), t: 0, m: null, v: null });
  const countWeights = (net) => net.W.reduce((a, L) => a + L.w.length, 0);
  const countBiases = (net) => net.B.reduce((a, b) => a + b.length, 0);

  // ---------- quantisation ----------
  // Returns { q (Int32Array), deq (Float32Array), scale [], zp [], levels(row) }. bits >= 32 means float (unchanged).
  function quantTensor(L, bits, opt) {
    const { rows, cols, w } = L, perCh = !!opt.perChannel, sym = opt.symmetric !== false;
    if (bits >= 32) return { q: null, deq: Float32Array.from(w), scale: [], zp: [], float: true };
    const groups = perCh ? rows : 1, scale = new Array(groups), zp = new Array(groups), q = new Int32Array(w.length), deq = new Float32Array(w.length);
    const qmaxS = Math.pow(2, bits - 1) - 1, qmaxA = Math.pow(2, bits) - 1;
    for (let gI = 0; gI < groups; gI++) {
      const a = perCh ? gI * cols : 0, b = perCh ? a + cols : w.length;
      let mn = Infinity, mx = -Infinity;
      for (let i = a; i < b; i++) { if (w[i] < mn) mn = w[i]; if (w[i] > mx) mx = w[i]; }
      if (sym) {
        const s = Math.max(Math.abs(mn), Math.abs(mx)) / qmaxS || 1e-8; scale[gI] = s; zp[gI] = 0;
        for (let i = a; i < b; i++) { const v = Math.max(-qmaxS, Math.min(qmaxS, Math.round(w[i] / s))); q[i] = v; deq[i] = v * s; }
      } else {
        mn = Math.min(mn, 0); mx = Math.max(mx, 0);
        const s = (mx - mn) / qmaxA || 1e-8, z = Math.round(-mn / s); scale[gI] = s; zp[gI] = z;
        for (let i = a; i < b; i++) { const v = Math.max(0, Math.min(qmaxA, Math.round(w[i] / s) + z)); q[i] = v; deq[i] = (v - z) * s; }
      }
    }
    return { q, deq, scale, zp, perCh, sym, bits };
  }
  // The grid of representable values for one group (row r if per-channel).
  function levels(qt, r = 0) {
    if (qt.float) return [];
    const g = qt.perCh ? r : 0, s = qt.scale[g], out = [];
    if (qt.sym) { const m = Math.pow(2, qt.bits - 1) - 1; for (let k = -m; k <= m; k++) out.push(k * s); }
    else { const m = Math.pow(2, qt.bits) - 1; for (let k = 0; k <= m; k++) out.push((k - qt.zp[g]) * s); }
    return out;
  }
  // Quantise every layer; returns a forward-ready net with dequantised weights.
  function quantNet(net, cfg) {
    const qts = net.W.map((L) => quantTensor(L, cfg.bits, cfg));
    return { W: net.W.map((L, i) => ({ rows: L.rows, cols: L.cols, w: qts[i].deq })), B: net.B, qts, act: cfg.act && cfg.bits < 32 ? cfg.bits : 0 };
  }
  // Fake-quantise a tanh activation in [-1, 1] to b bits (fixed range, symmetric).
  function qAct(a, bits) { const m = Math.pow(2, bits - 1) - 1; return Math.round(a * m) / m; }

  // Model size in bytes: weights at b bits (packed), biases kept as 32-bit, plus one scale (fp32) and zero-point per group.
  function sizeBytes(net, cfg) {
    const nw = countWeights(net), nb = countBiases(net);
    if (cfg.bits >= 32) return (nw + nb) * 4;
    const groups = cfg.perChannel ? net.W.reduce((a, L) => a + L.rows, 0) : net.W.length;
    return Math.ceil(nw * cfg.bits / 8) + nb * 4 + groups * (4 + (cfg.symmetric === false ? 1 : 0));
  }
  // A pretend tiny chip: cost per multiply-add depends on the number format, plus time to read the weights.
  function chipCost(net, cfg) {
    const macs = countWeights(net), bytes = sizeBytes(net, cfg);
    const cyc = cfg.bits >= 32 ? 4 : cfg.bits > 8 ? 2 : cfg.bits === 8 ? 1 : cfg.bits === 4 ? 0.7 : cfg.bits === 3 ? 0.9 : 0.6;
    const actBytes = SIZES.slice(1, -1).reduce((a, n) => a + n, 0) * (cfg.act && cfg.bits < 32 ? Math.max(1, cfg.bits / 8) : 4);
    return { us: (macs * cyc) / 16 + bytes / 8, memory: bytes + Math.ceil(actBytes) };
  }

  // ---------- forward / train ----------
  function forward(net, x, y, actBits) {
    const acts = [[x, y]], last = net.W.length - 1;
    for (let l = 0; l <= last; l++) {
      const prev = acts[l], L = net.W[l], b = net.B[l], a = new Array(L.rows);
      for (let j = 0; j < L.rows; j++) {
        let z = b[j]; const o = j * L.cols;
        for (let i = 0; i < L.cols; i++) z += L.w[o + i] * prev[i];
        if (l === last) a[j] = 1 / (1 + Math.exp(-z));
        else { a[j] = Math.tanh(z); if (actBits) a[j] = qAct(a[j], actBits); }
      }
      acts.push(a);
    }
    return acts;
  }
  const predict = (net, x, y, actBits) => { const a = forward(net, x, y, actBits); return a[a.length - 1][0]; };
  function accuracy(net, pts, actBits) { let ok = 0; for (const p of pts) if ((predict(net, p.x, p.y, actBits) > 0.5 ? 1 : 0) === p.c) ok++; return ok / pts.length; }

  // One full-batch Adam step. If cfg is given, the forward pass uses fake-quantised weights/activations and the
  // gradient flows straight through the rounding (STE) into the float "shadow" weights.
  function trainStep(net, pts, lr, cfg) {
    const fq = cfg && cfg.bits < 32 ? quantNet(net, cfg) : null, use = fq || net, actBits = fq ? fq.act : 0;
    const gW = net.W.map((L) => new Float32Array(L.w.length)), gB = net.B.map((b) => new Float32Array(b.length));
    let loss = 0;
    for (const P of pts) {
      const acts = forward(use, P.x, P.y, actBits), out = Math.min(1 - 1e-7, Math.max(1e-7, acts[acts.length - 1][0]));
      loss -= P.c * Math.log(out) + (1 - P.c) * Math.log(1 - out);
      let delta = [acts[acts.length - 1][0] - P.c];
      for (let l = use.W.length - 1; l >= 0; l--) {
        const L = use.W[l], prev = acts[l];
        for (let j = 0; j < L.rows; j++) { gB[l][j] += delta[j]; const o = j * L.cols; for (let i = 0; i < L.cols; i++) gW[l][o + i] += delta[j] * prev[i]; }
        if (l > 0) {
          const nd = new Array(L.cols);
          for (let i = 0; i < L.cols; i++) { let s = 0; for (let j = 0; j < L.rows; j++) s += L.w[j * L.cols + i] * delta[j]; nd[i] = s * (1 - prev[i] * prev[i]); }
          delta = nd;
        }
      }
    }
    const n = pts.length;
    if (!net.m) { net.m = gW.map((g) => new Float64Array(g.length)); net.v = gW.map((g) => new Float64Array(g.length)); net.mb = gB.map((g) => new Float64Array(g.length)); net.vb = gB.map((g) => new Float64Array(g.length)); }
    net.t++;
    const b1 = 0.9, b2 = 0.999, c1 = 1 - Math.pow(b1, net.t), c2 = 1 - Math.pow(b2, net.t);
    const upd = (arr, g, M, V) => { for (let i = 0; i < arr.length; i++) { const gr = g[i] / n; M[i] = b1 * M[i] + (1 - b1) * gr; V[i] = b2 * V[i] + (1 - b2) * gr * gr; arr[i] -= lr * (M[i] / c1) / (Math.sqrt(V[i] / c2) + 1e-8); } };
    for (let l = 0; l < net.W.length; l++) { upd(net.W[l].w, gW[l], net.m[l], net.v[l]); upd(net.B[l], gB[l], net.mb[l], net.vb[l]); }
    return loss / n;
  }
  function train(net, pts, steps, lr = 0.02) { let loss = 0; for (let s = 0; s < steps; s++) loss = trainStep(net, pts, lr); return loss; }
  // Quantisation-aware fine-tuning: start from the float net, fine-tune with fake quantisation (STE).
  function qat(net, pts, cfg, steps = 150, lr = 0.005) { const n = cloneNet(net); for (let s = 0; s < steps; s++) trainStep(n, pts, lr, cfg); return n; }

  // Evaluate one setting on a test set: accuracy, size, chip cost, weight error.
  function evaluate(net, cfg, test) {
    const qn = quantNet(net, cfg);
    let se = 0, cnt = 0;
    net.W.forEach((L, i) => { for (let k = 0; k < L.w.length; k++) { const d = L.w[k] - qn.W[i].w[k]; se += d * d; cnt++; } });
    return { acc: accuracy(qn, test, qn.act), bytes: sizeBytes(net, cfg), mse: se / cnt, chip: chipCost(net, cfg), qn };
  }

  const core = { SIZES, rng, spiral, makeData, buildNet, cloneNet, countWeights, countBiases, quantTensor, levels, quantNet, qAct, sizeBytes, chipCost, forward, predict, accuracy, trainStep, train, qat, evaluate };
  if (typeof module !== "undefined" && module.exports) module.exports = core;
  root.QuantCore = core;
})(typeof window !== "undefined" ? window : globalThis);
