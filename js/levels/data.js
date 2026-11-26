// Level content for chapter "data": intermediate (mid) and advanced (pro) explanations.
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "@data": {
    mid: "<p>Models are only as good as their data. This chapter covers the everyday work of <b>data preparation</b>: cleaning missing and wild values, <b>scaling</b> features, <b>feature engineering</b>, and making sure the <b>sample</b> represents the people the model will be used on.</p>",
    pro: "<p>Each step changes the empirical distribution the model is fitted to: imputation and outlier handling alter the estimator's bias and variance, scaling changes the geometry for distance- and gradient-based methods (conditioning), feature maps φ(x) change the hypothesis class of a linear model, and sampling determines whether P<sub>train</sub>(x, y) matches P<sub>deploy</sub>(x, y). Every transformation must be fitted on training data only to avoid <b>leakage</b> (use pipelines). Beyond: robust estimators, multiple imputation, kernel methods, importance weighting and data documentation (datasheets).</p>",
  },
  "data-clean": {
    mid: "A <b>least-squares</b> line <code>weight = a·height + b</code> is fitted to a messy table. Wild values are flagged with <b>Tukey fences</b> (beyond <code>Q1 − 1.5·IQR</code> or <code>Q3 + 1.5·IQR</code>) and can be dropped or clipped (<b>winsorising</b>). Blanks can be dropped or filled by <b>mean, median or regression imputation</b>. Leaving blanks as 0 is a silent bug. The score is <b>R²</b> on held-out clean rows.",
    pro: {
      math: "<p>OLS slope and intercept: <code>a = cov(x, y) / var(x)</code>, <code>b = ȳ − a x̄</code>. Fit quality <code>R² = 1 − SS<sub>res</sub>/SS<sub>tot</sub></code> (clamped at 0 here) and <code>MAE = (1/n) Σ |y<sub>i</sub> − ŷ<sub>i</sub>|</code>. Squared loss gives outliers quadratic influence, so a single ×5 weight can tilt the line.</p><p>Fences: <code>[Q1 − 1.5·IQR, Q3 + 1.5·IQR]</code>, IQR = Q3 − Q1. Mean imputation preserves the mean but shrinks variance and attenuates covariance; median is robust to outliers; regression imputation preserves the relationship but understates noise.</p>",
      notes: [
        "OLS is O(n) for one feature; quantiles O(n log n) by sorting.",
        "Dropping rows is unbiased only when data are <b>missing completely at random</b> (MCAR); if missingness depends on the target, dropping biases the model.",
        "Fit fences and imputers on the training split only, then apply them to test data.",
        "Robust alternatives to cleaning by hand: Huber or RANSAC regression, median/MAD-based fences.",
        "Multiple imputation and missing-indicator features keep track of uncertainty instead of hiding it.",
      ],
      code: `import numpy as np
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LinearRegression
from sklearn.metrics import r2_score

rng = np.random.default_rng(0)
h = rng.uniform(30, 80, 120); w = 0.4 * h - 5 + rng.normal(0, 2, 120)
w_dirty = w.copy()
w_dirty[rng.choice(120, 8, replace=False)] *= 4           # wild values
w_dirty[rng.choice(120, 10, replace=False)] = np.nan       # blanks

q1, q3 = np.nanpercentile(w_dirty, [25, 75]); iqr = q3 - q1
w_clip = np.clip(w_dirty, q1 - 1.5 * iqr, q3 + 1.5 * iqr)  # winsorise
w_fill = SimpleImputer(strategy="median").fit_transform(w_clip.reshape(-1, 1)).ravel()

h_test = rng.uniform(30, 80, 60); w_test = 0.4 * h_test - 5 + rng.normal(0, 2, 60)
for name, target in [("zeros for blanks", np.nan_to_num(w_dirty)), ("cleaned", w_fill)]:
    m = LinearRegression().fit(h.reshape(-1, 1), target)
    print(name, "R2 =", round(max(0, r2_score(w_test, m.predict(h_test.reshape(-1, 1)))), 3))`,
      read: [
        ["scikit-learn: Imputation of missing values", "https://scikit-learn.org/stable/modules/impute.html"],
        ["Interquartile range (Wikipedia)", "https://en.wikipedia.org/wiki/Interquartile_range"],
        ["Missing data (Wikipedia)", "https://en.wikipedia.org/wiki/Missing_data"],
      ],
    },
  },
  "data-scale": {
    mid: "<b>k-nearest neighbours</b> uses Euclidean distance, so a feature with a big range (income) drowns out a small one (age). <b>Min-max scaling</b> <code>(x − min)/(max − min)</code> and <b>standardisation</b> <code>(x − μ)/σ</code> give every feature a fair say. Scaling also helps <b>gradient descent</b>: unscaled features make a long, thin loss valley that is slow to descend.",
    pro: {
      math: "<p>Euclidean distance <code>d(a, b) = √Σ<sub>j</sub>(a<sub>j</sub> − b<sub>j</sub>)²</code>: each feature contributes in proportion to its squared range. For MSE linear regression the Hessian is <code>H = (2/n)XᵀX</code>; gradient descent is stable for step η &lt; 2/λ<sub>max</sub>, and with η = 1/λ<sub>max</sub> the slowest direction shrinks by a factor <code>(1 − λ<sub>min</sub>/λ<sub>max</sub>)</code> per step. The <b>condition number</b> κ = λ<sub>max</sub>/λ<sub>min</sub> therefore sets the number of steps, roughly O(κ log(1/ε)).</p><p>Standardising columns makes the diagonal of XᵀX/n equal to 1, usually reducing κ dramatically.</p>",
      notes: [
        "Fit scalers on the training set only (here 200 people) and apply to test (300): fitting on all data is <b>leakage</b>.",
        "Min-max is sensitive to outliers (one extreme value squashes the rest); standardisation or robust scaling (median/IQR) is safer.",
        "Need scaling: k-NN, k-means, SVMs, PCA, neural networks, L1/L2-regularised models. Mostly don't: decision trees, random forests, gradient-boosted trees.",
        "Use a <code>Pipeline</code> so cross-validation refits the scaler inside each fold.",
        "Adaptive optimisers (Adam) partly compensate for poor conditioning, but input scaling still helps.",
      ],
      code: `import numpy as np
from sklearn.model_selection import train_test_split
from sklearn.neighbors import KNeighborsClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import MinMaxScaler, StandardScaler

rng = np.random.default_rng(0)
age = rng.uniform(18, 80, 500); income = rng.uniform(10_000, 150_000, 500)
norm = lambda v: (v - v.min()) / (v.max() - v.min())
y = (norm(age) + norm(income) + rng.normal(0, 0.1, 500) > 1).astype(int)
X = np.c_[age, income]
Xtr, Xte, ytr, yte = train_test_split(X, y, train_size=200, random_state=0)

for name, scaler in [("raw", None), ("min-max", MinMaxScaler()), ("z-score", StandardScaler())]:
    steps = [scaler] if scaler else []
    model = make_pipeline(*steps, KNeighborsClassifier(n_neighbors=5)).fit(Xtr, ytr)
    print(f"{name:8s} accuracy {model.score(Xte, yte):.3f}")

for M in (X, StandardScaler().fit_transform(X)):
    print("condition number:", np.linalg.cond(np.c_[M, np.ones(len(M))].T @ np.c_[M, np.ones(len(M))]))`,
      read: [
        ["scikit-learn: Preprocessing data", "https://scikit-learn.org/stable/modules/preprocessing.html"],
        ["Condition number (Wikipedia)", "https://en.wikipedia.org/wiki/Condition_number"],
      ],
    },
  },
  "data-features": {
    mid: "<b>Logistic regression</b> can only draw a straight boundary in its <b>feature space</b>. By adding <b>engineered features</b> such as <code>r = √(x² + y²)</code> (bullseye) or the <b>interaction</b> <code>x·y</code> (corners), the boundary becomes curved in the original picture. Junk features let the model <b>overfit</b>, which only <b>held-out accuracy</b> reveals.",
    pro: {
      math: "<p>Model <code>p(y = 1 | x) = σ(wᵀφ(x) + b)</code>, trained by batch gradient descent on <code>−Σ[y log p + (1−y) log(1−p)] + λ‖w‖²</code> with λ = 0.001 on standardised features. The decision boundary {x : wᵀφ(x) + b = 0} is a hyperplane in φ-space but can be any curve expressible by φ in x-space.</p><p>Bullseye: label <code>x² + y² &lt; 0.75²</code> is linearly separable in φ = (x², y²) or φ = r. Corners: label <code>x·y &gt; 0</code> is separable by the single feature xy. Importance here is <code>|w<sub>j</sub>| / Σ<sub>k</sub>|w<sub>k</sub>|</code> on standardised features.</p>",
      notes: [
        "Cost per epoch O(n·d); adding features grows d, and polynomial expansion of degree p grows d combinatorially.",
        "With d features and few points, junk features fit noise: training accuracy rises while held-out accuracy (400 fresh points) falls.",
        "Weight-share importance is crude: correlated features split or steal credit. Permutation importance or L1 selection are more reliable.",
        "The <b>kernel trick</b> uses φ implicitly; neural networks learn φ themselves.",
        "Domain knowledge (ratios, distances, time since event) is often the most valuable feature engineering.",
      ],
      code: `import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

rng = np.random.default_rng(0)
def make(n):
    X = rng.uniform(-1, 1, (n, 2))
    return X, (X[:, 0] * X[:, 1] > 0).astype(int)      # "corners" pattern

Xtr, ytr = make(200); Xte, yte = make(400)
feats = {
    "x, y": lambda X: X,
    "x, y, x*y": lambda X: np.c_[X, X[:, 0] * X[:, 1]],
    "x, y, x*y + 4 junk": lambda X: np.c_[X, X[:, 0] * X[:, 1], rng.uniform(size=(len(X), 4))],
}
for name, phi in feats.items():
    m = make_pipeline(StandardScaler(), LogisticRegression(C=1000)).fit(phi(Xtr), ytr)
    print(f"{name:20s} train {m.score(phi(Xtr), ytr):.2f}  held-out {m.score(phi(Xte), yte):.2f}")`,
      read: [
        ["scikit-learn: Polynomial and interaction features", "https://scikit-learn.org/stable/modules/preprocessing.html#polynomial-features"],
        ["scikit-learn: Permutation feature importance", "https://scikit-learn.org/stable/modules/permutation_importance.html"],
        ["Feature engineering (Wikipedia)", "https://en.wikipedia.org/wiki/Feature_engineering"],
      ],
    },
  },
  "data-sampling": {
    mid: "<b>Sampling bias</b>: if you only ask people in one neighbourhood (a <b>convenience sample</b>), a <b>k-NN</b> model learns their pattern and guesses blindly elsewhere. <b>Stratified sampling</b> with a quota per group fixes <b>coverage</b>. More data from the same place lowers variance there but cannot fix missing groups, and an overall score can hide large <b>per-group</b> gaps.",
    pro: {
      math: "<p>The risk we care about is <code>R = E<sub>(x,y)~P<sub>deploy</sub></sub>[ℓ(f(x), y)]</code>, but training minimises the empirical risk under P<sub>train</sub>. Under <b>covariate shift</b> (P(x) differs, P(y | x) shared) this can be corrected by importance weights <code>w(x) = P<sub>deploy</sub>(x)/P<sub>train</sub>(x)</code>, but only where P<sub>train</sub>(x) &gt; 0. Here P(y | x) also differs by neighbourhood, so unsampled groups are simply unknown.</p><p>Stratified sampling draws n<sub>g</sub> from each stratum g (equal or proportional to N<sub>g</sub>), so every group has support. Report per-group accuracy <code>acc<sub>g</sub></code> alongside the overall score.</p>",
      notes: [
        "k-NN (k = 5) predicts from the nearest asked people; with no nearby samples, its answer reflects an unrelated group.",
        "Results are deterministic: each neighbourhood uses a fixed seeded order, so \"ask 20\" is always the same 20 people.",
        "Fairness audits compare accuracy or error rates per group, not just the total.",
        "Active learning asks where the model is unsure; importance weighting reweights an existing sample.",
        "Document how data was collected (datasheets for datasets) so users know where the model is valid.",
      ],
      code: `import numpy as np
from sklearn.neighbors import KNeighborsClassifier

rng = np.random.default_rng(0)
centres = np.array([[0, 0], [4, 0], [0, 4], [4, 4]]); angles = [0, 0.8, 1.6, 2.4]
X, y, g = [], [], []
for k, (c, a) in enumerate(zip(centres, angles)):
    P = c + rng.normal(0, 1, (200, 2))
    lab = ((P - c) @ np.array([np.cos(a), np.sin(a)]) > 0).astype(int)
    lab ^= rng.random(200) < 0.05                     # 5% label noise
    X.append(P); y.append(lab); g.append(np.full(200, k))
X, y, g = np.vstack(X), np.concatenate(y), np.concatenate(g)

def evaluate(asked):
    rest = np.setdiff1d(np.arange(len(X)), asked)
    m = KNeighborsClassifier(5).fit(X[asked], y[asked])
    return [round(m.score(X[rest][g[rest] == k], y[rest][g[rest] == k]), 2) for k in range(4)]

convenience = np.where(g == 0)[0][:80]
stratified = np.concatenate([np.where(g == k)[0][:20] for k in range(4)])
print("convenience per-group:", evaluate(convenience))
print("stratified  per-group:", evaluate(stratified))`,
      read: [
        ["Sampling bias (Wikipedia)", "https://en.wikipedia.org/wiki/Sampling_bias"],
        ["Stratified sampling (Wikipedia)", "https://en.wikipedia.org/wiki/Stratified_sampling"],
        ["Gebru et al., Datasheets for Datasets (2018)", "https://arxiv.org/abs/1803.09010"],
      ],
    },
  },
});
