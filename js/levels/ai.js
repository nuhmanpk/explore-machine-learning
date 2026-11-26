// Level content for chapter "ai": intermediate (mid) and advanced (pro) explanations.
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "@ai": {
    mid: "<p><b>Artificial intelligence</b> is wider than machine learning. An <b>agent</b> perceives and acts; it may follow hand-written rules, <b>search</b> through possible futures (A*, minimax), reason with <b>probability</b>, or learn from data. This chapter mixes classical and learned AI, then looks at how AI fails and leaks private data.</p>",
    pro: "<p>Formally an agent maps percept histories to actions to maximise a performance measure (Russell &amp; Norvig). The lessons span reflex rules vs tabular <b>Q-learning</b>, heuristic graph search (best-first with f = g + w·h), adversarial game-tree search (minimax, alpha-beta, quiescence), Bayesian belief updates with information-gain question selection, and the reliability and privacy failure modes of learned models (distribution shift, shortcuts, adversarial examples, hallucination, memorisation, membership inference, differential privacy). Modern systems such as AlphaZero combine search with learned value and policy networks.</p>",
  },
  "ai-agent": {
    mid: "Both vacuums are <b>intelligent agents</b>: sensors → decision → actions. The rules robot is a <b>simple reflex agent</b> (prioritised if–then rules). The learning robot uses <b>tabular Q-learning</b>: it keeps a value Q(s, a) for each of 160 states × 3 actions and nudges it towards <code>reward + γ·max Q(next)</code>, exploring with <b>ε-greedy</b>.",
    pro: {
      math: "<p>Q-learning update after (s, a, r, s′): <code>Q(s, a) ← Q(s, a) + α[r + γ max<sub>a′</sub> Q(s′, a′) − Q(s, a)]</code> with α = 0.2, γ = 0.9. Policy: with probability ε = 0.15 a random action, otherwise argmax<sub>a</sub> Q(s, a).</p><p>It converges to the optimal Q* for a finite MDP if every (s, a) is visited infinitely often and α decays suitably. Rewards here: +1 dirt, −0.02 move, −0.3 bump, −2 pet, −5 stairs. The state (nearest-dirt direction, walls, stairs, pet) is a hand-designed abstraction, so the environment is only approximately Markov.</p>",
      notes: [
        "Table size |S|·|A| = 480 entries; each update is O(|A|). Tables do not scale to images, hence deep Q-networks.",
        "Measured: naive rules ≈11 dirt/round, learner ≈15, careful rules ≈18. Good hand-written rules can beat a learner in a world that never changes.",
        "Reflex agents have no memory, so loops need hacks (\"shake free\"); rules can conflict.",
        "Reward design matters: penalties shape behaviour; badly chosen rewards get exploited (reward hacking).",
        "Fair comparison needs identical rooms and dirt sequences (same seed) for both agents.",
      ],
      code: `import numpy as np

# 1-D corridor: dirt at the right end, stairs at the left end
n, actions = 7, [-1, +1]
Q = np.zeros((n, 2))
alpha, gamma, eps = 0.2, 0.9, 0.15
rng = np.random.default_rng(0)
for episode in range(500):
    s = 3
    for _ in range(30):
        a = rng.integers(2) if rng.random() < eps else int(Q[s].argmax())
        s2 = s + actions[a]
        r = -0.02
        if s2 == n - 1: r = 1.0
        if s2 == 0: r = -5.0
        target = r if s2 in (0, n - 1) else r + gamma * Q[s2].max()
        Q[s, a] += alpha * (target - Q[s, a])
        if s2 in (0, n - 1):
            break
        s = s2
print("greedy policy:", ["L" if q.argmax() == 0 else "R" for q in Q[1:-1]])`,
      read: [
        ["Sutton and Barto, Reinforcement Learning: An Introduction (2nd ed.)", "http://incompleteideas.net/book/the-book-2nd.html"],
        ["Q-learning (Wikipedia)", "https://en.wikipedia.org/wiki/Q-learning"],
      ],
    },
  },
  "ai-pathfinder": {
    mid: "Both searchers are <b>best-first search</b> ordered by <code>f(n) = g(n) + w·h(n)</code>: g is cost so far, h a guess of cost remaining. <b>Dijkstra</b> (w = 0) explores evenly. <b>A*</b> (w = 1) with <b>Manhattan distance</b> never over-estimates, so it is <b>admissible</b> and still finds the optimal path while exploring far fewer squares. w &gt; 1 is faster but can return worse routes.",
    pro: {
      math: "<p>Heuristic on a 4-connected grid with minimum step cost 1: <code>h(n) = |x<sub>n</sub> − x<sub>goal</sub>| + |y<sub>n</sub> − y<sub>goal</sub>|</code>. h is <b>admissible</b> if h(n) ≤ h*(n) and <b>consistent</b> if h(n) ≤ c(n, n′) + h(n′); consistency guarantees each node is expanded at most once with its optimal g.</p><p>Weighted A* returns a path of cost at most w·C*. On the Mud lake preset: w ≤ 2 finds cost 32; w ≥ 3 finds cost 53 but expands 21 squares instead of 114.</p>",
      notes: [
        "Binary-heap frontier: O(E log V); memory O(V) for g-values and parents.",
        "Measured squares explored, Dijkstra vs A*: open map 286 vs 19, city 291 vs 37, lake 394 vs 114, with identical path costs.",
        "Tie-breaking towards lower h reduces expansions on open maps; stale heap entries are skipped when popped.",
        "Without mud (uniform costs) Dijkstra is exactly breadth-first search.",
        "At scale: contraction hierarchies for road networks, JPS for grids, D* Lite for replanning robots, hierarchical pathfinding in games.",
      ],
      code: `import heapq

grid = ["S....#....", ".##..#.##.", ".#...#..#.", ".#.###..#.", "........#G"]
cells = {(r, c): ch for r, row in enumerate(grid) for c, ch in enumerate(row)}
start = next(p for p, ch in cells.items() if ch == "S"); goal = next(p for p, ch in cells.items() if ch == "G")

def search(w):                                        # best-first on f = g + w*h
    h = lambda p: abs(p[0] - goal[0]) + abs(p[1] - goal[1])
    g, frontier, expanded = {start: 0}, [(w * h(start), h(start), start)], 0
    while frontier:
        f, _, p = heapq.heappop(frontier)
        if f > g[p] + w * h(p): continue              # stale entry
        expanded += 1
        if p == goal: return g[p], expanded
        for q in [(p[0] + 1, p[1]), (p[0] - 1, p[1]), (p[0], p[1] + 1), (p[0], p[1] - 1)]:
            if cells.get(q, "#") != "#" and g[p] + 1 < g.get(q, 1e9):
                g[q] = g[p] + 1
                heapq.heappush(frontier, (g[q] + w * h(q), h(q), q))

for w in (0, 1, 3):
    print(f"w={w}: (cost, expanded) =", search(w))`,
      read: [
        ["A* search algorithm (Wikipedia; Hart, Nilsson and Raphael, 1968)","https://en.wikipedia.org/wiki/A*_search_algorithm"],
        ["Amit Patel, Introduction to the A* Algorithm (Red Blob Games)", "https://www.redblobgames.com/pathfinding/a-star/introduction.html"],
      ],
    },
  },
  "ai-minimax": {
    mid: "<b>Minimax</b> searches the game tree: the AI picks the move with the best <b>worst-case</b> result, assuming the opponent plays to minimise it. Wins score <code>10 − plies</code> so faster wins are preferred. A <b>depth limit</b> returns 0 beyond the horizon. <b>Alpha-beta pruning</b> skips branches that cannot change the decision, giving the same move with far fewer positions.",
    pro: {
      math: "<p><code>V(s) = U(s)</code> if s is terminal; <code>max<sub>a</sub> V(result(s, a))</code> on the AI's turn; <code>min<sub>a</sub> V(result(s, a))</code> on the opponent's. Here U = 10 − p for a win in p plies, p − 10 for a loss, 0 for a draw, and the evaluation at the depth limit is 0.</p><p>Alpha-beta keeps a window (α, β): α is the best value the maximiser can already guarantee, β the best for the minimiser; once α ≥ β the remaining children are pruned. With perfect move ordering it examines about <code>O(b<sup>d/2</sup>)</code> nodes instead of <code>O(b<sup>d</sup>)</code>.</p>",
      notes: [
        "Tic-tac-toe has fewer than 550,000 positions, so full search is trivial; chess (~10<sup>44</sup> positions) is not.",
        "Exhaustive tests: depth 9 lost 0 of 569 games against every human line; depth 1 lost 329 of 649.",
        "Pruning cut ~59,700 positions to ~4,000 after a corner opening, with moves searched in index order; better ordering prunes more.",
        "Random tie-breaking needs exact values for tied moves, so the window is widened by one at the root.",
        "Transposition tables (caching repeated positions) and symmetry reduction shrink the tree further.",
      ],
      code: `import math
from functools import lru_cache

LINES = [(0,1,2),(3,4,5),(6,7,8),(0,3,6),(1,4,7),(2,5,8),(0,4,8),(2,4,6)]
winner = lambda b: next((b[i] for i, j, k in LINES if b[i] != "." and b[i] == b[j] == b[k]), None)

@lru_cache(None)
def value(b, player, depth=0, alpha=-math.inf, beta=math.inf):
    w = winner(b)
    if w: return (10 - depth) if w == "X" else (depth - 10)   # faster wins, slower losses
    if "." not in b: return 0
    best = -math.inf if player == "X" else math.inf
    for i in (i for i, c in enumerate(b) if c == "."):
        v = value(b[:i] + player + b[i+1:], "O" if player == "X" else "X", depth + 1, alpha, beta)
        if player == "X": best, alpha = max(best, v), max(alpha, v)
        else: best, beta = min(best, v), min(beta, v)
        if alpha >= beta: break                                # prune
    return best

print("value of empty board (X to move):", value("." * 9, "X"))`,
      read: [
        ["Minimax (Wikipedia)", "https://en.wikipedia.org/wiki/Minimax"],
        ["Alpha–beta pruning (Wikipedia)", "https://en.wikipedia.org/wiki/Alpha%E2%80%93beta_pruning"],
      ],
    },
  },
  "ai-chess": {
    mid: "Chess is too big to search to the end, so the engine uses <b>negamax with alpha-beta pruning</b> to a fixed depth and scores leaf positions with an <b>evaluation function</b> (material in <b>centipawns</b> plus small positional bonuses). <b>Quiescence search</b> keeps playing out captures past the limit to reduce the <b>horizon effect</b>, and <b>MVV-LVA move ordering</b> tries big captures first so pruning works better.",
    pro: {
      math: "<p>Negamax: <code>V(s) = max<sub>a</sub> −V(result(s, a))</code> with scores from the side to move. Alpha-beta in negamax form: search children with window (−β, −α), update α ← max(α, score), cut when α ≥ β.</p><p>Evaluation: <code>E(s) = Σ<sub>pieces</sub> ±v<sub>piece</sub> + positional terms</code>, v = 100/320/330/500/900 for P/N/B/R/Q. Quiescence at the leaf: stand-pat score E(s) as a lower bound, then search only captures (up to 4 extra plies). Mate scores ±100000 adjusted by distance prefer faster mates.</p>",
      notes: [
        "Branching factor ≈ 35; depth 4 is ~1.5M leaves without pruning, far fewer with good ordering.",
        "Correctness check: perft counts 20, 400, 8,902, 197,281 at depths 1–4 from the start position.",
        "Depth 4 with quiescence plays at modest club-beginner level.",
        "Real engines: iterative deepening, transposition tables (Zobrist hashing), null-move pruning, late-move reductions, bitboards; Stockfish searches millions of positions per second with an NNUE evaluation.",
        "AlphaZero / Leela replace hand evaluation and alpha-beta with a learned policy–value network guiding Monte Carlo tree search.",
      ],
      code: `import math
import chess                                          # pip install python-chess

VAL = {chess.PAWN: 100, chess.KNIGHT: 320, chess.BISHOP: 330, chess.ROOK: 500, chess.QUEEN: 900, chess.KING: 0}
evaluate = lambda b: sum(VAL[p.piece_type] * (1 if p.color == b.turn else -1) for p in b.piece_map().values())
mvv_lva = lambda b, m: -10 * VAL.get(b.piece_type_at(m.to_square), 0) + VAL[b.piece_type_at(m.from_square)] if b.is_capture(m) else 0

def search(b, depth, alpha=-math.inf, beta=math.inf, qdepth=4):
    if b.is_checkmate(): return -100000
    if b.is_game_over(): return 0
    quiet = depth <= 0
    if quiet:                                         # quiescence: stand pat, then captures only
        alpha = max(alpha, evaluate(b))
        if alpha >= beta or qdepth == 0: return alpha
    for m in sorted(b.legal_moves, key=lambda m: mvv_lva(b, m)):
        if quiet and not b.is_capture(m): continue
        b.push(m); score = -search(b, depth - 1, -beta, -alpha, qdepth - quiet); b.pop()
        alpha = max(alpha, score)
        if alpha >= beta: break                       # negamax alpha-beta cut-off
    return alpha

print(search(chess.Board(), 2))`,
      read: [
        ["Chessprogramming wiki: Alpha-Beta", "https://www.chessprogramming.org/Alpha-Beta"],
        ["Chessprogramming wiki: Quiescence Search", "https://www.chessprogramming.org/Quiescence_Search"],
        ["Silver et al., Mastering Chess and Shogi by Self-Play with a General Reinforcement Learning Algorithm (2017)", "https://arxiv.org/abs/1712.01815"],
      ],
    },
  },
  "ai-twenty": {
    mid: "A <b>Bayesian belief</b> over 38 animals: each answer multiplies matching animals by 1 and non-matching ones by 0.06 (a <b>soft likelihood</b>, so a mis-tap can be recovered), then renormalises. The next question maximises <b>information gain</b>, the binary <b>entropy</b> <code>H(p)</code> of the yes-share p, which peaks at 1 bit when p = 0.5. Decision trees (ID3, C4.5, CART) choose splits the same way.",
    pro: {
      math: "<p>Posterior after answer a to question q: <code>P(x | a) ∝ P(x) · L(a | x)</code>, with L = 1 if animal x's trait agrees and 0.06 otherwise. Yes-share <code>p<sub>q</sub> = Σ<sub>x: trait<sub>q</sub>(x)=yes</sub> P(x)</code>; score <code>H(p) = −p log₂ p − (1−p) log₂(1−p)</code>, pick argmax<sub>q</sub>. Guess when max P(x) ≥ 0.8, after 20 questions, or when no question splits the remainder.</p><p>Lower bound: each yes/no answer carries at most 1 bit, so identifying one of 38 equally likely animals needs at least <code>log₂ 38 ≈ 5.25</code> questions on average. Greedy selection averages about 6.1; random useful questions about 10.4.</p>",
      notes: [
        "Each turn scores Q questions over N animals: O(Q·N), trivial here.",
        "Greedy one-step information gain is not globally optimal; building the optimal question tree is NP-hard in general.",
        "With deterministic answers, the (soft-likelihood) expected information gain reduces to H(p) of the split.",
        "The trait table is hand-written; real animals have exceptions. 20Q and Akinator learn such tables from players' answers.",
        "In decision-tree learning the same criterion becomes <code>IG = H(Y) − Σ<sub>v</sub> P(v) H(Y | v)</code>; Gini impurity is a common alternative.",
      ],
      code: `import numpy as np

animals = ["cat", "dog", "eagle", "shark", "frog", "cow", "owl", "bee"]
traits = {  # question -> which animals answer yes
    "can fly":     [0, 0, 1, 0, 0, 0, 1, 1],
    "lives in water": [0, 0, 0, 1, 1, 0, 0, 0],
    "is a pet":    [1, 1, 0, 0, 0, 0, 0, 0],
    "has fur":     [1, 1, 0, 0, 0, 1, 0, 1],
    "hunts at night": [1, 0, 0, 0, 0, 0, 1, 0],
}
H = lambda p: 0.0 if p in (0, 1) else -p * np.log2(p) - (1 - p) * np.log2(1 - p)
belief = np.ones(len(animals)) / len(animals)
secret, asked = "owl", set()
while belief.max() < 0.8:
    q = max((q for q in traits if q not in asked), key=lambda q: H(belief @ np.array(traits[q])))
    asked.add(q)
    yes = traits[q][animals.index(secret)]
    match = np.array(traits[q]) == yes
    belief = belief * np.where(match, 1.0, 0.06)
    belief /= belief.sum()
    print(f"{q}? {'yes' if yes else 'no'}  -> top: {animals[belief.argmax()]} {belief.max():.2f}")`,
      read: [
        ["Information gain (decision tree) (Wikipedia)", "https://en.wikipedia.org/wiki/Information_gain_(decision_tree)"],
        ["scikit-learn: Decision Trees", "https://scikit-learn.org/stable/modules/tree.html"],
      ],
    },
  },
  "ai-fails": {
    mid: "Four small models trained live show classic failure modes. <b>Distribution shift</b>: a linear classifier is most confident far from its training data (poor <b>calibration</b>). <b>Shortcut learning</b>: a model relies on a spurious \"snow\" patch. <b>Adversarial examples</b>: the <b>fast gradient sign method</b> nudges every pixel slightly to flip the answer. <b>Hallucination</b>: a trigram model produces a fluent but wrong city.",
    pro: {
      math: "<p>Logistic regression confidence <code>σ(wᵀx + b)</code> grows with distance from the boundary, so far out-of-distribution points get ≈100% confidence. FGSM: <code>x′ = x + ε · sign(∇<sub>x</sub>ℒ(x, y))</code>; for a linear model the logit changes by <code>ε‖w‖₁</code>, which grows with dimension, so many tiny changes add up (64 pixels here; median flip ≈ 0.07 of the pixel range, ~85% flipped at ε = 0.1 vs 0–4% for random signs).</p><p>Trigram with back-off: <code>P(w<sub>t</sub> | w<sub>t−2</sub>, w<sub>t−1</sub>)</code>, falling back to <code>P(w<sub>t</sub> | w<sub>t−1</sub>)</code> for unseen contexts. For an unseen country it produces a plausible city at ≈13% probability, but the sentence carries no marker of that uncertainty.</p>",
      notes: [
        "Shortcut: with a perfectly predictive 4-pixel cue, accuracy is ~100% when the cue matches and ~0% when flipped; randomising the cue in training gives ~95% both ways.",
        "Held-out test data from the same distribution hides all four failures; test on shifted and adversarial data.",
        "Mitigations: OOD detection (novelty alarms), calibration, augmentation that breaks shortcuts, adversarial training, retrieval and citation checks.",
        "Real examples: classifiers using backgrounds or watermarks; LLMs inventing references.",
        "Keep humans in the loop for high-stakes decisions.",
      ],
      code: `import numpy as np
from sklearn.linear_model import LogisticRegression

rng = np.random.default_rng(0)
X = np.vstack([rng.normal(0, 0.3, (200, 64)) - 0.2, rng.normal(0, 0.3, (200, 64)) + 0.2])
y = np.r_[np.zeros(200), np.ones(200)]
clf = LogisticRegression(max_iter=1000).fit(X, y)
w = clf.coef_[0]

far = np.full((1, 64), 5.0)                         # nothing like the training data
print("confidence on far-away input:", clf.predict_proba(far).max())

x = X[:1]                                           # FGSM on a class-0 example
for eps in [0.02, 0.05, 0.1]:
    x_adv = x + eps * np.sign(w)                    # direction that raises class 1
    print(eps, "flipped:", clf.predict(x_adv)[0] != y[0], "logit change:", eps * np.abs(w).sum())`,
      read: [
        ["Goodfellow, Shlens and Szegedy, Explaining and Harnessing Adversarial Examples (2014)", "https://arxiv.org/abs/1412.6572"],
        ["Geirhos et al., Shortcut Learning in Deep Neural Networks (2020)", "https://arxiv.org/abs/2004.07780"],
        ["Guo et al., On Calibration of Modern Neural Networks (2017)", "https://arxiv.org/abs/1706.04599"],
      ],
    },
  },
  "ai-privacy": {
    mid: "Models can <b>memorise</b> training data. Rare or repeated strings can be <b>extracted</b> by prompting with their prefix, and an overfit model is more confident on training examples, enabling <b>membership inference</b>. Defences include <b>differential privacy</b> (DP-SGD: clip each example's gradient, add Gaussian noise), <b>federated learning</b>, de-duplication and <b>data minimisation</b>.",
    pro: {
      math: "<p>(ε, δ)-<b>differential privacy</b>: for datasets D, D′ differing in one record and any output set S, <code>P[M(D) ∈ S] ≤ e<sup>ε</sup> P[M(D′) ∈ S] + δ</code>. DP-SGD per step: <code>g̃ = (1/B)[Σ<sub>i</sub> g<sub>i</sub> / max(1, ‖g<sub>i</sub>‖₂/C) + 𝒩(0, σ²C²I)]</code>, with clipping norm C and noise multiplier σ; a privacy accountant converts σ, sampling rate and steps into ε.</p><p>Membership inference by confidence threshold: guess \"member\" if <code>p<sub>θ</sub>(y | x) &gt; τ</code>. Advantage grows with the generalisation gap: ≈71% balanced accuracy at 98% train vs 71% test accuracy, falling to ≈57% with weight decay or 4× data (50% is chance).</p>",
      notes: [
        "Extraction risk rises with repetition: a once-seen secret got ≈14% probability, ten repeats ≈65%. De-duplicating training data helps.",
        "The demo's dial is a toy: it does not compute or certify ε, and clipping is not true per-record accounting.",
        "DP-SGD costs per-example gradients (more memory and compute) and some accuracy; smaller ε means more noise.",
        "Federated updates can still leak; combine with secure aggregation and DP.",
        "Deleting a record from the dataset does not remove it from a trained model; machine unlearning or retraining is needed.",
      ],
      code: `import torch, torch.nn as nn

torch.manual_seed(0)
X, y = torch.randn(256, 2), torch.randint(0, 2, (256,)).float()
model = nn.Sequential(nn.Linear(2, 14), nn.Tanh(), nn.Linear(14, 1))
opt = torch.optim.SGD(model.parameters(), lr=0.1)
C, sigma, B = 1.0, 1.1, 64                           # clip norm, noise multiplier, batch

for step in range(200):
    idx = torch.randint(0, len(X), (B,))
    summed = [torch.zeros_like(p) for p in model.parameters()]
    for i in idx:                                    # per-example gradients
        model.zero_grad()
        nn.functional.binary_cross_entropy_with_logits(model(X[i])[0], y[i]).backward()
        grads = [p.grad.clone() for p in model.parameters()]
        norm = torch.sqrt(sum((g ** 2).sum() for g in grads))
        for s, g in zip(summed, grads):
            s += g / max(1.0, (norm / C).item())
    for p, s in zip(model.parameters(), summed):
        p.grad = (s + sigma * C * torch.randn_like(s)) / B
    opt.step()
print("trained with DP-SGD style updates")`,
      read: [
        ["Abadi et al., Deep Learning with Differential Privacy (2016)", "https://arxiv.org/abs/1607.00133"],
        ["Shokri et al., Membership Inference Attacks against Machine Learning Models (2016)", "https://arxiv.org/abs/1610.05820"],
        ["Carlini et al., Extracting Training Data from Large Language Models (2020)", "https://arxiv.org/abs/2012.07805"],
      ],
    },
  },
});
