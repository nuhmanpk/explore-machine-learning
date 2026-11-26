// Level content for chapter "prob": intermediate (mid) and advanced (pro) explanations.
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "@prob": {
    mid: "<p><b>Probability</b> is the language ML uses for uncertainty. This chapter covers four core tools: <b>Bayes' rule</b> for updating a belief with evidence, <b>Monte Carlo</b> estimation by random sampling, the <b>central limit theorem</b> and <b>confidence intervals</b> for judging how much to trust an average, and <b>Markov chains</b> for sequences where the next step depends only on the current state.</p>",
    pro: "<p>The common thread is reasoning about distributions rather than single numbers. Bayes' rule <code>p(θ | D) ∝ p(D | θ) p(θ)</code> is the basis of Bayesian inference; Monte Carlo approximates expectations <code>E<sub>p</sub>[f(X)] ≈ (1/n) Σ f(x<sub>i</sub>)</code> with error <code>O(1/√n)</code> regardless of dimension; the CLT explains why that error is Gaussian and gives standard errors <code>σ/√n</code>; and Markov chains <code>π<sub>t+1</sub> = π<sub>t</sub>P</code> underpin PageRank, HMMs and n-gram models. Combining the last two gives <b>Markov chain Monte Carlo</b> (Metropolis–Hastings, Gibbs, HMC), which samples posteriors that Bayes' rule defines but cannot normalise. Beyond: variational inference, probabilistic programming (PyMC, Stan) and calibrated uncertainty in deep learning.</p>",
  },
  "prob-bayes": {
    mid: "<b>Bayes' rule</b> turns a <b>prior</b> P(H) into a <b>posterior</b> P(H | +) after seeing evidence: <code>P(H|+) = P(+|H)·P(H) / P(+)</code>. For a medical test, P(+|H) is the <b>sensitivity</b> and P(+|¬H) the <b>false-positive rate</b>. Ignoring the prior is <b>base-rate neglect</b>: with 1% prevalence, 90% sensitivity and 10% false positives, only about 8% of positives are real. Repeated tests chain: yesterday's posterior is today's prior.",
    pro: {
      math: "<p><code>P(H | +) = P(+ | H) P(H) / [P(+ | H) P(H) + P(+ | ¬H) P(¬H)]</code>, where the denominator is the <b>evidence</b> P(+) by the law of total probability.</p><p><b>Odds form</b>: <code>O(H | +) = O(H) · LR<sub>+</sub></code>, with <code>O = p/(1 − p)</code> and positive likelihood ratio <code>LR<sub>+</sub> = sens/fpr</code>. Example: <code>O = (0.01/0.99) × 9 ≈ 0.091</code>, so <code>P ≈ 0.083</code>. For k positive tests that are <b>conditionally independent given H</b>, <code>O(H | +<sub>1..k</sub>) = O(H) · LR<sub>+</sub><sup>k</sup></code>. The demo's dot grid uses <b>natural frequencies</b>: posterior = true positives / (true positives + false positives).</p>",
      notes: [
        "Exact Bayesian updating is cheap for a binary hypothesis; for continuous parameters the evidence integral is usually intractable, hence conjugate priors, MCMC or variational inference.",
        "Sequential updating assumes conditional independence; repeated tests sharing the same flaw are correlated, so real confidence rises more slowly.",
        "Working in log-odds turns the update into addition: <code>logit P(H|data) = logit P(H) + Σ log LR</code>, which is exactly how naive Bayes spam filters combine words.",
        "Precision of a classifier is this same posterior: with rare positives, even a good model has low precision.",
      ],
      code: `prior, sens, fpr = 0.01, 0.90, 0.10

def update(p, positive=True):
    lh, lnot = (sens, fpr) if positive else (1 - sens, 1 - fpr)
    return lh * p / (lh * p + lnot * (1 - p))

p = prior
for k in range(1, 4):
    p = update(p)                                    # posterior becomes the new prior
    print(f"after positive test {k}: P(H|+) = {p:.3f}")

n = 1000                                             # natural frequencies
tp, fp = n * prior * sens, n * (1 - prior) * fpr
print(f"{tp:.0f} true alarms vs {fp:.0f} false alarms -> {tp / (tp + fp):.1%} real")
odds = prior / (1 - prior) * (sens / fpr)            # odds form
print(f"odds form: {odds / (1 + odds):.3f}")`,
      read: [
        ["Bayes' theorem (Wikipedia)", "https://en.wikipedia.org/wiki/Bayes%27_theorem"],
        ["Base rate fallacy (Wikipedia)", "https://en.wikipedia.org/wiki/Base_rate_fallacy"],
      ],
    },
  },
  "prob-monte": {
    mid: "<b>Monte Carlo</b> methods estimate a quantity by random sampling and counting. Darts thrown uniformly at a unit square land inside the quarter circle with probability π/4, so <code>π ≈ 4 · hits / n</code>. The error shrinks like <code>1/√n</code> whatever the dimension, which is why Monte Carlo is used for hard high-dimensional integrals. Simulating the <b>Monty Hall</b> game the same way confirms that switching wins 2/3 of the time.",
    pro: {
      math: "<p>For <code>X ~ p</code>, the estimator <code>Î<sub>n</sub> = (1/n) Σ<sub>i</sub> f(X<sub>i</sub>)</code> of <code>I = E[f(X)]</code> is unbiased with standard error <code>σ<sub>f</sub>/√n</code>. For π: <code>f = 4 · 1[x² + y² ≤ 1]</code> with <code>(x, y) ~ U[0, 1]²</code>; each dart is Bernoulli(p = π/4), so <code>SD(π̂) = 4√(p(1 − p)/n) ≈ 1.64/√n</code>, a slope of −½ on log–log axes.</p><p>Monty Hall: <code>P(car behind first pick) = 1/3</code>. The host always opens a goat door you did not pick, which carries no information about your pick, so <code>P(win | switch) = 2/3</code>.</p>",
      notes: [
        "Cost O(n) samples; to halve the error you need 4× as many samples, so plain Monte Carlo is slow for high precision.",
        "Variance reduction: importance sampling, control variates, antithetic and stratified sampling; quasi-Monte Carlo (Sobol sequences) can approach O(1/n) in moderate dimensions.",
        "Results depend on a good pseudo-random generator; the demo uses seeded mulberry32 so runs are reproducible, NumPy uses PCG64.",
        "Used for rendering (path tracing), finance (option pricing), physics, Bayesian inference (MCMC) and RL policy evaluation (rollouts).",
      ],
      code: `import numpy as np

rng = np.random.default_rng(0)
for n in (100, 10_000, 1_000_000):
    xy = rng.random((n, 2))
    pi_hat = 4 * ((xy**2).sum(1) <= 1).mean()
    print(f"n={n:>9,}: pi ~ {pi_hat:.4f}  error {abs(pi_hat - np.pi):.4f}  ~1.64/sqrt(n) = {1.64 / np.sqrt(n):.4f}")

games = 100_000
car = rng.integers(0, 3, games); pick = rng.integers(0, 3, games)
# Host opens a goat door you did not pick, so switching wins exactly when the first pick was wrong
print("stay wins:", (pick == car).mean().round(3), " switch wins:", (pick != car).mean().round(3))`,
      read: [
        ["Monte Carlo method (Wikipedia)", "https://en.wikipedia.org/wiki/Monte_Carlo_method"],
        ["Monty Hall problem (Wikipedia)", "https://en.wikipedia.org/wiki/Monty_Hall_problem"],
      ],
    },
  },
  "prob-clt": {
    mid: "The <b>central limit theorem (CLT)</b> says the mean of n independent draws with finite variance is approximately <b>normal</b>, centred on the true mean with <b>standard error</b> <code>σ/√n</code>, whatever the shape of the source. That gives the 95% <b>confidence interval</b> <code>x̄ ± 1.96·s/√n</code>. The <b>bootstrap</b> instead resamples the observed data with replacement and reads the interval off the percentiles of the resampled means, with no formula needed.",
    pro: {
      math: "<p>For i.i.d. X<sub>i</sub> with mean μ and variance <code>σ² &lt; ∞</code>: <code>√n (X̄<sub>n</sub> − μ)/σ → N(0, 1)</code> in distribution. A source with skewness γ gives sample means with skewness <code>γ/√n</code>, so lopsidedness fades slowly. Heavy-tailed sources with infinite variance (e.g. Cauchy) break the theorem.</p><p>Interval: <code>x̄ ± 1.96 s/√n</code>, s the sample standard deviation. Its 95% is a property of the <b>procedure</b> (coverage over repeated samples), not of one realised interval. <b>Percentile bootstrap</b> (Efron, 1979): draw B resamples <code>x*<sup>(b)</sup></code> of size n with replacement, compute <code>x̄*<sup>(b)</sup></code>, take the 2.5th and 97.5th percentiles. The demo uses B = 1,000 (300 in its 200-trial coverage test).</p>",
      notes: [
        "Bootstrap cost is O(B · n) per interval; B = 1,000 to 10,000 is typical for percentiles.",
        "Small n with a skewed source makes both intervals under-cover slightly; BCa or bootstrap-t intervals correct some of this.",
        "The bootstrap shines for statistics without a simple standard-error formula: medians, ratios, AUC, model accuracy differences.",
        "It assumes the sample is i.i.d. and representative; time series need block bootstraps.",
        "In SciPy: <code>scipy.stats.bootstrap</code> supports percentile, basic and BCa methods.",
      ],
      code: `import numpy as np
from scipy import stats

rng = np.random.default_rng(0)
mu, n = 1.0, 20                                   # exponential source: mean 1, sd 1, skewness 2
means = rng.exponential(mu, (10_000, n)).mean(1)
print(f"sd of means {means.std():.3f} (theory {1 / np.sqrt(n):.3f}), "
      f"skew {stats.skew(means):.2f} (theory {2 / np.sqrt(n):.2f})")

cover_f = cover_b = 0
for trial in range(200):
    x = rng.exponential(mu, n)
    half = 1.96 * x.std(ddof=1) / np.sqrt(n)
    cover_f += abs(x.mean() - mu) <= half
    boot = rng.choice(x, (300, n), replace=True).mean(1)   # percentile bootstrap
    lo, hi = np.percentile(boot, [2.5, 97.5])
    cover_b += lo <= mu <= hi
print(f"95% interval coverage: formula {cover_f / 200:.0%}, bootstrap {cover_b / 200:.0%}")`,
      read: [
        ["Central limit theorem (Wikipedia)", "https://en.wikipedia.org/wiki/Central_limit_theorem"],
        ["Bootstrapping (statistics) (Wikipedia)", "https://en.wikipedia.org/wiki/Bootstrapping_(statistics)"],
        ["SciPy: scipy.stats.bootstrap", "https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.bootstrap.html"],
      ],
    },
  },
  "prob-markov": {
    mid: "A <b>Markov chain</b> is a random process with the <b>Markov property</b>: the next state depends only on the current one. It is described by a <b>transition matrix</b> P whose rows sum to 1, and a distribution evolves as <code>π<sub>t+1</sub> = π<sub>t</sub>P</code>. For an irreducible, aperiodic chain this settles to a unique <b>stationary distribution</b> <code>π = πP</code>. An <b>n-gram</b> text model is a Markov chain over words, with probabilities counted from example text.",
    pro: {
      math: "<p>Markov property: <code>P(X<sub>t+1</sub> | X<sub>t</sub>, X<sub>t−1</sub>, …) = P(X<sub>t+1</sub> | X<sub>t</sub>)</code>, with <code>P<sub>ij</sub> = P(X<sub>t+1</sub> = j | X<sub>t</sub> = i)</code>, <code>Σ<sub>j</sub> P<sub>ij</sub> = 1</code>. The stationary distribution is the left eigenvector with eigenvalue 1: <code>πP = π</code>, <code>Σπ<sub>i</sub> = 1</code>. If the chain is <b>irreducible</b> and <b>aperiodic</b>, π is unique and <code>π<sub>0</sub>P<sup>t</sup> → π</code> from any start, at a rate set by the second-largest eigenvalue modulus |λ<sub>2</sub>|.</p><p>Order-k n-gram model: state = last k words, <code>P̂(w | h) = c(h, w) / c(h)</code> from counts (maximum likelihood). Order 1 is a bigram chain, order 2 a trigram chain.</p>",
      notes: [
        "Power iteration costs O(S²) per step for S states (O(nnz) if sparse); the walker's visit frequencies converge to π more slowly than i.i.d. draws because consecutive states are correlated.",
        "An absorbing state or disconnected pieces break uniqueness; periodic chains oscillate instead of converging.",
        "Count-based n-grams see an exponentially growing number of histories as k grows and assign zero probability to unseen ones; smoothing (Kneser–Ney) helps.",
        "Modern language models also output a distribution over the next token, but condition on long contexts with a learned network instead of a count table.",
        "Famous uses: PageRank, hidden Markov models (speech, biology), MCMC sampling, and RL's Markov decision processes.",
      ],
      code: `import numpy as np
from collections import Counter, defaultdict

P = np.array([[0.7, 0.2, 0.1],      # sunny -> sunny, cloudy, rainy
              [0.3, 0.4, 0.3],      # cloudy
              [0.2, 0.3, 0.5]])     # rainy
pi = np.array([1.0, 0.0, 0.0])
for _ in range(50):
    pi = pi @ P                                       # power iteration
vals, vecs = np.linalg.eig(P.T)                       # left eigenvector, eigenvalue 1
stat = np.real(vecs[:, np.argmax(np.real(vals))]); stat /= stat.sum()
print("power iteration", pi.round(4), " eigenvector", stat.round(4))

words = "the cat sat on the mat and the dog sat on the log".split()
nxt = defaultdict(Counter)
for a, b in zip(words, words[1:]):
    nxt[a][b] += 1                                    # bigram counts
rng, w, out = np.random.default_rng(0), "the", ["the"]
for _ in range(10):
    if not nxt[w]:
        break
    cand, counts = zip(*nxt[w].items())
    w = str(rng.choice(cand, p=np.array(counts) / sum(counts))); out.append(w)
print(" ".join(out))`,
      read: [
        ["Markov chain (Wikipedia)", "https://en.wikipedia.org/wiki/Markov_chain"],
        ["Shannon, A Mathematical Theory of Communication (1948) (Wikipedia)", "https://en.wikipedia.org/wiki/A_Mathematical_Theory_of_Communication"],
      ],
    },
  },
});
