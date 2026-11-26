// Certificates: a shareable, checksummed link that renders a certificate.
//
//   certificate.html#<payload>.<checksum>     payload = base64url(JSON), checksum = first 10 hex of SHA-256
//   certificate.html?claim=c:sup              claim flow: checks you finished it, asks for your name
//
// Everything lives in the link's #fragment, so the name is never sent to a server.
// The checksum catches typos and edits. With no server, it cannot prove the person really finished:
// the page says so honestly.
(function () {
  const root = typeof window !== "undefined" ? window : globalThis;
  const SALT = "explore-ml-cert-v1|";

  // ---- SHA-256 (small, synchronous, same result everywhere) ----
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  function sha256hex(str) {
    const bytes = new TextEncoder().encode(str);
    const l = bytes.length, total = (((l + 9 + 63) >> 6) << 6);
    const buf = new Uint8Array(total);
    buf.set(bytes); buf[l] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(total - 8, Math.floor((l * 8) / 4294967296)); dv.setUint32(total - 4, (l * 8) >>> 0);
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const w = new Uint32Array(64);
    const rr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let o = 0; o < total; o += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) {
        const s0 = rr(w[i - 15], 7) ^ rr(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = rr(w[i - 2], 17) ^ rr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
        const t2 = ((rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    return [...H].map((x) => x.toString(16).padStart(8, "0")).join("");
  }

  // ---- link encoding ----
  const b64 = {
    enc: (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""),
    dec: (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))),
  };
  const sum = (payload) => sha256hex(SALT + payload).slice(0, 10);
  const KINDS = ["c", "p", "a"]; // chapter, plan (path or role track), whole course
  const LEVELS = ["beginner", "intermediate", "advanced"];
  const cleanName = (s) => String(s || "").replace(/<[^>]*>/g, "").replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

  function encode({ name, kind, id, date, level }) {
    const o = { v: 1, n: cleanName(name), k: kind, i: id || "", d: date || today(), l: level || "beginner" };
    const payload = b64.enc(JSON.stringify(o));
    return `${payload}.${sum(payload)}`;
  }
  // -> { ok, data?, reason? }  ok means the link is well-formed AND the checksum matches
  function decode(token) {
    try {
      const [payload, check] = String(token || "").replace(/^#/, "").split(".");
      if (!payload || !check) return { ok: false, reason: "That link is incomplete." };
      const o = JSON.parse(b64.dec(payload));
      if (o.v !== 1 || !KINDS.includes(o.k) || typeof o.n !== "string" || !o.n || !/^\d{4}-\d{2}-\d{2}$/.test(o.d || "")) return { ok: false, reason: "That link is not a certificate." };
      const data = { name: cleanName(o.n), kind: o.k, id: String(o.i || ""), date: o.d, level: LEVELS.includes(o.l) ? o.l : "beginner" };
      if (sum(payload) !== check) return { ok: false, data, reason: "The checksum does not match. This link was changed after it was made." };
      return { ok: true, data, code: check.toUpperCase().replace(/(.{5})(.{5})/, "$1-$2") };
    } catch (e) { return { ok: false, reason: "That link could not be read." }; }
  }

  // ---- what each certificate is for ----
  // item(kind, id) -> { title, kicker, ids[], color, minutes } or null
  function item(kind, id) {
    const C = root.CATALOG || [];
    if (kind === "a") return { title: "Explore ML: the whole course", kicker: "Full course", ids: C.flatMap((t) => t.demos.map((d) => d.id)), color: "#5b5fe0" };
    if (kind === "c") {
      const t = C.find((x) => x.id === id);
      if (!t) return null;
      const n = C.indexOf(t);
      return { title: t.name, kicker: n === 0 ? "Start here" : `Chapter ${n}`, ids: t.demos.map((d) => d.id), color: t.color || "#5b5fe0" };
    }
    const P = root.PLANS;
    if (kind === "p" && P) {
      const p = [...P.paths, ...(P.roles || [])].find((x) => x.id === id);
      if (!p) return null;
      return { title: p.title, kicker: p.group ? "Learning track" : "Learning path", ids: P.lessonIds(p), color: p.color || "#5b5fe0" };
    }
    return null;
  }
  const claimUrl = (kind, id, base) => `${base || ""}certificate.html?claim=${kind}:${id || "all"}`;

  root.CERT = { sha256hex, encode, decode, item, claimUrl, cleanName, today, LEVELS };
  if (typeof module !== "undefined" && module.exports) module.exports = root.CERT;
})();
