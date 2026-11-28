"""Cardanic hero scene v2: black BMW M3 Competition (G80) driving in a dark studio; x-ray reveal of a spinning
two-piece driveshaft inside a complete drivetrain (engine, gearbox, rear diff, half shafts).

Run:  blender -b --factory-startup -P blender/scene_build.py      ->  blender/cardanic_hero.blend
Mechanics: propshaft spins about its own axis (carrier bracket fixed), wheels roll at propshaft speed / final drive,
the floor texture scrolls at wheel surface speed so the car reads as driving. All motion is linear per frame.
Assets (git-ignored, see README): G80 by SLB, 2JZ-GTE by autoNgraphic, TH400 by Jorma Rysky, Jaguar differential by
peel-3d (all CC-BY-4.0); studio HDRI Poly Haven (CC0). The driveshaft is the configurator's own model, exported by
tools/export-hero-shaft.mjs (same CAD parts, welds, balance plates and label as on /custom).

Layout: the car points to -Y. The camera travels down its left side (+X), so the side view reads like the
configurator and its drawings: front of the car on the left, rear on the right.
It also runs inside an open Blender window (tools/blender-live): the scene is rebuilt in place.
"""
import json
import math
import os
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
A = lambda *p: os.path.join(HERE, 'assets', *p)
OUT = os.path.join(HERE, 'cardanic_hero.blend')
SCALE = 4.794 / 75.0
F0, F1 = 1, 180
FINAL_DRIVE = 3.15
SHAFT_SPIN_END = math.radians(360 * 5 + 14)       # label faces the camera on the last frame
FRONT_AXLE, REAR_AXLE, WHEEL_Z = -1.534, 1.317, 0.339
# The shaft runs between the faces of two companion flanges: one on the gearbox output shaft, one on the diff pinion.
# A two-piece shaft is never one straight line: the gearbox output sits higher than the diff pinion, the front
# section drops toward the centre bearing and the rear section runs on to the diff at its own angle. The joints
# take the angles (about 2 degrees at the gearbox, 2.6 at the centre joint): see "inclination" below.
DRIVELINE_UP = 0.026                              # engine and gearbox raised by this, so the output is above the pinion
Y_OUT, Y_DIFF = -0.400, 1.088
Z_OUT, Z_DIFF = 0.309 + DRIVELINE_UP, 0.314
Z_CENTER_JOINT = Z_OUT - 0.028                    # height of the centre joint: the front section drops 2 degrees
GEARBOX_AT, DIFF_AT = (-0.44, 0.31), (1.315, 0.315)   # (y, z) the gearbox and the diff models are placed by
GEARBOX_TAIL_Y, DIFF_NOSE_Y = -0.492, 1.140           # end of the gearbox tail housing, front of the diff nose
SIDE = 1.0                                        # +1: camera and lights on the car's left (+X); -1 mirrors them

if bpy.app.background:
    bpy.ops.wm.read_factory_settings(use_empty=True)
else:
    # in an open window nothing is reloaded (the window, the preferences and the add-ons stay): the data is emptied
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for c in list(bpy.data.collections):
        bpy.data.collections.remove(c)
    for blocks in (bpy.data.meshes, bpy.data.lattices, bpy.data.materials, bpy.data.node_groups, bpy.data.images, bpy.data.lights,
                   bpy.data.cameras, bpy.data.worlds, bpy.data.actions, bpy.data.textures, bpy.data.curves):
        for b in list(blocks):
            blocks.remove(b)
scene = bpy.context.scene
scene.frame_start, scene.frame_end = F0, F1
scene.render.fps = 24


def principled(name, color, metallic=0.0, rough=0.5, coat=0.0, coat_rough=0.03):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Metallic'].default_value = metallic
    p.inputs['Roughness'].default_value = rough
    p.inputs['Coat Weight'].default_value = coat
    p.inputs['Coat Roughness'].default_value = coat_rough
    return m


def bsdf(m):
    return next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')


def set_bsdf(name, **kw):
    m = bpy.data.materials.get(name)
    if not m:
        return
    p = bsdf(m)
    for k, v in kw.items():
        sock = p.inputs[k]
        for l in list(sock.links):
            m.node_tree.links.remove(l)
        sock.default_value = (*v, 1) if isinstance(v, tuple) else v


def set_interp(idb, mode):
    ad = idb.animation_data
    if ad and ad.action:
        for fc in getattr(ad.action, 'fcurves', []):
            for kp in fc.keyframe_points:
                kp.interpolation = mode
                if mode == 'BEZIER':
                    kp.handle_left_type = kp.handle_right_type = 'AUTO_CLAMPED'


def reparent(child, parent):
    mw = child.matrix_world.copy()
    child.parent = parent
    child.matrix_world = mw


def bbox(o):
    pts = [o.matrix_world @ Vector(c) for c in o.bound_box]
    return (Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts))),
            Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts))))


def bbox_all(objs):
    bs = [bbox(o) for o in objs if o.type == 'MESH']
    return (Vector((min(b[0].x for b in bs), min(b[0].y for b in bs), min(b[0].z for b in bs))),
            Vector((max(b[1].x for b in bs), max(b[1].y for b in bs), max(b[1].z for b in bs))))


def look_at(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()


def import_gltf(path, coll_name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    coll = bpy.data.collections.new(coll_name)
    scene.collection.children.link(coll)
    for o in new:
        for c in list(o.users_collection):
            c.objects.unlink(o)
        coll.objects.link(o)
    root = bpy.data.objects.new(coll_name + '_root', None)
    coll.objects.link(root)
    for o in new:
        if o.parent is None:
            o.parent = root
    return root, new, coll

# ================================================================ car

car_root, car_objs, car_coll = import_gltf(A('g80', 'scene.gltf'), 'car')
car_root.scale = (SCALE,) * 3
bpy.context.view_layer.update()
meshes = [o for o in car_objs if o.type == 'MESH']
car_root.location.z = -bbox_all(meshes)[0].z
bpy.context.view_layer.update()

paint = bpy.data.materials['Material.001']
nt = paint.node_tree
p = bsdf(paint)
for l in list(p.inputs['Base Color'].links):
    nt.links.remove(l)
p.inputs['Base Color'].default_value = (0.010, 0.011, 0.013, 1)
p.inputs['Metallic'].default_value = 0.35
p.inputs['Roughness'].default_value = 0.26
p.inputs['Coat Weight'].default_value = 1.0
p.inputs['Coat Roughness'].default_value = 0.06
flake = nt.nodes.new('ShaderNodeTexVoronoi')
flake.inputs['Scale'].default_value = 2600.0
fb = nt.nodes.new('ShaderNodeBump')
fb.inputs['Strength'].default_value = 0.06
nt.links.new(flake.outputs['Distance'], fb.inputs['Height'])
nt.links.new(fb.outputs['Normal'], p.inputs['Normal'])
set_bsdf('Material.005', **{'Base Color': (0.018, 0.018, 0.019), 'Metallic': 0.0, 'Roughness': 0.78, 'Coat Weight': 0.0})
set_bsdf('Material.004', **{'Base Color': (0.035, 0.036, 0.04), 'Metallic': 1.0, 'Roughness': 0.28, 'Coat Weight': 0.6})
set_bsdf('Material.003', **{'Base Color': (0.32, 0.32, 0.31), 'Metallic': 1.0, 'Roughness': 0.38, 'Coat Weight': 0.0})
set_bsdf('Material.009', **{'Base Color': (0.55, 0.02, 0.02), 'Metallic': 0.0, 'Roughness': 0.32, 'Coat Weight': 1.0})
set_bsdf('Material.002', **{'Base Color': (0.25, 0.25, 0.25), 'Metallic': 1.0, 'Roughness': 0.35})

# Number plate: a European plate that reads CARDANIC (tools/make-plate.py), laid on the model's blank front plate.
# The blank plate is found by casting rays at the nose: its material, then how far it reaches sideways, up and down.
bpy.context.view_layer.update()
_dg = bpy.context.evaluated_depsgraph_get()


def nose_hit(x, z):
    hit, loc, nor, idx, obj, _m = scene.ray_cast(_dg, Vector((x, -4.0, z)), Vector((0, 1, 0)))
    if not hit:
        return None, None, None
    return (obj.material_slots[obj.data.polygons[idx].material_index].material.name if obj.material_slots else ''), loc, nor


PLATE_Z = 0.46
_pm, _pc, _pn = nose_hit(0.0, PLATE_Z)
if _pm:
    def reach(dx, dz):
        k = 0
        while k < 400 and nose_hit(dx * 0.002 * (k + 1), PLATE_Z + dz * 0.002 * (k + 1))[0] == _pm:
            k += 1
        return 0.002 * k
    half_w, up_h, down_h = reach(1, 0), reach(0, 1), reach(0, -1)
    zc = PLATE_Z + (up_h - down_h) / 2
    _pm2, _pc, _pn = nose_hit(0.0, zc)
    pn_ = _pn.normalized()
    pup = (Vector((0, 0, 1)) - pn_ * pn_.z).normalized()
    pw = min(2 * half_w - 0.004, (up_h + down_h - 0.004) * 520 / 110)
    ph = pw * 110 / 520
    pme = bpy.data.meshes.new('number_plate')
    pme.from_pydata([tuple(_pc + Vector((sx * pw / 2, 0, 0)) + pup * (sz * ph / 2) + pn_ * 0.0025) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))],
                    [], [(0, 1, 2, 3)])
    puv = pme.uv_layers.new(name='UVMap')
    for lp, uv_ in zip(pme.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        puv.data[lp.index].uv = uv_
    pmat = bpy.data.materials.new('number_plate')
    pmat.use_nodes = True
    ppb = bsdf(pmat)
    pimg = pmat.node_tree.nodes.new('ShaderNodeTexImage')
    pimg.image = bpy.data.images.load(A('tex', 'plate.png'))
    pimg.extension = 'EXTEND'
    pmat.node_tree.links.new(pimg.outputs['Color'], ppb.inputs['Base Color'])
    ppb.inputs['Roughness'].default_value = 0.34
    ppb.inputs['Coat Weight'].default_value = 0.4
    ppb.inputs['Coat Roughness'].default_value = 0.12
    pme.materials.append(pmat)
    car_coll.objects.link(bpy.data.objects.new('number_plate', pme))
    print('PLATE on', _pm, 'field %.3f x %.3f m, plate %.3f x %.3f m at z %.3f' % (2 * half_w, up_h + down_h, pw, ph, zc))
else:
    print('PLATE: the blank plate was not found, no plate')

# BMW roundel on the nose. The model has the badge there as plain coloured faces under a grey cover that renders
# opaque, so it reads as a dark blob. The roundel texture the model uses on its wheel caps is laid over it as a
# slightly domed 84 mm badge.
bpy.context.view_layer.update()
_hit, _loc, _nor, *_ = scene.ray_cast(bpy.context.evaluated_depsgraph_get(), Vector((0, -4.0, 0.7155)), Vector((0, 1, 0)))
if _hit:
    n_ = _nor.normalized()
    up_ = (Vector((0, 0, 1)) - n_ * n_.z).normalized()          # up the nose, where the top of the badge points
    right_ = Vector((1, 0, 0))
    BR, RINGS, SEGS = 0.042, 8, 72
    bv, bf, buv = [_loc + n_ * 0.0028], [], [(0.5, 0.5)]
    for i in range(1, RINGS + 1):
        t = i / RINGS
        for j in range(SEGS):
            a = 2 * math.pi * j / SEGS
            bv.append(_loc + right_ * (BR * t * math.cos(a)) + up_ * (BR * t * math.sin(a)) + n_ * (0.0022 * (1 - t ** 4) + 0.0006))
            # the texture is stored top-down (glTF), hence the flipped v
            buv.append((0.5 + 0.5 * t * math.cos(a), 0.5 - 0.5 * t * math.sin(a)))
    for j in range(SEGS):
        bf.append((0, 1 + j, 1 + (j + 1) % SEGS))
    for i in range(1, RINGS):
        for j in range(SEGS):
            a0, a1 = 1 + (i - 1) * SEGS + j, 1 + (i - 1) * SEGS + (j + 1) % SEGS
            bf.append((a0, a0 + SEGS, a1 + SEGS, a1))
    bme = bpy.data.meshes.new('hood_badge')
    bme.from_pydata([tuple(v) for v in bv], [], bf)
    uvl = bme.uv_layers.new(name='UVMap')
    for lp in bme.loops:
        uvl.data[lp.index].uv = buv[lp.vertex_index]
    for pl in bme.polygons:
        pl.use_smooth = True
    bm_ = bpy.data.materials.new('hood_badge')
    bm_.use_nodes = True
    bp_ = bsdf(bm_)
    bimg = bm_.node_tree.nodes.new('ShaderNodeTexImage')
    bimg.image = bpy.data.images.load(A('g80', 'textures', 'Material.007_baseColor.png'), check_existing=True)
    bimg.extension = 'EXTEND'
    bm_.node_tree.links.new(bimg.outputs['Color'], bp_.inputs['Base Color'])
    bp_.inputs['Roughness'].default_value = 0.22
    bp_.inputs['Coat Weight'].default_value = 1.0
    bp_.inputs['Coat Roughness'].default_value = 0.04
    bme.materials.append(bm_)
    badge = bpy.data.objects.new('hood_badge', bme)
    car_coll.objects.link(badge)
    print('BADGE at', tuple(round(c, 3) for c in _loc), 'normal', tuple(round(c, 2) for c in n_))
else:
    print('BADGE: the nose was not found, no badge')

# wheel rigs: classify mesh islands of each wheel-material chunk by corner (one pass, union-find), split per corner
import bmesh
WHEEL_MATS = {'Material.002', 'Material.003', 'Material.004', 'Material.005', 'Material.009'}
STATIC_MATS = {'Material.009'}                      # calipers stay put


def corner_of(c, size):
    axle = min((FRONT_AXLE, REAR_AXLE), key=lambda y: abs(c.y - y))
    if abs(c.x) > 0.5 and abs(c.y - axle) < 0.4 and abs(c.z - WHEEL_Z) < 0.3 and max(size) < 0.8:
        return (axle, 1 if c.x > 0 else -1)
    return None


corner_parts = {}
for o in [o for o in meshes if any(s.material and s.material.name in WHEEL_MATS for s in o.material_slots)]:
    me = o.data
    mw = o.matrix_world
    nv = len(me.vertices)
    parent = list(range(nv))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i
    for poly in me.polygons:
        vs = poly.vertices
        r0 = find(vs[0])
        for v in vs[1:]:
            r = find(v)
            if r != r0:
                parent[r] = r0
    co = [mw @ v.co for v in me.vertices]
    boxes = {}
    for i in range(nv):
        r = find(i)
        bx = boxes.get(r)
        c = co[i]
        if bx is None:
            boxes[r] = [c.x, c.y, c.z, c.x, c.y, c.z]
        else:
            bx[0] = min(bx[0], c.x); bx[1] = min(bx[1], c.y); bx[2] = min(bx[2], c.z)
            bx[3] = max(bx[3], c.x); bx[4] = max(bx[4], c.y); bx[5] = max(bx[5], c.z)
    island_corner = {}
    for r, bx in boxes.items():
        mn, mx = Vector(bx[:3]), Vector(bx[3:])
        island_corner[r] = corner_of((mn + mx) / 2, mx - mn)
    mats = [s.material.name if s.material else '' for s in o.material_slots]
    face_key = []
    for poly in me.polygons:
        k = island_corner[find(poly.vertices[0])]
        if k is not None and mats[poly.material_index] in STATIC_MATS:
            k = None
        face_key.append(k)
    keys = {k for k in face_key if k is not None}
    if not keys:
        continue
    for k in keys:
        dup = o.copy()
        dup.data = me.copy()
        for c in o.users_collection:
            c.objects.link(dup)
        bm = bmesh.new()
        bm.from_mesh(dup.data)
        bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if face_key[f.index] != k], context='FACES')
        bm.to_mesh(dup.data)
        bm.free()
        corner_parts.setdefault(k, []).append(dup)
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if face_key[f.index] is not None], context='FACES')
    bm.to_mesh(me)
    bm.free()
bpy.context.view_layer.update()
spin_wheels = []
corners = corner_parts
for (axle, side), objs in corners.items():
    tire_objs = [o for o in objs if o.material_slots and o.material_slots[0].material and o.material_slots[0].material.name == 'Material.005']
    mn, mx = bbox_all(tire_objs or objs)
    hub = bpy.data.objects.new(f'wheel_spin_{"F" if axle < 0 else "R"}{"L" if side < 0 else "R"}', None)
    car_coll.objects.link(hub)
    hub.location = (mn + mx) / 2
    bpy.context.view_layer.update()
    for o in objs:
        reparent(o, hub)
    spin_wheels.append(hub)
print('WHEELS', len(spin_wheels), {f'{k[0]:.2f},{k[1]}': len(v) for k, v in corners.items()})

# ================================================================ driveshaft (the configurator's own model)
# tools/export-hero-shaft.mjs writes the shaft that /custom shows as a glTF, axis +X, its middle at the origin.
# Everything that turns hangs under the node "shaft"; the centre bearing carrier, which stands still, under "stand".

LAY = json.load(open(A('shaft', 'hero_shaft.json')))['layout']
L_SHAFT = LAY['L']
_before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=A('shaft', 'hero_shaft.glb'))
shaft_objs = [o for o in bpy.data.objects if o not in _before]
shaft_coll = bpy.data.collections.new('Driveshaft')
scene.collection.children.link(shaft_coll)
for o in shaft_objs:
    for c in list(o.users_collection):
        c.objects.unlink(o)
    shaft_coll.objects.link(o)
bpy.context.view_layer.update()
# radius of the bolted faces at both ends (the CV outer races), read off the meshes: the companion flanges match them
end_r = {-1: 0.0, 1: 0.0}
for o in shaft_objs:
    if o.type != 'MESH':
        continue
    mw = o.matrix_world
    for v in o.data.vertices:
        c = mw @ v.co
        for s in (-1, 1):
            if abs(c.x - s * L_SHAFT / 2) < 0.006:
                end_r[s] = max(end_r[s], math.hypot(c.y, c.z))
pitch = math.atan2(Z_DIFF - Z_OUT, Y_DIFF - Y_OUT)
shaft_root = bpy.data.objects.new('shaft_root', None)
shaft_coll.objects.link(shaft_root)
shaft_root.matrix_world = (Matrix.Translation((0, Y_OUT, Z_OUT)) @ Matrix.Rotation(pitch, 4, 'X')
                           @ Matrix.Rotation(math.radians(90), 4, 'Z') @ Matrix.Translation((L_SHAFT / 2, 0, 0)))
shaft_spin = bpy.data.objects.new('shaft_spin', None)
shaft_coll.objects.link(shaft_spin)
shaft_spin.parent = shaft_root
turning = next(o for o in shaft_objs if o.parent is None and o.name.split('.')[0] == 'shaft')
standing = next(o for o in shaft_objs if o.parent is None and o.name.split('.')[0] == 'stand')
turning.parent = shaft_spin
standing.parent = shaft_root
standing.rotation_mode = 'XYZ'
standing.rotation_euler = (math.pi, 0, 0)        # carrier feet up, bolted to the tunnel
x_cb = LAY['ranges']['centers'][0]['bearing']
bpy.context.view_layer.update()
yc_world = (shaft_root.matrix_world @ Vector((x_cb, 0, 0))).y

# Cycles look of the viewer's materials, by the name the exporter gave them (their key in the viewer's table).
# Entries without `base` keep the exported texture (label, arrows, bearing cap stamp); normal maps always stay.
SHAFT_LOOK = {
    'paint': dict(base=(0.020, 0.020, 0.022), metal=0.0, rough=0.5, coat=0.15, coat_rough=0.4, bump=(0.5, 900.0)),
    'forged': dict(base=(0.020, 0.020, 0.022), metal=0.0, rough=0.5, coat=0.15, coat_rough=0.4, bump=(0.5, 900.0)),
    'tube': dict(base=(0.013, 0.013, 0.015), metal=0.0, rough=0.36, coat=0.3, coat_rough=0.28, bump=(0.22, 1500.0)),
    'weld': dict(base=(0.015, 0.015, 0.017), metal=0.0, rough=0.44, coat=0.2, coat_rough=0.36),
    'weight': dict(base=(0.015, 0.015, 0.017), metal=0.0, rough=0.44, coat=0.2, coat_rough=0.36),
    'machined': dict(base=(0.66, 0.66, 0.67), metal=1.0, rough=0.2, aniso=0.6),
    'faced': dict(base=(0.60, 0.60, 0.61), metal=1.0, rough=0.28),
    'steel': dict(base=(0.62, 0.62, 0.63), metal=1.0, rough=0.26),
    'darkSteel': dict(base=(0.22, 0.225, 0.24), metal=1.0, rough=0.36),
    'cup': dict(metal=0.45, rough=0.32, coat=0.3, coat_rough=0.3),
    'spot': dict(base=(0.18, 0.185, 0.19), metal=0.9, rough=0.36),
    'cross': dict(base=(0.36, 0.36, 0.38), metal=1.0, rough=0.4, bump=(0.15, 1500.0)),
    'oxide': dict(base=(0.10, 0.10, 0.105), metal=0.9, rough=0.26),
    'blackOxide': dict(base=(0.06, 0.06, 0.065), metal=0.85, rough=0.4),
    'splines': dict(base=(0.30, 0.31, 0.33), metal=1.0, rough=0.5),
    'zinc': dict(base=(0.62, 0.63, 0.63), metal=1.0, rough=0.3),
    'zincDark': dict(base=(0.42, 0.43, 0.44), metal=1.0, rough=0.36),
    'bronze': dict(base=(0.62, 0.42, 0.30), metal=1.0, rough=0.3),
    'seal': dict(base=(0.02, 0.02, 0.022), metal=0.0, rough=0.5),
    'rubber': dict(base=(0.022, 0.022, 0.024), metal=0.0, rough=0.72, bump=(0.1, 2500.0)),
    'rubberDisc': dict(base=(0.03, 0.03, 0.032), metal=0.0, rough=0.72, bump=(0.1, 2500.0)),
    'billet': dict(base=(0.76, 0.77, 0.80), metal=1.0, rough=0.22, aniso=0.4),
    'billetBare': dict(base=(0.80, 0.81, 0.83), metal=1.0, rough=0.28, aniso=0.5),
    'anodized': dict(base=(0.030, 0.031, 0.035), metal=0.55, rough=0.34, coat=0.12, coat_rough=0.4),
    'cast': dict(base=(0.60, 0.61, 0.63), metal=1.0, rough=0.55, bump=(0.3, 900.0)),
    'bracket': dict(base=(0.02, 0.02, 0.022), metal=0.55, rough=0.5, coat=0.3, coat_rough=0.3),
    'pu85': dict(base=(0.72, 0.13, 0.008), metal=0.0, rough=0.4, coat=0.35, coat_rough=0.28),
    'pu95': dict(base=(0.62, 0.085, 0.006), metal=0.0, rough=0.38, coat=0.35, coat_rough=0.28),
    'puDeep': dict(base=(0.10, 0.02, 0.003), metal=0.0, rough=0.6),
    'insert': dict(base=(0.012, 0.012, 0.014), metal=0.0, rough=0.62),
    'accent': dict(base=(1.0, 0.11, 0.008), metal=0.0, rough=0.42, coat=0.45, coat_rough=0.3),
    'label': dict(metal=0.0, rough=0.42),
    'arrow': dict(metal=0.0, rough=0.42),
}


def shaft_look(mat):
    spec = SHAFT_LOOK.get(mat.name.split('.')[0])
    if not spec or not mat.use_nodes:
        return False
    nt = mat.node_tree
    p = bsdf(mat)

    def put(sock, v):
        s = p.inputs[sock]
        for l in list(s.links):
            nt.links.remove(l)
        s.default_value = (*v, 1) if isinstance(v, tuple) else v
    if 'base' in spec:
        put('Base Color', spec['base'])
    put('Metallic', spec['metal'])
    put('Roughness', spec['rough'])
    put('Coat Weight', spec.get('coat', 0.0))
    put('Coat Roughness', spec.get('coat_rough', 0.03))
    if spec.get('aniso'):
        put('Anisotropic', spec['aniso'])
    if spec.get('bump') and not p.inputs['Normal'].links:
        strength, scale = spec['bump']
        tc = nt.nodes.new('ShaderNodeTexCoord')
        nz = nt.nodes.new('ShaderNodeTexNoise')
        nz.inputs['Scale'].default_value = scale
        nz.inputs['Detail'].default_value = 6.0
        bp = nt.nodes.new('ShaderNodeBump')
        bp.inputs['Strength'].default_value = strength
        bp.inputs['Distance'].default_value = 0.00005
        nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
        nt.links.new(nz.outputs['Fac'], bp.inputs['Height'])
        nt.links.new(bp.outputs['Normal'], p.inputs['Normal'])
    return True


shaft_mats = {s.material for o in shaft_objs if o.type == 'MESH' for s in o.material_slots if s.material}
unknown = sorted(m.name for m in shaft_mats if not shaft_look(m))
print('SHAFT objects', len(shaft_objs), 'length', L_SHAFT, 'carrier y', round(yc_world, 3), 'end radii', end_r, 'no look for', unknown)


def turned(name, profile, mat, parent, steps=96):
    """Solid of revolution about the shaft axis: profile = [(x, radius), ...] in the shaft's frame, closed on the axis."""
    verts, faces = [], []
    n = len(profile)
    for i in range(steps):
        a = 2 * math.pi * i / steps
        for x, r in profile:
            verts.append((x, r * math.cos(a), r * math.sin(a)))
    for i in range(steps):
        j = (i + 1) % steps
        for k in range(n - 1):
            faces.append((i * n + k, j * n + k, j * n + k + 1, i * n + k + 1))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.materials.append(mat)
    for pl in me.polygons:
        pl.use_smooth = True
    o = bpy.data.objects.new(name, me)
    shaft_coll.objects.link(o)
    o.parent = parent
    o.modifiers.new('weld', 'WELD').merge_threshold = 1e-6
    o.modifiers.new('edges', 'EDGE_SPLIT').split_angle = math.radians(28)
    return o


# companion flanges: the gearbox output flange and the diff pinion flange the CV joints bolt to. Each sits on its
# shaft with a long hub that runs into the housing, so the driveline reads as one bolted assembly.
M_FLANGE = principled('companion_flange', (0.34, 0.345, 0.36), metallic=1.0, rough=0.34)
xf, xr = -L_SHAFT / 2, L_SHAFT / 2
rf, rr = (end_r[-1] or 0.058) - 0.0006, (end_r[1] or 0.058) - 0.0006
hub_f = (Y_OUT - GEARBOX_TAIL_Y) + 0.012          # the hub reaches into the gearbox tail housing
hub_r = (DIFF_NOSE_Y - Y_DIFF) + 0.02             # and into the nose of the diff
turned('gearbox_output_flange', [(xf, 0.0), (xf, rf - 0.0008), (xf - 0.0008, rf), (xf - 0.0112, rf), (xf - 0.012, rf - 0.0008),
                                 (xf - 0.012, 0.036), (xf - 0.017, 0.031), (xf - hub_f, 0.031), (xf - hub_f, 0.0)], M_FLANGE, shaft_spin)
turned('diff_pinion_flange', [(xr, 0.0), (xr, rr - 0.0008), (xr + 0.0008, rr), (xr + 0.0112, rr), (xr + 0.012, rr - 0.0008),
                              (xr + 0.012, 0.038), (xr + 0.017, 0.033), (xr + hub_r, 0.033), (xr + hub_r, 0.0)], M_FLANGE, shaft_spin)

# ---------------------------------------------------------------- inclination
# The exported shaft is one straight line. In the car it is a broken one: the gearbox flange and the outer race of the
# front CV joint stay on the gearbox axis, the front section runs from that joint down to the centre joint, the rear
# section from there to the rear CV joint, whose outer race stays on the pinion axis. A lattice that stands still
# (the shaft turns inside it) moves every section onto that line; the angles are a few degrees, so parts keep shape.
x_a = -L_SHAFT / 2 + 0.024                                    # centre of the front CV joint
x_b = L_SHAFT / 2 - 0.024                                     # centre of the rear CV joint
x_c = LAY['ranges']['centers'][0]['a'] + LAY['joints'][0]     # centre of the U-joint behind the centre bearing


def line_z(x):
    """Height of the driveline at x along the shaft (m)."""
    if x <= x_a:
        return Z_OUT
    if x >= x_b:
        return Z_DIFF
    if x <= x_c:
        return Z_OUT + (Z_CENTER_JOINT - Z_OUT) * (x - x_a) / (x_c - x_a)
    return Z_CENTER_JOINT + (Z_DIFF - Z_CENTER_JOINT) * (x - x_c) / (x_b - x_c)


LAT_U, LAT_SPAN, LAT_SIDE = 180, L_SHAFT + 0.30, 0.4
lat_data = bpy.data.lattices.new('driveline_line')
lat_data.points_u, lat_data.points_v, lat_data.points_w = LAT_U, 2, 2
lat_data.interpolation_type_u = lat_data.interpolation_type_v = lat_data.interpolation_type_w = 'KEY_LINEAR'
lattice = bpy.data.objects.new('driveline_line', lat_data)
shaft_coll.objects.link(lattice)
lattice.parent = shaft_root
lattice.scale = (LAT_SPAN, LAT_SIDE, LAT_SIDE)
for i, pt in enumerate(lat_data.points):
    x = ((i % LAT_U) / (LAT_U - 1) - 0.5) * LAT_SPAN
    straight = Z_OUT + (Z_DIFF - Z_OUT) * (x + L_SHAFT / 2) / L_SHAFT      # the line the shaft was placed on
    pt.co_deform.z += (line_z(x) - straight) / LAT_SIDE
n_bent = 0
for o in shaft_coll.objects:
    if o.type == 'MESH':
        o.modifiers.new('driveline_line', 'LATTICE').object = lattice
        n_bent += 1
print('INCLINATION front section %.2f deg, rear %.2f deg, centre joint z %.3f, %d meshes' % (
    math.degrees(math.atan2(Z_CENTER_JOINT - Z_OUT, x_c - x_a)), math.degrees(math.atan2(Z_DIFF - Z_CENTER_JOINT, x_b - x_c)), Z_CENTER_JOINT, n_bent))

# ================================================================ drivetrain context (real models)

def desaturate(objs, value=0.55, sat=0.12):
    seen = set()
    for o in objs:
        for s in getattr(o, 'material_slots', []):
            m = s.material
            if not m or m in seen or not m.use_nodes:
                continue
            seen.add(m)
            pb_ = bsdf(m)
            links = pb_.inputs['Base Color'].links
            if links:
                hs = m.node_tree.nodes.new('ShaderNodeHueSaturation')
                hs.inputs['Saturation'].default_value = sat
                hs.inputs['Value'].default_value = value
                m.node_tree.links.new(links[0].from_socket, hs.inputs['Color'])
                m.node_tree.links.new(hs.outputs['Color'], pb_.inputs['Base Color'])
            else:
                c = pb_.inputs['Base Color'].default_value
                g = (c[0] + c[1] + c[2]) / 3 * value
                pb_.inputs['Base Color'].default_value = (g, g, g * 1.03, 1)

eng_root, eng_objs, _ = import_gltf(A('parts', 'toyota_2jz_gte_engine_free', 'scene.gltf'), 'engine')
desaturate(eng_objs, 0.5, 0.1)
import bmesh as _bm
bpy.context.view_layer.update()
for o in eng_objs:
    if o.type != 'MESH':
        continue
    mw = o.matrix_world
    bm = _bm.new()
    bm.from_mesh(o.data)
    kill = []
    for f in bm.faces:
        c = mw @ f.calc_center_median()
        if c.y < -0.27 or abs(c.x) > 0.40 or c.z < -0.36:
            kill.append(f)
    _bm.ops.delete(bm, geom=kill, context='FACES')
    bm.to_mesh(o.data)
    bm.free()
bpy.context.view_layer.update()
# The model is a display engine with its radiator pack. It goes in the way a longitudinal engine sits in the car:
# radiator at the nose behind the grille, flywheel end against the gearbox bell housing (the file has it the other
# way round, so it is turned half a turn).
eng_root.scale = (0.84,) * 3
eng_root.rotation_mode = 'XYZ'
eng_root.rotation_euler.z += math.pi
bpy.context.view_layer.update()
emn, emx = bbox_all(eng_objs)
eng_root.location += Vector((-(emn.x + emx.x) / 2, -1.33 - emx.y, 0.14 + DRIVELINE_UP - emn.z))


def clean_casting(objs, color, rough, metal=1.0):
    """Factory-fresh casting: the scanned / game textures keep their relief (normal map) but lose dirt, rust and colour."""
    seen = set()
    for o in objs:
        for s in getattr(o, 'material_slots', []):
            m = s.material
            if not m or m in seen or not m.use_nodes:
                continue
            seen.add(m)
            pb_ = bsdf(m)
            for sock, v in (('Base Color', (*color, 1)), ('Metallic', metal), ('Roughness', rough)):
                for l in list(pb_.inputs[sock].links):
                    m.node_tree.links.remove(l)
                pb_.inputs[sock].default_value = v


gb_root, gb_objs, _ = import_gltf(A('parts', 'turbo_hydramatic_400_transmission', 'scene.gltf'), 'gearbox')
for o in list(gb_objs):
    if o.type == 'MESH' and not (o.name.startswith('SM_TH400.002') or o.name.startswith('SM_TH400_Output')):
        bpy.data.objects.remove(o)
gb_objs = [o for o in bpy.data.objects if o.users_collection and o.users_collection[0].name == 'gearbox']
clean_casting(gb_objs, (0.20, 0.205, 0.215), 0.46)
gb_root.matrix_world = (Matrix.Translation((0, GEARBOX_AT[0], GEARBOX_AT[1] + DRIVELINE_UP)) @ Matrix.Rotation(math.radians(90), 4, 'Z')
                        @ Matrix.Scale(0.85, 4) @ Matrix.Translation((-0.21, 2.505, -0.77)))

df_root, df_objs, _ = import_gltf(A('parts', 'jaguar_differential_by_3d_scan_to_cad', 'scene.gltf'), 'diff')
clean_casting(df_objs, (0.23, 0.235, 0.245), 0.5)
df_root.matrix_world = Matrix.Translation((0, DIFF_AT[0], DIFF_AT[1])) @ Matrix.Rotation(math.radians(-90), 4, 'Z') @ Matrix.Scale(0.01, 4)

M_STEEL = principled('cdn_halfshaft', (0.08, 0.08, 0.085), metallic=0.9, rough=0.35)
M_BOOT = principled('cdn_boot', (0.015, 0.015, 0.016), rough=0.6)


def rod(name, r, p0, p1, mat, verts=48):
    p0, p1 = Vector(p0), Vector(p1)
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=(p1 - p0).length)
    o = bpy.context.active_object
    o.name = name
    o.location = (p0 + p1) / 2
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference((p1 - p0).normalized())
    o.data.materials.append(mat)
    for pl in o.data.polygons:
        pl.use_smooth = abs(pl.normal.z) < 0.5
    return o

for sx in (-1, 1):
    a, b = Vector((sx * 0.16, REAR_AXLE, Z_DIFF + 0.01)), Vector((sx * 0.72, REAR_AXLE, WHEEL_Z))
    d = (b - a).normalized()
    rod(f'halfshaft{sx}', 0.016, a, b, M_STEEL)
    rod(f'hs_boot_in{sx}', 0.034, a, a + d * 0.09, M_BOOT)
    rod(f'hs_boot_out{sx}', 0.036, b - d * 0.09, b, M_BOOT)
rod('front_prop', 0.022, (0.12, -0.67, 0.25 + DRIVELINE_UP), (0.12, FRONT_AXLE + 0.08, 0.27), M_STEEL)

# ================================================================ x-ray reveal

def xray_group(name, edge=0.22, outline=0.14):
    g = bpy.data.node_groups.new(name, 'ShaderNodeTree')
    g.interface.new_socket('Surface', in_out='INPUT', socket_type='NodeSocketShader')
    g.interface.new_socket('Shader', in_out='OUTPUT', socket_type='NodeSocketShader')
    N, Lk = g.nodes, g.links
    gi, go = N.new('NodeGroupInput'), N.new('NodeGroupOutput')
    wipe = N.new('ShaderNodeValue')
    wipe.name = 'XRAY'                         # world Y of the wipe front
    geo = N.new('ShaderNodeNewGeometry')
    sep = N.new('ShaderNodeSeparateXYZ')
    Lk.new(geo.outputs['Position'], sep.inputs[0])
    d = N.new('ShaderNodeMath'); d.operation = 'SUBTRACT'          # wipe - y  (>0 once passed)
    Lk.new(wipe.outputs[0], d.inputs[0]); Lk.new(sep.outputs['Y'], d.inputs[1])
    fac = N.new('ShaderNodeMapRange'); fac.inputs['From Min'].default_value = 0.0; fac.inputs['From Max'].default_value = 0.12
    Lk.new(d.outputs[0], fac.inputs['Value'])
    band = N.new('ShaderNodeMath'); band.operation = 'ABSOLUTE'
    Lk.new(d.outputs[0], band.inputs[0])
    bandr = N.new('ShaderNodeMapRange'); bandr.inputs['From Min'].default_value = 0.0; bandr.inputs['From Max'].default_value = 0.0125
    bandr.inputs['To Min'].default_value = 1.0; bandr.inputs['To Max'].default_value = 0.0
    Lk.new(band.outputs[0], bandr.inputs['Value'])
    lw = N.new('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = 0.25
    pw = N.new('ShaderNodeMath'); pw.operation = 'POWER'; pw.inputs[1].default_value = 4.0
    Lk.new(lw.outputs['Facing'], pw.inputs[0])
    tr = N.new('ShaderNodeBsdfTransparent')
    em = N.new('ShaderNodeEmission'); em.name = 'Emission'
    em.inputs['Color'].default_value = (0.62, 0.7, 0.85, 1); em.inputs['Strength'].default_value = outline
    ghost = N.new('ShaderNodeMixShader')
    Lk.new(pw.outputs[0], ghost.inputs['Fac']); Lk.new(tr.outputs[0], ghost.inputs[1]); Lk.new(em.outputs[0], ghost.inputs[2])
    mix = N.new('ShaderNodeMixShader')
    Lk.new(fac.outputs['Result'], mix.inputs['Fac']); Lk.new(gi.outputs['Surface'], mix.inputs[1]); Lk.new(ghost.outputs[0], mix.inputs[2])
    edge_em = N.new('ShaderNodeEmission'); edge_em.inputs['Color'].default_value = (1.0, 0.24, 0.03, 1)
    edge_em.inputs['Strength'].default_value = edge * 40
    add = N.new('ShaderNodeMixShader')
    Lk.new(bandr.outputs['Result'], add.inputs['Fac']); Lk.new(mix.outputs[0], add.inputs[1]); Lk.new(edge_em.outputs[0], add.inputs[2])
    Lk.new(add.outputs[0], go.inputs['Shader'])
    return g


xg = xray_group('XRay')
hide_group = xray_group('XRayHide', edge=0.0, outline=0.0)
HIDE = {'Material.012', 'Material.015', 'Material.017', 'Material.018', 'Material.020', 'Material.025', 'Material.026',
        'Material.028', 'Material.029', 'Material.030', 'Material.019', 'Material.008', 'Material.007', 'Material.010',
        'Material.011', 'Material.016', 'Material.024', 'Material.027', 'model_26__0'}
car_mats = {s.material for o in bpy.data.objects if o.type == 'MESH' and o.users_collection and o.users_collection[0] == car_coll
            for s in o.material_slots if s.material}
for m in car_mats:
    out = next((n for n in m.node_tree.nodes if n.type == 'OUTPUT_MATERIAL'), None) if m.use_nodes else None
    if not out or not out.inputs['Surface'].links:
        continue
    src_sock = out.inputs['Surface'].links[0].from_socket
    g = m.node_tree.nodes.new('ShaderNodeGroup')
    g.node_tree = hide_group if m.name in HIDE else xg
    m.node_tree.links.new(src_sock, g.inputs['Surface'])
    m.node_tree.links.new(g.outputs['Shader'], out.inputs['Surface'])
WIPE_FROM, WIPE_TO = -2.7, 2.7
for grp in (xg, hide_group):
    xs = grp.nodes['XRAY'].outputs[0]
    for f, v in ((F0, WIPE_FROM), (92, WIPE_FROM), (126, WIPE_TO), (F1, WIPE_TO)):
        xs.default_value = v
        xs.keyframe_insert('default_value', frame=f)
    set_interp(grp, 'BEZIER')

# ================================================================ studio

bpy.ops.mesh.primitive_plane_add(size=80)
floor = bpy.context.active_object
floor.name = 'floor'
fm = bpy.data.materials.new('floor')
fm.use_nodes = True
fn = fm.node_tree
fp = bsdf(fm)
fp.inputs['Base Color'].default_value = (0.003, 0.003, 0.0035, 1)
fp.inputs['Specular IOR Level'].default_value = 0.35
tco = fn.nodes.new('ShaderNodeTexCoord')
mp = fn.nodes.new('ShaderNodeMapping')
mp.name = 'scroll'
fn.links.new(tco.outputs['Object'], mp.inputs['Vector'])
noise = fn.nodes.new('ShaderNodeTexNoise')
noise.inputs['Scale'].default_value = 1.6
noise.inputs['Detail'].default_value = 8
fn.links.new(mp.outputs['Vector'], noise.inputs['Vector'])
grain = fn.nodes.new('ShaderNodeTexNoise')
grain.inputs['Scale'].default_value = 180
fn.links.new(mp.outputs['Vector'], grain.inputs['Vector'])
mr = fn.nodes.new('ShaderNodeMapRange')
mr.inputs['To Min'].default_value = 0.16
mr.inputs['To Max'].default_value = 0.5
fn.links.new(noise.outputs['Fac'], mr.inputs['Value'])
fn.links.new(mr.outputs['Result'], fp.inputs['Roughness'])
fbump = fn.nodes.new('ShaderNodeBump')
fbump.inputs['Strength'].default_value = 0.05
fn.links.new(grain.outputs['Fac'], fbump.inputs['Height'])
fn.links.new(fbump.outputs['Normal'], fp.inputs['Normal'])
floor.data.materials.append(fm)

world = bpy.data.worlds.new('studio')
scene.world = world
world.use_nodes = True
wn = world.node_tree
bg = wn.nodes['Background']
env = wn.nodes.new('ShaderNodeTexEnvironment')
env.image = bpy.data.images.load(A('studio.hdr'))
wn.links.new(env.outputs['Color'], bg.inputs['Color'])
bg.inputs['Strength'].default_value = 0.06
black = wn.nodes.new('ShaderNodeBackground')
black.inputs['Color'].default_value = (0.0005, 0.0005, 0.0006, 1)
lp = wn.nodes.new('ShaderNodeLightPath')
wmix = wn.nodes.new('ShaderNodeMixShader')
wn.links.new(lp.outputs['Is Camera Ray'], wmix.inputs['Fac'])
wn.links.new(bg.outputs[0], wmix.inputs[1])
wn.links.new(black.outputs[0], wmix.inputs[2])
wn.links.new(wmix.outputs[0], wn.nodes['World Output'].inputs['Surface'])


def side(p):
    """Coordinates below were laid out for a camera on -X; SIDE = +1 moves camera and lights to the car's left."""
    return (-SIDE * p[0], p[1], p[2])


def area(name, size, size_y, loc, target, energy, color=(1, 0.98, 0.95)):
    ld = bpy.data.lights.new(name, 'AREA')
    ld.shape = 'RECTANGLE'
    ld.size, ld.size_y, ld.energy, ld.color = size, size_y, energy, color
    o = bpy.data.objects.new(name, ld)
    scene.collection.objects.link(o)
    o.location = side(loc)
    look_at(o, side(target))
    return o

key = area('key_softbox', 3.0, 1.2, (0.9, 1.4, 4.2), (0, 0.6, 0), 240)
area('ribbon_left', 5.0, 0.6, (-2.6, -0.6, 3.1), (0, -0.9, 0.7), 210)
area('hood_kicker', 2.2, 0.12, (0.0, -4.2, 2.2), (0, -1.6, 0.85), 18)
area('strip_left', 0.14, 5.6, (-3.3, 0, 1.7), (0, 0, 0.6), 150)
area('strip_right', 0.14, 5.6, (3.3, 0, 1.7), (0, 0, 0.6), 150)
area('front_strip', 4.2, 0.14, (0, -6.0, 2.8), (0, -1.5, 0.6), 110)
area('orange_rim', 2.2, 0.16, (0, 3.4, 0.16), (0, 0.6, 0.1), 55, color=(1.0, 0.22, 0.03))
reveal = area('reveal_side', 1.6, 0.25, (-1.2, yc_world + 0.1, 0.42), (0, yc_world + 0.1, 0.3), 0.0)
reveal_top = area('reveal_top', 1.8, 0.3, (-0.2, yc_world + 0.1, 0.85), (0, yc_world + 0.1, 0.3), 0.0)

# ================================================================ mechanics (linear, per frame)

for f, v in ((F0, 0.0), (F1, SHAFT_SPIN_END)):
    shaft_spin.rotation_euler.x = v
    shaft_spin.keyframe_insert('rotation_euler', index=0, frame=f)
set_interp(shaft_spin, 'LINEAR')
wheel_end = SHAFT_SPIN_END / FINAL_DRIVE
for hub in spin_wheels:
    for f, v in ((F0, 0.0), (F1, wheel_end)):
        hub.rotation_euler.x = v
        hub.keyframe_insert('rotation_euler', index=0, frame=f)
    set_interp(hub, 'LINEAR')
travel = wheel_end * WHEEL_Z
scroll = fn.nodes['scroll']
for f, v in ((F0, 0.0), (F1, -travel)):   # ground slides backwards (+Y) under the car
    scroll.inputs['Location'].default_value[1] = v
    scroll.inputs['Location'].keyframe_insert('default_value', index=1, frame=f)
set_interp(fm.node_tree, 'LINEAR')
print('MECH spin_deg', round(math.degrees(SHAFT_SPIN_END)), 'wheel_deg', round(math.degrees(wheel_end)), 'travel_m', round(travel, 2))

# ================================================================ camera

cam_data = bpy.data.cameras.new('cam')
cam_data.sensor_width = 36
cam = bpy.data.objects.new('cam', cam_data)
scene.collection.objects.link(cam)
scene.camera = cam
target = bpy.data.objects.new('cam_target', None)
scene.collection.objects.link(target)
tt = cam.constraints.new('TRACK_TO')
tt.target, tt.track_axis, tt.up_axis = target, 'TRACK_NEGATIVE_Z', 'UP_Y'
focus = bpy.data.objects.new('focus', None)
scene.collection.objects.link(focus)
cam_data.dof.use_dof = True
cam_data.dof.focus_object = focus
yl = yc_world
KEYS = [
    (1,   (0.00, -7.40, 0.62), (0.00, 0.00, 0.58), 55, 16.0, (0, -2.3, 0.6)),
    (40,  (0.00, -6.55, 0.58), (0.00, 0.00, 0.56), 55, 16.0, (0, -2.3, 0.6)),
    (100, (-4.70, -5.10, 0.46), (0.00, -0.35, 0.47), 60, 16.0, (-0.9, -1.6, 0.5)),
    (140, (-3.05, yl + 0.06, 0.34), (0.00, yl + 0.06, 0.32), 35, 11.0, (0, yl, 0.3)),
    # closing shot: carrier, centre joint, arrow and label all sit in the middle 54% of the frame, the part that
    # stays clear of the headline on a desktop and inside the crop on a phone
    (180, (-1.08, yl - 0.102, 0.33), (0.00, yl + 0.198, 0.29), 44, 5.6, (0, yl + 0.13, 0.3)),
]
for f, loc, tgt, lens, fstop, fpt in KEYS:
    cam.location = side(loc)
    cam.keyframe_insert('location', frame=f)
    target.location = side(tgt)
    target.keyframe_insert('location', frame=f)
    focus.location = side(fpt)
    focus.keyframe_insert('location', frame=f)
    cam_data.lens = lens
    cam_data.keyframe_insert('lens', frame=f)
    cam_data.dof.aperture_fstop = fstop
    cam_data.dof.keyframe_insert('aperture_fstop', frame=f)
for f, e in ((F0, 0), (96, 0), (130, 30), (F1, 38)):
    reveal.data.energy = e
    reveal.data.keyframe_insert('energy', frame=f)
for f, e in ((F0, 0), (100, 0), (130, 7), (F1, 5.5)):
    reveal_top.data.energy = e
    reveal_top.data.keyframe_insert('energy', frame=f)
for f, e in ((F0, 240), (100, 240), (135, 110), (F1, 90)):
    key.data.energy = e
    key.data.keyframe_insert('energy', frame=f)
for idb in (cam, target, focus, cam_data, reveal.data, reveal_top.data, key.data):
    set_interp(idb, 'BEZIER')

# ================================================================ render

scene.render.engine = 'CYCLES'
cy = scene.cycles
cy.device = 'GPU'
cy.samples = 128
cy.adaptive_threshold = 0.012
cy.use_denoising = True
cy.denoiser = 'OPENIMAGEDENOISE'
# albedo and normal guides keep the paint flake, the weld ripples and the label text through the denoiser
cy.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
cy.denoising_prefilter = 'ACCURATE'
cy.max_bounces, cy.diffuse_bounces, cy.glossy_bounces = 8, 2, 3
cy.transmission_bounces, cy.transparent_max_bounces = 6, 32
cy.caustics_reflective = cy.caustics_refractive = False
scene.render.use_persistent_data = True
# the scanned drivetrain models bring 4K and 8K texture sets: capped, so the scene fits an 8 GB card next to other apps
scene.render.use_simplify = True
cy.texture_limit_render = '2048'
scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = 1920, 1080, 100
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_depth = '8'
vs = scene.view_settings
vs.view_transform = 'AgX'
for look in ('AgX - Medium High Contrast', 'Medium High Contrast'):
    try:
        vs.look = look
        break
    except TypeError:
        pass
vs.exposure = 0.0
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print('SAVED', OUT)
