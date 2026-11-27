"""Procedural BMW G8x xDrive two-piece rear propshaft, modelled after Cardanic's 1000HP+ builds
(Instagram reference: satin black swaged tubes with white arrow decals, black billet carrier bearing with
ribbed seal and blue O-rings, forged centre U-joint directly behind the carrier, rear CV joint with boot,
6-arm flex disc (guibo) at the front).

Axis: +Y runs front -> rear. Units: metres. Call build(collection, y0, yc, y1, z_of_y, textures) from scene_build.
"""
import math
import bmesh
import bpy
from mathutils import Matrix, Vector

SEG = 96


# ------------------------------------------------------------------ materials

def _principled(name, color, metallic=0.0, rough=0.5, coat=0.0, coat_rough=0.2, bump=0.0, bump_scale=600.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Metallic'].default_value = metallic
    p.inputs['Roughness'].default_value = rough
    p.inputs['Coat Weight'].default_value = coat
    p.inputs['Coat Roughness'].default_value = coat_rough
    if bump:
        n = nt.nodes.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = bump_scale
        n.inputs['Detail'].default_value = 4
        b = nt.nodes.new('ShaderNodeBump')
        b.inputs['Strength'].default_value = bump
        b.inputs['Distance'].default_value = 0.0004
        nt.links.new(n.outputs['Fac'], b.inputs['Height'])
        nt.links.new(b.outputs['Normal'], p.inputs['Normal'])
    return m


def materials():
    return {
        'powder': _principled('cdn_powder_black', (0.018, 0.018, 0.02), metallic=0.0, rough=0.4, coat=0.25, coat_rough=0.28, bump=0.035, bump_scale=900),
        'anod': _principled('cdn_anodised_black', (0.022, 0.022, 0.024), metallic=0.85, rough=0.27),
        'forged': _principled('cdn_forged_black', (0.03, 0.03, 0.032), metallic=0.55, rough=0.52, bump=0.12, bump_scale=220),
        'zinc': _principled('cdn_zinc', (0.72, 0.72, 0.69), metallic=1.0, rough=0.3),
        'steel': _principled('cdn_steel_bright', (0.62, 0.62, 0.6), metallic=1.0, rough=0.2),
        'rubber': _principled('cdn_rubber', (0.012, 0.012, 0.013), rough=0.62, coat=0.1, coat_rough=0.5),
        'blue': _principled('cdn_oring_blue', (0.015, 0.09, 0.55), rough=0.38),
        'weld': _principled('cdn_weld', (0.025, 0.025, 0.026), metallic=0.3, rough=0.55, bump=0.25, bump_scale=140),
    }


def decal_material(name, image_path, aspect, radius, length, base):
    """Sticker wrapped on a sleeve: image x runs along the tube (front->rear), image y around the tube, facing -X."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nodes, links = nt.nodes, nt.links
    lp = nodes['Principled BSDF']
    lp.inputs['Roughness'].default_value = 0.38
    lp.inputs['Coat Weight'].default_value = 0.3
    lp.inputs['Coat Roughness'].default_value = 0.15
    tc = nodes.new('ShaderNodeTexCoord')
    sep = nodes.new('ShaderNodeSeparateXYZ')
    links.new(tc.outputs['Generated'], sep.inputs[0])

    def mnode(op, a, b, c=None):
        n = nodes.new('ShaderNodeMath')
        n.operation = op
        for i, v in enumerate((a, b, c)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                links.new(v, n.inputs[i])
        return n.outputs[0]

    lx = mnode('SUBTRACT', 0.5, sep.outputs['X'])
    ly = mnode('SUBTRACT', 0.5, sep.outputs['Y'])
    ang = mnode('ARCTAN2', ly, lx)
    u = mnode('MULTIPLY_ADD', ang, 1 / math.tau, 0.5)
    span = (length / aspect) / (math.tau * radius)
    iy = mnode('DIVIDE', mnode('SUBTRACT', 0.5 + span / 2, u), span)
    comb = nodes.new('ShaderNodeCombineXYZ')
    links.new(sep.outputs['Z'], comb.inputs['X'])
    links.new(iy, comb.inputs['Y'])
    img = nodes.new('ShaderNodeTexImage')
    img.image = bpy.data.images.load(image_path, check_existing=True)
    img.extension = 'CLIP'
    links.new(comb.outputs[0], img.inputs['Vector'])
    links.new(img.outputs['Color'], lp.inputs['Base Color'])
    tube = nodes.new('ShaderNodeGroup') if False else None
    base_p = nodes.new('ShaderNodeBsdfPrincipled')
    bp = base.node_tree.nodes['Principled BSDF']
    for k in ('Base Color', 'Metallic', 'Roughness', 'Coat Weight', 'Coat Roughness'):
        base_p.inputs[k].default_value = bp.inputs[k].default_value
    mix = nodes.new('ShaderNodeMixShader')
    links.new(img.outputs['Alpha'], mix.inputs['Fac'])
    links.new(base_p.outputs[0], mix.inputs[1])
    links.new(lp.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], nodes['Material Output'].inputs['Surface'])
    return m


# ------------------------------------------------------------------ geometry helpers

class Builder:
    def __init__(self, coll, z_of_y):
        self.coll = coll
        self.z = z_of_y
        self.objects = []

    def _link(self, name, mesh, mat, sharp=35):
        obj = bpy.data.objects.new(name, mesh)
        self.coll.objects.link(obj)
        mesh.materials.append(mat)
        for p in mesh.polygons:
            p.use_smooth = True
        if hasattr(mesh, 'set_sharp_from_angle'):
            mesh.set_sharp_from_angle(angle=math.radians(sharp))
        self.objects.append(obj)
        return obj

    def axis_frame(self, y):
        """Matrix placing local Z along the shaft line at station y (shaft lies along +Y with slight pitch)."""
        p0 = Vector((0, y, self.z(y)))
        p1 = Vector((0, y + 0.01, self.z(y + 0.01)))
        q = Vector((0, 0, 1)).rotation_difference((p1 - p0).normalized())
        return Matrix.Translation(p0) @ q.to_matrix().to_4x4()

    def lathe(self, name, profile, mat, y_ref, seg=SEG, sharp=35, close=True):
        """profile: list of (r, s) with s measured along the shaft from station y_ref (metres)."""
        bm = bmesh.new()
        rings = []
        for r, s in profile:
            ring = []
            for i in range(seg):
                a = i * math.tau / seg
                ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), s)))
            rings.append(ring)
        for a, b in zip(rings, rings[1:]):
            for i in range(seg):
                bm.faces.new((a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i]))
        if close:
            for ring, flip in ((rings[0], True), (rings[-1], False)):
                if ring[0].co.xy.length > 1e-6:
                    f = bm.faces.new(list(reversed(ring)) if flip else ring)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        obj = self._link(name, me, mat, sharp)
        obj.matrix_world = self.axis_frame(y_ref)
        return obj

    def extrude(self, name, outline, thickness, mat, matrix, bevel=0.0):
        """Extrude a closed 2D outline (list of (x, y)) along local Z, centred on z=0."""
        bm = bmesh.new()
        bot = [bm.verts.new((x, y, -thickness / 2)) for x, y in outline]
        top = [bm.verts.new((x, y, thickness / 2)) for x, y in outline]
        n = len(outline)
        bm.faces.new(list(reversed(bot)))
        bm.faces.new(top)
        for i in range(n):
            bm.faces.new((bot[i], bot[(i + 1) % n], top[(i + 1) % n], top[i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        obj = self._link(name, me, mat, sharp=40)
        obj.matrix_world = matrix
        if bevel:
            m = obj.modifiers.new('bevel', 'BEVEL')
            m.width = bevel
            m.segments = 4
            m.limit_method = 'ANGLE'
            m.angle_limit = math.radians(50)
            m.harden_normals = True
        return obj

    def prim(self, name, kind, mat, matrix, bevel=0.0, **kw):
        bm = bmesh.new()
        if kind == 'cyl':
            bmesh.ops.create_cone(bm, cap_ends=True, segments=kw.get('seg', 48), radius1=kw['r'], radius2=kw.get('r2', kw['r']), depth=kw['d'])
        elif kind == 'box':
            bmesh.ops.create_cube(bm, size=1.0)
            bmesh.ops.scale(bm, vec=kw['size'], verts=bm.verts)
        elif kind == 'torus':
            R, rr, sm, sn = kw['R'], kw['rr'], kw.get('sm', 64), kw.get('sn', 16)
            verts = []
            for i in range(sm):
                a = i * math.tau / sm
                ring = []
                for j in range(sn):
                    b = j * math.tau / sn
                    ring.append(bm.verts.new(((R + rr * math.cos(b)) * math.cos(a), (R + rr * math.cos(b)) * math.sin(a), rr * math.sin(b))))
                verts.append(ring)
            for i in range(sm):
                for j in range(sn):
                    bm.faces.new((verts[i][j], verts[(i + 1) % sm][j], verts[(i + 1) % sm][(j + 1) % sn], verts[i][(j + 1) % sn]))
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        obj = self._link(name, me, mat)
        obj.matrix_world = matrix
        if bevel:
            m = obj.modifiers.new('bevel', 'BEVEL')
            m.width = bevel
            m.segments = 3
            m.limit_method = 'ANGLE'
            m.harden_normals = True
        return obj


def local(frame, x=0.0, y=0.0, s=0.0, rot=None):
    """Frame-relative transform: x,y radial offsets, s along the shaft; rot = Matrix (3x3) in shaft frame."""
    m = frame @ Matrix.Translation((x, y, s))
    if rot is not None:
        m = m @ rot.to_4x4()
    return m


ROT_X90 = Matrix.Rotation(math.radians(90), 3, 'X')
ROT_Y90 = Matrix.Rotation(math.radians(90), 3, 'Y')


# ------------------------------------------------------------------ assemblies

def u_joint(b, M, y_hub_front, y_cross, y_hub_rear, ears_front_axis='X'):
    """Forged U-joint: front yoke ears on one axis, rear yoke rotated 90 degrees, cross with 4 bearing caps."""
    F = b.axis_frame(y_cross)
    hub_r = 0.026
    # hubs (lathe turned, forged black)
    s0 = y_hub_front - y_cross
    s1 = y_hub_rear - y_cross
    b.lathe('uj_hub_front', [(0.0, s0), (0.022, s0), (0.026, s0 + 0.004), (0.026, -0.024), (0.03, -0.02), (0.0, -0.02)], M['forged'], y_cross)
    b.lathe('uj_hub_rear', [(0.0, 0.02), (0.03, 0.02), (0.026, 0.024), (0.026, s1 - 0.004), (0.022, s1), (0.0, s1)], M['forged'], y_cross)
    ear_off = 0.031
    for axis, side_s in ((ears_front_axis, -1), ('Z' if ears_front_axis == 'X' else 'X', 1)):
        for sign in (-1, 1):
            if axis == 'X':
                rot = ROT_Y90
                ox, oy = sign * ear_off, 0.0
                ear_size = (0.012, 0.03, 0.03)
            else:
                rot = ROT_X90
                ox, oy = 0.0, sign * ear_off
                ear_size = (0.03, 0.012, 0.03)
            # ear web from hub toward the cap boss
            b.prim(f'uj_ear_{axis}{sign}', 'box', M['forged'], local(F, ox, oy, side_s * 0.012), bevel=0.003, size=ear_size)
            # cap boss (round end of the ear)
            b.prim(f'uj_boss_{axis}{sign}', 'cyl', M['forged'], local(F, ox, oy, 0.0, rot), bevel=0.0015, r=0.015, d=0.012, seg=40)
            # bearing cap + circlip
            cx, cy = (sign * (ear_off + 0.0075), 0.0) if axis == 'X' else (0.0, sign * (ear_off + 0.0075))
            b.prim(f'uj_cap_{axis}{sign}', 'cyl', M['steel'], local(F, cx, cy, 0.0, rot), bevel=0.0008, r=0.0105, d=0.004, seg=40)
            b.prim(f'uj_clip_{axis}{sign}', 'torus', M['zinc'], local(F, cx * 1.02, cy * 1.02, 0.0, rot), R=0.0115, rr=0.0012, sm=48, sn=8)
    # cross centre
    b.prim('uj_cross_x', 'cyl', M['steel'], local(F, 0, 0, 0, ROT_Y90), r=0.008, d=0.056, seg=24)
    b.prim('uj_cross_z', 'cyl', M['steel'], local(F, 0, 0, 0, ROT_X90), r=0.008, d=0.056, seg=24)


def polar_outline(r_of_theta, n=180):
    return [(r_of_theta(t) * math.cos(t), r_of_theta(t) * math.sin(t)) for t in (i * math.tau / n for i in range(n))]


def flex_disc(b, M, y):
    """Moulded 6-lobe rubber guibo with steel inserts; 3 bolts from the front, 3 from the rear; 3-arm spider flange behind."""
    F = b.axis_frame(y)
    lobe = lambda t: 0.061 + 0.017 * (0.5 + 0.5 * math.cos(6 * (t - math.radians(30)))) ** 2
    b.extrude('flexdisc', polar_outline(lobe, 240), 0.032, M['rubber'], local(F), bevel=0.006)
    b.prim('fd_centre_sleeve', 'cyl', M['zinc'], local(F), r=0.019, d=0.036, seg=48)
    b.prim('fd_centre_hole', 'cyl', M['rubber'], local(F, s=-0.0005), r=0.011, d=0.038, seg=48)
    b.prim('fd_centre_seal', 'torus', M['rubber'], local(F, s=-0.018), R=0.016, rr=0.0025)
    for i in range(6):
        a = math.radians(30 + i * 60)
        x, yy = 0.064 * math.cos(a), 0.064 * math.sin(a)
        b.prim(f'fd_insert{i}', 'cyl', M['zinc'], local(F, x, yy, 0), r=0.0115, d=0.0335, seg=32)
        if i % 2 == 0:
            b.prim(f'fd_bolthead{i}', 'cyl', M['zinc'], local(F, x, yy, -0.0225), bevel=0.0008, r=0.0105, d=0.009, seg=6)
            b.prim(f'fd_washer{i}', 'cyl', M['zinc'], local(F, x, yy, -0.0175), r=0.0135, d=0.0015, seg=32)
        else:
            b.prim(f'fd_hole{i}', 'cyl', M['rubber'], local(F, x, yy, -0.0006), r=0.0072, d=0.0345, seg=24)
            b.prim(f'fd_nut{i}', 'cyl', M['zinc'], local(F, x, yy, 0.0215), bevel=0.0008, r=0.0105, d=0.008, seg=6)
    arm = lambda t: 0.034 + 0.04 * max(0.0, math.cos(3 * (t - math.radians(90)))) ** 6
    b.extrude('fd_spider', polar_outline(arm, 240), 0.011, M['forged'], local(F, s=0.0235), bevel=0.003)
    b.lathe('fd_hub', [(0.0, 0.028), (0.032, 0.028), (0.032, 0.036), (0.027, 0.046), (0.0, 0.046)], M['forged'], y)


def carrier_bearing(b, M, yc):
    """Black anodised carrier drum in a zinc-plated stamped bracket: band over the drum, top plate with two bent ears.
    Shaft frame: local -Y is world up (towards the tunnel)."""
    F = b.axis_frame(yc)
    b.lathe('cb_drum', [(0.0, -0.022), (0.041, -0.022), (0.046, -0.017), (0.0465, 0.017), (0.041, 0.022), (0.0, 0.022)], M['anod'], yc, sharp=30)
    for k, s in enumerate((-0.0225, 0.0225)):
        b.prim(f'cb_lip{k}', 'torus', M['rubber'], local(F, s=s), R=0.028, rr=0.0028)
        b.prim(f'cb_groove{k}', 'torus', M['steel'], local(F, s=s * 0.995), R=0.037, rr=0.0006, sm=96, sn=6)
    b.lathe('cb_band', [(0.0468, -0.013), (0.0498, -0.013), (0.0498, 0.013), (0.0468, 0.013)], M['zinc'], yc, seg=96, close=False)
    b.prim('cb_plate', 'box', M['zinc'], local(F, 0.0, -0.0545, 0.0), bevel=0.001, size=(0.11, 0.0035, 0.03))
    for sx in (-1, 1):
        tilt = Matrix.Rotation(math.radians(-sx * 28), 3, 'Z')
        b.prim(f'cb_ear{sx}', 'box', M['zinc'], local(F, sx * 0.075, -0.06, 0.0, tilt), bevel=0.001, size=(0.045, 0.0035, 0.03))
        b.prim(f'cb_web{sx}', 'box', M['zinc'], local(F, sx * 0.032, -0.047, 0.0), bevel=0.001, size=(0.004, 0.018, 0.026))
        b.prim(f'cb_slot{sx}', 'box', M['rubber'], local(F, sx * 0.082, -0.0635, 0.0, tilt), size=(0.016, 0.0045, 0.009))


def cv_joint(b, M, y_boot0, y_cv, y_flange):
    F = b.axis_frame(y_cv)
    s0 = y_boot0 - y_cv
    prof = [(0.0, s0), (0.03, s0)]
    n = 6
    for k in range(n):
        t = (k + 0.5) / n
        s = s0 + (0.0 - s0) * t
        r = 0.032 + 0.016 * t
        prof += [(r, s - 0.002), (r + 0.006, s), (r, s + 0.002)]
    prof += [(0.05, -0.004), (0.0, -0.004)]
    b.lathe('cv_boot', prof, M['rubber'], y_cv, sharp=70)
    b.lathe('cv_housing', [(0.0, -0.004), (0.052, -0.004), (0.058, 0.002), (0.058, 0.04), (0.054, 0.045), (0.0, 0.045)], M['anod'], y_cv, sharp=30)
    for i in range(6):
        a = math.radians(i * 60)
        b.prim(f'cv_bolt{i}', 'cyl', M['zinc'], local(F, 0.046 * math.cos(a), 0.046 * math.sin(a), 0.05), bevel=0.0006, r=0.0065, d=0.007, seg=6)
    sf = y_flange - y_cv
    b.lathe('diff_flange', [(0.0, sf), (0.062, sf), (0.062, sf + 0.012), (0.035, sf + 0.016), (0.035, sf + 0.05), (0.0, sf + 0.05)], M['zinc'], y_cv)


def tube_profile(s0, s1, r_neck_front, r_tube, r_neck_rear, swage=0.05, bead=0.0018):
    """Revolved tube with swaged ends and weld beads (s along the shaft)."""
    return [
        (0.0, s0), (r_neck_front - 0.003, s0), (r_neck_front, s0 + 0.004), (r_neck_front, s0 + 0.018),
        (r_neck_front + bead, s0 + 0.021), (r_neck_front, s0 + 0.024),
        (r_tube, s0 + 0.024 + swage), (r_tube, s1 - 0.024 - swage),
        (r_neck_rear, s1 - 0.024), (r_neck_rear + bead, s1 - 0.021), (r_neck_rear, s1 - 0.018),
        (r_neck_rear, s1 - 0.004), (r_neck_rear - 0.003, s1), (0.0, s1),
    ]


def slip_boot(b, M, y_a, y_b):
    """Ribbed rubber boot over the slip spline, Cardanic-style blue O-rings at both ends."""
    F = b.axis_frame(y_a)
    L = y_b - y_a
    prof = [(0.0, 0.0), (0.027, 0.0), (0.029, 0.004)]
    n = 7
    for k in range(n):
        s = 0.008 + k * (L - 0.016) / n
        h = (L - 0.016) / n
        prof += [(0.031, s), (0.0355, s + h * 0.5), (0.031, s + h)]
    prof += [(0.029, L - 0.004), (0.027, L), (0.0, L)]
    b.lathe('slip_boot', prof, M['rubber'], y_a, sharp=70)
    for k, s in enumerate((0.003, L - 0.003)):
        b.prim(f'boot_oring{k}', 'torus', M['blue'], local(F, s=s), R=0.0285, rr=0.0022)


def rear_flange_joint(b, M, y_cross, y_flange):
    """Rear U-joint with a 4-arm flange yoke bolted to the diff (as on the reference shaft)."""
    F = b.axis_frame(y_cross)
    b.lathe('rj_hub', [(0.0, -0.045), (0.024, -0.045), (0.027, -0.04), (0.027, -0.022), (0.031, -0.018), (0.0, -0.018)], M['forged'], y_cross)
    ear_off = 0.031
    for axis in ('X', 'Z'):
        for sign in (-1, 1):
            rot = ROT_Y90 if axis == 'X' else ROT_X90
            ox, oy = (sign * ear_off, 0.0) if axis == 'X' else (0.0, sign * ear_off)
            sz = (0.012, 0.03, 0.03) if axis == 'X' else (0.03, 0.012, 0.03)
            side = -0.012 if axis == 'X' else 0.012
            b.prim(f'rj_ear_{axis}{sign}', 'box', M['forged'], local(F, ox, oy, side), bevel=0.003, size=sz)
            b.prim(f'rj_boss_{axis}{sign}', 'cyl', M['forged'], local(F, ox, oy, 0.0, rot), bevel=0.0015, r=0.015, d=0.012, seg=40)
            cx, cy = (sign * (ear_off + 0.0075), 0.0) if axis == 'X' else (0.0, sign * (ear_off + 0.0075))
            b.prim(f'rj_cap_{axis}{sign}', 'cyl', M['steel'], local(F, cx, cy, 0.0, rot), bevel=0.0008, r=0.0105, d=0.004, seg=40)
    b.prim('rj_cross_x', 'cyl', M['steel'], local(F, 0, 0, 0, ROT_Y90), r=0.008, d=0.056, seg=24)
    b.prim('rj_cross_z', 'cyl', M['steel'], local(F, 0, 0, 0, ROT_X90), r=0.008, d=0.056, seg=24)
    sf = y_flange - y_cross
    # 4-arm flange plate: rounded diamond with bolt bosses
    four = lambda t: 0.036 + 0.034 * (0.5 + 0.5 * math.cos(4 * t)) ** 5
    b.extrude('rj_flange', polar_outline(four, 240), 0.012, M['forged'], local(F, s=sf), bevel=0.003)
    b.lathe('rj_flange_boss', [(0.0, sf - 0.006), (0.031, sf - 0.006), (0.031, sf - 0.02), (0.0, sf - 0.02)], M['forged'], y_cross)
    b.lathe('rj_flange_hub', [(0.0, 0.018), (0.03, 0.018), (0.03, sf - 0.006), (0.0, sf - 0.006)], M['forged'], y_cross)
    for i in range(4):
        a = math.radians(i * 90)
        x, yy = 0.055 * math.cos(a), 0.055 * math.sin(a)
        b.prim(f'rj_bolt{i}', 'cyl', M['zinc'], local(F, x, yy, sf - 0.009), bevel=0.0006, r=0.0085, d=0.007, seg=6)
        b.prim(f'rj_washer{i}', 'cyl', M['zinc'], local(F, x, yy, sf - 0.0055), r=0.011, d=0.0012, seg=32)
    b.lathe('diff_flange', [(0.0, sf + 0.006), (0.064, sf + 0.006), (0.064, sf + 0.018), (0.035, sf + 0.022), (0.035, sf + 0.06), (0.0, sf + 0.06)], M['zinc'], y_cross)


def front_tube_profile(s0, s1):
    """Front section: thin swaged ends with a thicker centre sleeve (BMW-style), weld beads at both necks."""
    L = s1 - s0
    a, b_ = s0 + L * 0.28, s0 + L * 0.74
    return [
        (0.0, s0), (0.025, s0), (0.027, s0 + 0.004), (0.027, s0 + 0.016), (0.029, s0 + 0.019), (0.027, s0 + 0.022),
        (0.0335, s0 + 0.06), (0.0335, a - 0.03), (0.0415, a), (0.0415, b_), (0.0335, b_ + 0.03),
        (0.0335, s1 - 0.06), (0.027, s1 - 0.022), (0.029, s1 - 0.019), (0.027, s1 - 0.016), (0.027, s1 - 0.004), (0.025, s1), (0.0, s1),
    ]


def build(coll, y0, yc, y1, z_of_y, tex):
    """Front -> rear: flex disc, front tube, slip boot, carrier bearing, centre U-joint, rear tube, rear U-joint + 4-arm flange."""
    M = materials()
    b = Builder(coll, z_of_y)
    flex_disc(b, M, y0)
    y_boot_a, y_boot_b = yc - 0.15, yc - 0.024
    b.lathe('tube_front', front_tube_profile(0.046, y_boot_a - y0), M['powder'], y0)
    slip_boot(b, M, y_boot_a, y_boot_b)
    b.lathe('stub_carrier', [(0.0, -0.13), (0.0225, -0.13), (0.0225, 0.03), (0.0, 0.03)], M['steel'], yc)
    carrier_bearing(b, M, yc)
    y_cross = yc + 0.07
    u_joint(b, M, yc + 0.026, y_cross, yc + 0.112)
    y_rear0 = yc + 0.112
    y_rcross = y1 - 0.06
    b.lathe('tube_rear', tube_profile(0.0, (y_rcross - 0.045) - y_rear0, 0.028, 0.0395, 0.027), M['powder'], y_rear0)
    rear_flange_joint(b, M, y_rcross, y1)

    def sleeve(name, y_a, length, radius, image, aspect, base):
        mat = decal_material(name + '_mat', image, aspect, radius, length, base)
        return b.lathe(name, [(0.0, 0.0), (radius, 0.0), (radius, length), (0.0, length)], mat, y_a, seg=128, sharp=80)

    sleeve('label', yc + 0.24, 0.22, 0.03965, tex['label'], 3.2, M['powder'])
    sleeve('arrow_rear', y_rcross - 0.23, 0.08, 0.03965, tex['arrow'], 3.0, M['powder'])
    span_front = y_boot_a - y0
    sleeve('arrow_front', y0 + 0.046 + span_front * 0.28 + 0.05, 0.085, 0.04165, tex['arrow'], 3.0, M['powder'])
    return b.objects
