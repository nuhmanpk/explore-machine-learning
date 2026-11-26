// Level content for chapter "nn": intermediate (mid) and advanced (pro) explanations.
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "@nn": {
    mid: "<p>A <b>neural network</b> stacks simple units that each compute a weighted sum plus a <b>non-linear activation</b>. Trained with <b>backpropagation</b> and <b>gradient descent</b>, layers of these units learn their own features. This chapter goes from a single <b>perceptron</b> to multi-layer networks, the role of the <b>learning rate</b>, activations and <b>regularisation</b> such as dropout.</p>",
    pro: "<p>An MLP is a composition <code>f(x) = σ<sub>L</sub>(W<sub>L</sub> … σ<sub>1</sub>(W<sub>1</sub>x + b<sub>1</sub>) … + b<sub>L</sub>)</code>, trained by minimising a differentiable loss with reverse-mode automatic differentiation (backprop) and first-order optimisers (SGD, momentum, Adam). The lessons cover expressivity (linear separability, universal approximation), optimisation (step-size stability, conditioning, vanishing gradients), regularisation (dropout, weight decay) and one gradient-free alternative, neuroevolution. Beyond: convolutional and attention architectures, normalisation layers, residual connections and scaling laws.</p>",
  },
  "nn-neuron": {
    mid: "A <b>perceptron</b> (Rosenblatt, 1958) computes a <b>weighted sum</b> <code>z = w·x + b</code> and fires if <code>z &gt; 0</code> (a <b>step activation</b>); the sigmoid <code>σ(z)</code> gives a smooth 'how sure'. The <b>perceptron learning rule</b> only changes weights after a mistake: <code>w<sub>i</sub> ← w<sub>i</sub> + η(y − ŷ)x<sub>i</sub></code>, here with η = 0.5. If one straight cut (a <b>hyperplane</b>) separates the classes, it is guaranteed to find one; XOR has no such cut.",
    pro: {
      math: "<p>Prediction: <code>ŷ = 𝟙[w·x + b &gt; 0]</code>, <code>x ∈ {0,1}<sup>4</sup></code>. Update on example (x, y): <code>w ← w + η(y − ŷ)x</code>, <code>b ← b + η(y − ŷ)</code>; nothing changes when ŷ = y, and only weights with <code>x<sub>i</sub> = 1</code> move.</p><p><b>Convergence theorem</b> (Novikoff, 1962): if some unit vector u separates the data with margin γ (<code>y′(u·x) ≥ γ</code> using labels ±1) and <code>‖x‖ ≤ R</code>, the perceptron makes at most <code>(R/γ)²</code> mistakes. For non-separable data (XOR) it cycles forever.</p><p>The rule is SGD on the hinge-like perceptron loss <code>max(0, −y′(w·x + b))</code>.</p>",
      notes: [
        "<b>Cost:</b> O(d) per update; online and memory-free apart from w.",
        "<b>Limitation:</b> only linearly separable functions. Minsky and Papert (1969) highlighted XOR, motivating multi-layer networks and, much later, backprop.",
        "<b>Step vs smooth:</b> the step function has zero gradient almost everywhere, so modern networks use sigmoid, tanh or ReLU to train with gradients.",
        "<b>Variants:</b> averaged or voted perceptron for better generalisation, kernel perceptron for non-linear boundaries, and the max-margin cousin: the support vector machine.",
      ],
      code: `import numpy as np

# 8 days, 4 yes/no inputs (sunny, weekend, homework done, friend free)
X = np.array([[1,1,1,1],[1,0,1,1],[0,1,1,0],[1,1,0,1],
              [0,0,1,1],[1,0,0,0],[0,1,0,0],[0,0,0,1]])
y = np.array([1, 1, 1, 1, 0, 0, 0, 0])            # go to the park?

w, b, eta = np.zeros(4), 0.0, 0.5
for epoch in range(20):
    mistakes = 0
    for xi, yi in zip(X, y):
        y_hat = int(w @ xi + b > 0)               # step activation
        if y_hat != yi:
            w += eta * (yi - y_hat) * xi           # perceptron rule
            b += eta * (yi - y_hat)
            mistakes += 1
    if mistakes == 0:
        print("converged after", epoch + 1, "epochs:", w, b)
        break`,
      read: [
        ["Perceptron (Wikipedia)", "https://en.wikipedia.org/wiki/Perceptron"],
        ["scikit-learn: Perceptron", "https://scikit-learn.org/stable/modules/linear_model.html#perceptron"],
      ],
    },
  },
  "nn-playground": {
    mid: "This is a <b>multi-layer perceptron</b> training live: 2 inputs → hidden layers of <b>tanh</b> units → 1 <b>sigmoid</b> output = P(blue). It minimises <b>binary cross-entropy</b> using <b>backpropagation</b> and <b>mini-batch SGD</b> (batch size 10). With zero hidden layers it is just logistic regression and can only draw a straight line; hidden layers combine lines into curves, which is <b>representation learning</b>. Too large a <b>learning rate</b> makes the loss bounce or explode.",
    pro: {
      math: "<p>Forward: <code>h<sub>0</sub> = x ∈ [−1,1]²</code>, <code>h<sub>ℓ</sub> = tanh(W<sub>ℓ</sub>h<sub>ℓ−1</sub> + b<sub>ℓ</sub>)</code> for ℓ = 1..L, <code>p = σ(w<sub>o</sub>·h<sub>L</sub> + b<sub>o</sub>)</code>.</p><p>Loss: <code>ℒ = −(1/B) Σ [y log p + (1−y) log(1−p)]</code>. Backprop: <code>δ<sub>o</sub> = p − y</code>, <code>δ<sub>ℓ</sub> = (W<sub>ℓ+1</sub>ᵀδ<sub>ℓ+1</sub>) ⊙ (1 − h<sub>ℓ</sub>²)</code>, <code>∂ℒ/∂W<sub>ℓ</sub> = δ<sub>ℓ</sub>h<sub>ℓ−1</sub>ᵀ</code>. Update: <code>W ← W − η ∂ℒ/∂W</code> on shuffled mini-batches of B = 10.</p><p>Initialisation <code>W ~ N(0, 1/fan<sub>in</sub>)</code> (Xavier/LeCun-style) keeps activation variance roughly constant across layers, so tanh units start in their responsive range.</p>",
      notes: [
        "<b>Cost:</b> forward and backward passes are each O(Σ<sub>ℓ</sub> n<sub>ℓ−1</sub>n<sub>ℓ</sub>) per example, i.e. proportional to the number of weights.",
        "<b>Non-convex:</b> different random inits ('Forget') reach different solutions; most are similarly good in wide networks.",
        "<b>Capacity:</b> spirals need more units or depth; too much capacity on few points overfits (see the dropout lesson).",
        "<b>Practice:</b> scale inputs, start with Adam or SGD with momentum, tune the learning rate first, watch the loss curve for divergence.",
        "<b>Scale:</b> the same loop on GPUs with autodiff frameworks (PyTorch, JAX) trains models with billions of weights.",
      ],
      code: `import torch, torch.nn as nn
from sklearn.datasets import make_circles

X, y = make_circles(n_samples=400, noise=0.08, factor=0.5, random_state=0)
X, y = torch.tensor(X, dtype=torch.float32), torch.tensor(y, dtype=torch.float32)

torch.manual_seed(0)
model = nn.Sequential(nn.Linear(2, 6), nn.Tanh(), nn.Linear(6, 6), nn.Tanh(), nn.Linear(6, 1))
opt = torch.optim.SGD(model.parameters(), lr=0.1)
loss_fn = nn.BCEWithLogitsLoss()                  # sigmoid + binary cross-entropy

for epoch in range(300):
    for idx in torch.randperm(len(X)).split(10):  # shuffled mini-batches of 10
        loss = loss_fn(model(X[idx]).squeeze(1), y[idx])
        opt.zero_grad(); loss.backward(); opt.step()

with torch.no_grad():
    acc = ((model(X).squeeze(1) > 0) == (y > 0.5)).float().mean()
print(f"loss {loss.item():.3f}  accuracy {acc:.2f}")`,
      read: [
        ["TensorFlow Playground", "https://playground.tensorflow.org/"],
        ["Glorot and Bengio, Understanding the difficulty of training deep feedforward neural networks (2010)", "https://proceedings.mlr.press/v9/glorot10a.html"],
        ["PyTorch: torch.nn", "https://pytorch.org/docs/stable/nn.html"],
      ],
    },
  },
  "nn-car": {
    mid: "This is <b>neuroevolution</b>: a neural network trained by a <b>genetic algorithm</b> instead of backprop. Each car reads N ray <b>sensors</b> into a small <b>feed-forward network</b> with step activations; its <b>fitness</b> is distance gained. The best car is kept unchanged (<b>elitism</b>) and the rest are <b>mutated</b> copies. 'Copy my driving' is <b>behaviour cloning</b>, supervised learning on your (sensors → keys) pairs, which then seeds evolution, much like LLMs imitate text before being improved with rewards.",
    pro: {
      math: "<p>Inputs: for each ray, <code>x<sub>i</sub> = 1 − d<sub>i</sub>/L</code> (0 if nothing within ray length L). Layer: <code>h<sub>j</sub> = 𝟙[Σ<sub>i</sub> w<sub>ji</sub>x<sub>i</sub> &gt; b<sub>j</sub>]</code>; architecture <code>[rays → hidden → 4]</code>, outputs = forward / left / right / reverse.</p><p>Search: (1+λ)-style elitist evolution with one parent θ*. Car 0 is θ*; every other car gets <code>θ ← lerp(θ*, u, α) = (1−α)θ* + αu</code>, <code>u ~ U(−1,1)</code> per weight and bias, α = the 'how different' slider. Fitness = distance gained relative to traffic; cars die on collision or after ~4 s without progress. Because the sim is deterministic, the record never gets worse.</p><p>Behaviour cloning: a sigmoid net <code>[rays+1 → 8 → 4]</code> is trained by backprop on binary cross-entropy over recorded frames.</p>",
      notes: [
        "<b>Cost:</b> each generation costs one simulated episode per car; no gradients needed, so non-differentiable step activations are fine.",
        "<b>Sample efficiency:</b> evolution uses only one scalar per episode, so it scales poorly with parameter count compared with gradient methods, though it parallelises perfectly.",
        "<b>Overfitting:</b> a champion evolved on one road often fails on a new one; evaluating on several random roads (as the pre-trained driver was) improves generalisation.",
        "<b>Behaviour cloning pitfall:</b> covariate shift. Small errors take the policy into states the expert never visited; DAgger fixes this by labelling the learner's own states.",
        "<b>Modern variants:</b> CMA-ES, OpenAI evolution strategies (gradient estimates from perturbations), NEAT (evolving topology), and imitation-then-RL pipelines like RLHF.",
      ],
      code: `import numpy as np
import gymnasium as gym

rng = np.random.default_rng(0)
env = gym.make("CartPole-v1")
shapes = [(6, 4), (6,), (2, 6), (2,)]                  # obs -> 6 step units -> 2 actions

def act(theta, obs):
    W1, b1, W2, b2 = theta
    h = (W1 @ obs > b1).astype(float)                  # step activation
    return int(np.argmax(W2 @ h - b2))

def fitness(theta, seed=0):
    obs, _ = env.reset(seed=seed); total = 0.0
    for _ in range(500):
        obs, r, term, trunc, _ = env.step(act(theta, obs)); total += r
        if term or trunc: break
    return total

best = [rng.uniform(-1, 1, s) for s in shapes]; alpha = 0.2
for gen in range(30):
    pop = [best] + [[(1 - alpha) * p + alpha * rng.uniform(-1, 1, p.shape) for p in best] for _ in range(19)]
    best = max(pop, key=fitness)                       # elitism: car 0 is the old champion
    print(gen, fitness(best))`,
      read: [
        ["Genetic algorithm (Wikipedia)", "https://en.wikipedia.org/wiki/Genetic_algorithm"],
        ["Salimans et al., Evolution Strategies as a Scalable Alternative to Reinforcement Learning (2017)", "https://arxiv.org/abs/1703.03864"],
        ["Neuroevolution (Wikipedia)", "https://en.wikipedia.org/wiki/Neuroevolution"],
      ],
    },
  },
  "nn-lr": {
    mid: "<b>Gradient descent</b> steps downhill: <code>w ← w − η∇L(w)</code>. The <b>learning rate</b> η is the most important knob: too small crawls, too large overshoots and <b>diverges</b>. In a narrow valley (<b>ill-conditioned</b> loss) the steep direction caps η, so progress along the floor is slow and steps zig-zag. <b>Momentum</b> accumulates consistent gradients and cancels oscillating ones; <b>learning-rate schedules</b> and <b>Adam</b> (per-parameter step sizes) are the standard fixes.",
    pro: {
      math: "<p>On a quadratic <code>L = ½λw²</code>, GD gives <code>w<sub>t+1</sub> = (1 − ηλ)w<sub>t</sub></code>: stable iff <code>η &lt; 2/λ</code>, contraction factor <code>|1 − ηλ|</code>. With curvatures λ<sub>min</sub> = 0.1 and λ<sub>max</sub> = 3 (condition number κ = 30), η is capped by λ<sub>max</sub> and the flat direction converges at <code>1 − 2/κ</code> at best.</p><p>Heavy-ball momentum: <code>v ← βv − η∇L</code>, <code>w ← w + v</code>, β = 0.9–0.95; optimally tuned it improves the rate to about <code>1 − 2/√κ</code>. Schedule: <code>η<sub>t</sub> = η<sub>0</sub>/(1 + 0.04t)</code>.</p><p>Adam: <code>m ← β<sub>1</sub>m + (1−β<sub>1</sub>)g</code>, <code>v ← β<sub>2</sub>v + (1−β<sub>2</sub>)g²</code>, <code>m̂ = m/(1−β<sub>1</sub><sup>t</sup>)</code>, <code>v̂ = v/(1−β<sub>2</sub><sup>t</sup>)</code>, <code>w ← w − η m̂/(√v̂ + ε)</code>.</p>",
      notes: [
        "<b>Cost:</b> each method is O(d) extra work per step; momentum stores one extra vector, Adam two.",
        "<b>Stochastic gradients:</b> with mini-batches, gradient noise means a constant η never fully settles (hence decay schedules); the noise also helps escape sharp minima.",
        "<b>High dimensions:</b> saddle points and flat plateaus are more common obstacles than bad local minima.",
        "<b>Practice:</b> tune η first (a log-scale sweep or LR range test), then use warm-up plus cosine decay; Adam's defaults are β<sub>1</sub> = 0.9, β<sub>2</sub> = 0.999.",
        "<b>At scale:</b> AdamW (decoupled weight decay) is the default for transformers; large-batch training uses linear LR scaling with warm-up.",
      ],
      code: `import numpy as np

H = np.diag([0.1, 3.0])                       # narrow valley: curvature 0.1 along, 3 across
grad = lambda w: H @ w
loss = lambda w: 0.5 * w @ H @ w

def run(eta, beta=0.0, steps=100):
    w, v = np.array([10.0, 1.0]), np.zeros(2)
    for _ in range(steps):
        v = beta * v - eta * grad(w)          # beta = 0 is plain gradient descent
        w = w + v
    return loss(w)

for eta in [0.1, 0.6, 0.66, 0.7]:             # stability limit is 2 / 3 = 0.667
    print(f"GD eta={eta}: loss {run(eta):.3g}")
print(f"momentum eta=0.3, beta=0.9: loss {run(0.3, 0.9):.3g}")`,
      read: [
        ["Goh, Why Momentum Really Works (Distill, 2017)", "https://distill.pub/2017/momentum/"],
        ["Ruder, An overview of gradient descent optimization algorithms (2016)", "https://arxiv.org/abs/1609.04747"],
        ["Kingma and Ba, Adam: A Method for Stochastic Optimization (2014)", "https://arxiv.org/abs/1412.6980"],
      ],
    },
  },
  "nn-backprop": {
    mid: "<b>Backpropagation</b> applies the <b>chain rule</b> from the loss backwards through the network, giving every weight its share of the blame. On this 2-2-1 sigmoid network, the output's error signal <b>δ</b> is computed once and reused for every weight behind it. A <b>gradient check</b> compares these analytic gradients with finite differences. Since <code>σ′(z) ≤ 0.25</code>, multiplying many such factors makes early layers learn slowly: <b>vanishing gradients</b>.",
    pro: {
      math: "<p>Network: <code>h<sub>j</sub> = σ(Σ<sub>i</sub> w1<sub>ij</sub>x<sub>i</sub> + b1<sub>j</sub>)</code>, <code>o = σ(Σ<sub>j</sub> w2<sub>j</sub>h<sub>j</sub> + b2)</code>, loss <code>L = (o − y)²</code>, with <code>σ′(z) = σ(z)(1 − σ(z))</code>.</p><p>Output delta: <code>δ<sub>o</sub> = 2(o − y)·o(1 − o)</code>, so <code>∂L/∂w2<sub>j</sub> = δ<sub>o</sub>h<sub>j</sub></code>. Hidden deltas: <code>δ<sub>j</sub> = δ<sub>o</sub>·w2<sub>j</sub>·h<sub>j</sub>(1 − h<sub>j</sub>)</code>, so <code>∂L/∂w1<sub>ij</sub> = δ<sub>j</sub>x<sub>i</sub></code>. Update <code>w ← w − η∂L/∂w</code> (full batch in 'watch it learn').</p><p>Gradient check: <code>(L(w+ε) − L(w−ε))/2ε</code> with ε = 10<sup>−4</sup> has O(ε²) error; agreement to about 10<sup>−9</sup> confirms the derivation.</p>",
      notes: [
        "<b>Cost:</b> reverse-mode autodiff gives all N partial derivatives for roughly 2–3× the cost of one forward pass; finite differences would need 2N forward passes.",
        "<b>Memory:</b> backprop stores every activation from the forward pass; gradient checkpointing trades recomputation for memory in large models.",
        "<b>Symmetry:</b> identical initial weights give identical gradients, so hidden units stay clones; random init breaks the tie.",
        "<b>Vanishing / exploding gradients:</b> mitigated by ReLU-family activations, careful init (Xavier, He), normalisation layers and residual connections.",
        "<b>In practice:</b> frameworks (PyTorch autograd, JAX) build the computation graph and apply local derivative rules automatically; gradient checks are still how custom ops are tested.",
      ],
      code: `import numpy as np

rng = np.random.default_rng(0)
sig = lambda z: 1 / (1 + np.exp(-z))
x, y = np.array([1.0, 0.0]), 1.0
W1, b1, w2, b2 = rng.normal(size=(2, 2)), np.zeros(2), rng.normal(size=2), 0.0

def loss(W1, w2):
    h = sig(W1.T @ x + b1); o = sig(w2 @ h + b2)
    return (o - y) ** 2, h, o

L, h, o = loss(W1, w2)
d_o = 2 * (o - y) * o * (1 - o)                 # blame at the output
g_w2 = d_o * h
g_W1 = np.outer(x, d_o * w2 * h * (1 - h))      # blame passed backwards

eps = 1e-4                                       # central finite-difference check
E = np.zeros_like(W1); E[0, 1] = eps
num = (loss(W1 + E, w2)[0] - loss(W1 - E, w2)[0]) / (2 * eps)
print("analytic", g_W1[0, 1], "numeric", num, "diff", abs(g_W1[0, 1] - num))`,
      read: [
        ["3Blue1Brown: What is backpropagation really doing?", "https://www.3blue1brown.com/lessons/backpropagation"],
        ["Backpropagation (Wikipedia)", "https://en.wikipedia.org/wiki/Backpropagation"],
        ["PyTorch: Autograd mechanics", "https://pytorch.org/docs/stable/notes/autograd.html"],
      ],
    },
  },
  "nn-activation": {
    mid: "Without a <b>non-linear activation</b>, stacked layers collapse: a composition of linear maps is one linear map, so the <b>decision boundary</b> stays a straight line and circles, XOR or spirals are impossible. Non-linearities like <b>ReLU</b> <code>max(0, z)</code>, <b>tanh</b> and <b>sigmoid</b> fix this; with enough units a one-hidden-layer net can approximate any continuous function (<b>universal approximation theorem</b>). Sigmoid's slope ≤ 0.25 causes <b>vanishing gradients</b> in deep nets; ReLU can suffer <b>dying units</b>.",
    pro: {
      math: "<p>Collapse: <code>W<sub>3</sub>(W<sub>2</sub>(W<sub>1</sub>x + b<sub>1</sub>) + b<sub>2</sub>) + b<sub>3</sub> = Wx + b</code> with <code>W = W<sub>3</sub>W<sub>2</sub>W<sub>1</sub></code>, <code>b = W<sub>3</sub>W<sub>2</sub>b<sub>1</sub> + W<sub>3</sub>b<sub>2</sub> + b<sub>3</sub></code>; the boundary <code>w·x + b = 0</code> is a line.</p><p>Derivatives: <code>ReLU′(z) = 𝟙[z &gt; 0]</code>, <code>tanh′(z) = 1 − tanh²z ≤ 1</code>, <code>σ′(z) = σ(1−σ) ≤ ¼</code>. Backprop multiplies one such factor (times a weight) per layer, so with sigmoid the first-layer gradient can shrink like <code>(¼)<sup>L</sup></code>.</p><p>Both demo networks share seed, data, learning rate 0.5, full-batch GD and a sigmoid output with cross-entropy; only the hidden activation differs. The step activation is trained with a surrogate (hard-tanh-style) gradient.</p>",
      notes: [
        "<b>Cost:</b> ReLU is a comparison; sigmoid and tanh need an exponential, which matters little next to matrix multiplies.",
        "<b>ReLU boundaries</b> are piecewise linear; the number of linear regions grows with width and, faster, with depth.",
        "<b>Dying ReLU:</b> a unit whose pre-activation is negative for all inputs has zero gradient forever. Remedies: lower learning rate, leaky ReLU, He initialisation.",
        "<b>Modern choices:</b> GELU and SiLU/Swish (smooth ReLU-like) in transformers, gated variants such as SwiGLU in feed-forward blocks.",
        "<b>Universal approximation</b> says a solution exists, not that gradient descent will find it or how many units it needs; depth often buys exponential efficiency.",
      ],
      code: `import torch, torch.nn as nn
from sklearn.datasets import make_circles

X, y = make_circles(n_samples=400, noise=0.08, factor=0.5, random_state=0)
X, y = torch.tensor(X, dtype=torch.float32), torch.tensor(y, dtype=torch.float32)

def train(act):
    torch.manual_seed(0)                          # same init for every activation
    net = nn.Sequential(nn.Linear(2, 8), act, nn.Linear(8, 8), act, nn.Linear(8, 1))
    opt = torch.optim.SGD(net.parameters(), lr=0.5)
    for _ in range(2000):                         # full-batch gradient descent
        loss = nn.functional.binary_cross_entropy_with_logits(net(X).squeeze(1), y)
        opt.zero_grad(); loss.backward(); opt.step()
    acc = ((net(X).squeeze(1) > 0) == (y > 0.5)).float().mean().item()
    return loss.item(), acc

for name, act in [("linear", nn.Identity()), ("sigmoid", nn.Sigmoid()),
                  ("tanh", nn.Tanh()), ("ReLU", nn.ReLU())]:
    print(name, "loss %.3f  accuracy %.2f" % train(act))`,
      read: [
        ["Universal approximation theorem (Wikipedia)", "https://en.wikipedia.org/wiki/Universal_approximation_theorem"],
        ["Activation function (Wikipedia)", "https://en.wikipedia.org/wiki/Activation_function"],
        ["He et al., Delving Deep into Rectifiers (2015)", "https://arxiv.org/abs/1502.01852"],
      ],
    },
  },
  "nn-dropout": {
    mid: "Both brains are MLPs (2 → 16 → 16 → 1, tanh, Adam with lr 0.02) on just 40 noisy points, so the plain one <b>overfits</b>: training loss falls while test loss rises. <b>Dropout</b> zeroes each hidden unit with probability p on every step, so units cannot <b>co-adapt</b>; at test time all units are used. <b>Weight decay</b> adds an <b>L2 penalty</b> that keeps weights small and the boundary smooth. Both are <b>regularisation</b>: a slightly worse training fit for lower variance.",
    pro: {
      math: "<p>Inverted dropout: <code>h̃ = (m ⊙ h)/(1 − p)</code> with <code>m<sub>j</sub> ~ Bernoulli(1 − p)</code>, a fresh mask per example per step. Since <code>E[h̃] = h</code>, inference uses the full network unscaled. Training samples one of 2<sup>32</sup> thinned sub-networks (32 hidden units) with shared weights; the full net approximates their geometric-mean ensemble.</p><p>Weight decay: loss <code>ℒ + ½λ‖w‖²</code> (biases excluded), i.e. <code>g ← g + λw</code> before the Adam step. With Adam this is coupled L2, not decoupled AdamW (<code>w ← w − ηλw</code> applied outside the adaptive scaling). The demo offers λ ∈ {0, 0.001, 0.003, 0.01, 0.03, 0.1}.</p><p>Data: label <code>y = 𝟙[x<sub>2</sub> &gt; 0.35 sin(2.2x<sub>1</sub>) + ε]</code> with 12% label noise; 40 training and 300 test points.</p>",
      notes: [
        "<b>Cost:</b> dropout adds an O(units) mask per step and no inference cost; it usually needs more epochs to converge.",
        "<b>Signature of overfitting:</b> a widening train/test gap. The unregularised test loss blows up because it becomes confidently wrong on noisy regions.",
        "<b>Tuning:</b> p ≈ 0.1–0.5 for hidden layers; smaller nets and big datasets need little. Early stopping and data augmentation are complementary regularisers.",
        "<b>Interactions:</b> dropout and batch norm can conflict (variance shift); large pretrained transformers often use low or zero dropout and rely on AdamW weight decay.",
        "<b>Variants:</b> DropConnect (drop weights), spatial dropout for CNN feature maps, stochastic depth for residual nets, and Monte Carlo dropout for uncertainty estimates.",
      ],
      code: `import torch, torch.nn as nn

torch.manual_seed(0)
def data(n):
    X = torch.rand(n, 2) * 2 - 1
    y = (X[:, 1] > 0.35 * torch.sin(2.2 * X[:, 0])).float()
    flip = torch.rand(n) < 0.12                   # 12% label noise
    return X, torch.where(flip, 1 - y, y)
(Xtr, ytr), (Xte, yte) = data(40), data(300)

def run(p, wd):
    torch.manual_seed(1)
    net = nn.Sequential(nn.Linear(2, 16), nn.Tanh(), nn.Dropout(p),
                        nn.Linear(16, 16), nn.Tanh(), nn.Dropout(p), nn.Linear(16, 1))
    opt = torch.optim.Adam(net.parameters(), lr=0.02, weight_decay=wd)  # coupled L2
    bce = nn.BCEWithLogitsLoss()
    for _ in range(1500):
        net.train(); loss = bce(net(Xtr).squeeze(1), ytr)
        opt.zero_grad(); loss.backward(); opt.step()
    net.eval()                                    # dropout off: all units awake
    with torch.no_grad():
        return bce(net(Xtr).squeeze(1), ytr).item(), bce(net(Xte).squeeze(1), yte).item()

for p, wd in [(0.0, 0.0), (0.3, 0.0), (0.0, 0.01), (0.3, 0.01)]:
    print(f"dropout {p}, decay {wd}: train %.3f  test %.3f" % run(p, wd))`,
      read: [
        ["Srivastava et al., Dropout: A Simple Way to Prevent Neural Networks from Overfitting (JMLR, 2014)", "https://jmlr.org/papers/v15/srivastava14a.html"],
        ["Loshchilov and Hutter, Decoupled Weight Decay Regularization (2017)", "https://arxiv.org/abs/1711.05101"],
        ["PyTorch: torch.nn.Dropout", "https://pytorch.org/docs/stable/generated/torch.nn.Dropout.html"],
      ],
    },
  },
});
