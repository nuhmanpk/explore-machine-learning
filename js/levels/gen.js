// Level content for chapter "gen": intermediate (mid) and advanced (pro) explanations.
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "@gen": {
    mid: "<p>A <b>generative model</b> learns the structure of the data well enough to produce new examples. This chapter builds up from the <b>autoencoder</b>, a network that compresses an input to a small <b>latent code</b> and rebuilds it, to the <b>variational autoencoder (VAE)</b>, which shapes that code space so random points decode into believable pictures. The same reconstruction error doubles as an <b>anomaly score</b>.</p>",
    pro: "<p>An autoencoder learns an encoder <code>z = f<sub>φ</sub>(x)</code> and decoder <code>x̂ = g<sub>θ</sub>(z)</code> minimising <code>E‖x − g<sub>θ</sub>(f<sub>φ</sub>(x))‖²</code>; with a linear network it recovers the PCA subspace. A VAE treats z as a latent variable with prior <code>p(z) = N(0, I)</code> and maximises the <b>evidence lower bound</b> <code>E<sub>q<sub>φ</sub>(z|x)</sub>[log p<sub>θ</sub>(x|z)] − KL(q<sub>φ</sub>(z|x) ‖ p(z))</code>, trained with the reparameterisation trick. The lessons go compression → latent geometry → sampling → anomaly detection. Beyond them sit GANs, normalising flows, VQ-VAEs, diffusion models (which power most modern image generators) and autoregressive transformers.</p>",
  },
  "gen-compress": {
    mid: "An <b>autoencoder</b> is trained to output its own input through a narrow <b>bottleneck</b> of k units, forcing <b>lossy compression</b>. The demo network is <code>64 → 24 → k → 24 → 64</code> with tanh hidden units, a linear bottleneck and a sigmoid output, trained by <b>backpropagation</b> and <b>Adam</b> on mean squared error. Smaller k means a smaller code and a higher error floor; a gap between training and held-out error is <b>overfitting</b>.",
    pro: {
      math: "<p>Encoder <code>z = W<sub>2</sub> tanh(W<sub>1</sub>x + b<sub>1</sub>) + b<sub>2</sub></code> with <code>z ∈ ℝ<sup>k</sup></code>; decoder <code>x̂ = sigmoid(W<sub>4</sub> tanh(W<sub>3</sub>z + b<sub>3</sub>) + b<sub>4</sub>)</code> with <code>x, x̂ ∈ [0, 1]<sup>64</sup></code>. Loss on a mini-batch B of 16 pictures:</p><p><code>L(θ) = (1/(64|B|)) Σ<sub>x∈B</sub> ‖x − x̂‖²</code>.</p><p>Adam updates each parameter with bias-corrected running moments of the gradient: <code>θ ← θ − η m̂ / (√v̂ + ε)</code>. If all layers were linear, the optimum would span the same subspace as the top-k <b>principal components</b> (Baldi and Hornik, 1989); the non-linearities let it fit curved manifolds.</p>",
      notes: [
        "Each step is O(|B| · P) for P weights (here a few thousand), so it trains in a browser tab.",
        "The reported number is held-out MSE on 48 unseen pictures; watch it, not training loss, to judge generalisation.",
        "A bottleneck as wide as the input can learn the identity map and compresses nothing; regularised variants (denoising, sparse, contractive) avoid that without a narrow middle.",
        "Real image autoencoders use convolutions; the same encoder–decoder idea underlies latent diffusion models, which work in an autoencoder's latent space.",
      ],
      code: `import torch, torch.nn as nn
from sklearn.datasets import load_digits

torch.manual_seed(0)
X = torch.tensor(load_digits().data / 16.0, dtype=torch.float32)  # 8x8 = 64 pixels
Xtr, Xte = X[:-48], X[-48:]
for k in (2, 4, 8):
    net = nn.Sequential(nn.Linear(64, 24), nn.Tanh(), nn.Linear(24, k),  # encoder
                        nn.Linear(k, 24), nn.Tanh(), nn.Linear(24, 64), nn.Sigmoid())
    opt = torch.optim.Adam(net.parameters(), lr=1e-2)
    for step in range(3000):
        batch = Xtr[torch.randint(len(Xtr), (16,))]
        loss = ((net(batch) - batch) ** 2).mean()
        opt.zero_grad(); loss.backward(); opt.step()
    with torch.no_grad():
        print(f"k={k}: held-out MSE {((net(Xte) - Xte) ** 2).mean():.4f}")`,
      read: [
        ["Autoencoder (Wikipedia)", "https://en.wikipedia.org/wiki/Autoencoder"],
        ["Hinton and Salakhutdinov, Reducing the dimensionality of data with neural networks (Science, 2006)", "https://doi.org/10.1126/science.1127647"],
      ],
    },
  },
  "gen-latent": {
    mid: "With a 2-unit bottleneck (<code>64 → 32 → 2 → 32 → 64</code>) every picture becomes a point in a <b>latent space</b>, and the decoder turns any point back into a picture. The network is trained only to reconstruct, yet similar pictures land close together because they need similar codes. <b>Latent interpolation</b> (decoding points on a line between two codes) gives smooth in-betweens, unlike a pixel cross-fade; empty regions of a plain autoencoder's map can decode to junk.",
    pro: {
      math: "<p>The encoder <code>f<sub>φ</sub>: ℝ<sup>64</sup> → ℝ<sup>2</sup></code> and decoder <code>g<sub>θ</sub>: ℝ<sup>2</sup> → ℝ<sup>64</sup></code> minimise reconstruction MSE only. Interpolation decodes <code>z(t) = (1 − t) z<sub>a</sub> + t z<sub>b</sub></code>, <code>t ∈ [0, 1]</code>, giving <code>g<sub>θ</sub>(z(t))</code>; a pixel cross-fade is <code>(1 − t) x<sub>a</sub> + t x<sub>b</sub></code>, which is linear in pixel space and merely blends.</p><p>The demo's <b>tidiness</b> score is leave-one-out k-NN accuracy (k = 5) of the shape labels in latent space over 360 training points, measuring how well the unsupervised map separates the 6 classes. Nothing in the loss constrains codes outside the training points, so the map can have gaps and an arbitrary scale.</p>",
      notes: [
        "Training cost is the same as any small MLP; encoding the whole set to plot it is one forward pass.",
        "A 2-D code is great for visualisation but a severe bottleneck: overlapping classes and blurry reconstructions are expected.",
        "For pure visualisation, t-SNE and UMAP often give tidier maps, but they have no decoder, so you cannot draw from them.",
        "VAEs (next lesson) add a prior on z that fills the gaps; disentangled representations (β-VAE) try to make each axis mean one factor.",
      ],
      code: `import torch, torch.nn as nn
from sklearn.datasets import load_digits
from sklearn.model_selection import cross_val_score
from sklearn.neighbors import KNeighborsClassifier

torch.manual_seed(0)
d = load_digits(); X = torch.tensor(d.data / 16.0, dtype=torch.float32)
enc = nn.Sequential(nn.Linear(64, 32), nn.Tanh(), nn.Linear(32, 2))
dec = nn.Sequential(nn.Linear(2, 32), nn.Tanh(), nn.Linear(32, 64), nn.Sigmoid())
opt = torch.optim.Adam([*enc.parameters(), *dec.parameters()], lr=1e-2)
for step in range(4000):
    b = X[torch.randint(len(X), (32,))]
    loss = ((dec(enc(b)) - b) ** 2).mean()
    opt.zero_grad(); loss.backward(); opt.step()
with torch.no_grad():
    Z = enc(X)
    print("5-NN accuracy in 2-D latent:", cross_val_score(KNeighborsClassifier(5), Z.numpy(), d.target, cv=5).mean())
    t = torch.linspace(0, 1, 5)[:, None]
    path = dec((1 - t) * Z[0] + t * Z[1])          # latent interpolation, 5 pictures
    print(path.shape)`,
      read: [
        ["Bengio, Courville and Vincent, Representation Learning: A Review and New Perspectives (2013)", "https://arxiv.org/abs/1206.5538"],
        ["Latent space (Wikipedia)", "https://en.wikipedia.org/wiki/Latent_space"],
      ],
    },
  },
  "gen-vae": {
    mid: "A <b>variational autoencoder</b> encodes each picture as a Gaussian, a mean μ and log-variance log σ², samples <code>z = μ + σ·ε</code> (the <b>reparameterisation trick</b>, so gradients flow through the sampling), and decodes z. The loss is reconstruction error plus <b>β · KL divergence</b> to the prior N(0, I), which pulls all codes towards the centre so random draws from N(0, I) decode into plausible new pictures. β = 0 is a plain autoencoder; very large β causes <b>posterior collapse</b>.",
    pro: {
      math: "<p>Encoder outputs <code>μ<sub>φ</sub>(x), log σ²<sub>φ</sub>(x) ∈ ℝ<sup>2</sup></code>; sample <code>z = μ + σ ⊙ ε</code>, <code>ε ~ N(0, I)</code>; decoder <code>x̂ = g<sub>θ</sub>(z)</code> (2 → 32 → 64). The demo minimises</p><p><code>L = ‖x − x̂‖² + β · KL(N(μ, σ²) ‖ N(0, I))</code>,<br><code>KL = −½ Σ<sub>j</sub> (1 + log σ<sub>j</sub>² − μ<sub>j</sub>² − σ<sub>j</sub>²)</code>.</p><p>With a Gaussian likelihood of fixed variance, <code>−log p<sub>θ</sub>(x|z) ∝ ‖x − x̂‖²</code>, so β = 1 (up to that variance) is the negative <b>ELBO</b>: <code>log p(x) ≥ E<sub>q</sub>[log p<sub>θ</sub>(x|z)] − KL(q<sub>φ</sub>(z|x) ‖ p(z))</code>. Weighting the KL term by β is the β-VAE view. New pictures are <code>g<sub>θ</sub>(z)</code> with <code>z ~ N(0, I)</code>.</p>",
      notes: [
        "One sample of ε per example per step is enough in practice; the estimator is unbiased and low-variance thanks to reparameterisation.",
        "Small β: sharp reconstructions but holes in the prior, so samples are often junk. Large β: smooth, well-covered latent space but blurry, average-looking samples.",
        "Squared-error VAEs tend to blur; sharper modern variants use perceptual or adversarial losses (VQ-GAN) or move the generation to a diffusion model in latent space.",
        "KL annealing (ramping β up from 0) is a common trick against posterior collapse, especially with powerful decoders.",
      ],
      code: `import torch, torch.nn as nn
from sklearn.datasets import load_digits

torch.manual_seed(0)
X = torch.tensor(load_digits().data / 16.0, dtype=torch.float32)
enc = nn.Sequential(nn.Linear(64, 32), nn.Tanh(), nn.Linear(32, 4))   # -> mu, logvar
dec = nn.Sequential(nn.Linear(2, 32), nn.Tanh(), nn.Linear(32, 64), nn.Sigmoid())
opt = torch.optim.Adam([*enc.parameters(), *dec.parameters()], lr=5e-3)
beta = 0.05
for step in range(5000):
    x = X[torch.randint(len(X), (32,))]
    mu, logvar = enc(x).chunk(2, dim=1)
    z = mu + torch.exp(0.5 * logvar) * torch.randn_like(mu)          # reparameterisation
    rec = ((dec(z) - x) ** 2).sum(1)
    kl = -0.5 * (1 + logvar - mu**2 - logvar.exp()).sum(1)
    loss = (rec + beta * kl).mean()
    opt.zero_grad(); loss.backward(); opt.step()
with torch.no_grad():
    samples = dec(torch.randn(8, 2))                                  # brand-new pictures
    print("recon", rec.mean().item(), "KL", kl.mean().item(), samples.shape)`,
      read: [
        ["Kingma and Welling, Auto-Encoding Variational Bayes (2014)", "https://arxiv.org/abs/1312.6114"],
        ["Variational autoencoder (Wikipedia)", "https://en.wikipedia.org/wiki/Variational_autoencoder"],
      ],
    },
  },
  "gen-odd": {
    mid: "For <b>anomaly detection</b>, train an autoencoder on <b>normal data only</b>; its narrow bottleneck (3 units here) has room for the normal shapes but not for others. The <b>anomaly score</b> is the <b>reconstruction error</b>, and anything above a <b>threshold</b> is flagged. Moving the threshold trades <b>precision</b> <code>TP/(TP+FP)</code> against <b>recall</b> <code>TP/(TP+FN)</code>.",
    pro: {
      math: "<p>Fit <code>x̂ = g<sub>θ</sub>(f<sub>φ</sub>(x))</code> (<code>64 → 24 → 3 → 24 → 64</code>) on normal pictures only. Score <code>s(x) = (1/64)‖x − x̂‖²</code>; flag when <code>s(x) &gt; τ</code>.</p><p><code>Precision = TP/(TP + FP)</code>, <code>Recall = TP/(TP + FN)</code>, <code>F1 = 2TP/(2TP + FP + FN)</code>. Sweeping τ traces the <b>precision–recall curve</b>; its area (average precision) summarises the detector independent of τ. The demo's test set is 30 normal + 30 strangers, so one mistake moves the rates by about 3 points.</p><p>The implicit assumption: normal data lie near a low-dimensional manifold the decoder can reach, anomalies do not.</p>",
      notes: [
        "Scoring is one forward pass per item, O(P), so it suits streaming monitoring.",
        "Real anomalies are rare (say 0.1%), so even a small false-positive rate swamps precision; report PR curves, not accuracy or ROC alone.",
        "Too much capacity (wide bottleneck, long training) lets the network rebuild strangers too, and the detector fails.",
        "Choose τ from a quantile of scores on held-out normal data (e.g. the 95th or 99th percentile) or from a cost trade-off.",
        "Classical baselines worth trying first: Isolation Forest, One-Class SVM, Local Outlier Factor (all in scikit-learn).",
      ],
      code: `import numpy as np, torch, torch.nn as nn
from sklearn.datasets import load_digits
from sklearn.metrics import precision_score, recall_score

torch.manual_seed(0)
d = load_digits(); X = torch.tensor(d.data / 16.0, dtype=torch.float32)
normal, odd = X[d.target == 0], X[d.target != 0]
train, test_n, test_o = normal[:150], normal[150:], odd[:len(normal) - 150]
net = nn.Sequential(nn.Linear(64, 24), nn.Tanh(), nn.Linear(24, 3),
                    nn.Linear(3, 24), nn.Tanh(), nn.Linear(24, 64), nn.Sigmoid())
opt = torch.optim.Adam(net.parameters(), lr=1e-2)
for step in range(2000):
    b = train[torch.randint(len(train), (16,))]
    loss = ((net(b) - b) ** 2).mean(); opt.zero_grad(); loss.backward(); opt.step()
with torch.no_grad():
    score = lambda x: ((net(x) - x) ** 2).mean(1).numpy()
    tau = np.quantile(score(train), 0.95)                 # threshold from normal data
    s = np.concatenate([score(test_n), score(test_o)])
    y = np.r_[np.zeros(len(test_n)), np.ones(len(test_o))]
    print("precision", precision_score(y, s > tau), "recall", recall_score(y, s > tau))`,
      read: [
        ["Anomaly detection (Wikipedia)", "https://en.wikipedia.org/wiki/Anomaly_detection"],
        ["scikit-learn: Novelty and outlier detection", "https://scikit-learn.org/stable/modules/outlier_detection.html"],
      ],
    },
  },
});
