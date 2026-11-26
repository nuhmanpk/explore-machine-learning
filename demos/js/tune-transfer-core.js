// New Tricks core: procedurally drawn 12×12 glyphs, a small MLP pretrained on 6 "source" shapes,
// then three learners race on 4 new "target" letters with only N examples:
// from scratch, frozen features + new head (linear probe), and full fine-tune with a small learning rate.
// Pure logic, no DOM. Needs TuneNet (tune-net.js).
(function (root) {
  const N = root.TuneNet || require("./tune-net.js");
  const G = 12, D = G * G;
  const SOURCE = ["circle", "square", "triangle", "plus", "slash", "backslash", "equals", "bar", "arrow", "cup", "zigzag", "dot"];
  const TARGET = ["T", "L", "X", "V"];

  // ---------- glyph drawing (strokes as line segments in [-1,1]²) ----------
  function strokes(name) {
    const S = [];
    const seg = (a, b, c, d) => S.push([a, b, c, d]);
    switch (name) {
      case "circle": for (let i = 0; i < 20; i++) { const a = (i / 20) * 2 * Math.PI, b = ((i + 1) / 20) * 2 * Math.PI; seg(Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)); } break;
      case "square": seg(-1, -1, 1, -1); seg(1, -1, 1, 1); seg(1, 1, -1, 1); seg(-1, 1, -1, -1); break;
      case "triangle": seg(0, -1, 1, 0.9); seg(1, 0.9, -1, 0.9); seg(-1, 0.9, 0, -1); break;
      case "plus": seg(-1, 0, 1, 0); seg(0, -1, 0, 1); break;
      case "slash": seg(-0.9, 1, 0.9, -1); break;
      case "equals": seg(-1, -0.45, 1, -0.45); seg(-1, 0.45, 1, 0.45); break;
      case "bar": seg(0, -1, 0, 1); break;
      case "backslash": seg(-0.9, -1, 0.9, 1); break;
      case "cup": seg(-0.8, -1, -0.8, 0.6); seg(-0.8, 0.6, -0.3, 1); seg(-0.3, 1, 0.3, 1); seg(0.3, 1, 0.8, 0.6); seg(0.8, 0.6, 0.8, -1); break;
      case "zigzag": seg(-1, -1, 1, -1); seg(1, -1, -1, 1); seg(-1, 1, 1, 1); break;
      case "dot": for (let i = 0; i < 8; i++) { const a = (i / 8) * 2 * Math.PI, b = ((i + 1) / 8) * 2 * Math.PI; seg(0.3 * Math.cos(a), 0.3 * Math.sin(a), 0.3 * Math.cos(b), 0.3 * Math.sin(b)); } break;
      case "arrow": seg(-0.8, -1, 0.8, 0); seg(0.8, 0, -0.8, 1); break;
      // y grows downwards (screen-style), so "top" is y = -1
      case "T": seg(-1, -1, 1, -1); seg(0, -1, 0, 1); break;
      case "L": seg(-0.7, -1, -0.7, 1); seg(-0.7, 1, 0.9, 1); break;
      case "X": seg(-1, -1, 1, 1); seg(1, -1, -1, 1); break;
      case "V": seg(-1, -1, 0, 1); seg(0, 1, 1, -1); break;
    }
    return S;
  }
  function segDist(px, py, s) {
    const [ax, ay, bx, by] = s, dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-9;
    let t = ((px - ax) * dx + (py - ay) * dy) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = ax + t * dx - px, qy = ay + t * dy - py; return Math.sqrt(qx * qx + qy * qy);
  }
  // Render one glyph with random size, tilt, shift, pen width and speckle noise.
  function render(name, r, jitter = 1) {
    const g = N.gaussFrom(r);
    const sc = 0.5 + r() * 0.36 * jitter, rot = (r() - 0.5) * 0.8 * jitter, sx = (r() - 0.5) * 0.6 * jitter, sy = (r() - 0.5) * 0.6 * jitter;
    const sxk = 1 + (r() - 0.5) * 0.4 * jitter, th = 0.08 + r() * 0.1, c = Math.cos(rot), s = Math.sin(rot);
    const S = strokes(name).map(([a, b, cc, d]) => {
      const tf = (x, y) => [sc * sxk * (c * x - s * y) + sx, sc * (s * x + c * y) + sy];
      const p = tf(a, b), q = tf(cc, d); return [p[0], p[1], q[0], q[1]];
    });
    const img = new Float64Array(D);
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const px = ((i + 0.5) / G) * 2 - 1, py = ((j + 0.5) / G) * 2 - 1;
      let m = 9; for (const q of S) { const d = segDist(px, py, q); if (d < m) m = d; }
      let v = 1 - (m - th) / 0.14; v = v < 0 ? 0 : v > 1 ? 1 : v;
      v += g() * 0.1 * jitter; img[j * G + i] = v < 0 ? 0 : v > 1 ? 1 : v;
    }
    return img;
  }
  // n glyphs from a class list, classes in round-robin order (balanced). Returns {X, y, n, imgs}.
  function makeSet(names, n, seed) {
    const r = N.rng(seed), X = new Float64Array(n * D), y = new Int32Array(n), imgs = [];
    for (let k = 0; k < n; k++) {
      const c = k % names.length, img = render(names[c], r);
      X.set(img, k * D); y[k] = c; imgs.push(img);
    }
    return { X, y, n, imgs };
  }

  // ---------- pretraining on the source shapes ----------
  const SIZES = [D, 48, 24];
  function pretrainer(seed = 1, nTrain = 4000) {
    const data = makeSet(SOURCE, nTrain, seed * 31 + 5), test = makeSet(SOURCE, 300, seed * 31 + 6);
    const net = N.mlp(SIZES.concat(SOURCE.length), seed * 7 + 1), st = N.adamState(net), r = N.rng(seed * 13 + 3);
    const order = Array.from({ length: nTrain }, (_, i) => i), B = 32;
    let pos = nTrain, step = 0;
    const bx = new Float64Array(B * D), by = new Int32Array(B);
    return {
      net, data, test,
      get step() { return step; },
      // run k minibatch steps
      run(k) {
        for (let s = 0; s < k; s++) {
          if (pos + B > nTrain) { N.shuffle(order, r); pos = 0; }
          for (let b = 0; b < B; b++) { const idx = order[pos + b]; bx.set(data.X.subarray(idx * D, idx * D + D), b * D); by[b] = data.y[idx]; }
          pos += B; step++;
          N.trainCE(net, st, bx, by, B, { lr: 0.003 });
        }
      },
      acc() { return N.accuracy(net, test.X, test.y, test.n); },
    };
  }
  const PRETRAIN_STEPS = 900;
  function pretrain(seed = 1) { const p = pretrainer(seed); p.run(PRETRAIN_STEPS); return { net: p.net, acc: p.acc() }; }

  // ---------- the three-way race on the target letters ----------
  const LEARNERS = [
    { key: "scratch", name: "From scratch" },
    { key: "probe", name: "Frozen + new head" },
    { key: "fine", name: "Gentle fine-tune" },
  ];
  // test set is fixed for a given seed so N can change without changing the exam
  function makeRace(pre, nExamples, seed = 1) {
    const train = makeSet(TARGET, nExamples, 1000 + seed * 17), test = makeSet(TARGET, 400, 999);
    const K = TARGET.length, head = 4242 + seed;
    const scratch = N.mlp(SIZES.concat(K), 77 + seed);
    const probe = N.newHead(pre, K, head), fine = N.newHead(pre, K, head);
    const L = [
      { key: "scratch", net: scratch, st: N.adamState(scratch), opt: { lr: 0.01 } },
      { key: "probe", net: probe, st: N.adamState(probe), opt: { lr: 0.01, frozen: [true, true, false] } },
      { key: "fine", net: fine, st: N.adamState(fine), opt: { lr: 0.01, lrMul: [0.1, 0.1, 1] } },
    ];
    return { train, test, learners: L, step: 0 };
  }
  function stepRace(race, k = 1) {
    for (let s = 0; s < k; s++) {
      for (const l of race.learners) N.trainCE(l.net, l.st, race.train.X, race.train.y, race.train.n, l.opt);
      race.step++;
    }
  }
  function raceAcc(race) { return race.learners.map((l) => N.accuracy(l.net, race.test.X, race.test.y, race.test.n)); }
  function trainAcc(race) { return race.learners.map((l) => N.accuracy(l.net, race.train.X, race.train.y, race.train.n)); }
  // Final test accuracy of each learner after `steps` full-batch steps, for one N.
  function sweepPoint(pre, n, steps = 150, seeds = [1, 2]) {
    const sum = [0, 0, 0];
    for (const s of seeds) { const race = makeRace(pre, n, s); stepRace(race, steps); raceAcc(race).forEach((a, i) => (sum[i] += a / seeds.length)); }
    return sum;
  }
  // Turn a free drawing (grid of ink 0..1, any size W×H) into a centred 12×12 glyph like the training ones.
  function fromDrawing(ink, W, H) {
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (ink[y * W + x] > 0.2) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const img = new Float64Array(D);
    if (x1 < 0) return img;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, half = Math.max(x1 - x0, y1 - y0, W * 0.15) / 2;
    // shape spans ~74% of the box, like the generator's average size
    const span = half / 0.74;
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      let s = 0, c = 0;
      for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
        const u = ((i + (a + 0.5) / 4) / G) * 2 - 1, v = ((j + (b + 0.5) / 4) / G) * 2 - 1;
        const X = Math.round(cx + u * span), Y = Math.round(cy + v * span);
        if (X >= 0 && Y >= 0 && X < W && Y < H) s += ink[Y * W + X]; c++;
      }
      img[j * G + i] = Math.min(1, (s / c) * 1.6);
    }
    return img;
  }
  function predictAll(race, img) { return race.learners.map((l) => N.probs(l.net, img)); }

  const core = { G, D, SOURCE, TARGET, LEARNERS, SIZES, PRETRAIN_STEPS, strokes, render, makeSet, pretrainer, pretrain, makeRace, stepRace, raceAcc, trainAcc, sweepPoint, fromDrawing, predictAll };
  if (typeof module !== "undefined" && module.exports) module.exports = core;
  root.TransferCore = core;
})(typeof window !== "undefined" ? window : globalThis);
