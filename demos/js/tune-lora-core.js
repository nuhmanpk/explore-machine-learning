// Tiny Adapters core: a frozen "pretrained" layer W0 (d×d) and new jobs that each need a change ΔW.
// LoRA learns ΔW = (α/r)·B·A with A (r×d) random and B (d×r) starting at zero. Compare with full
// fine-tuning of all d² numbers, look at singular values, merge adapters and swap them.
// Pure logic, no DOM. Needs TuneNet (tune-net.js) only for its seeded RNG.
(function (root) {
  const N = root.TuneNet || require("./tune-net.js");
  const D = 32, NTRAIN = 160, NTEST = 300, ALPHA = 4;

  // ---------- small matrix helpers (row-major Float64Array) ----------
  const zeros = (n) => new Float64Array(n);
  // C (m×n) = A (m×k) · B (k×n)
  function matmul(A, B, m, k, n) {
    const C = zeros(m * n);
    for (let i = 0; i < m; i++) for (let p = 0; p < k; p++) { const a = A[i * k + p]; if (a === 0) continue; for (let j = 0; j < n; j++) C[i * n + j] += a * B[p * n + j]; }
    return C;
  }
  function addScaled(A, B, s = 1) { const C = Float64Array.from(A); for (let i = 0; i < C.length; i++) C[i] += s * B[i]; return C; }
  function frob2(A) { let s = 0; for (const v of A) s += v * v; return s; }
  // Singular values of a square d×d matrix: square roots of the eigenvalues of MᵀM (cyclic Jacobi).
  function singularValues(M, d) {
    const S = zeros(d * d);
    for (let i = 0; i < d; i++) for (let j = i; j < d; j++) { let s = 0; for (let k = 0; k < d; k++) s += M[k * d + i] * M[k * d + j]; S[i * d + j] = s; S[j * d + i] = s; }
    for (let sweep = 0; sweep < 40; sweep++) {
      let off = 0; for (let i = 0; i < d; i++) for (let j = i + 1; j < d; j++) off += S[i * d + j] * S[i * d + j];
      if (off < 1e-22) break;
      for (let p = 0; p < d; p++) for (let q = p + 1; q < d; q++) {
        const apq = S[p * d + q]; if (Math.abs(apq) < 1e-300) continue;
        const app = S[p * d + p], aqq = S[q * d + q], th = (aqq - app) / (2 * apq);
        const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < d; k++) { const akp = S[k * d + p], akq = S[k * d + q]; S[k * d + p] = c * akp - s * akq; S[k * d + q] = s * akp + c * akq; }
        for (let k = 0; k < d; k++) { const apk = S[p * d + k], aqk = S[q * d + k]; S[p * d + k] = c * apk - s * aqk; S[q * d + k] = s * apk + c * aqk; }
      }
    }
    const ev = []; for (let i = 0; i < d; i++) ev.push(Math.sqrt(Math.max(0, S[i * d + i])));
    return ev.sort((a, b) => b - a);
  }
  function numericRank(sv, rel = 1e-6) { const m = sv[0] || 0; return sv.filter((v) => v > m * rel && v > 1e-10).length; }

  // ---------- the pretrained layer and the jobs ----------
  function randUnit(g, d) { const v = zeros(d); let n = 0; for (let i = 0; i < d; i++) { v[i] = g(); n += v[i] * v[i]; } n = Math.sqrt(n); for (let i = 0; i < d; i++) v[i] /= n; return v; }
  // ΔW = Σ s_k u_k v_kᵀ (orthonormalised) + small full-rank fuzz
  function lowRankChange(g, d, svs, fuzz) {
    const U = [], V = [];
    const gs = (list) => { const v = randUnit(g, d); for (const u of list) { let p = 0; for (let i = 0; i < d; i++) p += v[i] * u[i]; for (let i = 0; i < d; i++) v[i] -= p * u[i]; } let n = 0; for (let i = 0; i < d; i++) n += v[i] * v[i]; n = Math.sqrt(n); for (let i = 0; i < d; i++) v[i] /= n; list.push(v); };
    const M = zeros(d * d);
    svs.forEach((s) => { gs(U); gs(V); const u = U[U.length - 1], v = V[V.length - 1]; for (let i = 0; i < d; i++) for (let j = 0; j < d; j++) M[i * d + j] += s * u[i] * v[j]; });
    for (let i = 0; i < d * d; i++) M[i] += g() * fuzz;
    return M;
  }
  const JOBS = [
    { key: "B", name: "Job B", svs: [2.2, 1.5, 0.9], fuzz: 0.02 },
    { key: "C", name: "Job C", svs: [2.0, 1.1], fuzz: 0.02 },
  ];
  function makeWorld(seed = 1, d = D) {
    const r = N.rng(seed), g = N.gaussFrom(r), W0 = zeros(d * d);
    // the old layer: a smooth-ish random matrix (neighbouring knobs alike) so the heatmap has structure
    for (let i = 0; i < d; i++) for (let j = 0; j < d; j++) W0[i * d + j] = (g() * 0.6 + Math.cos((i - j) * 0.5) * 0.8 + Math.sin(i * 0.3) * Math.cos(j * 0.25) * 0.5) / Math.sqrt(d);
    const X = zeros(NTRAIN * d), Xte = zeros(NTEST * d);
    for (let i = 0; i < X.length; i++) X[i] = g();
    for (let i = 0; i < Xte.length; i++) Xte[i] = g();
    const out = (W, Xs, n, noise) => { const Y = matmul(Xs, transpose(W, d), n, d, d); if (noise) for (let i = 0; i < Y.length; i++) Y[i] += g() * noise; return Y; };
    const jobs = {};
    JOBS.forEach((J) => {
      const dW = lowRankChange(g, d, J.svs.map((s) => s / Math.sqrt(1)), J.fuzz), W = addScaled(W0, dW);
      jobs[J.key] = { key: J.key, name: J.name, dW, Y: out(W, X, NTRAIN, 0.05), Yte: out(W, Xte, NTEST, 0) };
    });
    return { d, W0, X, Xte, n: NTRAIN, nte: NTEST, Y0te: out(W0, Xte, NTEST, 0), jobs };
  }
  function transpose(A, d) { const T = zeros(d * d); for (let i = 0; i < d; i++) for (let j = 0; j < d; j++) T[j * d + i] = A[i * d + j]; return T; }

  // How much of the job is learned: share of the old-model error that the change removes (test inputs).
  // 0 = no better than the old layer, 1 = perfect.
  function score(world, job, dW) {
    const d = world.d, Yh = matmul(world.Xte, transpose(addScaled(world.W0, dW), d), world.nte, d, d);
    let e = 0, e0 = 0; for (let i = 0; i < Yh.length; i++) { const a = Yh[i] - job.Yte[i], b = world.Y0te[i] - job.Yte[i]; e += a * a; e0 += b * b; }
    return 1 - e / e0;
  }
  // gradient of the training loss w.r.t. the whole change ΔW: G = (2/n)·Eᵀ·X, with E = predictions − targets
  function gradDelta(world, job, dW) {
    const d = world.d, n = world.n, Wt = transpose(addScaled(world.W0, dW), d), P = matmul(world.X, Wt, n, d, d);
    let loss = 0; for (let i = 0; i < P.length; i++) { P[i] -= job.Y[i]; loss += P[i] * P[i]; }
    const G = zeros(d * d);
    for (let s = 0; s < n; s++) for (let i = 0; i < d; i++) { const e = P[s * d + i] * (2 / n); if (!e) continue; for (let j = 0; j < d; j++) G[i * d + j] += e * world.X[s * d + j]; }
    return { G, loss: loss / n };
  }

  // ---------- adapters ----------
  function adam(n) { return { m: zeros(n), v: zeros(n), t: 0 }; }
  function adamUpd(p, g, st, lr, t) {
    const b1 = 0.9, b2 = 0.999, c1 = 1 - Math.pow(b1, t), c2 = 1 - Math.pow(b2, t);
    for (let i = 0; i < p.length; i++) { st.m[i] = b1 * st.m[i] + (1 - b1) * g[i]; st.v[i] = b2 * st.v[i] + (1 - b2) * g[i] * g[i]; p[i] -= (lr * st.m[i] / c1) / (Math.sqrt(st.v[i] / c2) + 1e-8); }
  }
  // kind "lora" (rank r) or "full" (all d² numbers)
  function makeAdapter(d, r, seed = 3, kind = "lora", alpha = ALPHA) {
    if (kind === "full") return { kind, d, r: d, D: zeros(d * d), st: adam(d * d), t: 0, steps: 0 };
    const g = N.gaussFrom(N.rng(seed + r * 101)), A = zeros(r * d), B = zeros(d * r);
    for (let i = 0; i < A.length; i++) A[i] = g() / Math.sqrt(d);
    return { kind, d, r, A, B, s: alpha / r, stA: adam(A.length), stB: adam(B.length), t: 0, steps: 0 };
  }
  function delta(ad) { if (ad.kind === "full") return ad.D; const M = matmul(ad.B, ad.A, ad.d, ad.r, ad.d); for (let i = 0; i < M.length; i++) M[i] *= ad.s; return M; }
  function trainable(ad) { return ad.kind === "full" ? ad.d * ad.d : 2 * ad.d * ad.r; }
  function train(ad, world, job, steps = 1, lr = 0.02) {
    let loss = 0;
    for (let k = 0; k < steps; k++) {
      const gd = gradDelta(world, job, delta(ad)); loss = gd.loss; ad.t++; ad.steps++;
      if (ad.kind === "full") { adamUpd(ad.D, gd.G, ad.st, lr, ad.t); continue; }
      const d = ad.d, r = ad.r, G = gd.G;
      // dL/dB = s·G·Aᵀ (d×r), dL/dA = s·Bᵀ·G (r×d)
      const gB = zeros(d * r), gA = zeros(r * d);
      for (let i = 0; i < d; i++) for (let q = 0; q < r; q++) { let s = 0; for (let j = 0; j < d; j++) s += G[i * d + j] * ad.A[q * d + j]; gB[i * r + q] = ad.s * s; }
      for (let q = 0; q < r; q++) for (let j = 0; j < d; j++) { let s = 0; for (let i = 0; i < d; i++) s += ad.B[i * r + q] * G[i * d + j]; gA[q * d + j] = ad.s * s; }
      adamUpd(ad.B, gB, ad.stB, lr, ad.t); adamUpd(ad.A, gA, ad.stA, lr, ad.t);
    }
    return loss;
  }
  // merged layer: W0 + ΔW (one matrix, no extra work when the model is used)
  function merge(world, ad) { return addScaled(world.W0, delta(ad)); }
  // final score for each rank after a fixed number of steps
  function sweep(world, job, ranks, steps = 250, seed = 3) {
    return ranks.map((r) => { const ad = makeAdapter(world.d, r, seed); train(ad, world, job, steps); return score(world, job, delta(ad)); });
  }
  const RANKS = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32];

  const core = { D, ALPHA, JOBS, RANKS, NTRAIN, matmul, transpose, addScaled, frob2, singularValues, numericRank, makeWorld, score, gradDelta, makeAdapter, delta, trainable, train, merge, sweep };
  if (typeof module !== "undefined" && module.exports) module.exports = core;
  root.LoraCore = core;
})(typeof window !== "undefined" ? window : globalThis);
