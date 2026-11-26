// Level content for chapter "rl": intermediate (mid) and advanced (pro) explanations.
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "@rl": {
    mid: "<p>In <b>reinforcement learning</b> an <b>agent</b> learns by trial and error: it observes a <b>state</b>, takes an <b>action</b>, and receives a <b>reward</b>. The goal is a <b>policy</b> that maximises total future reward. Most lessons here use <b>tabular Q-learning</b>, which keeps a table of how good each action is in each state, and they show the central tension between <b>exploration</b> and <b>exploitation</b>, plus what goes wrong when the reward is mis-specified.</p>",
    pro: "<p>The setting is a Markov decision process <code>(S, A, P, R, γ)</code>; the optimal action-value function satisfies the Bellman optimality equation <code>Q*(s,a) = E[r + γ max<sub>a′</sub> Q*(s′,a′)]</code>. Q-learning is a stochastic-approximation, off-policy, temporal-difference method for Q*, here with ε-greedy exploration over hand-discretised states (maze squares, CartPole buckets, Flappy and Snake features). The bandit lesson strips the problem to one state to study regret; the reward-hacking lesson shows Goodhart's law. Beyond this: function approximation (DQN), policy-gradient and actor-critic methods (PPO), model-based planning and RLHF.</p>",
  },
  "rl-maze": {
    mid: "This is <b>tabular Q-learning</b> on a grid-world <b>Markov decision process</b>: 64 states (squares), 4 actions, rewards of +10 (cheese), −10 (trap), −0.1 per step and −0.3 for bumping a wall. After each move it applies the <b>temporal-difference update</b> <code>Q(s,a) ← Q(s,a) + α[r + γ max Q(s′,·) − Q(s,a)]</code>, where α is the learning speed and γ the <b>discount factor</b>. An <b>ε-greedy</b> policy explores randomly with probability ε. Q-learning is <b>off-policy</b>: it learns the greedy path even while exploring.",
    pro: {
      math: "<p>TD update: <code>Q(s,a) ← Q(s,a) + α[r + γ max<sub>a′</sub> Q(s′,a′) − Q(s,a)]</code>; the bracket is the TD error δ. Terminal transitions (cheese, trap) use target r alone; episodes are also cut at 150 steps.</p><p>Policy: <code>π(s) = argmax<sub>a</sub> Q(s,a)</code> with probability 1 − ε, uniform random otherwise (ties broken randomly). Displayed value <code>V(s) = max<sub>a</sub> Q(s,a)</code>.</p><p>Convergence (Watkins and Dayan, 1992): Q → Q* with probability 1 if every (s,a) is visited infinitely often and step sizes satisfy <code>Σα<sub>t</sub> = ∞</code>, <code>Σα<sub>t</sub>² &lt; ∞</code>. SARSA uses the on-policy target <code>r + γQ(s′,a′)</code> with the action actually taken, so on the Cliff preset it learns a safer detour.</p>",
      notes: [
        "<b>Cost:</b> O(|A|) per update and O(|S||A|) memory, which is why tables only work for small, discrete state spaces.",
        "<b>γ (patience):</b> small γ makes the agent short-sighted; γ near 1 propagates the cheese reward far back but slows learning.",
        "<b>Exploration:</b> too little ε gets stuck on the first path found; too much keeps causing accidents. Decaying ε or optimistic initial Q-values are common fixes.",
        "<b>Reward design:</b> the −0.1 step cost encourages short paths; sparse rewards (only the goal) make learning much slower.",
        "<b>Beyond tables:</b> DQN replaces the table with a neural network plus experience replay and a target network; Double Q-learning fixes max-operator overestimation.",
      ],
      code: `import numpy as np
import gymnasium as gym

env = gym.make("FrozenLake-v1", map_name="8x8", is_slippery=False)   # 64 squares; +1 at goal, holes end
Q = np.zeros((env.observation_space.n, env.action_space.n))
alpha, gamma, eps = 0.5, 0.95, 0.2
rng = np.random.default_rng(0)

for episode in range(3000):
    s, _ = env.reset()
    for t in range(150):
        best = np.flatnonzero(Q[s] == Q[s].max())
        a = env.action_space.sample() if rng.random() < eps else int(rng.choice(best))
        s2, r, term, trunc, _ = env.step(a)
        target = r if term else r + gamma * Q[s2].max()
        Q[s, a] += alpha * (target - Q[s, a])           # temporal-difference update
        s = s2
        if term or trunc: break

print(np.round(Q.max(axis=1).reshape(8, 8), 2))           # V(s) heat map`,
      read: [
        ["Sutton and Barto, Reinforcement Learning: An Introduction (2nd ed.), ch. 6", "http://incompleteideas.net/book/the-book-2nd.html"],
        ["Q-learning (Wikipedia)", "https://en.wikipedia.org/wiki/Q-learning"],
      ],
    },
  },
  "rl-balance": {
    mid: "This is <b>CartPole</b> (same dynamics as Gymnasium's CartPole-v1) solved with <b>tabular Q-learning</b>. The continuous state (cart velocity, pole angle, angular velocity; position ignored) is <b>discretised</b> into 4 × 8 × 10 = 320 buckets. The reward is +1 per step alive, with γ = 0.99, and both ε and α follow a <b>decaying schedule</b>. Bucketing is crude, so the agent can still 'forget' after solving; <b>deep RL</b> replaces the table with a network that generalises between states.",
    pro: {
      math: "<p>Dynamics: cart 1 kg, pole 0.1 kg, half-length 0.5 m, force ±10 N, Euler steps of τ = 0.02 s. Failure when <code>|θ| &gt; 12°</code> or <code>|x| &gt; 2.4 m</code>; success at 500 steps.</p><p>Discretisation <code>φ(x, ẋ, θ, θ̇) ∈ {1}×{4}×{8}×{10}</code> over ±2 m/s, ±12°, ±2.5 rad/s. Update <code>Q(φ,a) ← Q(φ,a) + α[r + γ max<sub>a′</sub>Q(φ′,a′) − Q(φ,a)]</code> with r = 1 alive, 0 on failure, γ = 0.99.</p><p>Schedules: <code>ε = α = max(floor, 1 − log<sub>10</sub>((episode + 1)/25))</code>, floors 0.01 (ε) and 0.1 (α). Offline over 8 seeds this reached a 20-episode average ≥ 475 after 212–305 episodes.</p>",
      notes: [
        "<b>Cost:</b> 320 × 2 table entries; roughly 100k simulation steps to solve.",
        "<b>Aliasing:</b> bucketing merges states needing different actions, making the problem partially observable; finer bins fix this but need far more data (the curse of dimensionality).",
        "<b>Instability:</b> continued updates with α floored at 0.1 can unlearn a good policy; freezing or keeping the best table is a practical guard.",
        "<b>Better tools:</b> tile coding or linear function approximation, DQN, or policy gradients (CartPole is the 'hello world' for all of them).",
        "<b>Classical control:</b> a linearised LQR controller balances the pole without any learning, a useful baseline before reaching for RL.",
      ],
      code: `import math
import numpy as np
import gymnasium as gym

env = gym.make("CartPole-v1"); rng = np.random.default_rng(0)
edges = [np.linspace(-2, 2, 5)[1:-1],                   # cart velocity: 4 buckets
         np.linspace(-0.2094, 0.2094, 9)[1:-1],         # angle +-12 degrees: 8 buckets
         np.linspace(-2.5, 2.5, 11)[1:-1]]              # angular velocity: 10 buckets
bucket = lambda o: tuple(int(np.digitize(v, e)) for v, e in zip(o[1:], edges))
Q, gamma, lengths = np.zeros((4, 8, 10, 2)), 0.99, []

for ep in range(400):
    sched = min(1.0, 1 - math.log10((ep + 1) / 25))
    eps, alpha = max(0.01, sched), max(0.1, sched)
    obs, _ = env.reset(seed=ep); s = bucket(obs)
    for t in range(500):
        a = int(rng.integers(2)) if rng.random() < eps else int(Q[s].argmax())
        obs, _, term, trunc, _ = env.step(a); s2 = bucket(obs)
        target = 0.0 if term else 1.0 + gamma * Q[s2].max()   # +1 alive, 0 on failure
        Q[s + (a,)] += alpha * (target - Q[s + (a,)]); s = s2
        if term or trunc: break
    lengths.append(t + 1)
    if (ep + 1) % 50 == 0: print(ep + 1, "avg steps (last 20):", np.mean(lengths[-20:]))`,
      read: [
        ["Gymnasium: CartPole", "https://gymnasium.farama.org/environments/classic_control/cart_pole/"],
        ["Sutton and Barto, Reinforcement Learning: An Introduction, ch. 6 and 9", "http://incompleteideas.net/book/the-book-2nd.html"],
      ],
    },
  },
  "rl-flappy": {
    mid: "The same <b>tabular Q-learning</b> on a Flappy-Bird clone. The state is just 255 cells: distance to the next pipe (3 zones), height relative to the gap (17 bins) and vertical speed (5 bins). A deliberately <b>coarse state</b> generalises across similar situations, so the table fills fast. Rewards are +1 per frame, +5 per pipe, −100 on a crash, with α = 0.6 and γ = 0.95. Because Q starts at 0 and crashes are very negative, untried actions look attractive: <b>optimistic initialisation</b> explores without any ε.",
    pro: {
      math: "<p>State <code>s = (zone(dx) ∈ {0,1,2}, bin(dy) ∈ {0..16}, bin(v<sub>y</sub>) ∈ {0..4})</code>, actions {wait, flap}; Q initialised to 0, ties broken toward 'wait'.</p><p>Update <code>Q(s,a) ← Q(s,a) + 0.6[r + 0.95 max<sub>a′</sub>Q(s′,a′) − Q(s,a)]</code>, target r alone on a crash.</p><p>Why ε = 0 works: once an action has led to a crash its value goes strongly negative, so the greedy choice switches to the other, still-zero action. The optimism is relative: with rewards mostly negative near danger, 0 is an over-estimate that drives systematic exploration. Offline, the 100-try average reached 25–60 pipes after about 300 tries.</p>",
      notes: [
        "<b>Cost:</b> 510 table entries; well under a second of compute to learn.",
        "<b>Resolution trade-off:</b> coarse bins learn in about 25 tries (to average 10 pipes) versus about 120 with finer 20 px bins, but cap final skill because different situations share one cell.",
        "<b>Exploration:</b> adding ε here makes short-term results worse, since random flaps are usually fatal.",
        "<b>Instability:</b> tabular agents can 'forget' a little as they keep updating; results vary between runs.",
        "<b>From pixels:</b> DQN (Mnih et al.) learned Atari games straight from screen pixels by replacing the table with a convolutional network.",
      ],
      code: `import numpy as np

rng = np.random.default_rng(0)
Q = np.zeros((3, 17, 5, 2)); alpha, gamma = 0.6, 0.95       # 255 states x {wait, flap}
def state(dx, dy, vy):
    return (min(2, int(dx // 60)), int(np.clip(dy // 15 + 8, 0, 16)), int(np.clip((vy + 10) // 4, 0, 4)))

for ep in range(300):
    y, vy, px, gap, pipes = 200.0, 0.0, 300.0, rng.uniform(100, 300), 0
    s = state(px + 20, gap - y, vy)
    while pipes < 80:
        a = int(Q[s].argmax())                              # epsilon = 0; ties -> wait
        vy = -8.0 if a else min(vy + 1.0, 10.0); y += vy; px -= 4
        r, crash = 1.0, y < 0 or y > 400 or (px < 30 and abs(y - gap) > 50)
        if px < -20: px, gap, pipes, r = 300.0, rng.uniform(100, 300), pipes + 1, 6.0
        if crash: r = -100.0
        s2 = state(px + 20, gap - y, vy)
        Q[s + (a,)] += alpha * (r + (0 if crash else gamma * Q[s2].max()) - Q[s + (a,)])
        s = s2
        if crash: break
    if (ep + 1) % 50 == 0: print("try", ep + 1, "pipes", pipes)`,
      read: [
        ["Mnih et al., Playing Atari with Deep Reinforcement Learning (2013)", "https://arxiv.org/abs/1312.5602"],
        ["Sutton and Barto, Reinforcement Learning: An Introduction, §2.6 (optimistic initial values)", "http://incompleteideas.net/book/the-book-2nd.html"],
      ],
    },
  },
  "rl-snake": {
    mid: "Another <b>tabular Q-learning</b> agent, this time with a hand-designed <b>relative state</b> of 11 bits: danger straight / right / left, current heading, and which way the food is. Actions are relative too (straight, turn right, turn left), so the snake can never reverse into itself. Rewards: +10 per apple, −10 for dying, −0.01 per step; α = 0.3, γ = 0.9, and ε decays from 0.1 to 0.005. <b>Feature engineering</b> makes learning fast, but the state cannot see the body, so long snakes coil into themselves.",
    pro: {
      math: "<p>State <code>s = (d<sub>straight</sub>, d<sub>right</sub>, d<sub>left</sub>, heading ∈ {↑,→,↓,←}, food<sub>up</sub>, food<sub>down</sub>, food<sub>left</sub>, food<sub>right</sub>)</code>: at most 2<sup>11</sup> = 2,048 cells, far fewer reachable.</p><p>Update <code>Q(s,a) ← Q(s,a) + 0.3[r + 0.9 max<sub>a′</sub>Q(s′,a′) − Q(s,a)]</code>, with r ∈ {+10, −10, −0.01}; games also end after too long without food. ε decays linearly from 0.1 to 0.005 over the first 300 games.</p><p>Offline over 3 runs: 50-game average ≈ 3 apples after 100 games, ≈ 8 after 200, ≈ 18 after 400; the greedy policy then averages 17–19.</p>",
      notes: [
        "<b>Cost:</b> tiny table, O(1) per step; the hand-made features do the heavy lifting.",
        "<b>Partial observability:</b> the state sees only one cell ahead, so the policy cannot plan around its own body; adding body-direction or flood-fill features helps.",
        "<b>Relative frames</b> (danger relative to heading) share experience across orientations, a form of built-in symmetry.",
        "<b>Starvation limit:</b> prevents endless loops that would otherwise farm the small step penalty or never end.",
        "<b>Deep versions:</b> DQN on the full grid, or search methods (Hamiltonian cycles, A*), reach much longer snakes.",
      ],
      code: `import random
N, DIRS = 10, [(0, -1), (1, 0), (0, 1), (-1, 0)]            # grid, headings up right down left
Q, alpha, gamma = {}, 0.3, 0.9
def state(snake, d, food):
    (hx, hy) = snake[0]
    bad = lambda nd: (lambda p: not (0 <= p[0] < N and 0 <= p[1] < N) or p in snake)((hx + DIRS[nd][0], hy + DIRS[nd][1]))
    return (bad(d), bad((d + 1) % 4), bad((d - 1) % 4), d, food[1] < hy, food[1] > hy, food[0] < hx, food[0] > hx)

for game in range(400):
    snake, d, food, apples, hunger = [(5, 5)], 1, (2, 2), 0, 0
    eps = max(0.005, 0.1 - 0.095 * game / 300); s = state(snake, d, food)
    while hunger < 100:
        q = Q.setdefault(s, [0.0, 0.0, 0.0])
        a = random.randrange(3) if random.random() < eps else q.index(max(q))
        d = (d + (0, 1, -1)[a]) % 4                           # straight, turn right, turn left
        head = (snake[0][0] + DIRS[d][0], snake[0][1] + DIRS[d][1])
        dead = not (0 <= head[0] < N and 0 <= head[1] < N) or head in snake
        snake.insert(0, head); hunger += 1; r = -10.0 if dead else -0.01
        if not dead and head == food:
            r, hunger, apples = 10.0, 0, apples + 1
            food = random.choice([(x, y) for x in range(N) for y in range(N) if (x, y) not in snake])
        elif not dead: snake.pop()
        s2 = state(snake, d, food)
        q[a] += alpha * ((r if dead else r + gamma * max(Q.setdefault(s2, [0.0] * 3))) - q[a]); s = s2
        if dead: break
    if (game + 1) % 100 == 0: print("game", game + 1, "apples", apples)`,
      read: [
        ["Sutton and Barto, Reinforcement Learning: An Introduction, ch. 6", "http://incompleteideas.net/book/the-book-2nd.html"],
        ["Feature engineering (Wikipedia)", "https://en.wikipedia.org/wiki/Feature_engineering"],
      ],
    },
  },
  "rl-bandit": {
    mid: "The <b>multi-armed bandit</b> is RL with a single state and several actions (arms), isolating the <b>exploration vs exploitation</b> trade-off. Robo keeps an estimate <code>Q(a)</code> of each machine's mean payout and plays <b>ε-greedy</b>. Pure greedy locks onto the first machine that pays; fixed ε explores forever. Performance is measured by <b>regret</b>, the gap to always playing the best arm. A constant <b>step size</b> lets Robo track a changing (<b>non-stationary</b>) casino.",
    pro: {
      math: "<p>Incremental estimate: <code>Q(a) ← Q(a) + (r − Q(a))/N(a)</code>, with the step floored at 0.1 so the estimate becomes an exponential recency-weighted average (tracks drift). Policy: random arm with probability ε, else <code>argmax Q</code>; the decaying variant uses <code>ε<sub>t</sub> = ε/(1 + t/40)</code>, floored at 3% of ε.</p><p>Regret after T pulls: <code>R<sub>T</sub> = Σ<sub>t</sub>(μ* − r<sub>t</sub>)</code>, μ* the best mean payout (p × prize). Greedy and fixed-ε have linear regret; the Lai–Robbins lower bound is logarithmic, <code>Ω(log T)</code>.</p><p><b>UCB1</b>: play <code>argmax<sub>a</sub> Q(a) + c√(ln t / N(a))</code>. <b>Thompson sampling</b>: sample <code>θ<sub>a</sub></code> from each arm's posterior (e.g. Beta) and play the largest.</p>",
      notes: [
        "<b>Cost:</b> O(K) per step for K arms; O(K) memory.",
        "<b>Fair comparison:</b> the demo's race uses common random numbers (one payout draw per machine per step), reducing variance between strategies.",
        "<b>Stationary vs drifting:</b> sample averages are optimal when payouts are fixed; a constant step size (or sliding window) is needed when they change.",
        "<b>Practice:</b> UCB and Thompson sampling explore in a targeted way and achieve logarithmic regret; Thompson is usually the strong default.",
        "<b>At scale:</b> contextual bandits (LinUCB, neural bandits) drive ad selection, recommendation and A/B-test allocation.",
      ],
      code: `import numpy as np

rng = np.random.default_rng(0)
mu = np.array([0.2, 0.5, 0.45, 0.7, 0.3])         # hidden mean payout per machine
T, K = 2000, len(mu)

def play(policy):
    Q, N, regret = np.zeros(K), np.zeros(K), 0.0
    for t in range(1, T + 1):
        a = policy(Q, N, t)
        r = float(rng.random() < mu[a])
        N[a] += 1
        Q[a] += (r - Q[a]) / N[a]                  # incremental sample average
        regret += mu.max() - mu[a]
    return regret

greedy = lambda Q, N, t: int(Q.argmax())
eps_greedy = lambda Q, N, t: int(rng.integers(K)) if rng.random() < 0.1 else int(Q.argmax())
decaying = lambda Q, N, t: int(rng.integers(K)) if rng.random() < max(0.003, 0.1 / (1 + t / 40)) else int(Q.argmax())
ucb = lambda Q, N, t: int(np.argmax(Q + np.sqrt(2 * np.log(t) / np.maximum(N, 1e-9))))
for name, p in [("greedy", greedy), ("eps 0.1", eps_greedy), ("decaying", decaying), ("UCB1", ucb)]:
    print(f"{name:9s} regret {play(p):6.1f}")`,
      read: [
        ["Sutton and Barto, Reinforcement Learning: An Introduction, ch. 2", "http://incompleteideas.net/book/the-book-2nd.html"],
        ["Multi-armed bandit (Wikipedia)", "https://en.wikipedia.org/wiki/Multi-armed_bandit"],
        ["Thompson sampling (Wikipedia)", "https://en.wikipedia.org/wiki/Thompson_sampling"],
      ],
    },
  },
  "rl-hack": {
    mid: "This is <b>reward misspecification</b>: the reward we wrote is only a <b>proxy</b> for what we meant, and the Q-learning boat optimises the proxy. Buoys re-pay on every touch, so circling two buoys beats docking: <b>specification gaming</b> or <b>reward hacking</b>, an instance of <b>Goodhart's law</b>. Careless <b>reward shaping</b> just moves the exploit. The same risk applies to <b>RLHF</b>, where a learned reward model is the proxy.",
    pro: {
      math: "<p>Learner: tabular Q-learning on 35 squares × 4 moves, α = 0.3, γ = 0.95, ε decaying from 0.4 to 0.05, Q initialised optimistically at 0.9 × the dock bonus.</p><p>Proxy reward: <code>r = −cost + buoy·𝟙[on buoy] + bonus·𝟙[dock] − circle·𝟙[revisited square]</code>. A two-buoy loop has discounted return about <code>(buoy − cost)/(1 − γ)</code>, which exceeds <code>γ<sup>k</sup>·bonus</code> for docking k steps away unless the bonus is large. The true objective (docked within 40 moves) is measured separately by rolling out the greedy policy.</p><p>With a per-step cost and no terminal bonus, the drain (ending early) maximises return. The 'no circles' term depends on history, so the reward is not Markov in the square alone.</p>",
      notes: [
        "<b>Cost:</b> trivial to compute; the hard part is specifying r so that its optimum is what you want.",
        "<b>Potential-based shaping</b> <code>F = γΦ(s′) − Φ(s)</code> (Ng et al., 1999) provably preserves optimal policies; arbitrary bonuses do not.",
        "<b>Real examples:</b> RL agents exploiting physics-simulator bugs, scoring quirks in games, and chat models over-optimising a reward model with flattery or length.",
        "<b>Mitigations:</b> better reward models, KL penalties to a reference policy (as in RLHF/PPO), adversarial testing, human oversight, and measuring the true objective separately from the proxy.",
        "<b>Broader context:</b> a core AI-safety problem, alongside side effects, safe exploration and distribution shift.",
      ],
      code: `import numpy as np

def train(buoy, dock=10.0, cost=0.1, n=6, seed=0):
    rng = np.random.default_rng(seed)
    Q = np.full((n, 2), 0.9 * dock)                       # optimistic start; 0 = left, 1 = right
    for ep in range(500):
        s, eps = 0, max(0.05, 0.4 * (1 - ep / 300))
        for t in range(40):
            a = int(rng.integers(2)) if rng.random() < eps else int(Q[s].argmax())
            s2 = min(n - 1, max(0, s + (1 if a else -1)))
            r = -cost + buoy * (s2 in (1, 2)) + dock * (s2 == n - 1)   # buoys re-pay every touch
            done = s2 == n - 1
            Q[s, a] += 0.3 * (r + (0 if done else 0.95 * Q[s2].max()) - Q[s, a])
            s = s2
            if done: break
    s, path = 0, [0]                                      # greedy rollout = true objective
    for _ in range(12):
        s = min(n - 1, max(0, s + (1 if Q[s].argmax() else -1))); path.append(s)
        if s == n - 1: break
    return path

print("buoys pay 1.0:", train(buoy=1.0))                  # loops between squares 1 and 2
print("buoys pay 0.0:", train(buoy=0.0))                  # heads for the dock at 5`,
      read: [
        ["Amodei et al., Concrete Problems in AI Safety (2016)", "https://arxiv.org/abs/1606.06565"],
        ["Goodhart's law (Wikipedia)", "https://en.wikipedia.org/wiki/Goodhart%27s_law"],
        ["AI alignment (Wikipedia)", "https://en.wikipedia.org/wiki/AI_alignment"],
      ],
    },
  },
});
