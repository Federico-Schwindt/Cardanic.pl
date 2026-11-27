"""Render frames of cardanic_hero.blend on the AMD GPU (HIP).

blender -b blender/cardanic_hero.blend -P blender/render.py -- --frames 1,80,150 --out blender/renders/test --samples 48 [--pct 50]
blender -b blender/cardanic_hero.blend -P blender/render.py -- --all --out blender/renders/full
"""
import argparse
import os
import sys
import bpy

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument('--frames', default='')
ap.add_argument('--all', action='store_true')
ap.add_argument('--out', required=True)
ap.add_argument('--samples', type=int, default=0)
ap.add_argument('--pct', type=int, default=100)
ap.add_argument('--skip-existing', action='store_true')
a = ap.parse_args(argv)

prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'HIP'
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type == 'HIP' and 'RX' in d.name
print('DEVICES', [(d.name, d.use) for d in prefs.devices])

scene = bpy.context.scene
scene.cycles.device = 'GPU'
if a.samples:
    scene.cycles.samples = a.samples
scene.render.resolution_percentage = a.pct
a.out = os.path.abspath(a.out)
os.makedirs(a.out, exist_ok=True)

frames = list(range(scene.frame_start, scene.frame_end + 1)) if a.all else [int(f) for f in a.frames.split(',') if f]
for f in frames:
    path = os.path.join(a.out, f'f_{f:04d}.png')
    if a.skip_existing and os.path.exists(path):
        continue
    scene.frame_set(f)
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print('RENDERED', path, flush=True)
