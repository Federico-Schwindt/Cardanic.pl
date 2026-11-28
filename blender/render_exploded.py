"""Transparent layer renders of the UDS Cardanic G80 shaft for the web "anatomy" section.

blender -b --factory-startup -P blender/render_exploded.py -- [--samples 96] [--pct 100]
Writes site/public/img/anatomy/layer_<n>.png (+ full.png, hero_34.png) and site/src/data/anatomy.json
(layer order, projected hotspot positions in 0..1 image space, explode direction).
Orthographic camera: translating a layer along the shaft axis equals a straight 2D shift, so the browser can
explode the stack exactly with CSS transforms.
"""
import json
import math
import os
import sys
import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
UDS = os.path.join(HERE, 'uds', 'out', 'CARDANIC-G80')
OUT = os.path.join(ROOT, 'site', 'public', 'img', 'anatomy')
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SAMPLES = int(argv[argv.index('--samples') + 1]) if '--samples' in argv else 96
PCT = int(argv[argv.index('--pct') + 1]) if '--pct' in argv else 100
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
with bpy.data.libraries.load(os.path.join(UDS, 'studio.blend'), link=False) as (src, dst):
    dst.collections = ['Driveshaft']
coll = dst.collections[0]
sc.collection.children.link(coll)
L = json.load(open(os.path.join(UDS, 'layout.json')))['marks']
objs = [o for o in coll.objects if o.type == 'MESH']

# bracket feet up (as fitted in the car)
for o in objs:
    if o.name.split('.')[0] == 'ply_28':
        o.rotation_mode = 'XYZ'
        o.rotation_euler.x += math.pi


def cx(o):
    pts = [o.matrix_world @ Vector(c) for c in o.bound_box]
    return sum(p.x for p in pts) / 8 * 1000.0      # mm along the shaft


t0, t1 = L['tubes'][0]
t2, t3 = L['tubes'][1]
cb, cj = L['cb'][0], L['cb_joint'][0]
GROUPS = [
    ('flex', 'Flex disc + 3-arm flange', lambda x: x < t0 + 18),
    ('front_tube', 'Front tube, swaged ends', lambda x: t0 + 18 <= x < t1 - 5),
    ('carrier', 'Boot, carrier bearing, bracket', lambda x: t1 - 5 <= x < cj - 22),
    ('ujoint', 'Centre U-joint', lambda x: cj - 22 <= x < t2 + 18),
    ('rear_tube', 'Rear tube + Cardanic label', lambda x: t2 + 18 <= x < t3 - 18),
    ('rear_joint', 'Rear U-joint + 4-arm flange', lambda x: x >= t3 - 18),
]
group_of = {}
for o in objs:
    x = cx(o)
    for key, _, f in GROUPS:
        if f(x):
            group_of[o.name] = key
            break

# studio: transparent film, soft key, two strips, cool rim
sc.render.engine = 'CYCLES'
sc.cycles.device = 'GPU'
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'HIP'
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type == 'HIP' and 'RX' in d.name
sc.cycles.samples = SAMPLES
sc.cycles.use_denoising = True
sc.render.film_transparent = True
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 2400, 900, PCT
sc.render.image_settings.file_format = 'PNG'
sc.render.image_settings.color_mode = 'RGBA'
sc.view_settings.view_transform = 'AgX'
try:
    sc.view_settings.look = 'AgX - Medium High Contrast'
except TypeError:
    pass
world = bpy.data.worlds.new('w')
sc.world = world
world.use_nodes = True
hdr = os.path.join(HERE, 'assets', 'studio.hdr')
if os.path.exists(hdr):
    env = world.node_tree.nodes.new('ShaderNodeTexEnvironment')
    env.image = bpy.data.images.load(hdr)
    world.node_tree.links.new(env.outputs['Color'], world.node_tree.nodes['Background'].inputs['Color'])
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.35

mid = Vector(((L['left_tip'] + L['right_tip']) / 2000.0, 0, 0))


def area(name, size, sy, loc, energy, color=(1, 1, 1)):
    ld = bpy.data.lights.new(name, 'AREA')
    ld.shape, ld.size, ld.size_y, ld.energy, ld.color = 'RECTANGLE', size, sy, energy, color
    o = bpy.data.objects.new(name, ld)
    sc.collection.objects.link(o)
    o.location = mid + Vector(loc)
    o.rotation_euler = (mid - o.location).to_track_quat('-Z', 'Y').to_euler()

area('key', 2.4, 0.8, (0, -0.4, 1.4), 220)
area('strip_front', 2.6, 0.08, (0, -1.2, 0.35), 90)
area('strip_back', 2.6, 0.08, (0, 0.9, 0.55), 70)
area('rim', 1.2, 0.2, (0.9, 0.6, -0.2), 40, (0.85, 0.9, 1.0))

cam_data = bpy.data.cameras.new('cam')
cam_data.type = 'ORTHO'
cam_data.ortho_scale = 1.78
cam = bpy.data.objects.new('cam', cam_data)
sc.collection.objects.link(cam)
sc.camera = cam
cam.location = mid + Vector((0.0, -1.6, 0.55))
cam.rotation_euler = (mid - cam.location).to_track_quat('-Z', 'Y').to_euler()
bpy.context.view_layer.update()


def render(path, show):
    for o in objs:
        o.hide_render = not show(o)
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print('RENDERED', path, flush=True)


meta = {'size': [2400, 900], 'layers': [], 'axis': None}
p0 = world_to_camera_view(sc, cam, Vector((0, 0, 0)))
p1 = world_to_camera_view(sc, cam, Vector((1, 0, 0)))
meta['axis'] = [p1.x - p0.x, -(p1.y - p0.y)]          # image-space shift for 1 m along the shaft (y down)
for i, (key, label, _) in enumerate(GROUPS):
    members = [o for o in objs if group_of.get(o.name) == key]
    if not members:
        continue
    pts = [o.matrix_world @ Vector(c) for o in members for c in o.bound_box]
    c = sum(pts, Vector()) / len(pts)
    top = max(p.z for p in pts)
    hp = world_to_camera_view(sc, cam, Vector((c.x, c.y, top)))
    render(os.path.join(OUT, f'layer_{i}.png'), lambda o, k=key: group_of.get(o.name) == k)
    meta['layers'].append({'key': key, 'label': label, 'file': f'img/anatomy/layer_{i}.png', 'hotspot': [round(hp.x, 4), round(1 - hp.y, 4)],
                           'center_m': round(c.x, 4)})
render(os.path.join(OUT, 'full.png'), lambda o: True)

# a 3/4 perspective hero cutout for tiles and the configurator teaser
cam_data.type = 'PERSP'
cam_data.lens = 70
cam.location = mid + Vector((-0.55, -2.25, 0.85))
cam.rotation_euler = (mid - cam.location).to_track_quat('-Z', 'Y').to_euler()
sc.render.resolution_x, sc.render.resolution_y = 2000, 1100
render(os.path.join(OUT, 'hero_34.png'), lambda o: True)
json.dump(meta, open(os.path.join(ROOT, 'site', 'src', 'data', 'anatomy.json'), 'w'), indent=1)
print('META', json.dumps(meta)[:300])
