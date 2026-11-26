// Level content for chapter "robotics": intermediate (mid) and advanced (pro) explanations.
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "@robotics": {
    mid: "<p>A robot runs a loop of <b>sense → estimate → plan → act</b>. This chapter covers the classical, mostly non-learned tools for each step: <b>PID feedback control</b> to act, <b>inverse kinematics</b> to turn a target position into joint angles, the <b>Kalman filter</b> to estimate state from noisy sensors, and <b>motion planning</b> (RRT and A*) to find a collision-free path.</p>",
    pro: "<p>Formally, a robot is a dynamical system <code>ẋ = f(x, u) + w</code> observed through <code>z = h(x) + v</code>. Control chooses u from the error (PID is the workhorse; LQR and MPC optimise a cost), kinematics maps joint space to task space (<code>p = FK(θ)</code>, inverted analytically or via the Jacobian), state estimation computes the Bayesian belief <code>p(x<sub>t</sub> | z<sub>1:t</sub>)</code> (exact and Gaussian for the linear Kalman filter; EKF, UKF and particle filters otherwise), and planning searches configuration space with graph search or sampling. Learning enters at the edges: system identification, learned perception, and reinforcement or imitation learning for policies that replace hand-designed pieces.</p>",
  },
  "robo-pid": {
    mid: "A <b>PID controller</b> computes its push from the <b>error</b> <code>e = setpoint − y</code>: a <b>proportional</b> term for the error now, an <b>integral</b> term for accumulated error (which removes steady offsets such as a constant wind), and a <b>derivative</b> term that damps motion. The demo's law is <code>u = Kp·e + Ki·∫e dt − Kd·ẏ</code>, with D acting on measured velocity to avoid a kick when the target jumps. It is not learned: tuning Kp, Ki and Kd trades speed, <b>overshoot</b> and <b>settling time</b>.",
    pro: {
      math: "<p>Plant: <code>m ÿ = u − c ẏ + d(t)</code>, with m = 1, drag c = 0.4, thrust clamped to ±30 and a wind <code>d = −6</code> after 6 s, simulated with 10 ms Euler steps. Control: <code>u = K<sub>p</sub>e + K<sub>i</sub>∫e dt − K<sub>d</sub>ẏ</code>, integral clamped (anti-windup).</p><p>With P and D only, the closed loop is a spring–damper <code>ÿ + (c + K<sub>d</sub>)ẏ + K<sub>p</sub>y = K<sub>p</sub>r + d</code>: natural frequency <code>ω<sub>n</sub> = √K<sub>p</sub></code>, damping ratio <code>ζ = (c + K<sub>d</sub>)/(2√K<sub>p</sub>)</code>. ζ ≈ 1 gives little overshoot; ζ &lt; 1 rings. A constant disturbance leaves steady-state error <code>e<sub>ss</sub> = −d/K<sub>p</sub></code>; adding <code>K<sub>i</sub> &gt; 0</code> drives it to zero.</p>",
      notes: [
        "O(1) work per control step, so PID runs at kHz rates on tiny microcontrollers.",
        "<b>Integrator windup</b>: when the actuator saturates, the integral keeps growing and causes large overshoot later; clamp it or back-calculate.",
        "The derivative amplifies sensor noise; real loops low-pass filter it or, as here, use a measured velocity.",
        "Tuning: Ziegler–Nichols, relay auto-tuning, or model-based pole placement; drones cascade PIDs (angle rate inside angle inside position).",
        "When constraints and multi-variable coupling matter, <b>model predictive control</b> or LQR replace hand-tuned PID.",
      ],
      code: `import numpy as np

m, c, dt, umax = 1.0, 0.4, 0.01, 30.0

def simulate(Kp, Ki, Kd, target=1.0, T=12.0):
    y = v = integ = 0.0
    ys = []
    for k in range(int(T / dt)):
        e = target - y
        integ = np.clip(integ + e * dt, -5, 5)                    # anti-windup clamp
        u = np.clip(Kp * e + Ki * integ - Kd * v, -umax, umax)     # D on measured velocity
        d = -6.0 if k * dt >= 6 else 0.0                           # wind gust after 6 s
        v += dt * (u - c * v + d) / m
        y += dt * v
        ys.append(y)
    pre = np.array(ys[: int(6 / dt)])
    return 100 * max(0.0, pre.max() - target) / target, ys[-1]

for gains in [(20, 0, 2), (20, 0, 8), (20, 10, 8)]:
    overshoot, final = simulate(*gains)
    print(gains, f"overshoot {overshoot:4.1f}%   y at 12 s {final:.3f}")`,
      read: [
        ["PID controller (Wikipedia)", "https://en.wikipedia.org/wiki/PID_controller"],
        ["Åström and Murray, Feedback Systems (free online edition)", "https://fbswiki.org/"],
      ],
    },
  },
  "robo-arm": {
    mid: "<b>Forward kinematics</b> maps joint angles to the hand's position; <b>inverse kinematics (IK)</b> goes the other way. For a 2-link planar arm the <b>law of cosines</b> gives the elbow angle in closed form, <code>cos θ2 = (x² + y² − l1² − l2²)/(2 l1 l2)</code>, with two solutions (<b>elbow up</b> and <b>elbow down</b>), then the shoulder angle follows from two atan2 terms. Targets outside the reachable ring (the <b>workspace</b>) have no solution; joint limits pick between the two.",
    pro: {
      math: "<p>Links <code>l<sub>1</sub> = 100</code>, <code>l<sub>2</sub> = 70</code>. Forward kinematics: <code>x = l<sub>1</sub>cos θ<sub>1</sub> + l<sub>2</sub>cos(θ<sub>1</sub> + θ<sub>2</sub>)</code>, <code>y = l<sub>1</sub>sin θ<sub>1</sub> + l<sub>2</sub>sin(θ<sub>1</sub> + θ<sub>2</sub>)</code>.</p><p>Inverse: <code>cos θ<sub>2</sub> = (x² + y² − l<sub>1</sub>² − l<sub>2</sub>²)/(2l<sub>1</sub>l<sub>2</sub>)</code>, <code>θ<sub>2</sub> = ±arccos(·)</code>; <code>θ<sub>1</sub> = atan2(y, x) − atan2(l<sub>2</sub>sin θ<sub>2</sub>, l<sub>1</sub> + l<sub>2</sub>cos θ<sub>2</sub>)</code>. Reachable iff <code>|l<sub>1</sub> − l<sub>2</sub>| ≤ √(x² + y²) ≤ l<sub>1</sub> + l<sub>2</sub></code> (an annulus). On its boundary the two solutions merge and the Jacobian <code>J = ∂(x, y)/∂(θ<sub>1</sub>, θ<sub>2</sub>)</code>, with <code>det J = l<sub>1</sub>l<sub>2</sub>sin θ<sub>2</sub></code>, becomes singular.</p>",
      notes: [
        "Analytic IK is O(1); numerical IK iterates <code>Δθ = J<sup>+</sup>Δp</code> (pseudo-inverse) or damped least squares, O(n³) per step for n joints.",
        "Near singularities (arm fully stretched or folded) small hand motions need huge joint speeds; damped least squares keeps steps bounded.",
        "6-DoF industrial arms with a spherical wrist still have closed-form IK (up to 8 solutions); redundant arms (7+ joints) have infinitely many and optimise a secondary goal.",
        "Libraries: IKFast for analytic solvers, KDL / TRAC-IK and MoveIt for numerical IK in ROS.",
      ],
      code: `import numpy as np

l1, l2 = 100.0, 70.0

def ik(x, y, elbow=+1):
    c2 = (x * x + y * y - l1**2 - l2**2) / (2 * l1 * l2)
    if abs(c2) > 1:
        return None                                  # outside the reachable annulus
    t2 = elbow * np.arccos(c2)
    t1 = np.arctan2(y, x) - np.arctan2(l2 * np.sin(t2), l1 + l2 * np.cos(t2))
    return t1, t2

def fk(t1, t2):
    return l1 * np.cos(t1) + l2 * np.cos(t1 + t2), l1 * np.sin(t1) + l2 * np.sin(t1 + t2)

for elbow in (+1, -1):
    t1, t2 = ik(120, 60, elbow)
    print("angles", np.degrees([t1, t2]).round(1), "-> hand", np.round(fk(t1, t2), 3))
print("unreachable:", ik(200, 0))`,
      read: [
        ["Inverse kinematics (Wikipedia)", "https://en.wikipedia.org/wiki/Inverse_kinematics"],
        ["Lynch and Park, Modern Robotics (book and videos)", "http://hades.mech.northwestern.edu/index.php/Modern_Robotics"],
      ],
    },
  },
  "robo-sense": {
    mid: "A <b>Kalman filter</b> estimates a hidden state (here position and velocity) from noisy measurements in two steps: <b>predict</b> with a motion model and grow the uncertainty, then <b>update</b> by blending prediction and measurement with the <b>Kalman gain</b>, which weighs each by its uncertainty. The demo uses a <b>constant-velocity model</b> per axis; <b>R</b> is the sensor noise variance and <b>Q</b> the process noise. Too small Q makes the filter lag; too large makes it follow the noise.",
    pro: {
      math: "<p>State <code>x = [p, v]<sup>T</sup></code>, <code>F = [[1, Δt], [0, 1]]</code>, <code>H = [1, 0]</code>. Predict: <code>x ← Fx</code>, <code>P ← FPF<sup>T</sup> + Q</code>. Update with measurement z: <code>K = PH<sup>T</sup>(HPH<sup>T</sup> + R)<sup>−1</sup></code>, <code>x ← x + K(z − Hx)</code>, <code>P ← (I − KH)P</code>.</p><p>P is the state covariance, R the measurement noise variance, and for a random-acceleration model with spectral density q, <code>Q = q[[Δt⁴/4, Δt³/2], [Δt³/2, Δt²]]</code>. For linear-Gaussian systems this is the exact Bayesian posterior and the minimum-MSE estimator. The demo's ring is a 2σ ellipse from the position variances of the two independent axis filters.</p>",
      notes: [
        "Cost O(n³) per step for n state dimensions (matrix inverse), trivial for n = 2; the information-filter and square-root forms are used for stability or large n.",
        "Optimality needs a correct linear model and Gaussian, white noise; real robots swerve, so the demo filter is useful but not optimal.",
        "Dead reckoning integrates biased velocity, so its error grows without bound; any absolute fix (GPS, landmark) keeps it bounded.",
        "Non-linear motion or sensors: <b>EKF</b> (linearise with Jacobians), <b>UKF</b> (sigma points) or particle filters; SLAM extends the state with a map.",
        "Tune R from sensor specs and Q by checking that innovations <code>z − Hx</code> look white with the predicted variance.",
      ],
      code: `import numpy as np

rng = np.random.default_rng(0)
dt, sigma_z, q = 0.1, 2.0, 0.5
F = np.array([[1, dt], [0, 1]]); H = np.array([[1.0, 0.0]])
G = np.array([dt**2 / 2, dt])
Q = q * np.outer(G, G)                               # random-acceleration model
R = np.array([[sigma_z**2]])
x_true, x, P = np.array([0.0, 1.0]), np.zeros(2), np.eye(2) * 10
err_raw, err_kf = [], []
for k in range(300):
    x_true = F @ x_true + G * rng.normal(0, np.sqrt(q))
    z = H @ x_true + rng.normal(0, sigma_z, 1)
    x, P = F @ x, F @ P @ F.T + Q                    # predict
    K = P @ H.T @ np.linalg.inv(H @ P @ H.T + R)     # Kalman gain
    x, P = x + K @ (z - H @ x), (np.eye(2) - K @ H) @ P   # update
    err_raw.append(abs(z[0] - x_true[0])); err_kf.append(abs(x[0] - x_true[0]))
print(f"mean error: raw sensor {np.mean(err_raw):.2f}, Kalman {np.mean(err_kf):.2f}")`,
      read: [
        ["Kalman filter (Wikipedia)", "https://en.wikipedia.org/wiki/Kalman_filter"],
        ["Roger Labbe, Kalman and Bayesian Filters in Python", "https://github.com/rlabbe/Kalman-and-Bayesian-Filters-in-Python"],
      ],
    },
  },
  "robo-plan": {
    mid: "<b>RRT</b> (Rapidly-exploring Random Tree) grows a tree from the start: sample a random point (sometimes the goal), extend the <b>nearest</b> node a short step towards it, and keep the step if it is <b>collision-free</b>. It is <b>probabilistically complete</b> but not optimal, so the path is then shortcut-smoothed. <b>A*</b> instead expands grid cells in order of <code>f = g + h</code> (cost so far plus a heuristic estimate to go) and is optimal on the grid.",
    pro: {
      math: "<p><b>RRT</b>: sample <code>x<sub>rand</sub></code> (the goal with probability 0.08), find <code>x<sub>near</sub> = argmin<sub>v∈T</sub> ‖v − x<sub>rand</sub>‖</code>, set <code>x<sub>new</sub> = x<sub>near</sub> + min(1, η/‖x<sub>rand</sub> − x<sub>near</sub>‖)(x<sub>rand</sub> − x<sub>near</sub>)</code> with step η = 14, and add it if the segment is collision-free (checked every 2 units on a 10-unit occupancy grid).</p><p><b>A*</b> pops the node minimising <code>f(n) = g(n) + h(n)</code>. With an <b>admissible</b> heuristic (never overestimates) it returns an optimal path; the demo uses 8-connected moves and the octile distance <code>h = max(Δx, Δy) + (√2 − 1)·min(Δx, Δy)</code>, with no corner cutting.</p>",
      notes: [
        "A* on a grid is O(|V| log |V|) with a binary heap, but |V| grows exponentially with dimension: a 7-joint arm at 100 cells per joint has 10<sup>14</sup> cells.",
        "RRT's cost is dominated by nearest-neighbour queries (use a k-d tree) and collision checks; it scales to high-dimensional configuration spaces.",
        "<b>RRT*</b> rewires the tree and is asymptotically optimal; PRM builds a reusable roadmap; RRT-Connect grows trees from both ends.",
        "Grid A* forces 45° turns, so a smoothed RRT path can be shorter in continuous space; Theta* and any-angle planners fix that.",
        "In practice: OMPL and MoveIt for arms, hybrid A* and lattice planners for cars.",
      ],
      code: `import numpy as np

rng = np.random.default_rng(1)
walls = [(30, 0, 40, 70), (60, 30, 70, 100)]       # rectangles (x0, y0, x1, y1) in a 100x100 room
free = lambda p: all(not (x0 <= p[0] <= x1 and y0 <= p[1] <= y1) for x0, y0, x1, y1 in walls)
clear = lambda a, b: all(free(a + (b - a) * t) for t in np.linspace(0, 1, int(np.linalg.norm(b - a) / 2) + 2))
start, goal, eta = np.array([10.0, 10.0]), np.array([90.0, 90.0]), 14.0
nodes, parent = [start], [None]
for it in range(5000):
    target = goal if rng.random() < 0.08 else rng.random(2) * 100   # 8% goal bias
    i = int(np.argmin([np.linalg.norm(n - target) for n in nodes]))
    d = target - nodes[i]
    new = nodes[i] + d * min(1.0, eta / (np.linalg.norm(d) + 1e-9))
    if clear(nodes[i], new):
        nodes.append(new); parent.append(i)
        if np.linalg.norm(new - goal) < eta and clear(new, goal):
            break
path, k = [goal], len(nodes) - 1
while k is not None:
    path.append(nodes[k]); k = parent[k]
length = sum(np.linalg.norm(a - b) for a, b in zip(path, path[1:]))
print(f"{len(nodes)} tree nodes, {len(path)} waypoints, path length {length:.1f}")`,
      read: [
        ["Rapidly exploring random tree (Wikipedia)", "https://en.wikipedia.org/wiki/Rapidly_exploring_random_tree"],
        ["A* search algorithm (Wikipedia)", "https://en.wikipedia.org/wiki/A*_search_algorithm"],
        ["LaValle, Planning Algorithms (free online book)", "http://lavalle.pl/planning/"],
      ],
    },
  },
});
