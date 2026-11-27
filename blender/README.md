# Hero animation (Blender 5.3, Cycles HIP on RX 7600)

1. Download "BMW M3 Competition G80" by SLB (Sketchfab, CC-BY-4.0) as glTF into `blender/assets/g80/` (git-ignored).
2. `blender -b --factory-startup -P blender/scene_build.py` builds `cardanic_hero.blend` (studio, Black Sapphire paint, two-piece driveshaft with Cardanic PU support + label, x-ray reveal, camera path, 180 frames).
3. Test: `blender -b blender/cardanic_hero.blend -P blender/render.py -- --frames 1,70,150,180 --out blender/renders/test --samples 24 --pct 50`
4. Full: `blender -b blender/cardanic_hero.blend -P blender/render.py -- --all --out blender/renders/full --samples 48 --skip-existing`
5. `node tools/encode-hero.mjs` writes the web frame sequences + poster into `site/public/hero/`.

Label texture: `blender/assets/tex/label.png` (generated, Bahnschrift).
