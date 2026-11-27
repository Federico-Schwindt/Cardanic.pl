"""Studio product renders of the driveshaft alone, for design review against Cardanic reference photos.
blender -b cardanic_hero.blend -P review_shaft.py -- --out renders/review/v1
"""
import os, sys, math
import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
out = os.path.abspath(argv[argv.index('--out') + 1])
os.makedirs(out, exist_ok=True)
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'HIP'; prefs.get_devices()
for d in prefs.devices: d.use = d.type == 'HIP' and 'RX' in d.name
sc = bpy.context.scene
sc.cycles.device = 'GPU'; sc.cycles.samples = 64
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 1400, 800, 100
sc.frame_set(1)
car = bpy.data.objects['CAR']
for o in car.children_recursive: o.hide_render = True
for n in ('engine', 'gearbox', 'diff', 'halfshaft-1', 'halfshaft1', 'front_prop'):
    if n in bpy.data.objects: bpy.data.objects[n].hide_render = True
# neutral studio: soft key above, two strips, warm-grey floor reflection
for o in sc.objects:
    if o.type == 'LIGHT': o.hide_render = o.name not in ('key_softbox', 'strip_left', 'strip_right')
bpy.data.objects['key_softbox'].data.energy = 260
cam = sc.camera
cam.constraints.clear()
cam.animation_data_clear(); cam.data.animation_data_clear()
cam.data.dof.use_dof = False
def shot(name, loc, tgt, lens):
    cam.location = loc
    d = Vector(tgt) - Vector(loc)
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = lens
    sc.render.filepath = os.path.join(out, name + '.png')
    bpy.ops.render.render(write_still=True)
    print('RENDERED', sc.render.filepath, flush=True)
shot('a_full', (-1.55, -0.55, 1.05), (0, 0.32, 0.29), 32)
shot('b_center', (-0.42, 0.12, 0.42), (0, 0.29, 0.29), 50)
shot('c_front', (-0.38, -0.78, 0.40), (0, -0.48, 0.28), 50)
shot('d_rear', (-0.4, 0.98, 0.42), (0, 1.1, 0.3), 50)
