// Level content for chapter "sup": intermediate (mid) and advanced (pro) explanations.
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "@sup": {
    mid: "<p><b>Supervised learning</b> learns a mapping from inputs to known answers (<b>labels</b>). For numbers it is <b>regression</b>; for categories it is <b>classification</b>. This chapter covers classic model families (linear models, k-NN, decision trees, Naive Bayes) and the habits that keep them honest: <b>train/test splits</b>, <b>overfitting</b> checks and the right <b>metrics</b>.</p>",
    pro: "<p>Given samples <code>(x<sub>i</sub>, y<sub>i</sub>) ~ P</code>, we pick <code>f ∈ ℱ</code> minimising empirical risk, and judge it by held-out risk. The lessons span parametric models (linear and polynomial regression, logistic regression, multinomial Naive Bayes), non-parametric ones (k-NN) and greedy partitioning (CART, random forests). The recurring theme is the <b>bias–variance trade-off</b>: capacity (degree, depth, 1/k) lowers training error but raises variance, which is controlled by validation, cross-validation, regularisation and ensembling. Beyond this chapter: gradient-boosted trees, kernel methods, calibration and learning theory (VC dimension, PAC bounds).</p>",
  },
  "sup-line": {
    mid: "This is <b>simple linear regression</b>: <code>ŷ = w·x + b</code>, fitted by minimising the <b>mean squared error</b> <code>MSE = (1/n) Σ (ŷ<sub>i</sub> − y<sub>i</sub>)²</code>. The red springs are the <b>residuals</b>. Robo uses <b>gradient descent</b>, stepping each knob against its partial derivative, while the flag shows the exact <b>ordinary least squares</b> answer. Squared error punishes big misses hard, which is why one weird day (an <b>outlier</b>) drags the line.",
    pro: {
      math: "<p>Loss: <code>L(w,b) = (1/n) Σ<sub>i</sub> (w x<sub>i</sub> + b − y<sub>i</sub>)²</code>. Gradients: <code>∂L/∂w = (2/n) Σ (ŷ<sub>i</sub> − y<sub>i</sub>) x<sub>i</sub></code>, <code>∂L/∂b = (2/n) Σ (ŷ<sub>i</sub> − y<sub>i</sub>)</code>. Update: <code>θ ← θ − η ∇L</code>.</p><p>L is a convex quadratic with Hessian <code>H = (2/n) XᵀX</code> (X has a column of ones). Gradient descent converges iff <code>η &lt; 2/λ<sub>max</sub>(H)</code>; the rate depends on the condition number <code>λ<sub>max</sub>/λ<sub>min</sub></code>, which is why the demo centres and scales x internally (a round bowl).</p><p>Closed form (OLS): <code>θ* = (XᵀX)<sup>−1</sup>Xᵀy</code>, i.e. <code>w = cov(x,y)/var(x)</code>, <code>b = ȳ − w x̄</code>.</p>",
      notes: [
        "<b>Cost:</b> one GD step is O(nd); OLS via QR/SVD is O(nd²), fine for small d but replaced by (stochastic) gradient methods when n or d is huge.",
        "<b>Assumptions:</b> linear mean, independent errors with constant variance. Least squares is the maximum-likelihood fit under Gaussian noise, so heavy-tailed noise or outliers distort it.",
        "<b>Robust options:</b> Huber or absolute-error (L1) loss, RANSAC, or simply inspecting residual plots.",
        "<b>Practice:</b> standardise inputs before gradient descent; add ridge (L2) or lasso (L1) penalties when features are many or correlated.",
        "<b>Why GD matters:</b> the identical loop (with autodiff) trains neural networks, where no closed form exists; checkpoints are saved snapshots of θ during training.",
      ],
      code: `import numpy as np

rng = np.random.default_rng(1)
x = rng.uniform(10, 35, 40)                   # temperature
y = 3.0 * x - 20 + rng.normal(0, 6, 40)       # ice creams sold
xs = (x - x.mean()) / x.std()                 # centre and scale: round loss bowl

w, b, eta = 0.0, 0.0, 0.1
for step in range(200):
    err = w * xs + b - y                      # residuals
    w -= eta * 2 * np.mean(err * xs)
    b -= eta * 2 * np.mean(err)

print("GD  slope, intercept:", w / x.std(), b - w * x.mean() / x.std())
print("OLS slope, intercept:", np.polyfit(x, y, 1))
print("MSE:", np.mean((w * xs + b - y) ** 2))`,
      read: [
        ["An Introduction to Statistical Learning, ch. 3 (free PDF)", "https://www.statlearning.com/"],
        ["scikit-learn: Ordinary least squares", "https://scikit-learn.org/stable/modules/linear_model.html#ordinary-least-squares"],
        ["3Blue1Brown: Gradient descent, how neural networks learn", "https://www.3blue1brown.com/lessons/gradient-descent"],
      ],
    },
  },
  "sup-fruit": {
    mid: "<b>k-nearest neighbours</b> is a <b>lazy</b>, <b>instance-based</b> learner: training just stores the examples. To classify a fruit it finds the <b>k</b> closest stored points by <b>Euclidean distance</b> <code>√((x₁−x₂)² + (y₁−y₂)²)</code> and takes a majority vote. Small k gives jagged, noisy <b>decision boundaries</b> (high variance); large k smooths them and can out-vote small classes (high bias).",
    pro: {
      math: "<p>Prediction: <code>ŷ(x) = argmax<sub>c</sub> Σ<sub>i ∈ N<sub>k</sub>(x)</sub> 𝟙[y<sub>i</sub> = c]</code>, where <code>N<sub>k</sub>(x)</code> are the indices of the k training points with smallest <code>‖x − x<sub>i</sub>‖<sub>2</sub></code>. The vote share <code>(1/k) Σ 𝟙[y<sub>i</sub> = c]</code> is a crude estimate of <code>P(c | x)</code> (the tint strength in the demo).</p><p>As n → ∞ with k = 1, the error is at most twice the <b>Bayes error</b> (Cover and Hart, 1967); with k → ∞ and k/n → 0, k-NN is consistent.</p>",
      notes: [
        "<b>Cost:</b> O(1) training, O(nd) per brute-force query and O(nd) memory; k-d trees or ball trees help in low dimensions, approximate nearest-neighbour indexes (HNSW, FAISS) at scale.",
        "<b>Scaling matters:</b> distance mixes units, so standardise features or one feature dominates.",
        "<b>Curse of dimensionality:</b> in high dimensions all points become nearly equidistant and neighbours stop being informative.",
        "<b>Tuning:</b> choose k by cross-validation; odd k avoids ties for two classes; distance-weighted votes soften the boundary.",
        "<b>Modern use:</b> k-NN over learned embeddings powers retrieval, recommendation and few-shot classifiers (see the vision lesson that votes over MobileNet features).",
      ],
      code: `from sklearn.datasets import make_blobs
from sklearn.model_selection import train_test_split
from sklearn.neighbors import KNeighborsClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

# two features (roundness, yellowness), three fruit classes
X, y = make_blobs(n_samples=300, centers=3, cluster_std=1.8, random_state=0)
X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.3, random_state=0)

for k in [1, 3, 7, 15]:
    model = make_pipeline(StandardScaler(), KNeighborsClassifier(n_neighbors=k))
    model.fit(X_tr, y_tr)
    print(f"k={k:2d}  train={model.score(X_tr, y_tr):.2f}  test={model.score(X_te, y_te):.2f}")`,
      read: [
        ["scikit-learn: Nearest Neighbors", "https://scikit-learn.org/stable/modules/neighbors.html"],
        ["k-nearest neighbors algorithm (Wikipedia)", "https://en.wikipedia.org/wiki/K-nearest_neighbors_algorithm"],
      ],
    },
  },
  "sup-forest": {
    mid: "A <b>CART decision tree</b> asks yes/no questions of the form 'is feature ≤ threshold?', choosing each split to minimise <b>Gini impurity</b> <code>G = 1 − Σ p<sub>k</sub>²</code>. <b>Max depth</b> controls complexity: deep trees hit 100% training accuracy but <b>overfit</b>. A <b>random forest</b> trains many trees on <b>bootstrap samples</b> with random feature choices at each split and averages their votes (<b>bagging</b>), which cuts variance.",
    pro: {
      math: "<p>For a node with class proportions <code>p<sub>k</sub></code>, <code>G = 1 − Σ<sub>k</sub> p<sub>k</sub>²</code>. A split into children L, R is scored by the weighted impurity decrease <code>ΔG = G<sub>parent</sub> − (n<sub>L</sub>/n) G<sub>L</sub> − (n<sub>R</sub>/n) G<sub>R</sub></code>; the best axis-aligned threshold is found by sorting each feature. The demo grows <b>best-first</b>: it always splits the leaf with the largest ΔG.</p><p>Random forest: tree <code>t</code> is fit on a bootstrap sample (n draws with replacement) and considers a random feature subset at each split (here one of the two axes). Prediction averages class probabilities: <code>P̂(c|x) = (1/T) Σ<sub>t</sub> P̂<sub>t</sub>(c|x)</code>. If trees have variance σ² and pairwise correlation ρ, the average has variance <code>ρσ² + (1−ρ)σ²/T</code>; feature subsampling lowers ρ.</p>",
      notes: [
        "<b>Cost:</b> building a balanced tree is about O(d n log n); a forest multiplies by T and parallelises trivially. Prediction is O(depth) per tree.",
        "<b>Strengths:</b> no feature scaling needed, handles mixed types and interactions, gives feature importances.",
        "<b>Failure modes:</b> axis-aligned splits approximate diagonal boundaries with staircases; single trees are unstable (small data changes flip the structure); trees cannot extrapolate beyond the training range.",
        "<b>Hyperparameters:</b> max depth, min samples per leaf, number of trees (more never hurts accuracy, only time), max features per split (√d is a common default for classification).",
        "<b>Beyond:</b> gradient-boosted trees (XGBoost, LightGBM, CatBoost) fit trees sequentially to residuals and usually win on tabular data; out-of-bag samples give a free validation estimate for forests.",
      ],
      code: `from sklearn.datasets import make_moons
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split
from sklearn.tree import DecisionTreeClassifier

X, y = make_moons(n_samples=400, noise=0.3, random_state=0)
X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.5, random_state=0)

for depth in [1, 3, 6, 10]:
    tree = DecisionTreeClassifier(max_depth=depth, criterion="gini", random_state=0).fit(X_tr, y_tr)
    print(f"tree depth {depth:2d}: train {tree.score(X_tr, y_tr):.2f}  test {tree.score(X_te, y_te):.2f}")

forest = RandomForestClassifier(n_estimators=15, max_depth=6, max_features=1,
                                bootstrap=True, random_state=0).fit(X_tr, y_tr)
print(f"forest of 15:  train {forest.score(X_tr, y_tr):.2f}  test {forest.score(X_te, y_te):.2f}")`,
      read: [
        ["Breiman, Random Forests (2001), via Wikipedia", "https://en.wikipedia.org/wiki/Random_forest"],
        ["scikit-learn: Decision Trees", "https://scikit-learn.org/stable/modules/tree.html"],
        ["R2D3: A visual introduction to machine learning", "http://www.r2d3.us/visual-intro-to-machine-learning-part-1/"],
      ],
    },
  },
  "sup-overfit": {
    mid: "This is <b>polynomial regression</b> of degree d, fitted by <b>least squares</b>. Training error can only fall as d grows, reaching zero once the curve has as many coefficients as points, but <b>test error</b> is U-shaped. Low degree <b>underfits</b> (high <b>bias</b>); high degree <b>overfits</b> (high <b>variance</b>), chasing the noise. Picking d by test error is <b>validation</b>; remedies for overfitting are more data, <b>regularisation</b> and simpler models.",
    pro: {
      math: "<p>Features <code>φ(x) = [T<sub>0</sub>(x), …, T<sub>d</sub>(x)]</code> (Chebyshev polynomials on x scaled to [−1, 1], which keeps the design matrix well-conditioned). Solve the ridge-stabilised normal equations <code>(ΦᵀΦ + λI) w = Φᵀy</code> with <code>λ = 10<sup>−6</sup></code>. Errors are reported as <code>RMSE = √((1/n) Σ (ŷ<sub>i</sub> − y<sub>i</sub>)²)</code>.</p><p>Bias–variance decomposition of expected test MSE at x: <code>E[(y − f̂(x))²] = Bias[f̂(x)]² + Var[f̂(x)] + σ²</code>, where σ² is irreducible noise. Increasing d lowers bias and raises variance; the optimum sits at the bottom of the U.</p>",
      notes: [
        "<b>Cost:</b> forming and solving the normal equations is O(n d² + d³).",
        "<b>Interpolation:</b> with d + 1 ≥ n the curve passes through every training point (zero training error) and oscillates wildly between them (Runge's phenomenon with a monomial basis).",
        "<b>Model selection:</b> choosing d on the same test set you report on leaks information. Use a validation set or k-fold cross-validation and keep a final untouched test set.",
        "<b>Regularisation:</b> a larger ridge λ shrinks coefficients and smooths the curve without lowering d; lasso (L1) sets some to zero.",
        "<b>Modern twist:</b> very over-parameterised models (deep nets) can show <b>double descent</b>, where test error falls again past the interpolation threshold, helped by implicit regularisation.",
      ],
      code: `import numpy as np
from numpy.polynomial import chebyshev as C

rng = np.random.default_rng(0)
f = lambda x: np.sin(3 * x)
x_tr = rng.uniform(-1, 1, 12); y_tr = f(x_tr) + rng.normal(0, 0.2, 12)
x_te = rng.uniform(-1, 1, 200); y_te = f(x_te) + rng.normal(0, 0.2, 200)
rmse = lambda a, b: np.sqrt(np.mean((a - b) ** 2))

for d in [1, 3, 5, 8, 11]:
    Phi = C.chebvander(x_tr, d)                       # Chebyshev design matrix
    w = np.linalg.solve(Phi.T @ Phi + 1e-6 * np.eye(d + 1), Phi.T @ y_tr)
    tr = rmse(Phi @ w, y_tr)
    te = rmse(C.chebvander(x_te, d) @ w, y_te)
    print(f"degree {d:2d}: train RMSE {tr:.3f}  test RMSE {te:.3f}")`,
      read: [
        ["An Introduction to Statistical Learning, ch. 2 and 5 (free PDF)", "https://www.statlearning.com/"],
        ["Bias–variance tradeoff (Wikipedia)", "https://en.wikipedia.org/wiki/Bias%E2%80%93variance_tradeoff"],
        ["Elements of Statistical Learning, ch. 7 (free PDF)", "https://hastie.su.domains/ElemStatLearn/"],
      ],
    },
  },
  "sup-traintest": {
    mid: "The robot is a <b>1-nearest-neighbour</b> classifier, so it scores 100% on its own training cards: pure <b>memorisation</b>. The only honest estimate of <b>generalisation error</b> comes from a <b>hold-out test set</b> it never saw. Letting test cards leak into training (<b>data leakage</b>) inflates the score to 100% and tells you nothing. One small test set is a noisy estimate, so practitioners use repeated splits or <b>k-fold cross-validation</b>.",
    pro: {
      math: "<p>Test error <code>Ê = (1/m) Σ<sub>j=1..m</sub> 𝟙[f(x<sub>j</sub>) ≠ y<sub>j</sub>]</code> over m held-out points is an unbiased estimate of the true error E, with standard error <code>√(E(1−E)/m)</code>; with m = 20 and E = 0.15 that is about ±0.08, which is why a single split jumps around.</p><p>k-fold CV: split data into k folds <code>F<sub>1..k</sub></code>; <code>CV = (1/k) Σ<sub>i</sub> Err(f<sub>−i</sub>, F<sub>i</sub>)</code>, where <code>f<sub>−i</sub></code> is trained without fold i. Every point is tested once. The two-moons data have Gaussian noise, so even a perfect classifier has a non-zero <b>Bayes error</b>, the ceiling the learning curve approaches.</p>",
      notes: [
        "<b>Cost:</b> k-fold CV costs k model fits; leave-one-out costs n (cheap for k-NN, expensive for deep nets).",
        "<b>Leakage sources:</b> duplicates across splits, preprocessing (scaling, feature selection) fitted on all data, temporal leakage (training on the future), group leakage (same patient in both sets).",
        "<b>Three-way split:</b> train for fitting, validation for choosing hyperparameters, test touched once at the end. Repeated tuning on the test set turns it into a validation set.",
        "<b>Structure-aware splits:</b> stratified splits for imbalanced labels, GroupKFold for grouped data, time-series splits that always test on later data.",
        "<b>At scale:</b> large benchmarks use fixed held-out sets, but reusing them for years causes slow overfitting to the benchmark itself.",
      ],
      code: `from sklearn.datasets import make_moons
from sklearn.model_selection import cross_val_score, train_test_split
from sklearn.neighbors import KNeighborsClassifier

X, y = make_moons(n_samples=100, noise=0.3, random_state=0)
X_fresh, y_fresh = make_moons(n_samples=300, noise=0.3, random_state=1)
knn = KNeighborsClassifier(n_neighbors=1)

X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.3, random_state=0)
knn.fit(X_tr, y_tr)
print("train acc", knn.score(X_tr, y_tr))          # 1.0: memorised
print("test acc ", knn.score(X_te, y_te))          # honest, but noisy
print("fresh acc", knn.score(X_fresh, y_fresh))    # 300 never-seen cards

scores = cross_val_score(knn, X, y, cv=5)          # 5-fold cross-validation
print("5-fold CV", scores.round(2), "mean", scores.mean().round(3))

knn.fit(X, y)                                      # leakage: test cards in training
print("leaky 'test' acc", knn.score(X_te, y_te))   # 1.0, meaningless`,
      read: [
        ["scikit-learn: Cross-validation", "https://scikit-learn.org/stable/modules/cross_validation.html"],
        ["An Introduction to Statistical Learning, ch. 5 (free PDF)", "https://www.statlearning.com/"],
      ],
    },
  },
  "sup-spam": {
    mid: "This is a <b>multinomial Naive Bayes</b> classifier on a <b>bag of words</b>: word counts, order ignored. It is 'naive' because it assumes words are independent given the class, so <code>P(spam | words) ∝ P(spam) · Π P(word | spam)</code>. <b>Laplace smoothing</b> stops an unseen word from zeroing the product, and working in <b>log-odds</b> turns the product into a sum where each word adds its own score. Training is just counting, so it updates instantly with each label.",
    pro: {
      math: "<p>Class-conditional word probabilities with add-one smoothing: <code>P(w | c) = (count(w,c) + 1) / (N<sub>c</sub> + V)</code>, where <code>N<sub>c</sub></code> is the total word count in class c and V the vocabulary size.</p><p>Decision score (log-odds): <code>s = log P(spam)/P(fine) + Σ<sub>w ∈ msg</sub> n<sub>w</sub> · log P(w|spam)/P(w|fine)</code>, with <code>n<sub>w</sub></code> the count of word w in the message (unseen words skipped). Probability: <code>P(spam | msg) = σ(s) = 1/(1 + e<sup>−s</sup>)</code>.</p><p>Naive Bayes is a generative linear classifier in log space; its discriminative counterpart on the same features is logistic regression.</p>",
      notes: [
        "<b>Cost:</b> training is O(total tokens); prediction O(tokens in message). Updates and un-labelling are exact count increments and decrements.",
        "<b>Independence assumption:</b> correlated words ('free', 'prize') are double-counted, making probabilities overconfident even when the ranking is good, so calibrate if you need real probabilities.",
        "<b>Failure modes:</b> misspellings ('fr33') and topic drift (<b>distribution shift</b>) break the word statistics; adversaries adapt, so spam filters retrain continuously.",
        "<b>Practice:</b> tune the smoothing α, use TF-IDF or binary counts, add bigrams; accuracy hides error types, so report precision and recall.",
        "<b>Modern variants:</b> logistic regression or linear SVM on n-grams is a strong baseline; production filters combine text models with sender reputation and transformer classifiers.",
      ],
      code: `from sklearn.feature_extraction.text import CountVectorizer
from sklearn.naive_bayes import MultinomialNB

msgs = ["win a free prize now", "free money click here", "claim your prize today",
        "are we still on for lunch", "see you at football practice", "can you send the notes"]
labels = [1, 1, 1, 0, 0, 0]                        # 1 = spam, 0 = fine

vec = CountVectorizer()                            # bag of lowercase word counts
X = vec.fit_transform(msgs)
nb = MultinomialNB(alpha=1.0).fit(X, labels)       # alpha=1: Laplace smoothing

test = ["free lunch prize", "notes from practice"]
print(nb.predict_proba(vec.transform(test))[:, 1].round(3))

# each word's log-odds score, as colour-coded on the page
scores = nb.feature_log_prob_[1] - nb.feature_log_prob_[0]
for word, s in sorted(zip(vec.get_feature_names_out(), scores), key=lambda t: -t[1])[:5]:
    print(f"{word:10s} {s:+.2f}")`,
      read: [
        ["Jurafsky and Martin, Speech and Language Processing, ch. 4", "https://web.stanford.edu/~jurafsky/slp3/"],
        ["Paul Graham, A Plan for Spam (2002)", "https://paulgraham.com/spam.html"],
        ["scikit-learn: Naive Bayes", "https://scikit-learn.org/stable/modules/naive_bayes.html"],
      ],
    },
  },
  "sup-metrics": {
    mid: "The four boxes form the <b>confusion matrix</b>: TP, FP, FN, TN. <b>Precision</b> <code>TP/(TP+FP)</code> asks how many alarms were real; <b>recall</b> <code>TP/(TP+FN)</code> asks how many real cases were caught. With rare positives, always saying 'no' gives high <b>accuracy</b> and zero recall (the <b>accuracy paradox</b>). Moving the <b>decision threshold</b> trades precision against recall; <b>class weights</b> and cost-based thresholds pick a sensible point.",
    pro: {
      math: "<p><code>Acc = (TP+TN)/N</code>, <code>P = TP/(TP+FP)</code>, <code>R = TPR = TP/(TP+FN)</code>, <code>FPR = FP/(FP+TN)</code>, <code>F1 = 2PR/(P+R)</code>.</p><p>The learner is logistic regression on standardised features, trained by full-batch gradient descent on a weighted log-loss <code>L = −(1/N) Σ c<sub>y<sub>i</sub></sub> [y<sub>i</sub> log p<sub>i</sub> + (1−y<sub>i</sub>) log(1−p<sub>i</sub>)]</code>, where class weight <code>c<sub>1</sub> &gt; c<sub>0</sub></code> up-weights the rare class. Sweeping the threshold t traces the ROC curve (TPR vs FPR) and the precision–recall curve.</p><p>The cost-sensitive threshold minimises <code>cost<sub>FN</sub>·FN(t) + cost<sub>FP</sub>·FP(t)</code>; for calibrated p the Bayes-optimal rule is <code>p &gt; cost<sub>FP</sub>/(cost<sub>FP</sub> + cost<sub>FN</sub>)</code>.</p>",
      notes: [
        "<b>Cost:</b> one sort of the scores gives all thresholds, so ROC and PR curves are O(N log N).",
        "<b>Imbalance:</b> ROC-AUC can look rosy under heavy imbalance because FPR's denominator (TN) is huge; PR curves and average precision depend on prevalence and expose this.",
        "<b>Remedies:</b> class weights, threshold tuning, resampling (undersampling, SMOTE), better features. Reweighting shifts predicted probabilities, so recalibrate if probabilities matter.",
        "<b>Caveat from the page:</b> metrics there are on the training villagers (3 parameters, little overfitting); real projects report on held-out data.",
        "<b>Choose metrics from costs:</b> medical screening favours recall, spam filtering favours precision; macro vs micro averaging matters for multi-class problems.",
      ],
      code: `import numpy as np
from sklearn.datasets import make_classification
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import confusion_matrix, precision_score, recall_score, f1_score
from sklearn.model_selection import train_test_split

X, y = make_classification(n_samples=5000, n_features=2, n_redundant=0,
                           weights=[0.97], class_sep=1.0, random_state=0)
X_tr, X_te, y_tr, y_te = train_test_split(X, y, stratify=y, random_state=0)
print("always 'no' accuracy:", 1 - y_te.mean())

for cw in [None, "balanced"]:
    p = LogisticRegression(class_weight=cw).fit(X_tr, y_tr).predict_proba(X_te)[:, 1]
    for t in [0.3, 0.5]:
        pred = (p > t).astype(int)
        tn, fp, fn, tp = confusion_matrix(y_te, pred).ravel()
        print(f"weights={cw}, t={t}: TP={tp} FP={fp} FN={fn} "
              f"P={precision_score(y_te, pred, zero_division=0):.2f} "
              f"R={recall_score(y_te, pred):.2f} F1={f1_score(y_te, pred):.2f}")`,
      read: [
        ["scikit-learn: Metrics and scoring", "https://scikit-learn.org/stable/modules/model_evaluation.html"],
        ["Precision and recall (Wikipedia)", "https://en.wikipedia.org/wiki/Precision_and_recall"],
      ],
    },
  },
});
