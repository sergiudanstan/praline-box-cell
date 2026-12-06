// Coarse clearance model: the two T3s (links, tool, held part) as vertical prisms, against station boxes and each other.
import { ROBOTS, MAGS, BOXMAG, LIDMAG, CAMERA, PRESS, PUSHER, CHUTE, CURTAIN, CABINET, MANIFOLDS, SHUTTLE, S, BOX, FRL } from "./layout.js";
import { fk } from "./kin.js";

const bx = (name, x0, y0, z0, x1, y1, z1) => [name, [x0, y0, z0], [x1, y1, z1]];
export const OBSTACLES = [
  ...MAGS.map((m) => bx(`magazine ${m.flavour}`, m.x - 0.017, m.y - 0.017, 0, m.x + 0.017, m.y + 0.017, m.tubeTop)),
  ...MAGS.map((m) => bx(`escapement ${m.flavour}`, m.x - 0.10, m.y - 0.025, 0, m.x - 0.015, m.y + 0.025, m.z + 0.03)),
  bx("box magazine", BOXMAG.x - 0.045, BOXMAG.y - 0.078, 0, BOXMAG.x + 0.045, BOXMAG.y + 0.078, BOXMAG.z + BOXMAG.n * BOX.H),
  bx("box separator", BOXMAG.x - 0.20, BOXMAG.y - 0.03, 0, BOXMAG.x - 0.045, BOXMAG.y + 0.03, BOXMAG.z + 0.03),
  bx("lid magazine", LIDMAG.x - 0.045, LIDMAG.y - 0.078, 0, LIDMAG.x + 0.045, LIDMAG.y + 0.078, LIDMAG.z + 0.06),
  bx("lid separator", LIDMAG.x - 0.20, LIDMAG.y - 0.03, 0, LIDMAG.x - 0.045, LIDMAG.y + 0.03, LIDMAG.z + 0.02),
  bx("camera and post", CAMERA.x - 0.035, CAMERA.y - 0.045, 0, CAMERA.x + 0.035, CAMERA.y + 0.02, CAMERA.z + 0.04),
  bx("press column", PRESS.column[0] - 0.02, PRESS.column[1] - 0.04, 0, PRESS.column[0] + 0.02, PRESS.column[1] + 0.04, PRESS.beam[1]),
  bx("press beam and cylinder", PRESS.beamX[0], -0.035, PRESS.padUp, PRESS.beamX[1], 0.035, PRESS.beam[1]),
  bx("out pusher", PUSHER.x - 0.03, PUSHER.rearY - 0.20, 0, PUSHER.x + 0.03, PUSHER.rearY, PUSHER.z + 0.03),
  bx("FRL and dump valve", FRL.x - 0.06, FRL.y - 0.04, 0, FRL.x + 0.12, FRL.y + 0.04, 0.16),
  bx("chute", S(2)[0] - 0.12, CHUTE.y1, 0, S(2)[0] + 0.12, CHUTE.y0, CHUTE.z0),
  bx("light curtain left", CURTAIN.x0 - 0.02, CURTAIN.y - 0.025, 0, CURTAIN.x0 + 0.02, CURTAIN.y + 0.025, 0.52),
  bx("light curtain right", CURTAIN.x1 - 0.02, CURTAIN.y - 0.025, 0, CURTAIN.x1 + 0.02, CURTAIN.y + 0.025, 0.52),
  bx("cabinet", CABINET.x - 0.20, CABINET.y - 0.105, 0, CABINET.x + 0.20, CABINET.y + 0.105, 0.30),
  bx("manifold A", MANIFOLDS.A[0] - 0.10, MANIFOLDS.A[1] - 0.05, 0, MANIFOLDS.A[0] + 0.115, MANIFOLDS.A[1] + 0.05, 0.09),
  bx("manifold B", MANIFOLDS.B[0] - 0.08, MANIFOLDS.B[1] - 0.05, 0, MANIFOLDS.B[0] + 0.08, MANIFOLDS.B[1] + 0.05, 0.09),
  bx("shuttle cylinders", SHUTTLE.cylRearX, SHUTTLE.cylY - 0.025, 0, 0.32, SHUTTLE.cylY + 0.025, SHUTTLE.cylZ + 0.025),
  ...Object.values(ROBOTS).map((R) => {
    const c = Math.cos(R.face), s = Math.sin(R.face), pts = [[-0.165, -0.09], [0.065, -0.09], [-0.165, 0.09], [0.065, 0.09]].map(([u, v]) => [R.x + u * c - v * s, R.y + u * s + v * c]);
    return bx(`riser ${R.id}`, Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), 0, Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1])), R.riser);
  }),
];
function segRect(a, b, lo, hi) {
  let best = Infinity;
  for (let i = 0; i <= 16; i++) { const s = i / 16, p = [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s]; best = Math.min(best, Math.hypot(Math.max(lo[0] - p[0], 0, p[0] - hi[0]), Math.max(lo[1] - p[1], 0, p[1] - hi[1]))); }
  return best;
}
function segSeg(a, b, c, d) {
  let best = Infinity;
  for (let i = 0; i <= 12; i++) { const s = i / 12, p = [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s]; const dx = d[0] - c[0], dy = d[1] - c[1], L = dx * dx + dy * dy;
    const u = L ? Math.max(0, Math.min(1, ((p[0] - c[0]) * dx + (p[1] - c[1]) * dy) / L)) : 0; best = Math.min(best, Math.hypot(p[0] - c[0] - u * dx, p[1] - c[1] - u * dy)); }
  return best;
}
const vgap = (a, b) => Math.max(0, a.z0 - b.z1, b.z0 - a.z1);
// held: null | "praline" | "box" | "lid"
export function prisms(q, R, held = null) {
  const k = fk(q, R), Rz = R.riser, j3 = k.tcp, ze = k.tcp[2];
  const u = [(j3[0] - k.j2[0]) / R.L2, (j3[1] - k.j2[1]) / R.L2], z2 = [Rz + R.arm2[0], Rz + R.arm2[1]];
  const tcpZ = ze + R.tool.off[2], wide = R.id === "B";
  const list = [
    { name: `${R.id} arm 1`, a: [R.x, R.y], b: k.j2, r: 0.039, z0: Rz + R.arm1[0], z1: Rz + R.arm1[1] },
    { name: `${R.id} arm 2 rear`, a: [k.j2[0] - u[0] * 0.048, k.j2[1] - u[1] * 0.048], b: [k.j2[0] + u[0] * 0.066, k.j2[1] + u[1] * 0.066], r: 0.0647, z0: z2[0], z1: z2[1] },
    { name: `${R.id} arm 2 front`, a: [k.j2[0] + u[0] * 0.066, k.j2[1] + u[1] * 0.066], b: j3, r: 0.048, z0: z2[0], z1: z2[1] },
    { name: `${R.id} shaft`, a: j3, b: j3, r: 0.010, z0: ze, z1: ze + R.shaftLen },
    { name: `${R.id} gripper`, a: j3, b: j3, r: wide ? 0.050 : 0.031, z0: tcpZ + 0.02, z1: ze, tool: true },
    { name: `${R.id} fingers`, a: j3, b: j3, r: wide ? 0.046 : 0.020, z0: tcpZ - 0.008, z1: tcpZ + 0.02, tool: true, low: true },
  ];
  if (held) { const r = held === "praline" ? 0.014 : 0.081, h = held === "praline" ? 0.009 : held === "box" ? 0.012 : 0.003; list.push({ name: `${R.id} ${held}`, a: j3, b: j3, r, z0: tcpZ - h, z1: tcpZ + h, tool: true, low: true }); }
  return list;
}
// near a work point (pick / place) the tool may touch the fixture there: such pairs are skipped
export function clearanceAt(qA, qB, opt = {}) {
  let best = { mm: Infinity, where: "" };
  const lists = [];
  if (qA) lists.push(prisms(qA, ROBOTS.A, opt.heldA));
  if (qB) lists.push(prisms(qB, ROBOTS.B, opt.heldB));
  for (const L of lists) for (const pr of L) for (const b of OBSTACLES) {
    if (pr.tool && opt.workZone && opt.workZone(pr, b)) continue;
    if (b[0].startsWith("riser") && b[0].endsWith(pr.name[0])) continue;
    const d = Math.hypot(Math.max(0, segRect(pr.a, pr.b, b[1], b[2]) - pr.r), Math.max(0, b[1][2] - pr.z1, pr.z0 - b[2][2])) * 1000;
    if (d < best.mm) best = { mm: d, where: `${pr.name} - ${b[0]}` };
  }
  if (lists.length === 2) for (const a of lists[0]) for (const b of lists[1]) {
    const d = Math.hypot(Math.max(0, segSeg(a.a, a.b, b.a, b.b) - a.r - b.r), vgap(a, b)) * 1000;
    if (d < best.mm) best = { mm: d, where: `${a.name} - ${b.name}` };
  }
  return best;
}
