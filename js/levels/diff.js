// Level content for chapter "diff": intermediate (mid) and advanced (pro) explanations.
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "@diff": {
    mid: "<p><b>Generative models</b> learn to produce new samples that look like the training data. <b>Diffusion models</b> do it by learning to undo gradual Gaussian noising, step by step; <b>GANs</b> do it with a generator and a discriminator competing against each other.</p>",
    pro: "<p>A DDPM defines a fixed forward Markov chain <code>q(x<sub>t</sub> | x<sub>t−1</sub>) = 𝒩(√(1−β<sub>t</sub>) x<sub>t−1</sub>, β<sub>t</sub>I)</code> and learns the reverse by regressing the added noise, which is equivalent to estimating the <b>score</b> ∇log p<sub>t</sub>. These lessons cover training (ε-prediction), the forward process and samplers (DDPM vs DDIM), the adversarial alternative (GAN minimax), and conditioning with <b>classifier-free guidance</b>. Beyond: latent diffusion (Stable Diffusion), score SDEs, flow matching, consistency and distilled few-step samplers.</p>",
  },
  "diff-train": {
    mid: "A real <b>DDPM</b> trained live on 2-D points. Each step picks a data point x₀, a random timestep t and Gaussian noise ε, makes the noisy point <code>xₜ = √ᾱₜ x₀ + √(1−ᾱₜ) ε</code>, and trains a small MLP to predict ε with <b>mean squared error</b>. Sampling starts from pure noise and repeatedly subtracts the predicted noise.",
    pro: {
      math: "<p>With linear schedule β<sub>t</sub> from 10⁻⁴ to 0.08 (T = 100), α<sub>t</sub> = 1 − β<sub>t</sub> and <code>ᾱ<sub>t</sub> = Π<sub>s≤t</sub> α<sub>s</sub></code>. The \"simple\" objective is <code>ℒ(θ) = E<sub>x₀, t, ε</sub> ‖ε − ε̂<sub>θ</sub>(√ᾱ<sub>t</sub> x₀ + √(1−ᾱ<sub>t</sub>) ε, t)‖²</code>. Its minimum is E[ε | x<sub>t</sub>], not ε itself, so the loss floor is well above zero.</p><p>Ancestral sampling: <code>x<sub>t−1</sub> = (x<sub>t</sub> − β<sub>t</sub>/√(1−ᾱ<sub>t</sub>) · ε̂) / √α<sub>t</sub> + σ<sub>t</sub> z</code>, z ~ 𝒩(0, I), σ<sub>t</sub>² = β̃<sub>t</sub> = β<sub>t</sub>(1−ᾱ<sub>t−1</sub>)/(1−ᾱ<sub>t</sub>). The arrows show −ε̂, the score direction, since <code>∇<sub>x</sub> log p<sub>t</sub>(x) = −ε̂ / √(1−ᾱ<sub>t</sub>)</code>.</p>",
      notes: [
        "Sampling cost is (number of steps) × (one network forward); respacing to fewer strided steps trades quality for speed.",
        "Fourier features of (x, y) and a sinusoidal timestep embedding let a small ReLU MLP represent sharp, t-dependent fields.",
        "Training is plain regression: stable, no adversary, no mode collapse, but many steps are needed to sample.",
        "Practical: Adam, gradient clipping, EMA of weights for sampling; cosine schedules help at low resolution.",
        "At scale the MLP is a U-Net or diffusion transformer on autoencoder latents, conditioned on text.",
      ],
      code: `import torch, torch.nn as nn

T = 100
betas = torch.linspace(1e-4, 0.08, T); abar = torch.cumprod(1 - betas, 0)
data = torch.randn(2000, 2) * 0.1 + torch.tensor([1.0, 0.0]) * torch.sign(torch.randn(2000, 1))  # two blobs
net = nn.Sequential(nn.Linear(3, 128), nn.ReLU(), nn.Linear(128, 128), nn.ReLU(), nn.Linear(128, 2))
eps_hat = lambda x, t: net(torch.cat([x, t.float().view(-1, 1) / T], 1))
opt = torch.optim.Adam(net.parameters(), 1e-3)
for step in range(3000):
    x0, t = data[torch.randint(0, 2000, (128,))], torch.randint(0, T, (128,))
    eps, a = torch.randn(128, 2), abar[t].unsqueeze(1)
    loss = ((eps_hat(a.sqrt() * x0 + (1 - a).sqrt() * eps, t) - eps) ** 2).mean()  # DDPM simple loss
    opt.zero_grad(); loss.backward(); opt.step()

x = torch.randn(500, 2)
with torch.no_grad():                                 # ancestral sampling
    for t in reversed(range(T)):
        x = (x - betas[t] / (1 - abar[t]).sqrt() * eps_hat(x, torch.full((500,), t))) / (1 - betas[t]).sqrt()
        if t > 0:
            x += (betas[t] * (1 - abar[t - 1]) / (1 - abar[t])).sqrt() * torch.randn_like(x)
print(f"loss {loss.item():.3f}; share of samples near a blob:", ((x.abs() - torch.tensor([1.0, 0.0])).norm(dim=1) < 0.3).float().mean().item())`,
      read: [
        ["Ho, Jain and Abbeel, Denoising Diffusion Probabilistic Models (2020)", "https://arxiv.org/abs/2006.11239"],
        ["Nichol and Dhariwal, Improved Denoising Diffusion Probabilistic Models (2021)", "https://arxiv.org/abs/2102.09672"],
      ],
    },
  },
  "diff-noise": {
    mid: "The <b>forward process</b> blends a picture with fixed Gaussian noise using a <b>cosine schedule</b>: <code>xₜ = √ᾱₜ x₀ + √(1−ᾱₜ) ε</code>. Instead of a neural network, the denoiser here is <b>exact</b>: it computes the best possible guess of the clean picture as a softmax-weighted average of the book's pages. Two samplers run it backwards: <b>DDIM</b> (deterministic) and <b>DDPM</b> (adds fresh noise each step).",
    pro: {
      math: "<p>Cosine schedule: <code>ᾱ<sub>t</sub> = cos²(((t/T + s)/(1+s)) · π/2)</code>, T = 100. For a finite training set {x<sub>i</sub>} the Bayes-optimal denoiser is <code>E[x₀ | x<sub>t</sub>] = Σ<sub>i</sub> w<sub>i</sub> x<sub>i</sub></code>, with <code>w<sub>i</sub> = softmax<sub>i</sub>(−‖x<sub>t</sub> − √ᾱ<sub>t</sub> x<sub>i</sub>‖² / 2(1−ᾱ<sub>t</sub>))</code>. The implied noise estimate is <code>ε̂ = (x<sub>t</sub> − √ᾱ<sub>t</sub> x̂₀)/√(1−ᾱ<sub>t</sub>)</code>.</p><p>DDIM update (η = 0): <code>x<sub>t′</sub> = √ᾱ<sub>t′</sub> x̂₀ + √(1−ᾱ<sub>t′</sub>) ε̂</code>, a discretised probability-flow ODE. With η = 1 part of ε̂ is replaced by fresh noise, giving ancestral DDPM-style sampling.</p>",
      notes: [
        "Cost per step: O(N·D) for N book pages of D = 3,072 values; exact, but impossible for real datasets of millions of images.",
        "In 3,072 dimensions likelihood ratios between pages are enormous, so w becomes nearly one-hot early: the guess locks on fast.",
        "<b>Memorisation</b>: the optimal denoiser for a finite set can only reproduce training images. Generalisation comes from a learned network's limited capacity and smooth inductive bias.",
        "Very few sampling steps let early blurry averages stick; DDIM degrades more gracefully than ancestral sampling at low step counts.",
        "Real text-to-image models denoise in a compressed <b>latent space</b> and add a text condition.",
      ],
      code: `import numpy as np

rng = np.random.default_rng(0)
book = rng.uniform(-1, 1, (8, 3072))            # 8 "pages", 32x32x3 each
T, s = 100, 0.008
abar = np.cos(((np.arange(T + 1) / T + s) / (1 + s)) * np.pi / 2) ** 2

def x0_hat(xt, a):
    d2 = ((xt - np.sqrt(a) * book) ** 2).sum(1)
    logw = -d2 / (2 * (1 - a))
    w = np.exp(logw - logw.max()); w /= w.sum()
    return w @ book, w

x = rng.standard_normal(3072)                    # DDIM, eta = 0, 20 steps
ts = np.linspace(T - 1, 0, 21).astype(int)
for t, t2 in zip(ts[:-1], ts[1:]):
    xh, w = x0_hat(x, abar[t])
    eps = (x - np.sqrt(abar[t]) * xh) / np.sqrt(1 - abar[t])
    x = np.sqrt(abar[t2]) * xh + np.sqrt(1 - abar[t2]) * eps
print("weights:", np.round(w, 3))`,
      read: [
        ["Song, Meng and Ermon, Denoising Diffusion Implicit Models (2020)", "https://arxiv.org/abs/2010.02502"],
        ["Nichol and Dhariwal, Improved Denoising Diffusion Probabilistic Models (2021)", "https://arxiv.org/abs/2102.09672"],
        ["Ho, Jain and Abbeel, Denoising Diffusion Probabilistic Models (2020)", "https://arxiv.org/abs/2006.11239"],
      ],
    },
  },
  "diff-gan": {
    mid: "A <b>generative adversarial network</b>: a <b>generator</b> maps random noise z to fake points and a <b>discriminator</b> outputs the probability a point is real. They train in turns, each against the other. Watch for <b>mode collapse</b> (the generator covers only some blobs) and for the <b>non-saturating loss</b>, which keeps the generator learning when the discriminator wins easily.",
    pro: {
      math: "<p>Minimax game: <code>min<sub>G</sub> max<sub>D</sub> V(D, G) = E<sub>x~p<sub>data</sub></sub>[log D(x)] + E<sub>z~𝒩(0,I)</sub>[log(1 − D(G(z)))]</code>. For fixed G the optimal discriminator is <code>D*(x) = p<sub>data</sub>(x) / (p<sub>data</sub>(x) + p<sub>g</sub>(x))</code>, and then <code>V = 2·JSD(p<sub>data</sub> ‖ p<sub>g</sub>) − log 4</code>. At equilibrium p<sub>g</sub> = p<sub>data</sub> and D = ½ everywhere.</p><p>\"Classic\" generator loss: minimise <code>log(1 − D(G(z)))</code>, whose gradient vanishes when D(G(z)) ≈ 0. \"Smarter\" (non-saturating): minimise <code>−log D(G(z))</code>, same fixed point, strong early gradient. Here G: 4→24→24→2 (tanh), D: 2→24→24→1 (sigmoid), Adam with β₁ = 0.5.</p>",
      notes: [
        "One forward pass per sample: GANs are far faster to sample than diffusion models.",
        "No single loss goes down; progress must be judged with sample metrics (here distance to nearest real point plus blob coverage; FID for images).",
        "Failure modes: mode collapse, oscillation, vanishing gradients when D is too strong; results are seed-dependent.",
        "Stabilisers: spectral normalisation, WGAN-GP (Wasserstein loss with gradient penalty), two-timescale learning rates, balanced capacity.",
        "StyleGAN-era models powered late-2010s deepfakes; diffusion largely replaced GANs for image generation thanks to stable regression training and better coverage.",
      ],
      code: `import torch, torch.nn as nn

centres = torch.tensor([[1.0, 1.0], [-1.0, 1.0], [1.0, -1.0], [-1.0, -1.0]])
def real(n): return centres[torch.randint(0, 4, (n,))] + 0.1 * torch.randn(n, 2)

G = nn.Sequential(nn.Linear(4, 24), nn.Tanh(), nn.Linear(24, 24), nn.Tanh(), nn.Linear(24, 2))
D = nn.Sequential(nn.Linear(2, 24), nn.Tanh(), nn.Linear(24, 24), nn.Tanh(), nn.Linear(24, 1))
optG = torch.optim.Adam(G.parameters(), 1e-3, betas=(0.5, 0.999))
optD = torch.optim.Adam(D.parameters(), 1e-3, betas=(0.5, 0.999))
bce = nn.BCEWithLogitsLoss()

for step in range(4000):
    x, fake = real(64), G(torch.randn(64, 4))
    lossD = bce(D(x), torch.ones(64, 1)) + bce(D(fake.detach()), torch.zeros(64, 1))
    optD.zero_grad(); lossD.backward(); optD.step()
    lossG = bce(D(fake), torch.ones(64, 1))      # non-saturating: maximise log D(G(z))
    optG.zero_grad(); lossG.backward(); optG.step()

samples = G(torch.randn(1000, 4)).detach()
nearest = torch.cdist(samples, centres).argmin(1)
print("blobs covered:", nearest.unique().numel(), "of 4")`,
      read: [
        ["Goodfellow et al., Generative Adversarial Networks (2014)", "https://arxiv.org/abs/1406.2661"],
        ["Arjovsky, Chintala and Bottou, Wasserstein GAN (2017)", "https://arxiv.org/abs/1701.07875"],
      ],
    },
  },
  "diff-guide": {
    mid: "A <b>conditional diffusion model</b> learns to denoise towards one of four shapes when told the class. With <b>label dropout</b> (20% of the time the class is hidden) the same network also learns the unconditional model. <b>Classifier-free guidance</b> then mixes the two predictions, <code>ε̃ = ε_u + w(ε_c − ε_u)</code>; a larger guidance scale w gives samples that sit more precisely on the shape but cover less of it.",
    pro: {
      math: "<p>Training: <code>ℒ = E ‖ε − ε̂<sub>θ</sub>(√ᾱ<sub>t</sub> x₀ + √(1−ᾱ<sub>t</sub>) ε, t, c̃)‖²</code>, where c̃ = c with probability 0.8 and the null token ∅ otherwise. Sampling uses <code>ε̃ = ε̂(x<sub>t</sub>, t, ∅) + w[ε̂(x<sub>t</sub>, t, c) − ε̂(x<sub>t</sub>, t, ∅)]</code> inside the usual ancestral DDPM step (50 respaced steps).</p><p>Since ε̂ ∝ −∇log p<sub>t</sub>, guidance corresponds to the score of <code>p(x) · p(c | x)<sup>w</sup></code> (up to normalisation): w = 0 is unconditional, w = 1 plain conditional, w &gt; 1 sharpens towards points the implicit classifier p(c | x) is sure about. Some papers write the scale as (1 + w).</p>",
      notes: [
        "Cost: two network evaluations per sampling step (conditional and unconditional), often batched together.",
        "Guidance trades <b>recall</b> (\"fills the shape\") for <b>precision</b> (\"on the shape\"), the same fidelity–diversity trade-off seen in FID vs IS curves.",
        "Too large w overshoots the data manifold, saturates images and collapses diversity.",
        "Stable Diffusion typically uses a guidance scale of 5–9 with text embeddings as c and an empty prompt as ∅.",
        "Earlier <b>classifier guidance</b> needed a separate noise-aware classifier; CFG removes it at the cost of the dropout trick.",
      ],
      code: `import torch

def cfg_step(net, x, t, c, w, betas, abar):
    """One guided ancestral DDPM step. net(x, t, c) predicts noise; c=None is the null class."""
    eps_u = net(x, t, None)
    eps_c = net(x, t, c)
    eps = eps_u + w * (eps_c - eps_u)
    mean = (x - betas[t] / (1 - abar[t]).sqrt() * eps) / (1 - betas[t]).sqrt()
    if t == 0:
        return mean
    var = betas[t] * (1 - abar[t - 1]) / (1 - abar[t])
    return mean + var.sqrt() * torch.randn_like(x)

# exact noise predictor for Gaussian data: class 1 ~ N((2, 0), 0.1^2), null class ~ N(0, 1)
T = 50
betas = torch.linspace(1e-4, 0.08, T); abar = torch.cumprod(1 - betas, 0)
dist = {None: (torch.zeros(2), 1.0), 1: (torch.tensor([2.0, 0.0]), 0.1)}
def net(x, t, c):
    mu, s = dist[c]; a = abar[t]
    return (1 - a).sqrt() * (x - a.sqrt() * mu) / (a * s ** 2 + 1 - a)
x = torch.randn(500, 2)
for t in reversed(range(T)):
    x = cfg_step(net, x, t, 1, w=3.0, betas=betas, abar=abar)
print(x.mean(0), x.std(0))`,
      read: [
        ["Ho and Salimans, Classifier-Free Diffusion Guidance (2022)", "https://arxiv.org/abs/2207.12598"],
        ["Ho, Jain and Abbeel, Denoising Diffusion Probabilistic Models (2020)", "https://arxiv.org/abs/2006.11239"],
      ],
    },
  },
});
