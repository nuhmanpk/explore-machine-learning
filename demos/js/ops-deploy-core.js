// Model Factory core: an hour-by-hour simulation of the ML lifecycle (data -> train -> evaluate ->
// registry -> deploy -> monitor -> rollback) with random events and a score. Pure logic, runs in Node too.
(function (root) {
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const gaussFrom = (r) => () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const HOURS = 24, DAYS = 30, END = HOURS * DAYS, CYCLE = 4 * HOURS;
  const WINDOW = 24;                 // hours a new model is watched before it fully takes over
  const REQ = 2000;                  // requests per hour at normal load
  const FEEDBACK = 0.1;              // share of users who give a thumbs up / down
  const REAL = { err: 0.05, acc: 0.7, p95: 1000 }; // what really counts as an outage (fixed, not a setting)
  const ROLLBACK_HOURS = { bigbang: 6, canary: 1, shadow: 0, bluegreen: 0, restore: 6 };
  const STAGES = [["data", 20], ["train", 16], ["eval", 6]];
  const KIND_INFO = {
    good: "a genuinely better model",
    leaky: "data leakage: the answer sneaked into the training clues",
    skew: "training/serving skew: live features are computed differently from training",
    slow: "a latency regression: much slower to answer",
    meh: "overfit to the old test set: actually a bit worse",
  };
  const DEFAULT_POLICY = {
    strategy: "canary", canary: 0.1, gate: true, autoRollback: true, dataChecks: true,
    slo: { err: 0.03, p95: 800, acc: 0.75 }, ask: false, human: false, reaction: 8,
  };
  const PRESETS = {
    yolo: { strategy: "bigbang", canary: 0.1, gate: false, autoRollback: false, dataChecks: false, slo: { err: 0.03, p95: 800, acc: 0.75 }, human: true, reaction: 8 },
    careful: { strategy: "canary", canary: 0.1, gate: true, autoRollback: true, dataChecks: true, slo: { err: 0.03, p95: 800, acc: 0.75 }, human: true, reaction: 8 },
  };

  function hex(r, n) { let s = ""; for (let i = 0; i < n; i++) s += "0123456789abcdef"[Math.floor(r() * 16)]; return s; }

  // ---------- models ----------
  function makeModel(sim, kind) {
    const r = sim.r, g = sim.g, cur = sim.prod ? sim.prod.acc : 0.82, curOff = sim.prod ? sim.prod.off : 0.82, n = sim.versions.length + 1;
    let acc, off, fresh, lat = 52 + 16 * r();
    if (kind === "good") { acc = Math.min(0.95, cur + 0.015 + 0.025 * r()); off = acc + 0.006 * g(); fresh = acc + 0.006 * g(); }
    else if (kind === "leaky") { acc = cur - 0.13 - 0.05 * r(); off = 0.962 + 0.025 * r(); fresh = acc + 0.006 * g(); }
    else if (kind === "skew") { acc = 0.6 + 0.04 * r(); off = Math.min(0.95, cur + 0.02 + 0.02 * r()); fresh = off - 0.004; }
    else if (kind === "slow") { acc = Math.min(0.95, cur + 0.015 + 0.015 * r()); off = acc + 0.005 * g(); fresh = acc + 0.005 * g(); lat = 250 + 40 * r(); }
    else { acc = cur - 0.03 - 0.02 * r(); off = Math.max(curOff + 0.005, acc + 0.04); fresh = acc + 0.005 * g(); }
    off = Math.max(off, kind === "good" ? curOff + 0.003 : off);
    const v = {
      id: n, name: "v" + n, kind, acc, off, fresh, lat, err: 0.004, hash: hex(r, 7),
      params: { lr: [0.03, 0.05, 0.1, 0.2][Math.floor(r() * 4)], depth: 3 + Math.floor(r() * 6), trees: 50 * (2 + Math.floor(r() * 8)) },
      status: "training", born: sim.t, tested: false, note: "",
    };
    sim.versions.push(v);
    return v;
  }

  function scheduleEvents(r) {
    const spikes = [], nulls = [];
    let t = Math.round((4 + 1.5 * r()) * HOURS);
    while (t < END) { spikes.push(t); t += Math.round((4 + 3 * r()) * HOURS); }
    t = Math.round((9 + 2 * r()) * HOURS);
    while (t < END) { nulls.push(t); t += Math.round((7 + 3 * r()) * HOURS); }
    return { spikes, nulls };
  }

  function createSim(seed, policy) {
    const r = rng(seed), g = gaussFrom(r);
    const sim = {
      seed, r, g, policy: mergePolicy(policy), t: 0, versions: [], prod: null, prevProd: null, deploy: null, restore: null,
      pipe: null, queue: null, pending: null, cycle: 0, nulls: 0, spike: 0, load: 1, sched: scheduleEvents(rng(seed + 99)),
      hist: [], days: [], dayHappy: 0, dayUp: 0, dayIncident: false, incidents: 0, inIncident: false, badTicks: 0,
      streak: 0, bestStreak: 0, humanBreach: 0, alertOn: false, log: [], _ev: [], over: false,
      stats: { gated: 0, caught: 0, rollbacks: 0, falseAlarms: 0, promoted: 0, shipped: 0, leakGated: 0, rescuedSkew: 0 },
    };
    const v1 = makeModel(sim, "good");
    Object.assign(v1, { acc: 0.82, off: 0.82, fresh: 0.82, lat: 60, status: "production", tested: true, note: "the first model" });
    sim.prod = v1;
    return sim;
  }
  function mergePolicy(p) {
    const out = Object.assign({}, DEFAULT_POLICY, p || {});
    out.slo = Object.assign({}, DEFAULT_POLICY.slo, (p && p.slo) || {});
    return out;
  }
  function say(sim, kind, msg, extra) { const e = Object.assign({ t: sim.t, kind, msg }, extra || {}); sim.log.push(e); sim._ev.push(e); return e; }

  // ---------- the training pipeline ----------
  function pickKind(sim) {
    const c = sim.cycle, r = sim.r();
    if (c === 0) return "good";
    if (c === 1) return r < 0.5 ? "skew" : "leaky";
    if (r < 0.35) return "good";
    if (r < 0.5) return "leaky";
    if (r < 0.7) return "skew";
    if (r < 0.85) return "slow";
    return "meh";
  }
  function stepPipeline(sim) {
    if (!sim.pipe && sim.t % CYCLE === 0 && sim.t + 48 <= END) {
      sim.pipe = { v: makeModel(sim, pickKind(sim)), stage: 0, left: STAGES[0][1], total: STAGES[0][1] };
      sim.cycle++;
      say(sim, "pipe", `The data team started collecting fresh data for <b>${sim.pipe.v.name}</b>.`);
    }
    const P = sim.pipe; if (!P) return;
    P.left--;
    if (P.left > 0) return;
    P.stage++;
    if (P.stage === 1) { P.v.status = "training"; }
    if (P.stage < STAGES.length) {
      const extra = P.stage === 2 && sim.policy.gate ? 6 : 0;
      P.left = P.total = STAGES[P.stage][1] + extra;
      if (P.stage === 2) say(sim, "pipe", `<b>${P.v.name}</b> finished training. Time for its tests.`);
      return;
    }
    evaluate(sim, P.v);
    sim.pipe = null;
  }
  // Offline evaluation. Everyone checks the old test set; the gate adds a fresh (later-in-time) test set and a speed test.
  function evaluate(sim, v) {
    const pol = sim.policy, prod = sim.prod;
    v.tested = true; v.gateUsed = !!pol.gate;
    v.speed = Math.round(v.lat * 2.3);
    if (v.off < prod.off) { v.status = "rejected"; v.note = "lost to the live model on the test set"; say(sim, "reject", `<b>${v.name}</b> scored lower than <b>${prod.name}</b> on the test. Binned.`, { v }); return; }
    if (pol.gate) {
      const reasons = [];
      if (v.fresh < prod.fresh - 0.003 || v.off - v.fresh > 0.08) reasons.push(v.off - v.fresh > 0.08 ? `old quiz ${pct(v.off)} but surprise quiz only ${pct(v.fresh)}: it was peeking (data leakage)` : `surprise quiz only ${pct(v.fresh)}, worse than ${prod.name}`);
      if (v.lat > prod.lat * 1.8) reasons.push(`stopwatch test: about ${v.speed} ms slow answers, far slower than ${prod.name}`);
      if (reasons.length) {
        v.status = "rejected"; v.note = "blocked by the eval gate"; sim.stats.gated++;
        if (v.kind === "leaky") sim.stats.leakGated++;
        say(sim, "gate", `Eval gate stopped <b>${v.name}</b>: ${reasons.join("; ")}.`, { v, gateKind: v.kind });
        return;
      }
    }
    v.status = "registered"; v.note = "waiting to ship";
    say(sim, "registry", `<b>${v.name}</b> passed its tests (test set ${pct(v.off)}${pol.gate ? `, surprise quiz ${pct(v.fresh)}` : ""}) and went on the shelf.`, { v });
    if (sim.queue && sim.queue !== v) { sim.queue.status = "skipped"; sim.queue.note = "a newer model replaced it"; }
    sim.queue = v;
  }
  function tryShip(sim) {
    if (!sim.queue || sim.deploy || sim.restore) return;
    if (sim.policy.ask) { if (sim.pending !== sim.queue) { sim.pending = sim.queue; say(sim, "pending", `<b>${sim.queue.name}</b> is ready to ship. How should it go out?`, { v: sim.queue }); } return; }
    ship(sim, sim.queue.id, sim.policy.strategy);
  }

  // ---------- deploying ----------
  function ship(sim, id, strategy) {
    const v = sim.versions.find((x) => x.id === id);
    if (!v || sim.deploy || sim.restore || v.status !== "registered") return false;
    strategy = strategy || sim.policy.strategy;
    const share = strategy === "canary" ? clamp(sim.policy.canary, 0.01, 0.5) : strategy === "shadow" ? 0 : 1;
    sim.deploy = { v, strategy, share, age: 0, breach: 0, rb: -1, auto: false, harm: 0 };
    sim.queue = null; sim.pending = null; sim.stats.shipped++;
    v.status = strategy === "shadow" ? "shadow" : strategy === "canary" ? "canary" : "live";
    v.note = { bigbang: "big-bang: everyone at once", canary: `canary: ${Math.round(share * 100)}% of users`, shadow: "shadow: sees real traffic, answers hidden", bluegreen: "blue/green: everyone, old one kept warm" }[strategy];
    say(sim, "ship", { bigbang: `<b>${v.name}</b> went to <b>everyone at once</b> (big-bang).`, canary: `<b>${v.name}</b> went to <b>${Math.round(share * 100)}%</b> of users first (canary).`, shadow: `<b>${v.name}</b> is answering in the <b>shadows</b>: it sees real traffic but users never get its answers.`, bluegreen: `Switched everyone to <b>${v.name}</b> (green). <b>${sim.prod.name}</b> (blue) stays warm for an instant switch back.` }[strategy], { v });
    return true;
  }
  function reject(sim, id) {
    const v = sim.versions.find((x) => x.id === id);
    if (!v || v.status !== "registered") return false;
    v.status = "rejected"; v.note = "you binned it"; if (sim.queue === v) sim.queue = null; sim.pending = null;
    say(sim, "reject", `You binned <b>${v.name}</b>.`, { v });
    return true;
  }
  function promote(sim) {
    const D = sim.deploy; if (!D || D.rb >= 0) return false;
    finishPromote(sim, "you promoted it");
    return true;
  }
  function finishPromote(sim, why) {
    const D = sim.deploy, v = D.v;
    sim.prevProd = sim.prod; sim.prod.status = "retired"; sim.prod.note = "replaced by " + v.name;
    sim.prod = v; v.status = "production"; v.note = why; sim.deploy = null; sim.stats.promoted++;
    say(sim, "promote", `<b>${v.name}</b> now serves <b>everyone</b> (${why}).`, { v });
  }
  function rollback(sim, auto) {
    const D = sim.deploy;
    if (D && D.rb < 0) {
      D.rb = ROLLBACK_HOURS[D.strategy]; D.auto = !!auto; sim.stats.rollbacks++;
      if (D.v.kind !== "good") sim.stats.caught++; else sim.stats.falseAlarms++;
      say(sim, "rollback", `${auto ? "Automatic rollback! " : ""}Pulling <b>${D.v.name}</b> back${D.rb ? `: switching back takes <b>${D.rb} hour${D.rb > 1 ? "s" : ""}</b>` : " instantly"}.`, { v: D.v, auto: !!auto });
      if (D.rb === 0) finishRollback(sim);
      return true;
    }
    if (!D && !sim.restore && sim.prevProd && sim.prevProd.status === "retired") {
      sim.restore = { v: sim.prevProd, left: ROLLBACK_HOURS.restore, bad: sim.prod }; sim.stats.rollbacks++;
      if (sim.prod.kind !== "good") sim.stats.caught++; else sim.stats.falseAlarms++;
      say(sim, "rollback", `Rolling <b>${sim.prod.name}</b> back to <b>${sim.prevProd.name}</b>. Redeploying the old model takes ${ROLLBACK_HOURS.restore} hours.`, { v: sim.prod });
      return true;
    }
    return false;
  }
  function finishRollback(sim) {
    const D = sim.deploy; D.v.status = "rolled back"; D.v.note = D.auto ? "auto-rolled back" : "rolled back";
    if (D.v.kind === "skew" && D.harm < 2) sim.stats.rescuedSkew++;
    sim.deploy = null;
    say(sim, "rolledback", `<b>${D.v.name}</b> is off. Everyone is back on <b>${sim.prod.name}</b>.`, { v: D.v, kind2: D.v.kind });
  }
  function fixPipeline(sim) {
    if (sim.nulls <= 0) return false;
    sim.nulls = 0; say(sim, "fixed", "The data pipe is fixed. No more empty boxes.");
    return true;
  }

  // ---------- metrics ----------
  const loadFactor = (load) => 1 + 0.55 * Math.pow(Math.max(0, load - 1), 1.3);
  function trueMetrics(sim, v) {
    const broken = sim.nulls > 0, dc = sim.policy.dataChecks;
    const acc = clamp(v.acc - (broken ? (dc ? 0.02 : 0.22) : 0), 0, 1);
    const p50 = v.lat * loadFactor(sim.load), p95 = p50 * 2.3;
    const err = v.err + (broken && !dc ? 0.03 : 0) + Math.max(0, (p95 - 900) / 1500);
    return { acc, p50, p95, err: clamp(err, 0, 1) };
  }
  function measure(sim, m, share) {
    const n = Math.max(1, REQ * share * sim.load), nf = Math.max(2, n * FEEDBACK), g = sim.g;
    return {
      acc: clamp(m.acc + g() * Math.sqrt(m.acc * (1 - m.acc) / nf), 0, 1),
      err: clamp(m.err + g() * Math.sqrt(Math.max(m.err, 0.002) * (1 - m.err) / n), 0, 1),
      p50: Math.max(5, m.p50 * (1 + g() * 0.03 / Math.sqrt(Math.max(share, 0.01)))),
      p95: Math.max(10, m.p95 * (1 + g() * 0.05 / Math.sqrt(Math.max(share, 0.01)))),
    };
  }
  const mix = (a, b, w) => ({ acc: a.acc * (1 - w) + b.acc * w, err: a.err * (1 - w) + b.err * w, p50: a.p50 * (1 - w) + b.p50 * w, p95: a.p95 * (1 - w) + b.p95 * w });
  // Smoothed (last 4 hours) view of the measured series, as a dashboard would show.
  function smooth(sim, key, cur) {
    const H = sim.hist, out = { acc: cur.acc, err: cur.err, p50: cur.p50, p95: cur.p95 }; let n = 1;
    for (let i = H.length - 1; i >= 0 && n < 4; i--) { const m = H[i][key]; if (!m) break; out.acc += m.raw.acc; out.err += m.raw.err; out.p50 += m.raw.p50; out.p95 += m.raw.p95; n++; }
    out.acc /= n; out.err /= n; out.p50 /= n; out.p95 /= n; out.raw = cur;
    return out;
  }
  const breaches = (m, s) => m.err > s.err || m.p95 > s.p95 || m.acc < s.acc;
  const happiness = (m) => clamp(m.acc - 4 * m.err - Math.max(0, (m.p95 - 400) / 2000), 0, 1);

  // ---------- one hour ----------
  function tick(sim) {
    sim._ev = [];
    if (sim.over) return sim._ev;
    const pol = sim.policy, t = sim.t;
    // world events
    if (sim.sched.spikes.includes(t)) { sim.spike = 8; say(sim, "spike", "<b>Traffic spike!</b> A video about the app went viral: 2.6× more users for 8 hours."); }
    if (sim.sched.nulls.includes(t)) {
      sim.nulls = 14;
      say(sim, "nulls", pol.dataChecks ? "<b>Data pipe broke</b>: some boxes arrive empty (nulls). Your <b>data checks</b> caught them and filled in safe defaults." : "<b>Data pipe broke</b>: some boxes arrive empty (nulls) and the model is guessing blind! Press <b>Fix data pipe</b>.");
    }
    sim.load = (sim.spike > 0 ? 2.6 : 1) * (sim.deploy && sim.deploy.strategy === "shadow" ? 1.1 : 1);
    stepPipeline(sim);
    tryShip(sim);

    // traffic split and metrics
    const D = sim.deploy, live = D && D.strategy !== "shadow";
    const share = live ? D.share : 0;
    const tp = trueMetrics(sim, sim.prod), tc = D ? trueMetrics(sim, D.v) : null;
    const tOver = live ? mix(tp, tc, share) : tp;
    const mp = measure(sim, tp, 1 - share), mc = D ? measure(sim, tc, D.strategy === "shadow" ? 1 : share) : null;
    const mOver = live ? mix(mp, mc, share) : mp;
    const row = { t, over: smooth(sim, "over", mOver), cand: mc ? smooth(sim, "cand", mc) : null, share, shadow: D && D.strategy === "shadow", cname: D ? D.v.name : "", load: sim.load, nulls: sim.nulls > 0, truth: tOver };
    sim.hist.push(row);

    // automated rollback (SLO watch on the new model's slice)
    if (D && D.rb < 0) {
      D.age++;
      if (pol.autoRollback && row.cand && breaches(row.cand, pol.slo)) D.breach++; else D.breach = 0;
      if (D.v.kind !== "good" && share > 0.5) D.harm++;
      if (D.breach >= 3) rollback(sim, true);
      else if (D.age >= WINDOW && (D.strategy !== "shadow" || !pol.ask)) finishPromote(sim, D.strategy === "canary" ? "the canary stayed healthy for a day" : D.strategy === "shadow" ? "its shadow answers looked healthy for a day" : "it survived its first day");
      else if (D.age === WINDOW && D.strategy === "shadow") say(sim, "promote-ready", `<b>${D.v.name}</b> looked fine in the shadows for a day. Press <b>Promote</b> to let users see its answers.`, { v: D.v });
    } else if (D && D.rb >= 0) {
      D.rb--; if (D.rb <= 0) finishRollback(sim);
    }
    if (sim.restore) {
      sim.restore.left--;
      if (sim.restore.left <= 0) {
        const bad = sim.restore.bad; bad.status = "rolled back"; bad.note = "rolled back"; sim.prod = sim.restore.v; sim.prod.status = "production"; sim.prod.note = "restored"; sim.prevProd = null; sim.restore = null;
        say(sim, "rolledback", `Back on <b>${sim.prod.name}</b>.`, { v: bad, kind2: bad.kind });
      }
    }

    // alerts (what a person on call would see)
    const alarm = breaches(row.over, pol.slo);
    if (alarm && !sim.alertOn) say(sim, "alert", `<b>Alert!</b> ${row.over.err > pol.slo.err ? `errors ${pct(row.over.err, 1)}` : row.over.p95 > pol.slo.p95 ? `slow answers: p95 ${Math.round(row.over.p95)} ms` : `thumbs-up only ${pct(row.over.acc)}`} is past your alarm line.`);
    sim.alertOn = alarm;
    // the simulated human on call (only for automatic runs)
    if (pol.human) {
      sim.humanBreach = alarm ? sim.humanBreach + 1 : 0;
      if (sim.humanBreach >= pol.reaction) {
        sim.humanBreach = 0;
        if (sim.nulls > 0 && !pol.dataChecks) fixPipeline(sim);
        else if (sim.deploy && sim.deploy.rb < 0) rollback(sim, false);
        else if (!sim.deploy && sim.prod.kind !== "good") rollback(sim, false);
      }
    }

    // the truth: real outage + happiness
    const outage = tOver.err > REAL.err || tOver.acc < REAL.acc || tOver.p95 > REAL.p95;
    sim.badTicks = outage ? sim.badTicks + 1 : 0;
    if (sim.badTicks >= 2 && !sim.inIncident) {
      sim.inIncident = true; sim.incidents++; sim.dayIncident = true;
      const why = tOver.err > REAL.err ? "lots of errors" : tOver.p95 > REAL.p95 ? "answers taking over a second" : "wrong answers making users unhappy";
      say(sim, "incident", `<b>OUTAGE!</b> ${why}. That costs points and resets your streak.`);
    } else if (!outage && sim.inIncident && sim.badTicks === 0) { sim.inIncident = false; say(sim, "recovered", "The outage is over. Phew."); }
    row.outage = outage; row.happy = happiness(tOver);
    sim.dayHappy += row.happy; sim.dayUp += outage ? 0 : 1;

    if (sim.spike > 0) sim.spike--;
    if (sim.nulls > 0) { sim.nulls--; if (sim.nulls === 0) say(sim, "fixed", "The data pipe healed by itself."); }
    sim.t++;
    if (sim.t % HOURS === 0) endDay(sim);
    if (sim.t >= END) { sim.over = true; say(sim, "over", `Day ${DAYS} done! Final score <b>${score(sim)}</b>.`); }
    return sim._ev;
  }
  function endDay(sim) {
    const s = Math.round(100 * (sim.dayHappy / HOURS) * (sim.dayUp / HOURS));
    sim.days.push({ score: s, incident: sim.dayIncident });
    sim.streak = sim.dayIncident ? 0 : sim.streak + 1;
    sim.bestStreak = Math.max(sim.bestStreak, sim.streak);
    sim.dayHappy = 0; sim.dayUp = 0; sim.dayIncident = sim.inIncident;
    say(sim, "day", `Day ${sim.days.length} done: ${s} points.`, { quiet: true });
  }
  const score = (sim) => sim.days.reduce((a, d) => a + d.score, 0) - 25 * sim.incidents;
  const pct = (v, d = 0) => (v * 100).toFixed(d) + "%";

  // A whole automatic game (no player): used by tests and the factory race.
  function runGame(seed, policy, days) {
    const sim = createSim(seed, Object.assign({}, policy, { ask: false }));
    const end = Math.min(END, (days || DAYS) * HOURS);
    while (sim.t < end) tick(sim);
    return { score: score(sim), incidents: sim.incidents, bestStreak: sim.bestStreak, stats: sim.stats, happy: sim.days.reduce((a, d) => a + d.score, 0) / sim.days.length };
  }
  function race(policy, seeds) {
    const out = seeds.map((s) => runGame(s, policy));
    const mean = (k) => out.reduce((a, o) => a + o[k], 0) / out.length;
    return { score: mean("score"), incidents: mean("incidents"), bestStreak: mean("bestStreak"), runs: out };
  }

  const core = { HOURS, DAYS, END, WINDOW, REAL, STAGES, KIND_INFO, ROLLBACK_HOURS, DEFAULT_POLICY, PRESETS, rng, createSim, mergePolicy, tick, ship, reject, promote, rollback, fixPipeline, score, runGame, race, happiness, breaches, trueMetrics, loadFactor };
  if (typeof module !== "undefined" && module.exports) module.exports = core;
  root.DeployCore = core;
})(typeof window !== "undefined" ? window : globalThis);
