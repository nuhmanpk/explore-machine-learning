// Level content for chapter "optim": intermediate (mid) and advanced (pro) explanations.
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "@optim": {
    mid: "<p><b>Optimisation</b> means finding the input that maximises or minimises an <b>objective function</b>. When gradients are unavailable or the landscape is full of <b>local optima</b>, we use <b>black-box</b> (derivative-free) methods that only evaluate the score: genetic algorithms, simulated annealing, particle swarms and hyperparameter search. The central tension is <b>exploration vs exploitation</b>.</p>",
    pro: "<p>The problem is <code>x* = argmin<sub>x∈𝒳</sub> f(x)</code> where f may be non-convex, noisy, discrete or non-differentiable. Stochastic local search (simulated annealing) and population methods (GA, PSO, evolution strategies) trade guarantees for generality; the No Free Lunch theorems say no method wins on all problems. Hyperparameter tuning is the same problem with an expensive, noisy f measured on validation data, adding the statistical issue of selection bias. Beyond: CMA-ES, Bayesian optimisation with Gaussian processes or TPE, multi-fidelity methods (Hyperband, successive halving), and gradient-based methods (SGD, Adam), which dominate whenever f is differentiable.</p>",
  },
  "opt-genetic": {
    mid: "A <b>genetic algorithm (GA)</b> evolves a <b>population</b> of candidate solutions using only a <b>fitness function</b>. Each generation: <b>selection</b> (here size-3 tournaments) picks parents, single-point <b>crossover</b> mixes them, and <b>mutation</b> flips each bit with probability μ; <b>elitism</b> keeps the best unchanged. μ = 0 leads to <b>premature convergence</b>; μ near 0.5 is random guessing; <code>μ ≈ 1/L</code> for L bits is a common rule of thumb.",
    pro: {
      math: "<p>Genomes <code>x ∈ {0, 1}<sup>L</sup></code>, fitness <code>f(x) = Σ<sub>i</sub> 1[x<sub>i</sub> = t<sub>i</sub>]</code> (Hamming matches to a target t). Tournament selection draws 3 individuals uniformly and keeps the fittest. Single-point crossover at cut c: <code>child = (a<sub>1..c</sub>, b<sub>c+1..L</sub>)</code>. Mutation: <code>x<sub>i</sub> ← 1 − x<sub>i</sub></code> with probability μ independently.</p><p>With <code>μ = 1/L</code> a child has on average one flipped bit and keeps all others with probability <code>(1 − 1/L)<sup>L</sup> ≈ e<sup>−1</sup></code>. Holland's <b>schema theorem</b> and the <b>building-block hypothesis</b> motivate crossover: short, fit patterns from different parents can combine.</p>",
      notes: [
        "Cost is O(G · N · cost(f)) for G generations of N individuals; fitness evaluation usually dominates and parallelises trivially.",
        "No convergence guarantee to the global optimum; results depend on representation, operators and population size.",
        "Selection pressure (tournament size, elitism) vs diversity (mutation, population size) is the main tuning trade-off.",
        "Modern relatives: CMA-ES for continuous problems, NSGA-II for multi-objective optimisation, neuroevolution (NEAT) and evolutionary neural architecture search.",
      ],
      code: `import numpy as np

rng = np.random.default_rng(0)
L, N, mu = 40, 60, 1 / 40
target = rng.integers(0, 2, L)
fitness = lambda P: (P == target).sum(axis=1)        # Hamming matches
pop = rng.integers(0, 2, (N, L))
for gen in range(300):
    f = fitness(pop)
    if f.max() == L:
        break
    def pick():                                      # size-3 tournament
        idx = rng.integers(0, N, 3)
        return pop[idx[np.argmax(f[idx])]]
    children = [pop[np.argmax(f)].copy()]            # elitism
    while len(children) < N:
        a, b, cut = pick(), pick(), rng.integers(1, L)
        child = np.concatenate([a[:cut], b[cut:]])   # single-point crossover
        child ^= (rng.random(L) < mu).astype(child.dtype)   # bit-flip mutation
        children.append(child)
    pop = np.array(children)
print("generation", gen, "best fitness", fitness(pop).max(), "/", L)`,
      read: [
        ["Genetic algorithm (Wikipedia)", "https://en.wikipedia.org/wiki/Genetic_algorithm"],
        ["Tournament selection (Wikipedia)", "https://en.wikipedia.org/wiki/Tournament_selection"],
      ],
    },
  },
  "opt-anneal": {
    mid: "<b>Simulated annealing</b> is a <b>stochastic local search</b>: propose a small random change (here a <b>2-opt</b> move that reverses a stretch of the route), always accept improvements, and accept a worse route with probability <code>e<sup>−Δ/T</sup></code> (the <b>Metropolis rule</b>). The <b>temperature</b> T cools over time, so early on it explores freely and later it settles. Pure <b>hill climbing</b> (never accepting worse) gets stuck in the first <b>local optimum</b>.",
    pro: {
      math: "<p>State: a tour r of the cities, cost <code>E(r)</code> = total length. Propose r′ by a 2-opt move (reverse the segment between cut points i and j), <code>Δ = E(r′) − E(r)</code>, accept with probability <code>min(1, e<sup>−Δ/T</sup>)</code>.</p><p>At fixed T this is a Metropolis–Hastings chain with stationary distribution <code>π<sub>T</sub>(r) ∝ e<sup>−E(r)/T</sup></code> (Boltzmann), which concentrates on the global minima as <code>T → 0</code>. The demo cools geometrically: <code>T(t) = T<sub>0</sub>(T<sub>end</sub>/T<sub>0</sub>)<sup>t/N</sup></code>. A logarithmic schedule <code>T(t) = c / log(1 + t)</code> provably converges to the optimum (Hajek, 1988), but far too slowly to use.</p>",
      notes: [
        "Each step is O(1) with incremental 2-opt cost (only two edges change), or O(n) if the whole tour is recomputed.",
        "The TSP is NP-hard: n cities have (n − 1)!/2 tours, so heuristics are the norm; the demo's reference is a strong heuristic, not a proven optimum.",
        "Set T<sub>0</sub> so that early acceptance of worse moves is around 50 to 80%; cool slowly enough that the acceptance rate decays smoothly.",
        "Restarts, reheating and parallel tempering (several temperatures swapping states) are common upgrades; dedicated TSP solvers use Lin–Kernighan moves.",
        "In SciPy: <code>scipy.optimize.dual_annealing</code> for continuous problems.",
      ],
      code: `import numpy as np

rng = np.random.default_rng(0)
n = 30
pts = rng.random((n, 2))
length = lambda r: np.linalg.norm(pts[r] - pts[np.roll(r, -1)], axis=1).sum()
route = rng.permutation(n)
cur = best = length(route)
T0, T_end, N = 1.0, 1e-3, 50000
for t in range(N):
    T = T0 * (T_end / T0) ** (t / N)                    # geometric cooling
    i, j = sorted(rng.choice(n, 2, replace=False))
    cand = route.copy()
    cand[i:j + 1] = cand[i:j + 1][::-1]                 # 2-opt move
    delta = length(cand) - cur
    if delta < 0 or rng.random() < np.exp(-delta / T):  # Metropolis rule
        route, cur = cand, cur + delta
        best = min(best, cur)
print(f"final tour length {cur:.3f}, best seen {best:.3f}")`,
      read: [
        ["Simulated annealing (Wikipedia)", "https://en.wikipedia.org/wiki/Simulated_annealing"],
        ["2-opt (Wikipedia)", "https://en.wikipedia.org/wiki/2-opt"],
      ],
    },
  },
  "opt-tune": {
    mid: "<b>Hyperparameters</b> are settings you choose rather than learn, here k and an inverse-distance weight power p for <b>k-nearest neighbours</b>. Split the data into <b>train</b>, <b>validation</b> and <b>test</b>; try settings by <b>grid search</b> or <b>random search</b>, pick the best on validation, and report the test score once for the winner only. Picking the best of many noisy scores is biased upwards (the <b>winner's curse</b>), and tuning on the test set is <b>data leakage</b>.",
    pro: {
      math: "<p>Each neighbour votes with weight <code>w(d) = 1/(d + 0.05)<sup>p</sup></code>, with <code>k ∈ {1, …, 25}</code> and <code>p ∈ [0, 3]</code> (p = 0 is a plain majority vote). Search solves <code>λ* = argmax<sub>λ∈Λ</sub> Acc<sub>val</sub>(model<sub>λ</sub>)</code> over a budget of B tries.</p><p><b>Random search</b> beats grid search when only a few dimensions matter: with B random tries, every one tests a fresh value of the important knob, whereas a d-dimensional grid tests only <code>B<sup>1/d</sup></code> distinct values of it. Selection bias: <code>E[max<sub>λ</sub> Acc<sub>val</sub>(λ)] ≥ max<sub>λ</sub> E[Acc<sub>val</sub>(λ)]</code>, which is the gap between the validation and fresh scores. With 50 validation points one score has a standard error of about <code>√(0.8·0.2/50) ≈ 6%</code>.</p>",
      notes: [
        "Cost is B × (one training run); grid cost grows exponentially with the number of hyperparameters, random search does not.",
        "Prefer K-fold cross-validation over one small validation split; use <b>nested cross-validation</b> for an honest estimate of the whole tuning procedure.",
        "Search continuous scale parameters (learning rate, regularisation) on a log scale.",
        "Smarter search: Bayesian optimisation (Optuna's TPE, scikit-optimize), successive halving and Hyperband (<code>HalvingRandomSearchCV</code>).",
      ],
      code: `import numpy as np
from scipy.stats import randint, uniform
from sklearn.datasets import make_moons
from sklearn.model_selection import ParameterGrid, ParameterSampler, train_test_split
from sklearn.neighbors import KNeighborsClassifier

rng = np.random.default_rng(0)
X, y = make_moons(300, noise=0.3, random_state=0)
y = np.where(rng.random(300) < 0.08, 1 - y, y)                    # 8% flipped labels
Xtr, Xtmp, ytr, ytmp = train_test_split(X, y, test_size=100, random_state=0)
Xva, Xte, yva, yte = train_test_split(Xtmp, ytmp, test_size=50, random_state=0)

def fit(k, p):
    return KNeighborsClassifier(n_neighbors=k, weights=lambda d: 1 / (d + 0.05) ** p).fit(Xtr, ytr)

grid = ParameterGrid({"k": [1, 7, 13, 19, 25], "p": [0, 1, 2, 3]})                       # 20 tries
rand = ParameterSampler({"k": randint(1, 26), "p": uniform(0, 3)}, 20, random_state=0)   # 20 tries
for name, space in [("grid", grid), ("random", rand)]:
    best = max(space, key=lambda s: fit(**s).score(Xva, yva))
    m = fit(**best)
    print(name, best, "valid", m.score(Xva, yva), "test (used once)", m.score(Xte, yte))`,
      read: [
        ["Bergstra and Bengio, Random Search for Hyper-Parameter Optimization (JMLR, 2012)", "https://www.jmlr.org/papers/v13/bergstra12a.html"],
        ["scikit-learn: Tuning the hyper-parameters of an estimator", "https://scikit-learn.org/stable/modules/grid_search.html"],
      ],
    },
  },
  "opt-swarm": {
    mid: "<b>Particle swarm optimisation (PSO)</b> moves a population of particles through the search space. Each particle's velocity mixes <b>inertia</b> (keep going), a <b>cognitive</b> pull towards its own best position and a <b>social</b> pull towards the swarm's best: <code>v ← w·v + c₁r₁(pbest − x) + c₂r₂(gbest − x)</code>. It needs only function values, so it works on <b>multimodal</b>, non-differentiable landscapes; too strong a social pull causes <b>premature convergence</b> on a local peak.",
    pro: {
      math: "<p>For particle i with position x<sub>i</sub>, velocity v<sub>i</sub>, personal best p<sub>i</sub> and global best g:</p><p><code>v<sub>i</sub> ← w v<sub>i</sub> + c<sub>1</sub> r<sub>1</sub> ⊙ (p<sub>i</sub> − x<sub>i</sub>) + c<sub>2</sub> r<sub>2</sub> ⊙ (g − x<sub>i</sub>)</code>,<br><code>x<sub>i</sub> ← x<sub>i</sub> + v<sub>i</sub></code>,</p><p>with <code>r<sub>1</sub>, r<sub>2</sub> ~ U(0, 1)</code> drawn fresh per step and dimension, inertia w, cognitive weight c<sub>1</sub> and social weight c<sub>2</sub>. The demo caps speed and stops particles at the walls. A standard stable setting (Clerc and Kennedy's constriction) is <code>w ≈ 0.729</code>, <code>c<sub>1</sub> = c<sub>2</sub> ≈ 1.494</code>. The landscape is the maximum of 14 Gaussian bumps plus small ripples, with one tall, narrow global peak.</p>",
      notes: [
        "Cost O(T · N · cost(f)) for T iterations and N particles; evaluations parallelise easily.",
        "High w and low c<sub>2</sub> explore longer but converge slowly; low w and high c<sub>2</sub> converge fast, often to the wrong peak.",
        "<b>Local-best</b> (ring) topologies, where particles only see neighbours, slow information spread and resist premature convergence.",
        "No optimality guarantee; on smooth, unimodal problems gradient methods or CMA-ES are usually far more efficient.",
      ],
      code: `import numpy as np

rng = np.random.default_rng(0)
centres, heights, widths = rng.random((14, 2)), rng.uniform(0.2, 0.7, 14), rng.uniform(0.05, 0.15, 14)
heights[0], widths[0] = 1.0, 0.05                    # one tall, narrow global peak
def f(P):
    d2 = ((P[:, None, :] - centres) ** 2).sum(-1)
    return (heights * np.exp(-d2 / (2 * widths**2))).max(1) + 0.02 * np.sin(40 * P).sum(1)

n, w, c1, c2, vmax = 40, 0.729, 1.494, 1.494, 0.05
x, v = rng.random((n, 2)), np.zeros((n, 2))
pbest, pval = x.copy(), f(x)
for it in range(200):
    g = pbest[np.argmax(pval)]
    r1, r2 = rng.random((n, 2)), rng.random((n, 2))
    v = np.clip(w * v + c1 * r1 * (pbest - x) + c2 * r2 * (g - x), -vmax, vmax)
    x = np.clip(x + v, 0, 1)                         # stop at the walls
    val = f(x)
    better = val > pval
    pbest[better], pval[better] = x[better], val[better]
print("best", pbest[np.argmax(pval)].round(3), "height", pval.max().round(3), "true peak at", centres[0].round(3))`,
      read: [
        ["Particle swarm optimization (Wikipedia)", "https://en.wikipedia.org/wiki/Particle_swarm_optimization"],
      ],
    },
  },
});
