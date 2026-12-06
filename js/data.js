// Static content of the praline box cell: valves, actuators, tubes, I/O, steps, two robot programs, runs, part info, quiz.
import { FLAVOURS } from "./layout.js";

// Valve types: S = 5/2 single solenoid spring return, D = 5/2 double solenoid (bistable), C = 5/3 closed centre.
export const VALVES = [
  { id: "qm1", tag: "-QM1", mf: "A", type: "S", coils: { c14: "Y_ESC0" }, out4: "T02", out2: "T03", act: "esc0", desc: "escapement dark: 14 = push one praline to the pick nest" },
  { id: "qm2", tag: "-QM2", mf: "A", type: "S", coils: { c14: "Y_ESC1" }, out4: "T04", out2: "T05", act: "esc1", desc: "escapement milk" },
  { id: "qm3", tag: "-QM3", mf: "A", type: "S", coils: { c14: "Y_ESC2" }, out4: "T06", out2: "T07", act: "esc2", desc: "escapement ruby" },
  { id: "qm4", tag: "-QM4", mf: "A", type: "S", coils: { c14: "Y_BOXSEP" }, out4: "T08", out2: "T09", act: "boxSep", desc: "box separator: 14 = push the lowest box to the pick position" },
  { id: "qm5", tag: "-QM5", mf: "A", type: "S", coils: { c14: "Y_LIDSEP" }, out4: "T10", out2: "T11", act: "lidSep", desc: "lid separator: 14 = push the lowest lid to the pick position" },
  { id: "qm6", tag: "-QM6", mf: "A", type: "S", coils: { c14: "Y_SHA" }, out4: "T12", out2: "T13", act: "shA", desc: "shuttle cylinder A: 14 = S1 -> S2" },
  { id: "qm7", tag: "-QM7", mf: "A", type: "S", coils: { c14: "Y_SHB" }, out4: "T14", out2: "T15", act: "shB", desc: "shuttle cylinder B: 14 = S2 -> S3" },
  { id: "qm8", tag: "-QM8", mf: "A", type: "S", coils: { c14: "Y_CLAMP" }, out4: "T16", out2: "T17", act: "clamp", desc: "box clamps: 14 = clamp" },
  { id: "qm9", tag: "-QM9", mf: "B", type: "C", coils: { c14: "Y_PRESS_DN", c12: "Y_PRESS_UP" }, out4: "T18", out2: "T19", act: "press", desc: "lid press, 5/3 closed centre: 14 = down, 12 = up" },
  { id: "qm10", tag: "-QM10", mf: "B", type: "S", coils: { c14: "Y_PUSH" }, out4: "T20", out2: "T21", act: "pusher", desc: "out pusher: 14 = push the box off the shuttle onto the chute" },
  { id: "qm11", tag: "-QM11", mf: "B", type: "S", coils: { c14: "Y_GOOD" }, out4: "T22", out2: "T23", act: "diverter", desc: "chute diverter: 14 = good tote, off (spring) = reject tote: fail-safe" },
  { id: "qm12", tag: "-QM12", mf: "B", type: "D", coils: { c12: "GA_CLOSE", c14: "GA_OPEN" }, out2: "T24", out4: "T25", act: "gA", desc: "robot A gripper: 12 = close, 14 = open (robot A outputs)" },
  { id: "qm13", tag: "-QM13", mf: "B", type: "D", coils: { c12: "GB_CLOSE", c14: "GB_OPEN" }, out2: "T26", out4: "T27", act: "gB", desc: "robot B gripper: 12 = close, 14 = open (robot B outputs)" },
];
export const ACTUATORS = {
  esc0: { tag: "-MM1", title: "Escapement dark: guided cylinder Ø16 × 50", stroke: 0.05, t: [0.15, 0.15], sensors: { ret: "ESC0_RET", ext: "ESC0_EXT" } },
  esc1: { tag: "-MM2", title: "Escapement milk: guided cylinder Ø16 × 50", stroke: 0.05, t: [0.15, 0.15], sensors: { ret: "ESC1_RET", ext: "ESC1_EXT" } },
  esc2: { tag: "-MM3", title: "Escapement ruby: guided cylinder Ø16 × 50", stroke: 0.05, t: [0.15, 0.15], sensors: { ret: "ESC2_RET", ext: "ESC2_EXT" } },
  boxSep: { tag: "-MM4", title: "Box separator: guided cylinder Ø16 × 100", stroke: 0.10, t: [0.25, 0.25], sensors: { ret: "BOXSEP_RET", ext: "BOXSEP_EXT" } },
  lidSep: { tag: "-MM5", title: "Lid separator: guided cylinder Ø16 × 100", stroke: 0.10, t: [0.25, 0.25], sensors: { ret: "LIDSEP_RET", ext: "LIDSEP_EXT" } },
  shA: { tag: "-MM6", title: "Shuttle cylinder A: ISO 15552 Ø32 × 200", stroke: 0.20, t: [0.55, 0.55], sensors: { ret: "SHA_RET", ext: "SHA_EXT" } },
  shB: { tag: "-MM7", title: "Shuttle cylinder B: ISO 15552 Ø32 × 200 (rides on A)", stroke: 0.20, t: [0.55, 0.55], sensors: { ret: "SHB_RET", ext: "SHB_EXT" } },
  clamp: { tag: "-MM8", title: "Box clamps: 2 × guided cylinder Ø16 × 25", stroke: 0.025, t: [0.12, 0.12], contact: 0.022 / 0.025, sensors: { part: "CLAMPED", ret: "UNCLAMPED" } },
  press: { tag: "-MM10", title: "Lid press: guided cylinder Ø25 × 50, 295 N at 6 bar", stroke: 0.05, t: [0.30, 0.30], sensors: { ret: "PRESS_UP", home: "PRESS_HOME" } },
  pusher: { tag: "-MM11", title: "Out pusher: ISO 15552 Ø32 × 100", stroke: 0.10, t: [0.30, 0.30], sensors: { ret: "PUSH_RET", ext: "PUSH_EXT" } },
  diverter: { tag: "-MM12", title: "Chute diverter: guided cylinder Ø16 × 25", stroke: 0.025, t: [0.10, 0.10], sensors: { ret: "DIV_REJECT", ext: "DIV_GOOD" } },
  gA: { tag: "-MM13", title: "Robot A gripper: parallel gripper bore 16, flat fingers", stroke: 0.004, t: [0.05, 0.05], sensors: { part: "GA_PART", ret: "GA_IS_OPEN" } },
  gB: { tag: "-MM14", title: "Robot B gripper: parallel gripper bore 25, wide flat fingers", stroke: 0.008, t: [0.06, 0.06], sensors: { part: "GB_PART", ret: "GB_IS_OPEN" } },
};
export const TUBES = ["T00", "T01", "T01B", ...VALVES.flatMap((v) => [v.out4, v.out2].filter(Boolean))];
export const SUPPLY_INFO = { T00: "T00 supply: FRL -> -QM0 soft-start / dump valve", T01: "T01 supply: -QM0 -> manifold A", T01B: "T01B supply: -QM0 -> manifold B" };

// ---------------------------------------------------------------- I/O
export const PLC_IO = [
  ["ESC0_RET", "DI0"], ["ESC0_EXT", "DI1"], ["ESC1_RET", "DI2"], ["ESC1_EXT", "DI3"], ["ESC2_RET", "DI4"], ["ESC2_EXT", "DI5"],
  ["PICK0", "DI6"], ["PICK1", "DI7"], ["PICK2", "DI8"], ["MAG0", "DI9"], ["MAG1", "DI10"], ["MAG2", "DI11"],
  ["BOXSEP_RET", "DI12"], ["BOXSEP_EXT", "DI13"], ["BOX_PICK", "DI14"], ["BOX_MAG", "DI15"],
  ["LIDSEP_RET", "DI16"], ["LIDSEP_EXT", "DI17"], ["LID_PICK", "DI18"], ["LID_MAG", "DI19"],
  ["SHA_RET", "DI20"], ["SHA_EXT", "DI21"], ["SHB_RET", "DI22"], ["SHB_EXT", "DI23"], ["CLAMPED", "DI24"], ["UNCLAMPED", "DI25"], ["BOX_ON_NEST", "DI26"],
  ["PRESS_UP", "DI27"], ["PRESS_HOME", "DI28"], ["PUSH_RET", "DI29"], ["PUSH_EXT", "DI30"], ["DIV_REJECT", "DI31"], ["DIV_GOOD", "DI32"],
  ["CAM_OK", "DI33"], ["CAM_NG", "DI34"], ["LC_CLEAR", "DI35"], ["ESTOP_OK", "DI36"], ["AIR_OK", "DI37"], ["START", "DI38"], ["RESET", "DI39"],
  ["RA_READY", "DI40"], ["RA_FILL_DONE", "DI41"], ["RB_READY", "DI42"], ["RB_BOX_DONE", "DI43"], ["RB_LID_DONE", "DI44"], ["R_ERROR", "DI45"],
  ["Y_ESC0", "DO0"], ["Y_ESC1", "DO1"], ["Y_ESC2", "DO2"], ["Y_BOXSEP", "DO3"], ["Y_LIDSEP", "DO4"], ["Y_SHA", "DO5"], ["Y_SHB", "DO6"], ["Y_CLAMP", "DO7"],
  ["Y_PRESS_DN", "DO8"], ["Y_PRESS_UP", "DO9"], ["Y_PUSH", "DO10"], ["Y_GOOD", "DO11"], ["CAM_TRIG", "DO12"], ["Y_AIR", "DO13"],
  ["H_GREEN", "DO14"], ["H_AMBER", "DO15"], ["H_RED", "DO16"], ["R_RUN", "DO17"], ["RA_FILL_REQ", "DO18"], ["RB_BOX_REQ", "DO19"], ["RB_LID_REQ", "DO20"],
];
export const ROBOT_IO = [
  ["A_FILL_REQ", "A In 0"], ["A_PICK0", "A In 1"], ["A_PICK1", "A In 2"], ["A_PICK2", "A In 3"], ["GA_PART", "A In 8"], ["GA_IS_OPEN", "A In 9"],
  ["A_READY", "A Out 0"], ["A_FILL_DONE", "A Out 1"], ["GA_CLOSE", "A Out 8"], ["GA_OPEN", "A Out 9"],
  ["B_BOX_REQ", "B In 0"], ["B_LID_REQ", "B In 1"], ["B_BOX_READY", "B In 2"], ["B_LID_READY", "B In 3"], ["GB_PART", "B In 8"], ["GB_IS_OPEN", "B In 9"],
  ["B_READY", "B Out 0"], ["B_BOX_DONE", "B Out 1"], ["B_LID_DONE", "B Out 2"], ["GB_CLOSE", "B Out 8"], ["GB_OPEN", "B Out 9"],
];
export const IO_NAMES = [...PLC_IO.map((r) => r[0]), ...ROBOT_IO.map((r) => r[0])];
export const IO_INFO = {
  PICK0: "-BG1 dark praline in its pick nest", PICK1: "-BG2 milk praline in its pick nest", PICK2: "-BG3 ruby praline in its pick nest",
  MAG0: "-BG4 dark magazine not empty", MAG1: "-BG5 milk magazine not empty", MAG2: "-BG6 ruby magazine not empty",
  BOX_PICK: "-BG7 empty box at the pick position", BOX_MAG: "-BG8 boxes left", LID_PICK: "-BG9 lid at the pick position", LID_MAG: "-BG10 lids left",
  BOX_ON_NEST: "-BG11 box on the shuttle nest", CAM_OK: "-BF1 box OK: 8 pralines, flavours as the recipe", CAM_NG: "-BF1 box rejected",
  LC_CLEAR: "-BF2 light curtain at the totes clear", RA_FILL_REQ: "robot A In 0: box clamped at S1, fill it", RB_BOX_REQ: "robot B In 0: shuttle empty at S1, bring a box",
  RB_LID_REQ: "robot B In 1: box checked OK at S2, put the lid on",
};

// ---------------------------------------------------------------- steps (box sequence = the timeline)
export const STEPS = [
  "B0 init: air on, start both robot programs",
  "B1 robot B puts an empty box on the shuttle at S1",
  "B2 clamp the box",
  "B3 robot A fills the 8 cavities by the recipe",
  "B4 shuttle S1 -> S2",
  "B5 camera checks the box (8 pralines, flavours)",
  "B6 robot B puts the lid on (OK boxes only)",
  "B7 shuttle S2 -> S3",
  "B8 press the lid (OK boxes only)",
  "B9 unclamp, set the diverter (good only on a positive check)",
  "B10 push the box onto the chute",
  "B11 shuttle back to S1",
  "B12 box complete",
];
export const STEP_INDEX = Object.fromEntries(STEPS.map((s, i) => [s.split(" ")[0], i]));
export const PLC_SEQ = [
  ["B0", "set Y_AIR H_AMBER", "AIR_OK & START", "then R_RUN"],
  ["B1", "set RB_BOX_REQ", "RB_BOX_DONE & BOX_ON_NEST", "timeout 8 s"],
  ["B2", "set Y_CLAMP", "CLAMPED", "timeout 1 s"],
  ["B3", "set RA_FILL_REQ", "RA_FILL_DONE", "timeout 30 s"],
  ["B4", "set Y_SHA", "SHA_EXT", "timeout 2 s"],
  ["B5", "pulse CAM_TRIG", "CAM_OK or CAM_NG", "latch the verdict"],
  ["B6", "set RB_LID_REQ (OK only)", "RB_LID_DONE", "timeout 8 s"],
  ["B7", "set Y_SHB", "SHB_EXT", "timeout 2 s"],
  ["B8", "Y_PRESS_DN, then Y_PRESS_UP (OK only)", "PRESS_HOME, then PRESS_UP", "timeout 1.5 s"],
  ["B9", "reset Y_CLAMP · Y_GOOD = OK", "UNCLAMPED & (DIV_GOOD or DIV_REJECT)", "spring = reject"],
  ["B10", "set Y_PUSH, then reset", "PUSH_EXT, then PUSH_RET", ""],
  ["B11", "reset Y_SHA Y_SHB", "SHA_RET & SHB_RET", "count good / reject"],
  ["side", "escapements, box and lid separators refill their pick nests on their own", "pick nest empty & magazine not empty", ""],
];

// ---------------------------------------------------------------- robot programs (SPEL+, illustrative)
export const PROGRAM_A = [
  ["fn", "Function main             ' robot A: filling"],
  ["motor", "  Motor On : Power High : Speed 60 : Accel 60, 60"],
  ["open0", "  On GA_OPEN"],
  ["do", "  Do"],
  ["wreq", "    On A_READY : Wait Sw(A_FILL_REQ) : Off A_READY"],
  ["for", "    For i = 0 To 7"],
  ["wpick", "      Wait Sw(A_PICK(recipe(i)))     ' praline of that flavour in its nest"],
  ["jpick", "      Jump P_mag(recipe(i)) LimZ Z_SAFE"],
  ["grip", "      Off GA_OPEN : On GA_CLOSE : Wait Sw(GA_PART), 0.5 : If TW Then Error 8101"],
  ["jplace", "      Jump P_cav(i) LimZ Z_SAFE"],
  ["rel", "      Off GA_CLOSE : On GA_OPEN : Wait Sw(GA_IS_OPEN), 0.5"],
  ["next", "    Next i"],
  ["park", "    Jump P_wait LimZ Z_SAFE : On A_FILL_DONE"],
  ["wrel", "    Wait Sw(A_FILL_REQ) = Off : Off A_FILL_DONE"],
  ["loop", "  Loop"],
  ["fend", "Fend"],
];
export const PROGRAM_B = [
  ["fn", "Function main             ' robot B: boxes and lids"],
  ["motor", "  Motor On : Power High : Speed 60 : Accel 60, 60"],
  ["open0", "  On GB_OPEN"],
  ["do", "  Do"],
  ["wany", "    On B_READY : Wait Sw(B_BOX_REQ) Or Sw(B_LID_REQ) : Off B_READY"],
  ["ifbox", "    If Sw(B_BOX_REQ) Then"],
  ["wbox", "      Wait Sw(B_BOX_READY) : Jump P_boxmag LimZ Z_SAFE"],
  ["gbox", "      Off GB_OPEN : On GB_CLOSE : Wait Sw(GB_PART), 0.5 : If TW Then Error 8201"],
  ["jbox", "      Jump P_S1 :U(90) LimZ Z_SAFE      ' turn the box 90 deg onto the shuttle"],
  ["rbox", "      Off GB_CLOSE : On GB_OPEN : Wait Sw(GB_IS_OPEN), 0.5"],
  ["dbox", "      Jump P_wait LimZ Z_SAFE : On B_BOX_DONE : Wait Sw(B_BOX_REQ) = Off : Off B_BOX_DONE"],
  ["else", "    Else"],
  ["wlid", "      Wait Sw(B_LID_READY) : Jump P_lidmag LimZ Z_SAFE"],
  ["glid", "      Off GB_OPEN : On GB_CLOSE : Wait Sw(GB_PART), 0.5 : If TW Then Error 8202"],
  ["jlid", "      Jump P_S2 :U(90) LimZ Z_SAFE"],
  ["rlid", "      Off GB_CLOSE : On GB_OPEN : Wait Sw(GB_IS_OPEN), 0.5"],
  ["dlid", "      Jump P_wait LimZ Z_SAFE : On B_LID_DONE : Wait Sw(B_LID_REQ) = Off : Off B_LID_DONE"],
  ["endif", "    EndIf"],
  ["loop", "  Loop"],
  ["fend", "Fend"],
];
export const LNA = Object.fromEntries(PROGRAM_A.map(([k], i) => [k, i]));
export const LNB = Object.fromEntries(PROGRAM_B.map(([k], i) => [k, i]));

// ---------------------------------------------------------------- runs
export const RUNS = [
  { id: "normal", label: "Normal run", fault: null,
    explain: "Normal run: 4 boxes. Robot B puts an empty box on the shuttle, robot A fills it by the recipe (3 dark, 3 milk, 2 ruby), the camera checks it, robot B puts the lid on, the press seats the lid and the pusher sends the box down the chute into the good tote." },
  { id: "wrong", label: "Wrong flavour in the milk magazine", fault: { wrong: { mag: 1, k: 4, as: "dark" } },
    explain: "A dark praline was loaded into the milk magazine. Robot A does not check flavours: it places what the escapement gives. The camera sees a dark praline where the recipe wants milk, the box gets no lid and no press, and the diverter sends it to the reject tote. GOOD 3 / REJECT 1." },
  { id: "empty", label: "Ruby magazine runs empty", fault: { counts: [12, 12, 5] },
    explain: "The ruby magazine holds only 5 pralines (2 per box). In the third box the magazine runs empty: MAG2 goes off, the PLC switches the amber lamp on (refill) and robot A waits for a ruby praline; the cell stops cleanly with that box half full." },
  { id: "lidjam", label: "Lid separator jams", fault: { lidJam: 2 },
    explain: "Before the second lid the lid separator sticks (no movement although -QM5 switches). LIDSEP_EXT never comes, the PLC raises a step timeout with the red lamp, robot B waits for B_LID_READY and the box waits at S2." },
  { id: "curtain", label: "Light curtain broken at the totes", fault: { curtain: 2 },
    explain: "While box 2 is being pushed onto the chute the operator reaches into the tote area. LC_CLEAR drops: the PLC holds the pneumatics in the output zone (pusher and diverter stay, the press stays up) and both robots make a protective stop. When the hand is out and RESET is pressed, everything resumes." },
];

// ---------------------------------------------------------------- component info (Part tab)
export const PARTS = {
  robotA: ["-MR1", "Epson T3-401S, robot A (filling)", "Picks pralines from the three flavour magazines and places them by the recipe into the 8 cavities. Gripper valve -QM12 is switched by robot A outputs."],
  robotB: ["-MR2", "Epson T3-401S, robot B (boxes and lids)", "Puts empty boxes on the shuttle (turned 90 deg with J4) and lids on checked boxes. Gripper valve -QM13 is switched by robot B outputs."],
  riserA: ["", "Robot A riser, 190 mm", ""], riserB: ["", "Robot B riser, 220 mm", ""],
  shA: ["-MM6", "Shuttle cylinder A, ISO 15552 Ø32 × 200", "Fixed. A out = S2."], shB: ["-MM7", "Shuttle cylinder B, ISO 15552 Ø32 × 200", "Rides on A's rod. A and B out = S3. Two 2-position cylinders in tandem give a 3-position axis."],
  rail: ["-BX1", "Profile rail guide size 15, 960 mm", "Carries the box nest between S1, S2 and S3."],
  clampL: ["-MM8", "Box clamp, guided cylinder Ø16 × 25", "Valve -QM8 drives both clamps."], clampR: ["-MM8", "Box clamp, guided cylinder Ø16 × 25", "Valve -QM8 drives both clamps."],
  esc0: ["-MM1", "Escapement dark, guided cylinder Ø16 × 50", "Pushes the lowest praline out of the dark magazine to its pick nest."],
  esc1: ["-MM2", "Escapement milk, guided cylinder Ø16 × 50", ""], esc2: ["-MM3", "Escapement ruby, guided cylinder Ø16 × 50", ""],
  boxSep: ["-MM4", "Box separator, guided cylinder Ø16 × 100", "Pushes the lowest empty box out of the stack."], lidSep: ["-MM5", "Lid separator, guided cylinder Ø16 × 100", "Pushes the lowest lid out of the stack."],
  press: ["-MM10", "Lid press, guided cylinder Ø25 × 50", "Seats the lid (it sits 3 mm proud). 5/3 closed-centre valve -QM9."], pressCol: ["", "C-frame press column, slot-8 40 × 80", ""], pressBeam: ["", "Press beam, slot-8 40 × 80", ""],
  pusher: ["-MM11", "Out pusher, ISO 15552 Ø32 × 100", "Pushes the box off the nest onto the chute."], diverter: ["-MM12", "Chute diverter, guided cylinder Ø16 × 25", "Spring position = reject tote. Only a positive camera check makes the PLC switch -QM11 to the good tote (fail-safe)."],
  cam: ["-BF1", "Smart camera VC1 over S2", "Counts the pralines and checks each cavity's flavour against the recipe."], camBr: ["", "Adjustable camera bracket", ""], camPost: ["", "Camera post, slot-6 20 × 20", ""],
  lcTX: ["-BF2", "Safety light curtain type 4, emitter", "Guards the tote area."], lcRX: ["-BF2", "Safety light curtain type 4, receiver", ""],
  mvA: ["-QM0A", "Valve manifold ISO 15407-1, 8 stations", "Escapements, separators, shuttle, clamps."], mvB: ["-QM0B", "Valve manifold ISO 15407-1, 6 stations", "Press, pusher, diverter, both robot grippers; one blanking plate."],
  frl: ["-AZ1", "Air service unit G1/4", ""], dv: ["-QM0", "Soft-start / dump valve (FabKit M1)", "Coil Y_AIR from the E-stop-switched group; pressure switch AIR_OK."],
  cab: ["+UC1", "Control cabinet 400 × 300 × 210 (FabKit)", "PLC -KF1, PSU -TB1, MCB -FC1."], plc: ["-KF1", "Compact PLC 16 DI / 16 DO + 8 DI", ""], psu: ["-TB1", "24 V power supply 5 A", ""], mcb: ["-FC1", "Miniature circuit breaker C6", ""],
  stack: ["-PF1", "Stack light (FabKit M1)", ""], estop: ["-SF1", "E-stop (FabKit M1)", ""], buttons: ["-SF2", "START / RESET (FabKit M1)", ""],
  tote: ["-WB1", "Good tote (FabKit M1)", ""], bin_r: ["-WB2", "Reject tote (FabKit M1)", ""],
  nest: ["", "Box nest on the shuttle carriage", "Raised so the clamps clear the tandem cylinders."], chute: ["", "Outfeed chute with diverter flap", ""],
  magazine: ["", "Praline magazine tube", "Gravity stack above the escapement."], boxmag: ["-WG1", "Box magazine", "Empty boxes, turned 90 deg."], lidmag: ["-WG2", "Lid magazine", ""],
  box: ["", "Praline box, 2 × 4 cavities", ""], lid: ["", "Box lid", ""], praline: ["", "Praline", "Dark dome, milk square or ruby heart."],
  gA: ["-MM13", "Robot A gripper, parallel, bore 16", ""], gB: ["-MM14", "Robot B gripper, parallel, bore 25", ""],
};

// ---------------------------------------------------------------- quiz
export const QUIZ = [
  { q: "Which robot puts the empty box on the shuttle?", answer: ["robotB"], hint: "The one that also handles the lids.", explain: "Robot B (-MR2): boxes and lids are flat parts of the same width, one gripper does both." },
  { q: "Which component gives the shuttle its third position?", answer: ["shB"], hint: "Two 2-position cylinders.", explain: "Cylinder B rides on cylinder A: A out = S2, A and B out = S3." },
  { q: "Which device decides that a box may get a lid?", answer: ["cam"], hint: "It looks at S2.", explain: "The smart camera -BF1 checks count and flavours against the recipe; only CAM_OK boxes get a lid and the press." },
  { q: "Which actuator keeps NG boxes out of the good tote?", answer: ["diverter"], hint: "At the end of the chute.", explain: "The diverter -MM12: its spring position is the reject tote, only a positive check switches it to the good tote (fail-safe)." },
  { q: "Which valve holds the press with both coils off?", answer: ["qm9"], hint: "Three positions.", explain: "-QM9, 5/3 closed centre." },
  { q: "Which cylinder brings the next dark praline to robot A?", answer: ["esc0"], hint: "Under the dark magazine tube.", explain: "The escapement -MM1 pushes the lowest praline to the pick nest when the nest is empty." },
];
export { FLAVOURS };
