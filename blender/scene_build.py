"""Cardanic hero scene v2: black BMW M3 Competition (G80) driving in a dark studio; x-ray reveal of a spinning
two-piece driveshaft inside a complete drivetrain (engine, gearbox, rear diff, half shafts).

Run:  blender -b --factory-startup -P blender/scene_build.py      ->  blender/cardanic_hero.blend
Mechanics: propshaft spins about its own axis (carrier bracket fixed), wheels roll at propshaft speed / final drive,
the floor texture scrolls at wheel surface speed so the car reads as driving. All motion is linear per frame.
Assets (git-ignored, see README): G80 by SLB, 2JZ-GTE by autoNgraphic, TH400 by Jorma Rysky, Jaguar differential by
peel-3d (all CC-BY-4.0); studio HDRI Poly Haven (CC0); driveshaft from Federico's UDS parametric pipeline.
"""
import json
import math
import os
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
A = lambda *p: os.path.join(HERE, 'assets', *p)
OUT = os.path.join(HERE, 'cardanic_hero.blend')
UDS = os.path.join(HERE, 'uds', 'out', 'CARDANIC-G80')
SCALE = 4.794 / 75.0
F0, F1 = 1, 180
FINAL_DRIVE = 3.15
SHAFT_SPIN_END = math.radians(220 + 360 * 4)      # label faces the camera on the last frame
FRONT_AXLE, REAR_AXLE, WHEEL_Z = -1.534, 1.317, 0.339
Y_OUT, Y_DIFF = -0.42, 1.14                       # transfer-case output flange, diff input flange
Z_OUT, Z_DIFF = 0.29, 0.31

bpy.ops.wm.read_factory_settings(use_empty=True)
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

plate = bpy.data.materials.get('Material.027')
if plate:
    pn = plate.node_tree
    pb = bsdf(plate)
    tc = pn.nodes.new('ShaderNodeTexCoord')
    sep = pn.nodes.new('ShaderNodeSeparateXYZ')
    comb = pn.nodes.new('ShaderNodeCombineXYZ')
    pn.links.new(tc.outputs['Generated'], sep.inputs[0])
    pn.links.new(sep.outputs['X'], comb.inputs['X'])
    pn.links.new(sep.outputs['Z'], comb.inputs['Y'])
    img = pn.nodes.new('ShaderNodeTexImage')
    img.image = bpy.data.images.load(A('tex', 'plate.png'))
    img.extension = 'EXTEND'
    pn.links.new(comb.outputs[0], img.inputs['Vector'])
    for l in list(pb.inputs['Base Color'].links):
        pn.links.remove(l)
    pn.links.new(img.outputs['Color'], pb.inputs['Base Color'])
    pb.inputs['Roughness'].default_value = 0.4
    pb.inputs['Metallic'].default_value = 0.0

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

# ================================================================ driveshaft (UDS parametric pipeline)

with bpy.data.libraries.load(os.path.join(UDS, 'studio.blend'), link=False) as (src, dst):
    dst.collections = ['Driveshaft']
shaft_coll = dst.collections[0]
scene.collection.children.link(shaft_coll)
L = json.load(open(os.path.join(UDS, 'layout.json')))
lt = L['marks']['left_tip'] / 1000.0
x_cb = L['marks']['cb'][0] / 1000.0
pitch = math.atan2(Z_DIFF - Z_OUT, Y_DIFF - Y_OUT)
shaft_root = bpy.data.objects.new('shaft_root', None)
shaft_coll.objects.link(shaft_root)
shaft_root.matrix_world = (Matrix.Translation((0, Y_OUT, Z_OUT)) @ Matrix.Rotation(pitch, 4, 'X')
                           @ Matrix.Rotation(math.radians(90), 4, 'Z') @ Matrix.Translation((-lt, 0, 0)))
shaft_spin = bpy.data.objects.new('shaft_spin', None)
shaft_coll.objects.link(shaft_spin)
shaft_spin.parent = shaft_root
n_static = 0
for o in list(shaft_coll.objects):
    if o in (shaft_root, shaft_spin) or o.type != 'MESH' or o.parent is not None:
        continue
    if o.name.split('.')[0] == 'ply_28':
        o.parent = shaft_root
        o.rotation_mode = 'XYZ'
        o.rotation_euler.x += math.pi            # bracket feet up, bolted to the tunnel
        n_static += 1
    else:
        o.parent = shaft_spin
bpy.context.view_layer.update()
yc_world = (shaft_root.matrix_world @ Vector((x_cb, 0, 0))).y
M_ANOD = principled('carrier_black_anodised', (0.02, 0.02, 0.022), metallic=0.85, rough=0.32)
for o in shaft_coll.objects:
    if o.type != 'MESH':
        continue
    mn_, mx_ = bbox(o)
    cy_ = (mn_.y + mx_.y) / 2
    radial = max(mx_.x - mn_.x, mx_.z - mn_.z) / 2
    mat_ = o.material_slots[0].material.name if o.material_slots and o.material_slots[0].material else ''
    if abs(cy_ - yc_world) < 0.035 and radial > 0.03 and mat_ in ('zinc_plated', 'steel_machined', 'steel_dark'):
        o.data.materials.clear()
        o.data.materials.append(M_ANOD)
print('SHAFT objects', len(shaft_coll.objects), 'static', n_static, 'carrier y', round(yc_world, 3))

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
eng_root.scale = (0.9,) * 3
bpy.context.view_layer.update()
emn, emx = bbox_all(eng_objs)
eng_root.location += Vector((-(emn.x + emx.x) / 2, -1.36 - emx.y, 0.14 - emn.z))

gb_root, gb_objs, _ = import_gltf(A('parts', 'turbo_hydramatic_400_transmission', 'scene.gltf'), 'gearbox')
for o in list(gb_objs):
    if o.type == 'MESH' and not (o.name.startswith('SM_TH400.002') or o.name.startswith('SM_TH400_Output')):
        bpy.data.objects.remove(o)
gb_objs = [o for o in bpy.data.objects if o.users_collection and o.users_collection[0].name == 'gearbox']
desaturate(gb_objs, 0.42, 0.05)
gb_root.matrix_world = (Matrix.Translation((0, Y_OUT - 0.02, Z_OUT + 0.02)) @ Matrix.Rotation(math.radians(90), 4, 'Z')
                        @ Matrix.Scale(0.85, 4) @ Matrix.Translation((-0.21, 2.505, -0.77)))

df_root, df_objs, _ = import_gltf(A('parts', 'jaguar_differential_by_3d_scan_to_cad', 'scene.gltf'), 'diff')
df_root.matrix_world = Matrix.Translation((0, Y_DIFF + 0.175, Z_DIFF + 0.005)) @ Matrix.Rotation(math.radians(-90), 4, 'Z') @ Matrix.Scale(0.01, 4)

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
rod('front_prop', 0.022, (0.12, Y_OUT - 0.25, 0.25), (0.12, FRONT_AXLE + 0.08, 0.27), M_STEEL)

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


def area(name, size, size_y, loc, target, energy, color=(1, 0.98, 0.95)):
    ld = bpy.data.lights.new(name, 'AREA')
    ld.shape = 'RECTANGLE'
    ld.size, ld.size_y, ld.energy, ld.color = size, size_y, energy, color
    o = bpy.data.objects.new(name, ld)
    scene.collection.objects.link(o)
    o.location = loc
    look_at(o, target)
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
    (180, (-1.08, yl - 0.08, 0.33), (0.00, yl + 0.22, 0.29), 56, 5.6, (0, yl + 0.13, 0.3)),
]
for f, loc, tgt, lens, fstop, fpt in KEYS:
    cam.location = loc
    cam.keyframe_insert('location', frame=f)
    target.location = tgt
    target.keyframe_insert('location', frame=f)
    focus.location = fpt
    focus.keyframe_insert('location', frame=f)
    cam_data.lens = lens
    cam_data.keyframe_insert('lens', frame=f)
    cam_data.dof.aperture_fstop = fstop
    cam_data.dof.keyframe_insert('aperture_fstop', frame=f)
for f, e in ((F0, 0), (96, 0), (130, 45), (F1, 60)):
    reveal.data.energy = e
    reveal.data.keyframe_insert('energy', frame=f)
for f, e in ((F0, 0), (100, 0), (130, 9), (F1, 7)):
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
cy.samples = 64
cy.adaptive_threshold = 0.02
cy.use_denoising = True
cy.denoiser = 'OPENIMAGEDENOISE'
cy.max_bounces, cy.diffuse_bounces, cy.glossy_bounces = 8, 2, 3
cy.transmission_bounces, cy.transparent_max_bounces = 6, 32
cy.caustics_reflective = cy.caustics_refractive = False
scene.render.use_persistent_data = True
scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = 1600, 900, 100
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
