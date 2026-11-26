// Level content for chapter "games": intermediate (mid) and advanced (pro) explanations.
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "@games": {
    mid: "<p>Most Game Lab players learn by <b>trial and error from a score</b>, not from labelled examples. The majority use <b>neuroevolution</b>: a <b>genetic algorithm</b> breeds the weights of small neural networks, keeping the brains with the best <b>fitness</b>. Others use <b>online prediction</b> (Goalie, Rock-Paper-Scissors, Hide and Seek), <b>tabular Q-learning</b> (Traffic), <b>multi-armed bandits</b> (Bees), <b>ant colony optimisation</b> (Ants) and <b>self-play</b> (Sumo). Each challenge is a <b>distribution shift</b>: the old champion gets worse, and the learner has to re-adapt.</p>",
    pro: "<p>Nearly every game is a sequential decision problem, an <b>MDP</b> (S, A, P, r, γ) or a partially observed one, solved here by <b>derivative-free policy search</b>: maximise J(θ) = E[fitness | π<sub>θ</sub>] over network weights θ with selection and mutation instead of ∇<sub>θ</sub>J. The rest are special cases: a bandit is a one-state MDP, Q-learning estimates values instead of searching policies, and the predictors in Goalie, RPS and Hide play repeated zero-sum games whose Nash equilibrium is uniform randomness. Challenges make the environment <b>non-stationary</b>, which is handled by population diversity, forgetting factors or discounted counts. At scale, the same ideas become PPO and SAC (gradient-based policy optimisation), OpenAI-style evolution strategies, league-based self-play (AlphaStar) and planning with learned models (AlphaZero, MuZero).</p>",
  },

  "game-boat": {
    mid: "Each boat is steered by a tiny <b>neural network</b> (11 inputs, 10 hidden, 2 outputs: throttle and rudder). Nobody trains it with examples. A <b>genetic algorithm</b> runs 60 boats, scores each with a <b>fitness</b> (docking quickly scores highest, otherwise closeness to the dock), and breeds the next round from the best. This is <b>neuroevolution</b>: <code>new genes = parent genes + small Gaussian noise</code>.",
    pro: {
      math: "<p>Policy: a feed-forward net <code>a = tanh(W<sub>2</sub> tanh(W<sub>1</sub>[1; s]))</code> of shape 11 → 10 → 2, so θ has (11+1)·10 + (10+1)·2 = 142 genes. Inputs s: 5 ray-cast distances to rocks and logs, sin and cos of the bearing to the dock, distance to the dock, the water + wind velocity (2) and the boat's speed. Outputs: throttle and rudder.</p><p>Fitness F(θ) = 2 + t<sub>left</sub> on docking, otherwise closeness to the dock, scaled down after a crash. Each generation of N = 60: sort by F; copy the top 8% (5 genomes) unchanged; every other child picks parents from the top quarter, applies uniform crossover with probability 0.3, then mutates each gene with probability 0.3 by <code>θ<sub>i</sub> ← θ<sub>i</sub> + σ·ε</code>, ε ~ N(0, 1), σ = 0.3·U(0.25, 2) per child.</p>",
      notes: [
        "Sample cost: 60 full episodes per generation, one scalar each. Most of the information in a trajectory is thrown away, which is why evolution needs many rollouts.",
        "Spreading σ across children (tiny to bold tweaks) is a cheap stand-in for step-size adaptation such as CMA-ES or the 1/5th success rule.",
        "Elitism makes the best score monotone only if the environment is fixed. Turning on a stronger current changes F, so the champion's score drops and selection re-tunes it (measured: 97–100% → 37–91% → 95–100% docked).",
        "Failure mode: brains that park near the dock collect 'closeness' reward without ever docking. The large docking bonus keeps that local optimum from winning.",
        "At scale: OpenAI evolution strategies and Uber's deep neuroevolution trained million-weight networks the same way across thousands of CPUs.",
      ],
      code: `import numpy as np
rng = np.random.default_rng(0); NI, NH, NO = 3, 10, 2   # demo uses 11 inputs; 3 here
n = (NI + 1) * NH + (NH + 1) * NO
def act(g, x):
    h = np.tanh(g[:(NI + 1) * NH].reshape(NH, NI + 1) @ np.r_[1, x])
    return np.tanh(g[(NI + 1) * NH:].reshape(NO, NH + 1) @ np.r_[1, h])
def fitness(g, current=0.4):
    p, dock = np.zeros(2), np.array([0.0, 10.0])
    for t in range(60):
        p += act(g, np.r_[dock - p, current]) + [current, 0]
        if np.linalg.norm(dock - p) < 0.6: return 2 + (60 - t) / 60
    return 1 / (1 + np.linalg.norm(dock - p))
pop = rng.normal(0, 0.6, (60, n))
for gen in range(40):
    o = np.argsort([-fitness(g) for g in pop]); par = pop[o[:15]]
    a, b = par[rng.integers(0, 15, 55)], par[rng.integers(0, 15, 55)]
    kids = np.where((rng.random((55, 1)) < 0.3) & (rng.random(a.shape) < 0.5), b, a)
    kids += (rng.random(a.shape) < 0.3) * rng.normal(0, 0.3, a.shape) * rng.uniform(0.25, 2, (55, 1))
    pop = np.vstack([pop[o[:5]], kids])
print("best fitness:", fitness(pop[0]))`,
      read: [
        ["Neuroevolution (Wikipedia)", "https://en.wikipedia.org/wiki/Neuroevolution"],
        ["Such et al., Deep Neuroevolution: Genetic Algorithms Are a Competitive Alternative for Training Deep Neural Networks for RL (2017)", "https://arxiv.org/abs/1712.06567"],
      ],
    },
  },

  "game-hoops": {
    mid: "Robo is an <b>online linear regression</b>: it predicts the launch speed as a weighted sum of <b>features</b> (distance, distance², 1/distance, wind, hoop height and a few products). After every shot it measures the <b>signed miss</b> e (metres long or short), turns it into a better target <code>v* = v − 0.55·e</code>, and nudges the weights toward it. This is <b>stochastic gradient descent</b> on one example at a time.",
    pro: {
      math: "<p>Prediction <code>v = w·x</code> with x = [1, d, d², 1/d, raised, wind, slide, d·wind, d·slide, raised·d] (distances scaled by 1/5), launch angle fixed at 55°, release height 2 m, g = 9.8 m/s². After a shot with miss e (clamped to ±2 m), the corrected target is <code>v* = v − k·e</code>, k = 0.55.</p><p>Update: the <b>normalised LMS</b> rule <code>w ← w + η (v* − w·x) x / (1 + ‖x‖²)</code> with η = 0.6. Normalising by ‖x‖² makes the step size insensitive to feature scale, so η can stay large without diverging. Weights start at w = [6, 0, …, 0]. The learner never simulates the ball; it only sees its own misses.</p>",
      notes: [
        "Sample efficiency is very high: one shot gives a full error signal, so the make rate climbs from about 20% to 95–99% from single-shot updates alone.",
        "Recovery depends on features: wind or a raised hoop are captured by existing weights, but a sliding hoop needs a 'lead' term the linear model can only approximate (66–78% after adapting).",
        "Turning a miss distance into a speed target with a fixed gain k is a crude inverse model; too large k overshoots, too small k learns slowly.",
        "This is the same rule as an adaptive filter (Widrow–Hoff LMS) used in echo cancellation; modern robots learn throwing with neural residual models on top of physics (e.g. TossingBot).",
      ],
      code: `import numpy as np
rng = np.random.default_rng(0)
g, th, dh = 9.8, np.radians(55), 1.05          # gravity, launch angle, rim minus release height
def landing(v):                                  # distance where the ball falls through rim height
    a = g / (2 * v**2 * np.cos(th)**2)
    return (np.tan(th) + np.sqrt(max(np.tan(th)**2 - 4 * a * dh, 0))) / (2 * a)
feats = lambda d: np.array([1, d / 5, (d / 5)**2, 5 / d])
w, eta, k = np.array([6.0, 0, 0, 0]), 0.6, 0.55
for shot in range(300):
    d = rng.uniform(3.2, 6.8); x = feats(d)
    v = np.clip(w @ x, 3, 16)
    miss = np.clip(landing(v) - d, -2, 2)        # + long, - short
    target = v - k * miss
    w += eta * (target - w @ x) * x / (1 + x @ x)
print("made last 50:", np.mean([abs(landing(np.clip(w @ feats(d), 3, 16)) - d) < 0.11
                                for d in rng.uniform(3.2, 6.8, 50)]))`,
      read: [
        ["Least mean squares filter, incl. NLMS (Wikipedia)", "https://en.wikipedia.org/wiki/Least_mean_squares_filter"],
        ["Online machine learning (Wikipedia)", "https://en.wikipedia.org/wiki/Online_machine_learning"],
      ],
    },
  },

  "game-sail": {
    mid: "A sailboat cannot point within about 38° of the wind (the <b>no-go zone</b>), so it must <b>tack</b> in a zig-zag. Each boat's brain is a small <b>neural network</b> (14 inputs, 8 hidden, 1 output) evolved by a <b>genetic algorithm</b> over 60 boats. The output is a desired course relative to the wind, which an autopilot then steers to. Choosing the right <b>action space</b> mattered: with raw rudder control, evolution never discovered tacking.",
    pro: {
      math: "<p>Policy <code>a = tanh(W<sub>2</sub> tanh(W<sub>1</sub>[1; s]))</code>, shape 14 → 8 → 1 (129 genes). a ∈ [−1, 1] maps to a course of −100°…+100° off the wind; a proportional autopilot <code>rudder ∝ (course − heading)</code> follows it. Inputs: sin/cos of the buoy bearing and of the wind direction (relative to heading), speed, distance, current, cross-channel position and 5 ray distances to islands and shores.</p><p>Dynamics follow a <b>polar diagram</b> v*(β): 0 for |β| &lt; 38°, full speed at 75–110°, easing off downwind; speed lags toward v*, plus leeway and current. Fitness: 2 + time bonus on reaching the buoy, otherwise progress along the start→buoy line, ×0.5 after a crash, ×0.7 if stalled in irons. Same GA as the boats: N = 60, 8% elites, 30% uniform crossover, per-child mutation size spread across U(0.25, 2)·σ.</p>",
      notes: [
        "Action-space design is the main lesson: a higher-level action (target course) makes a multi-step manoeuvre reachable by small mutations, while raw rudder needs a coordinated sequence evolution never found.",
        "Reward shaping by progress along the line lets a single long diagonal earn partial credit; the narrow channel keeps that from being the best strategy.",
        "Wind-relative inputs make wind shifts a mild distribution shift. Islands or a moving buoy change the task, so performance drops sharply and must be re-learned.",
        "Real autonomous sailboats use hand-written polar-based routing plus heading controllers; RL is used in research and racing simulators for tactical decisions.",
      ],
      code: `import numpy as np
rng = np.random.default_rng(1)
def polar(beta):                                  # boat speed vs angle off the wind (degrees)
    b = abs(beta); return 0.0 if b < 38 else min(1.0, (b - 38) / 37) * (1 - 0.3 * max(0, b - 110) / 70)
def fitness(g):                                   # buoy straight upwind; policy = course off the wind
    p, hdg = np.zeros(2), 45.0
    for t in range(300):
        course = 100 * np.tanh(g[0] + g[1] * p[0] + g[2] * np.sign(hdg))
        hdg += 0.2 * (course - hdg)                # proportional autopilot
        v = polar(hdg); p += v * np.array([np.sin(np.radians(hdg)), np.cos(np.radians(hdg))])
        if abs(p[0]) > 15: return p[1] * 0.5       # hit the shore
        if p[1] > 60: return 100 + 300 - t
    return p[1]
pop = rng.normal(0, 1, (60, 3))
for gen in range(30):
    f = np.array([fitness(g) for g in pop]); o = np.argsort(-f)
    par = pop[o[:15]][rng.integers(0, 15, 55)]
    pop = np.vstack([pop[o[:5]], par + rng.normal(0, 0.3, par.shape) * rng.uniform(0.25, 2, (55, 1))])
print("best progress:", f.max())`,
      read: [
        ["Point of sail (Wikipedia)", "https://en.wikipedia.org/wiki/Point_of_sail"],
        ["Genetic algorithm (Wikipedia)", "https://en.wikipedia.org/wiki/Genetic_algorithm"],
      ],
    },
  },

  "game-goalie": {
    mid: "The goalie does <b>online sequence prediction</b>, like next-word prediction but over 6 goal zones. Five <b>experts</b> count your kicks in different contexts (overall, after your last kick, after your last two, after its last dive, after your last kick and whether it scored). Counts <b>fade</b> by 0.93 each kick so new habits take over, and the experts are mixed by how well they have predicted lately. It dives to the most likely zone.",
    pro: {
      math: "<p>Expert e keeps decayed counts c<sub>e</sub>(z | ctx) with add-0.3 smoothing: <code>p<sub>e</sub>(z) = (c<sub>e</sub>(z) + 0.3) / (Σ<sub>z'</sub> c<sub>e</sub>(z') + 6·0.3)</code>. Before each update the context's counts are multiplied by λ = 0.93 (effective memory ≈ 1/(1 − λ) ≈ 14 kicks). Contexts: none (order-0), last kick (order-1 Markov), last two kicks (order-2), the goalie's last dive, last kick + whether it scored.</p><p>Mixture (Hedge / multiplicative weights): after observing zone z, <code>w<sub>e</sub> ← w<sub>e</sub> · (6·p<sub>e</sub>(z))<sup>0.6</sup></code>, renormalise, then apply a floor so dormant experts can return. Prediction <code>p(z) = Σ<sub>e</sub> w<sub>e</sub> p<sub>e</sub>(z)</code>; dive = argmax<sub>z</sub> p(z). Chance level is 1/6 ≈ 17%. With the curving ball the shot lands one zone right of the aim with probability 0.6, which caps the reachable save rate.</p>",
      notes: [
        "Compute is tiny: O(experts × zones) per kick, and it learns within a dozen kicks because each observation updates a count directly.",
        "The weight floor is a 'fixed share' trick: without it, an expert that was wrong for a while has near-zero weight and can never come back when your habits change.",
        "Against a uniform-random kicker no predictor beats 1/6 in expectation; the mixed strategy is the Nash equilibrium, which is why real penalty takers randomise.",
        "Larger versions of the same idea: context-tree weighting and PPM compressors, and today's language models, which also predict the next symbol from context.",
      ],
      code: `import numpy as np
rng = np.random.default_rng(0)
Z, lam, eta = 6, 0.93, 0.6
counts = [dict() for _ in range(3)]                 # order-0, order-1, order-2 experts
w, hist, saves = np.ones(3) / 3, [], 0
def pred(e):
    c = counts[e].setdefault(tuple(hist[-e:]) if e else (), np.zeros(Z))
    return (c + 0.3) / (c.sum() + 0.3 * Z)
for t in range(300):
    P = [pred(e) for e in range(3)]
    dive = int(np.argmax(w @ np.array(P)))
    kick = (hist[-1] + 1) % Z if hist and rng.random() < 0.8 else int(rng.integers(Z))  # habit: step right
    saves += dive == kick
    w *= np.array([(Z * p[kick]) ** eta for p in P]); w = np.maximum(w / w.sum(), 0.02); w /= w.sum()
    for e in range(3):
        c = counts[e][tuple(hist[-e:]) if e else ()]; c *= lam; c[kick] += 1
    hist.append(kick)
print("save rate:", saves / 300)`,
      read: [
        ["Multiplicative weight update method (Wikipedia)", "https://en.wikipedia.org/wiki/Multiplicative_weight_update_method"],
        ["Markov chain (Wikipedia)", "https://en.wikipedia.org/wiki/Markov_chain"],
      ],
    },
  },

  "game-rocket": {
    mid: "Each rocket's pilot is a <b>neural network</b> with 6 inputs (pad offset, altitude, vx, vy, tilt, pad velocity), 8 hidden units and 3 outputs (engine, tilt left, tilt right). A <b>genetic algorithm</b> evolves 60 pilots. <b>Fitness</b> is the average over 4 landings of closeness, a soft and upright touchdown, plus a big bonus for landing on the pad. No gradients are used: this is <b>neuroevolution</b>.",
    pro: {
      math: "<p>Policy 6 → 8 (tanh) → 3. Engine fires if o<sub>1</sub> &gt; 0; tilt left/right fires if its output is &gt; 0.3 and larger than the other. Fitness <code>F(θ) = ¼ Σ<sub>k=1..4</sub> score(τ<sub>k</sub>)</code>, where each landing τ<sub>k</sub> scores proximity + low impact speed + uprightness, a large bonus for a soft upright landing on the pad and a small bonus for fuel left. All 60 genomes share the same 4 start conditions (common random numbers), so comparisons are fair.</p><p>Breeding: elites = top max(4, 12%) = 7; the top two are copied unchanged. Each child is a uniform crossover of two random elites, then each weight mutates with probability 0.25 by <code>θ<sub>i</sub> += σ·ε</code>, σ = 0.25·U(0.5, 1.5), ε ~ N(0, 1).</p>",
      notes: [
        "Averaging over 4 starts reduces fitness noise, but costs 4× the simulation per generation: a direct trade-off between sample cost and selection accuracy.",
        "The rockets cannot sense wind; they notice it only through their own drift vx. So adapting to wind must happen through evolution rather than perception (a partially observed problem).",
        "Reward hacking risk: a hover-forever policy can farm proximity reward. The landing bonus and a step limit (700 steps) prevent that.",
        "The gradient-based benchmark version is Gymnasium's LunarLander, usually solved with DQN or PPO in a few hundred thousand steps.",
      ],
      code: `import numpy as np
rng = np.random.default_rng(0)
def land(g, x0):                                  # 1-D lander: state (height, vy), action = engine on/off
    h, vy = x0, 0.0
    for t in range(400):
        hid = np.tanh(g[:8] * h / 50 + g[8:16] * vy + g[16:24])
        vy += (0.13 if g[24:32] @ hid + g[32] > 0 else 0) - 0.05
        h += vy
        if h <= 0: return 100 / (1 + abs(vy) * 10)   # soft touchdown scores high
    return 0
starts = [40, 60, 80, 100]                         # shared starts: fair comparison
pop = rng.normal(0, 0.6, (60, 33))
for gen in range(40):
    f = np.array([np.mean([land(g, s) for s in starts]) for g in pop])
    el = pop[np.argsort(-f)[:7]]
    a, b = el[rng.integers(0, 7, 58)], el[rng.integers(0, 7, 58)]
    kids = np.where(rng.random(a.shape) < 0.5, a, b)
    kids += (rng.random(a.shape) < 0.25) * rng.normal(size=a.shape) * 0.25 * rng.uniform(0.5, 1.5, (58, 1))
    pop = np.vstack([el[:2], kids])
print("best mean score:", f.max())`,
      read: [
        ["Gymnasium: Lunar Lander", "https://gymnasium.farama.org/environments/box2d/lunar_lander/"],
        ["Salimans et al., Evolution Strategies as a Scalable Alternative to Reinforcement Learning (2017)", "https://arxiv.org/abs/1703.03864"],
      ],
    },
  },

  "game-walker": {
    mid: "These creatures have no brain that senses anything. Each muscle simply stretches and shrinks in a <b>sine wave</b>: <code>length = L·(1 + a·sin(ωt + φ))</code>. That is an <b>open-loop central pattern generator</b>. A <b>genetic algorithm</b> evolves the tempo ω and each muscle's strength a and timing φ, using <b>fitness</b> = how far the body moves forward, penalised for falling over or dragging.",
    pro: {
      math: "<p>Genome: one tempo ω plus (a<sub>i</sub>, φ<sub>i</sub>) per muscle. Muscle i has rest length <code>L<sub>i</sub>(t) = L<sub>i</sub>(1 + a<sub>i</sub> sin(ωt + φ<sub>i</sub>))</code>. Bodies are point masses with <b>Verlet integration</b>; bones and muscles are distance constraints solved with 6 relaxation passes per step; ground contact projects nodes out of the floor and damps tangential velocity (friction).</p><p>Fitness after 600 steps: <code>F = Δx<sub>COM</sub> · (1 − 1.5·T<sub>not upright</sub> − 0.6·T<sub>dragging</sub>)</code>, with T as fractions of the run. GA: population 40, elitism 1, top 20% as parents, uniform crossover per muscle, Gaussian mutation (base σ = 0.05) spread per child, with an automatic boost when the champion stagnates. The simulation is deterministic, so the elite never gets worse in a fixed world.</p>",
      notes: [
        "Without fitness shaping evolution found rolling, flipping and side-hopping 'gaits': a textbook case of specification gaming.",
        "Open-loop control cannot react to ice or hills, so adaptation requires re-evolving parameters, not reflexes. Adding sensory feedback (closed loop) is the next step in real legged robots.",
        "The search space is tiny (1 + 2·muscles genes), so small mutation steps give steady progress; the stagnation boost helps escape plateaus.",
        "Modern variants: MuJoCo/Brax locomotion trained with PPO or ES, and co-evolving body and brain as in Karl Sims' Evolved Virtual Creatures (1994).",
      ],
      code: `import numpy as np
rng = np.random.default_rng(0)
M = 4                                             # muscles
def walk(g, steps=600):                           # toy gait: forward push when a muscle contracts while in contact
    om, a, ph = g[0], g[1:1 + M], g[1 + M:]
    t = np.arange(steps) * 0.05
    L = a[:, None] * np.sin(om * t + ph[:, None])  # muscle length change over time
    contact = L[:, :-1] < 0                         # shortened muscle = foot on ground
    push = -(np.diff(L, axis=1) * contact).sum()
    fall = np.mean(np.abs(L.sum(0)) > 1.5)          # body tips if muscles act together
    return push * (1 - 1.5 * fall)
pop = np.hstack([rng.uniform(1, 4, (40, 1)), rng.uniform(0, 0.2, (40, M)), rng.uniform(0, 6.28, (40, M))])
for gen in range(60):
    f = np.array([walk(g) for g in pop]); o = np.argsort(-f)
    par = pop[o[:8]]
    a, b = par[rng.integers(0, 8, 39)], par[rng.integers(0, 8, 39)]
    kids = np.where(rng.random(a.shape) < 0.5, a, b) + rng.normal(0, 0.05, a.shape) * rng.uniform(0.2, 3, (39, 1))
    kids[:, 1:1 + M] = kids[:, 1:1 + M].clip(0, 0.6)
    pop = np.vstack([pop[o[:1]], kids])
print("best distance:", f.max())`,
      read: [
        ["Central pattern generator (Wikipedia)", "https://en.wikipedia.org/wiki/Central_pattern_generator"],
        ["Verlet integration (Wikipedia)", "https://en.wikipedia.org/wiki/Verlet_integration"],
      ],
    },
  },

  "game-dino": {
    mid: "Each dino has a small <b>neural network</b> [8 → 8 → 3] that reads the next obstacle's closeness, height, float height and width, the gap to the following one, the game speed and its own height and vertical speed. It picks <b>jump</b>, <b>duck</b> or <b>run</b> by <code>argmax</code>. A <b>genetic algorithm</b> breeds 80 dinos per generation, with <b>fitness</b> = distance run on a fresh random course.",
    pro: {
      math: "<p>Policy <code>a = argmax tanh(W<sub>2</sub> tanh(W<sub>1</sub>[1; s]))</code>, 8 → 8 → 3. Inputs include closeness <code>1 − d/600 px</code> of the next obstacle. Fitness F(θ) = distance survived on a course generated anew each generation and shared by all dinos (common random numbers), which prevents memorising one desert.</p><p>GA (N = 80, default mutation 0.3): keep the top 8% unchanged; fill the rest with children of the top quarter (rank-biased choice, 30% uniform crossover), each gene mutated with probability 0.3 by N(0, (σ·U(0.25, 2))²).</p>",
      notes: [
        "Discrete actions via argmax make the policy piecewise constant in θ, so there is no useful gradient anyway: a natural fit for evolution.",
        "The champion usually completes the 60 s run within 3–10 generations; challenges (backpack, head-height birds, cactus clumps) drop the top-half score and it recovers within about 20 generations.",
        "A new course each generation is a form of domain randomisation: it trades noisier fitness for a policy that generalises.",
        "Classic deep-RL versions train a CNN on raw pixels with DQN; neuroevolution on hand-made features is far cheaper but needs the right inputs.",
      ],
      code: `import numpy as np
rng = np.random.default_rng(0)
def run(g, course):                                # course: obstacle x positions; jump clears a 40 px window
    y_air, x, W1, W2 = 0, 0.0, g[:18].reshape(2, 9), g[18:27].reshape(3, 3)
    for ob in course:
        while x < ob:
            s = np.r_[1, 1 - (ob - x) / 600, y_air / 30, np.zeros(6)]
            a = np.argmax(W2 @ np.r_[1, np.tanh(W1 @ s)])
            if a == 0 and y_air == 0: y_air = 30       # jump lasts 30 steps
            y_air = max(0, y_air - 1); x += 2
            if abs(ob - x) < 4 and y_air == 0: return x  # hit the cactus
    return x
pop = rng.normal(0, 0.6, (80, 27))
for gen in range(30):
    course = np.cumsum(rng.uniform(150, 400, 20))  # same new course for everyone
    f = np.array([run(g, course) for g in pop]); o = np.argsort(-f)
    par = pop[o[:20]][rng.integers(0, 20, 74)]
    pop = np.vstack([pop[o[:6]], par + (rng.random(par.shape) < 0.3) * rng.normal(0, 0.3, par.shape)])
print("best distance:", f.max())`,
      read: [
        ["Dinosaur Game (Wikipedia)", "https://en.wikipedia.org/wiki/Dinosaur_Game"],
        ["Neuroevolution (Wikipedia)", "https://en.wikipedia.org/wiki/Neuroevolution"],
      ],
    },
  },

  "game-space": {
    mid: "Each ship has 8 <b>radar rays</b> plus information about the nearest rock and its star, fed into a <b>neural network</b> [16 → 12 → 2] that outputs turn rate and thrust. A <b>genetic algorithm</b> evolves 60 ships. <b>Fitness</b> = seconds survived + 8 × stars, summed over two random asteroid fields, so a brain must learn a general dodging rule rather than memorise one map.",
    pro: {
      math: "<p>Inputs s ∈ ℝ<sup>16</sup>: 8 rays at 45° steps, each <code>1 − d/150</code> to the nearest rock, black hole or wall; the nearest rock's offset and relative velocity in the ship frame (4); sin and cos of the bearing to the star, the star distance, and speed. Policy 16 → 12 → 2 (tanh), 230 genes; thrust fires if o<sub>2</sub> &gt; 0. Dynamics: Asteroids-style inertia with light drag, wrap-around arena unless 'Deadly walls' is on.</p><p>Fitness <code>F(θ) = Σ<sub>k=1,2</sub> (T<sub>survive,k</sub> + 8·stars<sub>k</sub>)</code> over two different fields per round. GA: N = 60, top 8% elites, children of the top quarter with 30% uniform crossover and spread Gaussian mutation.</p>",
      notes: [
        "Ego-centric ray-cast inputs make the policy translation and rotation invariant, which is why 230 weights can dodge in any field.",
        "Two fields per round halve the variance from luck but double the cost; new fields every round act as domain randomisation.",
        "Measured: survival 63% → 85–90% and stars 0.1 → 3–5 within 40–50 rounds. Meteor shower, heavy ship and shy stars only partly recover because they make the task genuinely harder, not just different.",
        "The weighting 8 per star is a reward-design choice: raise it and ships take more risks for stars; lower it and they turtle.",
      ],
      code: `import numpy as np
rng = np.random.default_rng(0)
NI, NH = 4, 12
def fly(g, rocks):                                  # rocks: (k, 4) array of x, y, vx, vy on a wrapping 1x1 field
    p, v, t = np.array([0.5, 0.5]), np.zeros(2), 0
    W1, W2 = g[:(NI + 1) * NH].reshape(NH, NI + 1), g[(NI + 1) * NH:].reshape(2, NH + 1)
    for t in range(500):
        rocks[:, :2] = (rocks[:, :2] + rocks[:, 2:]) % 1
        d = (rocks[:, :2] - p + 0.5) % 1 - 0.5; near = d[np.argmin((d**2).sum(1))]
        out = np.tanh(W2 @ np.r_[1, np.tanh(W1 @ np.r_[1, near * 5, v * 50])])
        v = 0.97 * v + 0.002 * out; p = (p + v) % 1
        if (d**2).sum(1).min() < 0.03**2: break
    return t
pop = rng.normal(0, 0.6, (60, (NI + 1) * NH + (NH + 1) * 2))
for gen in range(30):
    fields = [rng.uniform(-0.004, 0.004, (12, 4)) + [0.5, 0.5, 0, 0] * rng.uniform(0, 2, (12, 4)) for _ in range(2)]
    f = np.array([sum(fly(g, fl.copy()) for fl in fields) for g in pop]); o = np.argsort(-f)
    par = pop[o[:15]][rng.integers(0, 15, 55)]
    pop = np.vstack([pop[o[:5]], par + (rng.random(par.shape) < 0.3) * rng.normal(0, 0.3, par.shape)])
print("best survival (steps, 2 fields):", f.max())`,
      read: [
        ["Neuroevolution (Wikipedia)", "https://en.wikipedia.org/wiki/Neuroevolution"],
        ["Such et al., Deep Neuroevolution (2017)", "https://arxiv.org/abs/1712.06567"],
      ],
    },
  },

  "game-arm": {
    mid: "The arm is a two-link <b>planar manipulator</b> with gravity, driven by <b>antagonist muscle pairs</b> (lift and lower) at each joint. A <b>neural network</b> [10 → 12 → 5] reads joint angles, joint speeds, the vector to the goal and the grip state, and outputs four muscle commands plus a claw squeeze. A <b>genetic algorithm</b> over 60 arms uses a staged <b>fitness</b>: get close, grasp (+45), carry, deliver (+100).",
    pro: {
      math: "<p>Muscle activations u ∈ [0, 1] follow commands through a first-order lag; joint torque <code>τ<sub>j</sub> = K·(u<sub>lower,j</sub> − u<sub>lift,j</sub>) + τ<sub>gravity,j</sub>(q, cube held)</code>, with damping and joint limits. Inputs (10): q<sub>1</sub>, q<sub>2</sub>, q̇<sub>1</sub>, q̇<sub>2</sub>, claw-to-goal vector (2), held?, claw closure, cube in reach?, claw height. Outputs (5): 4 muscles + squeeze. Grasp if within 22 px with grip &gt; 60%; release below 45%.</p><p>Fitness, summed over two random tables per round: claw–cube closeness (extra credit when very close) + 45 for a grasp + up to 40 for carrying toward B + 100 plus a speed bonus for a delivery, minus small penalties for a miss and for mean muscle activation (energy cost). GA: N = 60, top 8% elites, children of the top quarter, 30% uniform crossover, spread Gaussian mutation.</p>",
      notes: [
        "Staged (shaped) fitness is essential: delivery alone is so rare at first that selection would have no signal. Measured: about 90% of the best arms grip by round 20, but only about 50% deliver from round 50.",
        "The energy penalty on activation discourages co-contraction of both muscles, the same trade-off biological motor control makes.",
        "The muscle lag plus gravity makes this a feedback control problem: the arm must actively hold itself up, so open-loop sequences would fail.",
        "The industrial alternative is inverse kinematics + trajectory planning + PID or computed-torque control. Learned manipulation at scale uses deep RL (SAC, PPO) in simulation with domain randomisation.",
      ],
      code: `import numpy as np
rng = np.random.default_rng(0); NI, NH, NO = 4, 12, 2   # 1-joint toy: angle, speed, error, held -> lift, lower
def episode(g, goal):
    q, qd, u, cost, close = -1.2, 0.0, np.zeros(2), 0.0, 0.0
    W1, W2 = g[:(NI + 1) * NH].reshape(NH, NI + 1), g[(NI + 1) * NH:].reshape(NO, NH + 1)
    for t in range(300):
        cmd = (np.tanh(W2 @ np.r_[1, np.tanh(W1 @ np.r_[1, q, qd, goal - q, 0])]) + 1) / 2
        u += 0.2 * (cmd - u)                        # first-order muscle lag
        qd = 0.95 * qd + 0.02 * (u[0] - u[1]) - 0.01 * np.cos(q)   # torque minus gravity
        q = np.clip(q + qd, -1.5, 1.5); cost += u.mean()
        close += np.exp(-10 * abs(goal - q))
    return close - 0.1 * cost                       # reach the goal, economically
pop = rng.normal(0, 0.6, (60, (NI + 1) * NH + (NH + 1) * NO))
for gen in range(40):
    goals = rng.uniform(-0.5, 1.0, 2)               # two random tables per round
    f = np.array([sum(episode(g, gl) for gl in goals) for g in pop]); o = np.argsort(-f)
    par = pop[o[:15]][rng.integers(0, 15, 55)]
    pop = np.vstack([pop[o[:5]], par + (rng.random(par.shape) < 0.3) * rng.normal(0, 0.3, par.shape) * rng.uniform(0.25, 2, (55, 1))])
print("best fitness:", f.max())`,
      read: [
        ["Inverse kinematics (Wikipedia)", "https://en.wikipedia.org/wiki/Inverse_kinematics"],
        ["Neuroevolution (Wikipedia)", "https://en.wikipedia.org/wiki/Neuroevolution"],
      ],
    },
  },

  "game-drone": {
    mid: "A two-rotor drone is <b>unstable</b>: the lift difference between rotors tilts it, and nothing rights it automatically, so it needs constant <b>feedback control</b>. Each drone's <b>neural network</b> [11 → 10 → 2] reads tilt, spin, speeds, the offset to the target, battery, wind and more, and sets left and right rotor power. A <b>genetic algorithm</b> evolves 60 drones on a <b>fitness</b> that rewards flying, hovering over the house, delivering and returning home.",
    pro: {
      math: "<p>Dynamics (2-D rigid body): each rotor gives lift <code>u·A/m</code> along the body's up-axis; torque ∝ (u<sub>L</sub> − u<sub>R</sub>) changes the spin rate; plus gravity, drag, wind and a battery that drains with thrust. Inputs (11): tilt, spin, horizontal and vertical speed, target offset (2), battery, wind felt, parcel on board, height above the street, building blocking ahead. Outputs: u<sub>L</sub>, u<sub>R</sub>. First-generation output weights start small so rotors begin near hover.</p><p>Task: take off, hover in the zone above the roof for 1 s, drop, fly back to the depot. Fitness summed over two town layouts: airborne time + closeness + hover time + a large delivery bonus (more if fast and smooth) + bonuses for heading home, landing and battery left. GA: N = 60, top 8% elites, top-quarter parents, 30% uniform crossover, spread Gaussian mutation.</p>",
      notes: [
        "Curriculum through task layout: with the depot at the street's edge, evolution almost never learned to fly home because it never practised flying left. Centring the depot fixed it.",
        "Small initial output weights are a cheap prior that starts the search near a sensible hover policy instead of instant crashes.",
        "Measured: half the best drones deliver after a median of about 38 rounds; challenges like a heavy parcel drop delivery from 79% to 6%, recovering within 25–40 rounds.",
        "Real drones use cascaded PID loops (attitude inside position) on an IMU; learned controllers (e.g. RL-trained racing drones) are trained in simulation with domain randomisation before flying.",
      ],
      code: `import numpy as np
rng = np.random.default_rng(0)
def hover(g, target=(3.0, 5.0)):                   # 2-D: x, y, tilt; inputs: tilt, spin, vx, vy, dx, dy
    x, y, th, w, vx, vy, score = 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0
    W1, W2 = g[:70].reshape(10, 7), g[70:92].reshape(2, 11)
    for t in range(400):
        s = np.r_[1, th, w, vx, vy, target[0] - x, target[1] - y]
        uL, uR = 0.5 + 0.5 * np.tanh(W2 @ np.r_[1, np.tanh(W1 @ s)])
        w += 0.02 * (uL - uR); th += w * 0.05     # lift difference tilts the body
        vx = 0.99 * vx - (uL + uR) * np.sin(th) * 0.01; x += vx
        vy = 0.99 * vy + (uL + uR) * np.cos(th) * 0.01 - 0.0098; y += vy
        if y < 0 or abs(th) > 1.4: break
        score += 1 + 3 * np.exp(-np.hypot(target[0] - x, target[1] - y))
    return score
pop = rng.normal(0, 0.6, (60, 92)); pop[:, 70:] *= 0.1   # start near hover
for gen in range(40):
    f = np.array([hover(g) for g in pop]); o = np.argsort(-f)
    par = pop[o[:15]][rng.integers(0, 15, 55)]
    pop = np.vstack([pop[o[:5]], par + (rng.random(par.shape) < 0.3) * rng.normal(0, 0.3, par.shape) * rng.uniform(0.25, 2, (55, 1))])
print("best fitness:", f.max())`,
      read: [
        ["PID controller (Wikipedia)", "https://en.wikipedia.org/wiki/PID_controller"],
        ["Salimans et al., Evolution Strategies as a Scalable Alternative to Reinforcement Learning (2017)", "https://arxiv.org/abs/1703.03864"],
      ],
    },
  },

  "game-ants": {
    mid: "This is <b>ant colony optimisation</b> (ACO). Each ant picks a path at a crossing with probability based on <b>pheromone</b> τ (the shared memory) and path shortness: <code>P(e) ∝ τ(e)<sup>α</sup> · (1/len(e))<sup>β</sup></code>. Ants returning from short trips deposit more smell, and all smell <b>evaporates</b> a little every tick, so the colony converges on the shortest path and can find a new one when the map changes.",
    pro: {
      math: "<p>Choice at a node: <code>P(e) = τ(e)<sup>α</sup> η(e)<sup>β</sup> / Σ<sub>e'</sub> τ(e')<sup>α</sup> η(e')<sup>β</sup></code>, with visibility η = 1/len, α = β = 1.5; with probability ε (Curiosity, default 0.05) the ant picks uniformly instead. Each ant stores its route and cuts loops when it revisits a node.</p><p>Deposit on the way home: <code>Δτ(e) ∝ (L*/L)<sup>2</sup></code> per edge, L = trip length, L* = current best. Evaporation every tick: <code>τ ← (1 − ρ)·τ</code> (default ρ = 0.005). <b>Max–Min Ant System</b>: τ is clamped to [0.3, 8]. The shortest recent trip gets a small elitist bonus. The optimum shown for comparison is computed with Dijkstra's algorithm; ants never see it.</p>",
      notes: [
        "Without the τ cap an old trail becomes so dominant that a newly opened shortcut can never compete (premature convergence). Clamping keeps exploration alive.",
        "ρ sets a memory time-scale of about 1/ρ ticks: higher ρ adapts faster to blocked paths but makes trails noisier.",
        "On a static graph Dijkstra is exact and much faster; ACO earns its keep on NP-hard problems (TSP, vehicle routing) and dynamic networks (AntNet routing).",
        "In tests, the favourite path matched the optimum within about 1,000–1,500 ticks and was re-found after every challenge.",
      ],
      code: `import numpy as np
rng = np.random.default_rng(0)
edges = {"A": [("B", 2), ("C", 5)], "B": [("D", 2)], "C": [("D", 1)], "D": []}   # nest A, food D
tau = {(u, v): 1.0 for u in edges for v, _ in edges[u]}
alpha = beta = 1.5; rho, eps, best = 0.05, 0.05, np.inf
for it in range(500):
    node, path, L = "A", [], 0
    while node != "D":
        opts = edges[node]
        w = np.array([tau[(node, v)] ** alpha * (1 / l) ** beta for v, l in opts])
        k = rng.integers(len(opts)) if rng.random() < eps else rng.choice(len(opts), p=w / w.sum())
        path.append((node, opts[k][0])); L += opts[k][1]; node = opts[k][0]
    best = min(best, L)
    for e in tau: tau[e] *= 1 - rho                 # evaporation
    for e in path: tau[e] += (best / L) ** 2       # shorter trips deposit more
    for e in tau: tau[e] = np.clip(tau[e], 0.3, 8)   # Max-Min Ant System
print({e: round(t, 2) for e, t in tau.items()})`,
      read: [
        ["Ant colony optimization algorithms (Wikipedia)", "https://en.wikipedia.org/wiki/Ant_colony_optimization_algorithms"],
        ["Dijkstra's algorithm (Wikipedia)", "https://en.wikipedia.org/wiki/Dijkstra%27s_algorithm"],
      ],
    },
  },

  "game-parking": {
    mid: "Each car follows a <b>kinematic bicycle model</b>: it cannot slide sideways, so parking needs a curved path, a classic <b>motion-planning</b> problem. A <b>neural network</b> [13 → 12 → 2] reads where the bay is (in the car's own frame), the angle to the bay, speed and six <b>range sensors</b>, and outputs steering and throttle. A <b>genetic algorithm</b> evolves 60 cars on a <b>shaped fitness</b>: get close, line up, stop inside the lines, don't crash.",
    pro: {
      math: "<p>Kinematics: <code>ψ̇ = (v/L)·tan δ</code> with wheel-base L and steering angle |δ| ≤ ~31°; speed follows throttle with drag, braking stronger than acceleration; at v = 0 the car cannot turn. Inputs (13): bay position in the car frame (2), sin/cos of the angle to the bay axis, speed, bay position in the lot frame (2), and 6 ray ranges at 0°, ±40°, 180°, 180° ± 40°. Outputs: δ and throttle.</p><p>Parked = every sampled body point inside the bay (2.5 px tolerance), heading within ~17° of the bay axis, speed &lt; 0.2 for two-thirds of a second; forward-in and reverse-in both count. Fitness, summed over two random lots: progress toward the bay + the best 'close, aligned, inside, slow' moment + final position + a large parking bonus (more if quick) − a crash penalty that grows with closeness. GA: N = 60, 8% elites, top-quarter parents, 30% crossover, spread Gaussian mutation.</p>",
      notes: [
        "Reward hacking seen in development: without the slow-down term cars sped into the bay and hit the wall; without the closeness-scaled crash penalty, ramming the back wall paid.",
        "Curriculum learning: evolving from scratch among parked neighbours was much slower than learning in an open bay first, then adding obstacles via the Challenges buttons.",
        "The non-holonomic constraint (no sideways motion) is what makes parking hard; a policy must sometimes move away from the goal to reach it.",
        "Production parking assist plans geometric paths (arcs, clothoids, Reeds–Shepp curves) and tracks them with a controller; RL parking in research uses far more data and compute.",
      ],
      code: `import numpy as np
rng = np.random.default_rng(0); L = 2.5             # wheel-base
def park(g, bay):
    x, y, psi, v = 0.0, 0.0, 0.0, 0.0
    W1, W2 = g[:60].reshape(12, 5), g[60:86].reshape(2, 13)
    for t in range(300):
        dx, dy = bay[0] - x, bay[1] - y
        s = np.r_[1, np.cos(psi) * dx + np.sin(psi) * dy, -np.sin(psi) * dx + np.cos(psi) * dy, np.sin(psi), v]
        steer, thr = np.tanh(W2 @ np.r_[1, np.tanh(W1 @ s)])
        v = 0.9 * v + 0.1 * thr; delta = 0.54 * steer   # about 31 degrees
        psi += v / L * np.tan(delta) * 0.1; x += v * np.cos(psi) * 0.1; y += v * np.sin(psi) * 0.1
    d = np.hypot(bay[0] - x, bay[1] - y)
    return 10 / (1 + d) + 5 * (d < 0.5) * (abs(v) < 0.2) * (abs(np.sin(psi)) < 0.3)
pop = rng.normal(0, 0.6, (60, 86))
for gen in range(40):
    bays = rng.uniform([3, -3], [8, 3], (2, 2))   # two random lots per round
    f = np.array([sum(park(g, b) for b in bays) for g in pop]); o = np.argsort(-f)
    par = pop[o[:15]][rng.integers(0, 15, 55)]
    pop = np.vstack([pop[o[:5]], par + (rng.random(par.shape) < 0.3) * rng.normal(0, 0.3, par.shape) * rng.uniform(0.25, 2, (55, 1))])
print("best fitness:", f.max())`,
      read: [
        ["Motion planning (Wikipedia)", "https://en.wikipedia.org/wiki/Motion_planning"],
        ["Neuroevolution (Wikipedia)", "https://en.wikipedia.org/wiki/Neuroevolution"],
      ],
    },
  },

  "game-lane": {
    mid: "Lane keeping is a <b>path-following control</b> problem. Each car's <b>neural network</b> [9 → 10 → 2] reads its <b>lateral offset</b>, <b>heading error</b>, speed, the road centre at three <b>look-ahead</b> distances, the nearest cone and the road curvature, then outputs steering and target speed. A <b>genetic algorithm</b> evolves 60 cars; a new random road each round forces a general steering rule instead of a memorised track.",
    pro: {
      math: "<p>Road: curvature <code>κ(s) = Σ<sub>k=1..3</sub> A<sub>k</sub> sin(ω<sub>k</sub>s + φ<sub>k</sub>)</code> with random A, φ, eased in over 120 px and redrawn until it does not come within a lane-width of itself. Car: kinematic bicycle model. Inputs (9): lateral offset, heading error, speed, road-centre lateral position at 34, 78 and 130 px ahead (car frame), nearest cone's sideways offset and distance (within 140 px), curvature. Outputs: steering (up to ~35° of wheel angle, low-pass filtered) and target speed.</p><p>A run ends if any part of the body leaves the lane or hits a cone. Fitness, over two random roads: road covered (up to 100) + finishing bonus (more if early) − a penalty on mean distance from the centre line. GA: N = 60, 8% elites, top-quarter parents, 30% crossover, spread Gaussian mutation.</p>",
      notes: [
        "The look-ahead points do most of the work: they let the network implement something like pure pursuit, steering toward a point on the path ahead.",
        "Measured: about 90% of the best half finish by round 10 on the default road; with cones only about 13% finish after 30 rounds, because dodging needs precise relative positions.",
        "Randomised roads per round are domain randomisation; a fixed track would be memorised and fail on new roads.",
        "Real lane-keeping uses pure-pursuit, Stanley or MPC controllers on camera-detected lane lines; end-to-end learned steering (e.g. NVIDIA's PilotNet) learns from human driving instead of fitness.",
      ],
      code: `import numpy as np
rng = np.random.default_rng(0)
def drive(g, amp):                                  # road heading = sum of sines; car in road frame
    off, herr, s = 0.0, 0.0, 0.0
    W1, W2 = g[:40].reshape(10, 4), g[40:51]
    for t in range(600):
        k = amp @ np.sin(np.array([0.01, 0.023, 0.041]) * s)        # road curvature here
        k_ahead = amp @ np.sin(np.array([0.01, 0.023, 0.041]) * (s + 60))
        steer = 0.6 * np.tanh(W2 @ np.r_[1, np.tanh(W1 @ np.r_[1, off, herr, k_ahead * 50])])
        herr += 2.0 * (np.tan(steer) / 25 - k)      # bicycle model, speed 2
        off += 2.0 * np.sin(herr); s += 2.0
        if abs(off) > 6: break                       # left the lane
    return s / 12 - abs(off)
pop = rng.normal(0, 0.6, (60, 51))
for gen in range(30):
    roads = rng.uniform(-0.02, 0.02, (2, 3))        # two fresh roads per round
    f = np.array([sum(drive(g, r) for r in roads) for g in pop]); o = np.argsort(-f)
    par = pop[o[:15]][rng.integers(0, 15, 55)]
    pop = np.vstack([pop[o[:5]], par + (rng.random(par.shape) < 0.3) * rng.normal(0, 0.3, par.shape)])
print("best fitness:", f.max())`,
      read: [
        ["Lane departure warning system (Wikipedia)", "https://en.wikipedia.org/wiki/Lane_departure_warning_system"],
        ["Neuroevolution (Wikipedia)", "https://en.wikipedia.org/wiki/Neuroevolution"],
      ],
    },
  },

  "game-rps": {
    mid: "Robo does <b>online sequence prediction</b> with a <b>mixture of experts</b>. Five experts predict your next move: plain frequencies, <b>Markov models</b> on your last one or two moves, a win-stay / lose-shift detector and a copy-Robo detector. Their counts slowly <b>forget</b> (memory γ = 0.9), each expert is weighted by its recent hit rate, and Robo plays the move that beats the most likely prediction. Against a truly random player the best anyone can do is win 1/3.",
    pro: {
      math: "<p>Each expert keeps context counts c, multiplied by γ (default 0.9, window ≈ 1/(1 − γ) = 10 visits) before each update. Prediction with add-0.2 smoothing: <code>p(m) = (c<sub>m</sub> + 0.2) / (n + 0.6)</code>. Contexts: none; opponent's last move; last two moves; result of last round, counting the move relative to their own last move (same / beats it / beaten by it); and the move relative to Robo's last move.</p><p>Gating: each expert's accuracy <code>a<sub>e</sub> ← 0.85·a<sub>e</sub> + 0.15·hit</code>; weights <code>w<sub>e</sub> ∝ exp(10·a<sub>e</sub>)</code> (softmax); prediction <code>p = Σ<sub>e</sub> w<sub>e</sub> p<sub>e</sub></code>. Robo commits to <code>beats(argmax p)</code> before seeing your move. Against a fixed, cycling, copying or sore-loser bot it won 100% of the last 50 of 200 rounds; against uniform random about 33%.</p>",
      notes: [
        "The Nash equilibrium of RPS is the uniform mixed strategy: against it every strategy has expected win rate 1/3. Any detectable bias, even avoiding repeats (≈39% losses for such a player), is exploitable.",
        "Relative-move experts (win-stay / lose-shift, copy-Robo) catch strategies that are invisible to absolute-move Markov models.",
        "Forgetting trades stability for adaptivity: γ near 1 is accurate against a fixed habit but slow to notice a switch.",
        "Competition RPS bots (e.g. the 'Iocaine Powder' family) use large ensembles of exactly these predictors plus meta-strategies that assume the opponent is modelling them.",
      ],
      code: `import numpy as np
rng = np.random.default_rng(0)
beats = lambda m: (m + 1) % 3                      # 0 rock, 1 paper, 2 scissors
gam, cnt, acc, hist, wins = 0.9, [{}, {}, {}], np.ones(3) / 3, [], 0
for t in range(300):
    ctx = [(), tuple(hist[-1:]), tuple(hist[-2:])]  # order-0, 1, 2 experts
    P = np.array([(cnt[e].get(ctx[e], np.zeros(3)) + 0.2) /
                  (cnt[e].get(ctx[e], np.zeros(3)).sum() + 0.6) for e in range(3)])
    w = np.exp(10 * acc); w /= w.sum()
    me = beats(int(np.argmax(w @ P)))
    opp = (hist[-1] + 1) % 3 if hist and rng.random() < 0.85 else int(rng.integers(3))  # cycler-ish human
    wins += me == beats(opp)
    acc = 0.85 * acc + 0.15 * (P.argmax(1) == opp)
    for e in range(3):
        c = cnt[e].setdefault(ctx[e], np.zeros(3)); c *= gam; c[opp] += 1
    hist.append(opp)
print("Robo win rate:", wins / 300)`,
      read: [
        ["Rock paper scissors (Wikipedia)", "https://en.wikipedia.org/wiki/Rock_paper_scissors"],
        ["Nash equilibrium (Wikipedia)", "https://en.wikipedia.org/wiki/Nash_equilibrium"],
      ],
    },
  },

  "game-sumo": {
    mid: "The wrestlers learn by <b>self-play</b>: there is no expert to copy, so each bot's opponents are its own teammates and past champions. A population of 40 <b>neural networks</b> [12 → 8 → 2] is improved by a <b>genetic algorithm</b>. <b>Fitness</b> comes from 16 bouts: 8 against a <b>hall of fame</b> of earlier champions and 8 against random teammates, with a win scored higher if it is quick.",
    pro: {
      math: "<p>Policy 12 → 8 → 2 (tanh, 122 weights), egocentric inputs: distance to rival, rival bearing (cos, sin), own and rival radial room to the edge, bearing to centre (2), forward and sideways speed, rival's nose direction (2), mass ratio. Outputs: throttle and turn ∈ [−1, 1]. Physics per step: <code>θ += 0.09·turn; v = (v + a·thr·u(θ))(1 − drag); x += v</code>; collisions exchange impulse <code>j = −(1+e) v<sub>rel</sub>·n / (1/m<sub>a</sub> + 1/m<sub>b</sub>)</code>.</p><p>Bout score: ring-out win <code>1 + 0.5(1 − t/T)</code>, loss <code>−1 + 0.3·t/T</code>, time-up ±(0.15 + margin) + 0.5·radial advantage. Fitness sums 16 bouts on shared mirrored starts. The top 4 play a 24-bout final against six hall-of-fame members; the winner joins the hall (first 3 kept forever, up to 40). GA: 3 elites, top-quarter rank-biased parents, 30% uniform crossover, per-weight mutation prob 0.3 with σ·U(0.25, 2), σ = 0.3.</p>",
      notes: [
        "Self-play can cycle (non-transitive 'rock-paper-scissors' strategies): win rate against the scripted 'Charging Chuck' exam is not monotone. The hall of fame only partly fixes this.",
        "The shrinking ring is reward design: without it, evolved bots circled in the middle until time ran out.",
        "Fitness from 16 bouts is noisy; the extra 24-bout final for the top 4 is a cheap way to choose the champion more reliably.",
        "At scale: TD-Gammon and AlphaZero learned by self-play, and AlphaStar kept a league of past agents for the same reason as this hall of fame. OpenAI's sumo agents used PPO.",
      ],
      code: `import numpy as np
rng = np.random.default_rng(0)
def bout(ga, gb, T=200):                            # 1-D push war on a line [-1, 1]
    xa, xb = -0.3, 0.3
    for t in range(T):
        pa = np.tanh(ga[0] + ga[1] * (xb - xa) + ga[2] * xa)
        pb = np.tanh(gb[0] + gb[1] * (xa - xb) - gb[2] * xb)
        if abs(xa - xb) < 0.2: xa, xb = xa + 0.02 * (pa + pb), xb + 0.02 * (pa + pb)   # contact: forces add
        else: xa, xb = xa + 0.02 * pa, xb - 0.02 * pb
        if max(abs(xa), abs(xb)) > 1: return (1 if abs(xb) > 1 else -1) * (1.5 - 0.5 * t / T)   # ring-out
    return 0.15 * np.sign(abs(xb) - abs(xa))
pop, hof = rng.normal(0, 1, (40, 3)), []
for gen in range(30):
    opps = [hof[-1]] + [hof[i] for i in rng.integers(0, len(hof), 3)] if hof else []
    opps += [pop[i] for i in rng.integers(0, 40, 8 - len(opps))]
    f = np.array([sum(bout(g, o) for o in opps) for g in pop]); o = np.argsort(-f)
    hof.append(pop[o[0]].copy())
    par = pop[o[:10]][rng.integers(0, 10, 37)]
    pop = np.vstack([pop[o[:3]], par + (rng.random(par.shape) < 0.3) * rng.normal(0, 0.3, par.shape) * rng.uniform(0.25, 2, (37, 1))])
print("champion beats first champion:", bout(hof[-1], hof[0]))`,
      read: [
        ["Bansal et al., Emergent Complexity via Multi-Agent Competition (2017)", "https://arxiv.org/abs/1710.03748"],
        ["Silver et al., Mastering Chess and Shogi by Self-Play with a General Reinforcement Learning Algorithm (2017)", "https://arxiv.org/abs/1712.01815"],
      ],
    },
  },

  "game-herd": {
    mid: "The sheep follow <b>boids</b> rules (cohesion, alignment, separation, plus fleeing the dog). The dog is a <b>neural network</b> [10 → 10 → 2] evolved by a <b>genetic algorithm</b>. Its inputs are given in a <b>task frame</b> pointing from the flock towards the gate, which makes the policy largely rotation-invariant. <b>Fitness</b> rewards sheep penned, speed, and (as <b>reward shaping</b>) moving the flock closer to the gate.",
    pro: {
      math: "<p>Sheep: for neighbours within 70 px, acceleration <code>0.0035(c̄ − x) + 0.04(v̄ − v)</code> plus linear separation inside 15 px; within the 95 px flight zone a repulsion from the dog grows as it approaches; grazing drift, fence repulsion, damping 0.9, speed cap 2.1 px/step. Dog: top speed 3 px/step with first-order smoothing; may not enter the pen.</p><p>Network 10 → 10 → 2 (132 weights). Inputs in the flock→gate frame: centroid relative to dog (2), outermost sheep relative to dog (2), target direction in screen coordinates (2), centroid-to-target distance, flock spread, dog position (2). Output: a velocity command in the same frame. Fitness <code>F = 100·f<sub>penned</sub> + 40·mean(1 − t/T)<sub>penned</sub> + 40·(1 − d̄<sub>free</sub>/d<sub>0</sub>)</code>. GA: N = 30, same 1–3 random fields for all dogs, 8% elites, top-quarter rank-biased parents, 30% crossover, mutation on 30% of genes with step 0.25–2× the slider value.</p>",
      notes: [
        "Without the shaping term every random dog scores 0 and selection has nothing to work with: the classic sparse-reward problem.",
        "Measured: about 0–1/100 for generations 1–3, 77–85 for the best half by generation 35, against about 90 for a hand-written 'collect the straggler, else drive from behind' rule (Strömbom et al., 2014).",
        "Choosing the task frame is feature engineering that massively shrinks the policy the net must represent.",
        "Herding is a testbed for swarm robotics and multi-agent control; larger versions use multi-agent RL (e.g. MAPPO) with several dogs.",
      ],
      code: `import numpy as np
rng = np.random.default_rng(0)
def herd(g, n=12, T=400):
    S = rng.normal([0, 0], 15, (n, 2)); V = np.zeros((n, 2)); dog = np.array([-60.0, 0]); gate = np.array([100.0, 0])
    W1, W2 = g[:50].reshape(10, 5), g[50:72].reshape(2, 11)
    for t in range(T):
        c = S.mean(0); d = S - c
        away = S - dog; dist = np.linalg.norm(away, axis=1, keepdims=True) + 1e-6
        V = 0.9 * V + 0.0035 * (c - S) + 0.04 * (V.mean(0) - V) + (dist < 95) * away / dist * (95 - dist) / 95 * 0.2
        V *= np.minimum(1, 2.1 / (np.linalg.norm(V, axis=1, keepdims=True) + 1e-6)); S += V
        u = (gate - c) / (np.linalg.norm(gate - c) + 1e-6); R = np.array([u, [-u[1], u[0]]])   # task frame
        x = np.r_[1, R @ (c - dog) / 100, R @ (S[np.argmax((d**2).sum(1))] - dog) / 100]
        dog += 3 * R.T @ np.tanh(W2 @ np.r_[1, np.tanh(W1 @ x)])
    return 100 * np.mean(S[:, 0] > 95) + 40 * (1 - np.linalg.norm(S - gate, axis=1).mean() / 100)
pop = rng.normal(0, 0.6, (30, 72))
for gen in range(30):
    f = np.array([herd(g) for g in pop]); o = np.argsort(-f)
    par = pop[o[:8]][rng.integers(0, 8, 28)]
    pop = np.vstack([pop[o[:2]], par + (rng.random(par.shape) < 0.3) * rng.normal(0, 0.3, par.shape) * rng.uniform(0.25, 2, (28, 1))])
print("best fitness:", f.max())`,
      read: [
        ["Boids (Wikipedia)", "https://en.wikipedia.org/wiki/Boids"],
        ["Neuroevolution (Wikipedia)", "https://en.wikipedia.org/wiki/Neuroevolution"],
      ],
    },
  },

  "game-traffic": {
    mid: "Robo is a <b>tabular Q-learning</b> agent. The <b>state</b> is the binned queue on the green road, the queue on the red road and how long the light has been green; the <b>actions</b> are keep or switch; the <b>reward</b> each second is minus the number of cars waiting. It learns <code>Q(s, a)</code>, the expected future reward of each action, and picks the best one, exploring with <b>ε-greedy</b>. It is compared with a fixed-time timer on identical traffic.",
    pro: {
      math: "<p>State: (green queue bin, red queue bin, green-time bin) with bins {0, 1–2, 3–4, 5–7, 8–11, 12+}² × {4–6, 7–10, 11–17, 18+} s = 144 states, plus 8 ambulance states; relative to the current phase, so N–S and E–W share one table. Actions {keep, switch} every tick after a 4 s minimum green; forced switch at 60 s. Reward <code>r = −(cars waiting) − 25·(ambulances waiting)</code>. Arrivals are Poisson with rate λ per approach.</p><p><b>Semi-Markov</b> Q-learning, since a switch lasts the whole yellow (k ticks): <code>Q(s,a) ← Q(s,a) + α<sub>n</sub>[Σ<sub>i&lt;k</sub> γ<sup>i</sup>r<sub>i</sub> + γ<sup>k</sup> max<sub>a'</sub> Q(s',a') − Q(s,a)]</code>, with α<sub>n</sub> = max(α, 1/n(s,a)), α = 0.1, γ = 0.9. Exploration <code>ε<sub>s</sub> = ε·100/(100 + n(s))</code>, ε = 0.05. Q starts at 0, which is optimistic because all rewards are negative.</p>",
      notes: [
        "Sample efficiency: with only 152 states the table fills in a few 600-tick rounds; Robo first beats the timer in round 3–6 and settles near 6.7 s vs 8.0 s average delay.",
        "Optimistic initialisation (Q = 0 with negative rewards) gives free exploration of untried actions.",
        "The semi-Markov discount γ<sup>k</sup> is what makes a long yellow correctly expensive; with 5 s yellows Robo nearly halves its switches.",
        "Tabular methods break when the state is too big to list; deep RL controllers replace the table with a network and coordinate many junctions. Deployed adaptive systems include SCOOT and SCATS.",
      ],
      code: `import numpy as np
rng = np.random.default_rng(0)
B = lambda q: int(np.digitize(q, [1, 3, 5, 8, 12]))   # queue bins
Q, N = np.zeros((6, 6, 2)), np.zeros((6, 6, 2))
alpha, gamma, eps, q, green, total = 0.1, 0.9, 0.05, np.zeros(2), 0, 0
for t in range(20000):
    s = (B(q[green]), B(q[1 - green]))
    a = int(rng.integers(2)) if rng.random() < eps else int(np.argmax(Q[s]))
    k = 3 if a else 1                                   # switching costs 2 yellow ticks
    if a: green = 1 - green
    R = 0.0
    for i in range(k):
        q += rng.poisson(0.3, 2)                        # Poisson arrivals
        if i == k - 1: q[green] = max(0, q[green] - 1) # one car leaves per green tick
        R += gamma**i * -q.sum()
    s2 = (B(q[green]), B(q[1 - green])); N[s][a] += 1
    Q[s][a] += max(alpha, 1 / N[s][a]) * (R + gamma**k * Q[s2].max() - Q[s][a])
    total += q.sum()
print("mean queue:", total / 20000)`,
      read: [
        ["Sutton & Barto, Reinforcement Learning: An Introduction, 2nd ed. (2018)", "http://incompleteideas.net/book/the-book-2nd.html"],
        ["Q-learning (Wikipedia)", "https://en.wikipedia.org/wiki/Q-learning"],
      ],
    },
  },

  "game-glider": {
    mid: "Here there is no neural network: a <b>real-valued genetic algorithm</b> optimises five <b>design parameters</b> (wing size, elevator tilt, nose ballast, launch angle, launch speed) against a <b>black-box</b> flight simulator. <b>Fitness</b> = distance flown. Tilt and nose weight interact (they set the plane's trim), which is why tuning one slider at a time is hard and a population search works well.",
    pro: {
      math: "<p>Genome x ∈ [0, 1]<sup>5</sup>, decoded linearly to wing scale 0.6–2.0, elevator −2° to 12°, ballast 0–4 clips, launch angle −10° to 45°, speed 4–16 m/s. Aerodynamics: <code>L = ½ρv²S·C<sub>L</sub>(α)</code>, C<sub>L</sub> = 5α in attached flow; <code>D = ½ρv²(S(C<sub>D0</sub> + kC<sub>L</sub>²) + body)</code>; above ~14° a logistic blend switches to flat-plate stall (C<sub>L</sub> ≈ 0.9 sin 2α, C<sub>D</sub> ≈ 1.6 sin²α). Pitch: <code>C<sub>m</sub> = C<sub>m0</sub>(tilt) − h·C<sub>Lα</sub> sin α</code>, static margin h rising with ballast; trim α ≈ C<sub>m0</sub>/(h·C<sub>Lα</sub>). Semi-implicit Euler at 240 Hz.</p><p>GA: population 40, tournament selection (k = 3), BLX-α crossover (α = 0.15) with probability 0.7, per-gene Gaussian mutation with probability 0.4, elitism 2. Pad mode fitness: <code>100 − 2.5|miss| − 6·max(0, v<sub>impact</sub> − 3)</code>.</p>",
      notes: [
        "Honest baseline: with only 5 genes, pure random search over the same 1,200 throws finds a single plane about as good (59–66 m vs 60–65 m). The GA's edge is that the whole population moves to good designs, and it scales better with more genes.",
        "The landscape has a thin ridge of nearly neutrally-stable designs; evolution sometimes finds it, random search rarely does.",
        "Headwind shifts the optimum toward smaller wings and higher wing loading, as glider pilots do with water ballast.",
        "For low-dimensional continuous black-box problems, CMA-ES or Bayesian optimisation are usually more sample-efficient than a plain GA.",
      ],
      code: `import numpy as np
rng = np.random.default_rng(0)
def fly(x):                                         # toy black box: distance from 5 design genes in [0, 1]
    wing, tilt, nose, ang, spd = x
    trim = (tilt - 0.3) / (0.2 + nose)               # tilt and ballast must balance
    glide = 12 * wing / (1 + 3 * (trim - 0.25) ** 2 + 0.5 * wing**2)
    launch = (4 + 12 * spd) ** 2 * np.sin(2 * np.radians(-10 + 55 * ang)) / 9.8 / 4
    return max(0.0, glide * (nose > 0.1) + launch)
pop = rng.random((40, 5))
for gen in range(30):
    f = np.array([fly(x) for x in pop])
    def pick():                                      # tournament, k = 3
        i = rng.integers(0, 40, 3); return pop[i[np.argmax(f[i])]]
    kids = [pop[i].copy() for i in np.argsort(-f)[:2]]   # elitism 2
    while len(kids) < 40:
        a, b = pick(), pick(); lo, hi = np.minimum(a, b), np.maximum(a, b); d = hi - lo
        c = rng.uniform(lo - 0.15 * d, hi + 0.15 * d) if rng.random() < 0.7 else a.copy()   # BLX-alpha
        kids.append(np.clip(c + (rng.random(5) < 0.4) * rng.normal(0, 0.05, 5), 0, 1))
    pop = np.array(kids)
print("best distance:", f.max())`,
      read: [
        ["Genetic algorithm (Wikipedia)", "https://en.wikipedia.org/wiki/Genetic_algorithm"],
        ["Lift (force) (Wikipedia)", "https://en.wikipedia.org/wiki/Lift_(force)"],
      ],
    },
  },

  "game-fish": {
    mid: "Each fish has a small <b>neural network</b> [25 → 8 → 2] fed by six <b>sensor wedges</b> that report the nearest plankton, shark, wall and other fish in each direction, plus its energy. It outputs turn rate and thrust. A <b>genetic algorithm</b> evolves 40 fish with <b>fitness</b> = survival time + snacks + a bonus for being alive at the end. Schooling is never programmed: it <b>emerges</b>, because a shark gets confused by crowds.",
    pro: {
      math: "<p>Inputs (25): for 6 wedges of 64° (centred at 0°, ±55°, ±115°, 180°) × 4 classes (plankton, shark, wall, fish), <code>1 − d/R</code> for the nearest object (0 if beyond R = 130 px; 45 px in murky water), plus energy mapped to [−1, 1]. Outputs: turn (up to 0.14 rad/step) and thrust ∈ [0, 1] → target speed 0.35–2.1 px/step with lag. 226 weights. Energy drains by <code>0.0009 + 0.0008·thrust²</code> per step; each plankton adds 0.3.</p><p>Predator: pursuit of the nearest fish, bite success <code>1/(1 + 0.3k)</code> when k other fish are within 30 px (confusion effect). Fitness <code>F = t/T + 0.02·snacks + 0.5·[alive at T]</code>, T = 1200. GA: top 10% elites, top-25% rank-biased parents, 30% uniform crossover, mutation on 25% of genes with step 0.25–2× the slider value; seeded RNG.</p>",
      notes: [
        "All 40 fish share one tank, so fitness is frequency-dependent and noisy (±5 points per generation): a co-evolutionary setting, not a fixed objective.",
        "Measured: survival 67–69% → 79–85% after 25 generations, and the average number of neighbours within 40 px roughly doubles (1.1 → 2.1): emergent schooling from individual selection.",
        "The energy cost on thrust² makes constant fleeing expensive, so brains must balance foraging and safety.",
        "Related work: evolved predator–prey swarms (Olson et al., 2013), boids as the hand-written alternative, and NEAT, which also evolves network structure.",
      ],
      code: `import numpy as np
rng = np.random.default_rng(0); NF, T = 20, 300
def generation(pop):                                # all fish share one tank: fitness depends on the others
    P = rng.uniform(0, 100, (NF, 2)); alive = np.ones(NF, bool); t_alive = np.zeros(NF); shark = np.array([50.0, -20])
    for t in range(T):
        d = shark - P; dist = np.linalg.norm(d, axis=1)
        for i in np.where(alive)[0]:
            h = np.tanh(pop[i, :24].reshape(8, 3) @ np.r_[1, d[i] / (dist[i] + 1)])
            P[i] += 1.5 * np.tanh(pop[i, 24:40].reshape(2, 8) @ h)
        P = P.clip(0, 100); tgt = np.where(alive)[0][np.argmin(np.where(alive, dist, 1e9)[alive])]
        shark += 1.6 * (P[tgt] - shark) / (np.linalg.norm(P[tgt] - shark) + 1e-6)
        k = (np.linalg.norm(P[alive] - P[tgt], axis=1) < 30).sum() - 1
        if np.linalg.norm(P[tgt] - shark) < 2 and rng.random() < 1 / (1 + 0.3 * k): alive[tgt] = False   # confusion
        t_alive += alive
    return t_alive / T + 0.5 * alive
pop = rng.normal(0, 0.6, (NF, 40))
for gen in range(20):
    f = generation(pop); o = np.argsort(-f); par = pop[o[:5]][rng.integers(0, 5, NF - 2)]
    pop = np.vstack([pop[o[:2]], par + (rng.random(par.shape) < 0.25) * rng.normal(0, 0.3, par.shape)])
print("mean survival fraction:", f.mean())`,
      read: [
        ["Boids (Wikipedia)", "https://en.wikipedia.org/wiki/Boids"],
        ["Neuroevolution of augmenting topologies (Wikipedia)", "https://en.wikipedia.org/wiki/Neuroevolution_of_augmenting_topologies"],
      ],
    },
  },

  "game-hide": {
    mid: "The seeker is a small <b>Bayesian predictor</b> over 10 hiding spots. Clue 1 counts where you hid (a <b>Dirichlet prior</b> plus counts); clue 2 is a <b>Markov model</b> of where you go after each spot. Counts <b>fade</b> with memory γ = 0.85, the clues are mixed by how well they predicted, and the seeker checks spots in order of probability plus a small <b>curiosity bonus</b> for rarely used ones. If you hide uniformly at random, it needs 5.5 checks on average whatever it does.",
    pro: {
      math: "<p>Clue 1 (marginal): posterior mean of a Dirichlet–multinomial, <code>p<sub>i</sub> = (c<sub>i</sub> + α) / (Σc + 10α)</code>, α = 0.5. Before each update all counts are multiplied by γ (default 0.85, window ≈ 1/(1 − γ) ≈ 7 rounds). Clue 2 (order-1 Markov): one Dirichlet-smoothed row P(next | last) per spot, with the same forgetting on the updated row.</p><p>Mixing (Bayesian model averaging with forgetting): <code>w<sub>k</sub> ← w<sub>k</sub><sup>0.85</sup> · P<sub>k</sub>(observed)</code>, renormalised with a floor of 0.03; belief <code>p = Σ<sub>k</sub> w<sub>k</sub> p<sub>k</sub></code>. Search order: sort spots by <code>p<sub>i</sub> + β/(1 + c<sub>i</sub>)</code>, curiosity β = 0.05. With β = 0, checking in decreasing p minimises expected checks <code>Σ<sub>i</sub> rank(i)·p<sub>i</sub></code>.</p>",
      notes: [
        "Uniform hiding is the hider's minimax (Nash) strategy: every search order then costs (1 + … + 10)/10 = 5.5 checks.",
        "Measured: about 2.1 checks against a shed lover, 1.5 against 'round the garden' (where the Markov clue wins), and 5.5 against a dice roller.",
        "Lower γ adapts faster to a changed habit (≈2.7 rounds at γ = 0.6 vs 4.5 at 0.85) but gives noisier estimates: the usual bias–variance trade-off of forgetting.",
        "The exponent 0.85 on old weights is a forgetting prior on which model is right, akin to fixed-share or dynamic model averaging used in forecasting.",
      ],
      code: `import numpy as np
rng = np.random.default_rng(0)
K, a0, gam, beta = 10, 0.5, 0.85, 0.05
c1, c2, w, last, checks = np.zeros(K), np.zeros((K, K)), np.array([0.5, 0.5]), 0, []
for t in range(300):
    p1 = (c1 + a0) / (c1.sum() + K * a0)
    p2 = (c2[last] + a0) / (c2[last].sum() + K * a0)
    p = w[0] * p1 + w[1] * p2
    order = np.argsort(-(p + beta / (1 + c1)))      # search order with curiosity bonus
    spot = (last + 3) % K if rng.random() < 0.8 else int(rng.integers(K))   # 'round the garden' hider
    checks.append(int(np.where(order == spot)[0][0]) + 1)
    w = w**0.85 * np.array([p1[spot], p2[spot]]); w /= w.sum(); w = np.maximum(w, 0.03); w /= w.sum()
    c1 *= gam; c1[spot] += 1
    c2[last] *= gam; c2[last, spot] += 1
    last = spot
print("mean checks, last 100 rounds:", np.mean(checks[-100:]))`,
      read: [
        ["Dirichlet-multinomial distribution (Wikipedia)", "https://en.wikipedia.org/wiki/Dirichlet-multinomial_distribution"],
        ["Ensemble learning: Bayesian model averaging (Wikipedia)", "https://en.wikipedia.org/wiki/Ensemble_learning"],
      ],
    },
  },

  "game-bees": {
    mid: "Each flower is an <b>arm</b> of a <b>multi-armed bandit</b>: pulling it gives a random reward with an unknown mean. The bees must balance <b>exploration</b> (try flowers to learn) and <b>exploitation</b> (visit the best known one). The demo compares random, <b>ε-greedy</b>, <b>UCB1</b> and <b>Thompson sampling</b> by <b>regret</b>: <code>R(T) = Σ<sub>t</sub> (μ* − μ<sub>a<sub>t</sub></sub>)</code>, the nectar lost versus always picking the best flower.",
    pro: {
      math: "<p>Arms have Bernoulli(p) rewards; the jackpot flower pays 4 drops with probability 0.15. Charts plot expected regret <code>R(T) = Σ<sub>t</sub>(μ* − μ<sub>a<sub>t</sub></sub>)</code>. ε-greedy (ε = 0.1): explore uniformly with probability ε, else argmax of x̄<sub>i</sub>; linear regret ≈ ε·mean gap per step. UCB1: <code>a<sub>t</sub> = argmax<sub>i</sub> x̄<sub>i</sub> + c·b<sub>i</sub>√(2 ln N / n<sub>i</sub>)</code>, c = 0.5, b<sub>i</sub> = payout size, untried arms first. Thompson: Beta(1, 1) priors, draw <code>θ<sub>i</sub> ~ Beta(1 + s<sub>i</sub>, 1 + f<sub>i</sub>)</code>, pick argmax θ<sub>i</sub>b<sub>i</sub>; a payout r ∈ [0, b] counts as a success of weight r/b (Agrawal–Goyal Bernoulli trick).</p><p>Non-stationarity: every 300 visits the arm means are swapped. 'Forget slowly' discounts all counts by γ = 0.99 per step (discounted UCB / discounted Thompson), an effective memory of ≈ 1/(1 − γ) = 100 visits. Lai–Robbins: no strategy beats order log T regret on stationary bandits; UCB1 and Thompson achieve it.</p>",
      notes: [
        "A lucky early jackpot can fool greedy estimates; UCB and Thompson keep sampling uncertain arms, so they recover.",
        "New flower: UCB tries it at once (n = 0 gives an infinite bonus), Thompson's flat prior often samples it high, ε-greedy only finds it through random steps.",
        "With drift, undiscounted UCB and Thompson become overconfident in the old best arm; discounting or a sliding window restores adaptivity at the cost of higher variance.",
        "Bandits run real A/B tests, ad and recommendation selection, and adaptive clinical trials; contextual bandits (e.g. LinUCB) add features of the user or situation.",
      ],
      code: `import numpy as np
rng = np.random.default_rng(0)
MU = np.array([0.25, 0.45, 0.7, 0.35, 0.55, 0.15]); K, T, gam = len(MU), 3000, 0.99
def run(policy):
    mu, s, f, regret = MU.copy(), np.zeros(K), np.zeros(K), 0.0
    for t in range(T):
        if t and t % 300 == 0: mu[:] = np.roll(mu, 1)   # time of day: the best flower changes
        n = s + f
        if policy == "eps": a = rng.integers(K) if rng.random() < 0.1 else np.argmax(s / np.maximum(n, 1e-9))
        elif policy == "ucb": a = np.argmax(np.where(n < 1e-9, np.inf, s / np.maximum(n, 1e-9) + 0.5 * np.sqrt(2 * np.log(n.sum() + 1) / np.maximum(n, 1e-9))))
        else: a = np.argmax(rng.beta(1 + s, 1 + f))   # Thompson sampling
        r = rng.random() < mu[a]
        s *= gam; f *= gam; s[a] += r; f[a] += 1 - r  # discounted counts ('forget slowly')
        regret += mu.max() - mu[a]
    return regret
for p in ["eps", "ucb", "ts"]:
    print(p, round(run(p), 1))`,
      read: [
        ["Multi-armed bandit (Wikipedia)", "https://en.wikipedia.org/wiki/Multi-armed_bandit"],
        ["Russo et al., A Tutorial on Thompson Sampling (2017)", "https://arxiv.org/abs/1707.02038"],
        ["Sutton & Barto, Reinforcement Learning: An Introduction, 2nd ed., ch. 2 (2018)", "http://incompleteideas.net/book/the-book-2nd.html"],
      ],
    },
  },
});
