// Level content for chapter "unsup": intermediate (mid) and advanced (pro) explanations.
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "@unsup": {
    mid: "<p><b>Unsupervised learning</b> finds structure in data without labels. <b>Clustering</b> (k-means, DBSCAN) groups similar points, <b>dimensionality reduction</b> (PCA) finds a smaller set of directions that keeps most of the information, and <b>collaborative filtering</b> fills in missing ratings from patterns shared across users.</p>",
    pro: "<p>Without targets, each method encodes its own notion of structure as an objective: k-means minimises within-cluster squared distance, DBSCAN defines clusters as density-connected components, PCA maximises projected variance (equivalently minimises reconstruction error), and matrix factorisation fits a low-rank model <code>R ≈ PQᵀ</code> to observed entries. Because there is no ground truth, evaluation relies on internal criteria (inertia, explained variance, held-out RMSE) or external labels (adjusted Rand index). Beyond this: Gaussian mixtures and EM, spectral and hierarchical clustering, non-linear embeddings (t-SNE, UMAP), autoencoders and self-supervised representation learning.</p>",
  },
  "unsup-kmeans": {
    mid: "This is <b>k-means clustering</b> (<b>Lloyd's algorithm</b>). Each shop is a <b>centroid</b>; houses join the nearest one (the <b>assignment step</b>, producing <b>Voronoi cells</b>), then each centroid moves to the mean of its houses (the <b>update step</b>). Both steps can only lower the <b>inertia</b> <code>Σ ‖x<sub>i</sub> − μ<sub>c(i)</sub>‖²</code>, so it converges, but possibly to a <b>local minimum</b>. The <b>elbow</b> of inertia vs k is a heuristic for choosing k.",
    pro: {
      math: "<p>Objective: <code>J(c, μ) = Σ<sub>i=1..n</sub> ‖x<sub>i</sub> − μ<sub>c(i)</sub>‖²</code> with assignments <code>c(i) ∈ {1..k}</code> and centroids <code>μ<sub>j</sub> ∈ ℝ<sup>d</sup></code>.</p><p>Coordinate descent: assignment <code>c(i) ← argmin<sub>j</sub> ‖x<sub>i</sub> − μ<sub>j</sub>‖²</code>; update <code>μ<sub>j</sub> ← (1/|S<sub>j</sub>|) Σ<sub>i ∈ S<sub>j</sub></sub> x<sub>i</sub></code> (the mean minimises squared distance). Each step is non-increasing in J and there are finitely many partitions, so it terminates; finding the global optimum is NP-hard.</p><p><b>k-means++</b> seeding picks each new centre with probability ∝ <code>D(x)²</code>, the squared distance to the nearest chosen centre, giving an O(log k)-competitive start in expectation.</p>",
      notes: [
        "<b>Cost:</b> O(nkd) per iteration; usually few iterations. Mini-batch k-means scales to millions of points.",
        "<b>Assumptions:</b> roughly spherical, similar-sized clusters under Euclidean distance. Curved shapes (the river town) and very unequal sizes or densities break it; use DBSCAN, Gaussian mixtures or spectral clustering instead.",
        "<b>Practice:</b> standardise features, run several restarts (<code>n_init</code>) with k-means++ and keep the lowest inertia.",
        "<b>Choosing k:</b> elbow of inertia, silhouette score, gap statistic, or downstream usefulness; inertia alone always falls as k grows.",
        "<b>Uses:</b> colour quantisation, vector quantisation for compression and ANN search (product quantisation), initialising mixture models.",
      ],
      code: `import numpy as np
from sklearn.cluster import KMeans
from sklearn.datasets import make_blobs

X, _ = make_blobs(n_samples=300, centers=4, cluster_std=0.9, random_state=2)   # houses

inertias = []
for k in range(1, 9):
    km = KMeans(n_clusters=k, init="k-means++", n_init=10, random_state=0).fit(X)
    inertias.append(km.inertia_)
    print(f"k={k}: inertia {km.inertia_:8.1f}")

# elbow: point farthest from the chord joining the first and last inertia
ks = np.arange(1, 9); I = np.array(inertias)
kn, In = (ks - 1) / 7, (I - I.min()) / (I.max() - I.min())   # rescale both axes to [0, 1]
dist = np.abs(kn + In - 1) / np.sqrt(2)                       # chord runs from (0, 1) to (1, 0)
print("elbow at k =", ks[dist.argmax()])`,
      read: [
        ["scikit-learn: Clustering (k-means)", "https://scikit-learn.org/stable/modules/clustering.html#k-means"],
        ["Naftali Harris, Visualizing K-Means Clustering", "https://www.naftaliharris.com/blog/visualizing-k-means-clustering/"],
        ["k-means++ (Wikipedia)", "https://en.wikipedia.org/wiki/K-means%2B%2B"],
      ],
    },
  },
  "unsup-recommend": {
    mid: "<b>Collaborative filtering</b> predicts missing entries of a sparse <b>user–item rating matrix</b> from rating patterns alone. <b>User-based CF</b> finds 'taste twins' with a <b>mean-centred (Pearson) similarity</b> and averages their deviations from their own means. <b>Matrix factorisation</b> instead learns a small <b>latent factor</b> vector per user and per movie so that <code>rating ≈ μ + b<sub>u</sub> + b<sub>i</sub> + p<sub>u</sub>·q<sub>i</sub></code>. Watch for <b>cold start</b>, sparsity and <b>filter bubbles</b>.",
    pro: {
      math: "<p>User-based CF: <code>sim(u,v) = Σ<sub>i ∈ I<sub>uv</sub></sub> (r<sub>ui</sub> − r̄<sub>u</sub>)(r<sub>vi</sub> − r̄<sub>v</sub>) / (‖·‖‖·‖)</code> over co-rated items <code>I<sub>uv</sub></code>, shrunk when <code>|I<sub>uv</sub>|</code> is small. Prediction: <code>r̂<sub>ui</sub> = r̄<sub>u</sub> + Σ<sub>v ∈ N<sub>k</sub></sub> sim(u,v)(r<sub>vi</sub> − r̄<sub>v</sub>) / Σ |sim(u,v)|</code>.</p><p>Matrix factorisation (rank 2 in the demo): minimise <code>Σ<sub>(u,i) observed</sub> (r<sub>ui</sub> − μ − b<sub>u</sub> − b<sub>i</sub> − p<sub>u</sub>·q<sub>i</sub>)² + λ(‖p<sub>u</sub>‖² + ‖q<sub>i</sub>‖² + b<sub>u</sub>² + b<sub>i</sub>²)</code> by SGD. With error e: <code>p<sub>u</sub> ← p<sub>u</sub> + η(e q<sub>i</sub> − λ p<sub>u</sub>)</code>, <code>q<sub>i</sub> ← q<sub>i</sub> + η(e p<sub>u</sub> − λ q<sub>i</sub>)</code>, and likewise for biases. The demo's defaults are η = 0.03, λ = 0.04.</p>",
      notes: [
        "<b>Cost:</b> user-based CF is O(n<sub>users</sub>² · n<sub>items</sub>) for all similarities; MF SGD is O(#ratings · rank) per epoch, which is why MF won the Netflix Prize era.",
        "<b>Identifiability:</b> latent axes have no fixed meaning; any rotation of P and Q gives the same predictions.",
        "<b>Plain cosine on raw stars</b> is high for nearly everyone because ratings are all positive; centring removes each user's generosity bias. Constant raters have zero variance, so similarity is undefined and the model falls back to a popularity baseline.",
        "<b>Overfitting:</b> training RMSE keeps falling while hold-out RMSE stalls or rises; tune λ, rank and epochs on held-out ratings.",
        "<b>At scale:</b> implicit-feedback ALS, two-tower neural retrieval plus ranking models, hybrid content features for cold start, and exploration or diversity terms against feedback loops.",
      ],
      code: `import numpy as np

rng = np.random.default_rng(0)
n_users, n_items, rank = 20, 12, 2
taste = rng.integers(0, 3, n_users); genre = rng.integers(0, 3, n_items)
R = np.where(taste[:, None] == genre[None, :], 4.5, 2.0) + rng.normal(0, 0.5, (n_users, n_items))
obs = [(u, i, R[u, i]) for u in range(n_users) for i in range(n_items) if rng.random() < 0.66]
rng.shuffle(obs); train, test = obs[:-30], obs[-30:]

mu = np.mean([r for _, _, r in train])
bu, bi = np.zeros(n_users), np.zeros(n_items)
P, Q = rng.normal(0, 0.1, (n_users, rank)), rng.normal(0, 0.1, (n_items, rank))
lr, reg = 0.03, 0.04
predict = lambda u, i: mu + bu[u] + bi[i] + P[u] @ Q[i]
for epoch in range(100):
    for u, i, r in train:
        e = r - predict(u, i)
        bu[u] += lr * (e - reg * bu[u]); bi[i] += lr * (e - reg * bi[i])
        P[u], Q[i] = P[u] + lr * (e * Q[i] - reg * P[u]), Q[i] + lr * (e * P[u] - reg * Q[i])
rmse = lambda d: np.sqrt(np.mean([(r - predict(u, i)) ** 2 for u, i, r in d]))
print(f"train RMSE {rmse(train):.3f}   hold-out RMSE {rmse(test):.3f}")
print(f"popularity baseline (global mean) hold-out RMSE {np.sqrt(np.mean([(r - mu) ** 2 for _, _, r in test])):.3f}")`,
      read: [
        ["Koren, Bell and Volinsky, Matrix Factorization Techniques for Recommender Systems (2009), via Wikipedia", "https://en.wikipedia.org/wiki/Matrix_factorization_(recommender_systems)"],
        ["Collaborative filtering (Wikipedia)", "https://en.wikipedia.org/wiki/Collaborative_filtering"],
      ],
    },
  },
  "unsup-pca": {
    mid: "<b>Principal component analysis</b> finds the directions along which centred data spread the most. Projecting onto a unit vector <code>u</code> gives a 'shadow' with variance <code>uᵀCu</code>, where C is the <b>covariance matrix</b>; the best direction is C's top <b>eigenvector</b>, and the next components are orthogonal to it. The <b>explained variance ratio</b> <code>λ<sub>i</sub>/Σλ</code> says how much each one keeps. Robo's search is <b>power iteration</b>.",
    pro: {
      math: "<p>With centred data <code>X ∈ ℝ<sup>n×3</sup></code>, <code>C = XᵀX/(n−1)</code>. Maximise <code>uᵀCu</code> subject to <code>‖u‖ = 1</code>: the Lagrangian gives <code>Cu = λu</code>, so the optimum is the eigenvector with largest eigenvalue λ<sub>1</sub> (Rayleigh quotient). The demo's 'shadow keeps X%' is <code>uᵀCu / tr(C)</code>, bounded between λ<sub>3</sub>/Σλ and λ<sub>1</sub>/Σλ.</p><p>Power iteration <code>v ← Cv/‖Cv‖</code> converges to v<sub>1</sub> at rate <code>|λ<sub>2</sub>/λ<sub>1</sub>|</code> per step, hence the slow wander when eigenvalues are nearly equal. Dropping component 3 maps <code>x ↦ x − (x·v<sub>3</sub>)v<sub>3</sub></code>; the mean squared reconstruction error equals the dropped variance λ<sub>3</sub> (up to the n−1 factor). Libraries compute PCA from the SVD <code>X = UΣVᵀ</code>, with <code>λ<sub>i</sub> = σ<sub>i</sub>²/(n−1)</code>.</p>",
      notes: [
        "<b>Cost:</b> full SVD is O(n d · min(n, d)); randomised or truncated SVD gets the top k components in about O(ndk).",
        "<b>Units matter:</b> PCA is not scale-invariant. Standardise mixed-unit features (or use the correlation matrix) first.",
        "<b>Linear only:</b> curved manifolds need kernel PCA, Isomap, t-SNE or UMAP (the latter two are for visualisation, not faithful distances).",
        "<b>Choosing k:</b> keep enough components for, say, 95% explained variance, or look for a scree-plot elbow.",
        "<b>Uses:</b> compression, denoising, decorrelating features before other models, visualising embeddings; a linear autoencoder trained with MSE learns the same subspace.",
      ],
      code: `import numpy as np
from sklearn.decomposition import PCA

rng = np.random.default_rng(0)
X = rng.normal(size=(500, 3)) @ np.diag([3.0, 1.5, 0.3])      # a flattened 'pancake'
X = X @ np.linalg.qr(rng.normal(size=(3, 3)))[0]               # random rotation
Xc = X - X.mean(axis=0)
C = Xc.T @ Xc / (len(X) - 1)

v = rng.normal(size=3)                                         # power iteration
for _ in range(50):
    v = C @ v; v /= np.linalg.norm(v)
lam = np.linalg.eigvalsh(C)[::-1]
print("power-iteration share:", (v @ C @ v) / np.trace(C))
print("eigen ratios:", (lam / lam.sum()).round(3))
print("sklearn ratios:", PCA().fit(X).explained_variance_ratio_.round(3))

v3 = np.linalg.eigh(C)[1][:, 0]                                # smallest component
flat = Xc - np.outer(Xc @ v3, v3)
print("reconstruction MSE x3:", 3 * np.mean((Xc - flat) ** 2), "vs lambda3:", lam[2])`,
      read: [
        ["scikit-learn: PCA", "https://scikit-learn.org/stable/modules/decomposition.html#pca"],
        ["Principal component analysis (Wikipedia)", "https://en.wikipedia.org/wiki/Principal_component_analysis"],
        ["Power iteration (Wikipedia)", "https://en.wikipedia.org/wiki/Power_iteration"],
      ],
    },
  },
  "unsup-dbscan": {
    mid: "<b>DBSCAN</b> clusters by density, with two parameters: a radius <b>ε</b> and <b>minPts</b> (counting the point itself). A <b>core point</b> has at least minPts neighbours within ε; a <b>border point</b> is within ε of a core point; everything else is <b>noise</b>. Clusters grow by chaining core points together (<b>density-reachability</b>). Unlike k-means, it needs no k, follows curved shapes and labels outliers, but one ε struggles when clusters have very different densities.",
    pro: {
      math: "<p><code>N<sub>ε</sub>(p) = {q : ‖p − q‖ ≤ ε}</code>; p is core iff <code>|N<sub>ε</sub>(p)| ≥ minPts</code>. q is <b>directly density-reachable</b> from core p if <code>q ∈ N<sub>ε</sub>(p)</code>; density-reachability is its transitive closure. A cluster is a maximal set of density-connected points: a connected component of the graph on core points with edges for distance ≤ ε, plus the border points attached to it.</p><p>Core-point clusters are deterministic; only border points within ε of two clusters depend on visiting order. The demo scores agreement with the generating groups by the <b>adjusted Rand index</b>, <code>ARI = (RI − E[RI]) / (max RI − E[RI])</code>, clipped at 0.</p>",
      notes: [
        "<b>Cost:</b> brute-force neighbourhoods are O(n²) (as in the demo); a k-d tree or grid index brings typical cost near O(n log n) in low dimensions.",
        "<b>Choosing ε:</b> plot each point's distance to its k-th nearest neighbour (k = minPts − 1), sorted, and pick the elbow. minPts ≈ 2·d is a common starting point.",
        "<b>Failure modes:</b> varying densities (one ε cannot fit both), high dimensions where distances concentrate, and unscaled features.",
        "<b>Variants:</b> OPTICS orders points by reachability to handle many ε at once; HDBSCAN builds a density hierarchy and extracts stable clusters, usually the better default today.",
        "<b>Uses:</b> spatial data (GPS hotspots), anomaly detection (noise points), clustering embeddings where the number of groups is unknown.",
      ],
      code: `from sklearn.cluster import DBSCAN, KMeans
from sklearn.datasets import make_moons
from sklearn.metrics import adjusted_rand_score
from sklearn.neighbors import NearestNeighbors
import numpy as np

X, y = make_moons(n_samples=300, noise=0.06, random_state=0)

k = 5                                               # k-distance plot to choose eps
d, _ = NearestNeighbors(n_neighbors=k).fit(X).kneighbors(X)
print("sorted 5-distance percentiles:", np.percentile(d[:, -1], [50, 90, 99]).round(3))

db = DBSCAN(eps=0.15, min_samples=k).fit(X)        # min_samples counts the point itself
labels = db.labels_                                 # -1 = noise
print("clusters:", len(set(labels)) - (-1 in labels), " noise points:", (labels == -1).sum())
print("DBSCAN  ARI:", round(adjusted_rand_score(y, labels), 3))

km = KMeans(n_clusters=2, n_init=10, random_state=0).fit(X)
print("k-means ARI:", round(adjusted_rand_score(y, km.labels_), 3))`,
      read: [
        ["scikit-learn: DBSCAN", "https://scikit-learn.org/stable/modules/clustering.html#dbscan"],
        ["DBSCAN (Wikipedia; Ester et al., 1996)", "https://en.wikipedia.org/wiki/DBSCAN"],
        ["Naftali Harris, Visualizing DBSCAN Clustering", "https://www.naftaliharris.com/blog/visualizing-dbscan-clustering/"],
      ],
    },
  },
});
