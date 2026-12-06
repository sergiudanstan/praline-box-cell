// Offline path planner for the two T3s. Per target: elbow + tool yaw (robot B's yaw is fixed by the part
// orientation); per move: up to two via points at travel height; wait poses chosen against the other robot's
// moves (robot A moves while B waits and the other way round). Maximises the minimum clearance of js/clearance.js.
// Writes js/routes.js.  Usage: node tools/plan_paths.mjs   (a few minutes)
import { writeFileSync } from "node:fs";
const root = new URL("../js/", import.meta.url).href;
const K = await import(root + "kin.js"), L = await import(root + "layout.js"), C = await import(root + "clearance.js"), S = await import(root + "sim.js");
const { ROBOTS } = L;
const D2R = Math.PI / 180, YAWS = [-150, -120, -90, -60, -30, 0, 30, 60, 90, 120, 150, 180].map((d) => d * D2R);
const work = (pr) => pr.low;
const clrA = (q, qB = null, heldA = null) => C.clearanceAt(q, qB, { heldA, workZone: work });
const clrB = (q, qA = null, heldB = null) => C.clearanceAt(qA, q, { heldB, workZone: work });
const clr = (id, q, other = null, held = null) => (id === "A" ? clrA(q, other, held) : clrB(q, other, held));
const zEnd = (R) => R.zSafe - R.tool.off[2];
const atZ = (R, q) => { const v = q.slice(); v[2] = Math.min(0, zEnd(R) - R.zTop); return v; };
function vertical(R, q) { const out = [], top = atZ(R, q)[2]; for (let k = 0; k <= 8; k++) { const v = q.slice(); v[2] = q[2] + (top - q[2]) * k / 8; out.push(v); } return out; }
function horiz(qa, qb) { const seg = K.ptp(qa, qb, [0, 1, 3]); const out = []; for (let k = 0; k <= 30; k++) out.push(K.evalSeg(seg, seg.T * k / 30)); return out; }
const minOver = (id, qs, other, held) => Math.min(...qs.map((q) => clr(id, q, other, held).mm));
const held = (id, from, to) => id === "A" ? (/^mag/.test(from) && /^cav/.test(to) ? "praline" : null) : (from === "boxmag" ? "box" : from === "lidmag" ? "lid" : null);

const pts = { A: {}, B: {} }, Q = { A: {}, B: {} };
// ---------------------------------------------------------------- 1. targets
for (const id of ["A", "B"]) {
  const R = ROBOTS[id], T = S.targets(id);
  for (const [key, p] of Object.entries(T)) {
    if (/^wait/.test(key)) continue;
    let best = null;
    for (const e of [-1, 1]) for (const yaw of S.yawChoices(id, key) || YAWS) {
      const q = K.ikTool(p, yaw, e, R); if (!q || !K.withinLimits(q, R, 1e-6)) continue;
      const c = minOver(id, vertical(R, q), null, null);
      if (!best || c > best.c + 0.5) best = { c, q, yaw, e };
    }
    if (!best) throw new Error(`${id} ${key} unreachable`);
    pts[id][key] = [+best.yaw.toFixed(4), best.e]; Q[id][key] = best.q;
    console.log(id, key.padEnd(7), `elbow ${best.e} yaw ${(best.yaw / D2R).toFixed(0)} deg, descent ${best.c.toFixed(1)} mm`);
  }
}
// ---------------------------------------------------------------- 2. moves (without wait poses) and their via points
const movesOf = (id) => id === "A"
  ? [...[0, 1, 2].flatMap((f) => [...Array(8).keys()].flatMap((i) => [[`mag${f}`, `cav${i}`], [`cav${i}`, `mag${f}`]]))]
  : [["boxmag", "S1box"], ["lidmag", "S2lid"]];
const vias = { A: {}, B: {} };
const viaQ = (id, v) => S.qVia(id, v);
function bestRoute(id, qa, qb, hd, other) {
  const R = ROBOTS[id];
  const direct = minOver(id, horiz(qa, qb), other, hd);
  if (direct >= 15) return { c: direct, via: [] };
  let pick = { c: direct, via: [] };
  for (let x = -0.70; x <= 0.20; x += 0.04) for (let y = -0.36; y <= 0.36; y += 0.04) {
    if (Math.hypot(x - R.x, y - R.y) > 0.39 || Math.hypot(x - R.x, y - R.y) < 0.16) continue;
    for (const yo of [0, 1.2, -1.2, Math.PI]) for (const e of [-1, 1]) {
      const v = [+x.toFixed(3), +y.toFixed(3), +(Math.atan2(y - R.y, x - R.x) + yo).toFixed(3), e], q = viaQ(id, v);
      if (!q || !K.withinLimits(q, R, 1e-6)) continue;
      const c1 = minOver(id, horiz(qa, q), other, hd); if (c1 <= pick.c + 0.5) continue;
      const c = Math.min(c1, minOver(id, horiz(q, qb), other, hd));
      if (c > pick.c + 0.5) pick = { c, via: [v] };
    }
  }
  return pick;
}
// ---------------------------------------------------------------- 3. wait poses: against the other robot's targets
function waitFor(id) {
  const R = ROBOTS[id], oid = id === "A" ? "B" : "A", others = Object.values(Q[oid]).map((q) => atZ(ROBOTS[oid], q)).concat(Object.values(Q[oid]));
  let best = null;
  for (let x = -0.75; x <= 0.10; x += 0.03) for (let y = -0.38; y <= 0.38; y += 0.03) {
    const d = Math.hypot(x - R.x, y - R.y); if (d > 0.39 || d < 0.16) continue;
    for (const yo of [0, 1.57, -1.57, 3.14]) for (const e of [-1, 1]) {
      const q = K.ik([x, y, zEnd(R), Math.atan2(y - R.y, x - R.x) + yo], e, R); if (!q || !K.withinLimits(q, R, 1e-6)) continue;
      const c = Math.min(clr(id, q).mm, ...others.map((o) => clr(id, q, o).mm));
      if (!best || c > best.c + 0.5) best = { c, q, x, y, yaw: Math.atan2(y - R.y, x - R.x) + yo, e };
    }
  }
  console.log(`wait${id}: (${best.x.toFixed(2)}, ${best.y.toFixed(2)}) elbow ${best.e}, ${best.c.toFixed(1)} mm from the structure and robot ${oid}'s targets`);
  return best;
}
const wait = { A: waitFor("A"), B: waitFor("B") };
for (const id of ["A", "B"]) { pts[id][`wait${id}`] = [+wait[id].yaw.toFixed(4), wait[id].e]; Q[id][`wait${id}`] = wait[id].q; }
const waitXY = { A: [wait.A.x, wait.A.y], B: [wait.B.x, wait.B.y] };
// ---------------------------------------------------------------- 4. all moves, with the other robot parked at its wait pose
const allMoves = {
  A: [...movesOf("A"), ...[0, 1, 2].map((f) => ["waitA", `mag${f}`]), ["cav7", "waitA"]],
  B: [...movesOf("B"), ["waitB", "boxmag"], ["S1box", "waitB"], ["waitB", "lidmag"], ["S2lid", "waitB"]],
};
for (const id of ["A", "B"]) {
  const R = ROBOTS[id], other = Q[id === "A" ? "B" : "A"][`wait${id === "A" ? "B" : "A"}`];
  let worst = Infinity;
  for (const [a, b] of allMoves[id]) {
    const r = bestRoute(id, atZ(R, Q[id][a]), atZ(R, Q[id][b]), held(id, a, b), other);
    if (r.via.length) vias[id][`${a}>${b}`] = r.via;
    worst = Math.min(worst, r.c);
    if (r.c < 12) console.log(`  ${id} ${a}>${b}: ${r.c.toFixed(1)} mm${r.via.length ? " via " + JSON.stringify(r.via) : ""}`);
  }
  console.log(`robot ${id}: ${allMoves[id].length} moves, worst ${worst.toFixed(1)} mm`);
}
writeFileSync(new URL("../js/routes.js", import.meta.url), `// Generated by tools/plan_paths.mjs - do not edit by hand.
// pts: target -> [tool yaw (rad), elbow]; vias: "from>to" -> [[x, y, yaw, elbow], ...] at travel height; wait: wait-pose positions.
export const ROUTES = ${JSON.stringify({ A: { pts: pts.A, vias: vias.A, wait: waitXY.A }, B: { pts: pts.B, vias: vias.B, wait: waitXY.B } })};
`);
console.log("wrote js/routes.js");
