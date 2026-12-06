// Layout of the praline box cell. Metres, Z up. Origin: centre of the 1.6 x 0.8 m plate top,
// +x to the right (output side), -y to the operator.
export const deg = Math.PI / 180;
export const PLATE = { w: 1.6, d: 0.8, t: 0.015, legH: 0.85, holes: [] };

// box: cardboard tray 2 x 4 cavities, long side along x on the shuttle
export const BOX = { L: 0.140, W: 0.076, H: 0.024, pitch: [0.032, 0.034], floor: 0.006, cols: 4, rows: 2 };
export const LID = { L: 0.142, W: 0.078, H: 0.006, proud: 0.003 };        // sits 3 mm proud until pressed
export const PRALINE = { d: 0.026, h: 0.018 };
export const FLAVOURS = ["dark", "milk", "ruby"];
export const RECIPE = ["dark", "milk", "ruby", "dark", "milk", "dark", "ruby", "milk"];   // cavity 0..7, row-major

// 3-position box shuttle along x: profile rail 15 x 960, two ISO 15552 32x200 in tandem in front of it
export const SHUTTLE = {
  y: 0.0, xS1: -0.20, step: 0.200, railX: 0.0,     // S1 fill, S2 lid + camera, S3 press + out
  carriageTop: 0.024, nest: 0.080,                 // box bottom on the raised nest
  cylY: -0.085, cylZ: 0.030, cylRearX: -0.78, rodRet: 0.327,   // ISO 15552 32x200: rod end 327 mm from the rear face, retracted
};
SHUTTLE.yoke = SHUTTLE.cylRearX + 2 * SHUTTLE.rodRet - SHUTTLE.xS1;   // carriage sits this far behind (-x) the rod end of B
export const S = (k) => [SHUTTLE.xS1 + SHUTTLE.step * k, SHUTTLE.y];
export const cavity = (k, i, yaw = 0) => {                    // cavity i of the box at station k (or at [x, y])
  const c = i % BOX.cols, r = Math.floor(i / BOX.cols), [x, y] = Array.isArray(k) ? k : S(k);
  const dx = (c - (BOX.cols - 1) / 2) * BOX.pitch[0], dy = ((BOX.rows - 1) / 2 - r) * BOX.pitch[1];
  return [x + dx * Math.cos(yaw) - dy * Math.sin(yaw), y + dx * Math.sin(yaw) + dy * Math.cos(yaw)];
};

// flavour magazines (vertical tubes) with guided-cylinder escapements pushing +x to the pick nests
export const MAGS = FLAVOURS.map((f, i) => ({ flavour: f, x: -0.70, y: 0.25 - i * 0.135, pickX: -0.64, z: 0.080, tubeTop: 0.30, n: 12 }));
// box and lid magazines for robot B (stacked 90 deg turned: long side along y), separators push +x
export const BOXMAG = { x: -0.535, y: -0.28, pickX: -0.42, z: 0.060, n: 5 };
export const LIDMAG = { x: -0.535, y: -0.10, pickX: -0.42, z: 0.080, n: 6 };
// C-frame lid press over S3 (column right of S3), out pusher behind S3, chute with a diverter flap into two totes
export const PRESS = { column: [0.42, 0.0], beam: [0.247, 0.327], beamX: [0.15, 0.44], padUp: 0.135 };   // guided 25x50 hangs from the beam
export const PUSHER = { x: 0.20, rearY: 0.292, z: 0.092 };      // ISO 15552 32x100 pointing -y, plate just behind the box
export const CHUTE = { y0: -0.045, y1: -0.15, z0: 0.078, z1: 0.020 };
export const TOTES = { ok: [0.33, -0.26], ng: [0.13, -0.26], top: 0.008, floor: -0.105 };   // 50 mm gap between them for the diverter drive
export const CAMERA = { x: 0.0, y: 0.16, z: 0.32, tilt: 144 };     // looks down at S2 from behind
export const CURTAIN = { y: -0.39, x0: 0.06, x1: 0.56 };              // in front of the totes
export const CABINET = { x: 0.58, y: 0.29 };                          // FabKit enclosure 400x300x210 standing on the plate, back right
export const MANIFOLDS = { A: [-0.15, 0.34], B: [0.08, 0.34] };
export const FRL = { x: 0.31, y: 0.36 };

// two Epson T3-401S: robot A fills (flavour magazines on its left), robot B handles boxes and lids
const T3BASE = { L1: 0.225, L2: 0.175, stroke: 0.150, lim: [132 * deg, 141 * deg, 0.150, 360 * deg],
  shaftEnd0: 0.1607, shaftLen: 0.330, arm1: [0.1923, 0.2273], arm2: [0.2362, 0.4127] };
export const ROBOTS = {
  A: { ...T3BASE, id: "A", x: -0.42, y: 0.22, face: -90 * deg, riser: 0.190,
       tool: { off: [0, 0, -0.1285], grip: 0.009 }, zSafe: 0.215 },   // gripper 16, flat fingers: TCP = grip point
  B: { ...T3BASE, id: "B", x: -0.08, y: -0.23, face: 90 * deg, riser: 0.220,
       tool: { off: [0, 0, -0.161], grip: 0.012 }, zSafe: 0.215 },    // gripper 25, wide flat fingers
};
for (const r of Object.values(ROBOTS)) r.zTop = r.riser + r.shaftEnd0;   // shaft end height at J3 = 0
