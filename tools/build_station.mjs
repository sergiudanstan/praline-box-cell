// Builds assets/station.glb + assets/ports.json for the praline box cell from FabKit catalogue parts
// (assets/components, CC BY 4.0) and a few nodes of the FabKit M1 machine model (stack light, E-stop,
// buttons, dump valve, totes; CC BY 4.0). Usage: node tools/build_station.mjs <FabKit_M1_machine.glb>
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, prune, meshopt, weld, mergeDocuments, unpartition } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";
import { writeFileSync, readFileSync } from "node:fs";
import { PLATE, SHUTTLE, S, MAGS, BOXMAG, LIDMAG, PRESS, PUSHER, CAMERA, CURTAIN, CABINET, MANIFOLDS, FRL, TOTES, ROBOTS, BOX, deg } from "../js/layout.js";

const src = process.argv[2];
if (!src) { console.error("usage: node tools/build_station.mjs <FabKit_M1_machine.glb>"); process.exit(2); }
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
const doc = await io.read(src);
const zup = doc.getRoot().listNodes().find((n) => n.getName() === "ZupToYup");
const inst = (n) => n.getName().replace(/\/.*$/, "");
const qMul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qRot = (q, v) => { const p = qMul(qMul(q, [...v, 0]), [-q[0], -q[1], -q[2], q[3]]); return [p[0], p[1], p[2]]; };
const qAx = (ax, d) => { const h = d * deg / 2, s = Math.sin(h); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(h)]; };
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const I = [0, 0, 0, 1];

// ---------------------------------------------------------------- 1. FabKit M1 nodes we keep, and where they go
// rigid move per instance: [rotation about z (deg), pivot, translation]
const KEEP = {
  stack: [0, [-0.38, 0.146, 0.44], [CABINET.x + 0.12, CABINET.y, 0.30]],          // on top of the cabinet
  dv: [0, [-0.406, 0.10, 0.325], [FRL.x + 0.09, FRL.y, 0.07]],                     // dump valve next to the FRL
  estop: [0, [0.33, -0.2, 0], [0.70, -0.28, 0]], buttons: [0, [0.2, -0.2, 0], [0.70, -0.12, 0]],
  tote: [0, [-0.27, -0.04, 0], [TOTES.ok[0], TOTES.ok[1], 0]], bin_r: [0, [-0.434, -0.04, 0], [TOTES.ng[0], TOTES.ng[1], 0]],
};
const isFastener = (s) => /^(F\d{3}_|N\d{3}_|tie_)/.test(s);
function aabb(n) {
  const mesh = n.getMesh(); if (!mesh) return null; const m = n.getMatrix(), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const prim of mesh.listPrimitives()) { const a = prim.getAttribute("POSITION"), mn = a.getMin([]), mx = a.getMax([]);
    for (const x of [mn[0], mx[0]]) for (const y of [mn[1], mx[1]]) for (const z of [mn[2], mx[2]]) { const w = [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], w[k]); hi[k] = Math.max(hi[k], w[k]); } } }
  return { lo, hi, vol: (hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2]) };
}
const boxes = [];
for (const n of zup.listChildren()) { const s = n.getName(); if (isFastener(s) || s.startsWith("line_") || ["plate", "table"].includes(inst(n))) continue; const b = aabb(n); if (b) boxes.push({ inst: inst(n), ...b }); }
const owner = (n) => { const c = n.getTranslation(); let best = null; for (const b of boxes) if ([0, 1, 2].every((k) => c[k] >= b.lo[k] - 0.004 && c[k] <= b.hi[k] + 0.004) && (!best || b.vol < best.vol)) best = b; return best; };
let kept = 0;
for (const n of [...zup.listChildren()]) {
  const s = n.getName(); let i = inst(n);
  if (isFastener(s)) { const o = owner(n); i = o ? o.inst : null; }
  if (s === "con_W12/base") i = "stack"; if (s === "con_W16/base") i = "dv";
  if (!i || !KEEP[i] || s.startsWith("line_")) { n.dispose(); continue; }
  const [rz, pivot, to] = KEEP[i], q = qAx([0, 0, 1], rz), p = n.getTranslation(), rel = [p[0] - pivot[0], p[1] - pivot[1], p[2] - pivot[2]];
  n.setTranslation(add(qRot(q, rel), to)); n.setRotation(qMul(q, n.getRotation())); kept++;
}

// ---------------------------------------------------------------- 2. catalogue parts
const COMP = new URL("../assets/components/", import.meta.url), PORTS = {}, placed = [];
async function part(name, file, pos, q = I, opts = {}) {
  const pdoc = await io.read(new URL(`${file}.glb`, COMP).pathname);
  const spec = JSON.parse(readFileSync(new URL(`${file}.json`, COMP), "utf8"));
  const map = mergeDocuments(doc, pdoc);
  const pz = pdoc.getRoot().listNodes().find((n) => n.getName() === "ZupToYup");
  for (const pn of pz.listChildren()) {
    const n = map.get(pn), link = pn.getName(), sc = opts.scale || [1, 1, 1];
    n.setTranslation(add(pos, qRot(q, pn.getTranslation()))); n.setRotation(qMul(q, pn.getRotation())); if (opts.scale) n.setScale(sc);
    const joint = (spec.joints || []).find((j) => j.child === link);
    n.setName(`${name}/${link}`);
    n.setExtras({ comp: file, link, ...(opts.group ? { group: opts.group } : {}), ...(joint ? { axis: qRot(q, joint.axis), lim: joint.limits } : {}) });
    zup.addChild(n);
  }
  for (const pt of spec.ports || []) if (["pneumatic", "signal"].includes(pt.kind)) {
    const pp = pt.position_m || pt.frame?.origin_m; if (!pp) continue; const sc = opts.scale || [1, 1, 1];
    PORTS[`${name}.${pt.name}`] = { p: add(pos, qRot(q, [pp[0] * sc[0], pp[1] * sc[1], pp[2] * sc[2]])).map((v) => +v.toFixed(5)), ...(opts.group ? { group: opts.group } : {}) };
  }
  map.get(pz).dispose(); map.get(pdoc.getRoot().listScenes()[0]).dispose();
  placed.push(name);
}
const toX = I, toNegY = qAx([0, 0, 1], -90), down = qAx([1, 0, 0], 180);
const pushX = qAx([0, 1, 0], -90), pushNegX = qAx([0, 1, 0], 90), pushNegY = qAx([1, 0, 0], -90), pushY = qAx([1, 0, 0], 90);
// box shuttle: rail along x, two ISO 15552 32x200 in tandem in front of it (B rides on A's rod)
await part("rail", "profile_rail_guide_15_L960", [SHUTTLE.railX, SHUTTLE.y, 0], I);
await part("shA", "cylinder_iso15552_32_S200", [SHUTTLE.cylRearX, SHUTTLE.cylY, SHUTTLE.cylZ], toX);
await part("shB", "cylinder_iso15552_32_S200", [SHUTTLE.cylRearX + SHUTTLE.rodRet, SHUTTLE.cylY, SHUTTLE.cylZ], toX, { group: "shB" });
// box clamps on the carriage, along x at the box ends (contact at 22 mm)
const [s1x, s1y] = S(0), cz = SHUTTLE.nest + BOX.H / 2;
await part("clampL", "guided_cylinder_v2_16_S25", [s1x - BOX.L / 2 - 0.022 - 0.069, s1y, cz], pushX, { group: "fix" });
await part("clampR", "guided_cylinder_v2_16_S25", [s1x + BOX.L / 2 + 0.022 + 0.069, s1y, cz], pushNegX, { group: "fix" });
// flavour magazines: escapements (guided 16x50) push +x from under the tube to the pick nest
for (const [i, m] of MAGS.entries()) await part(`esc${i}`, "guided_cylinder_v2_16_S50", [m.x - 0.017 - 0.094, m.y, m.z + 0.009], pushX);
// box and lid separators (guided 16x100) push +x out of the stacks
await part("boxSep", "guided_cylinder_v2_16_S100", [BOXMAG.x - BOX.W / 2 - 0.144, BOXMAG.y, BOXMAG.z + 0.012], pushX);
await part("lidSep", "guided_cylinder_v2_16_S100", [LIDMAG.x - BOX.W / 2 - 0.144, LIDMAG.y, LIDMAG.z + 0.003], pushX);
// C-frame lid press over S3: 40x80 column right of S3, 40x80 cantilever beam, guided 25x50 pointing down
const [s3x] = S(2);
await part("pressCol", "profile_slot8_v2_40x80_L500", [PRESS.column[0], PRESS.column[1], 0], qAx([0, 0, 1], 90), { scale: [1, 1, PRESS.beam[1] / 0.5] });
await part("pressBeam", "profile_slot8_v2_40x80_L200", [PRESS.beamX[0], 0, (PRESS.beam[0] + PRESS.beam[1]) / 2], qMul(qAx([1, 0, 0], 90), qAx([0, 1, 0], 90)), { scale: [1, 1, (PRESS.beamX[1] - PRESS.beamX[0]) / 0.2] });
await part("press", "guided_cylinder_v2_25_S50", [s3x, 0, PRESS.beam[0]], I);
// out pusher behind S3 (ISO 15552 32x100 pointing -y)
await part("pusher", "cylinder_iso15552_32_S100", [PUSHER.x, PUSHER.rearY, PUSHER.z], toNegY);
// diverter blade drive in the gap between the two totes (guided 16x25 pushing +y on the blade lever)
await part("diverter", "guided_cylinder_v2_16_S25", [(TOTES.ok[0] + TOTES.ng[0]) / 2, -0.215, 0.028], pushY);
// box check camera behind S2 on a 20x20 post
const [s2x] = S(1);
await part("camPost", "profile_slot6_20x20_L500", [CAMERA.x, CAMERA.y + 0.03, 0], I, { scale: [1, 1, (CAMERA.z + 0.03) / 0.5] });
await part("cam", "smart_camera_VC1", [CAMERA.x, CAMERA.y, CAMERA.z], qAx([1, 0, 0], CAMERA.tilt));
await part("camBr", "camera_bracket_v2_S", [CAMERA.x, CAMERA.y + 0.02, CAMERA.z - 0.02], qAx([0, 0, 1], 180));
// light curtain in front of the totes (posts facing each other along x)
await part("lcTX", "safety_light_curtain_v2_TX-450", [CURTAIN.x0, CURTAIN.y, 0], qAx([0, 0, 1], -90));
await part("lcRX", "safety_light_curtain_v2_RX-450", [CURTAIN.x1, CURTAIN.y, 0], qAx([0, 0, 1], 90));
// valve manifolds (A: 8 stations, B: 6 stations) with their valves; FRL; control cabinet with PLC, PSU, MCB
const VA = ["18-S", "18-S", "18-S", "18-S", "18-S", "18-S", "18-S", "18-S"], VB = ["18-53C", "18-S", "18-S", "18-D", "18-D"];
await part("mvA", "valve_manifold_iso15407_v2_18_S8", [MANIFOLDS.A[0], MANIFOLDS.A[1], 0.006], qAx([0, 0, 1], 180));
for (let k = 0; k < 8; k++) await part(`qm${k + 1}`, `valve_52_iso15407_v2_${VA[k]}`, [MANIFOLDS.A[0] + 0.0665 - 0.019 * k, MANIFOLDS.A[1], 0.042], qAx([0, 0, 1], 180));
await part("mvB", "valve_manifold_iso15407_v2_18_S6", [MANIFOLDS.B[0], MANIFOLDS.B[1], 0.006], qAx([0, 0, 1], 180));
for (let k = 0; k < 5; k++) await part(`qm${k + 9}`, `valve_52_iso15407_v2_${VB[k]}`, [MANIFOLDS.B[0] + 0.048 - 0.019 * k, MANIFOLDS.B[1], 0.042], qAx([0, 0, 1], 180));
await part("blankB", "valve_blank_plate_v2_18", [MANIFOLDS.B[0] + 0.048 - 0.019 * 5, MANIFOLDS.B[1], 0.042], qAx([0, 0, 1], 180));
await part("silA", "silencer_v2_G1-8", [MANIFOLDS.A[0] + 0.10, MANIFOLDS.A[1] + 0.013, 0.014], qAx([0, 0, 1], -90));
await part("frl", "frl_unit_v2_G1-4", [FRL.x, FRL.y, 0.09], I);
await part("cab", "enclosure_v2_400x300x210", [CABINET.x, CABINET.y, 0], qAx([0, 0, 1], 0));
await part("plc", "plc_compact_v2_16DI-16DO-8DI", [CABINET.x - 0.04, CABINET.y + 0.08, 0.16], I);
await part("psu", "psu_24v_v2_5A", [CABINET.x - 0.14, CABINET.y + 0.08, 0.16], I);
await part("mcb", "mcb_v2_C6", [CABINET.x - 0.18, CABINET.y + 0.08, 0.16], I);
// robot tools in tool coordinates (shaft end = origin, z down): A = gripper 16 + flat fingers, B = gripper 25 + wide flat fingers
await part("gA", "parallel_gripper_v2_16", [0, 0, -0.025], down, { group: "toolA" });
// finger centres (jaws closed, q = 0) so that the grip faces touch the part at the closing stroke the simulator uses
for (const s of [-1, 1]) await part(`gAf${s > 0 ? "R" : "L"}`, "gripper_finger_v2_16-flat", [s * 0.023, 0, -0.025 - 0.0665], qMul(down, qAx([0, 0, 1], s > 0 ? 180 : 0)), { group: s < 0 ? "toolA_jl" : "toolA_jr" });
await part("gB", "parallel_gripper_v2_25", [0, 0, -0.025], down, { group: "toolB" });
for (const s of [-1, 1]) await part(`gBf${s > 0 ? "R" : "L"}`, "gripper_finger_v2_25-flat", [s * 0.0495, 0, -0.025 - 0.099], qMul(down, qAx([0, 0, 1], s > 0 ? 180 : 0)), { group: s < 0 ? "toolB_jl" : "toolB_jr" });
// table frame: slot-8 40x40 profiles
const L = PLATE.legH, hx = PLATE.w / 2 - 0.02, hy = PLATE.d / 2 - 0.02; let t = 0;
for (const x of [-hx, hx]) for (const y of [-hy, hy]) await part(`leg${t++}`, "profile_slot8_v2_40x40_L1000", [x, y, -PLATE.t - L], I, { scale: [1, 1, L] });
for (const [i, z] of [-0.02 - PLATE.t, -0.75].entries()) {
  for (const y of [-hy, hy]) await part(`railX${i}${y > 0 ? "b" : "f"}`, "profile_slot8_v2_40x40_L1000", [-hx + 0.02, y, z], qAx([0, 1, 0], 90), { scale: [1, 1, 2 * hx - 0.04] });
  for (const x of [-hx, hx]) await part(`railY${i}${x > 0 ? "r" : "l"}`, "profile_slot8_v2_40x40_L1000", [x, -hy + 0.02, z], qAx([1, 0, 0], -90), { scale: [1, 1, 2 * hy - 0.04] });
}
// ---------------------------------------------------------------- 3. compress and write
await doc.transform(unpartition(), prune(), dedup(), weld(), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
writeFileSync(new URL("../assets/station.glb", import.meta.url), await io.writeBinary(doc));
writeFileSync(new URL("../assets/ports.json", import.meta.url), JSON.stringify(PORTS) + "\n");
console.log(`station.glb: ${kept} FabKit M1 nodes kept, ${placed.length} catalogue instances`);
