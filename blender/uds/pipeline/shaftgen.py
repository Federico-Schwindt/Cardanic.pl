"""Blender side of the UDS driveshaft image pipeline.

blender -b -P shaftgen.py -- scene.json

scene.json (written by build.py) lists every object of one driveshaft in millimetres (shaft along +X):
  {"type": "ply", "file": ..., "mat": ..., "loc": [..], "rot": [..deg..], "mirror": false}
  {"type": "lathe", "profile": [[x, r], ...], "mat": ..., "fillet": 0.8, ...}
  {"type": "spline", ...} {"type": "hexnut", ...} {"type": "patch", ...} {"type": "sticker", ...}
plus "views" (camera shots) and "out" (folder). Renders RGBA PNGs (white is composited later by build.py),
saves studio.blend and model.glb.
"""
import json
import math
import os
import sys

import bmesh
import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Euler, Matrix, Vector

MM = 0.001
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SCENE, OUT, ONLY = {}, '', None
PLY_CACHE = {}          # ply path -> decimated mesh datablock (kept across scenes in farm mode)


def set_scene(path, only=None):
    global SCENE, OUT, ONLY
    SCENE = json.load(open(path))
    OUT = SCENE['out']
    os.makedirs(OUT, exist_ok=True)
    ONLY = set(only.split(',')) if only else None


# ------------------------------------------------------------------------------------------------ scene reset
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system = 'METRIC'
    sc.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    try:
        prefs.compute_device_type = 'HIP'
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type == 'HIP' and 'RX' in d.name
        sc.cycles.device = 'GPU'
    except Exception as e:  # CPU fallback
        print('GPU unavailable:', e)
    sc.cycles.samples = SCENE.get('samples', 192)
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = 0.012
    sc.cycles.use_denoising = True
    try:
        sc.cycles.denoiser = 'OPENIMAGEDENOISE'
    except Exception:
        pass
    sc.cycles.max_bounces = 10
    sc.cycles.glossy_bounces = 6
    sc.cycles.transparent_max_bounces = 8
    sc.cycles.caustics_reflective = False
    sc.cycles.caustics_refractive = False
    sc.cycles.blur_glossy = 0.5
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.image_settings.color_depth = '8'
    sc.view_settings.view_transform = 'AgX'
    try:
        sc.view_settings.look = 'AgX - Medium High Contrast'
    except Exception:
        pass
    sc.view_settings.exposure = SCENE.get('exposure', 0.0)
    return sc


# ------------------------------------------------------------------------------------------------ materials
def node_bump(nt, strength, scale, detail=6.0, dist=0.0004, kind='noise', inp=None):
    tc = nt.nodes.new('ShaderNodeTexCoord')
    if kind == 'noise':
        tex = nt.nodes.new('ShaderNodeTexNoise')
        tex.inputs['Scale'].default_value = scale
        tex.inputs['Detail'].default_value = detail
        tex.inputs['Roughness'].default_value = 0.55
        nt.links.new(tc.outputs['Object'], tex.inputs['Vector'])
        out = tex.outputs['Fac']
    else:  # lathe rings along X
        tex = nt.nodes.new('ShaderNodeTexWave')
        tex.wave_type = 'BANDS'
        tex.bands_direction = 'X'
        tex.inputs['Scale'].default_value = scale
        tex.inputs['Distortion'].default_value = 0.3
        tex.inputs['Detail'].default_value = 2.0
        nt.links.new(tc.outputs['Object'], tex.inputs['Vector'])
        out = tex.outputs['Fac']
    b = nt.nodes.new('ShaderNodeBump')
    b.inputs['Strength'].default_value = strength
    b.inputs['Distance'].default_value = dist
    nt.links.new(out, b.inputs['Height'])
    if inp is not None:
        nt.links.new(inp, b.inputs['Normal'])
    return b.outputs['Normal'], tex


def make_mat(name, base, metallic=0.0, rough=0.4, coat=0.0, coat_rough=0.1, aniso=0.0, spec=0.5,
             bump=None, rough_var=0.0, sheen=0.0, color_var=0.0, bump2=None, color_amp=(0.8, 1.55)):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*base, 1)
    p.inputs['Metallic'].default_value = metallic
    p.inputs['Roughness'].default_value = rough
    p.inputs['Specular IOR Level'].default_value = spec
    if coat:
        p.inputs['Coat Weight'].default_value = coat
        p.inputs['Coat Roughness'].default_value = coat_rough
    if sheen:
        p.inputs['Sheen Weight'].default_value = sheen
    if aniso:
        p.inputs['Anisotropic'].default_value = aniso
        tg = nt.nodes.new('ShaderNodeTangent')
        tg.direction_type = 'RADIAL'
        tg.axis = 'X'
        nt.links.new(tg.outputs['Tangent'], p.inputs['Tangent'])
    normal = None
    if bump:
        normal, tex = node_bump(nt, **bump)
        if bump2:      # second, finer layer on top of the first (forge scale + grain, paint peel + dust)
            normal, _ = node_bump(nt, inp=normal, **bump2)
        nt.links.new(normal, p.inputs['Normal'])
        if coat:
            nt.links.new(normal, p.inputs['Coat Normal']) if False else None
    if color_var:
        # mottled moulding: base colour wanders between darker and lighter patches
        tcc = nt.nodes.new('ShaderNodeTexCoord')
        nc = nt.nodes.new('ShaderNodeTexNoise')
        nc.inputs['Scale'].default_value = color_var
        nc.inputs['Detail'].default_value = 8.0
        nt.links.new(tcc.outputs['Object'], nc.inputs['Vector'])
        cr = nt.nodes.new('ShaderNodeValToRGB')
        cr.color_ramp.elements[0].position = 0.35
        cr.color_ramp.elements[0].color = (base[0] * color_amp[0], base[1] * color_amp[0], base[2] * color_amp[0], 1)
        cr.color_ramp.elements[1].position = 0.72
        cr.color_ramp.elements[1].color = (base[0] * color_amp[1], base[1] * color_amp[1], base[2] * color_amp[1], 1)
        nt.links.new(nc.outputs['Fac'], cr.inputs['Fac'])
        nt.links.new(cr.outputs['Color'], p.inputs['Base Color'])
    if rough_var:
        tc = nt.nodes.new('ShaderNodeTexCoord')
        n = nt.nodes.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = 60.0
        n.inputs['Detail'].default_value = 3.0
        nt.links.new(tc.outputs['Object'], n.inputs['Vector'])
        mr = nt.nodes.new('ShaderNodeMapRange')
        mr.inputs['To Min'].default_value = rough - rough_var
        mr.inputs['To Max'].default_value = rough + rough_var
        nt.links.new(n.outputs['Fac'], mr.inputs['Value'])
        nt.links.new(mr.outputs['Result'], p.inputs['Roughness'])
    # glTF export reads the plain values
    m.diffuse_color = (*base, 1)
    m.metallic = metallic
    m.roughness = rough
    return m


def weld_material(name, base):
    """Painted weld bead: ripples around the circumference (radial gradient of the YZ position)."""
    m = make_mat(name, base, rough=0.5, coat=0.15)
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Object'], sep.inputs[0])
    com = nt.nodes.new('ShaderNodeCombineXYZ')
    nt.links.new(sep.outputs['Y'], com.inputs['X'])
    nt.links.new(sep.outputs['Z'], com.inputs['Y'])
    g = nt.nodes.new('ShaderNodeTexGradient')
    g.gradient_type = 'RADIAL'
    nt.links.new(com.outputs[0], g.inputs['Vector'])
    mul = nt.nodes.new('ShaderNodeMath')
    mul.operation = 'MULTIPLY'
    mul.inputs[1].default_value = 140.0
    nt.links.new(g.outputs['Fac'], mul.inputs[0])
    fr = nt.nodes.new('ShaderNodeMath')
    fr.operation = 'FRACT'
    nt.links.new(mul.outputs[0], fr.inputs[0])
    pw = nt.nodes.new('ShaderNodeMath')
    pw.operation = 'POWER'
    pw.inputs[1].default_value = 0.6
    nt.links.new(fr.outputs[0], pw.inputs[0])
    n = nt.nodes.new('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = 900.0
    nt.links.new(tc.outputs['Object'], n.inputs['Vector'])
    add = nt.nodes.new('ShaderNodeMath')
    add.operation = 'MULTIPLY_ADD'
    add.inputs[1].default_value = 0.35
    nt.links.new(n.outputs['Fac'], add.inputs[0])
    nt.links.new(pw.outputs[0], add.inputs[2])
    b = nt.nodes.new('ShaderNodeBump')
    b.inputs['Strength'].default_value = 1.0
    b.inputs['Distance'].default_value = 0.0006 if os.environ.get('UDS_MAT') == 'old' else 0.0013
    nt.links.new(add.outputs[0], b.inputs['Height'])
    nt.links.new(b.outputs['Normal'], p.inputs['Normal'])
    return m


def sticker_material(name, img_path):
    m = make_mat(name, (0.8, 0.05, 0.05), rough=0.35, coat=0.3)
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(img_path)
    tex.extension = 'CLIP'
    nt.links.new(tex.outputs['Color'], p.inputs['Base Color'])
    return m


def build_materials(style):
    paint = style.get('paint', (0.022, 0.023, 0.026))
    tube_paint = style.get('tube_paint', paint)
    M = {}
    if os.environ.get('UDS_MAT') == 'old':
        M['tube'] = make_mat('tube_paint', tube_paint, rough=0.36, coat=0.35, coat_rough=0.18,
                             bump=dict(strength=0.05, scale=2200.0, detail=4.0, dist=0.0002), rough_var=0.05)
        M['forged'] = make_mat('forged_paint', paint, rough=0.5, coat=0.2, coat_rough=0.3,
                               bump=dict(strength=0.22, scale=420.0, detail=8.0, dist=0.0004), rough_var=0.08)
    else:
        # satin black paint on drawn tube: soft orange peel, uneven sheen
        M['tube'] = make_mat('tube_paint', tube_paint, rough=0.44, coat=0.22, coat_rough=0.34,
                             bump=dict(strength=0.16, scale=520.0, detail=3.0, dist=0.00035),
                             bump2=dict(strength=0.06, scale=2600.0, detail=4.0, dist=0.00015), rough_var=0.09)
        # painted forging: coarse scale from the die + fine shot-blast grain under a thin paint film
        fp = tuple(min(1.0, c * 1.25) for c in paint)
        M['forged'] = make_mat('forged_paint', fp, rough=0.60, coat=0.08, coat_rough=0.45,
                               bump=dict(strength=0.55, scale=170.0, detail=6.0, dist=0.0011),
                               bump2=dict(strength=0.40, scale=1100.0, detail=8.0, dist=0.00045), rough_var=0.12,
                               color_var=260.0, color_amp=(0.9, 1.22))
    M['alu'] = make_mat('aluminium', (0.72, 0.73, 0.74), metallic=1.0, rough=0.33, aniso=0.0,
                        bump=dict(strength=0.04, scale=1500.0, detail=4.0, dist=0.0002), rough_var=0.06)
    M['alu_cast'] = make_mat('aluminium_cast', (0.74, 0.75, 0.76), metallic=1.0, rough=0.42,
                             bump=dict(strength=0.18, scale=600.0, detail=8.0, dist=0.0003), rough_var=0.08)
    M['machined'] = make_mat('steel_machined', (0.60, 0.60, 0.61), metallic=1.0, rough=0.23, aniso=0.5,
                             bump=dict(strength=0.05, scale=900.0, kind='rings', dist=0.0001))
    M['cap'] = make_mat('steel_cap', (0.72, 0.72, 0.73), metallic=1.0, rough=0.24, rough_var=0.05,
                        bump=dict(strength=0.03, scale=3000.0, detail=3.0, dist=0.0001))
    M['cap_bronze'] = make_mat('cap_bronze', (0.62, 0.42, 0.30), metallic=1.0, rough=0.3, rough_var=0.06)
    # raw forged / cast steel yoke left unpainted: mid grey, matte, pebbled
    M['cast_bare'] = make_mat('steel_cast_bare', (0.24, 0.24, 0.25), metallic=1.0, rough=0.62, rough_var=0.10,
                              bump=dict(strength=0.30, scale=420.0, detail=8.0, dist=0.0005))
    M['machined_face'] = make_mat('steel_faced', (0.56, 0.56, 0.57), metallic=1.0, rough=0.42)     # turned mating face, satin
    M['zinc'] = make_mat('zinc_plated', (0.56, 0.57, 0.56), metallic=1.0, rough=0.40, rough_var=0.08,
                         bump=dict(strength=0.06, scale=900.0, detail=6.0, dist=0.0002))
    M['zinc_gold'] = make_mat('zinc_gold', (0.78, 0.63, 0.34), metallic=1.0, rough=0.34, rough_var=0.08)
    M['zinc_dark'] = make_mat('zinc_dark', (0.42, 0.43, 0.44), metallic=1.0, rough=0.38, rough_var=0.08)
    M['rubber'] = make_mat('rubber', (0.016, 0.016, 0.017), rough=0.62, spec=0.35, sheen=0.15,
                           bump=dict(strength=0.08, scale=1600.0, detail=3.0, dist=0.0002))
    M['rubber_disc'] = make_mat('rubber_disc', (0.05, 0.05, 0.051), rough=0.8, spec=0.3, sheen=0.3,
                                bump=dict(strength=0.25, scale=700.0, detail=8.0, dist=0.0003), rough_var=0.08, color_var=420.0)
    M['seal'] = make_mat('seal_rubber', (0.02, 0.02, 0.022), rough=0.45, spec=0.4)
    M['spline_blue'] = make_mat('nylon_blue', (0.05, 0.22, 0.62), rough=0.35, coat=0.4)
    M['steel_dark'] = make_mat('steel_dark', (0.30, 0.30, 0.31), metallic=1.0, rough=0.35)
    M['weld'] = weld_material('weld_bead', tube_paint)
    M['weld_alu'] = weld_material('weld_alu', (0.72, 0.73, 0.74))
    M['weld_alu'].node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = 1.0
    M['floor'] = make_mat('floor', (0.55, 0.55, 0.55), rough=0.8)
    return M


# ------------------------------------------------------------------------------------------------ geometry helpers
def link(obj, coll=None):
    (coll or bpy.context.scene.collection).objects.link(obj)
    return obj


def fillet_profile(prof, rad, n=4):
    """Round each interior corner of an (x, r) polyline with an arc of radius rad (simple corner cutting)."""
    if rad <= 0 or len(prof) < 3:
        return prof
    out = [prof[0]]
    for i in range(1, len(prof) - 1):
        p0, p1, p2 = Vector((*prof[i - 1], 0)), Vector((*prof[i], 0)), Vector((*prof[i + 1], 0))
        a, b = (p0 - p1), (p2 - p1)
        la, lb = a.length, b.length
        if la < 1e-6 or lb < 1e-6:
            continue
        a.normalize()
        b.normalize()
        ang = a.angle(b)
        if ang > math.radians(170):
            out.append(prof[i])
            continue
        r = min(rad, la * 0.45, lb * 0.45)
        d = r / math.tan(ang / 2) if ang > 1e-3 else 0
        d = min(d, la * 0.45, lb * 0.45)
        s, e = p1 + a * d, p1 + b * d
        for k in range(n + 1):
            t = k / n
            q = (1 - t) ** 2 * s + 2 * (1 - t) * t * p1 + t ** 2 * e   # quadratic Bezier
            out.append((q.x, q.y))
    out.append(prof[-1])
    return out


def lathe_mesh(name, prof, segs=96, fillet=0.0, phase=0.0):
    prof = fillet_profile([tuple(p) for p in prof], fillet)
    bm = bmesh.new()
    rings = []
    for (x, r) in prof:
        if r <= 1e-6:
            rings.append([bm.verts.new((x * MM, 0, 0))])
        else:
            ring = []
            for k in range(segs):
                a = phase + 2 * math.pi * k / segs
                ring.append(bm.verts.new((x * MM, r * MM * math.cos(a), r * MM * math.sin(a))))
            rings.append(ring)
    for i in range(len(rings) - 1):
        A, B = rings[i], rings[i + 1]
        if len(A) == 1 and len(B) == 1:
            continue
        for k in range(segs):
            if len(A) == 1:
                bm.faces.new((A[0], B[(k + 1) % segs], B[k]))
            elif len(B) == 1:
                bm.faces.new((A[k], A[(k + 1) % segs], B[0]))
            else:
                bm.faces.new((A[k], A[(k + 1) % segs], B[(k + 1) % segs], B[k]))
    # close open ends with n-gons
    for ring in (rings[0], rings[-1]):
        if len(ring) > 2:
            try:
                bm.faces.new(ring)
            except ValueError:
                pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return me


def spline_mesh(name, x0, x1, r_root, r_tip, teeth, chamfer=1.0, nose=0.0):
    """Straight involute-ish spline shaft along X (teeth as trapezoids), chamfered tip at x1."""
    bm = bmesh.new()
    n = teeth * 4
    def ring(x, scale):
        pts = []
        for k in range(n):
            a = 2 * math.pi * k / n
            r = (r_tip if (k % 4) in (1, 2) else r_root) * scale
            pts.append(bm.verts.new((x * MM, r * MM * math.cos(a), r * MM * math.sin(a))))
        return pts
    rs = [ring(x0, 1.0), ring(x1 - chamfer, 1.0), ring(x1, (r_root - chamfer * 0.6) / r_tip)]
    for A, B in zip(rs[:-1], rs[1:]):
        for k in range(n):
            bm.faces.new((A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]))
    if nose:
        # turned round nose past the teeth with a small centre recess (lathe centre), as on catalog stub shafts
        def circ(x, r):
            return [bm.verts.new((x * MM, r * MM * math.cos(2 * math.pi * k / n), r * MM * math.sin(2 * math.pi * k / n))) for k in range(n)]
        rr = r_root - chamfer * 0.6
        extra = [circ(x1 + 0.6, rr * 0.98), circ(x1 + nose * 0.6, rr * 0.9), circ(x1 + nose, rr * 0.62), circ(x1 + nose, rr * 0.34),
                 circ(x1 + nose - 2.5, rr * 0.22)]
        for A, B in zip([rs[-1]] + extra[:-1], extra):
            for k in range(n):
                bm.faces.new((A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]))
        rs.append(extra[-1])
    bm.faces.new(rs[0][::-1])
    bm.faces.new(rs[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return me


def ispline_mesh(name, x0, x1, r_out, r_root, r_tip, teeth):
    """Internal spline sleeve along X: smooth outside (r_out), teeth pointing inward (r_tip < r_root)."""
    bm = bmesh.new()
    n = teeth * 4

    def ring(x, inner):
        pts = []
        for k in range(n):
            a = 2 * math.pi * k / n
            r = ((r_tip if (k % 4) in (1, 2) else r_root) if inner else r_out)
            pts.append(bm.verts.new((x * MM, r * MM * math.cos(a), r * MM * math.sin(a))))
        return pts
    i0, i1, o0, o1 = ring(x0, True), ring(x1, True), ring(x0, False), ring(x1, False)
    for k in range(n):
        j = (k + 1) % n
        bm.faces.new((i0[k], i1[k], i1[j], i0[j]))          # toothed bore
        bm.faces.new((i0[k], i0[j], o0[j], o0[k]))          # end faces
        bm.faces.new((i1[k], o1[k], o1[j], i1[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return me


def hexnut_mesh(name, x0, length, across_flats, bore, chamfer=1.2):
    R = across_flats / 2 / math.cos(math.pi / 6)
    bm = bmesh.new()
    def ring(x, rr):
        return [bm.verts.new((x * MM, rr * MM * math.cos(math.pi / 6 + k * math.pi / 3),
                              rr * MM * math.sin(math.pi / 6 + k * math.pi / 3))) for k in range(6)]
    A = ring(x0, R * 0.9)
    B = ring(x0 + chamfer, R)
    C = ring(x0 + length - chamfer, R)
    D = ring(x0 + length, R * 0.9)
    for P, Q in ((A, B), (B, C), (C, D)):
        for k in range(6):
            bm.faces.new((P[k], P[(k + 1) % 6], Q[(k + 1) % 6], Q[k]))
    bm.faces.new(A[::-1])
    bm.faces.new(D)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return me


def patch_mesh(name, r, t, x0, x1, a0, a1, segs=10, uv=False):
    """Curved plate on a cylinder of radius r (axis X): balance weights, stickers."""
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new('UVMap') if uv else None
    rows = []
    for rr in (r, r + t):
        grid = []
        for i in range(segs + 1):
            a = math.radians(a0 + (a1 - a0) * i / segs)
            grid.append([bm.verts.new((x * MM, rr * MM * math.cos(a), rr * MM * math.sin(a))) for x in (x0, x1)])
        rows.append(grid)
    inner, outer = rows
    for i in range(segs):
        f = bm.faces.new((outer[i][0], outer[i + 1][0], outer[i + 1][1], outer[i][1]))
        if uv:
            us = [(i / segs, 0), ((i + 1) / segs, 0), ((i + 1) / segs, 1), (i / segs, 1)]
            for lp, u in zip(f.loops, us):
                lp[uvl].uv = (u[1], u[0])
        bm.faces.new((inner[i][1], inner[i + 1][1], inner[i + 1][0], inner[i][0]))
        bm.faces.new((inner[i][0], inner[i + 1][0], outer[i + 1][0], outer[i][0]))
        bm.faces.new((outer[i][1], outer[i + 1][1], inner[i + 1][1], inner[i][1]))
    bm.faces.new((inner[0][0], outer[0][0], outer[0][1], inner[0][1]))
    bm.faces.new((inner[-1][1], outer[-1][1], outer[-1][0], inner[-1][0]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return me


def ring_mesh(name, r_in, r_out, x0, x1, a0=0, a1=360, segs=64):
    prof = [(x0, r_in), (x0, r_out), (x1, r_out), (x1, r_in)]
    bm = bmesh.new()
    full = abs(a1 - a0) >= 359.9
    nseg = segs if full else max(4, int(segs * abs(a1 - a0) / 360))
    cnt = nseg if full else nseg + 1
    rings = []
    for (x, r) in prof:
        rings.append([bm.verts.new((x * MM, r * MM * math.cos(math.radians(a0 + (a1 - a0) * k / nseg)),
                                    r * MM * math.sin(math.radians(a0 + (a1 - a0) * k / nseg)))) for k in range(cnt)])
    for i in range(4):
        A, B = rings[i], rings[(i + 1) % 4]
        for k in range(nseg):
            k2 = (k + 1) % cnt
            bm.faces.new((A[k], A[k2], B[k2], B[k]))
    if not full:
        bm.faces.new([rings[i][0] for i in range(4)])
        bm.faces.new([rings[i][-1] for i in range(4)][::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return me


def place(obj, spec):
    if spec.get('mirror'):
        obj.scale = (-1, 1, 1)
    obj.rotation_mode = spec.get('order', 'XYZ')
    obj.rotation_euler = Euler([math.radians(a) for a in spec.get('rot', (0, 0, 0))], spec.get('order', 'XYZ'))
    obj.location = Vector(spec.get('loc', (0, 0, 0))) * MM
    bpy.context.view_layer.update()
    me = obj.data
    mw = obj.matrix_basis.copy()
    me.transform(mw)
    if mw.determinant() < 0:
        me.flip_normals()
    obj.matrix_basis = Matrix.Identity(4)
    mxa = spec.get('mirror_x_at')
    if mxa is not None:
        me.transform(Matrix.Translation((mxa * MM, 0, 0)) @ Matrix.Scale(-1, 4, Vector((1, 0, 0))) @ Matrix.Translation((-mxa * MM, 0, 0)))
        me.flip_normals()
    ps = spec.get('post')
    if ps:
        o = Vector(ps['origin']) * MM
        me.transform(Matrix.Translation(o) @ Matrix.Rotation(math.radians(ps['angle']), 4, Vector(ps['axis'])) @ Matrix.Translation(-o))


def smooth(obj, angle=35):
    me = obj.data
    me.shade_smooth()
    try:
        me.set_sharp_from_angle(angle=math.radians(angle))
    except Exception:
        pass


def import_ply(path, name):
    bpy.ops.wm.ply_import(filepath=path)
    obj = bpy.context.selected_objects[0]
    obj.name = name
    obj.data.transform(Matrix.Scale(MM, 4))
    return obj


# ------------------------------------------------------------------------------------------------ build
def build_objects(M):
    coll = bpy.data.collections.new('Driveshaft')
    bpy.context.scene.collection.children.link(coll)
    ply_cache = PLY_CACHE
    objs = []
    dscale = SCENE.get('decimate_scale', 1.0)
    for i, spec in enumerate(SCENE['objects']):
        t = spec['type']
        nm = spec.get('name', f'{t}_{i}')
        if t == 'ply':
            key = (spec['file'], dscale)
            if key not in ply_cache:
                if len(ply_cache) > 90:          # keep memory bounded in long farm sessions
                    for k in list(ply_cache)[:30]:
                        me_old = ply_cache.pop(k)
                        me_old.use_fake_user = False
                        if me_old.users == 0:
                            bpy.data.meshes.remove(me_old)
                src = import_ply(spec['file'], nm + '_src')
                dec = spec.get('decimate', 0.35) * dscale
                if dec < 1.0:
                    md = src.modifiers.new('dec', 'DECIMATE')
                    md.ratio = dec
                    bpy.context.view_layer.objects.active = src
                    bpy.ops.object.modifier_apply(modifier='dec')
                bpy.context.scene.collection.objects.unlink(src) if src.name in bpy.context.scene.collection.objects else None
                for c in src.users_collection:
                    c.objects.unlink(src)
                ply_cache[key] = src.data
                src.data.use_fake_user = True
                bpy.data.objects.remove(src)
            me = ply_cache[key].copy()
            obj = bpy.data.objects.new(nm, me)
            link(obj, coll)
            place(obj, spec)
            smooth(obj, spec.get('smooth', 60))
        elif t == 'lathe':
            me = lathe_mesh(nm, spec['profile'], spec.get('segs', 96), spec.get('fillet', 0.6), spec.get('phase', 0.0))
            obj = link(bpy.data.objects.new(nm, me), coll)
            place(obj, spec)
            smooth(obj, spec.get('smooth', 32))
        elif t == 'spline':
            me = spline_mesh(nm, spec['x0'], spec['x1'], spec['r_root'], spec['r_tip'], spec['teeth'], spec.get('chamfer', 1.0), spec.get('nose', 0.0))
            obj = link(bpy.data.objects.new(nm, me), coll)
            place(obj, spec)
            smooth(obj, 25)
        elif t == 'ispline':
            me = ispline_mesh(nm, spec['x0'], spec['x1'], spec['r_out'], spec['r_root'], spec['r_tip'], spec['teeth'])
            obj = link(bpy.data.objects.new(nm, me), coll)
            place(obj, spec)
            smooth(obj, 25)
        elif t == 'hexnut':
            me = hexnut_mesh(nm, spec['x0'], spec['length'], spec['af'], spec.get('bore', 0))
            obj = link(bpy.data.objects.new(nm, me), coll)
            place(obj, spec)
            smooth(obj, 25)
        elif t == 'ring':
            me = ring_mesh(nm, spec['r_in'], spec['r_out'], spec['x0'], spec['x1'], spec.get('a0', 0), spec.get('a1', 360), spec.get('segs', 64))
            obj = link(bpy.data.objects.new(nm, me), coll)
            place(obj, spec)
            smooth(obj, 30)
        elif t in ('patch', 'sticker'):
            me = patch_mesh(nm, spec['r'], spec['t'], spec['x0'], spec['x1'], spec['a0'], spec['a1'], spec.get('segs', 10), uv=(t == 'sticker'))
            obj = link(bpy.data.objects.new(nm, me), coll)
            place(obj, spec)
            smooth(obj, 50)
            if t == 'sticker':
                key = 'sticker_' + os.path.basename(spec['image'])
                if key not in M:
                    M[key] = sticker_material(key, spec['image'])
                spec['mat'] = key
        else:
            continue
        mat = M[spec.get('mat', 'forged')]
        obj.data.materials.clear()
        obj.data.materials.append(mat)
        obj['mat'] = spec.get('mat', 'forged')
        fm = spec.get('face_mat')
        if fm:          # machined mating face of a painted forging: flat polygons facing along the shaft at x = fm['x']
            obj.data.materials.append(M[fm.get('mat', 'machined_face')])
            fx, fd, tol = fm['x'] * MM, fm['dir'], fm.get('tol', 3.0) * MM
            for pl in obj.data.polygons:
                if abs(pl.normal.x) > 0.92 and abs(pl.center.x - fx) < tol:
                    pl.material_index = 1
                    pl.use_smooth = False
        objs.append(obj)
    return coll, objs


def bbox_world(objs):
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for o in objs:
        for v in o.bound_box:
            w = o.matrix_world @ Vector(v)
            lo = Vector(map(min, lo, w))
            hi = Vector(map(max, hi, w))
    return lo, hi


# ------------------------------------------------------------------------------------------------ studio
def emitter(name, size, loc, rot, strength, coll, camera_visible=False):
    bpy.ops.mesh.primitive_plane_add(size=1)
    o = bpy.context.active_object
    o.name = name
    o.scale = (size[0], size[1], 1)
    o.location = loc
    o.rotation_euler = rot
    m = bpy.data.materials.new(name + '_m')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    e = nt.nodes.new('ShaderNodeEmission')
    e.inputs['Strength'].default_value = strength
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(e.outputs[0], out.inputs[0])
    o.data.materials.append(m)
    o.visible_camera = camera_visible
    o.visible_shadow = False
    for c in o.users_collection:
        c.objects.unlink(o)
    coll.objects.link(o)
    return o


def look_at(obj, target):
    d = Vector(target) - obj.location
    obj.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


def area(name, size, loc, target, power, coll, color=(1, 1, 1), spread=180):
    ld = bpy.data.lights.new(name, 'AREA')
    ld.shape = 'RECTANGLE'
    ld.size, ld.size_y = size
    ld.energy = power
    ld.color = color
    ld.spread = math.radians(spread)
    o = bpy.data.objects.new(name, ld)
    coll.objects.link(o)
    o.location = loc
    look_at(o, target)
    return o


def studio(lo, hi):
    sc = bpy.context.scene
    coll = bpy.data.collections.new('Studio')
    sc.collection.children.link(coll)
    L = (hi.x - lo.x)
    cx = (lo.x + hi.x) / 2
    # world: soft neutral studio with a brighter ceiling (what the metal reflects)
    w = bpy.data.worlds.new('studio')
    sc.world = w
    w.use_nodes = True
    nt = w.node_tree
    bg = nt.nodes['Background']
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.10, 0.10, 0.11, 1)
    ramp.color_ramp.elements[1].position = 1.0
    ramp.color_ramp.elements[1].color = (0.95, 0.95, 0.97, 1)
    e = ramp.color_ramp.elements.new(0.52)
    e.color = (0.42, 0.42, 0.44, 1)
    nt.links.new(sep.outputs['Z'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = SCENE.get('world', 0.55)
    # floor = shadow catcher under the lowest point
    zf = lo.z - 0.004
    bpy.ops.mesh.primitive_plane_add(size=max(12, L * 6), location=(cx, 0, zf))
    fl = bpy.context.active_object
    fl.name = 'floor'
    fl.is_shadow_catcher = True
    fl.data.materials.append(bpy.data.materials['floor'])
    for c in fl.users_collection:
        c.objects.unlink(fl)
    coll.objects.link(fl)
    top = hi.z
    k = SCENE.get('light', 1.0)
    # big overhead softbox along the shaft: the long highlight on the tube
    area('soft_top', (L * 1.15 + 0.6, 0.55), (cx, -0.25, top + 1.05), (cx, 0, top), 900 * k * (L + 0.6), coll)
    # key from front-left, fill front-right, two rims behind
    area('key', (1.4, 1.0), (cx - L * 0.35, -1.9, top + 0.9), (cx, 0, 0), 520 * k * (1 + L * 0.3), coll)
    area('fill', (1.6, 1.2), (cx + L * 0.45, -2.2, top + 0.25), (cx, 0, 0), 160 * k * (1 + L * 0.3), coll)
    area('rim_l', (L * 0.6 + 0.3, 0.18), (cx - L * 0.15, 1.3, top + 0.55), (cx, 0, 0), 520 * k * (1 + L * 0.3), coll)
    area('rim_r', (0.22, 0.9), (hi.x + 0.9, 0.6, top + 0.4), (cx + L * 0.3, 0, 0), 240 * k, coll)
    area('rim_lft', (0.22, 0.9), (lo.x - 0.9, 0.6, top + 0.4), (cx - L * 0.3, 0, 0), 240 * k, coll)
    # reflection cards (only seen in reflections): long strips give the classic studio streaks on metal
    emitter('card_front', (L * 1.2 + 0.6, 0.12), (cx, -1.2, top + 0.35), (math.radians(70), 0, 0), 3.2 * k, coll)
    emitter('card_back', (L * 1.2 + 0.6, 0.10), (cx, 1.1, top + 0.6), (math.radians(-60), 0, 0), 2.0 * k, coll)
    return coll


# ------------------------------------------------------------------------------------------------ cameras
def frame_camera(cam, pts, target, az, el, roll, lens, aspect, margin, ortho=False):
    sc = bpy.context.scene
    cd = cam.data
    cd.lens = lens
    cd.sensor_fit = 'HORIZONTAL' if aspect >= 1 else 'VERTICAL'
    cd.sensor_width = 36
    cd.sensor_height = 36
    if ortho:
        cd.type = 'ORTHO'
    target = Vector(target)
    dirv = Vector((math.cos(el) * math.sin(az), -math.cos(el) * math.cos(az), math.sin(el)))
    dist = 3.0
    for _ in range(12):
        cam.location = target + dirv * dist
        q = (-dirv).to_track_quat('-Z', 'Y')
        cam.rotation_euler = q.to_euler()
        cam.rotation_euler.rotate_axis('Z', roll)
        bpy.context.view_layer.update()
        if ortho:
            cd.ortho_scale = 1.0
            bpy.context.view_layer.update()
        ndc = [world_to_camera_view(sc, cam, p) for p in pts]
        xs = [v.x for v in ndc]
        ys = [v.y for v in ndc]
        cxn, cyn = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
        ext = max((max(xs) - min(xs)) / (1 - 2 * margin), (max(ys) - min(ys)) / (1 - 2 * margin))
        # recentre: move the target in camera space
        right = cam.matrix_world.to_3x3() @ Vector((1, 0, 0))
        up = cam.matrix_world.to_3x3() @ Vector((0, 1, 0))
        if ortho:
            span = cd.ortho_scale
            target = target + right * (cxn - 0.5) * span * (1 if aspect >= 1 else aspect) + up * (cyn - 0.5) * span * (1 / aspect if aspect >= 1 else 1)
            cd.ortho_scale = span * ext
        else:
            fov_w = 2 * dist * 36 / (2 * lens)
            target = target + right * (cxn - 0.5) * fov_w * (1 if aspect >= 1 else aspect) + up * (cyn - 0.5) * fov_w * (1 / aspect if aspect >= 1 else 1)
            dist *= ext
    cam.location = target + dirv * dist
    bpy.context.view_layer.update()


def axis_roll(cam, p0, p1, want_deg):
    """Extra camera roll (radians) that puts the screen direction p0->p1 at want_deg (counter-clockwise from +x)."""
    sc = bpy.context.scene
    a, b = world_to_camera_view(sc, cam, p0), world_to_camera_view(sc, cam, p1)
    ar = sc.render.resolution_x / sc.render.resolution_y
    cur = math.degrees(math.atan2((b.y - a.y), (b.x - a.x) * ar))
    return math.radians(cur - want_deg)


def render_views(objs):
    sc = bpy.context.scene
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    allpts = []
    for o in objs:
        allpts += [o.matrix_world @ Vector(v) for v in o.bound_box]
    for v in SCENE['views']:
        if ONLY and v['name'] not in ONLY:
            continue
        w, h = v['size']
        sc.render.resolution_x, sc.render.resolution_y = w, h
        sc.render.resolution_percentage = SCENE.get('res_pct', 100)
        if 'box' in v:
            lo, hi = Vector(v['box'][0]) * MM, Vector(v['box'][1]) * MM
            pts = [Vector((x, y, z)) for x in (lo.x, hi.x) for y in (lo.y, hi.y) for z in (lo.z, hi.z)]
        else:
            pts = allpts
        tgt = sum(pts, Vector()) / len(pts)
        roll = math.radians(v.get('roll', 0))
        args = (math.radians(v.get('az', 0)), math.radians(v.get('el', 15)))
        frame_camera(cam, pts, tgt, *args, roll, v.get('lens', 85), w / h, v.get('margin', 0.06), v.get('ortho', False))
        if 'axis_angle' in v:
            lo, hi = bbox_world(objs)
            p0, p1 = Vector((lo.x, 0, 0)), Vector((hi.x, 0, 0))
            for _ in range(3):
                roll += axis_roll(cam, p0, p1, v['axis_angle'])
                frame_camera(cam, pts, tgt, *args, roll, v.get('lens', 85), w / h, v.get('margin', 0.06), v.get('ortho', False))
        cam.data.dof.use_dof = bool(v.get('dof'))
        if v.get('dof'):
            cam.data.dof.focus_distance = (cam.location - Vector(tgt)).length
            cam.data.dof.aperture_fstop = v['dof']
        ndc = [world_to_camera_view(sc, cam, p) for p in pts]
        print('FRAME', v['name'], round(min(q.x for q in ndc), 3), round(max(q.x for q in ndc), 3), round(min(q.y for q in ndc), 3), round(max(q.y for q in ndc), 3), flush=True)
        sc.cycles.samples = v.get('samples', SCENE.get('samples', 192))
        sc.render.filepath = os.path.join(OUT, v['name'] + '.png')
        bpy.ops.render.render(write_still=True)
        print('RENDERED', sc.render.filepath, flush=True)


def export_glb(objs):
    # decimate the heavy forged meshes for the web viewer, then export
    for o in objs:
        n = len(o.data.polygons)
        if n > 9000:
            md = o.modifiers.new('web', 'DECIMATE')
            md.ratio = max(0.04, 9000 / n)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    path = os.path.join(OUT, 'model.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True,
                              export_yup=True, export_materials='EXPORT', export_normals=True,
                              export_texcoords=True, export_cameras=False, export_lights=False)
    # keep the light meshes for the editable studio file (renders are already done)
    for o in objs:
        if 'web' in o.modifiers:
            if o.data.users > 1:
                o.data = o.data.copy()
            try:
                bpy.context.view_layer.objects.active = o
                bpy.ops.object.modifier_apply(modifier='web')
            except RuntimeError as e:
                print('keep modifier on', o.name, e)
    print('GLB', path, os.path.getsize(path), flush=True)


def main():
    reset()
    M = build_materials(SCENE.get('style', {}))
    coll, objs = build_objects(M)
    lo, hi = bbox_world(objs)
    studio(lo, hi)
    if SCENE.get('render', True):
        render_views(objs)
    if SCENE.get('glb', True) and not ONLY:
        export_glb(objs)
    if SCENE.get('blend', True) and not ONLY:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'studio.blend'), compress=True)


if __name__ == '__main__' and argv:
    set_scene(argv[0], argv[1] if len(argv) > 1 else None)
    main()
