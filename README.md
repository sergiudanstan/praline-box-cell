# Praline box cell — two Epson T3 robots, FabKit pneumatics and a box shuttle

[![CI](https://github.com/sergiudanstan/praline-box-cell/actions/workflows/ci.yml/badge.svg)](https://github.com/sergiudanstan/praline-box-cell/actions/workflows/ci.yml)
[![CodeQL](https://github.com/sergiudanstan/praline-box-cell/actions/workflows/codeql.yml/badge.svg)](https://github.com/sergiudanstan/praline-box-cell/actions/workflows/codeql.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/sergiudanstan/praline-box-cell/badge)](https://scorecard.dev/viewer/?uri=github.com/sergiudanstan/praline-box-cell)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)


Interactive browser demo of a praline packing cell on a 1.6 × 0.8 m table: **two Epson T3-401S** SCARA robots, three flavour
magazines with pneumatic escapements, box and lid magazines with pneumatic separators, a **3-position box shuttle** (two ISO 15552
cylinders in tandem on a profile rail), a smart camera that checks every box against the recipe, a C-frame **lid press**, an out
pusher and a chute with a pneumatic diverter into a good and a reject tote. Air view, electrical view, live ISO 1219 diagram, P&ID,
PLC and robot I/O, two SPEL+ listings, recipe / camera tab, quiz, run log and five runs with faults.

**[Launch the praline packing demo](https://sergiudanstan.github.io/praline-box-cell/)** · [Releases](https://github.com/sergiudanstan/praline-box-cell/releases)

> Educational browser simulation. The modeled recipe, inspection, robot and PLC examples, pneumatics and interlocks do not validate physical machinery, food safety or a production process.

## Packing workflow

```mermaid
flowchart LR
  A[Empty box and magazine feed] --> B[Recipe filling]
  B --> C[Simulated camera inspection]
  C -->|Pass| D[Lid and press]
  D --> E[Good tote]
  C -->|Fail| F[Reject tote]
```

## Quick start

Locally: open `Open demo.command` (macOS), or run `python3 -m http.server 8797 --bind 127.0.0.1` in this folder and visit
http://127.0.0.1:8797/. Tests: `npm ci --ignore-scripts && npm test && npm run test:smoke` (see CONTRIBUTING.md).

## The cell

1. **Robot B (-MR2), boxes and lids**: takes an empty box from the box magazine, turns it 90° with J4 and puts it on the shuttle at
   **S1**; later it puts a lid on every box the camera passed at **S2**. Gripper bore 25 with wide flat fingers on jaw extensions.
2. **Box shuttle**: the box nest rides on a size-15 profile rail, driven by two ISO 15552 Ø32 × 200 cylinders in tandem (B rides on
   A's rod): S1 fill, S2 camera + lid, S3 press + out. Two guided Ø16 × 25 clamps hold the box at its ends.
3. **Robot A (-MR1), filling**: picks pralines from the dark, milk and ruby pick nests and places them by the recipe
   (3 dark, 3 milk, 2 ruby) into the 2 × 4 cavities. Gripper bore 16 with flat fingers.
4. **Feeders**: three magazine tubes, each with a guided Ø16 × 50 escapement, part-present and magazine sensors; box and lid stacks
   with guided Ø16 × 100 separators. Five side sequences of the PLC keep the pick nests full.
5. **Camera -BF1** over S2: counts the pralines and checks each cavity's flavour; only checked boxes get a lid and the press.
6. **Lid press**: guided Ø25 × 50 on a slot-8 C-frame, 5/3 closed-centre valve, PRESS_HOME proves the lid is seated.
7. **Out**: ISO 15552 Ø32 × 100 pusher onto a chute; the diverter's spring position is the reject tote, only a positive check
   switches it to the good tote (fail-safe). Light curtain at the totes, E-stop, dump valve.

13 valves on two ISO 15407 manifolds (8 + 6 stations, one blank). Robot paths use planned elbows, tool yaws and via points
(`tools/plan_paths.mjs`); the clearance model covers both robots against the station and against each other. Simulated cycle
about 25 s per box.

## Runs

Normal (4 boxes, GOOD 4) · a dark praline in the milk magazine: camera NG, no lid, reject (GOOD 3 / REJECT 1) · ruby magazine
runs empty in box 3, amber lamp, robot A waits · lid separator jams: step timeout, box waits at S2 · light curtain broken while a
box is pushed out: robots and output pneumatics stop, resume after RESET.

## Files

- `js/sim.js` — simulator: the box sequence and five side sequences of the PLC, two T3 programs (SPEL+ semantics), generic valve
  and cylinder model, camera check, parts. `js/data.js` — valves, actuators, I/O, steps, programs, runs, part info, quiz.
- `js/kin.js`, `js/layout.js`, `js/routes.js` (generated) — T3 kinematics for both robots, station layout, planned paths.
- `js/clearance.js` — coarse clearance model (robots vs station, robot vs robot). `js/iso.js` — ISO 1219 diagram and P&ID from the valve list.
- `tools/fetch_components.mjs` downloads the FabKit catalogue parts; `tools/build_station.mjs` builds `assets/station.glb` and
  `assets/ports.json` from them and from `FabKit_M1_machine.glb`; `tools/plan_paths.mjs` writes `js/routes.js`.
- `tests/run.mjs` — 61 checks (reach, joint limits, clearance ≥ 10 mm, recipe and fail-safe sorting, shuttle interlocks, every
  fault run); `--perturb` ignores the camera verdict and must fail. `tests/smoke.mjs` — headless Chrome page test.

## FabKit catalogue parts used

| Part | Size | Standard | Source |
|---|---|---|---|
| ISO 15552 cylinder | 32_S200 | ISO 15552 | [catalogue](https://fabkit.dev/component.html?id=cylinder_iso15552&v=32_S200) |
| ISO 15552 cylinder | 32_S100 | ISO 15552 | [catalogue](https://fabkit.dev/component.html?id=cylinder_iso15552&v=32_S100) |
| Guided cylinder | 16_S25 | Catalogue pattern | [catalogue](https://fabkit.dev/component.html?id=guided_cylinder_v2&v=16_S25) |
| Guided cylinder | 16_S50 | Catalogue pattern | [catalogue](https://fabkit.dev/component.html?id=guided_cylinder_v2&v=16_S50) |
| Guided cylinder | 16_S100 | Catalogue pattern | [catalogue](https://fabkit.dev/component.html?id=guided_cylinder_v2&v=16_S100) |
| Guided cylinder | 25_S50 | Catalogue pattern | [catalogue](https://fabkit.dev/component.html?id=guided_cylinder_v2&v=25_S50) |
| Pneumatic parallel gripper | 16 | Catalogue pattern | [catalogue](https://fabkit.dev/component.html?id=parallel_gripper_v2&v=16) |
| Pneumatic parallel gripper | 25 | Catalogue pattern | [catalogue](https://fabkit.dev/component.html?id=parallel_gripper_v2&v=25) |
| Gripper finger | 16-flat | Custom tooling | [catalogue](https://fabkit.dev/component.html?id=gripper_finger_v2&v=16-flat) |
| Gripper finger | 25-flat | Custom tooling | [catalogue](https://fabkit.dev/component.html?id=gripper_finger_v2&v=25-flat) |
| ISO 15407 5/2 valve | 18-S | ISO 15407-1 | [catalogue](https://fabkit.dev/component.html?id=valve_52_iso15407_v2&v=18-S) |
| ISO 15407 5/2 valve | 18-D | ISO 15407-1 | [catalogue](https://fabkit.dev/component.html?id=valve_52_iso15407_v2&v=18-D) |
| ISO 15407 5/2 valve | 18-53C | ISO 15407-1 | [catalogue](https://fabkit.dev/component.html?id=valve_52_iso15407_v2&v=18-53C) |
| ISO 15407 valve manifold | 18_S8 | ISO 15407-1 | [catalogue](https://fabkit.dev/component.html?id=valve_manifold_iso15407_v2&v=18_S8) |
| ISO 15407 valve manifold | 18_S6 | ISO 15407-1 | [catalogue](https://fabkit.dev/component.html?id=valve_manifold_iso15407_v2&v=18_S6) |
| ISO 15407 blanking plate | 18 | ISO 15407-1 | [catalogue](https://fabkit.dev/component.html?id=valve_blank_plate_v2&v=18) |
| Exhaust silencer | G1-8 | ISO 228-1 | [catalogue](https://fabkit.dev/component.html?id=silencer_v2&v=G1-8) |
| FRL unit | G1-4 | ISO 228-1 | [catalogue](https://fabkit.dev/component.html?id=frl_unit_v2&v=G1-4) |
| Smart camera | VC1 | IEC 61131-2 I/O | [catalogue](https://fabkit.dev/component.html?id=smart_camera&v=VC1) |
| Adjustable camera bracket | S | Catalogue (generic) | [catalogue](https://fabkit.dev/component.html?id=camera_bracket_v2&v=S) |
| Safety light curtain Type 4 | TX-450 | IEC 61496 | [catalogue](https://fabkit.dev/component.html?id=safety_light_curtain_v2&v=TX-450) |
| Safety light curtain Type 4 | RX-450 | IEC 61496 | [catalogue](https://fabkit.dev/component.html?id=safety_light_curtain_v2&v=RX-450) |
| Profile rail linear guide | 15_L960 | ISO 12090-1 | [catalogue](https://fabkit.dev/component.html?id=profile_rail_guide&v=15_L960) |
| Slot-8 aluminium profile | 40x80_L500 | Slot 8 series (industry) | [catalogue](https://fabkit.dev/component.html?id=profile_slot8_v2&v=40x80_L500) |
| Slot-8 aluminium profile | 40x80_L200 | Slot 8 series (industry) | [catalogue](https://fabkit.dev/component.html?id=profile_slot8_v2&v=40x80_L200) |
| Slot-8 aluminium profile | 40x40_L1000 | Slot 8 series (industry) | [catalogue](https://fabkit.dev/component.html?id=profile_slot8_v2&v=40x40_L1000) |
| Slot-6 aluminium profile 20x20 | 20x20_L500 | Slot 6 series (industry) | [catalogue](https://fabkit.dev/component.html?id=profile_slot6&v=20x20_L500) |
| Wall control enclosure | 400x300x210 | IEC 62208 | [catalogue](https://fabkit.dev/component.html?id=enclosure_v2&v=400x300x210) |
| Compact PLC | 16DI-16DO-8DI | IEC 61131-2 | [catalogue](https://fabkit.dev/component.html?id=plc_compact_v2&v=16DI-16DO-8DI) |
| 24 V DC power supply, 1-phase | 5A | IEC 61204-7 | [catalogue](https://fabkit.dev/component.html?id=psu_24v_v2&v=5A) |
| Miniature circuit breaker 1P | C6 | IEC 60898-1 | [catalogue](https://fabkit.dev/component.html?id=mcb_v2&v=C6) |

From the FabKit M1 machine model: stack light, E-stop, START / RESET box, dump valve and the two totes.

## Credits and limits

FabKit M1 machine model and the catalogue parts above: © FabKit, https://fabkit.dev, CC BY 4.0, modified and assembled as described
(see THIRD_PARTY_NOTICES.md). Robot model: Epson T3-401S CAD, Seiko Epson retains all rights. Three.js (MIT). Code: MIT.
This is a teaching model, not a validated machine design: forces, cycle time, gripper choice (a real line would use vacuum or
custom fingers for pralines), clearances (coarse envelopes) and the safety concept need checking on real equipment and in Epson RC+.
