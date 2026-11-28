# Hero animation (Blender 5.3, Cycles HIP on RX 7600)

1. Download "BMW M3 Competition G80" by SLB (Sketchfab, CC-BY-4.0) as glTF into `blender/assets/g80/` (git-ignored).
2. `blender -b --factory-startup -P blender/scene_build.py` builds `cardanic_hero.blend` (studio, Black Sapphire paint, two-piece driveshaft with Cardanic PU support + label, x-ray reveal, camera path, 180 frames).
3. Test: `blender -b blender/cardanic_hero.blend -P blender/render.py -- --frames 1,70,150,180 --out blender/renders/test --samples 24 --pct 50`
4. Full: `blender -b blender/cardanic_hero.blend -P blender/render.py -- --all --out blender/renders/full --samples 48 --skip-existing`
5. `node tools/encode-hero.mjs` writes the web frame sequences + poster into `site/public/hero/`.

Label texture: `blender/assets/tex/label.png` (generated, Bahnschrift).

# Configurator parts (real driveshaft hardware for /custom)

`site/public/models/parts/*.glb` are generated from Federico's UDS parametric pipeline (`blender/uds/pipeline/`):
forged yokes, crosses and the flex disc are SDF meshes, the rest are turned profiles. The exporter patches the
pipeline for the web: bearing caps pressed 1.9 mm below a wide machined spot face with a 1 mm edge chamfer, outside snap
rings in a bore chamfer with one end gap, a forging parting line on the yokes, a moulded flex disc with through windows
and alternating hardware at all six bushings (written by Codex). The caps are exported as their own mesh with cap-local
UVs (`gltfpack -kv` keeps them); the viewer presses the maker's mark into them with a normal map.

    python blender/export_config_parts.py                 # all parts
    python blender/export_config_parts.py --only cv_end   # one part (comma list)
    python blender/export_config_parts.py --no-preview    # skip the Eevee previews
    python blender/export_config_parts.py --lite-only     # only the phone set (<name>_lite.glb)

Needs the system Python with numpy + scikit-image, Blender 5.3 at `D:\Blender\blender.exe` and Node (the last step runs
`npx -y gltfpack -cc -kn -km -ke -vn 10`, meshopt; Draco/KTX2 are not supported by the viewer). Previews of every part go
to `blender/renders/config_parts/`, intermediate GLBs and the build log to `blender/uds/out/config_parts/`.

Parts: `flex_end`, `ujoint_end_flange` (round 4 bolt), `ujoint_end_flange6`, `ujoint_end_flange_lobed`, `ujoint_end_slip`,
`ujoint_end_weld` (loose outboard caps), `double_cardan` (CV head, round 4 bolt flange), `double_cardan_flange6`,
`double_cardan_lobed`, `double_cardan_slip`, `double_cardan_weld`, `cv_end`, `center_bearing`.
Contract (see the header of `site/src/components/configurator/scene.ts`): metres, axis +X, origin at the tube weld, end
parts run toward -X, the centre bearing runs +X over `length_mm`; joints are authored as a Spicer 1350 and the viewer
scales them per series. The root node carries `weld_r_mm` (tube radius at the weld). Every part also exists as
`<name>_lite.glb` (about half the triangles) which the viewer loads on phones and low-memory devices.

Hardware that follows the configurator options is not in the GLBs; the viewer builds it and the exporter records where
it goes (root extras, mm from the weld): slip parts carry `barrel_at_mm` / `barrel_r_mm` (barrel and internal splines
from the spline count and diameter), `cv_end` carries `cv_tip_mm`, `can_at_mm`, `boot_r_mm`, `shaft_r_mm`,
`clamp_at_mm` (outer race with the selected bolt count and pitch circle, can, clamps, bolts with the hardware kit),
`center_bearing` carries `bearing_at_mm`, `bearing_r_mm`, `stub_r_mm`, `joint_at_mm` (the OEM / Cardanic PU / JXB
carrier is built at its real size, independent of the joint series). The in-tube slip is fully procedural.
