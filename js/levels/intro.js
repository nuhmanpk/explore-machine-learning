// Level content for chapter "intro": intermediate (mid) and advanced (pro) explanations.
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "@intro": {
    mid: "<p>Machine learning means fitting a model's <b>parameters</b> to examples instead of writing the rules by hand. Every model in this course follows the same loop: make a <b>prediction</b>, measure the error with a <b>loss function</b>, and adjust the parameters to reduce it. The real test is <b>generalisation</b>: how well the model does on data it never trained on.</p>",
    pro: "<p>Supervised learning is <b>empirical risk minimisation</b>: choose θ to minimise <code>(1/n) Σ ℓ(f<sub>θ</sub>(x<sub>i</sub>), y<sub>i</sub>)</code> over a training sample, hoping it approximates the expected risk on the data distribution. The intro lesson uses the simplest probabilistic classifier, logistic regression trained by SGD on cross-entropy; later chapters swap in richer hypothesis classes (trees, neural networks), drop labels (clustering, PCA) or replace labels with rewards (reinforcement learning). Beyond this lie questions of capacity, regularisation and distribution shift, which decide whether low training loss means anything.</p>",
  },
  "intro-ml": {
    mid: "Robo is a <b>logistic regression</b> classifier. Each monster is a <b>feature vector</b> <code>x = [size, blueness, spikiness, eyes]</code>, and Robo outputs <code>p = σ(w·x + b)</code>, a probability of 'friendly'. After every example it takes one <b>stochastic gradient descent</b> step on the <b>cross-entropy loss</b>, nudging each weight by <code>η(p − y)x</code>. Accuracy is measured on 60 held-out monsters, so it tests <b>generalisation</b>, not memory.",
    pro: {
      math: "<p>Model: <code>p(y=1 | x) = σ(z)</code>, <code>z = w·x + b</code>, with <code>σ(z) = 1/(1 + e<sup>−z</sup>)</code>, <code>x ∈ [0,1]<sup>4</sup></code>, <code>w ∈ ℝ<sup>4</sup></code>, <code>b ∈ ℝ</code>.</p><p>Loss per example (binary cross-entropy / negative log-likelihood): <code>ℓ = −[y log p + (1−y) log(1−p)]</code>. Because <code>σ′ = σ(1−σ)</code>, the gradient simplifies to <code>∇<sub>w</sub>ℓ = (p − y)x</code>, <code>∂ℓ/∂b = p − y</code>.</p><p>SGD update with learning rate η: <code>w ← w − η(p − y)x</code>, <code>b ← b − η(p − y)</code>. The decision boundary <code>w·x + b = 0</code> is a hyperplane, so only linearly separable rules (like 'big AND blue') can be learned exactly; XOR cannot.</p>",
      notes: [
        "<b>Cost:</b> O(d) per SGD step and O(d) memory for d features; prediction is a single dot product.",
        "<b>Assumption:</b> the log-odds are linear in the features. Interactions (XOR, 'big but not blue unless spiky') need hand-made feature crosses or a neural network.",
        "<b>Convexity:</b> cross-entropy is convex in (w, b), so there are no bad local minima; on perfectly separable data the weights grow without bound unless you add L2 regularisation or stop early.",
        "<b>Practice:</b> standardise features, tune η (or use L-BFGS as scikit-learn does), and add an L2 penalty <code>λ‖w‖²</code> (scikit-learn's <code>C = 1/λ</code>).",
        "<b>Scale:</b> the same model with sparse features (click-through prediction, spam) handles billions of examples; softmax regression generalises it to many classes.",
      ],
      code: `import numpy as np

rng = np.random.default_rng(0)
X = rng.random((300, 4))                        # size, blueness, spikiness, eyes in [0, 1]
y = ((X[:, 0] > 0.5) & (X[:, 1] > 0.5)).astype(float)   # friendly = big AND blue
sigmoid = lambda z: 1 / (1 + np.exp(-z))

w, b, eta = np.zeros(4), 0.0, 0.5
for epoch in range(50):
    for i in rng.permutation(240):              # first 240 monsters = training set
        p = sigmoid(X[i] @ w + b)
        w -= eta * (p - y[i]) * X[i]            # SGD step on cross-entropy
        b -= eta * (p - y[i])

test_acc = ((sigmoid(X[240:] @ w + b) > 0.5) == y[240:]).mean()
print("weights", w.round(2), "bias", round(b, 2), "test accuracy", test_acc)`,
      read: [
        ["scikit-learn: Logistic regression", "https://scikit-learn.org/stable/modules/linear_model.html#logistic-regression"],
        ["An Introduction to Statistical Learning, ch. 4 (free PDF)", "https://www.statlearning.com/"],
      ],
    },
  },
});
