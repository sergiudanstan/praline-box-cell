// Deterministic simulator of the praline box cell: PLC sequences (box, 3 escapements, box and lid separators),
// two T3 programs (SPEL+ semantics), a generic valve / cylinder model, the camera check and all parts.
// Runs in the browser and in Node (tests). Frames every 10 ms plus an event log.
import { ROBOTS, SHUTTLE, S, cavity, BOX, LID, PRALINE, FLAVOURS, RECIPE, MAGS, BOXMAG, LIDMAG, PRESS, PUSHER, CHUTE, TOTES, deg } from "./layout.js";
import { ik, fk, ptp, evalSeg, ikTool, tcpOf, withinLimits } from "./kin.js";
import { RUNS, LNA, LNB, IO_NAMES, STEP_INDEX, VALVES, ACTUATORS, TUBES } from "./data.js";
import { ROUTES } from "./routes.js";

export const DT = 0.001, FRAME_DT = 0.01;
const G = 9.81, lerp = (a, b, s) => a + (b - a) * s;
export const nestX = (xa, xb) => SHUTTLE.xS1 + SHUTTLE.step * (xa + xb);

// ---------------------------------------------------------------- robot targets
// TCP points per robot; the planner (tools/plan_paths.mjs -> js/routes.js) chooses elbow and tool yaw for each.
export function targets(id) {
  const R = ROBOTS[id], g = R.tool.grip;
  if (id === "A") {
    const w = ROUTES.A?.wait || [MAGS[1].pickX + 0.10, MAGS[1].y - 0.02], t = { waitA: [w[0], w[1], R.zSafe] };
    MAGS.forEach((m, i) => { t[`mag${i}`] = [m.pickX, m.y, m.z + g]; });
    for (let i = 0; i < 8; i++) t[`cav${i}`] = [...cavity(0, i), SHUTTLE.nest + BOX.floor + g];
    return t;
  }
  const w = ROUTES.B?.wait || [-0.30, -0.16];
  return { waitB: [w[0], w[1], R.zSafe], boxmag: [BOXMAG.pickX, BOXMAG.y, BOXMAG.z + g], lidmag: [LIDMAG.pickX, LIDMAG.y, LIDMAG.z + 0.003],
    S1box: [...S(0), SHUTTLE.nest + g], S2lid: [...S(1), SHUTTLE.nest + BOX.H + LID.proud + 0.003] };
}
// allowed tool yaws: robot B's jaws (tool x) must close across the box / lid width
export const yawChoices = (id, key) => {
  if (id === "B" && /mag/.test(key)) return [0, Math.PI];
  if (id === "B" && /^S\d/.test(key)) return [Math.PI / 2, -Math.PI / 2];
  return null;
};
export function qTarget(id, key) {
  const R = ROBOTS[id], p = targets(id)[key], r = ROUTES[id]?.pts?.[key];
  const [yaw, elbow] = r || [yawChoices(id, key)?.[0] ?? Math.atan2(p[1] - R.y, p[0] - R.x), -1];
  return ikTool(p, yaw, elbow, R);
}
export function qVia(id, v) {
  const R = ROBOTS[id];
  return ik([v[0], v[1], R.zSafe - R.tool.off[2], v[2]], v[3], R);
}

export function simulate(runId = "normal", opts = {}) {
  const nBoxes = opts.boxes ?? 4;
  const run = RUNS.find((r) => r.id === runId) || RUNS[0], F = run.fault || {};
  const io = Object.fromEntries(IO_NAMES.map((n) => [n, false]));
  io.ESTOP_OK = true; io.LC_CLEAR = true;
  const events = [], frames = [];
  let t = 0, hold = null;
  const log = (text, kind = "") => events.push({ t: +t.toFixed(3), text, kind });

  // ------------------------------------------------------------ parts
  const counts = F.counts || MAGS.map((m) => m.n);
  const PR = [];
  MAGS.forEach((m, f) => { for (let k = 0; k < counts[f]; k++) {
    const flav = F.wrong && F.wrong.mag === f && F.wrong.k === k ? F.wrong.as : FLAVOURS[f];
    PR.push({ id: PR.length, mag: f, k, flav, state: "mag", pose: [m.x, m.y, m.z + k * PRALINE.h, 0, 0] });
  } });
  const BX = Array.from({ length: BOXMAG.n }, (_, k) => ({ id: k, k, state: "mag", pose: [BOXMAG.x, BOXMAG.y, BOXMAG.z + k * BOX.H, Math.PI / 2, 0], fill: Array(8).fill(null), lid: null }));
  const LD = Array.from({ length: LIDMAG.n }, (_, k) => ({ id: k, k, state: "mag", pose: [LIDMAG.x, LIDMAG.y, LIDMAG.z + k * LID.H, Math.PI / 2, 0], box: null }));
  let okN = 0, ngN = 0;

  // ------------------------------------------------------------ pneumatics
  const pn = { pSup: 0, spool: {}, pend: {}, p: {}, toP: {}, closed: {} };
  for (const v of VALVES) pn.spool[v.id] = v.type === "C" ? "c" : v.type === "D" ? "b" : "a";
  for (const k of TUBES) { pn.p[k] = 0; pn.toP[k] = false; }
  const A = Object.fromEntries(Object.keys(ACTUATORS).map((k) => [k, 0]));
  let camPending = null, camFlashUntil = -1, lidsTaken = 0;

  // ------------------------------------------------------------ robots
  const RB = {};
  for (const id of ["A", "B"]) RB[id] = { id, R: ROBOTS[id], q: qTarget(id, id === "A" ? "waitA" : "waitB"), at: id === "A" ? "waitA" : "waitB", segs: [], tm: 0, rate: 1, line: -1, disp: "", err: null, prog: null, held: null, tEnd: 0 };
  const qAt = (r, time) => { const q = r.q.slice(); for (let j = 0; j < 4; j++) { let s = null; for (const g of r.segs) if (g.joints.includes(j) && g.t0 <= time && (!s || g.t0 >= s.t0)) s = g; if (s) q[j] = evalSeg(s.seg, time - s.t0)[j]; } return q; };
  const tcp = (r) => tcpOf(qAt(r, r.tm), r.R);
  function* waitMotion(r) { while (r.segs.length && r.tm < r.tEnd) yield; r.q = qAt(r, r.tEnd); r.segs = []; }
  function* jump(r, key, label) {
    const R = r.R, q0 = r.q.slice(), qt = qTarget(r.id, key);
    if (!qt || !withinLimits(qt, R, 1e-6)) throw new Error(`robot ${r.id}: target ${key} unreachable`);
    const up = Math.max(Math.min(0, R.zSafe - R.tool.off[2] - R.zTop), q0[2]);
    const A_ = ptp(q0, [q0[0], q0[1], up, q0[3]], [2]);
    let t0 = 0; if (A_.T > 0) { t0 = A_.T; for (let s = 0; s <= A_.T; s += 0.002) if (evalSeg(A_, s)[2] >= Math.min(up, q0[2] + 0.02)) { t0 = s; break; } }
    const segs = [{ joints: [2], t0: 0, seg: A_ }]; let prev = [q0[0], q0[1], up, q0[3]];
    const vias = (ROUTES[r.id]?.vias?.[`${r.at}>${key}`] || []).map((v) => qVia(r.id, v)).filter(Boolean);
    for (const qv of [...vias, qt]) { const H = ptp(prev, [qv[0], qv[1], up, qv[3]], [0, 1, 3]); segs.push({ joints: [0, 1, 3], t0, seg: H }); t0 += H.T; prev = [qv[0], qv[1], up, qv[3]]; }
    const tC = Math.max(A_.T, t0 - (vias.length ? 0 : 0.15 * segs[segs.length - 1].seg.T));
    segs.push({ joints: [2], t0: tC, seg: ptp([qt[0], qt[1], up, qt[3]], qt, [2]) });
    r.segs = segs; r.tm = 0; r.tEnd = Math.max(...segs.map((g) => g.t0 + g.seg.T)); r.disp = label;
    yield* waitMotion(r); r.at = key;
  }
  function* waitSw(name, timeout = Infinity, want = true) { let w = 0; while (io[name] !== want) { if (w >= timeout) return false; w += DT; yield; } return true; }
  function error(r, code, text) { r.err = { code, text }; r.prog = null; log(`robot ${r.id}: error ${code} - ${text}`, "fault"); }
  function* grip(r, closeName, openName, partName, code) {
    io[openName] = false; io[closeName] = true;
    if (!(yield* waitSw(partName, 0.5))) { error(r, code, "nothing between the jaws"); return false; } return true;
  }
  function* release(r, closeName, openName, isOpen) { io[closeName] = false; io[openName] = true; yield* waitSw(isOpen, 0.5); }
  function* programA() {
    const r = RB.A; r.line = LNA.motor; log("robot A: program main started"); yield;
    r.line = LNA.open0; io.GA_OPEN = true; yield;
    for (;;) {
      r.line = LNA.wreq; io.A_READY = true; r.disp = "robot A: waiting for A_FILL_REQ"; yield* waitSw("A_FILL_REQ"); io.A_READY = false;
      for (let i = 0; i < 8; i++) {
        const f = FLAVOURS.indexOf(RECIPE[i]);
        r.line = LNA.wpick; r.disp = `robot A: waiting for a ${RECIPE[i]} praline`; yield* waitSw(`A_PICK${f}`);
        r.line = LNA.jpick; yield* jump(r, `mag${f}`, `robot A: pick ${RECIPE[i]} praline (cavity ${i + 1})`);
        r.line = LNA.grip; if (!(yield* grip(r, "GA_CLOSE", "GA_OPEN", "GA_PART", 8101))) return;
        r.line = LNA.jplace; yield* jump(r, `cav${i}`, `robot A: place it in cavity ${i + 1}`);
        r.line = LNA.rel; yield* release(r, "GA_CLOSE", "GA_OPEN", "GA_IS_OPEN");
        r.line = LNA.next; yield;
      }
      r.line = LNA.park; yield* jump(r, "waitA", "robot A: box filled, back to the wait point"); io.A_FILL_DONE = true;
      r.line = LNA.wrel; yield* waitSw("A_FILL_REQ", Infinity, false); io.A_FILL_DONE = false;
    }
  }
  function* programB() {
    const r = RB.B; r.line = LNB.motor; log("robot B: program main started"); yield;
    r.line = LNB.open0; io.GB_OPEN = true; yield;
    for (;;) {
      r.line = LNB.wany; io.B_READY = true; r.disp = "robot B: waiting for B_BOX_REQ or B_LID_REQ";
      while (!io.B_BOX_REQ && !io.B_LID_REQ) yield;
      io.B_READY = false;
      if (io.B_BOX_REQ) {
        r.line = LNB.wbox; yield* waitSw("B_BOX_READY"); yield* jump(r, "boxmag", "robot B: pick an empty box");
        r.line = LNB.gbox; if (!(yield* grip(r, "GB_CLOSE", "GB_OPEN", "GB_PART", 8201))) return;
        r.line = LNB.jbox; yield* jump(r, "S1box", "robot B: box onto the shuttle at S1 (J4 +90 deg)");
        r.line = LNB.rbox; yield* release(r, "GB_CLOSE", "GB_OPEN", "GB_IS_OPEN");
        r.line = LNB.dbox; yield* jump(r, "waitB", "robot B: clear of S1"); io.B_BOX_DONE = true; yield* waitSw("B_BOX_REQ", Infinity, false); io.B_BOX_DONE = false;
      } else {
        r.line = LNB.wlid; yield* waitSw("B_LID_READY"); yield* jump(r, "lidmag", "robot B: pick a lid");
        r.line = LNB.glid; if (!(yield* grip(r, "GB_CLOSE", "GB_OPEN", "GB_PART", 8202))) return;
        r.line = LNB.jlid; yield* jump(r, "S2lid", "robot B: lid onto the box at S2");
        r.line = LNB.rlid; yield* release(r, "GB_CLOSE", "GB_OPEN", "GB_IS_OPEN");
        r.line = LNB.dlid; yield* jump(r, "waitB", "robot B: clear of S2"); io.B_LID_DONE = true; yield* waitSw("B_LID_REQ", Infinity, false); io.B_LID_DONE = false;
      }
    }
  }

  // ------------------------------------------------------------ PLC
  const P = { M: "B0", MIn: 0, MEnt: false, ok: false, cycles: 0, cycleT: [], startAt: 0.4, resetAt: null };
  for (const k of ["E0", "E1", "E2", "SB", "SL"]) { P[k] = "idle"; P[k + "In"] = 0; P[k + "Ent"] = false; }
  const nestBox = () => BX.find((b) => b.state === "nest");
  const MS = {
    B0: { enter: () => { io.Y_AIR = true; io.H_AMBER = true; }, wait: () => io.AIR_OK && io.START, next: () => { io.R_RUN = true; io.H_AMBER = false; io.H_GREEN = true; return "B1"; } },
    B1: { enter: () => { io.Y_CLAMP = false; io.RB_BOX_REQ = true; }, wait: () => io.RB_BOX_DONE && io.BOX_ON_NEST, next: () => { io.RB_BOX_REQ = false; return "B2"; } },
    B2: { enter: () => { io.Y_CLAMP = true; }, wait: () => io.CLAMPED, timeout: 1.0, next: "B3" },
    B3: { enter: () => { io.RA_FILL_REQ = true; }, wait: () => io.RA_FILL_DONE, next: () => { io.RA_FILL_REQ = false; return "B4"; } },
    B4: { enter: () => { io.Y_SHA = true; }, wait: () => io.SHA_EXT, timeout: 2.0, next: "B5" },
    B5: { enter: () => { io.CAM_TRIG = true; }, dwell: 0.12, next: () => { io.CAM_TRIG = false; P.ok = io.CAM_OK && !io.CAM_NG; return P.ok ? "B6" : "B7"; } },
    B6: { enter: () => { io.RB_LID_REQ = true; }, wait: () => io.RB_LID_DONE, next: () => { io.RB_LID_REQ = false; return "B7"; } },
    B7: { enter: () => { io.Y_SHB = true; }, wait: () => io.SHB_EXT, timeout: 2.0, next: () => (P.ok ? "B8a" : "B9") },
    B8a: { enter: () => { io.Y_PRESS_UP = false; io.Y_PRESS_DN = true; }, wait: () => io.PRESS_HOME, timeout: 1.5, next: () => { io.Y_PRESS_DN = false; io.Y_PRESS_UP = true; return "B8b"; } },
    B8b: { wait: () => io.PRESS_UP, timeout: 1.5, next: () => { io.Y_PRESS_UP = false; return "B9"; } },
    B9: { enter: () => { io.Y_CLAMP = false; io.Y_GOOD = P.ok && !opts.perturbReject; if (opts.perturb) io.Y_GOOD = true; }, wait: () => io.UNCLAMPED && (io.Y_GOOD ? io.DIV_GOOD : io.DIV_REJECT), timeout: 1.0, next: "B10a" },
    B10a: { enter: () => { io.Y_PUSH = true; }, wait: () => io.PUSH_EXT, timeout: 1.5, next: () => { io.Y_PUSH = false; return "B10b"; } },
    B10b: { wait: () => io.PUSH_RET, timeout: 1.5, next: "B11" },
    B11: { enter: () => { io.Y_SHA = false; io.Y_SHB = false; }, wait: () => io.SHA_RET && io.SHB_RET, timeout: 2.5, next: "B12" },
    B12: { next: () => { P.cycles++; P.cycleT.push(t); log(`box ${P.cycles} complete (${P.ok ? "good" : "reject"})`); io.Y_GOOD = false; return P.cycles >= nBoxes ? "END" : "B1"; } },
    END: { enter: () => { io.H_GREEN = false; io.H_AMBER = true; log("batch complete: the cell waits for the next order (amber)"); }, wait: () => false },
  };
  const escSM = (f) => ({
    idle: { wait: () => !io[`PICK${f}`] && io[`MAG${f}`] && io[`ESC${f}_RET`] && io.AIR_OK, next: "push" },
    push: { enter: () => { io[`Y_ESC${f}`] = true; }, wait: () => io[`ESC${f}_EXT`], timeout: 1.0, next: "back" },
    back: { enter: () => { io[`Y_ESC${f}`] = false; }, wait: () => io[`ESC${f}_RET`], timeout: 1.0, next: "idle" },
  });
  const sepSM = (pick, mag, y, ext, ret) => ({
    idle: { wait: () => !io[pick] && io[mag] && io[ret] && io.AIR_OK, next: "push" },
    push: { enter: () => { io[y] = true; }, wait: () => io[ext], timeout: 1.0, next: "back" },
    back: { enter: () => { io[y] = false; }, wait: () => io[ret], timeout: 1.5, next: "idle" },
  });
  const SMS = { M: MS, E0: escSM(0), E1: escSM(1), E2: escSM(2), SB: sepSM("BOX_PICK", "BOX_MAG", "Y_BOXSEP", "BOXSEP_EXT", "BOXSEP_RET"), SL: sepSM("LID_PICK", "LID_MAG", "Y_LIDSEP", "LIDSEP_EXT", "LIDSEP_RET") };
  function runSM(k) {
    const st = SMS[k][P[k]], ent = k + "Ent", tin = k + "In";
    if (!P[ent]) { P[ent] = true; P[tin] = t; if (st.enter) st.enter(); return; }
    const el = t - P[tin];
    if (st.dwell !== undefined) { if (el < st.dwell) return; }
    else if (st.wait && !st.wait()) {
      if (st.timeout && el > st.timeout && !hold) { hold = `step timeout in ${k === "M" ? P.M : `${k}.${P[k]}`} after ${st.timeout} s`; io.H_RED = true; io.H_GREEN = false; log(`PLC: ${hold}`, "fault"); }
      return;
    }
    P[k] = typeof st.next === "function" ? st.next() : st.next; P[ent] = false;
  }
  function plcScan() {
    io.START = t >= P.startAt && t < P.startAt + 0.2;
    io.RESET = P.resetAt !== null && t >= P.resetAt && t < P.resetAt + 0.2;
    if ((RB.A.err || RB.B.err) && !hold) { hold = `robot error`; io.H_RED = true; io.H_GREEN = false; }
    const lcHold = !io.LC_CLEAR || P.lcWait;
    if (!lcHold) for (const k of Object.keys(SMS)) runSM(k);
    for (let f = 0; f < 3; f++) if (t > 0.1 && !io[`MAG${f}`] && !io[`PICK${f}`] && !P[`warn${f}`]) { P[`warn${f}`] = true; io.H_AMBER = true; log(`PLC: ${FLAVOURS[f]} magazine empty, refill (amber)`, "fault"); }
    io.R_ERROR = !!(RB.A.err || RB.B.err);
  }

  // ------------------------------------------------------------ physics
  function valvesTick() {
    pn.pSup += ((io.Y_AIR ? 1 : 0) - pn.pSup) * Math.min(1, DT / (io.Y_AIR ? 0.15 : 0.04));
    const ok = pn.pSup > 0.68; if (ok !== io.AIR_OK) { io.AIR_OK = ok; log(`AIR_OK ${ok ? "on" : "off"}`); }
    for (const v of VALVES) {
      const c14 = v.coils.c14 ? io[v.coils.c14] : false, c12 = v.coils.c12 ? io[v.coils.c12] : false;
      let want = pn.spool[v.id];
      if (v.type === "S") want = c14 ? "b" : "a";
      else if (v.type === "D") want = c14 && !c12 ? "b" : c12 && !c14 ? "a" : want;
      else want = c14 && !c12 ? "b" : c12 && !c14 ? "a" : "c";
      if (want !== pn.spool[v.id]) { pn.pend[v.id] ??= t + 0.012; if (t >= pn.pend[v.id]) { pn.spool[v.id] = want; delete pn.pend[v.id]; } } else delete pn.pend[v.id];
      const sp = pn.spool[v.id];
      for (const port of ["4", "2"]) {
        const k = v[`out${port}`]; if (!k) continue;
        pn.closed[k] = sp === "c"; pn.toP[k] = !pn.closed[k] && (port === "4" ? sp === "b" : sp === "a");
        if (pn.closed[k]) continue;
        pn.p[k] += ((pn.toP[k] ? pn.pSup : 0) - pn.p[k]) * Math.min(1, DT / (pn.toP[k] ? 0.015 : 0.05));
      }
    }
  }
  const drive = (act) => { const v = VALVES.find((x) => x.act === act), e = ["gA", "gB"].includes(act) ? "2" : "4"; const pe = pn.p[v[`out${e}`]] ?? 0, pr = pn.p[v[`out${e === "4" ? "2" : "4"}`]] ?? 0; return pe - pr > 0.25 ? 1 : pr - pe > 0.25 ? -1 : 0; };
  function actuatorsTick() {
    for (const [k, a] of Object.entries(ACTUATORS)) {
      const d = drive(k); if (!d) continue;
      if (k === "lidSep" && F.lidJam !== undefined && lidsTaken >= F.lidJam - 1) continue;      // jammed: no movement
      if (["pusher", "diverter", "press"].includes(k) && !io.LC_CLEAR) continue;                 // output zone held while the curtain is broken
      let lim = 1;
      if (d > 0) {
        if (k === "clamp" && nestBox()) lim = a.contact;
        if (k === "gA" && (RB.A.held !== null || pralineAtJaws())) lim = 0.75;
        if (k === "gB" && (RB.B.held !== null || flatAtJaws())) lim = 0.40;
        if (k === "press") lim = pressLimit();
      }
      const rate = DT / a.t[d > 0 ? 0 : 1] * Math.sqrt(Math.max(0.05, pn.pSup));
      A[k] = d > 0 ? Math.min(lim, A[k] + rate) : Math.max(0, A[k] - rate);
    }
    for (let f = 0; f < 3; f++) { io[`ESC${f}_RET`] = A[`esc${f}`] < 0.03; io[`ESC${f}_EXT`] = A[`esc${f}`] > 0.97; }
    io.BOXSEP_RET = A.boxSep < 0.03; io.BOXSEP_EXT = A.boxSep > 0.97; io.LIDSEP_RET = A.lidSep < 0.03; io.LIDSEP_EXT = A.lidSep > 0.97;
    io.SHA_RET = A.shA < 0.02; io.SHA_EXT = A.shA > 0.98; io.SHB_RET = A.shB < 0.02; io.SHB_EXT = A.shB > 0.98;
    io.CLAMPED = A.clamp > 0.85 && !!nestBox(); io.UNCLAMPED = A.clamp < 0.04;
    io.PRESS_UP = A.press < 0.03; io.PRESS_HOME = A.press > 0.48;
    io.PUSH_RET = A.pusher < 0.03; io.PUSH_EXT = A.pusher > 0.97; io.DIV_REJECT = A.diverter < 0.03; io.DIV_GOOD = A.diverter > 0.97;
    io.GA_IS_OPEN = A.gA < 0.03; io.GA_PART = A.gA > 0.7 && RB.A.held !== null;
    io.GB_IS_OPEN = A.gB < 0.03; io.GB_PART = A.gB > 0.36 && RB.B.held !== null;
    // grip / release
    if (A.gA >= 0.75 - 1e-9 && RB.A.held === null && pralineAtJaws()) { const p = pralineAtJaws(); p.state = "toolA"; RB.A.held = p; log(`robot A: ${p.flav} praline gripped`); }
    if (A.gA < 0.6 && RB.A.held) { const p = RB.A.held; RB.A.held = null; const c = tcp(RB.A), b = nestBox();
      const i = b ? [...Array(8).keys()].find((j) => { const [x, y] = cavity([b.pose[0], b.pose[1]], j, b.pose[3]); return Math.hypot(c[0] - x, c[1] - y) < 0.004; }) : undefined;
      if (b && i !== undefined) { p.state = "box"; p.box = b.id; p.cav = i; b.fill[i] = p.flav; } else { p.state = "rest"; log("robot A: praline released off the box", "fault"); } }
    if (A.gB >= 0.40 - 1e-9 && RB.B.held === null && flatAtJaws()) { const o = flatAtJaws(); o.state = "toolB"; RB.B.held = o; if (o.kind === "lid") lidsTaken++; log(`robot B: ${o.kind} gripped`); }
    if (A.gB < 0.3 && RB.B.held) { const o = RB.B.held; RB.B.held = null; const c = tcp(RB.B);
      if (o.kind === "box") { o.state = "nest"; log(`robot B: box ${o.id + 1} on the shuttle`); }
      else { const b = nestBox(); if (b && Math.hypot(c[0] - b.pose[0], c[1] - b.pose[1]) < 0.004) { o.state = "onbox"; o.box = b.id; b.lid = o.id; log(`robot B: lid on box ${b.id + 1}`); } else o.state = "rest"; } }
  }
  function pressLimit() { const b = nestBox(); return b && b.lid !== null && A.shB > 0.98 ? 0.5 : 1; }   // pad meets the lid at 44 %, seats it at 50 %
  const pick = (list, st, x, y, z, tol = 0.004) => list.find((o) => o.state === st && Math.hypot(o.pose[0] - x, o.pose[1] - y) < tol && Math.abs(o.pose[2] - z) < 0.006);
  function pralineAtJaws() { const c = tcp(RB.A); return PR.find((p) => p.state === "nest" && Math.hypot(c[0] - p.pose[0], c[1] - p.pose[1]) < 0.004 && Math.abs(c[2] - RB.A.R.tool.grip - p.pose[2]) < 0.005); }
  function flatAtJaws() {
    const c = tcp(RB.B), g = RB.B.R.tool.grip;
    const b = BX.find((o) => o.state === "pick" && Math.hypot(c[0] - o.pose[0], c[1] - o.pose[1]) < 0.004 && Math.abs(c[2] - g - o.pose[2]) < 0.005);
    if (b) { b.kind = "box"; return b; }
    const l = LD.find((o) => o.state === "pick" && Math.hypot(c[0] - o.pose[0], c[1] - o.pose[1]) < 0.004 && Math.abs(c[2] - 0.003 - o.pose[2]) < 0.005);
    if (l) { l.kind = "lid"; return l; }
    return null;
  }
  // ------------------------------------------------------------ parts motion
  function partsTick() {
    const nx = nestX(A.shA, A.shB);
    // magazines: escapements move the lowest praline to the pick nest; the stack drops when the pusher is back
    MAGS.forEach((m, f) => {
      const low = PR.find((p) => p.mag === f && p.state === "mag" && p.k === 0);
      if (low && io[`Y_ESC${f}`]) { low.pose[0] = Math.max(low.pose[0], lerp(m.x, m.pickX, A[`esc${f}`])); if (A[`esc${f}`] > 0.97) low.state = "nest"; }   // pushed only while the coil is on
      if (!PR.some((p) => p.mag === f && p.state === "mag" && p.k === 0) && A[`esc${f}`] < 0.05) for (const p of PR) if (p.mag === f && p.state === "mag") { p.k--; p.pose[2] = m.z + p.k * PRALINE.h; }
      io[`PICK${f}`] = PR.some((p) => p.mag === f && p.state === "nest"); io[`MAG${f}`] = PR.some((p) => p.mag === f && p.state === "mag");
      io[`A_PICK${f}`] = io[`PICK${f}`];
    });
    for (const [list, M, sep, dz, pickN, magN, readyN, coil] of [[BX, BOXMAG, "boxSep", BOX.H, "BOX_PICK", "BOX_MAG", "B_BOX_READY", "Y_BOXSEP"], [LD, LIDMAG, "lidSep", LID.H, "LID_PICK", "LID_MAG", "B_LID_READY", "Y_LIDSEP"]]) {
      const low = list.find((o) => o.state === "mag" && o.k === 0);
      if (low && io[coil]) { low.pose[0] = Math.max(low.pose[0], lerp(M.x, M.pickX, A[sep])); if (A[sep] > 0.97) low.state = "pick"; }
      if (!list.some((o) => o.state === "mag" && o.k === 0) && A[sep] < 0.05) for (const o of list) if (o.state === "mag") { o.k--; o.pose[2] = M.z + o.k * dz; }
      io[pickN] = list.some((o) => o.state === "pick"); io[magN] = list.some((o) => o.state === "mag"); io[readyN] = io[pickN];
    }
    // held parts follow the tools
    if (RB.A.held) { const c = tcp(RB.A); RB.A.held.pose = [c[0], c[1], c[2] - RB.A.R.tool.grip, c[3], 0]; }
    if (RB.B.held) { const c = tcp(RB.B), o = RB.B.held; o.pose = [c[0], c[1], c[2] - (o.kind === "box" ? RB.B.R.tool.grip : 0.003), c[3] + Math.PI / 2, 0]; }
    // box on the nest, then pushed off, down the chute, into a tote
    for (const b of BX) {
      if (b.state === "nest") {
        b.pose = [nx, SHUTTLE.y, SHUTTLE.nest, 0, 0];
        if (A.pusher > 0.02 && Math.abs(nx - S(2)[0]) < 0.002) { b.pose[1] = SHUTTLE.y - Math.max(0, A.pusher * 0.10 - 0.005); if (A.pusher > 0.95) { b.state = "chute"; b.t0 = t; b.dest = A.diverter > 0.5 ? "ok" : "ng"; } }
      } else if (b.state === "chute") {
        const u = Math.min(1, (t - b.t0) / 0.45), tote = TOTES[b.dest], n = b.dest === "ok" ? okN : ngN;
        const a = [nx, SHUTTLE.y - 0.095, SHUTTLE.nest], m = [S(2)[0], CHUTE.y1, CHUTE.z1 + 0.01], e = [tote[0], tote[1], TOTES.floor + n * BOX.H];
        b.pose = u < 0.5 ? [lerp(a[0], m[0], u * 2), lerp(a[1], m[1], u * 2), lerp(a[2], m[2], u * 2), 0, -0.4 * Math.min(1, u * 4)] : [lerp(m[0], e[0], (u - 0.5) * 2), lerp(m[1], e[1], (u - 0.5) * 2), lerp(m[2], e[2], ((u - 0.5) * 2) ** 2), lerp(0, 0.25, (u - 0.5) * 2), lerp(-0.4, 0, (u - 0.5) * 2)];
        if (u >= 1) { b.state = "tote"; b.pose = [e[0], e[1], e[2], 0.25, 0]; if (b.dest === "ok") okN++; else ngN++; log(`box ${b.id + 1} lands in the ${b.dest === "ok" ? "good" : "reject"} tote`); }
      }
    }
    io.BOX_ON_NEST = !!nestBox() && A.pusher < 0.5;
    // pralines and lid follow their box
    for (const p of PR) if (p.state === "box") { const b = BX[p.box]; const [x, y] = cavity([b.pose[0], b.pose[1]], p.cav, b.pose[3]); p.pose = [x, y, b.pose[2] + BOX.floor, b.pose[3], b.pose[4]]; }
    for (const l of LD) if (l.state === "onbox" || l.state === "pressed") {
      const b = BX[l.box], padZ = PRESS.padUp - 0.05 * A.press;
      let z = b.pose[2] + BOX.H + (l.state === "pressed" ? 0 : LID.proud);
      if (l.state === "onbox" && b.state === "nest" && A.shB > 0.98 && padZ < z + LID.H) { z = Math.max(b.pose[2] + BOX.H, padZ - LID.H); if (z <= b.pose[2] + BOX.H + 1e-4) { l.state = "pressed"; log(`press: lid seated on box ${b.id + 1} (PRESS_HOME)`); } }
      l.pose = [b.pose[0], b.pose[1], z, b.pose[3], b.pose[4]];
    }
    // camera: count + flavour per cavity against the recipe
    if (io.CAM_TRIG && !camPending && camFlashUntil < t - 0.05) { camPending = t + 0.05; camFlashUntil = t + 0.1; io.CAM_OK = io.CAM_NG = false; }
    if (camPending && t >= camPending) {
      camPending = null; const b = nestBox();
      const bad = b ? b.fill.map((f, i) => (f === RECIPE[i] ? null : `cavity ${i + 1}: ${f || "empty"} (recipe ${RECIPE[i]})`)).filter(Boolean) : ["no box"];
      io.CAM_OK = !bad.length; io.CAM_NG = !!bad.length;
      log(`camera -BF1: box ${b ? b.id + 1 : "?"} ${bad.length ? "NG - " + bad.join(", ") : "OK - 8 pralines as the recipe"}`, bad.length ? "fault" : "");
    }
  }
  // ------------------------------------------------------------ robots, safety, wiring
  function robotsTick() {
    io.A_FILL_REQ = io.RA_FILL_REQ; io.B_BOX_REQ = io.RB_BOX_REQ; io.B_LID_REQ = io.RB_LID_REQ;
    if (F.curtain !== undefined && !P.lcDone && P.cycles === F.curtain - 1 && P.M === "B10a") { P.lcDone = true; io.LC_CLEAR = false; P.lcAt = t; log("operator reaches into the tote area: LC_CLEAR off, robots stop, output pneumatics held", "fault"); }
    if (P.lcAt !== undefined && !io.LC_CLEAR && t > P.lcAt + 1.2) { io.LC_CLEAR = true; P.lcWait = true; P.resetAt = t + 0.8; log("hand out of the light curtain: waiting for RESET"); }
    if (P.lcWait && io.RESET) { P.lcWait = false; log("operator presses RESET: the cell resumes"); }
    for (const r of Object.values(RB)) {
      r.rate = !io.LC_CLEAR || P.lcWait ? Math.max(0, r.rate - DT / 0.06) : Math.min(1, r.rate + DT / 0.12);
      if (r.segs.length) r.tm += DT * r.rate;
      if (!r.prog && !r.started && io.R_RUN) { r.started = true; r.prog = r.id === "A" ? programA() : programB(); }
      if (r.prog && r.rate > 0.5) { const s = r.prog.next(); if (s.done) r.prog = null; }
    }
    io.RA_READY = io.A_READY; io.RA_FILL_DONE = io.A_FILL_DONE; io.RB_READY = io.B_READY; io.RB_BOX_DONE = io.B_BOX_DONE; io.RB_LID_DONE = io.B_LID_DONE;
  }
  function lineState(k) {
    if (k === "T00") return "air";
    if (k === "T01" || k === "T01B") return pn.pSup > 0.05 ? (io.Y_AIR ? "air" : "exh") : "vent";
    if (pn.closed[k]) return pn.p[k] > 0.1 ? "trap" : "vent";
    if (pn.toP[k]) return pn.pSup > 0.1 ? "air" : "vent";
    return pn.p[k] > 0.08 ? "exh" : "vent";
  }
  const r5 = (a) => a.map((v) => +v.toFixed(4));
  function record() {
    const b = nestBox();
    frames.push({
      t: +t.toFixed(3), step: STEP_INDEX[P.M.replace(/[ab]$/, "")] ?? 0, plc: P.M, qA: qAt(RB.A, RB.A.tm), qB: qAt(RB.B, RB.B.tm),
      lineA: RB.A.line, lineB: RB.B.line, dispA: RB.A.disp, dispB: RB.B.disp, act: { ...A }, pSup: pn.pSup, spool: { ...pn.spool },
      lines: TUBES.map(lineState).join(","), io: IO_NAMES.map((n) => (io[n] ? 1 : 0)).join(""),
      PR: PR.map((p) => r5(p.pose)), BX: BX.map((o) => r5(o.pose)), LD: LD.map((o) => r5(o.pose)),
      fill: b ? b.fill.slice() : null, cam: t < camFlashUntil, ok: okN, ng: ngN, hold, err: RB.A.err?.code || RB.B.err?.code || 0, rate: RB.A.rate,
      heldA: RB.A.held ? "praline" : null, heldB: RB.B.held ? RB.B.held.kind : null, sm: [P.E0, P.E1, P.E2, P.SB, P.SL].join(","),
    });
  }
  let nextFrame = 0, endAt = null, lastSig = "", lastProgress = 0;
  for (let n = 0; n < 400000; n++) {
    plcScan(); robotsTick(); valvesTick(); actuatorsTick(); partsTick();
    if (t >= nextFrame - 1e-9) { record(); nextFrame += FRAME_DT; }
    const sig = `${P.M}|${RB.A.line}|${RB.B.line}|${RB.A.disp}|${RB.B.disp}`;
    if (sig !== lastSig) { lastSig = sig; lastProgress = t; }
    if (endAt === null) {
      if (P.cycles >= nBoxes) { endAt = t + 0.8; log(`all ${nBoxes} boxes done`); }
      else if (hold && t - lastProgress > 1.5) endAt = t + 0.5;
      else if (t - lastProgress > 3 && t > 3) { endAt = t + 0.3; if (!hold) { hold = [0, 1, 2].some((f) => !io[`MAG${f}`] && !io[`PICK${f}`]) ? "waiting for pralines: refill the magazine" : "sequence waiting"; log(`PLC: ${hold}`, "fault"); } }
    }
    if (endAt !== null && t >= endAt) break;
    t += DT;
  }
  const ct = P.cycleT.map((v, i, a) => (i ? v - a[i - 1] : null)).filter((v) => v !== null);
  return { frames, events, meta: {
    id: run.id, label: run.label, explain: run.explain, duration: +t.toFixed(3), cycles: P.cycles, completed: P.cycles >= nBoxes && !hold,
    cycleTime: ct.length ? +(ct.reduce((s, v) => s + v, 0) / ct.length).toFixed(3) : null, good: okN, reject: ngN, hold,
    robotError: RB.A.err || RB.B.err, pralines: PR.map((p) => p.flav),
    boxes: BX.map((b) => ({ id: b.id, state: b.state, dest: b.dest || null, fill: b.fill.slice(), lid: b.lid !== null ? LD[b.lid].state : null })),
  } };
}
