// Talk to Text — pure logic for the Whisper lesson (no DOM, runs in Node too).
//
//   normWords(text)               -> ["peter", "piper", ...] lower-case words, punctuation stripped
//   align(ref, hyp)               -> { ops:[{op:"ok"|"sub"|"del"|"ins", ref, hyp, ri, hi}], S, D, I, N, wer, acc }
//   toMono(channels)              -> Float32Array average of all channels
//   resample(x, fromRate, toRate) -> Float32Array (low-pass by box filter, then linear interpolation)
//   trimSilence(x, rate, opts)    -> { x, start, end } with quiet edges cut (keeps a little padding)
//   rms(x), peaks(x, n)           -> loudness and a min/max envelope for drawing
//   wordTimes(chunks)             -> [{ word, norm, t0, t1 }] from a Whisper pipeline's chunks
//   roundPoints(acc, stars)       -> points for one try
(function (root) {
  const SR = 16000; // Whisper listens at 16 kHz

  const TWISTERS = [
    { text: "She sells sea shells by the sea shore.", stars: 1 },
    { text: "Red lorry, yellow lorry.", stars: 1 },
    { text: "Fresh fried fish, fish fresh fried.", stars: 1 },
    { text: "A big black bug bit a big black bear.", stars: 1 },
    { text: "How can a clam cram in a clean cream can?", stars: 2 },
    { text: "Peter Piper picked a peck of pickled peppers.", stars: 2 },
    { text: "Six slippery snails slid slowly seaward.", stars: 2 },
    { text: "Fuzzy Wuzzy was a bear. Fuzzy Wuzzy had no hair.", stars: 2 },
    { text: "I scream, you scream, we all scream for ice cream.", stars: 2 },
    { text: "Betty Botter bought some butter, but she said the butter's bitter.", stars: 3 },
    { text: "How much wood would a woodchuck chuck if a woodchuck could chuck wood?", stars: 3 },
    { text: "The sixth sick sheikh's sixth sheep's sick.", stars: 3 },
    { text: "Unique New York, unique New York, you know you need unique New York.", stars: 3 },
  ];

  // Whisper often writes numbers as digits ("6 snails"), so we spell small ones out before comparing.
  const NUM = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
    "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
  const ORD = { "1st": "first", "2nd": "second", "3rd": "third", "4th": "fourth", "5th": "fifth", "6th": "sixth" };

  function normWord(w) {
    let s = String(w).toLowerCase().replace(/[‘’ʼ]/g, "'");
    if (ORD[s.replace(/[^a-z0-9]/g, "")]) return ORD[s.replace(/[^a-z0-9]/g, "")];
    s = s.replace(/'/g, "").replace(/[^a-z0-9]/g, "");
    if (/^\d+$/.test(s) && +s <= 20) return NUM[+s];
    return s;
  }
  function normWords(text) {
    return String(text || "")
      .replace(/[-–—/]/g, " ")
      .split(/\s+/)
      .map(normWord)
      .filter(Boolean);
  }

  // Word-level Levenshtein alignment with a backtrace, the same thing WER is built on.
  // Ties prefer ok/sub (diagonal), so a missed word shows as "sub" rather than del+ins.
  function align(ref, hyp) {
    const n = ref.length, m = hyp.length;
    const d = [];
    for (let i = 0; i <= n; i++) { d.push(new Int32Array(m + 1)); d[i][0] = i; }
    for (let j = 0; j <= m; j++) d[0][j] = j;
    for (let i = 1; i <= n; i++)
      for (let j = 1; j <= m; j++) {
        const c = ref[i - 1] === hyp[j - 1] ? 0 : 1;
        d[i][j] = Math.min(d[i - 1][j - 1] + c, d[i - 1][j] + 1, d[i][j - 1] + 1);
      }
    const ops = [];
    let i = n, j = m, S = 0, D = 0, I = 0;
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + (ref[i - 1] === hyp[j - 1] ? 0 : 1)) {
        const ok = ref[i - 1] === hyp[j - 1];
        if (!ok) S++;
        ops.push({ op: ok ? "ok" : "sub", ref: ref[i - 1], hyp: hyp[j - 1], ri: i - 1, hi: j - 1 });
        i--; j--;
      } else if (i > 0 && d[i][j] === d[i - 1][j] + 1) {
        D++; ops.push({ op: "del", ref: ref[i - 1], hyp: null, ri: i - 1, hi: -1 }); i--;
      } else {
        I++; ops.push({ op: "ins", ref: null, hyp: hyp[j - 1], ri: -1, hi: j - 1 }); j--;
      }
    }
    ops.reverse();
    const N = n;
    const wer = N ? (S + D + I) / N : (m ? 1 : 0);
    return { ops, S, D, I, N, dist: d[n][m], wer, acc: Math.max(0, Math.round((1 - wer) * 100)) };
  }
  // "sea shells" vs "seashells", "ice cream" vs "icecream": join neighbours in one list when the
  // other list has the joined word, so spelling choices are not counted as mistakes.
  function joinCompounds(a, b) {
    const set = new Set(b), words = [], groups = [];
    for (let i = 0; i < a.length; i++) {
      if (i + 1 < a.length && set.has(a[i] + a[i + 1])) { words.push(a[i] + a[i + 1]); groups.push([i, i + 1]); i++; }
      else { words.push(a[i]); groups.push([i]); }
    }
    return { words, groups };
  }
  // heard: a string, or an array of already-normalised words (e.g. from wordTimes) so the
  // per-word result lines up with the timestamps. hypStatus[k] is "ok" | "sub" | "ins" for heard word k.
  function score(target, heard) {
    const ref0 = normWords(target), hyp0 = Array.isArray(heard) ? heard.slice() : normWords(heard);
    const R = joinCompounds(ref0, hyp0);
    const H = joinCompounds(hyp0, R.words);
    const res = align(R.words, H.words);
    const hypStatus = new Array(hyp0.length).fill("ins");
    res.ops.forEach((o) => { if (o.hi >= 0) H.groups[o.hi].forEach((k) => (hypStatus[k] = o.op)); });
    res.hypStatus = hypStatus;
    return res;
  }

  // ---------- audio ----------
  function toMono(channels) {
    if (!channels.length) return new Float32Array(0);
    if (channels.length === 1) return Float32Array.from(channels[0]);
    const n = channels[0].length, out = new Float32Array(n);
    for (const ch of channels) for (let i = 0; i < n; i++) out[i] += ch[i];
    for (let i = 0; i < n; i++) out[i] /= channels.length;
    return out;
  }

  // Down-sampling uses a windowed-sinc low-pass (Blackman window, cut-off at 90% of the new Nyquist),
  // evaluated right at each new sample time, so sounds too high for 16 kHz don't fold back as noise.
  // Up-sampling just interpolates linearly.
  function resample(x, fromRate, toRate = SR, zeros = 8) {
    if (fromRate === toRate) return Float32Array.from(x);
    const ratio = fromRate / toRate;
    const n = Math.floor(x.length / ratio), out = new Float32Array(n);
    if (ratio < 1) {
      for (let i = 0; i < n; i++) {
        const t = i * ratio, i0 = Math.floor(t), f = t - i0;
        const a = x[i0], b = i0 + 1 < x.length ? x[i0 + 1] : a;
        out[i] = a + (b - a) * f;
      }
      return out;
    }
    const fc = 0.9 / ratio / 2; // cut-off in cycles per INPUT sample
    const half = Math.ceil(zeros * ratio);
    for (let i = 0; i < n; i++) {
      const t = i * ratio, c = Math.floor(t);
      let s = 0, ws = 0;
      for (let k = c - half + 1; k <= c + half; k++) {
        if (k < 0 || k >= x.length) continue;
        const d = k - t;
        const u = d / (half + 1); // -1..1 window position
        const win = 0.42 + 0.5 * Math.cos(Math.PI * u) + 0.08 * Math.cos(2 * Math.PI * u);
        const sinc = d === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * d) / (Math.PI * d);
        const h = sinc * win;
        s += x[k] * h; ws += h;
      }
      out[i] = ws ? s / ws : 0;
    }
    return out;
  }

  function rms(x, a = 0, b = x.length) {
    let s = 0;
    for (let i = a; i < b; i++) s += x[i] * x[i];
    return b > a ? Math.sqrt(s / (b - a)) : 0;
  }

  // Cut quiet edges (Whisper likes to "hear" words in long silences). Threshold is relative to the
  // loudest 20 ms frame, with an absolute floor.
  function trimSilence(x, rate = SR, { rel = 0.08, floor = 0.006, padSec = 0.25 } = {}) {
    const fr = Math.max(1, Math.round(rate * 0.02)), nf = Math.floor(x.length / fr);
    if (!nf) return { x, start: 0, end: x.length, loud: 0 };
    const e = new Float32Array(nf);
    let mx = 0;
    for (let f = 0; f < nf; f++) { e[f] = rms(x, f * fr, (f + 1) * fr); if (e[f] > mx) mx = e[f]; }
    const th = Math.max(floor, mx * rel);
    let a = 0, b = nf - 1;
    while (a < nf && e[a] < th) a++;
    while (b > a && e[b] < th) b--;
    if (a >= nf) return { x: new Float32Array(0), start: 0, end: 0, loud: mx };
    const pad = Math.round(padSec * rate);
    const start = Math.max(0, a * fr - pad), end = Math.min(x.length, (b + 1) * fr + pad);
    return { x: x.slice(start, end), start, end, loud: mx };
  }

  // n columns of [min, max] for drawing a waveform.
  function peaks(x, n) {
    const out = [];
    const step = x.length / n;
    for (let c = 0; c < n; c++) {
      const a = Math.floor(c * step), b = Math.max(a + 1, Math.floor((c + 1) * step));
      let lo = 0, hi = 0;
      for (let i = a; i < b && i < x.length; i++) { if (x[i] < lo) lo = x[i]; if (x[i] > hi) hi = x[i]; }
      out.push([lo, hi]);
    }
    return out;
  }

  // Pipeline chunks -> words with times. With return_timestamps:"word" each chunk is one word;
  // with sentence-level chunks we spread the chunk's time over its words by letter count.
  function wordTimes(chunks) {
    const out = [];
    (chunks || []).forEach((c) => {
      const ts = c.timestamp || [];
      const t0 = ts[0] == null ? null : +ts[0];
      const t1 = ts[1] == null ? t0 : +ts[1];
      const raw = String(c.text || "").trim().split(/\s+/).filter(Boolean);
      const total = raw.reduce((s, w) => s + w.length, 0) || 1;
      let acc = 0;
      raw.forEach((w) => {
        const a = t0 == null ? null : t0 + ((t1 - t0) * acc) / total;
        acc += w.length;
        const b = t0 == null ? null : t0 + ((t1 - t0) * acc) / total;
        const norm = normWords(w);
        norm.forEach((nw) => out.push({ word: w, norm: nw, t0: a, t1: b }));
      });
    });
    return out;
  }

  function roundPoints(acc, stars) {
    return Math.round(acc * (1 + 0.5 * (stars - 1)) + (acc === 100 ? 50 : 0));
  }

  function pick(rng, avoid) {
    let i;
    do { i = Math.floor(rng() * TWISTERS.length); } while (TWISTERS.length > 1 && i === avoid);
    return i;
  }

  const api = { SR, TWISTERS, normWord, normWords, joinCompounds, align, score, toMono, resample, rms, trimSilence, peaks, wordTimes, roundPoints, pick };
  root.WhisperCore = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
