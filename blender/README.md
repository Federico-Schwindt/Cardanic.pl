# Hero animation (Blender 5.3, Cycles HIP on RX 7600)

1. Download "BMW M3 Competition G80" by SLB (Sketchfab, CC-BY-4.0) as glTF into `blender/assets/g80/` (git-ignored),
   and the drivetrain models named at the top of `scene_build.py` into `blender/assets/parts/`.
2. `node tools/export-hero-shaft.mjs` (site dev server running) writes `blender/assets/shaft/hero_shaft.glb`: the shaft
   the configurator shows on `/custom` for the G80 build, so the hero and the configurator show the same part (CAD
   joints, welds, balance plates, label). Edit `HERO_BUILD` in that script to change the build.
3. `python tools/make-plate.py` writes the CARDANIC number plate (`blender/assets/tex/plate.png`).
4. `blender -b --factory-startup -P blender/scene_build.py` builds `cardanic_hero.blend`: studio, Black Sapphire paint,
   roundel and number plate on the nose, the shaft bolted to companion flanges on the gearbox output and the diff
   pinion, x-ray reveal, camera path, 180 frames in full HD.
5. Test: `blender -b blender/cardanic_hero.blend -P blender/render.py -- --frames 1,60,125,150,180 --out blender/renders/test --samples 48 --pct 60`
6. Full: `python tools/render-hero.py blender/renders/full` renders all 180 frames and resumes after any stop. Before
   each batch it reads the free video memory: with 3.5 GB free the batch goes to the RX 7600 (about 35 s a frame,
   under 2 hours in all), otherwise to the CPU at low priority (about 160 s a frame). A game or another 3D app that
   takes the video memory mid-render only costs time, not the render.
7. `node tools/encode-hero.mjs blender/renders/full` (needs ffmpeg) writes the film the home hero plays, as H.264
   and AV1 in 1080p and 720p, and the poster, into `site/public/hero/`. The hero plays it by itself once and holds
   on the last picture (`HERO_MODE = 'video'` in `site/src/components/home/Hero.astro`). For the older hero that is
   scrubbed by scrolling, add `--sequence` (it also writes the 180 stills) and set `HERO_MODE = 'scroll'`.

How the scene is laid out (all in `scene_build.py`, constants at the top):
- The car points to -Y and the camera travels down its left side, so the side view reads like the configurator and
  its drawings: front on the left, rear on the right. `SIDE = -1` mirrors camera and lights.
- The engine sits as in the car: radiator at the nose, flywheel end on the gearbox bell housing.
- A two-piece shaft is a broken line, not a straight one: the gearbox output is above the diff pinion
  (`DRIVELINE_UP`), the front section drops 2 degrees to the centre joint (`Z_CENTER_JOINT`) and the rear section runs
  on to the diff. A lattice that stands still moves the turning shaft onto that line.

Blender always renders stills, never straight to a video file: a crashed render resumes where it stopped, one frame
can be redone alone, and the film (or the stills of the scrubbed hero) is encoded from them in seconds.

Working in an open Blender window: `D:/Blender/blender.exe blender/cardanic_hero.blend -P tools/blender-live/live_bridge.py`,
then `python tools/blender-live/live_send.py <commands.py>` runs Python in that window (used because SketchUp's MCP
plugin and Blender's MCP add-on listen on the same port, 9876). `scene_build.py` also runs inside the open window.

# Configurator parts (real driveshaft hardware for /custom)

`site/public/models/parts/*.glb` are exact B-rep CAD models (`blender/parts_cad/`, build123d on OCCT 8) finished in
Blender. They replaced the SDF/voxel meshes of `export_config_parts.py` (kept for reference, no longer used).

- `cadlib.py` - helpers: turned profiles with true arc fillets, chamfered hexes, multi-radius fillets (risky ones run in
  a child process, `fillet_worker.py`, because OCCT can crash on awkward chains), face classification, tessellation
  with analytic per-vertex normals (every B-rep face meshed on its own, `MinSize` keeps small fillets on big radii from
  shattering), normal welding across tangent seams.
- `ujoint.py` - Spicer 1350, inside-lock: cups (30.2 mm, 92.1 mm across the faces, recessed 1.2 mm below the spot face),
  DIN 472 circlips with lugs and tool holes in a bore groove, lip seals, forged cross with ground trunnions and trimmed
  forging flats, grease zerk.
- `yokes.py` - forgings from a turned blank: ears trimmed by the eye outline (tangent flanks), forged rolls, milled ear
  flats with a circular spot face, saddle cut about the bore axis with blended corners, then the machined features
  (bores, mouth chamfers, circlip grooves, flange faces, pilot recess, chamfered bolt holes). Tube (weld) yoke, flange
  yoke (round 4 bolt, 6 bolt DIN style, lobed 4 arm), slip yoke with expansion plug, end yoke, double cardan H-yoke.
- `flex.py`, `cv.py`, `carriers.py` (the first versions written by Codex) - BMW-style guibo end with alternating M10
  hardware, CV tube adapter and boot, and the three centre bearing carriers: the OEM pressed-steel hanger
  (`carrier_oem`), the Cardanic PU unit (`carrier_pu`: billet housing with two slotted tabs, cast PU insert with its
  lip, trough and collar) and the JXB billet carrier (`carrier_jxb`: split ring with a drilled ear on each side, clamp
  screws, split insert, stepped boot).
- `center.py` - centre bearing sections, one per centre joint. All start with the same stub section (swaged stub,
  ribbed boot with clamps, sealed bearing, slingers, nut); then `center_bearing` has the end yoke, U-joint and next
  tube yoke, `center_bearing_cv` a companion flange on the stub with the bolt-on CV (boot, shaft and weld adapter from
  `cv.py`), `center_bearing_flex` a three-arm companion flange with the disc and its weld flange (`flex.py`), and
  `center_bearing_dc` the end yoke, two joints on the centring H-yoke and the next tube yoke.
- `build_parts.py` (CAD venv) -> `out/mesh/*.npz`; `blender_stage.py` (Blender) -> named materials, the CAD normals as
  custom split normals, cup UVs for the stamp, root extras, GLB + Cycles previews; `make_parts.py` runs it all and packs.

    D:/DevCache/cadenv/Scripts/python.exe -m pip install build123d     # once (uv venv on D:, Python 3.11)
    python blender/parts_cad/make_parts.py                    # all parts, full + phone set, budget check
    python blender/parts_cad/make_parts.py --only cv_end,flex_end --preview
    python blender/parts_cad/make_parts.py --install          # copy into site/public/models/parts when all pass

Budgets after `gltfpack -cc -kn -km -ke -kv -vtf -vn 10` (meshopt): desktop part <= 380 KB, phone part <= 230 KB, and
`ujoint_end_flange_lite` + `ujoint_end_slip_lite` (the default phone build) <= 265 KB together. Previews go to
`blender/parts_cad/out/prev/`.

Parts: `flex_end`, `ujoint_end_flange` (round 4 bolt), `ujoint_end_flange6`, `ujoint_end_flange_lobed`, `ujoint_end_slip`,
`ujoint_end_weld` (loose outboard caps), `double_cardan` (CV head, round 4 bolt flange), `double_cardan_flange6`,
`double_cardan_lobed`, `double_cardan_slip`, `double_cardan_weld`, `cv_end`, `center_bearing`, `center_bearing_cv`,
`center_bearing_flex`, `center_bearing_dc`, `carrier_oem`, `carrier_pu`, `carrier_jxb`.
Contract (see the header of `site/src/components/configurator/scene.ts`): metres, axis +X, origin at the tube weld, end
parts run toward -X, the centre bearing runs +X over `length_mm`; joints are authored as a Spicer 1350 and the viewer
scales them per series. The root node carries `weld_r_mm` (tube radius at the weld). Every part also exists as
`<name>_lite.glb` (about half the triangles) which the viewer loads on phones and low-memory devices.

Hardware that follows the configurator options is not in the GLBs; the viewer builds it and the exporter records where
it goes (root extras, mm from the weld): slip parts carry `barrel_at_mm` / `barrel_r_mm` (barrel and internal splines
from the spline count and diameter), `cv_end` carries `cv_tip_mm`, `can_at_mm`, `boot_r_mm`, `shaft_r_mm`,
`clamp_at_mm` (outer race with the selected bolt count and pitch circle, can, clamps, bolts with the hardware kit),
every `center_bearing*` part carries `bearing_at_mm`, `bearing_r_mm`, `stub_r_mm`, `joint_at_mm` (the OEM / Cardanic PU
/ JXB carrier is placed at its real size, independent of the joint series; each comes from its own `carrier_*.glb`,
modelled round a 34 mm bearing seat with the bearing centre at the origin and scaled to the bearing. Their materials
`billet_aluminium`, `anodized_black`, `pu_orange` and `insert_black` take the finish the options ask for: bare,
anodised or accent powder coat, PU 85A or 95A; the JXB laser etching is a texture the viewer lays over its face).
`center_bearing_cv` also carries the CV stations of `cv_end`, measured back from its second weld: the viewer bolts
the default 6 x 100 mm race to the companion flange. The in-tube slip is fully procedural.

## Look of the viewer: welds, balance plates, spin test

Everything the viewer adds round the CAD parts is generated in the browser (no downloads) and tuned in ONE file,
`site/src/components/configurator/look.ts`. Edit a number, save, and `/custom` shows it.

- `LOOK.weld.steel | chromoly | aluminium` - one weld per tube material: bead `width` and `height`, ripple `pitch` and
  depth, `dime` (0 = flat MIG ripples, 1 = TIG stacked dimes), `wander` (how hand-made it looks), the bare bead's
  metal and its own tint, and `heat`: the temper colours a bare tube shows beside the bead, as
  `[distance from the toe in mm, colour]` stops. Carbon tubes are bonded and keep a smooth collar.
- `LOOK.balance` - the balance plates spot-welded to every tube run: sizes, thickness, distance from the tube end.
  Their place round the tube is a stable pseudo-random angle per build, clear of the label and the arrows.
- `LOOK.spin` - the spin test (gauge button on the stage): picture speed against real rpm, when the motion blur
  starts and is complete, how many frames it blends, and the whirl of a tube span near its critical speed.

`welds.ts` turns those numbers into geometry and textures (bead, ripple normal map, heat tint, plates) and is covered
by `site/test/welds.test.ts`; `scene.ts` places them. The shaft and everything welded or bolted to it turn in one
group; the centre bearing carriers stand still. Surface detail is computed in the shaft's own frame, so it turns with
the metal. The motion blur costs one framebuffer copy and one blend per frame and needs no extra render pass.

QA close-ups (outside the repo, need the dev server): `node D:/cdn-video/capture/inspect-real.mjs <outDir> [cfg JSON]
[tag] [rpm]` for welds, plates and a spinning shaft; `node D:/cdn-video/capture/inspect-spin-ui.mjs <outDir>` drives
the spin test through the UI on a desktop and a phone viewport.
