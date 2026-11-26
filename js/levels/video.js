// Level content for chapter "video": intermediate (mid) and advanced (pro) explanations.
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "@video": {
    mid: "<p>Video adds <b>time</b> to images. The key quantity is <b>motion</b>: which way each pixel moved between frames (<b>optical flow</b>). With it you can predict future frames, compress video, or invent in-between frames for slow motion.</p>",
    pro: "<p>Most video methods rest on <b>brightness constancy</b>, <code>I<sub>t</sub>(x) ≈ I<sub>t+1</sub>(x + d(x))</code>, either estimated explicitly (block matching, Lucas–Kanade, RAFT) or learned implicitly. The lessons cover autoregressive next-frame prediction p(x<sub>t+1</sub> | x<sub>≤t</sub>), dense flow estimation, and motion-compensated interpolation with its occlusion problem. Modern generators (Sora, Veo) compress video to latent spacetime patches and denoise whole clips jointly with diffusion transformers; world models (Genie) predict the next frame given an action.</p>",
  },
  "video-next": {
    mid: "An <b>autoregressive next-frame predictor</b>: an MLP takes two 24×24 frames (two, so it can infer <b>velocity</b>) and outputs a probability for each pixel of the next frame, trained with per-pixel <b>binary cross-entropy</b>. Feeding its own predictions back in produces a \"dream\", but small errors compound: <b>exposure bias</b>.",
    pro: {
      math: "<p>Model: <code>x̂<sub>t+1</sub> = σ(W₂ ReLU(W₁[x<sub>t−1</sub>; x<sub>t</sub>] + b₁) + b₂)</code>, with 1152 → 96 → 576. Loss per frame: <code>ℒ = −Σ<sub>p</sub> ω<sub>p</sub>[x<sub>p</sub> log x̂<sub>p</sub> + (1−x<sub>p</sub>) log(1−x̂<sub>p</sub>)]</code>, where lit pixels get weight ω = 3 so the ball is not ignored. Adam, lr 0.002, batch 16.</p><p>Metric: <code>IoU = |A ∩ B| / |A ∪ B|</code> between thresholded prediction and truth; \"dream match\" averages IoU over a 15-step rollout x̂<sub>t+k+1</sub> = f(x̂<sub>t+k−1</sub>, x̂<sub>t+k</sub>).</p>",
      notes: [
        "Mostly-black inputs make the first layer a sparse matmul: cost scales with lit pixels, which is why browser training is fast.",
        "<b>Exposure bias</b>: trained only on real frames, the model sees its own blurry outputs at rollout time, which are out of distribution. Remedies: scheduled sampling, training on rollouts, latent-space prediction.",
        "Deterministic MSE/BCE predictors blur when the future is uncertain; stochastic models (VAEs, diffusion) sample sharp alternatives.",
        "Sora-style generators: autoencoder → latent spacetime patches → diffusion transformer denoising the whole clip, with text conditioning.",
        "Action-conditioned world models (Genie, GameNGen) are close to this demo: next frame given past frames and an action.",
      ],
      code: `import torch, torch.nn as nn, torch.nn.functional as F

S = 24
yy, xx = torch.meshgrid(torch.arange(S), torch.arange(S), indexing="ij")
def clips(n):                                         # three frames of a ball moving in a straight line
    pos, vel = torch.rand(n, 2) * 12 + 6, (torch.rand(n, 2) - 0.5) * 3
    draw = lambda p: (((yy - p[:, :1, None]) ** 2 + (xx - p[:, 1:, None]) ** 2) < 2.5).float().view(n, -1)
    return draw(pos), draw(pos + vel), draw(pos + 2 * vel)

net = nn.Sequential(nn.Linear(2 * S * S, 96), nn.ReLU(), nn.Linear(96, S * S))
opt = torch.optim.Adam(net.parameters(), 2e-3)
for step in range(3000):
    a, b, c = clips(16)
    loss = F.binary_cross_entropy_with_logits(net(torch.cat([a, b], 1)), c, pos_weight=torch.tensor(3.0))
    opt.zero_grad(); loss.backward(); opt.step()

a, b, c = clips(200)
pred, truth = torch.sigmoid(net(torch.cat([a, b], 1))) > 0.5, c > 0
print("one-step IoU:", ((pred & truth).sum(1) / ((pred | truth).sum(1) + 1e-9)).mean().item())`,
      read: [
        ["Peebles and Xie, Scalable Diffusion Models with Transformers (2022)", "https://arxiv.org/abs/2212.09748"],
        ["Bengio et al., Scheduled Sampling for Sequence Prediction with Recurrent Neural Networks (2015)", "https://arxiv.org/abs/1506.03099"],
      ],
    },
  },
  "video-flow": {
    mid: "<b>Block-matching optical flow</b>: cut frame A into b×b blocks and, for each, test every shift within ±r in frame B, keeping the one with the lowest <b>sum of absolute differences</b> (SAD). It assumes <b>brightness constancy</b>. Flat regions and straight edges are ambiguous (the <b>aperture problem</b>). Accuracy is the <b>end-point error</b> against known true motion.",
    pro: {
      math: "<p>For block B and displacement d with |d<sub>x</sub>|, |d<sub>y</sub>| ≤ r: <code>C(d) = Σ<sub>x∈B</sub> |I<sub>A</sub>(x) − I<sub>B</sub>(x + d)| + λ‖d‖<sub>1</sub></code>, d* = argmin C. A parabola through C at d* and its neighbours gives the sub-pixel offset <code>δ = (C<sub>−1</sub> − C<sub>+1</sub>) / (2(C<sub>−1</sub> − 2C<sub>0</sub> + C<sub>+1</sub>))</code>.</p><p>Aperture problem: the <b>structure tensor</b> <code>M = Σ<sub>B</sub> ∇I ∇Iᵀ</code> must have two large eigenvalues (corner or texture) for d to be determined. End-point error: <code>EPE = mean ‖d<sub>est</sub> − d<sub>true</sub>‖₂</code>.</p>",
      notes: [
        "Exhaustive search costs O(b²·(2r+1)²) per block; coarse-to-fine pyramids handle large motion without huge windows.",
        "Larger blocks reduce noise variance roughly like 1/b² but assume one translation per block, failing at motion boundaries, rotation and zoom.",
        "SSD is maximum-likelihood under Gaussian noise; SAD is more robust to outliers; NCC tolerates brightness changes.",
        "Lucas–Kanade linearises brightness constancy into a 2×2 least-squares system per window; Horn–Schunck adds global smoothness.",
        "Deep flow (FlowNet, PWC-Net, RAFT) builds a correlation cost volume like the match map and refines flow iteratively; trained on synthetic ground truth (FlyingChairs, Sintel).",
      ],
      code: `import numpy as np

rng = np.random.default_rng(0)
A = rng.random((96, 128))
true_d = np.array([3, -2])                                     # (dy, dx)
B = np.roll(A, true_d, axis=(0, 1)) + 0.08 * rng.standard_normal(A.shape)

def match(i, j, b=8, r=6):                                     # exhaustive SAD search for one block
    blk = A[i:i + b, j:j + b]
    shifts = [(dy, dx) for dy in range(-r, r + 1) for dx in range(-r, r + 1)]
    cost = [np.abs(blk - B[i + dy:i + dy + b, j + dx:j + dx + b]).sum() + 1e-3 * (abs(dy) + abs(dx))
            for dy, dx in shifts]
    return np.array(shifts[int(np.argmin(cost))])

flow = np.array([match(i, j) for i in range(8, 80, 8) for j in range(8, 112, 8)])
print("mean end-point error:", np.linalg.norm(flow - true_d, axis=1).mean())`,
      read: [
        ["Optical flow (Wikipedia)", "https://en.wikipedia.org/wiki/Optical_flow"],
        ["Block-matching algorithm (Wikipedia)", "https://en.wikipedia.org/wiki/Block-matching_algorithm"],
        ["Teed and Deng, RAFT: Recurrent All-Pairs Field Transforms for Optical Flow (2020)", "https://arxiv.org/abs/2003.12039"],
      ],
    },
  },
  "video-interp": {
    mid: "<b>Frame interpolation</b> creates the frame at time t between A and B. <b>Frame repetition</b> judders; <b>cross-fade</b> <code>(1−t)A + tB</code> leaves ghosts at moving edges. <b>Motion-compensated interpolation</b> moves each pixel along its flow vector by <b>backward warping</b> and blends the two fetches. Regions visible in only one frame (<b>occlusion</b>) still tear.",
    pro: {
      math: "<p>Cross-fade: <code>I<sub>t</sub> = (1−t)I<sub>0</sub> + tI<sub>1</sub></code>. Motion-compensated, for output pixel p with motion v through p at time t: <code>I<sub>t</sub>(p) = (1−t)·I<sub>0</sub>(p − t·v) + t·I<sub>1</sub>(p + (1−t)·v)</code>, sampled bilinearly. Because flow lives on A's grid, v for each p is chosen from nearby candidates by minimising a bilateral 3×3 SAD <code>Σ|I<sub>0</sub>(p − tv + δ) − I<sub>1</sub>(p + (1−t)v + δ)|</code>.</p><p>Visibility-aware blending (left out here on purpose) uses occlusion masks V<sub>0</sub>, V<sub>1</sub>: <code>I<sub>t</sub> = [(1−t)V<sub>0</sub>Ĩ<sub>0</sub> + tV<sub>1</sub>Ĩ<sub>1</sub>] / [(1−t)V<sub>0</sub> + tV<sub>1</sub>]</code>. Error is RMSE over RGB against the exact rendered frame at t = ½.</p>",
      notes: [
        "Per-pixel cost is a handful of bilinear fetches per candidate vector; the flow estimation (8×8 blocks, ±12 search) dominates.",
        "Cross-fade is MSE-optimal only with no motion; with motion it produces double exposure.",
        "Occlusion artefacts remain even with perfect flow (\"Perfect arrows\" mode): it is a visibility problem, not an accuracy problem.",
        "Uses: slow motion, 24→60 fps TV motion smoothing, B-frames in codecs.",
        "Deep interpolators: Super SloMo (bidirectional flow + learned visibility maps), DAIN (depth), RIFE (direct intermediate flow), FILM (multi-scale shared features, large motion).",
      ],
      code: `import numpy as np
from scipy.ndimage import map_coordinates

H, W = 64, 96
yy, xx = np.mgrid[0:H, 0:W].astype(float)
def scene(t):                                   # square moving right by 20 px
    img = np.full((H, W), 0.2)
    x0 = 20 + 20 * t
    img[24:40, int(x0):int(x0) + 16] = 1.0
    return img

I0, I1, truth = scene(0), scene(1), scene(0.5)
t, v = 0.5, np.zeros((2, H, W))
v[1][(yy >= 24) & (yy < 40) & (xx >= 30) & (xx < 46)] = 20      # flow at the halfway square

warp = lambda I, dy, dx: map_coordinates(I, [yy + dy, xx + dx], order=1, mode="nearest")
fade = (1 - t) * I0 + t * I1
mc = (1 - t) * warp(I0, -t * v[0], -t * v[1]) + t * warp(I1, (1 - t) * v[0], (1 - t) * v[1])
rmse = lambda a: np.sqrt(((a - truth) ** 2).mean()) * 100
print(f"cross-fade RMSE {rmse(fade):.1f}%  motion-compensated RMSE {rmse(mc):.1f}%")`,
      read: [
        ["Motion interpolation (Wikipedia)", "https://en.wikipedia.org/wiki/Motion_interpolation"],
        ["Jiang et al., Super SloMo (2017)", "https://arxiv.org/abs/1712.00080"],
        ["Reda et al., FILM: Frame Interpolation for Large Motion (2022)", "https://arxiv.org/abs/2202.04901"],
      ],
    },
  },
});
