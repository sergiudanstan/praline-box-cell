// Tests of the praline box cell simulation. Usage: node tests/run.mjs [--perturb]
// --perturb makes the PLC send every box to the good tote, ignoring the camera; the fail-safe check must then fail (exit 1).
import { simulate, qTarget, targets } from "../js/sim.js";
import { withinLimits, tcpOf } from "../js/kin.js";
import { clearanceAt } from "../js/clearance.js";
import { ROBOTS, RECIPE, S, SHUTTLE } from "../js/layout.js";

const perturb = process.argv.includes("--perturb");
let fails = 0, n = 0;
const ok = (cond, msg) => { n++; if (!cond) { fails++; console.log("FAIL", msg); } else console.log("ok  ", msg); };

// every target of both robots is reachable within the joint limits, and FK gives the target back
for (const id of ["A", "B"]) for (const [key, p] of Object.entries(targets(id))) {
  const q = qTarget(id, key), t = q && tcpOf(q, ROBOTS[id]);
  ok(q && withinLimits(q, ROBOTS[id]) && Math.hypot(t[0] - p[0], t[1] - p[1]) < 1e-9 && Math.abs(t[2] - p[2]) < 1e-9, `robot ${id}: IK/FK round trip and joint limits at ${key}`);
}

const ids = ["normal", "wrong", "empty", "lidjam", "curtain"];
const runs = Object.fromEntries(ids.map((id) => [id, simulate(id, { perturb })]));
const near = (t, k, d = 0.11) => Math.hypot(t[0] - S(k)[0], t[1] - S(k)[1]) < d;
for (const [id, r] of Object.entries(runs)) {
  ok(r.frames.every((f) => withinLimits(f.qA, ROBOTS.A, 1e-6) && withinLimits(f.qB, ROBOTS.B, 1e-6)), `${id}: every frame within both robots' joint limits`);
  let worst = { mm: Infinity };
  r.frames.forEach((f, i) => { if (i % 3) return; const c = clearanceAt(f.qA, f.qB, { heldA: f.heldA, heldB: f.heldB, workZone: (pr) => pr.low }); if (c.mm < worst.mm) worst = { ...c, t: f.t }; });
  ok(worst.mm >= 10, `${id}: minimum clearance ${worst.mm.toFixed(1)} mm >= 10 mm, robots vs station and robot vs robot (${worst.where}, t = ${worst.t})`);
  const good = r.meta.boxes.filter((b) => b.dest === "ok"), rej = r.meta.boxes.filter((b) => b.dest === "ng");
  ok(good.every((b) => b.fill.every((f, i) => f === RECIPE[i]) && b.lid === "pressed"), `${id}: fail-safe, only boxes filled by the recipe with a pressed lid in the good tote (${good.map((b) => b.id + 1).join(",") || "none"})`);
  ok(rej.every((b) => b.fill.some((f, i) => f !== RECIPE[i]) && b.lid === null), `${id}: every box in the reject tote really breaks the recipe and has no lid`);
  // the box on the shuttle is shared: robot A only works in the box at S1 when it is clamped and the shuttle stands at S1,
  // robot B only puts a box down at S1 when robot A is away, and the two robots are never both over S1
  const fA = r.frames.find((f) => { const t = tcpOf(f.qA, ROBOTS.A); return near(t, 0) && t[2] < SHUTTLE.nest + 0.05 && (f.act.shA > 0.02 || f.act.clamp < 0.8); });
  ok(!fA, `${id}: robot A lowers into the box only at S1 with the box clamped${fA ? ` (t = ${fA.t})` : ""}`);
  const fB = r.frames.find((f) => near(tcpOf(f.qA, ROBOTS.A), 0, 0.15) && near(tcpOf(f.qB, ROBOTS.B), 0, 0.15));
  ok(!fB, `${id}: robots A and B are never over S1 at the same time${fB ? ` (t = ${fB.t})` : ""}`);
  const fL = r.frames.find((f) => { const t = tcpOf(f.qB, ROBOTS.B); return near(t, 1) && t[2] < SHUTTLE.nest + 0.06 && f.act.shA < 0.98; });
  ok(!fL, `${id}: robot B lowers a lid only onto a box standing at S2${fL ? ` (t = ${fL.t})` : ""}`);
}
const N = runs.normal.meta;
ok(N.completed && N.good === 4 && N.reject === 0, `normal: 4 boxes, GOOD ${N.good} / REJECT ${N.reject}`);
ok(N.cycleTime > 18 && N.cycleTime < 32, `normal: cycle time ${N.cycleTime} s per box`);
const Wr = runs.wrong;
ok(Wr.meta.good === 3 && Wr.meta.reject === 1 && Wr.meta.boxes[1].dest === "ng" && Wr.meta.boxes[1].fill[4] === "dark", `wrong: GOOD ${Wr.meta.good} / REJECT ${Wr.meta.reject}, box 2 rejected with a dark praline in cavity 5`);
ok(Wr.events.some((e) => /camera -BF1: box 2 NG - cavity 5: dark \(recipe milk\)/.test(e.text)), "wrong: the camera names the wrong cavity");
const Em = runs.empty;
const box3 = Em.meta.boxes[2];
ok(Em.meta.cycles === 2 && /refill/.test(Em.meta.hold || "") && box3.state === "nest" && box3.fill.filter(Boolean).length > 0 && box3.fill.filter(Boolean).length < 8, `empty: 2 boxes done, box 3 half full on the shuttle, cell waits (${Em.meta.hold})`);
ok(Em.events.some((e) => /ruby magazine empty, refill \(amber\)/.test(e.text)), "empty: the PLC asks for a refill with the amber lamp");
const Lj = runs.lidjam.meta;
ok(/SL\.push/.test(Lj.hold || "") && Lj.cycles === 1 && Lj.boxes[1].state === "nest" && Lj.boxes[1].lid === null, `lidjam: lid separator timeout, box 2 waits at S2 without a lid (${Lj.hold})`);
const Cu = runs.curtain;
const iStop = Cu.events.find((e) => /LC_CLEAR off/.test(e.text)).t;
const fs = Cu.frames.filter((f) => f.t > iStop + 0.1 && f.t < iStop + 1.1);
ok(fs.length > 50 && fs.every((f) => ["qA", "qB"].every((k) => f[k].every((v, j) => Math.abs(v - fs[0][k][j]) < 1e-6)) && Math.abs(f.act.pusher - fs[0].act.pusher) < 1e-6), "curtain: both robots and the out pusher stand still while the light curtain is broken");
ok(Cu.meta.completed && Cu.meta.good === 4, `curtain: resumes after RESET and finishes, GOOD ${Cu.meta.good}`);

console.log(`\n${n - fails}/${n} checks passed${perturb ? " (perturbed: camera verdict ignored)" : ""}`);
process.exit(fails ? 1 : 0);
