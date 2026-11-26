// Teacher and Student core: a big teacher MLP learns a 3-arm spiral with noisy labels, then two
// small students learn from only a few of those dots: one from the hard (noisy) labels only, one from the
// teacher's softened probabilities (temperature T, Hinton-style mix α). Pure logic, no DOM.
// Needs TuneNet (tune-net.js).
(function (root) {
  const N = root.TuneNet || require("./tune-net.js");
  const K = 3, TEACHER = [2, 32, 32, K], STUDENT = [2, 6, K];
  const NTRAIN = 600, NSMALL = 60, NTEST = 600, NOISE = 0.2;

  // 3-arm spiral in [-1,1]². `noise` = share of training labels flipped to a random other class.
  function spiralPoint(r, g, c) {
    const t = 0.12 + r() * 0.88, a = t * 4.4 + (c * 2 * Math.PI) / K;
    return [t * Math.cos(a) * 0.95 + g() * 0.045, t * Math.sin(a) * 0.95 + g() * 0.045];
  }
  function makeData(seed = 1, noise = NOISE, nSmall = NSMALL) {
    const r = N.rng(seed), g = N.gaussFrom(r);
    const make = (n, flip) => {
      const pts = [];
      for (let i = 0; i < n; i++) {
        const c = i % K, [x, y] = spiralPoint(r, g, c);
        let lab = c, wrong = false;
        if (flip && r() < noise) { lab = (c + 1 + Math.floor(r() * (K - 1))) % K; wrong = true; }
        pts.push([x, y, lab, c, wrong]);
      }
      return { pts, X: N.pack(pts, 2), y: Int32Array.from(pts.map((p) => p[2])), truth: Int32Array.from(pts.map((p) => p[3])), n };
    };
    const train = make(NTRAIN, true);
    // the teacher studies all the dots; the students only get the first nSmall of them
    return { train, small: subset(train, nSmall), test: make(NTEST, false) };
  }

  function subset(train, n) { return { pts: train.pts.slice(0, n), X: train.X.slice(0, n * 2), y: train.y.slice(0, n), truth: train.truth.slice(0, n), n }; }

  // ---------- the teacher ----------
  function teacherTrainer(data, seed = 1) {
    const net = N.mlp(TEACHER, seed * 11 + 1), st = N.adamState(net);
    let step = 0;
    return {
      net, get step() { return step; },
      run(k) { for (let i = 0; i < k; i++) { N.trainCE(net, st, data.train.X, data.train.y, data.train.n, { lr: 0.01, wd: 2e-3 }); step++; } },
    };
  }
  const TEACHER_STEPS = 500;
  function trainTeacher(data, seed = 1) { const t = teacherTrainer(data, seed); t.run(TEACHER_STEPS); return t.net; }

  // ---------- students ----------
  // mode "hard": cross-entropy on the noisy labels. mode "soft": (1−α)·CE + α·T²·KL(teacher_T ‖ student_T).
  function makeStudent(teacher, data, mode, opts = {}, seed = 1) {
    const net = N.mlp(STUDENT, 500 + seed), st = N.adamState(net);
    const tz = teacher ? N.forward(teacher, data.small.X, data.small.n).pop() : null;
    return { net, st, mode, T: opts.T || 4, alpha: opts.alpha == null ? 0.9 : opts.alpha, tz, step: 0 };
  }
  function stepStudent(S, data, k = 1, lr = 0.01) {
    const n = data.small.n, X = data.small.X, y = data.small.y;
    for (let i = 0; i < k; i++) {
      const acts = N.forward(S.net, X, n), Z = acts[acts.length - 1];
      const g = S.mode === "soft" ? N.distillGrad(Z, S.tz, y, n, K, S.T, S.alpha) : N.ceGrad(Z, y, n, K);
      N.adamStep(S.net, S.st, N.backward(S.net, acts, g.dZ, n), { lr });
      S.step++;
    }
  }
  const acc = (net, data) => N.accuracy(net, data.test.X, data.test.truth, data.test.n);
  // teacher's softened probabilities for one point at temperature T
  function softTargets(teacher, x, y, T) { return Array.from(N.probs(teacher, [x, y], T)); }
  // one complete comparison, used by the tests
  function compare(seed = 1, T = 4, alpha = 0.9, steps = 1500) {
    const data = makeData(seed), teacher = trainTeacher(data, seed);
    const h = makeStudent(teacher, data, "hard", {}, seed), s = makeStudent(teacher, data, "soft", { T, alpha }, seed);
    stepStudent(h, data, steps); stepStudent(s, data, steps);
    return { teacher: acc(teacher, data), hard: acc(h.net, data), soft: acc(s.net, data) };
  }

  const core = { K, TEACHER, STUDENT, NTRAIN, NSMALL, NTEST, NOISE, TEACHER_STEPS, makeData, subset, teacherTrainer, trainTeacher, makeStudent, stepStudent, acc, softTargets, compare };
  if (typeof module !== "undefined" && module.exports) module.exports = core;
  root.DistillCore = core;
})(typeof window !== "undefined" ? window : globalThis);
