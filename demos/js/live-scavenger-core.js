// Camera Scavenger Hunt: pure game logic (no DOM), so it can be tested in node.
//
//   ScavCore.POOL                       -> things to hunt for (COCO labels the detector knows)
//   ScavCore.pickTargets(n, rng)        -> n different labels, at most one "hard" freebie-free mix
//   ScavCore.newRound(labels, opts)     -> round state
//   ScavCore.update(round, dets, thr, t, weight) -> { found: [...], seen: Set } (ticks items after N steady frames)
//   ScavCore.timeLeft(round, t) / isOver(round, t) / finish(round, t)
//   ScavCore.split(dets, thr)           -> { sure, unsure } for drawing
(function (root) {
  // pts: harder (smaller / rarer) things are worth more.
  const POOL = [
    { label: "cup", name: "Cup", emoji: "☕", pts: 100 },
    { label: "bottle", name: "Bottle", emoji: "🍼", pts: 100 },
    { label: "book", name: "Book", emoji: "📖", pts: 100 },
    { label: "chair", name: "Chair", emoji: "🪑", pts: 100 },
    { label: "cell phone", name: "Phone", emoji: "📱", pts: 100 },
    { label: "scissors", name: "Scissors", emoji: "✂️", pts: 150 },
    { label: "backpack", name: "Backpack", emoji: "🎒", pts: 150 },
    { label: "laptop", name: "Laptop", emoji: "💻", pts: 100 },
    { label: "keyboard", name: "Keyboard", emoji: "⌨️", pts: 100 },
    { label: "mouse", name: "Computer mouse", emoji: "🖱️", pts: 150 },
    { label: "remote", name: "Remote control", emoji: "📺", pts: 150 },
    { label: "banana", name: "Banana", emoji: "🍌", pts: 150 },
    { label: "apple", name: "Apple", emoji: "🍎", pts: 150 },
    { label: "orange", name: "Orange", emoji: "🍊", pts: 150 },
    { label: "spoon", name: "Spoon", emoji: "🥄", pts: 200 },
    { label: "bowl", name: "Bowl", emoji: "🥣", pts: 150 },
    { label: "teddy bear", name: "Teddy bear", emoji: "🧸", pts: 150 },
    { label: "clock", name: "Clock", emoji: "🕒", pts: 150 },
    { label: "potted plant", name: "Plant in a pot", emoji: "🪴", pts: 150 },
    { label: "toothbrush", name: "Toothbrush", emoji: "🪥", pts: 200 },
    { label: "umbrella", name: "Umbrella", emoji: "☂️", pts: 150 },
    { label: "tv", name: "TV or screen", emoji: "🖥️", pts: 100 },
    { label: "person", name: "A person (you!)", emoji: "🙋", pts: 50 },
  ];
  const BY_LABEL = Object.fromEntries(POOL.map((p) => [p.label, p]));
  const COMBO_WINDOW = 12000; // ms: find the next thing within this time to keep the combo going
  const COMBO_BONUS = 50; // extra points per combo level above 1
  const CLEAR_BONUS_PER_SEC = 10; // points per second left when everything is found

  function info(label) {
    return BY_LABEL[label] || { label, name: label, emoji: "❓", pts: 100 };
  }

  // Fisher–Yates on a copy, using the given 0..1 random function.
  function shuffle(arr, rng = Math.random) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // n different labels. "person" is so easy it only appears if asked for (opts.allowPerson).
  function pickTargets(n = 5, rng = Math.random, opts = {}) {
    const pool = POOL.filter((p) => opts.allowPerson || p.label !== "person").map((p) => p.label);
    return shuffle(pool, rng).slice(0, Math.min(n, pool.length));
  }

  function newRound(labels, opts = {}) {
    return {
      targets: labels.map((label) => ({ label, streak: 0, found: false, foundAt: 0, points: 0, best: 0 })),
      need: opts.need || 3, // steady frames needed
      duration: opts.duration || 90000,
      start: opts.start || 0,
      pausedFor: 0,
      pausedAt: 0,
      score: 0,
      combo: 0,
      maxCombo: 0,
      lastFoundAt: -Infinity,
      over: false,
      cleared: false,
      clearBonus: 0,
    };
  }

  function elapsed(r, t) {
    const now = r.pausedAt || t;
    return Math.max(0, now - r.start - r.pausedFor);
  }
  function timeLeft(r, t) { return Math.max(0, r.duration - elapsed(r, t)); }
  function pause(r, t) { if (!r.pausedAt && !r.over) r.pausedAt = t; }
  function resume(r, t) { if (r.pausedAt) { r.pausedFor += t - r.pausedAt; r.pausedAt = 0; } }
  function foundCount(r) { return r.targets.filter((x) => x.found).length; }
  function isOver(r, t) { return r.over || foundCount(r) === r.targets.length || timeLeft(r, t) <= 0; }

  // Best score per label among detections (labels can appear several times in one frame).
  function bestByLabel(dets) {
    const best = {};
    for (const d of dets || []) if (!(d.label in best) || d.score > best[d.label]) best[d.label] = d.score;
    return best;
  }

  // One detector result. weight = how many frames this counts as (a still photo is steady, so it can count as `need`).
  function update(r, dets, thr, t, weight = 1) {
    const out = { found: [], seen: new Set() };
    if (r.over || r.pausedAt) return out;
    const best = bestByLabel(dets);
    for (const tg of r.targets) {
      const s = best[tg.label] || 0;
      if (s > tg.best) tg.best = s;
      if (tg.found) continue;
      if (s >= thr) {
        tg.streak += weight;
        out.seen.add(tg.label);
      } else tg.streak = 0;
      if (tg.streak >= r.need) {
        const now = elapsed(r, t);
        r.combo = now - r.lastFoundAt <= COMBO_WINDOW ? r.combo + 1 : 1;
        r.maxCombo = Math.max(r.maxCombo, r.combo);
        r.lastFoundAt = now;
        const pts = info(tg.label).pts + (r.combo - 1) * COMBO_BONUS;
        tg.found = true;
        tg.foundAt = now;
        tg.points = pts;
        r.score += pts;
        out.found.push({ label: tg.label, points: pts, combo: r.combo, score: s });
      }
    }
    if (foundCount(r) === r.targets.length) finish(r, t);
    return out;
  }

  // Ends the round; finding everything early earns a bonus for each second left.
  function finish(r, t) {
    if (r.over) return r;
    r.cleared = foundCount(r) === r.targets.length;
    r.clearBonus = r.cleared ? Math.round(timeLeft(r, t) / 1000) * CLEAR_BONUS_PER_SEC : 0;
    r.score += r.clearBonus;
    r.over = true;
    r.pausedAt = 0;
    r.endedAt = t;
    return r;
  }

  // Seconds since the last find still inside the combo window -> 0..1 (for a draining combo bar).
  function comboLeft(r, t) {
    if (!r.combo) return 0;
    return Math.max(0, 1 - (elapsed(r, t) - r.lastFoundAt) / COMBO_WINDOW);
  }

  function split(dets, thr) {
    const sure = [], unsure = [];
    for (const d of dets || []) (d.score >= thr ? sure : unsure).push(d);
    return { sure, unsure };
  }

  // 0–3 stars for the end screen.
  function stars(r) {
    const f = foundCount(r) / Math.max(1, r.targets.length);
    if (r.cleared) return 3;
    return f >= 0.6 ? 2 : f > 0 ? 1 : 0;
  }

  const api = {
    POOL, BY_LABEL, COMBO_WINDOW, COMBO_BONUS, CLEAR_BONUS_PER_SEC,
    info, shuffle, pickTargets, newRound, update, finish, timeLeft, elapsed, pause, resume,
    foundCount, isOver, bestByLabel, comboLeft, split, stars,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ScavCore = api;
})(typeof window !== "undefined" ? window : globalThis);
