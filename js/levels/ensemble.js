// Level content for chapter "ensemble": intermediate (mid) and advanced (pro) explanations.
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "@ensemble": {
    mid: "<p>An <b>ensemble</b> combines many <b>base learners</b> into one prediction. <b>Bagging</b> trains them independently on resampled data and averages, which mainly cuts <b>variance</b>; <b>boosting</b> trains them one after another on what the team still gets wrong, which mainly cuts <b>bias</b>. Gradient-boosted trees (XGBoost, LightGBM, CatBoost) are still the default strong model for tabular data.</p>",
    pro: "<p>Everything here hangs on the <b>bias–variance decomposition</b>. Averaging B models of variance σ² with pairwise correlation ρ gives <code>Var = ρσ² + (1 − ρ)σ²/B</code>, so bagging and random forests win by decorrelating low-bias learners. Boosting is <b>forward stagewise additive modelling</b>: <code>F<sub>m</sub>(x) = F<sub>m−1</sub>(x) + ν h<sub>m</sub>(x)</code>, each h<sub>m</sub> a step that lowers <code>Σ<sub>i</sub> L(y<sub>i</sub>, F(x<sub>i</sub>))</code>; AdaBoost is the exponential-loss case, gradient boosting the general one, XGBoost adds a second-order step and explicit regularisation, CatBoost removes target leakage. Beyond this chapter: stacking, random forests with feature subsampling, LightGBM's histogram and leaf-wise growth, probabilistic boosting (NGBoost) and SHAP for explaining tree ensembles.</p>",
  },
  "ens-wisdom": {
    mid: "Averaging <b>n</b> independent estimates divides the error <b>variance</b> by n, so the typical error of the mean shrinks like <code>1/√n</code>. Averaging does nothing to a <b>bias</b> that every guess shares: <code>MSE = bias² + variance</code>, and only the second term falls. This is Galton's 1907 ox-weight result and the reason ensembles need <b>diverse</b>, independent members, not just many of them.",
    pro: {
      math: "<p>The demo draws each guess as <code>g<sub>i</sub> = T(1 + b + σε<sub>i</sub>)</code>, with true value T, shared relative bias b, noise level σ = 0.3 and <code>ε<sub>i</sub> ~ N(0, 1)</code> i.i.d. The crowd mean <code>ḡ = (1/n) Σ<sub>i</sub> g<sub>i</sub></code> has <code>E[ḡ] − T = Tb</code> and <code>Var(ḡ) = (Tσ)²/n</code>, so</p><p><code>RMSE(ḡ) = T √(b² + σ²/n)</code>, which falls like 1/√n until it hits the floor T|b|.</p><p>If the errors have pairwise correlation ρ instead of being independent, <code>Var(ḡ) = ρs² + (1 − ρ)s²/n</code> with s² the variance of one guess: the variance floors at ρs². A shared bias is the limit of perfectly correlated error.</p>",
      notes: [
        "Cost is O(n) to average; the chart is a Monte Carlo estimate over 300 simulated crowds, so its curve is itself slightly noisy.",
        "Assumes errors are independent and roughly unbiased. Herding, shared information or a common misconception (ρ &gt; 0) caps the gain no matter how big the crowd.",
        "The <b>median</b> is a robust alternative to the mean when a few guesses are wild; the trimmed mean sits in between.",
        "In ML the same arithmetic drives bagging, random forests and <b>deep ensembles</b>: members are made diverse by resampling data, random features or different random initialisations.",
      ],
      code: `import numpy as np

rng = np.random.default_rng(0)
T, sigma = 500.0, 0.3

def crowd_rmse(n, b, trials=300):
    eps = rng.standard_normal((trials, n))
    guesses = T * (1 + b + sigma * eps)
    return np.sqrt(((guesses.mean(axis=1) - T) ** 2).mean())

for b in (0.0, 0.1):
    for n in (1, 10, 100, 1000):
        theory = T * np.sqrt(b**2 + sigma**2 / n)
        print(f"b={b} n={n:4d} rmse={crowd_rmse(n, b):6.1f} theory={theory:6.1f}")`,
      read: [
        ["Wisdom of the crowd (Wikipedia)", "https://en.wikipedia.org/wiki/Wisdom_of_the_crowd"],
        ["Bias–variance tradeoff (Wikipedia)", "https://en.wikipedia.org/wiki/Bias%E2%80%93variance_tradeoff"],
      ],
    },
  },
  "ens-bagging": {
    mid: "<b>Bagging</b> (bootstrap aggregating) draws a <b>bootstrap sample</b> of n rows with replacement for each tree, grows a deep <b>CART</b> tree on it, and lets all trees take a <b>majority vote</b>. Each bootstrap misses about 36.8% of rows (<code>(1 − 1/n)<sup>n</sup> ≈ e<sup>−1</sup></code>), and scoring each row with only the trees that missed it gives the <b>out-of-bag (OOB) error</b>, a nearly free estimate of test error. Averaging cuts the variance of deep trees; it cannot fix the bias of shallow stumps.",
    pro: {
      math: "<p>For bootstrap samples D<sub>1</sub> … D<sub>B</sub> and trees h<sub>b</sub> fitted to them, the bagged classifier is <code>Ĥ(x) = argmax<sub>k</sub> Σ<sub>b</sub> 1[h<sub>b</sub>(x) = k]</code>. Each split minimises the weighted <b>Gini impurity</b> <code>G = 1 − Σ<sub>k</sub> p<sub>k</sub>²</code> of the children, where p<sub>k</sub> is the share of class k in a node.</p><p>A row is left out of a bootstrap with probability <code>(1 − 1/n)<sup>n</sup> → e<sup>−1</sup> ≈ 0.368</code>. The <b>OOB prediction</b> for row i uses only <code>{b : i ∉ D<sub>b</sub>}</code>, about 0.37B trees. With per-tree variance σ² and between-tree correlation ρ, the vote's variance is roughly <code>ρσ² + (1 − ρ)σ²/B</code>, which is why gains flatten after a few dozen trees.</p>",
      notes: [
        "Training is O(B · n log n · d) for B trees, n rows, d features, and is embarrassingly parallel; prediction is O(B · depth).",
        "Helps unstable, low-bias learners (deep trees, k-NN with small k). Stable or high-bias learners (stumps, linear models) gain little.",
        "OOB error is measured against the labels as given; with flipped labels, as in the demo, it is scored against the noisy labels, like the fresh dots.",
        "<b>Random forests</b> add a random subset of features at each split (<code>max_features</code>) to lower ρ; with only two features, as in the demo, that reduces to plain bagging.",
        "Useful knobs: <code>n_estimators</code> (more never hurts accuracy, only time), <code>max_samples</code>, <code>max_depth</code> / <code>min_samples_leaf</code>.",
      ],
      code: `from sklearn.datasets import make_moons
from sklearn.ensemble import BaggingClassifier
from sklearn.tree import DecisionTreeClassifier

X, y = make_moons(n_samples=520, noise=0.25, random_state=0)
Xtr, ytr, Xte, yte = X[:120], y[:120], X[120:], y[120:]

single = DecisionTreeClassifier(random_state=0).fit(Xtr, ytr)
bag = BaggingClassifier(DecisionTreeClassifier(), n_estimators=50,
                        oob_score=True, random_state=0).fit(Xtr, ytr)

print("single tree test acc:", single.score(Xte, yte))
print("bagged test acc:     ", bag.score(Xte, yte))
print("OOB estimate:        ", bag.oob_score_)`,
      read: [
        ["Bootstrap aggregating (Wikipedia)", "https://en.wikipedia.org/wiki/Bootstrap_aggregating"],
        ["scikit-learn user guide: Bagging and random forests", "https://scikit-learn.org/stable/modules/ensemble.html"],
      ],
    },
  },
  "ens-boost": {
    mid: "<b>AdaBoost</b> builds a strong classifier from <b>weak learners</b>, here depth-1 <b>decision stumps</b>. Each round fits the stump with the lowest <b>weighted error</b> ε, gives it a vote <code>α = ½ ln((1 − ε)/ε)</code>, then raises the weights of the dots it got wrong. The final model is <code>sign(Σ α<sub>t</sub> h<sub>t</sub>(x))</code>; boosting reduces <b>bias</b> by adding simple pieces into a complex boundary.",
    pro: {
      math: "<p>Labels <code>y<sub>i</sub> ∈ {−1, +1}</code>, weights start at <code>w<sub>i</sub> = 1/n</code>. In round t, fit stump h<sub>t</sub> minimising <code>ε<sub>t</sub> = Σ<sub>i</sub> w<sub>i</sub> 1[h<sub>t</sub>(x<sub>i</sub>) ≠ y<sub>i</sub>]</code>, set <code>α<sub>t</sub> = ½ ln((1 − ε<sub>t</sub>)/ε<sub>t</sub>)</code>, update <code>w<sub>i</sub> ← w<sub>i</sub> exp(−α<sub>t</sub> y<sub>i</sub> h<sub>t</sub>(x<sub>i</sub>))</code> and renormalise to sum 1. Output <code>H(x) = sign(F(x))</code>, <code>F(x) = Σ<sub>t</sub> α<sub>t</sub> h<sub>t</sub>(x)</code>.</p><p>This is forward stagewise minimisation of the <b>exponential loss</b> <code>Σ<sub>i</sub> exp(−y<sub>i</sub> F(x<sub>i</sub>))</code>; α<sub>t</sub> is the exact line-search step. Training error is bounded by <code>Π<sub>t</sub> 2√(ε<sub>t</sub>(1 − ε<sub>t</sub>))</code>, which falls exponentially while every ε<sub>t</sub> &lt; ½. The demo clamps ε strictly inside (0, ½) to keep α finite.</p>",
      notes: [
        "Each round costs O(d · n log n) to sort and scan thresholds (O(d · n) with presorting); T rounds are strictly sequential.",
        "Stumps make F a sum of one-feature functions (an additive model). The demo's circle, <code>x² + y² &lt; r²</code>, is exactly such a sum, so stumps can carve it.",
        "On clean data test error often keeps falling after training error hits zero, explained by growing <b>margins</b> <code>yF(x)/Σα</code>.",
        "The exponential loss grows without bound on a misclassified point, so mislabelled data get huge weights: AdaBoost is fragile under label noise (next lesson).",
        "In scikit-learn: <code>AdaBoostClassifier(DecisionTreeClassifier(max_depth=1))</code>; tune <code>n_estimators</code> and <code>learning_rate</code>.",
      ],
      code: `import numpy as np

rng = np.random.default_rng(0)
X = rng.random((90, 2))
y = np.where(((X - 0.5) ** 2).sum(1) < 0.33**2, 1, -1)
w = np.full(len(y), 1 / len(y))
stumps = []
for t in range(40):
    best = None
    for j in range(2):
        for thr in np.unique(X[:, j]):
            for s in (1, -1):
                pred = np.where(X[:, j] < thr, s, -s)
                err = w[pred != y].sum()
                if best is None or err < best[0]:
                    best = (err, j, thr, s, pred)
    err, j, thr, s, pred = best
    err = np.clip(err, 1e-10, 0.5 - 1e-10)
    alpha = 0.5 * np.log((1 - err) / err)
    w = w * np.exp(-alpha * y * pred)
    w /= w.sum()
    stumps.append((alpha, j, thr, s))
F = sum(a * np.where(X[:, j] < thr, s, -s) for a, j, thr, s in stumps)
print("train accuracy:", (np.sign(F) == y).mean())`,
      read: [
        ["AdaBoost (Wikipedia)", "https://en.wikipedia.org/wiki/AdaBoost"],
        ["scikit-learn: AdaBoost", "https://scikit-learn.org/stable/modules/ensemble.html#adaboost"],
      ],
    },
  },
  "ens-compare": {
    mid: "<b>Bagging</b> averages <b>low-bias, high-variance</b> learners trained in parallel, so it mainly lowers variance. <b>Boosting</b> fits learners in sequence to the weighted mistakes, so it mainly lowers bias, but its <b>exponential loss</b> keeps raising the weight of mislabelled points. Under <b>label noise</b>, unregularised boosting run for many rounds <b>overfits</b>; bagging is robust because no single point can dominate.",
    pro: {
      math: "<p>Bagging: <code>Ĥ(x) = mode{h<sub>b</sub>(x)}</code> over B depth-8 CART trees fitted to bootstrap samples. Boosting: discrete AdaBoost <code>F(x) = Σ<sub>t</sub> α<sub>t</sub> h<sub>t</sub>(x)</code> with depth-3 trees, minimising <code>Σ<sub>i</sub> exp(−y<sub>i</sub>F(x<sub>i</sub>))</code>.</p><p>A flipped label has <code>y<sub>i</sub>F(x<sub>i</sub>) &lt; 0</code> once the model learns the true pattern, so its weight <code>w<sub>i</sub> ∝ exp(−y<sub>i</sub>F(x<sub>i</sub>))</code> grows exponentially with the rounds and later trees bend the boundary around it. In bagging every row appears in a bootstrap with probability about 0.632 regardless of how hard it is.</p><p>The logistic loss <code>ln(1 + e<sup>−yF</sup>)</code> grows only linearly for large negative margins, which is why gradient boosting with log loss is more noise-tolerant.</p>",
      notes: [
        "Bagged trees train in parallel; boosting rounds are sequential, though each tree's split search can be parallelised (XGBoost, LightGBM).",
        "Remedies for boosting under noise: <b>early stopping</b> on a validation set, shrinkage (<code>learning_rate</code> &lt; 1), shallower trees, row subsampling, or a robust loss.",
        "Test accuracy is scored against the true class of fresh points, so it shows real generalisation, not fit to noise.",
        "With one seed the comparison is noisy: average over several datasets or use cross-validation before drawing conclusions.",
        "On clean tabular data, well-regularised gradient boosting usually beats bagging; the trade-off, not the winner, is the point.",
      ],
      code: `import numpy as np
from sklearn.datasets import make_moons
from sklearn.ensemble import AdaBoostClassifier, BaggingClassifier
from sklearn.tree import DecisionTreeClassifier

rng = np.random.default_rng(0)
Xtr, ytr = make_moons(150, noise=0.2, random_state=1)
Xte, yte = make_moons(500, noise=0.2, random_state=2)
flip = rng.random(len(ytr)) < 0.2  # 20% wrong labels in training only
ytr = np.where(flip, 1 - ytr, ytr)

bag = BaggingClassifier(DecisionTreeClassifier(max_depth=8), n_estimators=100,
                        random_state=0).fit(Xtr, ytr)
ada = AdaBoostClassifier(DecisionTreeClassifier(max_depth=3), n_estimators=200,
                         random_state=0).fit(Xtr, ytr)
print("bagging test acc:", bag.score(Xte, yte))
for t, acc in enumerate(ada.staged_score(Xte, yte), 1):
    if t in (5, 20, 50, 200):
        print(f"adaboost after {t:3d} rounds: {acc:.3f}")`,
      read: [
        ["Ensemble learning (Wikipedia)", "https://en.wikipedia.org/wiki/Ensemble_learning"],
        ["scikit-learn: Ensembles user guide", "https://scikit-learn.org/stable/modules/ensemble.html"],
      ],
    },
  },
  "ens-gbm": {
    mid: "<b>Gradient boosting</b> starts from the mean and repeatedly fits a small <b>regression tree</b> to the <b>pseudo-residuals</b>, the negative gradient of the loss. For squared loss these are just <code>y − F(x)</code>. Only a fraction ν (the <b>learning rate</b> or <b>shrinkage</b>) of each tree is added: <code>F ← F + ν·h</code>. Smaller ν needs more trees but usually generalises better; tree depth sets how many features can interact.",
    pro: {
      math: "<p>Model: <code>F<sub>M</sub>(x) = F<sub>0</sub> + ν Σ<sub>m=1</sub><sup>M</sup> h<sub>m</sub>(x)</code>, with <code>F<sub>0</sub> = ȳ</code>. In round m compute pseudo-residuals <code>r<sub>i</sub> = −∂L(y<sub>i</sub>, F)/∂F |<sub>F = F<sub>m−1</sub>(x<sub>i</sub>)</sub></code> and fit a regression tree h<sub>m</sub> to <code>(x<sub>i</sub>, r<sub>i</sub>)</code> by least squares.</p><p>For <code>L = ½(y − F)²</code>, <code>r<sub>i</sub> = y<sub>i</sub> − F<sub>m−1</sub>(x<sub>i</sub>)</code>. This is <b>gradient descent in function space</b>: each tree is the best projection of the negative gradient onto what a depth-d tree can express. Other losses give log-loss classification, Huber regression or ranking; AdaBoost is the exponential-loss case. The demo's target is <code>0.55 sin 2πx + 0.25 sin 6πx + 0.4x + N(0, 0.15²)</code>, so RMSE ≈ 0.15 is the floor.</p>",
      notes: [
        "Each round costs one tree fit, O(n log n · d) exact or O(n · d) with histograms; rounds are sequential.",
        "Friedman's rule of thumb: ν ≤ 0.1 with many trees; pick the number of rounds by <b>early stopping</b> on validation loss.",
        "Depth-1 trees give a sum of one-feature step functions; depth d allows up to d-way interactions. Depths 3 to 8 are common in practice.",
        "<b>Stochastic gradient boosting</b> fits each tree on a random subsample of rows (<code>subsample</code> 0.5 to 0.8), adding variance reduction on top.",
        "Libraries: scikit-learn <code>GradientBoostingRegressor</code> / <code>HistGradientBoostingRegressor</code>, XGBoost, LightGBM, CatBoost.",
      ],
      code: `import numpy as np
from sklearn.tree import DecisionTreeRegressor

rng = np.random.default_rng(0)
f = lambda x: 0.55 * np.sin(2 * np.pi * x) + 0.25 * np.sin(6 * np.pi * x) + 0.4 * x
x = rng.random(80); y = f(x) + rng.normal(0, 0.15, 80)
xt = rng.random(400); yt = f(xt) + rng.normal(0, 0.15, 400)

nu, F, Ft = 0.1, np.full(80, y.mean()), np.full(400, y.mean())
for m in range(1, 301):
    r = y - F                                   # negative gradient of squared loss
    h = DecisionTreeRegressor(max_depth=2).fit(x[:, None], r)
    F += nu * h.predict(x[:, None]); Ft += nu * h.predict(xt[:, None])
    if m in (1, 10, 50, 300):
        rmse = np.sqrt(((Ft - yt) ** 2).mean())
        print(f"round {m:3d}: test RMSE {rmse:.3f}")`,
      read: [
        ["Gradient boosting (Wikipedia)", "https://en.wikipedia.org/wiki/Gradient_boosting"],
        ["scikit-learn: Gradient-boosted trees", "https://scikit-learn.org/stable/modules/ensemble.html#gradient-boosting"],
      ],
    },
  },
  "ens-xgb": {
    mid: "<b>XGBoost</b> is gradient boosting with a <b>regularised objective</b> and a second-order (Newton) step using each point's <b>gradient</b> g and <b>hessian</b> h. A leaf's value is <code>w* = −G/(H + λ)</code>, so <b>λ</b> shrinks leaf values; a split is kept only if its gain beats <b>γ</b>; and <b>min_child_weight</b> forbids children with too little hessian mass (for squared loss, too few points). With λ = γ = 0 and min child weight 1 you get the unregularised booster the demo compares against.",
    pro: {
      math: "<p>Objective at round t: <code>Σ<sub>i</sub> l(y<sub>i</sub>, ŷ<sub>i</sub>) + Σ<sub>k</sub> [γT<sub>k</sub> + ½λ‖w<sub>k</sub>‖²]</code>, T<sub>k</sub> the leaf count and w<sub>k</sub> the leaf weights of tree k. A second-order Taylor expansion around the current prediction uses <code>g<sub>i</sub> = ∂l/∂ŷ</code>, <code>h<sub>i</sub> = ∂²l/∂ŷ²</code>.</p><p>For leaf j with <code>G = Σ<sub>i∈j</sub> g<sub>i</sub></code>, <code>H = Σ<sub>i∈j</sub> h<sub>i</sub></code>: optimal weight <code>w* = −G/(H + λ)</code>, and the split gain is</p><p><code>Gain = ½[G<sub>L</sub>²/(H<sub>L</sub> + λ) + G<sub>R</sub>²/(H<sub>R</sub> + λ) − G²/(H + λ)] − γ</code>.</p><p>Splits with Gain ≤ 0 are dropped, and a child needs <code>H ≥ min_child_weight</code>. For squared loss <code>g = ŷ − y</code>, <code>h = 1</code>. The demo uses exact greedy split search on one feature.</p>",
      notes: [
        "Exact greedy search is O(n log n · d) per tree after sorting; <code>tree_method=\"hist\"</code> bins features into ~256 buckets for O(n · d) and is the default.",
        "Main brakes: <code>reg_lambda</code>, <code>gamma</code>, <code>min_child_weight</code>, <code>max_depth</code>, <code>learning_rate</code> (eta), plus <code>subsample</code> and <code>colsample_bytree</code>.",
        "Always pair a small eta with early stopping (<code>early_stopping_rounds</code> with an <code>eval_set</code>).",
        "Real XGBoost also has sparsity-aware default directions for missing values, a parallel C++ core and GPU training. LightGBM is a close cousin with leaf-wise growth.",
      ],
      code: `import numpy as np
import xgboost as xgb

rng = np.random.default_rng(0)
f = lambda x: 0.55 * np.sin(2 * np.pi * x) + 0.25 * np.sin(6 * np.pi * x) + 0.4 * x
x = rng.random((80, 1)); y = f(x[:, 0]) + rng.normal(0, 0.15, 80)
xt = rng.random((400, 1)); yt = f(xt[:, 0]) + rng.normal(0, 0.15, 400)

common = dict(n_estimators=300, learning_rate=0.3, max_depth=4, tree_method="exact")
wild = xgb.XGBRegressor(reg_lambda=0, gamma=0, min_child_weight=1, **common)
tamed = xgb.XGBRegressor(reg_lambda=5, gamma=0.05, min_child_weight=5, **common)
for name, m in [("wild", wild), ("regularised", tamed)]:
    m.fit(x, y)
    rmse = np.sqrt(((m.predict(xt) - yt) ** 2).mean())
    print(f"{name:12s} test RMSE {rmse:.3f}")`,
      read: [
        ["Chen and Guestrin, XGBoost: A Scalable Tree Boosting System (2016)", "https://arxiv.org/abs/1603.02754"],
        ["XGBoost docs: Introduction to boosted trees", "https://xgboost.readthedocs.io/en/stable/tutorials/model.html"],
        ["XGBoost docs: Parameters", "https://xgboost.readthedocs.io/en/stable/parameter.html"],
      ],
    },
  },
  "ens-cat": {
    mid: "<b>Target encoding</b> replaces a category with the average label for that category, but using a row's own label leaks the answer: <b>target leakage</b> causes a <b>prediction shift</b> that hurts most for rare categories. <b>CatBoost</b> uses <b>ordered target statistics</b>: shuffle the rows and encode each one only from rows before it, smoothed towards a prior. The demo then boosts depth-2 trees with log loss on the encoded feature.",
    pro: {
      math: "<p>For a random permutation σ, row k with category x<sub>k</sub> gets</p><p><code>x̂<sub>k</sub> = (Σ<sub>j: σ(j)&lt;σ(k), x<sub>j</sub>=x<sub>k</sub></sub> y<sub>j</sub> + a·p) / (#{j: σ(j)&lt;σ(k), x<sub>j</sub>=x<sub>k</sub>} + a)</code>,</p><p>with prior p (the mean label) and prior strength a (a = 1 in the demo). Greedy encoding includes y<sub>k</sub> itself, so <code>E[x̂<sub>k</sub> | y<sub>k</sub>]</code> differs between train and test; for a category seen once, x̂<sub>k</sub> nearly equals y<sub>k</sub>. Ordered statistics make x̂<sub>k</sub> independent of y<sub>k</sub>. Test rows are encoded from all training rows.</p><p>CatBoost also uses <b>ordered boosting</b> (residuals for row k from a model that never saw k), averages several permutations and grows symmetric (oblivious) trees; the demo shows only the ordered statistics.</p>",
      notes: [
        "Encoding is O(n) per permutation with running sums per category.",
        "Early rows in the permutation get noisy encodings (few predecessors); CatBoost averages over several permutations to reduce that variance.",
        "Alternatives: K-fold target encoding, leave-one-out encoding plus noise. One-hot avoids leakage but explodes with high cardinality.",
        "In CatBoost pass categorical columns via <code>cat_features</code>; it also builds feature combinations of categories automatically.",
        "scikit-learn ≥ 1.3 has <code>TargetEncoder</code>, which uses cross-fitting to avoid the same leak.",
      ],
      code: `import numpy as np
import pandas as pd
from catboost import CatBoostClassifier

rng = np.random.default_rng(0)
def make(n):
    snack = rng.zipf(1.5, n) % 40            # skewed popularity, 40 snacks
    sweet = rng.random(n)
    bonus = np.where(snack < 6, 1.5, 0.0)    # only 6 snacks really matter
    p = 1 / (1 + np.exp(-(6 * (sweet - 0.5) + bonus)))
    return pd.DataFrame({"snack": snack.astype(str), "sweet": sweet}), (rng.random(n) < p).astype(int)

def ordered_ts(cat, y, a=1.0):
    prior, out, s, c = y.mean(), np.empty(len(y)), {}, {}
    for k in rng.permutation(len(y)):        # each row sees only earlier rows
        out[k] = (s.get(cat[k], 0) + a * prior) / (c.get(cat[k], 0) + a)
        s[cat[k]] = s.get(cat[k], 0) + y[k]; c[cat[k]] = c.get(cat[k], 0) + 1
    return out

Xtr, ytr = make(300); Xte, yte = make(1500)
print("ordered TS (first 5):", ordered_ts(Xtr["snack"].values, ytr)[:5].round(2))
model = CatBoostClassifier(depth=2, learning_rate=0.2, iterations=200, verbose=0)
model.fit(Xtr, ytr, cat_features=["snack"])
print("CatBoost test accuracy:", (model.predict(Xte) == yte).mean())`,
      read: [
        ["Prokhorenkova et al., CatBoost: unbiased boosting with categorical features (2018)", "https://arxiv.org/abs/1706.09516"],
        ["CatBoost (Wikipedia)", "https://en.wikipedia.org/wiki/CatBoost"],
      ],
    },
  },
});
