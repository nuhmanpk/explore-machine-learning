// Don't Forget! core: one small network learns Job A (dots on the left), then is fine-tuned on Job B
// (dots on the right, colours flipped the other way). Without help, Job A collapses: catastrophic forgetting.
// Helpers: replay (mix saved Job A dots into each batch), an EWC-style pull back to the old weights
// weighted by a diagonal Fisher estimate, freezing the lower layer, and the learning rate.
// Pure logic, no DOM. Needs TuneNet (tune-net.js).
(function (root) {
  const N = root.TuneNet || require("./tune-net.js");
  const SIZES = [2, 24, 24, 2], BATCH = 32, BUFFER = 30;
  // Job A lives on the left, Job B on the right. Blue (1) is above the wave in A, below it in B.
  const wave = (x) => 0.3 * Math.sin(3.2 * x);
  function point(job, r) {
    const x = job === "A" ? -1 + r() * 0.85 : 0.15 + r() * 0.85, y = r() * 2 - 1;
    const above = y > wave(x);
    return [x, y, job === "A" ? (above ? 1 : 0) : (above ? 0 : 1)];
  }
  function makeSet(job, n, seed) {
    const r = N.rng(seed), pts = [];
    for (let i = 0; i < n; i++) pts.push(point(job, r));
    return { pts, X: N.pack(pts, 2), y: Int32Array.from(pts.map((p) => p[2])), n };
  }
  function makeWorld(seed = 1) {
    const A = makeSet("A", 160, seed * 10 + 1), B = makeSet("B", 160, seed * 10 + 2);
    const Ate = makeSet("A", 400, seed * 10 + 3), Bte = makeSet("B", 400, seed * 10 + 4);
    // a small notebook of saved Job A dots for replay
    const idx = N.shuffle(Array.from({ length: A.n }, (_, i) => i), N.rng(seed * 10 + 5)).slice(0, BUFFER);
    const buf = { pts: idx.map((i) => A.pts[i]) }; buf.X = N.pack(buf.pts, 2); buf.y = Int32Array.from(buf.pts.map((p) => p[2])); buf.n = BUFFER;
    return { A, B, Ate, Bte, buf, seed };
  }
  // a learner: the network, its Adam memory and its own random stream for batches
  function learner(net, seed) { return { net, st: N.adamState(net), r: N.rng(seed), step: 0 }; }
  function batch(sets, counts, r) {
    const n = counts.reduce((a, b) => a + b, 0), X = new Float64Array(n * 2), y = new Int32Array(n); let k = 0;
    sets.forEach((s, si) => { for (let c = 0; c < counts[si]; c++) { const i = Math.floor(r() * s.n); X[k * 2] = s.X[i * 2]; X[k * 2 + 1] = s.X[i * 2 + 1]; y[k] = s.y[i]; k++; } });
    return { X, y, n };
  }
  function trainA(world, steps = 400, seed = 1) {
    const L = learner(N.mlp(SIZES, seed * 7 + 3), seed * 7 + 4);
    stepA(L, world, steps);
    return L;
  }
  function stepA(L, world, k) { for (let i = 0; i < k; i++) { const b = batch([world.A], [BATCH], L.r); N.trainCE(L.net, L.st, b.X, b.y, b.n, { lr: 0.01 }); L.step++; } }

  // Diagonal Fisher information at the Job A solution: mean of squared per-example gradients of log p(y|x).
  // Scaled so its average entry is 1, which keeps the strength slider easy to read.
  function fisher(net, set) {
    const FW = net.W.map((w) => new Float64Array(w.length)), Fb = net.b.map((v) => new Float64Array(v.length)), k = net.sizes[net.sizes.length - 1];
    for (let s = 0; s < set.n; s++) {
      const x = set.X.subarray(s * 2, s * 2 + 2), acts = N.forward(net, x, 1), g = N.ceGrad(acts[acts.length - 1], [set.y[s]], 1, k), gr = N.backward(net, acts, g.dZ, 1);
      for (let l = 0; l < FW.length; l++) { for (let i = 0; i < FW[l].length; i++) FW[l][i] += gr.gW[l][i] * gr.gW[l][i]; for (let i = 0; i < Fb[l].length; i++) Fb[l][i] += gr.gb[l][i] * gr.gb[l][i]; }
    }
    let tot = 0, cnt = 0;
    FW.concat(Fb).forEach((a) => { for (const v of a) { tot += v; cnt++; } });
    const m = tot / cnt || 1;
    FW.concat(Fb).forEach((a) => { for (let i = 0; i < a.length; i++) a[i] /= m; });
    return { FW, Fb };
  }

  // Start Job B from a copy of the Job A learner. opts: {replay 0..0.5, ewc λ, freeze bool, lr}
  function startB(LA0, world, opts) {
    const net = N.clone(LA0.net), L = learner(net, world.seed * 7 + 9);
    L.opts = Object.assign({ replay: 0, ewc: 0, freeze: false, lr: 0.01 }, opts);
    if (L.opts.ewc > 0) { const F = fisher(LA0.net, world.A); L.anchor = { W: LA0.net.W.map((w) => Float64Array.from(w)), b: LA0.net.b.map((v) => Float64Array.from(v)), FW: F.FW, Fb: F.Fb, lambda: L.opts.ewc }; }
    return L;
  }
  function stepB(L, world, k) {
    const o = L.opts, nOld = Math.round(BATCH * o.replay), opt = { lr: o.lr, frozen: o.freeze ? [true, false, false] : null, anchor: L.anchor || null };
    for (let i = 0; i < k; i++) {
      const b = batch([world.B, world.buf], [BATCH - nOld, nOld], L.r);
      N.trainCE(L.net, L.st, b.X, b.y, b.n, opt); L.step++;
    }
  }
  function accs(L, world) { return { A: N.accuracy(L.net, world.Ate.X, world.Ate.y, world.Ate.n), B: N.accuracy(L.net, world.Bte.X, world.Bte.y, world.Bte.n) }; }
  function prob1(net, x, y) { const p = N.probs(net, [x, y]); return p[1]; }
  // full experiment in one go (used by the tests)
  function run(opts, seed = 1, stepsA = 400, stepsB = 400) {
    const w = makeWorld(seed), LA = trainA(w, stepsA, seed), before = accs(LA, w), LB = startB(LA, w, opts);
    stepB(LB, w, stepsB);
    return { before, after: accs(LB, w) };
  }

  const core = { SIZES, BATCH, BUFFER, wave, makeSet, makeWorld, trainA, stepA, fisher, startB, stepB, accs, prob1, run };
  if (typeof module !== "undefined" && module.exports) module.exports = core;
  root.ForgetCore = core;
})(typeof window !== "undefined" ? window : globalThis);
