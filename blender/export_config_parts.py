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

    def flex_disc(X, Y, Z, p):
        """Moulded guibo with six bushed seats and two through-windows in each span between seats."""
        R, t, corner = p['R'], p['t'], p['corner']
        rbc = R - corner
        apothem = rbc * math.cos(math.pi / 6) + corner
        outline = sdfgen.hexagon2(Z, Y, apothem - corner) - corner
        edge = p.get('edge', 3.5)
        axial = np.abs(X) - t / 2
        a, b = outline + edge, axial + edge
        shape = length2(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - edge

        # Fold the face onto one 30-degree sector. The seat is at zero and the windows are on the bisector.
        radius = length2(Y, Z)
        angle = np.abs((np.arctan2(Z, Y) + math.pi / 6) % (math.pi / 3) - math.pi / 6)
        seat_dist = length2(radius * np.cos(angle) - rbc, radius * np.sin(angle))
        pad = smax(seat_dist - p['pad_r'], axial - p['pad_h'], 1.2)
        shape = smin(shape, smax(pad, outline, 0.8), 1.4)
        shape = smax(shape, p['r_hole'] - seat_dist, 0.5)

        bore_apothem = 0.21 * R
        bore_corner = 1.5
        bore = sdfgen.hexagon2(Z, Y, bore_apothem - bore_corner) - bore_corner
        shape = smax(shape, -bore, 1.2)

        gap_angle = math.pi / 6 - angle
        radial, tangent = radius * np.cos(gap_angle), radius * np.sin(gap_angle)
        for station in (bore_apothem + 14.0, apothem - 9.0):
            window = sdfgen.box(radial, tangent, X, (station, 0, 0), (4.5, 2.5, t), 1.2)
            shape = smax(shape, -window, 1.0)
        return shape

    sdfgen.PARTS['flex_disc'] = flex_disc

    def fork(X, Y, Z, p):
        """sdfgen.fork with the crotch between the ears blended by p['carve_k'] (forged inner fillets, no pinch)."""
        dc, w = p['dc'], p['w']
        ear, yin = sdfgen.fork_ears(X, Y, Z, p)
        body = sdfgen.loft(X, Y, Z, p['body'])
        rc = p.get('crotch', yin * 1.1)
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
        # 45 degree chamfer round the bearing bore at the outer face (the snap ring sits in it)
        ay = np.abs(Y)
        cham = length2(X, Z) - (dc / 2 + 0.25 + np.clip(ay - (w / 2 - 1.1), 0.0, None))
        shape = smax(shape, -cham, 0.25)
        pl = p.get('parting', 0.0)
        if pl:
            # forging parting line: a low flash ridge on the die plane, trimmed off the machined spot face and the neck
            rb_ = length2(X, Z)
            spot = dc / 2 + 0.11 * dc + 2.5
            keep = (rb_ > spot) & (X < p['xb'] + 0.25 * dc)
            ridge = np.maximum(shape - pl, np.abs(Z) - 0.6)
            shape = np.where(keep, np.minimum(shape, ridge), shape)
        if p.get('saddle'):
            shape = smax(shape, (-0.10 * dc) - X, 0.8)
        return shape

    sdfgen.PARTS['fork'] = fork

    _fork_geom = build.Shaft.fork_geom

    def fork_geom(self, dc=None, w=None):
        """Forged yoke ears with broader roots, a generous blend into the body, flatter cup bosses and a parting line."""
        g = _fork_geom(self, dc, w)
        spot = max(0.11 * g['dc'] + 1.0, g['ew'] / 2 - 2.6 - g['dc'] / 2)
        g.update(k=5.5, hb=round(g['ew'] / 2 * 1.3, 3), camber=round(0.05 * g['dc'], 3), carve_k=5.0, parting=0.45,
                 spot=round(spot, 3))
        return g

    build.Shaft.fork_geom = fork_geom

    CUP_RECESS = 1.9     # pressed cap face below the ear's machined spot face, mm
    RING_GAP = (10.0, 58.0)  # snap ring end gap, degrees round the cap

    def joint(self, xc, free_caps=False, cap_mat=None, free_axis='z', cross_mat='steel_dark', free_mat=None):
        """Cross, bearing caps pressed below the ear face (1 mm chamfer on the cap edge, raised stamped centre), seals,
        and outside snap rings seated in the bore chamfer over each cap with one deliberate end gap (Spicer OSR)."""
        dc, w = self.dc, self.w
        g = self.fork_geom()
        te = g['te']
        lc = te + 1.5
        rc = dc / 2
        top = w / 2 - CUP_RECESS
        cr = self.sdf('cross', dict(dc=dc, w=w, cap_len=lc), [-dc, -w / 2, -w / 2], [dc, w / 2, w / 2], 0.3)
        self.add(type='ply', file=cr, mat=cross_mat, loc=[xc, 0, 0], rot=[self.phase, 0, 0], decimate=0.5)
        cap = [(w / 2 - lc, 0), (w / 2 - lc, rc - 0.5), (top - 1.0, rc), (top, rc - 1.0), (top, rc * 0.66),
               (top + 0.35, rc * 0.6), (top + 0.35, 0)]
        free_cap = [(w / 2 - lc, 0), (w / 2 - lc, rc - 0.5), (w / 2 + 0.4 - 1.0, rc), (w / 2 + 0.4, rc - 1.0),
                    (w / 2 + 0.4, rc * 0.66), (w / 2 + 0.75, rc * 0.6), (w / 2 + 0.75, 0)]
        seal = [(w / 2 - lc - 2.6, rc - 1.5), (w / 2 - lc - 2.6, rc + 1.0), (w / 2 - lc + 0.8, rc + 1.0),
                (w / 2 - lc + 0.8, rc - 1.5)]
        for k in range(4):
            ang = self.phase + 90 * k
            outboard = (k % 2 == 1) if free_axis == 'z' else (k % 2 == 0)
            loose = outboard and free_caps
            rot = [ang, 0, 90]       # lathe X -> +Y, then spin about X
            cm = (free_mat or 'cap') if loose else (cap_mat or self.cap_mat)
            self.add(type='lathe', profile=free_cap if loose else cap, mat=cm, rot=rot, order='ZYX', loc=[xc, 0, 0], segs=48,
                     fillet=0.35, uv_cap=dc)
            self.add(type='lathe', profile=seal, mat='seal', rot=rot, order='ZYX', loc=[xc, 0, 0], segs=48, fillet=0.4)
            if not loose:
                a0, a1 = RING_GAP
                self.add(type='ring', r_in=rc - 2.0, r_out=rc + 0.85, x0=top + 0.05, x1=top + 1.3, a0=a1, a1=a0 + 360,
                         mat=self.ret_mat, rot=rot, order='ZYX', loc=[xc, 0, 0], segs=56)
                # the clip's ends turn in as lugs with tool holes (DIN 472 style), either side of the gap
                ca, sa = math.cos(math.radians(ang)), math.sin(math.radians(ang))
                for la0, la1 in ((a1, a1 + 10.0), (a0 - 10.0, a0)):
                    self.add(type='ring', r_in=rc - 4.6, r_out=rc - 1.2, x0=top + 0.05, x1=top + 1.3, a0=la0, a1=la1,
                             mat=self.ret_mat, rot=rot, order='ZYX', loc=[xc, 0, 0], segs=56)
                    phi = math.radians((la0 + la1) / 2)
                    oy, oz, ax = (rc - 3.0) * math.cos(phi), (rc - 3.0) * math.sin(phi), top + 0.675
                    hole = [xc - oy, ax * ca - oz * sa, ax * sa + oz * ca]
                    self.add(type='ring', r_in=0.0, r_out=0.8, x0=-0.75, x1=0.75, mat='seal', rot=rot, order='ZYX',
                             loc=hole, segs=16)
                # machined seat round the bore (the forging is spot-faced flat there)
                self.add(type='ring', r_in=rc + 1.35, r_out=rc + g.get('spot', 0.11 * dc + 1.0) - 0.3, x0=w / 2 - 0.12,
                         x1=w / 2 + 0.08, mat='spot', rot=rot, order='ZYX', loc=[xc, 0, 0], segs=72)
        # grease zerk between two arms
        z = [(0.42 * dc, 0), (0.42 * dc, 3.6), (0.42 * dc + 4, 3.6), (0.42 * dc + 4, 2.0), (0.42 * dc + 7.5, 2.0),
             (0.42 * dc + 8.2, 1.3), (0.42 * dc + 8.6, 0)]
        self.add(type='lathe', profile=z, mat='zinc', rot=[self.phase + 45, 0, 90], order='ZYX', loc=[xc, 0, 0], segs=24, fillet=0.3)

    build.Shaft.joint = joint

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
        """Complete the shaft-flange fasteners and fit the three reverse-facing gearbox bolts."""
        Rd, td, corner = opt['disc_r'], opt['disc_t'], opt['disc_corner']
        rbc = Rd - corner
        t = 12.0
        xf = -(t + 22)
        x_back = xf + t
        xd = xf - (td / 2 + 0.5)
        seat_front = xd - td / 2 - 2.2
        seat_back = xd + td / 2 + 2.2
        for i in range(3):
            a = math.radians(sh.phase + 90 + i * 120)
            cy, cz = rbc * math.cos(a), rbc * math.sin(a)
            sh.add(type='ring', r_in=5.4, r_out=10.5, x0=0.0, x1=1.6, mat='zinc', loc=[x_back, cy, cz], segs=40, name='arm_washer')
            sh.add(type='hexnut', x0=1.6, length=6.4, af=16.0, mat='zinc_dark', loc=[x_back, cy, cz], name='arm_bolt')
            xn = seat_front - 1.6 - 7.5          # outer face of the nut
            sh.add(type='ring', r_in=5.4, r_out=10.0, x0=seat_front - 1.6, x1=seat_front, mat='zinc',
                   loc=[0, cy, cz], segs=40, name='nut_washer')
            sh.add(type='lathe', profile=[[xn, 0], [xn, 4.7], [xn - 2.2, 4.7], [xn - 3.0, 3.8], [xn - 3.0, 0]], mat='zinc',
                   loc=[0, cy, cz], segs=24, fillet=0.2, name='bolt_tip')

            a -= math.pi / 3                      # neighbouring sleeve, between shaft-flange arms
            loc = [0, rbc * math.cos(a), rbc * math.sin(a)]
            sh.add(type='ring', r_in=5.4, r_out=10.5, x0=seat_front - 1.6, x1=seat_front,
                   mat='zinc', loc=loc, segs=40, name='gearbox_washer')
            sh.add(type='hexnut', x0=seat_front - 1.6 - 6.4, length=6.4, af=16.0,
                   mat='zinc_dark', loc=loc, name='gearbox_bolt')
            sh.add(type='lathe', profile=[[seat_front - 1.6, 0], [seat_front - 1.6, 5.0], [seat_back + 1.8, 5.0],
                                          [seat_back + 2.6, 4.2], [seat_back + 2.6, 0]],
                   mat='zinc', loc=loc, segs=24, fillet=0.2, name='gearbox_bolt_shank')

    def part_flex(sh):
        # Leave clearance for the pilot and its tapered root inside the 25.2 mm across-flats bore.
        opt = dict(disc_r=60.0, disc_t=26.0, disc_corner=16.0, disc_loose=False, nose_len=24.0, nose_r=10.0)
        tip = sh.end('flex', 0.0, -1, opt)
        flex_extras(sh, opt)
        return tip

    def part_flange(kind, **opt):
        def fn(sh):
            return sh.end(kind, 0.0, -1, opt)
        return fn

    def strip_barrel(sh, n0, tip):
        """The slip barrel and its internal splines are generated by the viewer from the selected spline count and
        diameter: drop them here and record where the barrel starts (distance from the weld) and its radius there."""
        idx = next(i for i in range(n0, len(sh.objs)) if sh.objs[i].get('type') == 'ispline')
        barrel = sh.objs[idx - 1]
        x0, r0 = barrel['profile'][0]
        del sh.objs[idx - 1:idx + 1]
        sh.meta.update(barrel_at_mm=round(-x0, 3), barrel_r_mm=round(r0, 3))
        return tip

    def part_slip(sh):
        n0 = len(sh.objs)
        return strip_barrel(sh, n0, sh.end('slip', 0.0, -1, dict(barrel_r=28.0, barrel_len=138.0, teeth=32)))

    def part_weld(sh):
        return sh.end('caps', 0.0, -1, {})

    def part_cv(sh):
        """Tube adapter and boot only: the viewer builds the outer race for the selected bolt count and pitch circle,
        plus the pressed can and the clamps. The stations it needs are recorded as extras (mm from the weld)."""
        R, Rh, lboot, rs = R_WELD, 62.5, 60.0, 13.0
        tip = sh.end('cv', 0.0, -1, dict(cv_r=Rh, cv_len=36.0, bolts=6, boot_ribs=5, boot_len=lboot))
        sh.objs[:] = [o for o in sh.objs if not (o.get('type') == 'ply' and o['file'].startswith('cv_housing'))
                      and not (o.get('type') == 'lathe' and o.get('mat') == 'zinc')]
        xb0 = 0.8 * R + 2
        sh.meta.update(cv_tip_mm=round(-tip, 3), can_at_mm=round(xb0 + lboot - 4, 3), boot_r_mm=round(Rh * 0.78, 3),
                       shaft_r_mm=rs, clamp_at_mm=round(xb0 + 2 + 0.75, 3))
        return tip

    def part_dc(outer, **kw):
        def fn(sh):
            n0 = len(sh.objs)
            tip = sh.end('dc', 0.0, -1, dict(dc_outer=outer, **kw))
            return strip_barrel(sh, n0, tip) if outer == 'slip' else tip
        return fn

    CUSH_R, CUSH_W = 56.0, 40.0

    def part_center(sh):
        """Stub, bearing, joint and next tube yoke. The carrier round the bearing (OEM rubber, Cardanic PU, JXB) is
        built by the viewer at its real size, so the bracket and the cushion are not exported."""
        opt = dict(pre_boot=True, pre_boot_ribs=6, pre_extra=36, bracket='donut', cone_len=55, cushion_r=CUSH_R,
                   cushion_w=CUSH_W)
        x2 = sh.cb_joint(0.0, opt)
        x_cb = sh.marks['cb'][0]
        keep = []
        for o in sh.objs:      # drop the cushion, name the boot so the viewer can hide it behind a JXB stepped boot
            if o.get('type') == 'lathe' and o.get('mat') == 'rubber':
                rmax = max(r for _, r in o['profile'])
                if rmax >= CUSH_R - 2:
                    continue
                o['mat'] = 'rubber_boot'
            keep.append(o)
        sh.objs[:] = keep
        rs = 0.18 * sh.w if sh.w < 90 else 0.20 * sh.w
        sh.meta = dict(length_mm=round(x2, 3), weld_r2_mm=R_WELD, joint_at_mm=round(sh.marks['cb_joint'][0], 3),
                       bearing_at_mm=round(x_cb, 3), bearing_r_mm=round(rs + 15, 3), stub_r_mm=round(rs + 1.5, 3))
        return x2

    PARTS = {
        'flex_end': part_flex,
        'ujoint_end_flange': part_flange('flange_round', bolts=4, flange_t=9.5),
        'ujoint_end_flange6': part_flange('flange_round', bolts=6, flange_t=9.5),
        'ujoint_end_flange_lobed': part_flange('flange_lobed'),
        'ujoint_end_slip': part_slip,
        'ujoint_end_weld': part_weld,
        'cv_end': part_cv,
        'double_cardan': part_dc('flange_round', bolts=4, flange_t=9.0),
        'double_cardan_flange6': part_dc('flange_round', bolts=6, flange_t=9.0),
        'double_cardan_lobed': part_dc('flange_lobed', flange_t=9.0),
        'double_cardan_slip': part_dc('slip', barrel_r=28.0, barrel_len=138.0, teeth=32),
        'double_cardan_weld': part_dc('caps'),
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
                        o['profile'] = deepen_bellows(o['profile'], 1.6)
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
        # -kv keeps the cap UVs (no texture in the file uses them; the viewer's stamp normal map does) and -vtf keeps
        # them as floats: quantised UVs are only dequantised through a texture transform, which these files lack
        cmd = f'npx -y gltfpack -i "{src}" -o "{dst}" -cc -kn -km -ke -kv -vtf -vn 10'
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
PART_SCALE = {'center_bearing': 0.85, 'double_cardan': 0.76, 'double_cardan_flange6': 0.76, 'double_cardan_lobed': 0.76,
              'double_cardan_slip': 0.76, 'double_cardan_weld': 0.8}

GLTF_MATS = {
    # key used by build.py: (glTF material name, base colour, metallic, roughness, coat)
    'forged': ('paint_satin_black', (0.030, 0.030, 0.033), 0.35, 0.48, 0.5),
    'tube': ('paint_satin_black', (0.030, 0.030, 0.033), 0.35, 0.48, 0.5),
    'machined': ('steel_machined', (0.62, 0.62, 0.63), 1.0, 0.24, 0.0),
    'machined_face': ('steel_faced', (0.56, 0.56, 0.57), 1.0, 0.36, 0.0),
    'cap': ('steel_cup', (0.56, 0.56, 0.57), 1.0, 0.28, 0.0),
    'spot': ('steel_spot', (0.30, 0.31, 0.32), 1.0, 0.32, 0.0),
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


def cap_uvs(objs, specs):
    """UVs on the bearing caps: the cap's own face plane mapped to 0..1 across one cap diameter (the transform that
    shaftgen.place baked into the mesh is undone from the spec). The caps are exported as their own mesh, so only
    they carry texture coordinates."""
    import math
    from mathutils import Euler, Matrix, Vector
    MMs = 0.001
    for o, spec in zip(objs, specs):
        d = spec.get('uv_cap')
        if not d:
            continue
        rot = Euler([math.radians(a) for a in spec.get('rot', (0, 0, 0))], spec.get('order', 'XYZ'))
        mw = Matrix.Translation(Vector(spec.get('loc', (0, 0, 0))) * MMs) @ rot.to_matrix().to_4x4()
        inv = mw.inverted()
        me = o.data
        uv = me.uv_layers.new(name='UVMap')
        for poly in me.polygons:
            for li in poly.loop_indices:
                p = inv @ me.vertices[me.loops[li].vertex_index].co
                uv.data[li].uv = (0.5 + p.y / (d * MMs), 0.5 + p.z / (d * MMs))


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
    cap_uvs(objs, part['objects'])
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
        cap = int(BUDGET.get(spec.get('kind') or spec['name'].rsplit('_', 1)[0], 6000) * PART_SCALE.get(base, 1.0) * (0.34 if lite else 1.0))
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

    def join(group, name):
        bpy.ops.object.select_all(action='DESELECT')
        for o in group:
            o.select_set(True)
        bpy.context.view_layer.objects.active = group[0]
        if len(group) > 1:
            bpy.ops.object.join()
        j = bpy.context.view_layer.objects.active
        j.name = name
        j.data.name = name
        return j

    caps = [o for o, spec in zip(objs, part['objects']) if spec.get('uv_cap')]
    rest = [o for o in objs if o not in caps]
    mesh = join(rest, part['name'])
    cap_mesh = join(caps, part['name'] + '_caps') if caps else None
    root = bpy.data.objects.new(part['name'] + '_root', None)
    coll.objects.link(root)
    for k, v in part['meta'].items():
        root[k] = v
    mesh.parent = root
    if cap_mesh:
        cap_mesh.parent = root
    bpy.ops.object.select_all(action='DESELECT')
    mesh.select_set(True)
    if cap_mesh:
        cap_mesh.select_set(True)
    root.select_set(True)
    path = os.path.join(part['work'], part['name'] + '.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                              export_materials='EXPORT', export_normals=True, export_texcoords=True, export_extras=True,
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
