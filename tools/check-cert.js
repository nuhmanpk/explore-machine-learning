#!/usr/bin/env node
// Checks certificate links: SHA-256 matches Node's, links round-trip, edits are caught, every kind resolves.
//   node tools/check-cert.js
const path = require("path"), crypto = require("crypto"), assert = require("assert");
global.window = global;
require(path.join(__dirname, "..", "js", "catalog.js"));
require(path.join(__dirname, "..", "js", "plans.js"));
require(path.join(__dirname, "..", "js", "cert.js"));
const C = window.CERT;
for (const s of ["", "abc", "x".repeat(55), "x".repeat(56), "x".repeat(64), "naïve ☕ " + "y".repeat(300)])
  assert.strictEqual(C.sha256hex(s), crypto.createHash("sha256").update(s).digest("hex"), "sha256 mismatch");
const t = C.encode({ name: "  Asha <b>K</b> ☕ ", kind: "c", id: "sup", level: "advanced", date: "2026-11-26" });
const r = C.decode(t);
assert(r.ok && r.data.name === "Asha K ☕" && r.data.id === "sup" && r.data.level === "advanced" && r.data.date === "2026-11-26");
assert(/^[0-9A-F]{4}-[0-9A-F]{4}$/.test(r.code));
assert(t.length < 45, "short link too long: " + t);
// themes, odd names and the whole-course kind round-trip
for (const th of C.THEMES) for (const nm of ["Aš.a_b ☕", "O'Brien (Jr.)", "李小龍"]) {
  const d = C.decode(C.encode({ name: nm, kind: "a", theme: th, level: "intermediate", date: "2031-02-03" }));
  assert(d.ok && d.data.name === nm && d.data.theme === th && d.data.date === "2031-02-03" && d.data.level === "intermediate", nm + " " + th);
}
// old long links (v1) still verify
assert(C.decode("eyJ2IjoxLCJuIjoiTnVobWFuIFBLIiwiayI6ImMiLCJpIjoic3VwIiwiZCI6IjIwMjYtMTEtMjciLCJsIjoiaW50ZXJtZWRpYXRlIn0.fa6fb4f381").ok, "v1 link broke");
for (let i = 0; i < t.length; i += 7) {            // flip characters anywhere: must never verify
  const bad = t.slice(0, i) + (t[i] === "A" ? "B" : "A") + t.slice(i + 1);
  if (bad !== t) assert(!C.decode(bad).ok, "edit at " + i + " was accepted");
}
assert(!C.decode("").ok && !C.decode("junk").ok && !C.decode("a.b").ok);
assert(C.encode({ name: "x".repeat(200), kind: "a" }) && C.decode(C.encode({ name: "x".repeat(200), kind: "a" })).data.name.length === 40);
assert(!C.decode(C.encode({ name: "<>", kind: "a" })).ok, "empty name must be rejected");
for (const tp of window.CATALOG) assert(C.item("c", tp.id).ids.length === tp.demos.length);
for (const p of [...window.PLANS.paths, ...window.PLANS.roles]) assert(C.item("p", p.id).ids.length > 0);
assert(C.item("a", "").ids.length === window.allLessons().length);
assert(C.item("c", "nope") === null && C.item("p", "nope") === null);
console.log(`OK: sha256, short links, v1 links, themes, round-trip, tamper detection, ${window.CATALOG.length} chapters + ${window.PLANS.paths.length + window.PLANS.roles.length} plans resolve.`);
