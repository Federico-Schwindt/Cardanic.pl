"""Stage 2 (Blender 5.3): CAD meshes (out/mesh/<name>.npz) -> named-material meshes with the exact CAD normals as
custom split normals (+ cap UVs) -> GLB in metres (glTF Y up), plus optional Cycles studio previews.

    D:/Blender/blender.exe -b --factory-startup -P blender/parts_cad/blender_stage.py -- <name>[,<name>...]
        [--glb-dir DIR] [--preview DIR] [--samples N] [--no-glb] [--views a,b,side]
"""
import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
MESH = os.path.join(HERE, 'out', 'mesh')

# glTF material: (base colour, metallic, roughness, coat) for the exported file; the viewer swaps in its own
# physical materials by name, these only matter for other glTF viewers.
GLTF = {
    'paint_satin_black': ((0.030, 0.030, 0.033), 0.0, 0.5, 0.3),
    'steel_machined': ((0.62, 0.62, 0.63), 1.0, 0.24, 0.0),
    'steel_faced': ((0.56, 0.56, 0.57), 1.0, 0.32, 0.0),
    'steel_cup': ((0.05, 0.05, 0.055), 0.45, 0.34, 0.25),
    'steel_spot': ((0.30, 0.31, 0.32), 0.9, 0.4, 0.0),
    'steel_cross': ((0.40, 0.40, 0.42), 1.0, 0.42, 0.0),
    'steel_black_oxide': ((0.07, 0.07, 0.075), 0.9, 0.3, 0.0),
    'rubber_seal': ((0.022, 0.022, 0.024), 0.0, 0.5, 0.0),
    'zinc_plated': ((0.60, 0.61, 0.60), 1.0, 0.36, 0.0),
    'zinc_dark': ((0.44, 0.45, 0.46), 1.0, 0.38, 0.0),
    'bronze': ((0.62, 0.42, 0.30), 1.0, 0.32, 0.0),
    'rubber': ((0.018, 0.018, 0.019), 0.0, 0.62, 0.0),
    'rubber_boot': ((0.018, 0.018, 0.019), 0.0, 0.55, 0.0),
    'rubber_disc': ((0.040, 0.040, 0.042), 0.0, 0.78, 0.0),
    'support_bush': ((0.020, 0.020, 0.021), 0.0, 0.6, 0.0),
    'support_bracket': ((0.62, 0.63, 0.64), 1.0, 0.3, 0.0),
    'billet_aluminium': ((0.80, 0.81, 0.83), 1.0, 0.3, 0.0),
    'anodized_black': ((0.030, 0.031, 0.035), 0.55, 0.34, 0.1),
    'pu_orange': ((0.69, 0.10, 0.004), 0.0, 0.4, 0.3),
    'insert_black': ((0.012, 0.012, 0.014), 0.0, 0.62, 0.0),
}

# preview look (Cycles), close to the configurator's physical materials
PREVIEW = {
    'paint_satin_black': dict(base=(0.022, 0.022, 0.024), metal=0.0, rough=0.42, coat=0.25, coat_rough=0.35, bump=(0.45, 1300.0)),
    'steel_machined': dict(base=(0.66, 0.66, 0.67), metal=1.0, rough=0.2, aniso=0.6),
    'steel_faced': dict(base=(0.60, 0.60, 0.61), metal=1.0, rough=0.28),
    'steel_cup': dict(base=(0.05, 0.05, 0.055), metal=0.45, rough=0.32, coat=0.3, coat_rough=0.3),
    'steel_spot': dict(base=(0.18, 0.185, 0.19), metal=0.9, rough=0.36),
    'steel_cross': dict(base=(0.36, 0.36, 0.38), metal=1.0, rough=0.4, bump=(0.15, 1500.0)),
    'steel_black_oxide': dict(base=(0.10, 0.10, 0.105), metal=0.9, rough=0.26),
    'rubber_seal': dict(base=(0.02, 0.02, 0.022), metal=0.0, rough=0.5),
    'zinc_plated': dict(base=(0.62, 0.63, 0.63), metal=1.0, rough=0.3),
    'zinc_dark': dict(base=(0.42, 0.43, 0.44), metal=1.0, rough=0.36),
    'bronze': dict(base=(0.62, 0.42, 0.30), metal=1.0, rough=0.3),
    'rubber': dict(base=(0.022, 0.022, 0.024), metal=0.0, rough=0.7, bump=(0.1, 2500.0)),
    'rubber_boot': dict(base=(0.022, 0.022, 0.024), metal=0.0, rough=0.55),
    'rubber_disc': dict(base=(0.03, 0.03, 0.032), metal=0.0, rough=0.72, bump=(0.1, 2500.0)),
    'support_bush': dict(base=(0.02, 0.02, 0.021), metal=0.0, rough=0.6),
    'support_bracket': dict(base=(0.62, 0.63, 0.64), metal=1.0, rough=0.3),
    'billet_aluminium': dict(base=(0.80, 0.81, 0.83), metal=1.0, rough=0.28, aniso=0.5),
    'anodized_black': dict(base=(0.030, 0.031, 0.035), metal=0.55, rough=0.34, coat=0.12, coat_rough=0.4),
    'pu_orange': dict(base=(0.69, 0.10, 0.004), metal=0.0, rough=0.4, coat=0.3, coat_rough=0.3),
    'insert_black': dict(base=(0.012, 0.012, 0.014), metal=0.0, rough=0.62),
}


def gltf_material(name):
    m = bpy.data.materials.get(name)
    if m:
        return m
    base, metal, rough, coat = GLTF.get(name, ((0.5, 0.5, 0.5), 0.0, 0.5, 0.0))
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*base, 1)
    p.inputs['Metallic'].default_value = metal
    p.inputs['Roughness'].default_value = rough
    if coat:
        p.inputs['Coat Weight'].default_value = coat
        p.inputs['Coat Roughness'].default_value = 0.32
    m.diffuse_color = (*base, 1)
    return m


def preview_material(mat):
    """Turn an exported material into the richer preview shader (after export)."""
    spec = PREVIEW.get(mat.name)
    if not spec:
        return
    nt = mat.node_tree
    p = nt.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*spec['base'], 1)
    p.inputs['Metallic'].default_value = spec['metal']
    p.inputs['Roughness'].default_value = spec['rough']
    if spec.get('coat'):
        p.inputs['Coat Weight'].default_value = spec['coat']
        p.inputs['Coat Roughness'].default_value = spec.get('coat_rough', 0.3)
    if spec.get('aniso'):
        p.inputs['Anisotropic'].default_value = spec['aniso']
    if spec.get('bump'):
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


def build(name):
    data = np.load(os.path.join(MESH, name + '.npz'))
    info = json.load(open(os.path.join(MESH, name + '.json')))
    mats = sorted({k.split('__')[0] for k in data.files})
    root = bpy.data.objects.new(name + '_root', None)
    bpy.context.scene.collection.objects.link(root)
    for k, v in info['meta'].items():
        root[k] = v
    objs = []
    for mat in mats:
        V = data[mat + '__V'].astype(np.float64) * 0.001
        N = data[mat + '__N'].astype(np.float64)
        T = data[mat + '__T']
        me = bpy.data.meshes.new(f'{name}_{mat}')
        me.vertices.add(len(V))
        me.vertices.foreach_set('co', V.ravel())
        me.loops.add(len(T) * 3)
        me.loops.foreach_set('vertex_index', T.ravel())
        me.polygons.add(len(T))
        me.polygons.foreach_set('loop_start', np.arange(0, len(T) * 3, 3))
        me.polygons.foreach_set('loop_total', np.full(len(T), 3))
        me.update(calc_edges=True)
        me.validate(clean_customdata=False)
        me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
        if mat + '__UV' in data.files:
            UV = data[mat + '__UV']
            uv = me.uv_layers.new(name='UVMap')
            vi = np.empty(len(me.loops), np.int64)
            me.loops.foreach_get('vertex_index', vi)
            uv.data.foreach_set('uv', UV[vi].ravel())
        me.normals_split_custom_set_from_vertices([tuple(n) for n in N])
        me.materials.append(gltf_material(mat))
        o = bpy.data.objects.new(f'{name}_{mat}', me)
        bpy.context.scene.collection.objects.link(o)
        o.parent = root
        objs.append(o)
    return root, objs, info


def export_glb(root, objs, path):
    bpy.ops.object.select_all(action='DESELECT')
    root.select_set(True)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = root
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=False, export_yup=True,
                              export_materials='EXPORT', export_normals=True, export_texcoords=True, export_extras=True,
                              export_cameras=False, export_lights=False, export_tangents=False)


def studio(lo, hi):
    """Dark product-photo studio: seamless backdrop, big soft key from the upper left, a cool rim behind, a dim fill
    and a slightly glossy dark floor right under the part."""
    sc = bpy.context.scene
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.012, 0.012, 0.014, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
    sc.world = world
    c = (lo + hi) / 2
    size = max((hi - lo).length, 0.05)
    # floor
    bpy.ops.mesh.primitive_plane_add(size=size * 30, location=(c.x, c.y, lo.z - 0.0005))
    fl = bpy.context.active_object
    fm = bpy.data.materials.new('floor')
    fm.use_nodes = True
    p = fm.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (0.035, 0.035, 0.038, 1)
    p.inputs['Roughness'].default_value = 0.35
    fl.data.materials.append(fm)

    def area(name, loc, energy, sz, color=(1, 1, 1)):
        L = bpy.data.lights.new(name, 'AREA')
        L.energy = energy
        L.size = sz
        L.color = color
        o = bpy.data.objects.new(name, L)
        sc.collection.objects.link(o)
        o.location = loc
        d = c - Vector(loc)
        o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        return o
    s = size
    area('key', c + Vector((-1.2 * s, -1.4 * s, 2.0 * s)), 70 * s * s, 1.6 * s)
    area('rim', c + Vector((1.4 * s, 1.8 * s, 1.0 * s)), 45 * s * s, 1.0 * s, (0.85, 0.92, 1.0))
    area('fill', c + Vector((1.8 * s, -1.6 * s, 0.4 * s)), 10 * s * s, 2.0 * s)
    area('top', c + Vector((0.2 * s, 0.0, 2.6 * s)), 20 * s * s, 3.0 * s)


def frame_camera(cam, pts, tgt, az, el, fov_deg, aspect, margin=0.08):
    d = Vector((math.cos(el) * math.sin(az), -math.cos(el) * math.cos(az), math.sin(el)))
    cam.data.lens_unit = 'FOV'
    cam.data.angle = math.radians(fov_deg)
    rad = max((p - tgt).length for p in pts)
    dist = rad * (1 + margin) / math.sin(math.radians(fov_deg) / 2) * (1.0 if aspect >= 1 else 1 / aspect)
    cam.location = tgt + d * dist * 0.92
    cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    cam.data.clip_start = dist * 0.01
    cam.data.clip_end = dist * 10


def tube_stubs(objs, meta):
    """Preview only: a short length of painted tube and a weld bead at each weld, so the part reads as a shaft end."""
    r = meta.get('weld_r_mm', 44.5) * 0.001
    welds = [(0.0, 1.0)]
    if 'length_mm' in meta:
        welds = [(0.0, -1.0), (meta['length_mm'] * 0.001, 1.0)]
    mat = bpy.data.materials.get('paint_satin_black')
    for x0, d in welds:
        L = 0.035
        bpy.ops.mesh.primitive_cylinder_add(vertices=128, radius=r - 0.0002, depth=L, location=(x0 + d * L / 2, 0, 0),
                                            rotation=(0, math.pi / 2, 0))
        t = bpy.context.active_object
        t.data.shade_smooth()
        if mat:
            t.data.materials.append(mat)
        bpy.ops.mesh.primitive_torus_add(major_radius=r + 0.0002, minor_radius=0.0021, major_segments=128, minor_segments=12,
                                         location=(x0 + d * 0.0012, 0, 0), rotation=(0, math.pi / 2, 0))
        b = bpy.context.active_object
        b.data.shade_smooth()
        if mat:
            b.data.materials.append(mat)
        objs.append(t)


def render_previews(name, objs, out_dir, samples, views, meta=None):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'HIP'
        prefs.get_devices()
        for d in prefs.devices:
            d.use = True
        sc.cycles.device = 'GPU'
    except Exception:
        sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 1400, 1000
    sc.view_settings.view_transform = 'AgX'
    try:
        sc.view_settings.look = 'AgX - Medium High Contrast'
    except Exception:
        pass
    for m in {s.material for o in objs for s in o.material_slots if s.material}:
        preview_material(m)
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for o in objs:
        for v in o.bound_box:
            w = o.matrix_world @ Vector(v)
            lo = Vector(map(min, lo, w))
            hi = Vector(map(max, hi, w))
    tube_stubs(list(objs), meta or {})
    studio(lo, hi)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    pts = [Vector((x, y, z)) for x in (lo.x, hi.x) for y in (lo.y, hi.y) for z in (lo.z, hi.z)]
    tgt = (lo + hi) / 2
    os.makedirs(out_dir, exist_ok=True)
    VIEWS = {'a': (-38, 22), 'b': (40, 16), 'side': (0, 4), 'end': (-88, 10), 'top': (-20, 60)}
    for tag in views:
        az, el = VIEWS[tag]
        frame_camera(cam, pts, tgt, math.radians(az), math.radians(el), 30, 1.4, 0.04)
        sc.render.filepath = os.path.join(out_dir, f'{name}_{tag}.png')
        bpy.ops.render.render(write_still=True)
        print('PREVIEW', sc.render.filepath, flush=True)


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    names = argv[0].split(',')
    opt = lambda k, d=None: argv[argv.index(k) + 1] if k in argv else d
    glb_dir = opt('--glb-dir', os.path.join(HERE, 'out', 'glb_raw'))
    prev = opt('--preview')
    prev = os.path.abspath(prev) if prev else None
    glb_dir = os.path.abspath(glb_dir)
    samples = int(opt('--samples', '48'))
    views = opt('--views', 'a,b').split(',')
    for name in names:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        root, objs, info = build(name)
        if '--no-glb' not in argv:
            os.makedirs(glb_dir, exist_ok=True)
            path = os.path.join(glb_dir, name + '.glb')
            export_glb(root, objs, path)
            print(f'GLB {name} {os.path.getsize(path) // 1024} KB', flush=True)
        if prev and not name.endswith("_lite"):
            render_previews(name, objs, prev, samples, views, info.get('meta'))


if __name__ == "__main__":
    main()
