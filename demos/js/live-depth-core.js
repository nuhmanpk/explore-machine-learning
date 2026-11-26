// Depth Mirror: pure pixel logic (no DOM), so it can be tested in node.
// Depth maps here are "nearness" values 0..255 per pixel (255 = nearest thing in the frame, 0 = farthest),
// which is what the Depth Anything pipeline returns after min-max scaling.
//
//   DepthCore.MAPS / buildLUT(stops)        -> colour maps as 256×RGB lookup tables
//   DepthCore.colorize(depth, lut, out)     -> RGBA picture of the depth map
//   DepthCore.smooth(prev, next, alpha)     -> running average to calm the flicker
//   DepthCore.cutout(cam, depth, thr, soft, bg, out) -> keeps near pixels, swaps far ones for bg; returns kept share
//   DepthCore.fog(cam, depth, amount, rgb, out)      -> far things fade into fog
//   DepthCore.backdrop(w, h, kind)          -> RGBA backdrop ("stars" | "beach" | "checker")
//   DepthCore.sampleAt / describe / bands / layered  -> measuring and challenge checks
(function (root) {
  const MAPS = {
    // Turbo-like: far = deep blue, middle = green, near = hot red.
    rainbow: [[0, "#30123b"], [0.18, "#4662d7"], [0.38, "#1ae4b6"], [0.58, "#a4fc3c"], [0.78, "#fbb938"], [1, "#d93806"]],
    // Plain grey: what the model really outputs (white = near).
    grey: [[0, "#000000"], [1, "#ffffff"]],
  };

  function hex(h) {
    const n = parseInt(h.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function buildLUT(stops) {
    const lut = new Uint8Array(256 * 3);
    const s = stops.map(([p, c]) => [p, hex(c)]);
    for (let i = 0; i < 256; i++) {
      const v = i / 255;
      let k = 0;
      while (k < s.length - 2 && v > s[k + 1][0]) k++;
      const [p0, c0] = s[k], [p1, c1] = s[k + 1];
      const t = p1 === p0 ? 0 : Math.min(1, Math.max(0, (v - p0) / (p1 - p0)));
      for (let ch = 0; ch < 3; ch++) lut[i * 3 + ch] = Math.round(c0[ch] + (c1[ch] - c0[ch]) * t);
    }
    return lut;
  }

  function cssGradient(stops, dir = "to right") {
    return `linear-gradient(${dir}, ${stops.map(([p, c]) => `${c} ${Math.round(p * 100)}%`).join(", ")})`;
  }

  const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

  function colorize(depth, lut, out) {
    for (let i = 0, j = 0; i < depth.length; i++, j += 4) {
      const v = clamp255(depth[i] | 0) * 3;
      out[j] = lut[v]; out[j + 1] = lut[v + 1]; out[j + 2] = lut[v + 2]; out[j + 3] = 255;
    }
    return out;
  }

  // Exponential moving average: new = alpha·next + (1−alpha)·prev. alpha = 1 means no smoothing.
  function smooth(prev, next, alpha = 0.5) {
    if (!prev || prev.length !== next.length) return Float32Array.from(next);
    for (let i = 0; i < next.length; i++) prev[i] += alpha * (next[i] - prev[i]);
    return prev;
  }

  // Soft mask: 0 below thr − soft/2, 1 above thr + soft/2, linear in between.
  function maskAt(d, thr, soft) {
    if (soft <= 0) return d >= thr ? 1 : 0;
    const a = (d - (thr - soft / 2)) / soft;
    return a < 0 ? 0 : a > 1 ? 1 : a;
  }

  // cam, bg, out: RGBA arrays of the same size; depth: one value per pixel.
  function cutout(cam, depth, thr, soft, bg, out) {
    let kept = 0;
    for (let i = 0, j = 0; i < depth.length; i++, j += 4) {
      const a = maskAt(depth[i], thr, soft);
      kept += a;
      out[j] = cam[j] * a + bg[j] * (1 - a);
      out[j + 1] = cam[j + 1] * a + bg[j + 1] * (1 - a);
      out[j + 2] = cam[j + 2] * a + bg[j + 2] * (1 - a);
      out[j + 3] = 255;
    }
    return depth.length ? kept / depth.length : 0;
  }

  // Fog: mix towards rgb by (1 − nearness)^1.5 × amount.
  function fog(cam, depth, amount, rgb, out) {
    for (let i = 0, j = 0; i < depth.length; i++, j += 4) {
      const f = Math.pow(1 - clamp255(depth[i]) / 255, 1.5) * amount;
      out[j] = cam[j] + (rgb[0] - cam[j]) * f;
      out[j + 1] = cam[j + 1] + (rgb[1] - cam[j + 1]) * f;
      out[j + 2] = cam[j + 2] + (rgb[2] - cam[j + 2]) * f;
      out[j + 3] = 255;
    }
    return out;
  }

  function mulberry(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Backdrops for the cut-out ("green screen with no green screen").
  function backdrop(w, h, kind = "stars") {
    const out = new Uint8ClampedArray(w * h * 4);
    const set = (x, y, r, g, b) => { const j = (y * w + x) * 4; out[j] = r; out[j + 1] = g; out[j + 2] = b; out[j + 3] = 255; };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = y / Math.max(1, h - 1);
      if (kind === "beach") {
        if (v < 0.55) set(x, y, 90 + 120 * v, 170 + 80 * v, 255);
        else if (v < 0.72) set(x, y, 30, 140 + 40 * Math.sin(x * 0.15 + y * 0.6) * 0.3, 210);
        else set(x, y, 245, 215, 150);
      } else if (kind === "checker") {
        const c = ((x >> 4) + (y >> 4)) & 1 ? 200 : 235;
        set(x, y, c, c, c);
      } else set(x, y, 18 + 20 * v, 16 + 10 * v, 60 + 50 * v);
    }
    if (kind === "stars") {
      const r = mulberry(7);
      for (let i = 0; i < (w * h) / 180; i++) {
        const x = Math.floor(r() * w), y = Math.floor(r() * h), b = 150 + Math.floor(r() * 105);
        set(x, y, b, b, b);
        if (r() < 0.15 && x + 1 < w && y + 1 < h) { set(x + 1, y, b, b, b); set(x, y + 1, b, b, b); set(x + 1, y + 1, b, b, b); }
      }
    }
    if (kind === "beach") {
      const cx = Math.round(w * 0.8), cy = Math.round(h * 0.18), rr = Math.round(h * 0.09);
      for (let y = cy - rr; y <= cy + rr; y++) for (let x = cx - rr; x <= cx + rr; x++)
        if (x >= 0 && y >= 0 && x < w && y < h && (x - cx) ** 2 + (y - cy) ** 2 <= rr * rr) set(x, y, 255, 214, 64);
    }
    return out;
  }

  // Average depth in a small square around (x, y), in pixel units of the map.
  function sampleAt(depth, w, h, x, y, r = 2) {
    let s = 0, n = 0;
    const cx = Math.round(x), cy = Math.round(y);
    for (let yy = Math.max(0, cy - r); yy <= Math.min(h - 1, cy + r); yy++)
      for (let xx = Math.max(0, cx - r); xx <= Math.min(w - 1, cx + r); xx++) { s += depth[yy * w + xx]; n++; }
    return n ? s / n : 0;
  }

  // Words for a 0..255 nearness value.
  function describe(v) {
    if (v >= 215) return { word: "super close", score: Math.round((v / 255) * 100) };
    if (v >= 160) return { word: "close", score: Math.round((v / 255) * 100) };
    if (v >= 100) return { word: "in the middle", score: Math.round((v / 255) * 100) };
    if (v >= 50) return { word: "far", score: Math.round((v / 255) * 100) };
    return { word: "far, far away", score: Math.round((v / 255) * 100) };
  }

  // Share of pixels in near / gap / mid / far bands (fractions of 1).
  function bands(depth) {
    let near = 0, gap = 0, mid = 0, far = 0;
    for (let i = 0; i < depth.length; i++) {
      const v = depth[i];
      if (v >= 217) near++; // ≥ 0.85
      else if (v >= 153) gap++; // 0.6–0.85
      else if (v >= 64) mid++; // 0.25–0.6
      else far++;
    }
    const n = depth.length || 1;
    return { near: near / n, gap: gap / n, mid: mid / n, far: far / n };
  }

  // "Hand closer than your face" heuristic: a small very-near blob (a hand), a clear gap in depth,
  // and a big middle-distance region (you). A face alone fades smoothly from near to middle, so the gap band is full.
  function layered(b) {
    return b.near >= 0.02 && b.near <= 0.25 && b.mid >= 0.15 && b.gap <= b.near * 1.2 + 0.04;
  }

  // Coarse histogram (for the little bar chart).
  function histogram(depth, bins = 16) {
    const h = new Array(bins).fill(0);
    for (let i = 0; i < depth.length; i++) h[Math.min(bins - 1, Math.floor((depth[i] / 256) * bins))]++;
    const n = depth.length || 1;
    return h.map((c) => c / n);
  }

  const api = { MAPS, hex, buildLUT, cssGradient, colorize, smooth, maskAt, cutout, fog, backdrop, sampleAt, describe, bands, layered, histogram, mulberry };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.DepthCore = api;
})(typeof window !== "undefined" ? window : globalThis);
