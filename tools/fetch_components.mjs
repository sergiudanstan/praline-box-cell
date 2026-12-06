// Downloads the FabKit catalogue parts this cell uses (GLB + JSON spec) into assets/components/.
// FabKit parts are CC BY 4.0 (attribution: FabKit, https://fabkit.dev); the licence of every file is
// copied from the catalogue into assets/components/SOURCES.json.
// Usage: node tools/fetch_components.mjs
import { mkdirSync, writeFileSync, existsSync } from "node:fs";

const BASE = "https://fabkit.dev/";
export const PARTS = [
  ["cylinder_iso15552", "32_S200"],         // box shuttle, two in tandem -MM6 / -MM7
  ["cylinder_iso15552", "32_S100"],         // out pusher -MM11
  ["guided_cylinder_v2", "16_S25"],         // box clamps -MM8
  ["guided_cylinder_v2", "16_S50"],         // praline escapements -MM1..-MM3
  ["guided_cylinder_v2", "16_S100"],        // box and lid separators -MM4 / -MM5
  ["guided_cylinder_v2", "25_S50"],         // lid press -MM10
  ["parallel_gripper_v2", "16"],            // robot A gripper (pralines)
  ["parallel_gripper_v2", "25"],            // robot B gripper (boxes, lids)
  ["gripper_finger_v2", "16-flat"],
  ["gripper_finger_v2", "25-flat"],
  ["valve_52_iso15407_v2", "18-S"],
  ["valve_52_iso15407_v2", "18-D"],
  ["valve_52_iso15407_v2", "18-53C"],
  ["valve_manifold_iso15407_v2", "18_S8"],
  ["valve_manifold_iso15407_v2", "18_S6"],
  ["valve_blank_plate_v2", "18"],
  ["silencer_v2", "G1-8"],
  ["frl_unit_v2", "G1-4"],
  ["smart_camera", "VC1"],                  // box check camera -BF1
  ["camera_bracket_v2", "S"],
  ["safety_light_curtain_v2", "TX-450"],
  ["safety_light_curtain_v2", "RX-450"],
  ["profile_rail_guide", "15_L960"],
  ["profile_slot8_v2", "40x80_L500"],       // press column
  ["profile_slot8_v2", "40x80_L200"],       // press beam
  ["profile_slot8_v2", "40x40_L1000"],      // table frame
  ["profile_slot6", "20x20_L500"],          // camera post
  ["enclosure_v2", "400x300x210"],          // control cabinet +UC1
  ["plc_compact_v2", "16DI-16DO-8DI"],
  ["psu_24v_v2", "5A"],
  ["mcb_v2", "C6"],
];

if (import.meta.url === `file://${process.argv[1]}`) {
  const out = new URL("../assets/components/", import.meta.url);
  mkdirSync(out, { recursive: true });
  const cat = await (await fetch(BASE + "data/components.json")).json();
  const sources = [];
  for (const [id, v] of PARTS) {
    const fam = cat.families.find((f) => f.id === id);
    const variant = fam?.variants.find((x) => x.id === v);
    if (!variant) throw new Error(`not in the FabKit catalogue: ${id} ${v}`);
    const name = `${id}_${v}`;
    for (const [kind, ext] of [["glb", "glb"], ["json", "json"]]) {
      const file = new URL(`${name}.${ext}`, out);
      if (existsSync(file)) continue;
      const r = await fetch(BASE + variant.files[kind].href);
      if (!r.ok) throw new Error(`${r.status} ${variant.files[kind].href}`);
      writeFileSync(file, Buffer.from(await r.arrayBuffer()));
    }
    sources.push({ file: `${name}.glb`, title: fam.title, variant: v, standard: fam.standard_short, licence: fam.licence,
      url: `${BASE}component.html?id=${id}&v=${encodeURIComponent(v)}` });
    console.log("ok", name);
  }
  writeFileSync(new URL("SOURCES.json", out), JSON.stringify(sources, null, 2) + "\n");
}
