// Praline box cell: replays simulated runs (two Epson T3s, pneumatic feeders, box shuttle, camera, lid press) in the browser.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { ROBOTS, SHUTTLE, S as STN, BOX, LID, PRALINE, RECIPE, MAGS, BOXMAG, LIDMAG, PRESS, PUSHER, CHUTE, TOTES, CAMERA, CABINET, MANIFOLDS, FRL, PLATE, deg } from "./layout.js";
import { fk, tcpOf } from "./kin.js";
import { simulate, FRAME_DT } from "./sim.js";
import { PLC_IO, ROBOT_IO, IO_NAMES, IO_INFO, STEPS, PROGRAM_A, PROGRAM_B, RUNS, PARTS, QUIZ, VALVES, ACTUATORS, TUBES, SUPPLY_INFO } from "./data.js";
import { createIso, pidSvg } from "./iso.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const COL = { air: 0x22d3ee, exh: 0xc084fc, vent: 0x5c5048, trap: 0xfb923c, sig: 0x4ade80, p24: 0xfacc15, m0: 0x60a5fa, off: 0x3a322c };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const IOI = Object.fromEntries(IO_NAMES.map((n, i) => [n, i]));
const S = { run: null, frames: [], events: [], meta: null, t: 0, playing: false, speed: 1, air: false, elec: false, door: false, explode: 0,
  sel: null, quiz: 0, quizDone: new Set(), named: new Map(), objs: new Map(), pick: [], ghost: new Set(), lamps: [], tubes: {}, cables: {}, dyn: [], ports: {} };

// ------------------------------------------------------------------------------------------------ three
const canvas = $("c3d");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.NeutralToneMapping;
const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.8;
const sun = new THREE.DirectionalLight(0xffffff, 1.5); sun.position.set(2, 4, 3);
scene.add(sun, new THREE.HemisphereLight(0xfff1e6, 0x2a221c, 0.5), new THREE.GridHelper(5, 50, 0x3a322c, 0x27211d));
const camera = new THREE.PerspectiveCamera(36, 1, 0.01, 50);
const controls = new OrbitControls(camera, canvas); controls.enableDamping = true; controls.screenSpacePanning = true;
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
let world;
const Z2Y = (p) => world.localToWorld(V(...p));
const wpos = (obj, local = V()) => world.worldToLocal(obj.localToWorld(local.clone()));
new ResizeObserver(() => { const r = canvas.parentElement.getBoundingClientRect(); renderer.setSize(r.width, r.height, false); camera.aspect = r.width / Math.max(1, r.height); camera.updateProjectionMatrix(); }).observe(canvas.parentElement);

const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.1, ...o });
const M = {
  plate: mat(0x6f747a, { metalness: 0.5, roughness: 0.5 }), alu: mat(0xc9ced4, { metalness: 0.6, roughness: 0.35 }), aluDark: mat(0x3a4048, { metalness: 0.5, roughness: 0.4 }),
  t3White: mat(0xe9e8e3, { roughness: 0.5 }), t3Grey: mat(0x9aa0a6), t3Dark: mat(0x1d2125, { roughness: 0.6 }), t3Blue: mat(0x2350d8),
  chrome: mat(0xf2f4f6, { metalness: 1, roughness: 0.15 }), led: mat(0x7a3a05, { emissive: 0xff9020, emissiveIntensity: 0 }),
  acrylic: mat(0xdfe9f0, { transparent: true, opacity: 0.25, roughness: 0.05, depthWrite: false }), rubber: mat(0x1b1b1b, { roughness: 0.9 }),
  pom: mat(0xece8e0, { roughness: 0.6 }), pu: mat(0x2f6fd6, { roughness: 0.55 }), cable: mat(0x2b2f36, { roughness: 0.7 }), steel: mat(0xb8bcc2, { metalness: 0.8, roughness: 0.3 }),
  box: mat(0x4a2a1c, { roughness: 0.8 }), cup: mat(0xc9a24a, { metalness: 0.6, roughness: 0.35 }), lid: mat(0xc8a050, { metalness: 0.7, roughness: 0.3 }),
  dark: mat(0x2b1710, { roughness: 0.35 }), milk: mat(0x8a5434, { roughness: 0.4 }), ruby: mat(0xb8435f, { roughness: 0.35 }),
  flash: new THREE.MeshBasicMaterial({ color: 0xfff6d8, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
};
const FL = { dark: M.dark, milk: M.milk, ruby: M.ruby };
const ghostOf = (m) => { if (!m.userData.ghost) { const g = m.clone(); g.transparent = true; g.opacity = 0.09; g.depthWrite = false; g.emissive?.setHex(0); m.userData.ghost = g; } return m.userData.ghost; };
function register(obj, inst) {
  obj.userData.inst = inst; if (!S.objs.has(inst)) S.objs.set(inst, []); S.objs.get(inst).push(obj);
  obj.traverse((o) => { if (o.isMesh) { o.userData.inst = inst; S.pick.push(o); if (!inst.startsWith("line:")) S.ghost.add(o); } });
}
function box(w, d, h, m, x, y, z, parent) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, d, h), m); o.position.set(x, y, z); parent.add(o); return o; }
function boxZ(x0, y0, z0, x1, y1, z1, m, parent) { return box(x1 - x0, y1 - y0, z1 - z0, m, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, parent); }
function cyl(r, z0, z1, m, x, y, parent, seg = 32, open = false) { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, z1 - z0, seg, 1, open), m); o.rotation.x = Math.PI / 2; o.position.set(x, y, (z0 + z1) / 2); parent.add(o); return o; }
const group = (parent = world) => { const g = new THREE.Group(); parent.add(g); return g; };
function localBox(obj) {           // AABB of an object in the Z-up world frame
  const b = new THREE.Box3().setFromObject(obj), out = new THREE.Box3();
  for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) out.expandByPoint(world.worldToLocal(V(x, y, z)));
  return out;
}

// ------------------------------------------------------------------------------------------------ loading
const RB = {};         // robots: { A: { root, j1, j2, quill }, B: ... }
const GP = {};         // animation pivots
async function init() {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const prog = (e) => { if (e.total) $("loading").textContent = `Loading model ... ${Math.round(100 * e.loaded / e.total)} %`; };
  const [st, t3, ports] = await Promise.all([loader.loadAsync("./assets/station.glb", prog), loader.loadAsync("./assets/t3.glb"), fetch("./assets/ports.json").then((r) => r.json())]);
  S.ports = ports;
  scene.add(st.scene); world = st.scene.getObjectByName("ZupToYup");
  const jn = st.parser.json.nodes;
  for (const o of [...world.children]) {
    const a = st.parser.associations.get(o), name = a && a.nodes !== undefined ? jn[a.nodes].name : o.name;
    o.userData.name = name; S.named.set(name, o);
    o.traverse((m) => { if (m.isMesh) m.castShadow = true; });
    let inst = name.replace(/\/.*$/, "");
    if (/^[FN]\d{3}_/.test(inst)) inst = "fastener:" + inst;
    if (/^(leg|railX|railY)/.test(inst)) inst = "table";
    if (/^gAf/.test(inst)) inst = "gA"; if (/^gBf/.test(inst)) inst = "gB";
    register(o, inst);
  }
  buildPivots();
  for (const id of ["A", "B"]) buildRobot(t3, id);
  buildAdditions();
  findLamps();
  buildLines();
  for (const m of S.ghost) m.userData.mat0 = m.material;
  S.iso = createIso($("iso"), { onPick: (i) => select(i) });
  $("pidBody").innerHTML = pidSvg();
  setupUI(); setPreset("overview");
  $("loading").classList.add("hidden");
  await loadRun(RUNS[0].id);
  requestAnimationFrame(loop);
}

// ------------------------------------------------------------------------------------------------ pivots
// Moving links are re-parented under pivot groups; meshopt baked offsets into the node transforms, so
// translations go to pivots that start at the identity.
function buildPivots() {
  GP.shB = group(); GP.fix = group(); GP.toolA = group(); GP.toolB = group();
  const ax = {}, nodes = [...world.children];
  for (const o of nodes) {
    const e = o.userData, n = e.name || "";
    if (!n.includes("/") || !e.axis || n === "rail/carriage" || n === "cab/door") continue;
    const p = new THREE.Group(); p.userData.axis = V(...e.axis); (GP[e.group] || world).add(p); ax[n] = p;
  }
  const JAWS = { toolA_jl: "gA/jaw_l", toolA_jr: "gA/jaw_r", toolB_jl: "gB/jaw_l", toolB_jr: "gB/jaw_r" };
  for (const o of nodes) {
    const e = o.userData, n = e.name || "";
    let parent = null;
    if (ax[n]) parent = ax[n];
    else if (n === "rail/carriage") parent = GP.fix;
    else if (JAWS[e.group]) parent = ax[JAWS[e.group]];
    else if (e.group && GP[e.group]) parent = GP[e.group];
    if (parent) parent.attach(o);
  }
  GP.ax = ax;
}
const setAxis = (name, v) => { const p = GP.ax[name]; if (p) p.position.copy(p.userData.axis).multiplyScalar(v); };

// ------------------------------------------------------------------------------------------------ robots
function buildRobot(gltf, id) {
  const R = ROBOTS[id];
  const root = group(); root.position.set(R.x, R.y, R.riser); root.rotation.z = R.face;
  const j1 = new THREE.Group(); root.add(j1); const j2 = new THREE.Group(); j2.position.set(R.L1, 0, 0); j1.add(j2);
  const quill = group(); quill.add(GP[`tool${id}`]);
  const mats = { mat_0: M.t3White, mat_1: M.led, mat_2: M.t3Grey, mat_3: M.t3Dark, mat_4: M.t3Blue, mat_5: M.chrome };
  for (const [name, parent, pos] of [["NAUO1", root, [-0.145, 0, 0]], ["NAUO2", j1, [0, 0, 0.1923]], ["NAUO3", j2, [0.175, 0, 0.2392]], ["NAUO4", quill, [0, 0, 0.32]], ["NAUO5", j1, [0, 0, 0.4103]]]) {
    const o = gltf.scene.getObjectByName(name).clone();
    o.traverse((m) => { if (m.isMesh) { m.material = mats[m.material.name] || m.material; m.castShadow = true; } });
    o.position.set(...pos); o.quaternion.setFromAxisAngle(V(1, 0, 0), Math.PI / 2); o.scale.set(1, 1, 1); parent.add(o);
  }
  const riser = group(root); const Rz = R.riser, cx = -0.05;
  box(0.23, 0.18, 0.012, M.alu, cx, 0, -Rz + 0.006, riser); box(0.23, 0.18, 0.012, M.alu, cx, 0, -0.006, riser);
  for (const x of [cx - 0.095, cx + 0.095]) for (const y of [-0.07, 0.07]) box(0.04, 0.04, Rz - 0.024, M.alu, x, y, -Rz / 2, riser);
  register(riser, `riser${id}`);
  const ad = group(GP[`tool${id}`]); cyl(0.016, -0.025, 0, M.aluDark, 0, 0, ad);         // shaft clamp / gripper adapter
  if (id === "B") for (const s of ["l", "r"]) {                                             // jaw extensions out to the wide fingers
    const g = group(GP.ax[`gB/jaw_${s}`] || GP.toolB), k = s === "l" ? -1 : 1;
    boxZ(Math.min(k * 0.010, k * 0.066), -0.009, -0.126, Math.max(k * 0.010, k * 0.066), 0.009, -0.118, M.aluDark, g); register(g, "gB");
  }
  for (const o of [root, j1, j2, quill]) o.traverse((m) => { if (m.isMesh && !m.userData.inst) { m.userData.inst = `robot${id}`; S.pick.push(m); S.ghost.add(m); } });
  S.objs.set(`robot${id}`, [root, quill]);
  RB[id] = { root, j1, j2, quill };
}
function setRobot(id, q) {
  const r = RB[id], k = fk(q, ROBOTS[id]);
  r.j1.rotation.z = q[0]; r.j2.rotation.z = q[1]; r.quill.position.set(k.tcp[0], k.tcp[1], k.tcp[2]); r.quill.rotation.z = k.yaw;
}

// ------------------------------------------------------------------------------------------------ procedural parts
function boxGeo() {
  const sh = new THREE.Shape(); sh.moveTo(-BOX.L / 2, -BOX.W / 2); sh.lineTo(BOX.L / 2, -BOX.W / 2); sh.lineTo(BOX.L / 2, BOX.W / 2); sh.lineTo(-BOX.L / 2, BOX.W / 2); sh.lineTo(-BOX.L / 2, -BOX.W / 2);
  for (let i = 0; i < 8; i++) { const c = i % 4, r = Math.floor(i / 4), h = new THREE.Path(); h.absarc((c - 1.5) * BOX.pitch[0], (0.5 - r) * BOX.pitch[1], 0.0138, 0, Math.PI * 2, true); sh.holes.push(h); }
  const g = new THREE.ExtrudeGeometry(sh, { depth: BOX.H - BOX.floor, bevelEnabled: false, curveSegments: 20 }); g.translate(0, 0, BOX.floor); return g;
}
function pralineGeo(f) {
  if (f === "dark") {              // dome
    const pts = []; for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI / 2; pts.push(new THREE.Vector2(0.0125 * Math.cos(a) + 1e-4, PRALINE.h * Math.sin(a))); }
    pts.unshift(new THREE.Vector2(0, 0)); pts.reverse();
    const g = new THREE.LatheGeometry(pts.reverse(), 32); g.rotateX(Math.PI / 2); return g;
  }
  if (f === "milk") { const g = new THREE.BoxGeometry(0.021, 0.021, 0.015); g.translate(0, 0, 0.0075); return g; }   // square
  const s = 0.0011, sh = new THREE.Shape();                                                                      // heart
  sh.moveTo(0, -9 * s); sh.bezierCurveTo(-4 * s, -5 * s, -11 * s, -1 * s, -9 * s, 5 * s); sh.bezierCurveTo(-7 * s, 10 * s, -1 * s, 10 * s, 0, 5 * s);
  sh.bezierCurveTo(1 * s, 10 * s, 7 * s, 10 * s, 9 * s, 5 * s); sh.bezierCurveTo(11 * s, -1 * s, 4 * s, -5 * s, 0, -9 * s);
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.011, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.0015, bevelSegments: 3, curveSegments: 16 }); g.translate(0, 0, 0.002); return g;
}
const GEO = {};
function buildAdditions() {
  // totes recessed in the plate: top rim at TOTES.top
  const holes = [];
  for (const t of ["tote", "bin_r"]) {
    const node = S.named.get(`${t}/base`); if (!node) continue;
    const b = localBox(node), dz = TOTES.top - b.max.z;
    for (const o of world.children) {
      const n = o.userData.name || ""; if (!(n.startsWith(t + "/") || /^F\d{3}_/.test(n))) continue;
      const c = localBox(o).getCenter(V()); if (c.x < b.min.x - 0.005 || c.x > b.max.x + 0.005 || c.y < b.min.y - 0.005 || c.y > b.max.y + 0.005) continue;
      o.position.z += dz;
    }
    holes.push([b.min.x - 0.003, b.min.y - 0.003, b.max.x + 0.003, b.max.y + 0.003]);
    S.toteFloor = Math.min(S.toteFloor ?? 1, b.min.z + dz);
  }
  const sh = new THREE.Shape(); sh.moveTo(-PLATE.w / 2, -PLATE.d / 2); sh.lineTo(PLATE.w / 2, -PLATE.d / 2); sh.lineTo(PLATE.w / 2, PLATE.d / 2); sh.lineTo(-PLATE.w / 2, PLATE.d / 2);
  for (const [x0, y0, x1, y1] of holes) { const h = new THREE.Path(); h.moveTo(x0, y0); h.lineTo(x0, y1); h.lineTo(x1, y1); h.lineTo(x1, y0); h.lineTo(x0, y0); sh.holes.push(h); }
  const pg = group(); const pm = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: PLATE.t, bevelEnabled: false }), M.plate); pm.position.z = -PLATE.t; pg.add(pm); register(pg, "plate");

  // shuttle carriage (moves with GP.fix): plate on the rail carriage, raised nest, clamp brackets, yoke from cylinder B's rod
  const [s1x, s1y] = STN(0), fx = group(GP.fix), ct = SHUTTLE.carriageTop;
  boxZ(s1x - 0.10, -0.06, ct, s1x + 0.10, 0.06, ct + 0.008, M.aluDark, fx);
  boxZ(s1x - 0.05, -0.025, ct + 0.008, s1x + 0.05, 0.025, SHUTTLE.nest - 0.006, M.pom, fx);
  boxZ(s1x - BOX.L / 2 - 0.004, s1y - BOX.W / 2 - 0.004, SHUTTLE.nest - 0.006, s1x + BOX.L / 2 + 0.004, s1y + BOX.W / 2 + 0.004, SHUTTLE.nest, M.pom, fx);
  for (const s of [-1, 1]) { const xc = s1x + s * (BOX.L / 2 + 0.022 + 0.04); boxZ(xc - 0.04, -0.022, ct + 0.008, xc + 0.04, 0.022, SHUTTLE.nest + BOX.H / 2 - 0.016, M.aluDark, fx); }
  const xr = SHUTTLE.cylRearX + 2 * SHUTTLE.rodRet;
  boxZ(xr - 0.008, SHUTTLE.cylY - 0.01, SHUTTLE.cylZ - 0.006, xr + 0.008, -0.058, SHUTTLE.cylZ + 0.006, M.aluDark, fx);
  boxZ(xr - 0.008, -0.062, SHUTTLE.cylZ - 0.006, xr + 0.008, -0.05, ct + 0.008, M.aluDark, fx);
  register(fx, "nest");
  // cylinder supports: rear block of A, slide strip and slider for B
  const sa = group(); boxZ(SHUTTLE.cylRearX - 0.005, SHUTTLE.cylY - 0.025, 0, SHUTTLE.cylRearX + 0.045, SHUTTLE.cylY + 0.025, SHUTTLE.cylZ - 0.0225, M.aluDark, sa);
  boxZ(SHUTTLE.cylRearX + SHUTTLE.rodRet - 0.02, SHUTTLE.cylY - 0.018, 0, 0.36, SHUTTLE.cylY + 0.018, 0.005, M.alu, sa); register(sa, "shA");
  const sb = group(GP.shB); boxZ(SHUTTLE.cylRearX + SHUTTLE.rodRet, SHUTTLE.cylY - 0.025, 0.005, SHUTTLE.cylRearX + SHUTTLE.rodRet + 0.05, SHUTTLE.cylY + 0.025, SHUTTLE.cylZ - 0.0225, M.aluDark, sb); register(sb, "shB");

  // flavour magazines: tube, escapement block, track and pick nest
  MAGS.forEach((m, i) => {
    const g = group();
    cyl(0.0165, m.z + 0.02, m.tubeTop, M.acrylic, m.x, m.y, g, 32, true);
    cyl(0.0175, m.tubeTop - 0.012, m.tubeTop - 0.004, FL[m.flavour], m.x, m.y, g);
    boxZ(m.x - 0.112, m.y - 0.025, 0, m.x - 0.017, m.y + 0.025, m.z - 0.012, M.aluDark, g);
    boxZ(m.x - 0.017, m.y - 0.025, 0, m.pickX + 0.02, m.y + 0.025, m.z, M.aluDark, g);
    for (const s of [-1, 1]) boxZ(m.x - 0.02, m.y + s * 0.0165 - 0.002, m.z, m.pickX + 0.018, m.y + s * 0.0165 + 0.002, m.z + 0.008, M.pom, g);
    boxZ(m.pickX + 0.014, m.y - 0.018, m.z, m.pickX + 0.02, m.y + 0.018, m.z + 0.01, M.pom, g);
    register(g, "magazine");
  });
  // box and lid magazines: slide plate, corner posts (gate on the exit side), stop
  for (const [Mg, it, inst] of [[BOXMAG, BOX, "boxmag"], [LIDMAG, LID, "lidmag"]]) {
    const g = group(), hw = it.W / 2 + 0.004, hl = it.L / 2 + 0.004, top = Mg.z + Mg.n * it.H + 0.02;
    boxZ(Mg.x - 0.06, Mg.y - 0.07, Mg.z - 0.008, Mg.pickX + hw + 0.012, Mg.y + 0.07, Mg.z, M.alu, g);
    boxZ(Mg.x - 0.06, Mg.y - 0.05, 0, Mg.pickX + hw, Mg.y + 0.05, Mg.z - 0.008, M.aluDark, g);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) boxZ(Mg.x + sx * hw - 0.004, Mg.y + sy * hl - 0.004, sx > 0 ? Mg.z + it.H + 0.002 : Mg.z, Mg.x + sx * hw + 0.004, Mg.y + sy * hl + 0.004, top, M.steel, g);
    boxZ(Mg.pickX + hw, Mg.y - 0.03, Mg.z, Mg.pickX + hw + 0.006, Mg.y + 0.03, Mg.z + 0.012, M.pom, g);
    register(g, inst);
  }
  // press pad on the guided cylinder plate
  const pad = group(GP.ax["press/plate"] || world); boxZ(STN(2)[0] - 0.074, -0.042, PRESS.padUp, STN(2)[0] + 0.074, 0.042, PRESS.padUp + 0.008, M.pom, pad); register(pad, "press");
  // out pusher plate on the rod
  const pp = group(GP.ax["pusher/rod"] || world); boxZ(PUSHER.x - 0.055, BOX.W / 2 + 0.005, SHUTTLE.nest + 0.004, PUSHER.x + 0.055, BOX.W / 2 + 0.025, SHUTTLE.nest + 0.022, M.pom, pp);
  boxZ(PUSHER.x - 0.01, BOX.W / 2 + 0.025, SHUTTLE.nest + 0.006, PUSHER.x + 0.01, 0.075, SHUTTLE.nest + 0.02, M.aluDark, pp); register(pp, "pusher");
  // outfeed chute with side rails, diverter blade
  const [s3x] = STN(2), ch = group(), len = Math.hypot(CHUTE.y0 - CHUTE.y1, CHUTE.z0 - CHUTE.z1), ang = Math.atan2(CHUTE.z0 - CHUTE.z1, CHUTE.y0 - CHUTE.y1);
  const deck = new THREE.Group(); deck.position.set(s3x, (CHUTE.y0 + CHUTE.y1) / 2, (CHUTE.z0 + CHUTE.z1) / 2); deck.rotation.x = ang; ch.add(deck);
  box(0.17, len, 0.004, M.steel, 0, 0, 0, deck); for (const s of [-1, 1]) box(0.004, len, 0.03, M.steel, s * 0.085, 0, 0.015, deck);
  for (const y of [CHUTE.y0 - 0.01, CHUTE.y1 + 0.01]) { const z = CHUTE.z1 + (y - CHUTE.y1) / (CHUTE.y0 - CHUTE.y1) * (CHUTE.z0 - CHUTE.z1); for (const s of [-1, 1]) boxZ(s3x + s * 0.075 - 0.006, y - 0.006, 0, s3x + s * 0.075 + 0.006, y + 0.006, z - 0.004, M.aluDark, ch); }
  register(ch, "chute");
  const dv = group(); dv.position.set(s3x, CHUTE.y1 - 0.004, 0); boxZ(-0.002, -0.10, 0.012, 0.002, 0, 0.06, M.steel, dv); cyl(0.004, 0.008, 0.064, M.aluDark, 0, 0, dv); GP.blade = dv; register(dv, "diverter");
  // camera flash cone S2 <- camera
  const top = V(CAMERA.x, CAMERA.y, CAMERA.z), bot = V(STN(1)[0], STN(1)[1], SHUTTLE.nest + BOX.H), dir = bot.clone().sub(top);
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.075, dir.length(), 32, 1, true), M.flash);
  cone.position.copy(top.clone().add(bot).multiplyScalar(0.5)); cone.quaternion.setFromUnitVectors(V(0, -1, 0), dir.clone().normalize()); world.add(cone); S.flash = cone; cone.visible = false;
  // parts: boxes and lids (fixed count), pralines per run
  GEO.box = boxGeo(); GEO.floor = new THREE.BoxGeometry(BOX.L, BOX.W, BOX.floor); GEO.floor.translate(0, 0, BOX.floor / 2);
  GEO.lid = new THREE.BoxGeometry(LID.L, LID.W, LID.H); GEO.lid.translate(0, 0, LID.H / 2);
  for (const f of ["dark", "milk", "ruby"]) GEO[f] = pralineGeo(f);
  S.boxes = Array.from({ length: BOXMAG.n }, () => { const g = group(); g.add(new THREE.Mesh(GEO.box, M.box), new THREE.Mesh(GEO.floor, M.cup)); register(g, "box"); return g; });
  S.lids = Array.from({ length: LIDMAG.n }, () => { const g = group(); const m = new THREE.Mesh(GEO.lid, M.lid); g.add(m); register(g, "lid"); return g; });
  S.pralines = [];
}
function buildPralines(flavs) {
  for (const g of S.pralines) { world.remove(g); g.traverse((m) => { if (m.isMesh) { S.pick.splice(S.pick.indexOf(m), 1); S.ghost.delete(m); } }); }
  S.objs.set("praline", []);
  S.pralines = flavs.map((f) => { const g = group(); const m = new THREE.Mesh(GEO[f], FL[f]); g.add(m); register(g, "praline"); m.userData.mat0 = m.material; return g; });
}

// ------------------------------------------------------------------------------------------------ lamps
function findLamps() {
  S.named.get("stack/base")?.traverse((m) => {
    if (!m.isMesh) return; const nm = m.material.name;
    const sig = /green/.test(nm) ? "H_GREEN" : /amber|orange/.test(nm) ? "H_AMBER" : /red/.test(nm) ? "H_RED" : null; if (!sig) return;
    m.material = m.material.clone(); m.material.emissive = new THREE.Color(sig === "H_GREEN" ? 0x22ff66 : sig === "H_AMBER" ? 0xffb020 : 0xff3030);
    S.lamps.push({ m, sig, k: /lamp|led/.test(nm) ? 3 : 1.2 });
  });
}

// ------------------------------------------------------------------------------------------------ tubes and cables
const nodeCentre = (name) => { const o = S.named.get(name); return o ? localBox(o).getCenter(V()) : null; };
function portPos(key) {             // position of a port in the Z-up world frame, following its group's motion
  if (key.startsWith("node:")) return nodeCentre(key.slice(5));
  if (key.startsWith("rb")) { const id = key[2], [x, y, z] = key.slice(4).split(",").map(Number); return wpos(RB[id].root, V(x, y, z)); }
  if (key.startsWith("xyz:")) return V(...key.slice(4).split(",").map(Number));
  const p = S.ports[key]; if (!p) return null;
  const v = V(...p.p);
  if (/^toolA/.test(p.group || "")) return wpos(GP.toolA, v);
  if (/^toolB/.test(p.group || "")) return wpos(GP.toolB, v);
  if (p.group === "fix") v.add(GP.fix.position); if (p.group === "shB") v.add(GP.shB.position);
  return v;
}
// floor routing: down to the duct height next to the plate, along the mid points, back up
function route(a, b, { z = 0.006, mid = null, out = 0.02 } = {}) {
  if (!a || !b) return null;
  const pts = [a, V(a.x, a.y, Math.max(z, Math.min(a.z, a.z - out))), V(a.x, a.y, z)];
  if (mid) for (const m of mid) pts.push(m.length === 3 ? V(...m) : V(m[0], m[1], z));
  pts.push(V(b.x, b.y, z), V(b.x, b.y, Math.max(z, b.z - out)), b);
  return pts.filter((p, i, arr) => !i || p.distanceTo(arr[i - 1]) > 0.002);
}
function curveMesh(pts, r) { const c = new THREE.CatmullRomCurve3(pts, false, "centripetal"); return new THREE.TubeGeometry(c, Math.max(24, pts.length * 10), r, 6, false); }
// manifold station port next to a valve (the manifolds are turned 180 deg: match by x)
function stationPort(v, port) {
  const mf = v.mf === "A" ? "mvA" : "mvB", vx = S.named.get(`${v.id}/base`) ? localBox(S.named.get(`${v.id}/base`)).getCenter(V()).x : 0;
  let best = null; for (let k = 1; k <= 8; k++) { const p = S.ports[`${mf}.st${k}_${port}`]; if (p && (!best || Math.abs(p.p[0] - vx) < Math.abs(best.p[0] - vx))) best = { key: `${mf}.st${k}_${port}`, p: p.p }; }
  return best?.key;
}
const ACT_PORTS = { esc0: "esc0", esc1: "esc1", esc2: "esc2", boxSep: "boxSep", lidSep: "lidSep", shA: "shA", shB: "shB", clamp: "clampL", press: "press", pusher: "pusher", diverter: "diverter" };
function buildLines() {
  const defs = [];
  let lane = 0;
  for (const v of VALVES) {
    const pre = ACT_PORTS[v.act]; if (!pre) continue;
    for (const [out, port] of [[v.out4, "port_a"], [v.out2, "port_b"]]) {
      const a = stationPort(v, out === v.out4 ? "4" : "2"), b = `${pre}.${port}`, ly = 0.135 - 0.0035 * lane++;
      const dyn = ["clamp", "shB"].includes(v.act);
      if (v.act === "press") { const o = (out === v.out4 ? 0 : 0.008); defs.push([out, a, b, false, { mid: [[0.07 + o, ly], [0.46, ly], [0.46, 0.05 + o, 0.006], [0.46, 0.05 + o, 0.34], [STN(2)[0] + 0.03, 0.05 + o, 0.34]] }]); }
      else defs.push([out, a, b, dyn, { mid: [[S.ports[a]?.p[0] ?? 0, ly], [S.ports[b]?.p[0] ?? 0, ly]] }]);
      if (v.act === "clamp") defs.push([out, a, `clampR.${port}`, true, { mid: [[S.ports[a]?.p[0] ?? 0, ly - 0.0015], [S.ports[`clampR.${port}`]?.p[0] ?? 0, ly - 0.0015]] }]);
    }
  }
  defs.push(["T00", "frl.out", "node:dv/base", false, {}], ["T01", "node:dv/base", "mvA.p", false, { mid: [[0.25, 0.30], [-0.05, 0.30]] }], ["T01B", "node:dv/base", "mvB.p", false, { mid: [[0.25, 0.305]] }]);
  // robot gripper lines: manifold B -> robot base (rear) -> along arm 2 to the gripper ports
  const RBP = { A: (dy) => `rbA:-0.175,${dy},0.085`, B: (dy) => `rbB:-0.175,${dy},0.085` };
  for (const [id, close, open] of [["A", "T24", "T25"], ["B", "T26", "T27"]]) {
    const v = VALVES.find((x) => x.act === `g${id}`);
    for (const [tube, port, dy] of [[close, "2", -0.012], [open, "4", 0.012]]) {
      const mid = id === "A" ? [[S.ports[stationPort(v, port)]?.p[0] ?? 0, 0.385 + dy * 0.2], [ROBOTS.A.x + dy, 0.385 + dy * 0.2]] : [[S.ports[stationPort(v, port)]?.p[0] ?? 0, 0.13 - dy * 0.2], [0.03, 0.13 - dy * 0.2], [0.03, -0.39 - dy * 0.2], [ROBOTS.B.x + dy, -0.39 - dy * 0.2]];
      defs.push([tube, stationPort(v, port), RBP[id](dy), false, { mid }]);
      defs.push([tube, null, null, true, { arm: id, port: `g${id}.port_${port === "2" ? "close" : "open"}`, dy }]);
    }
  }
  for (const [id, a, b, dyn, o] of defs) {
    const m = new THREE.Mesh(new THREE.BufferGeometry(), M.pu.clone()); m.userData.base = M.pu; world.add(m); register(m, `line:${id}`);
    (S.tubes[id] ||= []).push(m); S.dyn.push({ m, a, b, dyn, o, id });
  }
  // cables into the cabinet: back lane along the rear edge, front lane along the operator edge
  const back = (x) => [[x, 0.397], [0.36, 0.397]], backEnd = V(CABINET.x - 0.205, CABINET.y, 0.03);
  const front = (x) => [[x, -0.386], [0.79, -0.386], [0.79, 0.17]], frontEnd = V(CABINET.x + 0.10, CABINET.y - 0.11, 0.03);
  const cables = [
    ["W20", "rbA:-0.19,0,0.05", backEnd, back(ROBOTS.A.x)], ["W21", "rbB:-0.19,0,0.05", frontEnd, front(ROBOTS.B.x)],
    ["W22", "cam.m12", backEnd, [[CAMERA.x, CAMERA.y + 0.04, 0.006], [CAMERA.x + 0.05, 0.397], [0.36, 0.397]]], ["W23", "lcTX.m12", frontEnd, front(0.06)], ["W24", "lcRX.m12", frontEnd, front(0.56)],
    ["W25", "node:estop/base", frontEnd, [[0.70, -0.386], [0.79, -0.386], [0.79, 0.17]]], ["W26", "node:buttons/base", frontEnd, [[0.70, -0.20], [0.79, -0.20], [0.79, 0.17]]],
    ["W27", "mvA.multipole", backEnd, back(MANIFOLDS.A[0])], ["W28", "mvB.multipole", backEnd, back(MANIFOLDS.B[0])], ["W29", "node:dv/base", backEnd, [[FRL.x + 0.09, 0.397], [0.36, 0.397]]],
  ];
  for (const [id, a, b, mid] of cables) {
    const pts = route(portPos(a), b, { mid }); if (!pts) continue;
    const m = new THREE.Mesh(curveMesh(pts, 0.003), M.cable.clone()); m.userData.base = M.cable; world.add(m); register(m, `line:${id}`);
    (S.cables[id] ||= []).push(m);
  }
}
function updateLines(force = false) {
  for (const d of S.dyn) {
    if (!d.dyn && d.built && !force) continue;
    let pts;
    if (d.o.arm) {
      const r = RB[d.o.arm], tool = GP[`tool${d.o.arm}`], dy = d.o.dy;
      const top = (x, y, z) => wpos(r.j2, V(x, y, z)), tl = (x, y, z) => wpos(tool, V(x, y, z));
      pts = [wpos(r.root, V(-0.175, dy, 0.085)), wpos(r.root, V(-0.12, dy, 0.30)), top(0.05, dy, 0.418), top(0.06, dy, 0.47), top(0.16, dy * 1.5, 0.48), tl(0, 0.045 + dy, 0.05), tl(0, 0.04 + dy, -0.03), portPos(d.o.port)];
      if (pts.some((p) => !p)) continue;
    } else pts = route(portPos(d.a), portPos(d.b), d.o);
    if (!pts) continue;
    d.m.geometry.dispose(); d.m.geometry = curveMesh(pts, d.id === "T01" || d.id === "T01B" || d.id === "T00" ? 0.003 : 0.002); d.built = true;
  }
}

// ------------------------------------------------------------------------------------------------ explode
function applyExplode() {
  const k = S.explode;
  if (!S.exBase) {
    S.exBase = [];
    for (const o of world.children) {
      const n = o.userData.name || "";
      if (!n || /^(leg|railX|railY|line_)/.test(n) || o.isGroup) continue;
      const b = new THREE.Box3().setFromObject(o); if (b.isEmpty()) continue;
      const c = world.worldToLocal(b.getCenter(V())); S.exBase.push({ o, p0: o.position.clone(), d: c.sub(V(0, 0, 0.1)).multiplyScalar(0.8) });
    }
  }
  for (const e of S.exBase) e.o.position.copy(e.p0).addScaledVector(e.d, k);
  for (const d of S.dyn) d.m.visible = k < 0.01;
  for (const list of Object.values(S.cables)) for (const o of list) o.visible = k < 0.01;
}

// ------------------------------------------------------------------------------------------------ views
const keepAir = /^(mvA|mvB|qm\d+|blankB|silA|dv|frl|esc\d|boxSep|lidSep|shA|shB|clamp|press$|pusher|diverter|gA|gB|line:T)/;
const keepElec = /^(cab|plc|psu|mcb|stack|estop|buttons|con_|line:W|lc|cam$|dv|mvA|mvB|robot)/;
function applyViewMode() {
  const on = S.air || S.elec;
  for (const m of S.ghost) { const i = m.userData.inst || ""; const keep = (S.air && keepAir.test(i)) || (S.elec && keepElec.test(i)); m.material = on && !keep ? ghostOf(m.userData.mat0) : m.userData.mat0; }
  if (S.sel) highlight(S.sel);
}
function colourLines(f, io) {
  const st = f.lines.split(","), byId = Object.fromEntries(TUBES.map((k, i) => [k, st[i]]));
  for (const [id, list] of Object.entries(S.tubes)) for (const o of list) o.traverse((m) => {
    if (!m.isMesh) return; const s = byId[id] || "vent";
    if (S.air) { const c = COL[s] ?? COL.vent; m.material.color.setHex(c); m.material.emissive?.setHex(s === "vent" ? 0 : c); if (m.material.emissive) m.material.emissiveIntensity = 0.7; }
    else { m.material.color.copy(m.userData.base.color); m.material.emissive?.setHex(0); }
  });
  const sigOf = { W20: ["RA_FILL_REQ", "RA_READY", "RA_FILL_DONE"].some(io), W21: ["RB_BOX_REQ", "RB_LID_REQ", "RB_READY", "RB_BOX_DONE", "RB_LID_DONE"].some(io), W22: io("CAM_TRIG") || io("CAM_OK") || io("CAM_NG"),
    W23: io("LC_CLEAR"), W24: io("LC_CLEAR"), W25: io("ESTOP_OK"), W26: io("START") || io("RESET"),
    W27: ["Y_ESC0", "Y_ESC1", "Y_ESC2", "Y_BOXSEP", "Y_LIDSEP", "Y_SHA", "Y_SHB", "Y_CLAMP"].some(io), W28: ["Y_PRESS_DN", "Y_PRESS_UP", "Y_PUSH", "Y_GOOD"].some(io), W29: io("Y_AIR") };
  for (const [id, list] of Object.entries(S.cables)) {
    const c = !S.elec ? null : sigOf[id] ? COL.sig : COL.off;
    for (const o of list) o.traverse((m) => { if (!m.isMesh) return; if (c !== null) { m.material.color.setHex(c); m.material.emissive?.setHex(c === COL.off ? 0 : c); if (m.material.emissive) m.material.emissiveIntensity = 0.6; } else { m.material.color.copy(m.userData.base.color); m.material.emissive?.setHex(0); } });
  }
}

// ------------------------------------------------------------------------------------------------ selection
function highlight(inst) {
  for (const m of S.pick) {
    const sel = m.userData.inst === inst;
    if (sel && !m.userData.hl) { m.userData.hl = m.material; m.material = m.material.clone(); m.material.emissive = new THREE.Color(0xb08a00); m.material.emissiveIntensity = 0.9; m.material.opacity = 1; m.material.transparent = false; m.material.depthWrite = true; }
    else if (!sel && m.userData.hl) { m.material = m.userData.hl; m.userData.hl = null; }
  }
}
function select(inst) {
  for (const m of S.pick) if (m.userData.hl) { m.material = m.userData.hl; m.userData.hl = null; }
  S.sel = inst; highlight(inst); S.iso.highlight(inst);
  if ($("tab-quiz").dataset.active === "1") { checkQuiz(inst); return; }
  showTab("part"); $("tab-part").innerHTML = partHtml(inst);
}
function partHtml(inst) {
  if (inst.startsWith("line:")) {
    const id = inst.slice(5), v = VALVES.find((x) => x.out2 === id || x.out4 === id);
    const txt = SUPPLY_INFO[id] || (v ? `${id}: ${v.tag} port ${v.out2 === id ? 2 : 4} -> ${ACTUATORS[v.act]?.tag} (${v.desc})` : `${id}: cable into the control cabinet`);
    return `<h3>${esc(id)}</h3><p>${esc(txt)}</p>`;
  }
  if (inst.startsWith("fastener:")) return `<h3>${esc(inst.slice(9))}</h3><p>Fastener (FabKit M1).</p>`;
  const v = VALVES.find((x) => x.id === inst);
  if (v) return `<h3><span class="tag">${esc(v.tag)}</span> ${esc(v.type === "C" ? "5/3 closed-centre valve" : v.type === "D" ? "5/2 bistable valve" : "5/2 valve, spring return")}</h3><p>${esc(v.desc)}</p><p class="dim">Manifold ${v.mf}, coils: ${esc(Object.values(v.coils).join(", "))}</p>`;
  const p = PARTS[inst];
  if (!p) return `<h3>${esc(inst)}</h3><p class="dim">FabKit component.</p>`;
  return `<h3>${p[0] ? `<span class="tag">${esc(p[0])}</span> ` : ""}${esc(p[1])}</h3><p>${esc(p[2])}</p><p class="dim">instance: ${esc(inst)}</p>`;
}
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(); let down = null;
canvas.addEventListener("pointerdown", (e) => { down = [e.clientX, e.clientY]; });
canvas.addEventListener("pointerup", (e) => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4 || e.button !== 0) return;
  const r = canvas.getBoundingClientRect(); mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(mouse, camera);
  const hits = ray.intersectObjects(S.pick.filter((m) => m.visible && !(m.material.transparent && m.material.opacity < 0.2)), false);
  if (hits.length) select(hits[0].object.userData.inst);
});

// ------------------------------------------------------------------------------------------------ frames
async function loadRun(id) {
  S.run = RUNS.find((r) => r.id === id);
  const res = simulate(id); S.frames = res.frames; S.events = res.events; S.meta = res.meta;
  S.t = 0; S.playing = false; $("play").textContent = "Play";
  $("bannerLabel").textContent = S.run.label; $("bannerLabel").classList.toggle("fault", !!S.run.fault);
  $("bannerText").textContent = S.run.explain;
  buildPralines(res.meta.pralines); applyViewMode();
  renderRunLog(); renderSeq(); applyFrame(0);
}
function frameAt(t) {
  const n = S.frames.length, u = Math.min(n - 1, Math.max(0, t / FRAME_DT)), i = Math.min(n - 2, Math.floor(u)), s = u - i, a = S.frames[i], b = S.frames[i + 1] || a;
  if (s <= 0) return a;
  const L = (x, y) => x + (y - x) * s, LP = (A, B) => A.map((p, k) => (Math.abs(p[0] - B[k][0]) + Math.abs(p[1] - B[k][1]) > 0.05 ? p : p.map((v, j) => L(v, B[k][j]))));
  return { ...a, qA: a.qA.map((v, k) => L(v, b.qA[k])), qB: a.qB.map((v, k) => L(v, b.qB[k])), act: Object.fromEntries(Object.entries(a.act).map(([k, v]) => [k, L(v, b.act[k])])), PR: LP(a.PR, b.PR), BX: LP(a.BX, b.BX), LD: LP(a.LD, b.LD) };
}
const ioOf = (f) => (n) => f.io[IOI[n]] === "1";
const place = (g, p) => { g.position.set(p[0], p[1], p[2]); g.quaternion.setFromEuler(new THREE.Euler(-p[4], 0, p[3], "ZYX")); };
function applyFrame(t) {
  S.t = Math.max(0, Math.min(t, S.meta.duration));
  const f = frameAt(S.t), io = ioOf(f), A = f.act;
  setRobot("A", f.qA); setRobot("B", f.qB);
  GP.shB.position.set(SHUTTLE.step * A.shA, 0, 0); GP.fix.position.set(SHUTTLE.step * (A.shA + A.shB), 0, 0);
  setAxis("shA/rod", SHUTTLE.step * A.shA); setAxis("shB/rod", SHUTTLE.step * A.shB);
  setAxis("clampL/plate", 0.025 * A.clamp); setAxis("clampR/plate", 0.025 * A.clamp);
  for (let k = 0; k < 3; k++) setAxis(`esc${k}/plate`, 0.05 * A[`esc${k}`]);
  setAxis("boxSep/plate", 0.1 * A.boxSep); setAxis("lidSep/plate", 0.1 * A.lidSep);
  setAxis("press/plate", 0.05 * A.press); setAxis("pusher/rod", 0.1 * A.pusher); setAxis("diverter/plate", 0.025 * A.diverter);
  GP.blade.rotation.z = 0.4 - 0.8 * A.diverter;
  for (const [g, s] of [["gA", 0.004 * (1 - A.gA)], ["gB", 0.008 * (1 - A.gB)]]) { setAxis(`${g}/jaw_l`, s); setAxis(`${g}/jaw_r`, s); }   // the model shows closed jaws; the joint axes point outwards (opening)
  f.PR.forEach((p, i) => { if (S.pralines[i]) place(S.pralines[i], p); });
  f.BX.forEach((p, i) => place(S.boxes[i], p)); f.LD.forEach((p, i) => place(S.lids[i], p));
  S.flash.visible = !!f.cam;
  for (const L of S.lamps) L.m.material.emissiveIntensity = io(L.sig) ? L.k : 0.02;
  M.led.emissiveIntensity = io("R_RUN") && !f.err ? 2 : 0;
  const door = S.named.get("cab/door"); if (door) door.visible = !S.door;
  updateLines(); colourLines(f, io);
  S.iso.update({ lines: Object.fromEntries(TUBES.map((k, i) => [k, f.lines.split(",")[i]])), spool: f.spool, io, act: A });
  updateUI(f, io);
}

// ------------------------------------------------------------------------------------------------ UI
const PRESETS = {
  overview: [[-0.50, -1.95, 1.40], [0.0, -0.02, 0.08]], robotA: [[-1.00, -0.40, 0.70], [-0.45, 0.12, 0.15]], robotB: [[-0.40, -1.00, 0.62], [-0.22, -0.16, 0.12]], toolA: null, toolB: null,
  feeders: [[-1.05, -0.30, 0.48], [-0.66, 0.11, 0.12]], boxes: [[-0.85, -0.78, 0.42], [-0.47, -0.19, 0.08]], shuttle: [[-0.55, -0.62, 0.78], [-0.02, 0.0, 0.08]],
  camera: [[0.28, -0.45, 0.45], [0.0, 0.04, 0.14]], press: [[0.58, -0.55, 0.45], [0.22, -0.02, 0.16]], totes: [[0.42, -0.95, 0.48], [0.20, -0.22, 0.0]], valves: [[0.0, -0.25, 0.60], [-0.05, 0.34, 0.05]],
};
function setPreset(name) {
  let p = PRESETS[name];
  if (name === "toolA" || name === "toolB") { const id = name.slice(4), f = frameAt(S.t || 0), t = tcpOf(id === "A" ? f.qA : f.qB, ROBOTS[id]); p = [[t[0] - 0.22, t[1] - 0.22, t[2] + 0.16], [t[0], t[1], t[2] + 0.02]]; }
  camera.position.copy(Z2Y(p[0])); controls.target.copy(Z2Y(p[1])); controls.update();
}
function showTab(name) {
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === name));
  document.querySelectorAll(".tab").forEach((d) => d.classList.toggle("on", d.id === `tab-${name}`));
  $("tab-quiz").dataset.active = name === "quiz" ? "1" : "0";
}
const LABEL = { robotA: "Robot A", robotB: "Robot B", toolA: "Tool A", toolB: "Tool B" };
function setupUI() {
  for (const r of RUNS) $("runSel").add(new Option(r.label, r.id));
  $("runSel").onchange = () => loadRun($("runSel").value);
  const tog = (id, key) => { $(id).onclick = () => { S[key] = !S[key]; $(id).classList.toggle("on", S[key]); applyViewMode(); applyFrame(S.t); }; };
  tog("tAir", "air"); tog("tElec", "elec");
  $("tDoor").onclick = () => { S.door = !S.door; $("tDoor").classList.toggle("on", S.door); $("tDoor").textContent = S.door ? "Show cabinet door" : "Hide cabinet door"; applyFrame(S.t); };
  $("tPid").onclick = () => $("pid").classList.toggle("hidden"); $("pidClose").onclick = () => $("pid").classList.add("hidden");
  $("explode").oninput = (e) => { S.explode = +e.target.value; applyExplode(); };
  for (const name of Object.keys(PRESETS)) { const b = document.createElement("button"); b.textContent = LABEL[name] || name[0].toUpperCase() + name.slice(1); b.onclick = () => setPreset(name); $("presets").append(b); }
  document.querySelectorAll("#tabs button").forEach((b) => { b.onclick = () => showTab(b.dataset.tab); });
  $("play").onclick = togglePlay;
  $("nextStep").onclick = () => { const i0 = Math.round(S.t / FRAME_DT), s0 = S.frames[Math.min(i0, S.frames.length - 1)].step; const j = S.frames.findIndex((f, i) => i > i0 && f.step !== s0); applyFrame(j < 0 ? S.meta.duration : S.frames[j].t); };
  $("speed").onchange = (e) => { S.speed = +e.target.value; };
  $("scrub").oninput = (e) => { S.playing = false; $("play").textContent = "Play"; applyFrame(+e.target.value / 1000 * S.meta.duration); };
  $("isoFit").onclick = () => S.iso.fit();
  $("isoBig").onclick = () => { $("dock").classList.toggle("big"); $("isoBig").textContent = $("dock").classList.contains("big") ? "Shrink" : "Enlarge"; };
  window.addEventListener("keydown", (e) => { if (e.code === "Space" && e.target.tagName !== "SELECT") { e.preventDefault(); togglePlay(); } });
  buildIoTab(); buildRobotTab(); renderQuiz();
  $("tab-recipe").innerHTML = `<h4>Box on the shuttle (camera view, back row on top)</h4><div class="boxmap" id="boxmap">${RECIPE.map((r, i) => `<div class="cav" data-c="${i}">${r[0].toUpperCase()}</div>`).join("")}</div>
    <div class="legendrow"><span><i class="flav-dark"></i>dark (dome)</span><span><i class="flav-milk"></i>milk (square)</span><span><i class="flav-ruby"></i>ruby (heart)</span></div>
    <div class="sub">Recipe per cavity: ${RECIPE.map((r, i) => `${i + 1} ${r}`).join(" · ")}. A dashed ring is still empty; a red ring breaks the recipe.</div>
    <h4>Camera verdicts (-BF1)</h4><div class="verdicts" id="verdicts"></div>`;
  S.cavs = [...document.querySelectorAll("#boxmap .cav")];
}
function togglePlay() { if (S.t >= S.meta.duration - 1e-6) S.t = 0; S.playing = !S.playing; $("play").textContent = S.playing ? "Pause" : "Play"; }
function buildIoTab() {
  const cell = (r, out) => `<div class="io ${out ? "out" : ""}" data-io="${r[0]}" title="${esc(IO_INFO[r[0]] || "")}"><span>${r[0]}</span><span class="a">${r[1]}</span></div>`;
  $("tab-io").innerHTML = `<h4>PLC -KF1 inputs</h4><div class="iogrid">${PLC_IO.filter((r) => r[1].startsWith("DI")).map((r) => cell(r)).join("")}</div>
    <h4>PLC -KF1 outputs</h4><div class="iogrid">${PLC_IO.filter((r) => r[1].startsWith("DO")).map((r) => cell(r, true)).join("")}</div>
    <h4>Robot A controller (T3 standard I/O)</h4><div class="iogrid">${ROBOT_IO.filter((r) => r[1].startsWith("A")).map((r) => cell(r, r[1].includes("Out"))).join("")}</div>
    <h4>Robot B controller (T3 standard I/O)</h4><div class="iogrid">${ROBOT_IO.filter((r) => r[1].startsWith("B")).map((r) => cell(r, r[1].includes("Out"))).join("")}</div>`;
  S.ioCells = [...document.querySelectorAll("[data-io]")];
}
function buildRobotTab() {
  const prog = (id, P) => `<div class="sub" id="rdisp${id}"></div><div class="prog" id="prog${id}">${P.map(([, s], i) => `<div data-l="${i}">${esc(s)}</div>`).join("")}</div>
    <div class="joints" id="joints${id}">${["J1", "J2", "J3", "J4"].map((j) => `<span>${j}</span><div class="bar"><i id="bar${id}${j}"></i></div><span class="mono" id="val${id}${j}"></span>`).join("")}</div>`;
  $("tab-robot").innerHTML = `<h4>Robot A -MR1: filling (SPEL+, illustrative)</h4>${prog("A", PROGRAM_A)}<h4>Robot B -MR2: boxes and lids</h4>${prog("B", PROGRAM_B)}`;
  S.progLines = { A: [...document.querySelectorAll("#progA div")], B: [...document.querySelectorAll("#progB div")] };
}
function renderSeq() {
  $("tab-seq").innerHTML = `<h4>Box sequence (timeline)</h4><table class="seq">${STEPS.map((s) => `<tr data-s="${s.split(" ")[0]}"><td class="tag">${s.split(" ")[0]}</td><td>${esc(s.split(" ").slice(1).join(" "))}</td></tr>`).join("")}</table>
    <h4>Side sequences (refill the pick nests)</h4><div class="kv"><span class="k">Escapement dark</span><span id="sm0"></span><span class="k">Escapement milk</span><span id="sm1"></span><span class="k">Escapement ruby</span><span id="sm2"></span>
    <span class="k">Box separator</span><span id="sm3"></span><span class="k">Lid separator</span><span id="sm4"></span><span class="k">Robot A</span><span id="seqA"></span><span class="k">Robot B</span><span id="seqB"></span></div>`;
  S.seqRows = [...document.querySelectorAll("#tab-seq tr")];
}
const SM_TXT = { idle: "wait: pick nest empty", push: "push one part out", back: "retract" };
function renderRunLog() {
  const m = S.meta;
  $("tab-run").innerHTML = `<h3>${esc(m.label)}</h3><p>${esc(m.explain)}</p><div class="kv"><span class="k">Completed</span><span>${m.completed ? `yes, ${m.cycles} boxes` : `no (${m.cycles} boxes)`}</span>
    <span class="k">Cycle time</span><span>${m.cycleTime ? m.cycleTime.toFixed(2) + " s per box (simulated)" : "-"}</span><span class="k">Counters</span><span>GOOD ${m.good}, REJECT ${m.reject}</span>
    ${m.hold ? `<span class="k">Stop</span><span>${esc(m.hold)}</span>` : ""}</div>
    <h4>Events</h4><div class="events">${S.events.map((e) => `<div data-t="${e.t}" class="${e.kind}"><span class="t">${e.t.toFixed(2)} s</span>${esc(e.text)}</div>`).join("")}</div>`;
  $("tab-run").querySelectorAll(".events div").forEach((d) => { d.onclick = () => applyFrame(+d.dataset.t); });
}
function renderQuiz() {
  const q = QUIZ[S.quiz];
  $("tab-quiz").innerHTML = `<p class="dim">Answer by clicking in the 3D view or the ISO diagram. ${S.quizDone.size} / ${QUIZ.length} solved.</p>
    <div class="quizq ${S.quizDone.has(S.quiz) ? "ok" : ""}"><b>Q${S.quiz + 1}.</b> ${esc(q.q)}<div id="quizFb" class="dim"></div><div class="quizbtns"><button id="qHint">Hint</button><button id="qNext">Next question</button></div></div>`;
  $("qHint").onclick = () => { $("quizFb").textContent = q.hint; };
  $("qNext").onclick = () => { S.quiz = (S.quiz + 1) % QUIZ.length; renderQuiz(); showTab("quiz"); };
}
function checkQuiz(inst) {
  const q = QUIZ[S.quiz];
  if (q.answer.includes(inst)) { S.quizDone.add(S.quiz); renderQuiz(); $("quizFb").innerHTML = `<span style="color:var(--sig)">Correct.</span> ${esc(q.explain)}`; }
  else $("quizFb").textContent = `Not ${PARTS[inst]?.[0] || inst}. Try again or take a hint.`;
}
function updateUI(f, io) {
  $("time").textContent = `${S.t.toFixed(2)} s`; $("scrub").value = String(Math.round(S.t / S.meta.duration * 1000));
  $("stepName").textContent = f.hold ? `${STEPS[f.step]}  ·  ${f.hold}` : STEPS[f.step]; $("stepName").style.color = f.hold ? "#ff8a8a" : "";
  for (const c of S.ioCells) c.classList.toggle("on", io(c.dataset.io));
  for (const id of ["A", "B"]) {
    const line = f[`line${id}`], q = f[`q${id}`], R = ROBOTS[id];
    S.progLines[id].forEach((d, i) => { d.classList.toggle("cur", i === line && !f.err); d.classList.toggle("err", i === line && !!f.err); });
    ["J1", "J2", "J3", "J4"].forEach((j, i) => { const v = q[i], fr = i === 2 ? -v / R.lim[2] : (v / R.lim[i] + 1) / 2; $(`bar${id}${j}`).style.left = `calc(${(fr * 100).toFixed(1)}% - 1px)`; $(`val${id}${j}`).textContent = i === 2 ? `${(v * 1000).toFixed(1)} mm` : `${(v / deg).toFixed(1)}°`; });
    $(`rdisp${id}`).textContent = f[`disp${id}`] || ""; $(`seq${id}`).textContent = f[`disp${id}`] || "";
  }
  S.seqRows.forEach((r) => r.classList.toggle("cur", r.dataset.s === f.plc.replace(/[ab]$/, "")));
  (f.sm || "").split(",").forEach((s, i) => { const e = $(`sm${i}`); if (e) e.textContent = `${s}: ${SM_TXT[s] || ""}`; });
  S.cavs.forEach((c, i) => { const v = f.fill ? f.fill[i] : null; c.className = `cav${v ? ` full flav-${v}` : ""}${v && v !== RECIPE[i] ? " bad" : ""}`; c.textContent = v ? v[0].toUpperCase() : RECIPE[i][0].toUpperCase(); });
  $("verdicts").innerHTML = S.events.filter((e) => e.text.startsWith("camera") && e.t <= S.t).map((e) => { const ok = / OK - /.test(e.text); return `<div><span>${esc(e.text.replace(/^camera -BF1: /, "").replace(/ (OK|NG) - .*/, ""))} at ${e.t.toFixed(1)} s</span><span class="${ok ? "okv" : "ng"}">${ok ? "OK" : "NG"}</span></div>`; }).join("") || `<div class="dim">no box checked yet</div>`;
  $("hud").innerHTML = `<span class="lamp g ${io("H_GREEN") ? "on" : ""}"></span><span class="lamp a ${io("H_AMBER") ? "on" : ""}"></span><span class="lamp r ${io("H_RED") ? "on" : ""}"></span>
    &nbsp;GOOD <b>${f.ok}</b> · REJECT <b>${f.ng}</b><br>air ${(f.pSup * 6).toFixed(1)} bar${io("LC_CLEAR") ? "" : ` · <span style="color:#ff8a8a">light curtain</span>`}`;
  $("tab-run").querySelectorAll(".events div").forEach((d) => d.classList.toggle("past", +d.dataset.t > S.t));
}
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (S.playing && S.meta) { let t = S.t + dt * S.speed; if (t >= S.meta.duration) { t = S.meta.duration; S.playing = false; $("play").textContent = "Play"; } applyFrame(t); }
  controls.update(); renderer.render(scene, camera); requestAnimationFrame(loop);
}
window.__demo = { S, applyFrame, loadRun, setPreset, select, RB, GP, camera, controls, frameAt };
init().catch((e) => { console.error(e); $("loading").textContent = "Failed to load: " + e.message; });
