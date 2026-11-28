"""Configurator part meshes for /custom (site/public/models/parts/*.glb), built from the UDS parametric pipeline.

    python blender/export_config_parts.py [--only name,name] [--no-pack] [--no-preview] [--no-lite | --lite-only]

Stage 1 (system Python with numpy + scikit-image): every part is laid out with blender/uds/pipeline/build.py in its
own frame (tube weld point at the origin, end parts run toward -X, the centre bearing runs toward +X, millimetres),
and the forged parts (yokes, crosses, flex disc, CV race, carrier housing) are meshed from their SDFs
(cached in blender/uds/cache/mesh).
Stage 2 (Blender 5.3, this same file run with -P): shaftgen.py builds the meshes, they are decimated for the web,
joined into one node per part with named glTF materials and exported as GLB in metres (+X axis, Y up). The root node
carries extras: weld_r_mm (tube radius at the weld), and for the centre bearing length_mm / weld_r2_mm.
Stage 3: npx gltfpack -cc (meshopt, keeps names, materials and extras). Previews land in blender/renders/config_parts/.
A second pass writes the phone set <name>_lite.glb (about half the triangles), loaded by the viewer on low-power devices.

All joints are authored as a Spicer 1350 series; the viewer scales them per series.
"""
import json
import math
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PIPE = os.path.join(HERE, 'uds', 'pipeline')
ROOT = os.path.dirname(HERE)
OUT_DIR = os.path.join(ROOT, 'site', 'public', 'models', 'parts')
WORK = os.path.join(HERE, 'uds', 'out', 'config_parts')
PREVIEW = os.path.join(HERE, 'renders', 'config_parts')
BLENDER = r'D:\Blender\blender.exe'
sys.path.insert(0, PIPE)

try:
    import bpy  # noqa: F401
    IN_BLENDER = True
except ImportError:
    IN_BLENDER = False

SERIES = '1350'
R_WELD = 44.5        # tube radius at the weld (89 mm tube, the usual 1350 build)
PHASE = 25.0         # yoke phase around the shaft axis: caps read well from the configurator camera

# ================================================================================================ stage 1
if not IN_BLENDER:
    import numpy as np
    import build
    import sdfgen
    from sdfgen import cyl, length2, smax, smin

    def cb_billet(X, Y, Z, p):
        """Billet centre-support housing (axis X): a thick band round the cushion with a retaining lip on both faces,
        two flat ears below the centreline with slotted bolt holes, as on the Cardanic PU and JXB carriers."""
        R, t, wd, h, half = p['R'], p['t'], p['width'], p['h'], p['holes'] / 2
        rr = length2(Y, Z)
        rc = R + t / 2
        band = np.maximum(np.abs(rr - rc) - t / 2, np.abs(X) - wd / 2)
        e = 1.2                                              # rounded band edges
        qa, qb = np.abs(rr - rc) - t / 2 + e, np.abs(X) - wd / 2 + e
        band = length2(np.maximum(qa, 0), np.maximum(qb, 0)) + np.minimum(np.maximum(qa, qb), 0) - e
        lip = np.maximum(np.maximum(rr - (R + 1.0), (R - p['lip']) - rr), np.abs(np.abs(X) - (wd / 2 - 1.3)) - 1.3)
        shape = smin(band, lip, 0.8)
        tt, tw = p['tab_t'], p['tab_w']
        ay = np.abs(Y)
        y_in = math.sqrt(max((R + t) ** 2 - h * h, 1.0)) - 6.0
        y_out = half + p.get('hole_out', 12.0)
        cr = min(9.0, tw / 2 - 1)
        qx = np.maximum(np.abs(X) - (tw / 2 - cr), 0)
        qy = np.maximum(np.abs(ay - (y_in + y_out) / 2) - ((y_out - y_in) / 2 - cr), 0)
        tab = smax(length2(qx, qy) - cr, np.abs(Z + h) - tt / 2, 0.9)
        shape = smin(shape, tab, 6.5)
        shape = smax(shape, -(rr - R), 0.6)
        slot = length2(np.maximum(np.abs(ay - half) - p.get('slot', 3.0), 0), X) - p.get('hole_r', 5.2)
        shape = smax(shape, -np.maximum(slot, np.abs(Z + h) - 12), 0.5)
        return shape

    sdfgen.PARTS['cb_billet'] = cb_billet

    def cv_housing(X, Y, Z, p):
        """Bolt-on CV outer race (axis X, mating face at x=0, body toward +X), as sdfgen.cv_housing but with the
        scallops between the bolts blended into the body instead of cut square."""
        R, L, n = p['R'], p['L'], p['n']
        prof = [(0, R), (L * 0.55, R), (L * 0.75, R * 0.93), (L, R * 0.80)]
        shape = sdfgen.revolve(X, Y, Z, prof)
        shape = smax(shape, -(cyl(Y, Z, X, R * 0.55, -5, L * 0.3)), 0.8)
        for i in range(n):
            a = np.radians(30 + i * 360 / n)
            shape = smax(shape, -cyl(Y - p['r_bc'] * np.cos(a), Z - p['r_bc'] * np.sin(a), X, p['r_hole'], -5, L * 0.8), 0.6)
            a2 = np.radians(i * 360 / n)
            sc = cyl(Y - (R + p['r_hole'] * 0.9) * np.cos(a2), Z - (R + p['r_hole'] * 0.9) * np.sin(a2), X, p['r_hole'] * 1.9, L * 0.35, L * 2)
            shape = smax(shape, -sc, 4.5)
        return shape

    sdfgen.PARTS['cv_housing'] = cv_housing

    def fork(X, Y, Z, p):
        """sdfgen.fork with the crotch between the ears blended by p['carve_k'] (forged inner fillets, no pinch)."""
        dc, w = p['dc'], p['w']
        ear, yin = sdfgen.fork_ears(X, Y, Z, p)
        body = sdfgen.loft(X, Y, Z, p['body'])
        rc = p.get('crotch', yin * 1.0)
        carve = np.minimum(length2(length2(X, Y), Z) - rc, cyl(X, Y, Z, rc * 0.96, -w, w))
        body = smax(body, -carve, p.get('carve_k', 2.5))
        shape = smin(ear, body, p.get('k', 4.0))
        fl = p.get('flange')
        if fl:
            x0, t = fl['x'], fl['t']
            if fl.get('kind') == 'lobed':
                core = cyl(Y, Z, X, fl['r_core'], x0, x0 + t)
                lobes = None
                for i in range(fl['n']):
                    ang = np.radians(fl.get('phase', 45) + i * 360.0 / fl['n'])
                    cy, cz = fl['r_bc'] * np.cos(ang), fl['r_bc'] * np.sin(ang)
                    lb = cyl(Y - cy, Z - cz, X, fl['r_lobe'], x0, x0 + t)
                    lobes = lb if lobes is None else np.minimum(lobes, lb)
                disc = smin(core, lobes, fl.get('k', 9.0))
                disc = np.maximum(disc, np.maximum(X - (x0 + t), x0 - X))
            else:
                disc = cyl(Y, Z, X, fl['r'], x0, x0 + t)
            shape = smin(shape, disc, p.get('k_fl', 5.0))
            shape = np.maximum(shape, X - (x0 + t))
            for i in range(fl['n']):
                ang = np.radians(fl.get('phase', 45) + i * 360.0 / fl['n'])
                cy, cz = fl['r_bc'] * np.cos(ang), fl['r_bc'] * np.sin(ang)
                shape = smax(shape, -cyl(Y - cy, Z - cz, X, fl['r_hole'], x0 - 50, x0 + t + 50), 0.6)
            if fl.get('pilot_r') and fl.get('pilot_d', 2.5) > 0:
                pr, pd = fl['pilot_r'], fl.get('pilot_d', 2.5)
                fx = x0 + t
                shape = smax(shape, -cyl(Y, Z, X, pr, fx - pd, fx + 10), 0.5)
        shape = smax(shape, -cyl(X, Z, Y, dc / 2 + 0.25, -w, w), 0.7)
        if p.get('saddle'):
            shape = smax(shape, (-0.10 * dc) - X, 0.8)
        return shape

    sdfgen.PARTS['fork'] = fork

    _fork_geom = build.Shaft.fork_geom

    def fork_geom(self, dc=None, w=None):
        """Forged yoke ears with broader roots, a generous blend into the body and flatter cup bosses."""
        g = _fork_geom(self, dc, w)
        g.update(k=7.0, hb=round(g['ew'] / 2 * 1.42, 3), camber=round(0.045 * g['dc'], 3), carve_k=5.5)
        return g

    build.Shaft.fork_geom = fork_geom

    def deepen_bellows(prof, k=1.35):
        """Pushes each crest out and each valley in (relative to its neighbours), keeping the clamp seats."""
        out = [tuple(q) for q in prof]
        for i in range(2, len(prof) - 2):
            base = (prof[i - 1][1] + prof[i + 1][1]) / 2
            out[i] = (prof[i][0], max(1.0, base + (prof[i][1] - base) * k))
        return [list(q) for q in out]

    def swage_curves(prof, n=8):
        """Replaces every steep straight cone of a turned profile by a smootherstep curve that meets both
        neighbouring cylinders tangentially (how a swaged or forged neck really looks)."""
        out = [list(prof[0])]
        for (x0, r0), (x1, r1) in zip(prof[:-1], prof[1:]):
            if abs(r1 - r0) > 6 and abs(x1 - x0) > 6:
                for k in range(1, n):
                    t = k / n
                    e = t * t * t * (t * (t * 6 - 15) + 10)
                    out.append([x0 + (x1 - x0) * t, r0 + (r1 - r0) * e])
            out.append([x1, r1])
        return out

    def new_shaft():
        spec = dict(pn='CFG-PARTS', series=SERIES, tube_od=2 * R_WELD, phase=PHASE, cap_mat='cap', balance_weights=False,
                    no_catalog_stickers=True)
        sh = build.Shaft(spec)
        sh.R = R_WELD
        return sh

    def flex_extras(sh, opt):
        """Bolt heads + washers on the back of the three flange arms, washers and bolt tips at the three nuts."""
        Rd, td, corner = opt['disc_r'], opt['disc_t'], opt['disc_corner']
        rbc = Rd - corner
        t = 12.0
        xf = -(t + 22)
        x_back = xf + t
        xd = xf - (td / 2 + 0.5)
        for i in range(3):
            a = math.radians(sh.phase + 90 + i * 120)
            cy, cz = rbc * math.cos(a), rbc * math.sin(a)
            sh.add(type='ring', r_in=5.4, r_out=10.5, x0=0.0, x1=1.6, mat='zinc', loc=[x_back, cy, cz], segs=40, name='arm_washer')
            sh.add(type='hexnut', x0=1.6, length=6.4, af=16.0, mat='zinc_dark', loc=[x_back, cy, cz], name='arm_bolt')
            xn = xd - td / 2 - 3.8 - 7.5          # outer face of the nut
            sh.add(type='ring', r_in=5.4, r_out=10.0, x0=xd - td / 2 - 3.8 - 0.05, x1=xd - td / 2 - 2.2, mat='zinc',
                   loc=[0, cy, cz], segs=40, name='nut_washer')
            sh.add(type='lathe', profile=[[xn, 0], [xn, 4.7], [xn - 2.2, 4.7], [xn - 3.0, 3.8], [xn - 3.0, 0]], mat='zinc',
                   loc=[0, cy, cz], segs=24, fillet=0.2, name='bolt_tip')

    def part_flex(sh):
        opt = dict(disc_r=60.0, disc_t=26.0, disc_corner=16.0, disc_loose=False, nose_len=24.0)
        tip = sh.end('flex', 0.0, -1, opt)
        flex_extras(sh, opt)
        return tip

    def part_flange(kind, **opt):
        def fn(sh):
            return sh.end(kind, 0.0, -1, opt)
        return fn

    def part_slip(sh):
        return sh.end('slip', 0.0, -1, dict(barrel_r=28.0, barrel_len=138.0, teeth=32))

    def part_weld(sh):
        return sh.end('caps', 0.0, -1, {})

    def part_cv(sh):
        return sh.end('cv', 0.0, -1, dict(cv_r=62.5, cv_len=36.0, bolts=6, boot_ribs=5, boot_len=60.0))

    def part_dc(sh):
        return sh.end('dc', 0.0, -1, dict(dc_outer='flange_round', bolts=4, flange_t=9.0))

    CUSH_R, CUSH_W = 56.0, 40.0

    def part_center(sh):
        opt = dict(pre_boot=True, pre_boot_ribs=6, pre_extra=36, bracket='donut', cone_len=55, cushion_r=CUSH_R,
                   cushion_w=CUSH_W)
        x2 = sh.cb_joint(0.0, opt)
        x_cb = sh.marks['cb'][0]
        t = 5.5
        p = dict(R=CUSH_R - 0.5, t=t, width=CUSH_W + 6, lip=3.0, h=0.62 * CUSH_R, holes=2 * (CUSH_R + t + 17),
                 tab_w=32.0, tab_t=8.0, hole_r=5.6, slot=3.5)
        reach = p['holes'] / 2 + 14
        rz = CUSH_R + t + 3
        br = sh.sdf('cb_billet', p, [-p['width'] / 2 - 2, -reach, -rz], [p['width'] / 2 + 2, reach, rz], 0.4)
        sh.add(type='ply', file=br, mat='support_bracket', loc=[x_cb, 0, 0], rot=[0, 0, 0], decimate=0.5)
        for o in sh.objs:      # name the cushion and the boot so the viewer can restyle them
            if o.get('type') != 'lathe' or o.get('mat') != 'rubber':
                continue
            rmax = max(r for _, r in o['profile'])
            o['mat'] = 'support_bush' if rmax >= CUSH_R - 2 else 'rubber_boot'
        sh.meta = dict(length_mm=round(x2, 3), weld_r2_mm=R_WELD, joint_at_mm=round(sh.marks['cb_joint'][0], 3),
                       bearing_at_mm=round(x_cb, 3))
        return x2

    PARTS = {
        'flex_end': part_flex,
        'ujoint_end_flange': part_flange('flange_round', bolts=4, flange_t=9.5),
        'ujoint_end_flange6': part_flange('flange_round', bolts=6, flange_t=9.5),
        'ujoint_end_flange_lobed': part_flange('flange_lobed'),
        'ujoint_end_slip': part_slip,
        'ujoint_end_weld': part_weld,
        'cv_end': part_cv,
        'double_cardan': part_dc,
        'center_bearing': part_center,
    }

    def stage1(only, lite=False):
        """lite: the phone set (<name>_lite.glb), about half the triangles and coarser turned profiles."""
        os.makedirs(WORK, exist_ok=True)
        parts = []
        for name, fn in PARTS.items():
            if only and name not in only:
                continue
            sh = new_shaft()
            sh.meta = {}
            tip = fn(sh)
            meshes = {k: sdfgen.mesh_part(j['kind'], j['params'], j['bmin'], j['bmax'], j['voxel']) for k, j in sh.jobs.items()}
            objs = []
            for i, o in enumerate(sh.objs):
                if o.get('mat') in ('weld', 'weld_alu'):
                    continue          # the viewer draws the weld bead where the tube meets the part
                if o.get('mat') == 'spline_blue':
                    o = dict(o, mat='zinc')        # boot band clamps
                if o.get('type') in ('lathe', 'ring'):
                    # segment count from the radius (small caps and seals need far fewer than the big flanges)
                    r = o['r_out'] if o['type'] == 'ring' else max(rr for _, rr in o['profile'])
                    cap = {'rubber_boot': 64, 'support_bush': 72}.get(o.get('mat'), 88)
                    if o['type'] == 'lathe' and o.get('mat') in ('rubber', 'rubber_boot'):
                        o['fillet'] = max(o.get('fillet', 0.6), 2.4)        # rounded bellows crests and roots
                        o['profile'] = deepen_bellows(o['profile'])
                    if o['type'] == 'lathe' and o.get('mat') == 'forged' and len(o['profile']) >= 5:
                        o['fillet'] = max(o.get('fillet', 0.6), 4.0)        # swaged adapters blend into their cylinders
                        o['profile'] = swage_curves(o['profile'])
                    if lite:
                        o = dict(o, segs=int(min(o.get('segs', 96), cap * 0.7, max(28, round(2 * math.pi * r / 4.0)))))
                    else:
                        o = dict(o, segs=int(min(o.get('segs', 96), cap, max(36, round(2 * math.pi * r / 2.8)))))
                if o.get('type') == 'ply':
                    kind = o['file'].rsplit('_', 1)[0]
                    o = dict(o, file=meshes[o['file']], name=o.get('name') or f"{o['file'].rsplit('_', 1)[0]}_{i}")
                    o['kind'] = kind
                    if kind == 'flex_disc':
                        o['decimate'] = 1.0      # collapse from the full marching-cubes mesh (a pre-decimated disc stalls)
                    if kind == 'cross':
                        o['mat'] = 'cross'       # bare forged spider with ground trunnions, lighter than the paint
                    if kind == 'cv_housing':
                        o['mat'] = 'zinc_dark'   # phosphated outer race rather than bright plating
                objs.append({k: v for k, v in o.items() if v is not None})
            meta = dict(sh.meta, weld_r_mm=R_WELD, series=SERIES, tip_mm=round(tip, 3))
            parts.append(dict(name=name + ('_lite' if lite else ''), objects=objs, meta=meta))
            print(f'{name}: {len(objs)} objects, tip {tip:.1f} mm', flush=True)
        job = os.path.join(WORK, 'parts_lite.json' if lite else 'parts.json')
        json.dump(dict(parts=parts, work=WORK, preview=PREVIEW), open(job, 'w'), indent=1)
        return job

    def pack(name):
        src = os.path.join(WORK, name + '.glb')
        dst = os.path.join(OUT_DIR, name + '.glb')
        os.makedirs(OUT_DIR, exist_ok=True)
        cmd = f'npx -y gltfpack -i "{src}" -o "{dst}" -cc -kn -km -ke -vn 10'
        r = subprocess.run(cmd, shell=True, capture_output=True, text=True, errors='replace')
        if r.returncode:
            print(r.stdout[-2000:], r.stderr[-2000:])
            raise SystemExit(r.returncode)
        return os.path.getsize(src), os.path.getsize(dst)

    def blender_run(job, preview):
        env = dict(os.environ, CFG_PREVIEW='1' if preview else '0')
        cmd = [BLENDER, '-b', '--factory-startup', '-P', os.path.abspath(__file__), '--', job]
        r = subprocess.run(cmd, capture_output=True, text=True, errors='replace', env=env)
        log = r.stdout + r.stderr
        open(job.replace('.json', '.log'), 'w', encoding='utf-8').write(log)
        for line in log.splitlines():
            if line.startswith(('PART', 'PREVIEW', 'Traceback', 'Error')) or 'Error' in line[:40]:
                print(line)
        if r.returncode:
            print(log[-4000:])
            raise SystemExit(r.returncode)

    def main():
        args = sys.argv[1:]
        only = None
        if '--only' in args:
            only = set(args[args.index('--only') + 1].split(','))
        jobs = []
        if '--lite-only' not in args:
            jobs.append(stage1(only))
            blender_run(jobs[0], '--no-preview' not in args)
        if '--no-lite' not in args:
            jobs.append(stage1(only, lite=True))
            blender_run(jobs[-1], False)
        if '--no-pack' in args:
            return
        total = 0
        for job in jobs:
            for p in json.load(open(job))['parts']:
                a, b = pack(p['name'])
                total += b
                print(f"PACK {p['name']}: {a / 1024:.0f} KB -> {b / 1024:.0f} KB")
        print(f'PACK total {total / 1024:.0f} KB in {OUT_DIR}')


# ================================================================================================ stage 2 (Blender)
# triangle budgets for the web, per forged mesh kind
BUDGET = {'fork': 10000, 'cross': 2800, 'flex_disc': 16000, 'flex_yoke': 8000, 'cv_housing': 9000, 'h_yoke': 9000,
          'cb_billet': 7000}
# parts with two or three forged yokes get a little less per mesh (each GLB stays near 300 KB after gltfpack)
PART_SCALE = {'center_bearing': 0.8, 'double_cardan': 0.85}

GLTF_MATS = {
    # key used by build.py: (glTF material name, base colour, metallic, roughness, coat)
    'forged': ('paint_satin_black', (0.030, 0.030, 0.033), 0.35, 0.48, 0.5),
    'tube': ('paint_satin_black', (0.030, 0.030, 0.033), 0.35, 0.48, 0.5),
    'machined': ('steel_machined', (0.62, 0.62, 0.63), 1.0, 0.24, 0.0),
    'machined_face': ('steel_faced', (0.56, 0.56, 0.57), 1.0, 0.36, 0.0),
    'cap': ('steel_cup', (0.56, 0.56, 0.57), 1.0, 0.28, 0.0),
    'cap_bronze': ('bronze', (0.62, 0.42, 0.30), 1.0, 0.32, 0.0),
    'cast_bare': ('steel_cast', (0.26, 0.26, 0.27), 1.0, 0.6, 0.0),
    'steel_dark': ('steel_black_oxide', (0.16, 0.16, 0.17), 0.9, 0.32, 0.0),
    'cross': ('steel_cross', (0.40, 0.40, 0.42), 1.0, 0.42, 0.0),
    'seal': ('rubber_seal', (0.022, 0.022, 0.024), 0.0, 0.5, 0.0),
    'zinc': ('zinc_plated', (0.60, 0.61, 0.60), 1.0, 0.38, 0.0),
    'zinc_dark': ('zinc_dark', (0.44, 0.45, 0.46), 1.0, 0.36, 0.0),
    'zinc_gold': ('zinc_gold', (0.78, 0.63, 0.34), 1.0, 0.34, 0.0),
    'rubber': ('rubber', (0.018, 0.018, 0.019), 0.0, 0.62, 0.0),
    'rubber_boot': ('rubber_boot', (0.018, 0.018, 0.019), 0.0, 0.55, 0.0),
    'rubber_disc': ('rubber_disc', (0.040, 0.040, 0.042), 0.0, 0.78, 0.0),
    'spline_blue': ('nylon_blue', (0.05, 0.22, 0.62), 0.0, 0.35, 0.0),
    'alu': ('aluminium', (0.72, 0.73, 0.74), 1.0, 0.33, 0.0),
    'alu_cast': ('aluminium_cast', (0.74, 0.75, 0.76), 1.0, 0.42, 0.0),
    'support_bush': ('support_bush', (0.020, 0.020, 0.021), 0.0, 0.6, 0.0),
    'support_bracket': ('support_bracket', (0.62, 0.63, 0.64), 1.0, 0.3, 0.0),
    'floor': ('floor', (0.05, 0.05, 0.055), 0.0, 0.85, 0.0),
}


def gltf_materials():
    import bpy
    M = {}
    made = {}
    for key, (name, base, metal, rough, coat) in GLTF_MATS.items():
        if name not in made:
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
            made[name] = m
        M[key] = made[name]
    return M


def bake_normals(o, src, radius=0.001, power=16):
    """Custom corner normals for the decimated mesh o, taken from the dense surface src: area-weighted normals of the
    dense faces within `radius` of each corner, weighted by how well they face the same way as the corner's face
    (dot ** power). Flat machined faces stay dead flat, forged fillets stay round."""
    from mathutils import Vector, kdtree
    sm = src.data
    kd = kdtree.KDTree(len(sm.polygons))
    for p in sm.polygons:
        kd.insert(p.center, p.index)
    kd.balance()
    snorm = [p.normal.copy() for p in sm.polygons]
    sarea = [p.area for p in sm.polygons]
    me = o.data
    me.shade_smooth()
    if 'sharp_edge' in me.attributes:
        me.attributes.remove(me.attributes['sharp_edge'])
    verts, loops = me.vertices, me.loops
    out = [None] * len(loops)
    for p in me.polygons:
        pn = p.normal
        for li in p.loop_indices:
            acc = Vector((0.0, 0.0, 0.0))
            for _, idx, _ in kd.find_range(verts[loops[li].vertex_index].co, radius):
                d = snorm[idx].dot(pn)
                if d > 0.3:
                    acc += snorm[idx] * (sarea[idx] * d ** power)
            out[li] = acc.normalized() if acc.length > 1e-14 else pn.copy()
    # machined faces square to the shaft axis are exactly flat; turned surfaces round the axis are exact cylinders
    locked = set()
    for p in me.polygons:
        pn = p.normal
        if abs(pn.x) > 0.9995:
            flat = Vector((1.0 if pn.x > 0 else -1.0, 0.0, 0.0))
            for li in p.loop_indices:
                out[li] = flat
                locked.add(li)
            continue
        if abs(pn.x) < 0.05:
            c = p.center
            rc = Vector((0.0, c.y, c.z))
            if rc.length < 1e-6 or rc.normalized().dot(pn) < 0.998:
                continue
            cyl = []
            for li in p.loop_indices:
                co = verts[loops[li].vertex_index].co
                rr = Vector((0.0, co.y, co.z))
                if rr.length < 1e-6:
                    break
                rr.normalize()
                if rr.dot(out[li]) < 0.985:
                    break
                cyl.append((li, rr))
            else:
                for li, rr in cyl:
                    out[li] = rr
                    locked.add(li)
    # corners of one vertex that point the same way share one normal (so the GLB shares the vertex); creases stay split
    by_vert = {}
    for li, lp in enumerate(loops):
        by_vert.setdefault(lp.vertex_index, []).append(li)
    for lis in by_vert.values():
        groups = []
        for li in lis:
            if li in locked:
                continue          # exact plane / cylinder normals are never blended with their neighbours
            for g in groups:
                if g[0].dot(out[li]) > 0.94:
                    g[1].append(li)
                    g[0] = (g[0] * (len(g[1]) - 1) + out[li]).normalized()
                    break
            else:
                groups.append([out[li].copy(), [li]])
        for n, members in groups:
            for li in members:
                out[li] = n
    me.normals_split_custom_set(out)


def signed_volume(me):
    import numpy as np
    me.calc_loop_triangles()
    co = np.empty(len(me.vertices) * 3, 'f8')
    me.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    tri = np.empty(len(me.loop_triangles) * 3, 'i4')
    me.loop_triangles.foreach_get('vertices', tri)
    tri = tri.reshape(-1, 3)
    a, b, c = co[tri[:, 0]], co[tri[:, 1]], co[tri[:, 2]]
    return float(np.einsum('ij,ij->i', a, np.cross(b, c)).sum() / 6.0)


def tri_count(me):
    return sum(len(p.vertices) - 2 for p in me.polygons)


def blender_part(part, shaftgen):
    import bpy
    from mathutils import Vector
    bpy.ops.wm.read_factory_settings(use_empty=True)
    shaftgen.PLY_CACHE.clear()
    M = gltf_materials()
    shaftgen.SCENE = {'objects': part['objects'], 'decimate_scale': 1.0, 'world': 0.06, 'light': 0.02}
    coll, objs = shaftgen.build_objects(M)
    # outward winding everywhere (Cycles/Eevee render both sides, the web viewer culls back faces)
    flipped = []
    for o, spec in zip(objs, part['objects']):
        if spec.get('type') == 'ispline':
            continue          # open toothed bore, oriented by its builder
        if signed_volume(o.data) < 0:
            o.data.flip_normals()
            flipped.append(o.name)
    if flipped:
        print(f"PART {part['name']} flipped to outward winding: {', '.join(flipped)}", flush=True)
    # web budget for the forged meshes
    for o, spec in zip(objs, part['objects']):
        if spec.get('type') != 'ply':
            continue
        n = tri_count(o.data)
        lite = part['name'].endswith('_lite')
        base = part['name'][:-5] if lite else part['name']
        cap = int(BUDGET.get(spec.get('kind') or spec['name'].rsplit('_', 1)[0], 6000) * PART_SCALE.get(base, 1.0) * (0.45 if lite else 1.0))
        if n > cap:
            # decimate, then copy the normals of the dense marching-cubes surface back onto the light mesh
            hi_res = bpy.data.objects.new(o.name + '_hi', o.data.copy())
            coll.objects.link(hi_res)
            # weld the zero-length edges marching cubes leaves behind (they make the collapse stall), then decimate
            import bmesh
            bm = bmesh.new()
            bm.from_mesh(o.data)
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.000002)
            bmesh.ops.dissolve_degenerate(bm, dist=0.000002, edges=bm.edges)
            bm.to_mesh(o.data)
            bm.free()
            md = o.modifiers.new('web', 'DECIMATE')
            md.ratio = cap / n
            md.use_collapse_triangulate = True
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.modifier_apply(modifier='web')
            bake_normals(o, hi_res)
            bpy.data.objects.remove(hi_res)
            print(f"PART {part['name']} mesh {o.name} {n} -> {tri_count(o.data)} (cap {cap})", flush=True)
    tris = sum(tri_count(o.data) for o in objs)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    mesh = bpy.context.view_layer.objects.active
    mesh.name = part['name']
    mesh.data.name = part['name']
    root = bpy.data.objects.new(part['name'] + '_root', None)
    coll.objects.link(root)
    for k, v in part['meta'].items():
        root[k] = v
    mesh.parent = root
    bpy.ops.object.select_all(action='DESELECT')
    mesh.select_set(True)
    root.select_set(True)
    path = os.path.join(part['work'], part['name'] + '.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                              export_materials='EXPORT', export_normals=True, export_texcoords=False, export_extras=True,
                              export_cameras=False, export_lights=False)
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for v in mesh.bound_box:
        w = mesh.matrix_world @ Vector(v)
        lo = Vector(map(min, lo, w))
        hi = Vector(map(max, hi, w))
    print(f"PART {part['name']} tris={tris} x=[{lo.x * 1000:.1f}, {hi.x * 1000:.1f}] r_max={max(hi.y, -lo.y, hi.z, -lo.z) * 1000:.1f}mm "
          f"glb={os.path.getsize(path) // 1024}KB", flush=True)
    if os.environ.get('CFG_PREVIEW', '1') == '1':
        preview(part, mesh, lo, hi, shaftgen)


def preview(part, mesh, lo, hi, shaftgen):
    """3/4 studio render of the exported (web) meshes, Eevee, dark backdrop like the configurator."""
    import bpy
    from mathutils import Vector
    sc = bpy.context.scene
    for eng in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
        try:
            sc.render.engine = eng
            break
        except TypeError:
            continue
    sc.render.resolution_x, sc.render.resolution_y = 1100, 760
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'AgX'
    try:
        sc.view_settings.look = 'AgX - Medium High Contrast'
    except Exception:
        pass
    shaftgen.studio(lo, hi)
    fl = bpy.data.objects.get('floor')
    if fl:
        fl.hide_render = True
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    pts = [Vector((x, y, z)) for x in (lo.x, hi.x) for y in (lo.y, hi.y) for z in (lo.z, hi.z)]
    tgt = sum(pts, Vector()) / len(pts)
    os.makedirs(part['preview'], exist_ok=True)
    for tag, az, el in (('a', -38, 20), ('b', 40, 16)):
        shaftgen.frame_camera(cam, pts, tgt, math.radians(az), math.radians(el), 0.0, 70, 1100 / 760, 0.06)
        sc.render.filepath = os.path.join(part['preview'], f"{part['name']}_{tag}.png")
        bpy.ops.render.render(write_still=True)
        print('PREVIEW', sc.render.filepath, flush=True)


def blender_main(job_path):
    import shaftgen
    shaftgen.fillet_profile.__defaults__ = (3,)      # 4 points per rounded corner of a turned profile (web weight)
    job = json.load(open(job_path))
    for part in job['parts']:
        part['work'] = job['work']
        part['preview'] = job['preview']
        blender_part(part, shaftgen)


if __name__ == '__main__':
    if IN_BLENDER:
        argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
        blender_main(argv[0])
    else:
        main()
