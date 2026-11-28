"""Render frames of cardanic_hero.blend on the AMD GPU (HIP), or on the CPU when the card is busy.

blender -b blender/cardanic_hero.blend -P blender/render.py -- --frames 1,80,150 --out blender/renders/test --samples 48 [--pct 50]
blender -b blender/cardanic_hero.blend -P blender/render.py -- --all --out blender/renders/full [--skip-existing] [--cpu] [--max 8]

--skip-existing keeps the frames already on disk (a frame cut short by a crash is rendered again), --cpu renders
without the graphics card, --max stops after that many frames. tools/render-hero.py drives this until all frames exist.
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
ap.add_argument('--cpu', action='store_true')
ap.add_argument('--max', type=int, default=0)
ap.add_argument('--threads', type=int, default=0)
a = ap.parse_args(argv)

scene = bpy.context.scene
if a.cpu:
    scene.cycles.device = 'CPU'
    if a.threads:
        scene.render.threads_mode = 'FIXED'
        scene.render.threads = a.threads
    print('DEVICE CPU', a.threads or 'all', 'threads')
else:
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'HIP'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == 'HIP' and 'RX' in d.name
    print('DEVICES', [(d.name, d.use) for d in prefs.devices])
    scene.cycles.device = 'GPU'
if a.samples:
    scene.cycles.samples = a.samples
scene.render.resolution_percentage = a.pct
a.out = os.path.abspath(a.out)
os.makedirs(a.out, exist_ok=True)

# a whole frame is far above this; a file cut short by a crash is a few hundred bytes
WHOLE = 50_000
frames = list(range(scene.frame_start, scene.frame_end + 1)) if a.all else [int(f) for f in a.frames.split(',') if f]
done = 0
for f in frames:
    path = os.path.join(a.out, f'f_{f:04d}.png')
    if a.skip_existing and os.path.exists(path) and os.path.getsize(path) > WHOLE:
        continue
    scene.frame_set(f)
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print('RENDERED', path, flush=True)
    done += 1
    if a.max and done >= a.max:
        break
