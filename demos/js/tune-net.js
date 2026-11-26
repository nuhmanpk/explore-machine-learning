// Shared tiny neural-net kit for the Fine-tuning lessons (tune-*).
// A plain-JS multilayer perceptron on flat Float64Arrays, backprop, Adam with per-layer freezing,
// softmax / cross-entropy / temperature helpers and an L2-to-anchor (EWC-style) penalty.
// No DOM: runs in the browser (window.TuneNet) and in Node (module.exports).
(function (root) {
  // ---------- seeded randomness (mulberry32) ----------
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const gaussFrom = (r) => () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  function shuffle(arr, r) { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = arr[i]; arr[i] = arr[j]; arr[j] = t; } return arr; }

  // ---------- the network ----------
  // sizes like [2, 16, 16, 3]. W[l] is (out × in) row-major, b[l] has `out` entries.
  // Hidden layers use `act` ("tanh" or "relu"); the last layer gives raw scores (logits).
  function mlp(sizes, seed, act = "tanh") {
    const g = gaussFrom(rng(seed)), W = [], b = [];
    for (let l = 1; l < sizes.length; l++) {
      const nin = sizes[l - 1], nout = sizes[l], sd = act === "relu" ? Math.sqrt(2 / nin) : Math.sqrt(1 / nin);
      const w = new Float64Array(nout * nin);
      for (let i = 0; i < w.length; i++) w[i] = g() * sd;
      W.push(w); b.push(new Float64Array(nout));
    }
    return { sizes: sizes.slice(), act, W, b };
  }
  function clone(net) { return { sizes: net.sizes.slice(), act: net.act, W: net.W.map((w) => Float64Array.from(w)), b: net.b.map((v) => Float64Array.from(v)) }; }
  function paramCount(net) { let n = 0; for (let l = 0; l < net.W.length; l++) n += net.W[l].length + net.b[l].length; return n; }
  // multiply-adds for one prediction (the "speed" of a network)
  function opsCount(net) { let n = 0; for (const w of net.W) n += w.length; return n; }
  // a fresh last layer (new "head") with a different number of outputs
  function newHead(net, nOut, seed) {
    const out = clone(net), nin = net.sizes[net.sizes.length - 2], g = gaussFrom(rng(seed)), sd = Math.sqrt(1 / nin);
    const w = new Float64Array(nOut * nin); for (let i = 0; i < w.length; i++) w[i] = g() * sd;
    out.W[out.W.length - 1] = w; out.b[out.b.length - 1] = new Float64Array(nOut); out.sizes[out.sizes.length - 1] = nOut;
    return out;
  }

  // X: flat Float64Array of n rows × sizes[0]. Returns every layer's activations (acts[0] = X, last = logits).
  function forward(net, X, n) {
    const acts = [X], L = net.W.length;
    let h = X;
    for (let l = 0; l < L; l++) {
      const nin = net.sizes[l], nout = net.sizes[l + 1], w = net.W[l], bb = net.b[l], z = new Float64Array(n * nout), last = l === L - 1;
      for (let r = 0; r < n; r++) {
        const ro = r * nin, zo = r * nout;
        for (let j = 0; j < nout; j++) {
          let s = bb[j]; const wo = j * nin;
          for (let i = 0; i < nin; i++) s += w[wo + i] * h[ro + i];
          z[zo + j] = last ? s : net.act === "relu" ? (s > 0 ? s : 0) : Math.tanh(s);
        }
      }
      acts.push(z); h = z;
    }
    return acts;
  }
  // dZ: gradient of the loss w.r.t. the logits (n × out). Returns {gW, gb} summed over rows.
  function backward(net, acts, dZ, n, frozen) {
    const L = net.W.length, gW = new Array(L), gb = new Array(L);
    let d = dZ;
    for (let l = L - 1; l >= 0; l--) {
      const nin = net.sizes[l], nout = net.sizes[l + 1], h = acts[l], w = net.W[l];
      const skip = frozen && frozen[l];
      // if this layer and every layer below is frozen we can stop early
      let below = true; for (let k = 0; k <= l; k++) if (!(frozen && frozen[k])) { below = false; break; }
      if (below) { for (let k = l; k >= 0; k--) { gW[k] = null; gb[k] = null; } break; }
      if (!skip) {
        const gw = new Float64Array(nout * nin), g = new Float64Array(nout);
        for (let r = 0; r < n; r++) {
          const ro = r * nin, dz = r * nout;
          for (let j = 0; j < nout; j++) {
            const v = d[dz + j]; if (v === 0) continue; g[j] += v; const wo = j * nin;
            for (let i = 0; i < nin; i++) gw[wo + i] += v * h[ro + i];
          }
        }
        gW[l] = gw; gb[l] = g;
      } else { gW[l] = null; gb[l] = null; }
      if (l > 0) {
        const dh = new Float64Array(n * nin);
        for (let r = 0; r < n; r++) {
          const ro = r * nin, dz = r * nout;
          for (let j = 0; j < nout; j++) {
            const v = d[dz + j]; if (v === 0) continue; const wo = j * nin;
            for (let i = 0; i < nin; i++) dh[ro + i] += v * w[wo + i];
          }
          for (let i = 0; i < nin; i++) { const a = h[ro + i]; dh[ro + i] *= net.act === "relu" ? (a > 0 ? 1 : 0) : 1 - a * a; }
        }
        d = dh;
      }
    }
    return { gW, gb };
  }

  // ---------- softmax and losses ----------
  function softmaxRow(z, o, k, T = 1, out, oo = 0) {
    let m = -Infinity; for (let j = 0; j < k; j++) m = Math.max(m, z[o + j] / T);
    let s = 0; for (let j = 0; j < k; j++) { const e = Math.exp(z[o + j] / T - m); out[oo + j] = e; s += e; }
    for (let j = 0; j < k; j++) out[oo + j] /= s;
    return out;
  }
  function softmax(Z, n, k, T = 1) { const P = new Float64Array(n * k); for (let r = 0; r < n; r++) softmaxRow(Z, r * k, k, T, P, r * k); return P; }
  // Cross-entropy with integer labels y. Returns {loss, dZ} averaged over rows.
  function ceGrad(Z, y, n, k) {
    const P = softmax(Z, n, k), dZ = new Float64Array(n * k); let loss = 0;
    for (let r = 0; r < n; r++) {
      loss -= Math.log(Math.max(1e-12, P[r * k + y[r]]));
      for (let j = 0; j < k; j++) dZ[r * k + j] = (P[r * k + j] - (j === y[r] ? 1 : 0)) / n;
    }
    return { loss: loss / n, dZ, P };
  }
  // Hinton-style distillation loss: (1−α)·CE(hard y) + α·T²·KL(softmax(t/T) ‖ softmax(z/T)).
  // t = teacher logits (n × k). Gradient w.r.t. student logits z.
  function distillGrad(Z, teacherZ, y, n, k, T, alpha) {
    const P = softmax(Z, n, k), PT = softmax(Z, n, k, T), QT = softmax(teacherZ, n, k, T), dZ = new Float64Array(n * k);
    let ce = 0, kl = 0;
    for (let r = 0; r < n; r++) {
      const o = r * k;
      ce -= Math.log(Math.max(1e-12, P[o + y[r]]));
      for (let j = 0; j < k; j++) {
        const q = QT[o + j]; if (q > 0) kl += q * (Math.log(q) - Math.log(Math.max(1e-12, PT[o + j])));
        dZ[o + j] = ((1 - alpha) * (P[o + j] - (j === y[r] ? 1 : 0)) + alpha * T * (PT[o + j] - q)) / n;
      }
    }
    return { loss: ((1 - alpha) * ce + alpha * T * T * kl) / n, dZ };
  }
  // Mean squared error on raw outputs (regression). Returns {loss, dZ}.
  function mseGrad(Z, Y, n, k) {
    const dZ = new Float64Array(n * k); let loss = 0;
    for (let i = 0; i < n * k; i++) { const e = Z[i] - Y[i]; loss += e * e; dZ[i] = (2 * e) / n; }
    return { loss: loss / n, dZ };
  }

  // ---------- Adam ----------
  function adamState(net) { return { mW: net.W.map((w) => new Float64Array(w.length)), vW: net.W.map((w) => new Float64Array(w.length)), mb: net.b.map((v) => new Float64Array(v.length)), vb: net.b.map((v) => new Float64Array(v.length)), t: 0 }; }
  // opt: {lr, frozen:[bool per layer], lrMul:[per layer], anchor:{W,b,FW,Fb,lambda} (EWC-style pull), wd}
  function adamStep(net, st, grads, opt) {
    const lr = opt.lr, b1 = 0.9, b2 = 0.999, eps = 1e-8; st.t++;
    const c1 = 1 - Math.pow(b1, st.t), c2 = 1 - Math.pow(b2, st.t), A = opt.anchor, wd = opt.wd || 0;
    const upd = (p, g, m, v, rate, ap, af, isW) => {
      for (let i = 0; i < p.length; i++) {
        let gi = g ? g[i] : 0;
        if (A && A.lambda > 0) gi += A.lambda * (af ? af[i] : 1) * (p[i] - ap[i]);
        if (wd && isW) gi += wd * p[i];
        m[i] = b1 * m[i] + (1 - b1) * gi; v[i] = b2 * v[i] + (1 - b2) * gi * gi;
        p[i] -= (rate * (m[i] / c1)) / (Math.sqrt(v[i] / c2) + eps);
      }
    };
    for (let l = 0; l < net.W.length; l++) {
      if (opt.frozen && opt.frozen[l]) continue;
      const rate = lr * (opt.lrMul ? opt.lrMul[l] : 1);
      upd(net.W[l], grads.gW[l], st.mW[l], st.vW[l], rate, A && A.W[l], A && A.FW && A.FW[l], true);
      upd(net.b[l], grads.gb[l], st.mb[l], st.vb[l], rate, A && A.b[l], A && A.Fb && A.Fb[l], false);
    }
  }

  // ---------- helpers ----------
  function pack(rows, d) { const X = new Float64Array(rows.length * d); rows.forEach((r, i) => { for (let j = 0; j < d; j++) X[i * d + j] = r[j]; }); return X; }
  function argmaxRow(Z, o, k) { let b = 0; for (let j = 1; j < k; j++) if (Z[o + j] > Z[o + b]) b = j; return b; }
  function accuracy(net, X, y, n) {
    const Z = forward(net, X, n).pop(), k = net.sizes[net.sizes.length - 1]; let c = 0;
    for (let r = 0; r < n; r++) if (argmaxRow(Z, r * k, k) === y[r]) c++;
    return n ? c / n : 0;
  }
  function logits(net, x) { return forward(net, x instanceof Float64Array ? x : Float64Array.from(x), 1).pop(); }
  function probs(net, x, T = 1) { const z = logits(net, x), k = z.length; return softmaxRow(z, 0, k, T, new Float64Array(k)); }
  // one supervised training step on (X, y) with cross-entropy. Returns the loss.
  function trainCE(net, st, X, y, n, opt) {
    const acts = forward(net, X, n), k = net.sizes[net.sizes.length - 1], g = ceGrad(acts[acts.length - 1], y, n, k);
    adamStep(net, st, backward(net, acts, g.dZ, n, opt.frozen), opt);
    return g.loss;
  }

  const api = { rng, gaussFrom, shuffle, mlp, clone, paramCount, opsCount, newHead, forward, backward, softmaxRow, softmax, ceGrad, distillGrad, mseGrad, adamState, adamStep, pack, argmaxRow, accuracy, logits, probs, trainCE };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.TuneNet = api;
})(typeof window !== "undefined" ? window : globalThis);
