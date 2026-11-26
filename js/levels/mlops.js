// Level content for chapter "mlops": intermediate (mid) and advanced (pro) explanations.
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "@mlops": {
    mid: "<p><b>MLOps</b> is the engineering around a model: versioned data and models, an <b>evaluation gate</b> before release, safe <b>deployment</b> (canary, shadow, blue/green), <b>monitoring</b> for drift and errors, controlled <b>experiments</b> and cheap, fast serving through <b>quantisation</b>.</p>",
    pro: "<p>Production ML fails in ways offline metrics never show: training/serving skew, leakage, covariate shift P(x) and concept drift P(y|x), delayed labels and feedback loops. The lessons cover the control loop: detect (PSI, KS, live accuracy), decide (two-proportion tests at a pre-planned n; peeking inflates α), deploy (progressive delivery with SLO-triggered rollback) and shrink (b-bit affine quantisation x̂ = s(q − z), per-channel scales, QAT with the straight-through estimator). See Sculley et al., <i>Hidden Technical Debt in Machine Learning Systems</i> (NeurIPS 2015).</p>",
  },
});

// ---- ops-drift ----
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "ops-drift": {
    mid: "<p>A deployed model assumes new data looks like its training data. <b>Covariate shift</b> changes the inputs <code>P(x)</code>; <b>concept drift</b> changes the rule <code>P(y|x)</code>. Feature monitors such as the <b>Population Stability Index</b> and the <b>Kolmogorov–Smirnov</b> test catch input shifts right away, but only labelled accuracy catches concept drift, and labels often arrive late. Retraining on a recent window fixes drift, but each retrain has a cost.</p>",
    pro: {
      math: "<p><code>PSI = Σ<sub>k</sub> (a<sub>k</sub> − e<sub>k</sub>) ln(a<sub>k</sub>/e<sub>k</sub>)</code> over bins set by reference quantiles (rule of thumb: 0.1 moderate, 0.25 major). Two-sample KS: <code>D = sup<sub>x</sub> |F<sub>ref</sub>(x) − F<sub>cur</sub>(x)|</code>, reject at 5% if <code>D &gt; 1.358·√((n+m)/(nm))</code>. With no drift, <code>E[PSI] ≈ (B−1)(1/n + 1/m)</code>.</p>",
      notes: [
        "A big covariate shift can be harmless (far from the decision boundary) or very harmful (going past the range the model was trained on).",
        "Concept drift leaves feature statistics unchanged; you need ground-truth labels, which come late.",
        "PSI-triggered retraining reacts fast but fires on harmless shifts; accuracy-triggered retraining lags behind by the label delay.",
        "Recurring (seasonal) drift is better handled with season features or a full-cycle training window than by chasing it with a short sliding window.",
      ],
      code: `import numpy as np
from scipy.stats import ks_2samp

def psi(ref, cur, bins=10, eps=1e-4):
    edges = np.quantile(ref, np.linspace(0, 1, bins + 1)[1:-1])
    e = np.bincount(np.searchsorted(edges, ref), minlength=bins) / len(ref)
    a = np.bincount(np.searchsorted(edges, cur), minlength=bins) / len(cur)
    e, a = np.maximum(e, eps), np.maximum(a, eps)
    return np.sum((a - e) * np.log(a / e))

rng = np.random.default_rng(0)
summer = rng.normal(26, 3.5, 400)
heat = rng.normal(36.5, 2.5, 200)
print("PSI same:", psi(summer, rng.normal(26, 3.5, 200)))
print("PSI heat:", psi(summer, heat))
print(ks_2samp(summer, heat))`,
      read: [
        ["Concept drift (Wikipedia)", "https://en.wikipedia.org/wiki/Concept_drift"],
        ["Kolmogorov–Smirnov test (Wikipedia)", "https://en.wikipedia.org/wiki/Kolmogorov%E2%80%93Smirnov_test"],
        ["Evidently: data drift docs", "https://docs.evidentlyai.com/"],
      ],
    },
  },
});
window.MODELS_PART = Object.assign(window.MODELS_PART || {}, {
  "ops-drift": { name: "A summer-trained watcher", real: "Logistic regression with PSI/KS drift monitoring and window retraining", icon: "trend",
    kid: "Robo learned an ice-cream rule from summer days. A drift monitor checks whether new days still look like summer, and a scoreboard checks whether Robo's guesses are still right.",
    learn: ["Train once on summer days.", "Compare new days with the training days (PSI and KS) and check answers when they arrive.", "When things go wrong, retrain on the most recent days, but every retrain costs points."] },
});

// ---- ops-abtest ----
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "ops-abtest": {
    mid: "<p>An <b>A/B test</b> sends users to two variants at random and compares their conversion rates. A <b>two-proportion z-test</b> gives a <b>p-value</b>; the <b>sample size</b> needed depends on the baseline rate, the smallest effect you care about, α and power. Checking over and over and stopping at the first <code>p &lt; 0.05</code> (<b>peeking</b>) makes the false-positive rate much higher than 5%. A <b>Thompson-sampling bandit</b> lowers regret, but it does not give a clean test.</p>",
    pro: {
      math: "<p><code>z = (p̂<sub>B</sub> − p̂<sub>A</sub>) / √(p̂(1−p̂)(1/n<sub>A</sub> + 1/n<sub>B</sub>))</code>, <code>p = 2(1 − Φ(|z|))</code>.</p><p><code>n = (z<sub>1−α/2</sub>√(2p̄(1−p̄)) + z<sub>1−β</sub>√(p<sub>1</sub>q<sub>1</sub> + p<sub>2</sub>q<sub>2</sub>))² / (p<sub>2</sub> − p<sub>1</sub>)²</code> per group. Thompson: draw <code>θ<sub>k</sub> ~ Beta(1 + x<sub>k</sub>, 1 + n<sub>k</sub> − x<sub>k</sub>)</code> and play the arm with the larger θ.</p>",
      notes: [
        "10% → 12% at α = 0.05 and 80% power needs about 3,841 users per group; halving the effect needs about 4 times as many.",
        "With 40 interim looks, stopping at the first p &lt; 0.05 gives roughly 25–30% false positives in A/A tests.",
        "If you need to stop early, use group-sequential boundaries (Pocock, O'Brien–Fleming) or always-valid tests (mSPRT).",
        "Bandits cut regret, but adaptive allocation biases naive estimates and the z-test.",
      ],
      code: `import numpy as np
from statsmodels.stats.proportion import proportions_ztest
from statsmodels.stats.power import NormalIndPower
from statsmodels.stats.proportion import proportion_effectsize

h = proportion_effectsize(0.12, 0.10)
print("n per group:", NormalIndPower().solve_power(h, alpha=0.05, power=0.8))

rng = np.random.default_rng(0); peek = fixed = 0
for _ in range(200):                      # A/A tests
    a = rng.random((2, 1000)) < 0.10
    ps = [proportions_ztest(a[:, :n].sum(1), [n, n])[1] for n in range(25, 1001, 25)]
    peek += min(ps) < 0.05; fixed += ps[-1] < 0.05
print("peeking FPR", peek / 200, "fixed FPR", fixed / 200)`,
      read: [
        ["A/B testing (Wikipedia)", "https://en.wikipedia.org/wiki/A/B_testing"],
        ["Thompson sampling (Wikipedia)", "https://en.wikipedia.org/wiki/Thompson_sampling"],
        ["statsmodels: proportions_ztest", "https://www.statsmodels.org/stable/generated/statsmodels.stats.proportion.proportions_ztest.html"],
      ],
    },
  },
});
window.MODELS_PART = Object.assign(window.MODELS_PART || {}, {
  "ops-abtest": { name: "A fair race", real: "Two-proportion z-test, sample-size planning and a Thompson-sampling bandit", icon: "flag",
    kid: "Two models race for real players. A coin flip decides who sees which, so the race is fair. Then maths tells us whether the gap is real or just luck.",
    learn: ["Work out how many players you need before you start.", "Send each player to A or B at random and count the clicks.", "Look once at the end: is p below 0.05? Peeking early lets luck fool you."] },
});

// ---- ops-deploy ----
// Level content for lesson "ops-deploy" (chapter "mlops"). Merge into js/levels/mlops.js.
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "ops-deploy": {
    mid: "A model's life is a pipeline: data → training → <b>offline evaluation</b> → a <b>model registry</b> (versions with metrics, data hash and hyperparameters) → <b>deployment</b> → <b>monitoring</b> → <b>rollback</b>. Offline scores can lie (<b>data leakage</b>, <b>training/serving skew</b>), so careful teams ship with a <b>canary</b>: a slice p of traffic first, rolled back automatically if an <b>SLO</b> is breached. Exposure to a bad model is roughly <code>users hurt ≈ p × N × time-to-detect</code>, so small slices and automated rollback shrink the damage.",
    pro: {
      math: "<p>Expected harm of a bad candidate: <code>H = p · λ · (T<sub>detect</sub> + T<sub>rollback</sub>)</code> for traffic share p and request rate λ. Big-bang has p = 1 and a human T<sub>detect</sub>; a canary has small p and automated T<sub>detect</sub>, but the accuracy proxy from n = f·p·λ labels per hour has standard error <code>√(a(1−a)/n)</code>, so a tiny p makes alarms noisy (false rollbacks).</p><p>Auto-rollback rule in the demo: roll back if the candidate slice breaks any SLO for k = 3 consecutive hours: <code>err &gt; ε ∨ p95 &gt; τ ∨ acc &lt; α</code>.</p>",
      notes: [
        "Offline evaluation should use a <b>time-based holdout</b>; a reused validation set gets overfit by model selection, and leakage only shows on genuinely later data.",
        "<b>Training/serving skew</b> (features computed differently online) passes every offline test; only online exposure (canary, shadow) catches it. Feature stores exist largely to prevent it.",
        "<b>Shadow</b> deploys mirror traffic with zero user impact but cost extra compute and cannot measure user feedback; <b>blue/green</b> gives instant rollback but full exposure.",
        "A registry entry (MLflow, Vertex, SageMaker) should pin code version, data hash, params and metrics so any version can be reproduced or restored.",
        "Monitor tail latency (p95/p99), not just the mean, and validate input data (nulls, schema) before it reaches the model.",
      ],
      code: `import mlflow, numpy as np
from sklearn.ensemble import GradientBoostingClassifier
from sklearn.datasets import make_classification

X, y = make_classification(2000, random_state=0)
Xtr, ytr, Xte, yte = X[:1500], y[:1500], X[1500:], y[1500:]   # time-ordered split

with mlflow.start_run() as run:
    params = {"learning_rate": 0.1, "max_depth": 3}
    model = GradientBoostingClassifier(**params).fit(Xtr, ytr)
    acc = model.score(Xte, yte)
    mlflow.log_params(params); mlflow.log_metric("holdout_acc", acc)
    mlflow.sklearn.log_model(model, "model", registered_model_name="factory")

# canary check: roll back if the live slice breaks the SLO 3 hours running
def should_rollback(hourly_acc, slo=0.75, k=3):
    return any(all(a < slo for a in hourly_acc[i:i + k]) for i in range(len(hourly_acc) - k + 1))
print(acc, should_rollback([0.81, 0.62, 0.60, 0.61]))`,
      read: [
        ["MLOps (Wikipedia)", "https://en.wikipedia.org/wiki/MLOps"],
        ["Feature toggle / canary releases (Wikipedia)", "https://en.wikipedia.org/wiki/Feature_toggle"],
      ],
    },
  },
});
window.MODELS_PART = Object.assign(window.MODELS_PART || {}, {
  "ops-deploy": { name: "A model factory", real: "MLOps lifecycle: training pipeline, eval gate, model registry, canary / shadow / blue-green deployment, SLO monitoring and automated rollback (simulation)", icon: "cpu", kid: "Not one model but the whole factory around it. New models are made, tested, put on a shelf, tried on a few users first, watched on a dashboard, and pulled back fast if they misbehave.", learn: ["Make a new model and test it on fresh data it has never seen.", "Ship it to a few users first and watch errors, speed and thumbs-ups.", "If an alarm line is crossed, roll back automatically; if all is calm, give it to everyone."] },
});

// ---- ops-quant ----
// Level content for lesson "ops-quant" (chapter "mlops"). Merge into js/levels/mlops.js.
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "ops-quant": {
    mid: "<b>Quantisation</b> stores weights (and optionally activations) as b-bit integers plus a <b>scale</b>: <code>ŵ = s · round(w / s)</code>. Going from float32 to <b>int8</b> makes a model 4× smaller and usually faster with almost no accuracy loss; below 4 bits accuracy falls off a cliff unless you use <b>per-channel</b> scales or <b>quantisation-aware training</b> (QAT), which fine-tunes through the rounding with a <b>straight-through estimator</b>.",
    pro: {
      math: "<p>Symmetric: <code>s = max|w| / (2<sup>b−1</sup> − 1)</code>, <code>q = clamp(round(w/s), −Q, Q)</code>. Asymmetric (affine): <code>s = (max − min)/(2<sup>b</sup> − 1)</code>, <code>z = round(−min/s)</code>, <code>ŵ = s(q − z)</code>.</p><p>For uniform rounding the error is roughly uniform on [−s/2, s/2], so <code>E[(w − ŵ)²] ≈ s²/12</code>: each bit removed doubles s and quadruples the error. QAT forward-passes ŵ but uses <code>∂L/∂w ≈ ∂L/∂ŵ</code> (STE).</p>",
      notes: [
        "Per-channel scales (one per output row) cut error when rows have very different ranges, at the cost of a few extra scale values.",
        "Activations need calibrated ranges (min/max, percentile or MSE on sample data) for static int8; dynamic quantisation computes them at run time.",
        "Biases are usually kept in int32 and accumulations done in int32, then requantised.",
        "ONNX Runtime, PyTorch and TFLite all ship int8 tooling; LLMs use 4-bit weight-only schemes (GPTQ, AWQ, NF4).",
        "The Live AI Lab's q8 ONNX models are 8-bit quantised, which is why their scores differ slightly from full-precision ones.",
      ],
      code: `import numpy as np

def quantise(w, bits, per_channel=False):
    qmax = 2 ** (bits - 1) - 1
    m = np.abs(w).max(axis=1, keepdims=True) if per_channel else np.abs(w).max()
    s = m / qmax
    q = np.clip(np.round(w / s), -qmax, qmax).astype(np.int32)
    return q * s                                  # dequantised weights

rng = np.random.default_rng(0)
w = rng.normal(size=(24, 24)) * rng.uniform(0.1, 2, size=(24, 1))   # rows with different ranges
for b in (8, 4, 3, 2):
    for pc in (False, True):
        err = np.mean((w - quantise(w, b, pc)) ** 2)
        print(f"{b}-bit per_channel={pc}: mse={err:.5f}")`,
      read: [
        ["Quantization and Training of Neural Networks for Efficient Integer-Arithmetic-Only Inference (Jacob et al., 2018)", "https://arxiv.org/abs/1712.05877"],
        ["Quantization (signal processing) (Wikipedia)", "https://en.wikipedia.org/wiki/Quantization_(signal_processing)"],
        ["ONNX Runtime: quantize ONNX models", "https://onnxruntime.ai/docs/performance/model-optimizations/quantization.html"],
      ],
    },
  },
});
window.MODELS_PART = Object.assign(window.MODELS_PART || {}, {
  "ops-quant": { name: "A shrinkable brain", real: "Small MLP (2-24-24-1, tanh) with post-training uniform quantisation (per-tensor / per-channel, symmetric / affine) and quantisation-aware training with a straight-through estimator", icon: "zap", kid: "A small brain that learned a spiral with long, exact numbers. The shrink ray rounds every number to a ruler with only a few marks, so it takes far less space, and practising while shrunk helps it stay smart.", learn: ["Train the brain with full 32-bit numbers.", "Round every wire to the nearest mark on a short ruler (8, 4, 3 or 2 bits).", "If it got confused, practise a little while shrunk so the wires settle on the marks."] },
});
