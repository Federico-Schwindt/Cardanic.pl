"""Cardanic hero scene: black BMW M3 G80 in a dark studio, camera reveal of a two-piece driveshaft.

Run:  blender -b --factory-startup -P scene_build.py
Output: blender/cardanic_hero.blend
Car model: "BMW M3 Competition G80" by SLB, CC-BY-4.0 (see /credits on the site).
"""
import math
import os
import bpy
import mathutils
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
CAR = os.path.join(HERE, 'assets', 'g80', 'scene.gltf')
LABEL = os.path.join(HERE, 'assets', 'tex', 'label.png')
OUT = os.path.join(HERE, 'cardanic_hero.blend')
SCALE = 4.794 / 75.0          # model units -> metres (G80 length 4794 mm)
FRAMES = (1, 180)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.frame_start, scene.frame_end = FRAMES
scene.render.fps = 24

# ---------------------------------------------------------------- helpers

def principled(name, color, metallic=0.0, rough=0.5, coat=0.0, coat_rough=0.03, emission=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Metallic'].default_value = metallic
    p.inputs['Roughness'].default_value = rough
    p.inputs['Coat Weight'].default_value = coat
    p.inputs['Coat Roughness'].default_value = coat_rough
    if emission:
        p.inputs['Emission Color'].default_value = (*emission, 1)
        p.inputs['Emission Strength'].default_value = strength
    return m


def smooth_sides(obj, axis=Vector((0, 0, 1))):
    for poly in obj.data.polygons:
        poly.use_smooth = abs(poly.normal.dot(axis)) < 0.5


def align(obj, p0, p1):
    """Place an object whose local Z axis spans p0->p1 (object origin at midpoint)."""
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    obj.location = (p0 + p1) / 2
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())


def cyl(name, r, p0, p1, mat, verts=64, bevel=0.0015, r2=None):
    depth = (Vector(p1) - Vector(p0)).length
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth)
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r2, depth=depth)
    o = bpy.context.active_object
    o.name = name
    align(o, p0, p1)
    o.data.materials.append(mat)
    smooth_sides(o)
    if bevel:
        b = o.modifiers.new('bevel', 'BEVEL')
        b.width = bevel
        b.segments = 2
        b.limit_method = 'ANGLE'
    return o


def box(name, size, loc, mat, bevel=0.004):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    o.data.materials.append(mat)
    if bevel:
        b = o.modifiers.new('bevel', 'BEVEL')
        b.width = bevel
        b.segments = 3
    return o


def look_at(obj, target):
    d = Vector(target) - obj.location
    obj.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()

# ---------------------------------------------------------------- car

bpy.ops.import_scene.gltf(filepath=CAR)
imported = list(bpy.context.selected_objects)
rig = bpy.data.objects.new('CAR', None)
scene.collection.objects.link(rig)
for o in imported:
    if o.parent is None:
        o.parent = rig
rig.scale = (SCALE, SCALE, SCALE)
bpy.context.view_layer.update()

car_meshes = [o for o in rig.children_recursive if o.type == 'MESH']
min_z = min((o.matrix_world @ Vector(c)).z for o in car_meshes for c in o.bound_box)
rig.location.z = -min_z
bpy.context.view_layer.update()

car_materials = {s.material for o in car_meshes for s in o.material_slots if s.material}

# Black Sapphire metallic: near-black base, fine metallic flake, deep clearcoat.
paint = bpy.data.materials['Material.001']
nt = paint.node_tree
p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
for l in list(p.inputs['Base Color'].links):
    nt.links.remove(l)
p.inputs['Base Color'].default_value = (0.0035, 0.0038, 0.0045, 1)
p.inputs['Metallic'].default_value = 0.45
p.inputs['Roughness'].default_value = 0.38
p.inputs['Coat Weight'].default_value = 1.0
p.inputs['Coat Roughness'].default_value = 0.025
p.inputs['Coat IOR'].default_value = 1.5
flake = nt.nodes.new('ShaderNodeTexVoronoi')
flake.inputs['Scale'].default_value = 2400.0
flake_bump = nt.nodes.new('ShaderNodeBump')
flake_bump.inputs['Strength'].default_value = 0.08
nt.links.new(flake.outputs['Distance'], flake_bump.inputs['Height'])
nt.links.new(flake_bump.outputs['Normal'], p.inputs['Normal'])

# ---------------------------------------------------------------- x-ray group (one keyframed value drives every car material)

xg = bpy.data.node_groups.new('XRay', 'ShaderNodeTree')
xg.interface.new_socket('Surface', in_out='INPUT', socket_type='NodeSocketShader')
xg.interface.new_socket('Shader', in_out='OUTPUT', socket_type='NodeSocketShader')
gi = xg.nodes.new('NodeGroupInput')
go = xg.nodes.new('NodeGroupOutput')
xval = xg.nodes.new('ShaderNodeValue')
xval.name = 'XRAY'
xval.outputs[0].default_value = 0.0
lw = xg.nodes.new('ShaderNodeLayerWeight')
lw.inputs['Blend'].default_value = 0.25
pw = xg.nodes.new('ShaderNodeMath')
pw.operation = 'POWER'
pw.inputs[1].default_value = 3.0
xg.links.new(lw.outputs['Facing'], pw.inputs[0])
tr = xg.nodes.new('ShaderNodeBsdfTransparent')
em = xg.nodes.new('ShaderNodeEmission')
em.inputs['Color'].default_value = (0.62, 0.7, 0.85, 1)
em.inputs['Strength'].default_value = 0.22
ghost = xg.nodes.new('ShaderNodeMixShader')
xg.links.new(pw.outputs[0], ghost.inputs['Fac'])
xg.links.new(tr.outputs[0], ghost.inputs[1])
xg.links.new(em.outputs[0], ghost.inputs[2])
mix = xg.nodes.new('ShaderNodeMixShader')
xg.links.new(xval.outputs[0], mix.inputs['Fac'])
xg.links.new(gi.outputs['Surface'], mix.inputs[1])
xg.links.new(ghost.outputs[0], mix.inputs[2])
xg.links.new(mix.outputs[0], go.inputs['Shader'])

# Interior, glass and underbody vanish completely; body, wheels and trims keep a faint outline.
hide_group = xg.copy()
hide_group.name = 'XRayHide'
hide_group.nodes['Emission'].inputs['Strength'].default_value = 0.0
HIDE = {'Material.006', 'Material.012', 'Material.015', 'Material.017', 'Material.018', 'Material.020',
        'Material.025', 'Material.026', 'Material.028', 'Material.029', 'Material.030', 'Material.019',
        'Material.008', 'Material.007', 'Material.010', 'Material.011', 'Material.016', 'Material.024', 'Material.027', 'model_26__0'}
for m in car_materials:
    if not m.use_nodes:
        continue
    out = next((n for n in m.node_tree.nodes if n.type == 'OUTPUT_MATERIAL'), None)
    if not out or not out.inputs['Surface'].links:
        continue
    src = out.inputs['Surface'].links[0].from_socket
    g = m.node_tree.nodes.new('ShaderNodeGroup')
    g.node_tree = hide_group if m.name in HIDE else xg
    m.node_tree.links.new(src, g.inputs['Surface'])
    m.node_tree.links.new(g.outputs['Shader'], out.inputs['Surface'])

# ---------------------------------------------------------------- drivetrain (metres, car centred on origin, front = -Y)

import importlib.util
_spec = importlib.util.spec_from_file_location('driveshaft', os.path.join(HERE, 'driveshaft.py'))
driveshaft = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(driveshaft)

y0, yc, y1 = -0.5, 0.34, 1.14      # flex disc, carrier bearing, rear flange
z0, z1 = 0.285, 0.305
zl = lambda y: z0 + (z1 - z0) * (y - y0) / (y1 - y0)
shaft_coll = bpy.data.collections.new('driveshaft')
scene.collection.children.link(shaft_coll)
shaft = driveshaft.build(shaft_coll, y0, yc, y1, zl, {'label': LABEL, 'arrow': os.path.join(HERE, 'assets', 'tex', 'arrow.png')})

M_STEEL = bpy.data.materials['cdn_steel_bright']
M_TUBE = bpy.data.materials['cdn_powder_black']
M_CASE = principled('cdn_case', (0.06, 0.062, 0.065), metallic=0.8, rough=0.48)

# context parts: gearbox, engine, diff, half shafts, xDrive front shaft
cyl('gearbox', 0.2, (0, -1.36, zl(y0) + 0.03), (0, y0 - 0.075, zl(y0)), M_CASE, r2=0.07, bevel=0.01)
box('engine', (0.62, 0.72, 0.5), (0.0, -1.78, 0.62), M_CASE, bevel=0.03)
box('diff', (0.34, 0.26, 0.26), (0.0, y1 + 0.2, zl(y1) + 0.01), M_CASE, bevel=0.04)
for sx in (-1, 1):
    cyl(f'halfshaft{sx}', 0.024, (sx * 0.15, y1 + 0.2, 0.32), (sx * 0.74, 1.317, 0.339), M_STEEL, verts=32, bevel=0)
cyl('front_prop', 0.03, (0.13, -0.78, 0.25), (0.13, -1.42, 0.27), M_TUBE, bevel=0)

# ---------------------------------------------------------------- studio

bpy.ops.mesh.primitive_plane_add(size=80, location=(0, 0, 0))
floor = bpy.context.active_object
floor.name = 'floor'
fm = bpy.data.materials.new('floor')
fm.use_nodes = True
fn = fm.node_tree
fp = fn.nodes['Principled BSDF']
fp.inputs['Base Color'].default_value = (0.003, 0.003, 0.0035, 1)
fp.inputs['Specular IOR Level'].default_value = 0.35
noise = fn.nodes.new('ShaderNodeTexNoise')
noise.inputs['Scale'].default_value = 1.4
noise.inputs['Detail'].default_value = 6
ramp = fn.nodes.new('ShaderNodeMapRange')
ramp.inputs['To Min'].default_value = 0.16
ramp.inputs['To Max'].default_value = 0.5
fn.links.new(noise.outputs['Fac'], ramp.inputs['Value'])
fn.links.new(ramp.outputs['Result'], fp.inputs['Roughness'])
floor.data.materials.append(fm)

world = bpy.data.worlds.new('studio')
scene.world = world
world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.0006, 0.0006, 0.0007, 1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0


def area(name, size, size_y, loc, target, energy, color=(1, 0.98, 0.95)):
    ld = bpy.data.lights.new(name, 'AREA')
    ld.shape = 'RECTANGLE'
    ld.size, ld.size_y = size, size_y
    ld.energy = energy
    ld.color = color
    o = bpy.data.objects.new(name, ld)
    scene.collection.objects.link(o)
    o.location = loc
    look_at(o, target)
    return o

key = area('key_softbox', 3.6, 1.4, (0, -0.2, 4.4), (0, -0.2, 0), 320)
area('strip_left', 0.14, 5.6, (-3.3, 0, 1.7), (0, 0, 0.6), 170)
area('strip_right', 0.14, 5.6, (3.3, 0, 1.7), (0, 0, 0.6), 170)
area('front_strip', 4.2, 0.14, (0, -6.0, 2.8), (0, -1.5, 0.6), 120)
area('orange_rim', 2.6, 0.2, (0, 3.7, 0.2), (0, 0, 0.12), 170, color=(1.0, 0.22, 0.03))
reveal = area('reveal_side', 1.6, 0.25, (-1.2, 0.4, 0.42), (0, 0.4, 0.3), 0.0)
reveal_top = area('reveal_top', 1.6, 0.3, (-0.2, 0.4, 0.85), (0, 0.4, 0.3), 0.0)

# ---------------------------------------------------------------- camera

cam_data = bpy.data.cameras.new('cam')
cam_data.sensor_width = 36
cam = bpy.data.objects.new('cam', cam_data)
scene.collection.objects.link(cam)
scene.camera = cam
target = bpy.data.objects.new('cam_target', None)
scene.collection.objects.link(target)
tt = cam.constraints.new('TRACK_TO')
tt.target = target
tt.track_axis = 'TRACK_NEGATIVE_Z'
tt.up_axis = 'UP_Y'
focus = bpy.data.objects.new('focus', None)
scene.collection.objects.link(focus)
cam_data.dof.use_dof = True
cam_data.dof.focus_object = focus

KEYS = [
    # frame, camera location, target, lens, f-stop, focus point
    (1,   (0.00, -7.40, 0.62), (0.00, 0.00, 0.58), 55, 16.0, (0, -2.3, 0.6)),
    (40,  (0.00, -6.55, 0.58), (0.00, 0.00, 0.56), 55, 16.0, (0, -2.3, 0.6)),
    (100, (-3.55, -3.85, 0.42), (0.00, -0.30, 0.45), 45, 16.0, (-0.9, -1.6, 0.5)),
    (140, (-2.55, 0.30, 0.30), (0.00, 0.30, 0.32), 40, 11.0, (0, 0.3, 0.3)),
    (180, (-1.0, 0.2, 0.24), (0.00, 0.34, 0.30), 55, 2.8, (0, yc - 0.03, zl(yc))),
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

# x-ray + reveal lights
for grp in (xg, hide_group):
    xs = grp.nodes['XRAY'].outputs[0]
    for f, v in ((1, 0.0), (96, 0.0), (128, 1.0), (180, 1.0)):
        xs.default_value = v
        xs.keyframe_insert('default_value', frame=f)
for f, e in ((1, 0), (96, 0), (130, 45), (180, 60)):
    reveal.data.energy = e
    reveal.data.keyframe_insert('energy', frame=f)
for f, e in ((1, 0), (100, 0), (130, 16), (180, 14)):
    reveal_top.data.energy = e
    reveal_top.data.keyframe_insert('energy', frame=f)
for f, e in ((1, 320), (100, 320), (135, 140), (180, 110)):
    key.data.energy = e
    key.data.keyframe_insert('energy', frame=f)

# smooth, eased motion everywhere
for idb in [cam, target, focus, cam_data, reveal.data, reveal_top.data, key.data, xg, hide_group]:
    ad = idb.animation_data
    if not ad or not ad.action:
        continue
    for fc in getattr(ad.action, 'fcurves', []):
        for kp in fc.keyframe_points:
            kp.interpolation = 'BEZIER'
            kp.easing = 'AUTO'
            kp.handle_left_type = kp.handle_right_type = 'AUTO_CLAMPED'

# ---------------------------------------------------------------- render settings

scene.render.engine = 'CYCLES'
cy = scene.cycles
cy.device = 'GPU'
cy.samples = 64
cy.adaptive_threshold = 0.02
cy.use_denoising = True
cy.denoiser = 'OPENIMAGEDENOISE'
cy.max_bounces = 8
cy.diffuse_bounces = 2
cy.glossy_bounces = 3
cy.transmission_bounces = 6
cy.transparent_max_bounces = 32
cy.caustics_reflective = False
cy.caustics_refractive = False
scene.render.use_persistent_data = True
scene.render.resolution_x = 1600
scene.render.resolution_y = 900
scene.render.resolution_percentage = 100
scene.render.film_transparent = False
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
print('SAVED', OUT, 'car meshes', len(car_meshes), 'materials', len(car_materials))
