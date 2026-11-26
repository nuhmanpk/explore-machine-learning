// Node test for the pure logic of the MLOps lessons ops-deploy and ops-quant.
// Run: node tools/check-mlops-b.js
const assert = require("assert");
const path = require("path");
const D = require(path.join(__dirname, "../demos/js/ops-deploy-core.js"));
const Q = require(path.join(__dirname, "../demos/js/ops-quant-core.js"));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

// ---- ops-deploy ----
const a = D.runGame(5, D.PRESETS.careful), b = D.runGame(5, D.PRESETS.careful);
ok(a.score === b.score, "deterministic for a seed");
const seeds = Array.from({ length: 40 }, (_, i) => i + 1);
const yolo = D.race(D.PRESETS.yolo, seeds), careful = D.race(D.PRESETS.careful, seeds);
const canaryAuto = D.race(Object.assign({}, D.PRESETS.yolo, { strategy: "canary", canary: 0.1, autoRollback: true }), seeds);
console.log("yolo", yolo.score.toFixed(0), yolo.incidents, "careful", careful.score.toFixed(0), careful.incidents, "canary+auto", canaryAuto.score.toFixed(0));
ok(careful.score > yolo.score + 200, "careful rules beat YOLO");
ok(careful.incidents < yolo.incidents / 3, "careful rules cause far fewer outages");
ok(canaryAuto.score > yolo.score, "canary + auto-rollback beats big-bang");
// gate catches a leaky model
const sim = D.createSim(3, Object.assign({}, D.PRESETS.careful, { human: false }));
while (!sim.over) D.tick(sim);
ok(sim.versions.filter((v) => v.kind === "leaky" && v.tested).every((v) => v.status === "rejected"), "eval gate rejects leaky models");
// manual flow: ask mode waits for a decision
const s2 = D.createSim(1, { ask: true, strategy: "canary" });
while (!s2.pending && s2.t < 200) D.tick(s2);
ok(s2.pending && D.ship(s2, s2.pending.id, "canary") && s2.deploy.share === 0.1, "ship as canary");
ok(D.rollback(s2, false), "rollback works");

// ---- ops-quant ----
const d = Q.makeData(3), net = Q.buildNet(5);
Q.train(net, d.train, 600, 0.02);
const f = Q.accuracy(net, d.test);
const ev = (cfg) => Q.evaluate(net, Object.assign({ symmetric: true, perChannel: false }, cfg), d.test);
const e8 = ev({ bits: 8 }), e2 = ev({ bits: 2 }), e3 = ev({ bits: 3 });
console.log("float", f, "8b", e8.acc, "3b", e3.acc, "2b", e2.acc);
ok(f > 0.95, "float model learns the spiral");
ok(Math.abs(e8.acc - f) < 0.02, "8-bit ≈ float");
ok(e2.acc < f - 0.15, "2-bit much worse");
ok(e8.bytes < 1024 && Q.sizeBytes(net, { bits: 32 }) === 697 * 4, "sizes");
for (const b2 of [4, 3, 2]) ok(ev({ bits: b2, perChannel: true }).mse <= ev({ bits: b2 }).mse, "per-channel error <= per-tensor at " + b2);
const cfg3 = { bits: 3, perChannel: false, symmetric: true };
const qn = Q.qat(net, d.train, cfg3);
const q3 = Q.evaluate(qn, cfg3, d.test).acc;
console.log("3b QAT", q3);
ok(q3 > e3.acc + 0.01, "QAT recovers 3-bit");
// quantiser basics
const L = { rows: 1, cols: 4, w: Float32Array.from([-1, -0.5, 0.25, 1]) };
const t = Q.quantTensor(L, 2, { symmetric: true });
ok([...t.deq].every((v) => [-1, 0, 1].includes(Math.round(v * 1e6) / 1e6)), "2-bit symmetric is ternary");
const ta = Q.quantTensor(L, 8, { symmetric: false });
ok([...ta.deq].every((v, i) => Math.abs(v - L.w[i]) < 0.005), "8-bit asymmetric close");
console.log(`check-mlops-b: ${n} checks passed`);
