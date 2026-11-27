"""UDS driveshaft render pipeline: spec JSON -> forged-part meshes -> Blender scene -> renders, GLB, WebP.

python build.py specs/3592-9987.json [--views main,side] [--samples 96] [--no-render]

All dimensions in millimetres; the shaft runs along +X, the transmission end on the left.
"""
import argparse
import hashlib
import json
import math
import os
import random
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
BLENDER = r'D:\Blender\blender.exe'
sys.path.insert(0, HERE)
import sdfgen  # noqa: E402

IN = 25.4

# Spicer-style u-joint series: bearing-cap diameter, lock-up width (outside of caps)
SERIES = {
    '1210': (24.0, 68.0), '1280': (27.0, 76.0), '1310': (27.0, 81.8), '1330': (27.0, 92.1), '1350': (30.2, 92.1),
    '1410': (30.2, 106.4), '1480': (34.9, 106.4), '1550': (34.9, 123.8), '1610': (42.9, 123.8),
    '1710': (49.2, 123.8), '1760': (49.2, 141.0), '1810': (49.2, 154.8),
}


DC_SPAN = {'1210': 68.3, '1280': 68.3, '1310': 69.9, '1330': 70.1, '1350': 73.0, '1410': 85.7, '1480': 85.7}   # mm


def lerp(a, b, t):
    return a + (b - a) * t


def clamp(v, a, b):
    return max(a, min(b, v))


class Shaft:
    def __init__(self, spec):
        self.s = spec
        self.objs = []
        self.jobs = {}
        self.marks = {}          # named x stations for cameras
        self.rng = random.Random(spec['pn'])
        dc, w = SERIES[spec.get('series', '1350')]
        self.dc, self.w = spec.get('cap_d', dc), spec.get('span', w)
        self.R = spec['tube_od'] / 2
        self.phase = spec.get('phase', 22.0)
        self.alu = spec.get('tube_material') == 'aluminium'
        self.tube_mat = 'alu' if self.alu else 'tube'
        self.yoke_mat = spec.get('yoke_mat', 'alu_cast' if self.alu else 'forged')
        # caps pressed into the yokes are sprayed with the assembled shaft (dark in the catalog photos); loose caps stay bare
        self.cap_mat = spec.get('cap_mat', 'cap' if self.alu else 'forged')
        self.ret_mat = 'steel_dark'       # cap retainers / snap rings
        self.loose = []
        self.zlow = -max(spec.get('tube_od', 50) / 2, self.w / 2) - 3

    # ------------------------------------------------------------------ primitives
    def add(self, **o):
        self.objs.append(o)
        return o

    def sdf(self, kind, params, bmin, bmax, voxel=0.4):
        key = hashlib.md5(json.dumps([kind, params], sort_keys=True).encode()).hexdigest()[:10]
        name = f'{kind}_{key}'
        self.jobs[name] = dict(kind=kind, params=params, bmin=bmin, bmax=bmax, voxel=voxel)
        return name

    def lathe(self, prof, mat, x0=0.0, d=1, segs=96, fillet=0.6, rot=(0, 0, 0), name=None, **kw):
        """Profile [(dx, r)] laid from x0 in direction d along X."""
        pr = [(x0 + d * dx, r) for dx, r in prof]
        return self.add(type='lathe', profile=pr, mat=mat, segs=segs, fillet=fillet, rot=list(rot), name=name, **kw)

    # ------------------------------------------------------------------ forks
    def fork_geom(self, dc=None, w=None):
        dc, w = dc or self.dc, w or self.w
        if getattr(self, 'slim', False):
            return dict(dc=dc, w=w, te=0.34 * dc + 1.5, ew=dc + 9.0, xb=0.62 * dc)
        # catalog weld / slip yokes: the lug is an eye about 1.7 cap diameters across, on arms a bit longer than a cap
        return dict(dc=dc, w=w, te=0.36 * dc + 2.5, ew=1.62 * dc + 3.0, xb=0.82 * dc)

    def fork_mesh(self, body_r, body_len, flange=None, dc=None, w=None, tube=True, saddle=False):
        """Fork whose body ends in a round neck of radius body_r at x = xb + body_len (local frame)."""
        g = self.fork_geom(dc, w)
        dc, w, ew, xb = g['dc'], g['w'], g['ew'], g['xb']
        x_end = xb + body_len
        st = [(0.45 * xb, w / 2 - 0.8, ew / 2 - 0.6),
              (xb + 0.42 * body_len, lerp(w / 2 - 0.8, body_r, 0.45), lerp(ew / 2, body_r, 0.6)),
              (xb + 0.80 * body_len, body_r * 1.005, body_r * 1.005),
              (x_end, body_r, body_r)]
        g['body'] = [list(map(float, s)) for s in st]
        if flange:
            g['flange'] = flange
        if saddle:
            g['saddle'] = True
        reach = max(w / 2, body_r, (flange or {}).get('r', 0), (flange or {}).get('r_bc', 0) + (flange or {}).get('r_lobe', 0)) + 2
        xmax = max(x_end, (flange or {}).get('x', 0) + (flange or {}).get('t', 0)) + 1
        return self.sdf('fork', g, [-ew / 2 - 2, -reach, -reach], [xmax, reach, reach], 0.35 if dc < 40 else 0.45)

    @staticmethod
    def bore_d(opt, t, default):
        """Depth of the centre opening in a flange face, from what the photo shows (through / recess / solid)."""
        return {'through': t + 14.0, 'recess': 0.8 * t, 'solid': 0.0}.get(opt.get('bore'), default)      # solid: no centre cut

    def place_fork(self, mesh, xc, outward, axis_z, mat=None, extra_rot=0.0, face_x=None):
        """xc: cross centre; outward: body points away from the shaft centre (+1 right end/outboard, -1).
        face_x: shaft x of a flange mating face, left as bare machined metal on a painted forging."""
        rx = self.phase + (90 if axis_z else 0) + extra_rot
        fm = dict(mat='machined_face', x=face_x, dir=outward) if face_x is not None and (mat or self.yoke_mat) in ('forged', 'cast_bare') else None
        self.add(type='ply', file=mesh, mat=mat or self.yoke_mat, loc=[xc, 0, 0], rot=[rx, 0, 0],
                 mirror=(outward < 0), decimate=0.4, face_mat=fm)

    def joint(self, xc, free_caps=False, cap_mat=None, free_axis='z', cross_mat='steel_dark', free_mat=None):
        """Cross + bearing caps + seals + snap rings at x = xc (Y arms in the tube yoke, Z arms outboard)."""
        dc, w = self.dc, self.w
        g = self.fork_geom()
        te = g['te']
        lc = te + 1.5
        cr = self.sdf('cross', dict(dc=dc, w=w, cap_len=lc), [-dc, -w / 2, -w / 2], [dc, w / 2, w / 2], 0.3)
        self.add(type='ply', file=cr, mat=cross_mat, loc=[xc, 0, 0], rot=[self.phase, 0, 0], decimate=0.5)
        cap = [(w / 2 - lc, 0), (w / 2 - lc, dc / 2 - 0.5), (w / 2 + 0.4, dc / 2), (w / 2 + 0.9, dc / 2 - 0.9),
               (w / 2 + 1.1, dc / 2 * 0.55), (w / 2 + 1.0, 0)]
        seal = [(w / 2 - lc - 2.6, dc / 2 - 1.5), (w / 2 - lc - 2.6, dc / 2 + 1.0), (w / 2 - lc + 0.8, dc / 2 + 1.0),
                (w / 2 - lc + 0.8, dc / 2 - 1.5)]
        snap = [(w / 2 - 0.2, dc / 2 - 0.3), (w / 2 - 0.2, dc / 2 + 2.2), (w / 2 + 1.0, dc / 2 + 2.2), (w / 2 + 1.0, dc / 2 - 0.3)]
        # (arm angle around X in the YZ plane, outboard?)
        for k in range(4):
            ang = self.phase + 90 * k
            outboard = (k % 2 == 1) if free_axis == 'z' else (k % 2 == 0)
            rot = [ang, 0, 90]       # lathe X -> +Y, then spin about X
            cm = (free_mat or 'cap') if (outboard and free_caps) else (cap_mat or self.cap_mat)   # loose caps: bare steel unless sprayed
            self.add(type='lathe', profile=cap, mat=cm, rot=rot, order='ZYX', loc=[xc, 0, 0], segs=48, fillet=0.5)
            self.add(type='lathe', profile=seal, mat='seal', rot=rot, order='ZYX', loc=[xc, 0, 0], segs=48, fillet=0.4)
            if not (outboard and free_caps):
                self.add(type='ring', r_in=dc / 2 - 0.2, r_out=dc / 2 + 2.0, x0=w / 2 - 0.1, x1=w / 2 + 0.9,
                         a0=25, a1=335, mat=self.ret_mat, rot=rot, order='ZYX', loc=[xc, 0, 0], segs=48)
        # grease zerk between two arms
        z = [(0.42 * dc, 0), (0.42 * dc, 3.6), (0.42 * dc + 4, 3.6), (0.42 * dc + 4, 2.0), (0.42 * dc + 7.5, 2.0),
             (0.42 * dc + 8.2, 1.3), (0.42 * dc + 8.6, 0)]
        self.add(type='lathe', profile=z, mat='zinc', rot=[self.phase + 45, 0, 90], order='ZYX', loc=[xc, 0, 0], segs=24, fillet=0.3)

    def weld_bead(self, xw, r, alu=False):
        b = [(-3.6, r - 0.6), (-2.6, r + 0.9), (-0.6, r + 1.7), (0.0, r + 1.8), (0.6, r + 1.7), (2.6, r + 0.9), (3.6, r - 0.6)]
        self.lathe(b, 'weld_alu' if alu else 'weld', xw, segs=128, fillet=0.0)

    # ------------------------------------------------------------------ tube yoke (welded to the tube end)
    def tube_yoke(self, xw, d):
        """Tube yoke whose neck meets the tube at xw; d = +1 when the joint is to the right of xw. Returns cross x."""
        g = self.fork_geom()
        body_len = 1.05 * self.dc + max(0.0, (self.R - self.w / 2)) * 0.6
        neck = 0.28 * self.dc
        rn = self.R - 2.2
        mesh = self.fork_mesh(rn, body_len + neck)
        xc = xw + d * (g['xb'] + body_len + neck)
        # machined shoulder that sits in the tube (the bead covers the joint)
        self.lathe([(-4, self.R - 0.6), (0, self.R - 0.6), (2.5, rn + 0.2)], self.yoke_mat, xw, d, fillet=0.4)
        self.place_fork(mesh, xc, -d, axis_z=False)
        self.weld_bead(xw, self.R - 0.3, self.alu)
        return xc

    # ------------------------------------------------------------------ ends (built outward from weld xw, direction d)
    def end(self, kind, xw, d, opt):
        if opt.get('yoke_mat') or opt.get('cap_mat') or opt.get('retainer_mat'):
            # finishes read from this end's photo override the shaft-wide defaults for this end only
            keep = (self.yoke_mat, self.cap_mat, self.ret_mat)
            self.yoke_mat, self.cap_mat, self.ret_mat = (opt.get('yoke_mat', keep[0]), opt.get('cap_mat', keep[1]),
                                                         opt.get('retainer_mat', keep[2]))
            try:
                return self.end(kind, xw, d, dict({k: v for k, v in opt.items() if k not in ('yoke_mat', 'cap_mat', 'retainer_mat')},
                                                 _caps_seen='cap_mat' in opt, _ret_seen='retainer_mat' in opt))
            finally:
                self.yoke_mat, self.cap_mat, self.ret_mat = keep
        if opt.get('series'):
            # this end uses a different joint size than the rest of the shaft (e.g. a big double cardan)
            keep = (self.dc, self.w)
            self.dc, self.w = SERIES[opt['series']]
            try:
                return self.end(kind, xw, d, {k: v for k, v in opt.items() if k != 'series'})
            finally:
                self.dc, self.w = keep
        if kind == 'dc':
            # double cardan (CV head): tube yoke holds cross 1 on Y; the centring yoke holds BOTH crosses on Z
            # (ears in phase); the outer yoke holds cross 2 on Y again.
            self.slim = True          # CV-head yokes have slim ears that tuck inside the centre yoke
            xc1 = self.tube_yoke(xw, d)
            g = self.fork_geom()
            self.slim = False
            # centre-to-centre of the two crosses: catalog H-yoke dimension for this joint series
            s = opt.get('dc_span', DC_SPAN.get(next((k for k, v in SERIES.items() if v == (self.dc, self.w)), ''), 2.6 * self.dc))
            re = g['ew'] / 2 + 1.0
            # broad saddle between the two walls, scooped where the outer yokes' ears swing (catalog CV heads)
            cp = dict(s=s, dc=self.dc, w=self.w, ring_len=round(s + 0.2 * self.dc, 2), scoop_r=round(re + 2.0, 2), waist=0.0)
            rr = self.w / 2 + 3
            er = 0.76 * self.dc + 1.5
            coup = self.sdf('h_yoke', cp, [-s / 2 - er - 3, -rr, -rr], [s / 2 + er + 3, rr, rr], 0.3 if self.dc < 40 else 0.4)
            self.add(type='ply', file=coup, mat=self.yoke_mat, loc=[xc1 + d * s / 2, 0, 0], rot=[self.phase, 0, 0],
                     mirror=(d < 0), decimate=0.45)
            xc = xc1 + d * s
            outer = opt.get('dc_outer', 'flange_round')
            painted = opt.get('painted', False)      # assembled shafts are sprayed after assembly: everything black
            seen = opt.get('_caps_seen')          # cap finish read from the photo wins over the sprayed-assembly default
            cm = self.cap_mat if seen else ('forged' if painted else opt.get('cap_mat'))
            xm = 'forged' if painted else 'steel_dark'
            self.joint(xc1, cap_mat=cm, cross_mat=xm)
            n0 = len(self.objs)
            self.joint(xc, free_caps=(outer == 'caps'), cap_mat=cm, free_axis='y', cross_mat=xm, free_mat='forged' if painted else None)
            flop = opt.get('flop', 0)
            if flop:   # the free cross hangs turned about the centre yoke's cap axis, as in the catalog photos
                ph = math.radians(self.phase)
                for o in self.objs[n0:]:
                    o['post'] = dict(origin=[xc, 0, 0], axis=[0, -math.sin(ph), math.cos(ph)], angle=-d * flop)
            self.marks.setdefault('dc', []).append(xc1 + d * s / 2)
            # machined spot faces + copper inside clips on the centre yoke's four caps and the tube yoke's two
            ph = self.phase
            for xcc, ang0 in ((xc1, 90), (xc, 90), (xc1, 0)):
                for k in (0, 180):
                    rot = [ph + ang0 + k, 0, 90]
                    self.add(type='ring', r_in=self.dc / 2 + 0.3, r_out=0.72 * self.dc, x0=self.w / 2 - 0.3, x1=self.w / 2 + 0.25,
                             mat='machined' if (not painted or (seen and cm == 'cap')) else 'forged', rot=rot, order='ZYX', loc=[xcc, 0, 0], segs=48)
                    self.add(type='ring', r_in=0.24 * self.dc, r_out=0.33 * self.dc, x0=self.w / 2 + 0.9, x1=self.w / 2 + 1.7,
                             a0=40, a1=320, mat='cap_bronze' if (not painted or opt.get('_ret_seen')) else 'forged', rot=rot, order='ZYX', loc=[xcc, 0, 0], segs=40)
            if outer == 'caps':
                return xc + d * (self.w / 2 + 1)
            # outer yoke: ears on Y (same as the tube yoke), body out to a flange or slip barrel
            w = self.w
            if outer == 'slip':
                rb = opt.get('barrel_r', 0.34 * w)
                lb = opt.get('barrel_len', 1.3 * w)
                body_len = 0.95 * self.dc
                mesh = self.fork_mesh(rb * 1.06, body_len + 4)
                self.place_fork(mesh, xc, d, axis_z=False, mat=opt.get('slip_mat'))
                x0 = xc + d * (g['xb'] + body_len - 2)
                ri = rb * 0.74          # splined bore, open at the end
                prof = [(0, rb * 1.06), (6, rb * 1.06), (9, rb), (lb - 1.5, rb), (lb, rb - 1.2), (lb, ri + 1.4),
                        (lb - 1.6, ri), (lb - min(48.0, lb * 0.5), ri), (lb - min(48.0, lb * 0.5), 0)]
                self.lathe(prof, opt.get('barrel_mat', 'machined'), x0, d, segs=128, fillet=0.5)
                dep = min(48.0, lb * 0.5)
                xa, xb_ = x0 + d * (lb - dep + 0.5), x0 + d * (lb - 3.0)
                self.add(type='ispline', x0=min(xa, xb_), x1=max(xa, xb_), r_out=ri + 0.4, r_root=ri - 0.15,
                         r_tip=ri * 0.875, teeth=opt.get('teeth', 30), mat='machined')
                return x0 + d * lb
            if outer == 'yoke':
                # short end yoke: ears + a stubby hub (bolts to the transfer-case flange / yoke)
                rh = opt.get('hub_r', 0.30 * w)
                body_len = 0.75 * self.dc
                mesh = self.fork_mesh(rh, body_len + 4)
                self.place_fork(mesh, xc, d, axis_z=False)
                x0 = xc + d * (g['xb'] + body_len)
                lh = opt.get('hub_len', 0.22 * w)
                self.lathe([(-2, rh), (lh - 2, rh), (lh, rh - 2), (lh, rh * 0.5), (lh - 4, rh * 0.5), (lh - 4, 0)], self.yoke_mat, x0, d,
                           segs=96, fillet=1.0)
                return x0 + d * lh
            t = opt.get('flange_t', 0.30 * self.dc + 0.5)      # thin plate flange, as on the catalog CV heads
            x_fl = g['xb'] + 0.30 * self.dc
            rf = opt.get('flange_r', 0.50 * w)
            if outer == 'flange_lobed':
                fl = dict(kind='lobed', x=x_fl, t=t, n=4, r_core=0.40 * w, r_bc=0.50 * w, r_lobe=0.16 * w,
                          r_hole=0.062 * w, phase=45, k=12.0, pilot_r=0.26 * w, pilot_d=self.bore_d(opt, t, t + 14.0))
            else:
                fl = dict(kind='round', x=x_fl, t=t, n=opt.get('bolts', 4), r=rf, r_bc=rf - 0.12 * w,
                          r_hole=0.055 * w, phase=45, pilot_r=0.24 * w, pilot_d=self.bore_d(opt, t, t + 14.0))
            mesh = self.fork_mesh(0.3 * w, 0.30 * self.dc + 2, flange=fl)
            self.place_fork(mesh, xc, d, axis_z=False, mat=opt.get('flange_mat'), face_x=None if opt.get('face') == 'painted' else xc + d * (x_fl + t))
            return xc + d * (x_fl + t)
        else:
            xc = None
        if kind in ('slip', 'flange', 'caps', 'flange_lobed', 'flange_round', 'endyoke', 'slip_outer'):
            if xc is None:
                xc = self.tube_yoke(xw, d)
                self.joint(xc, free_caps=(kind == 'caps'), cap_mat=opt.get('cap_mat'))
            kind = 'slip' if kind == 'slip_outer' else kind
            g = self.fork_geom()
            if kind == 'caps':
                return xc + d * (self.w / 2 + 1)
            if kind == 'slip':
                rb = opt.get('barrel_r', 0.36 * self.w)
                lb = opt.get('barrel_len', 1.75 * self.w)
                body_len = 0.95 * self.dc
                mesh = self.fork_mesh(rb * 1.06, body_len + 4)
                self.place_fork(mesh, xc, d, axis_z=True, mat=opt.get('slip_mat'))
                x0 = xc + d * (g['xb'] + body_len - 2)
                bmat = opt.get('barrel_mat', 'machined')
                ri = rb * 0.74          # splined bore, open at the end
                prof = [(0, rb * 1.06), (6, rb * 1.06), (9, rb), (lb - 1.5, rb), (lb, rb - 1.2), (lb, ri + 1.4),
                        (lb - 1.6, ri), (lb - min(48.0, lb * 0.5), ri), (lb - min(48.0, lb * 0.5), 0)]
                self.lathe(prof, bmat, x0, d, segs=128, fillet=0.5, name='slip_barrel')
                # splined bore seen from the open end: internal teeth from just inside the mouth to the bore floor
                dep = min(48.0, lb * 0.5)
                xa, xb_ = x0 + d * (lb - dep + 0.5), x0 + d * (lb - 3.0)
                self.add(type='ispline', x0=min(xa, xb_), x1=max(xa, xb_), r_out=ri + 0.4, r_root=ri - 0.15,
                         r_tip=ri * 0.875, teeth=opt.get('teeth', 30), mat='machined')
                self.marks['slip_end'] = x0 + d * lb
                return x0 + d * lb
            if kind in ('flange', 'flange_round', 'flange_lobed'):
                lobed = kind == 'flange_lobed' or opt.get('lobed')
                w = self.w
                t = opt.get('flange_t', 0.38 * self.dc + 1)
                x_fl = g['xb'] + 0.30 * self.dc
                if lobed:
                    fl = dict(kind='lobed', x=x_fl, t=t, n=4, r_core=0.42 * w, r_bc=0.52 * w, r_lobe=0.165 * w,
                              r_hole=0.065 * w, phase=45, k=12.0, pilot_r=0.27 * w, pilot_d=self.bore_d(opt, t, 0.8 * t))
                else:
                    rf = opt.get('flange_r', 0.56 * w)
                    fl = dict(kind='round', x=x_fl, t=t, n=opt.get('bolts', 4), r=rf, r_bc=rf - 0.13 * w,
                              r_hole=0.058 * w, phase=45, pilot_r=0.26 * w, pilot_d=self.bore_d(opt, t, 0.8 * t))
                mesh = self.fork_mesh(0.3 * w, 0.30 * self.dc + 2, flange=fl)
                self.place_fork(mesh, xc, d, axis_z=True, mat=opt.get('flange_mat'), face_x=None if opt.get('face') == 'painted' else xc + d * (x_fl + t))
                if opt.get('studs'):
                    # threaded studs standing out of the mating face, one per hole
                    xs = xc + d * (x_fl + t)
                    for i in range(fl['n']):
                        a = math.radians(self.phase + 90 + fl['phase'] + i * 360.0 / fl['n'])
                        cy, cz = fl['r_bc'] * math.cos(a), fl['r_bc'] * math.sin(a)
                        rs_ = fl['r_hole'] * 0.92
                        L_ = 0.21 * w
                        self.add(type='ring', r_in=0.0, r_out=rs_, x0=min(-2 * d, L_ * d), x1=max(-2 * d, L_ * d), mat='zinc_dark',
                                 loc=[xs, cy, cz], segs=20)
                    return xs + d * (0.21 * w + 1.2)
                return xc + d * (x_fl + t)
        if kind == 'sleeve':
            # smooth hollow sleeve straight out of the tube (slides over a splined shaft), optional short ribbed boot on its end
            R = self.R
            rs = opt.get('sleeve_r', 0.80 * R)
            L = opt.get('len', 3.0 * R)
            fin = 'machined' if opt.get('finish', 'bright') == 'bright' else self.yoke_mat
            self.weld_bead(xw, R - 0.3, self.alu)
            self.lathe([(-6, R - 1.2), (0, R - 0.4), (5, R - 0.4), (11, rs)], self.yoke_mat, xw, d, segs=96, fillet=1.2)
            ri = rs - 4.0
            self.lathe([(9, rs - 1), (11, rs), (L - 1.2, rs), (L, rs - 1.0), (L, ri + 0.8), (L - 1.0, ri), (L - 40, ri), (L - 40, 0)],
                       fin, xw, d, segs=128, fillet=0.4, name='sleeve')
            if opt.get('boot'):
                lb = min(0.45 * L, 2.0 * rs + 20)
                b0 = L - lb + 3 if opt.get('boot_at', 'end') == 'end' else 13
                n = 4
                bp = [(b0, rs + 0.4), (b0, rs + 3.0)]
                st = (lb - 10) / n
                for i in range(n):
                    bp += [(b0 + 3 + i * st + st * 0.3, rs + 8.5), (b0 + 3 + i * st + st * 0.8, rs + 3.6)]
                bp += [(b0 + lb - 6, rs + 6.5), (b0 + lb, rs + 6.5), (b0 + lb, rs + 0.6), (b0 + lb - 5, rs + 0.4)]
                self.lathe(bp, 'rubber', xw, d, segs=96, fillet=1.2)
                return xw + d * max(L, b0 + lb)
            return xw + d * L
        if kind == 'stub':
            if opt.get('cb') and d > 0:
                # support bearing on the shaft just before the splined stub (end of one section of a multi-piece shaft)
                return self._cb_core(xw, dict({'joint': 'end_stub'}, **dict(opt['cb'], stub_len=opt.get('stub_len', 1.2 * self.w))))
            # splined stub welded into the tube end (slides into a transfer case / slip yoke)
            R = self.R
            rs = opt.get('stub_r', 0.20 * self.w)
            lc = opt.get('cone_len', 0.9 * R)
            ls = opt.get('stub_len', 1.4 * self.w)
            self.weld_bead(xw, R - 0.3, self.alu)
            prof = [(-8, R - 1.2), (0, R - 0.4), (lc * 0.25, R - 1.0), (lc, rs + 4), (lc + 12, rs + 4), (lc + 14, rs + 1.5)]
            self.lathe(prof, self.yoke_mat, xw, d, segs=96, fillet=1.5)
            x0 = xw + d * (lc + 13)
            self.add(type='spline', x0=min(x0, x0 + d * ls), x1=max(x0, x0 + d * ls), r_root=rs - 1.3, r_tip=rs,
                     teeth=opt.get('teeth', 27), chamfer=1.4, mat=opt.get('spline_mat', 'machined'),
                     mirror=(d < 0), loc=[0, 0, 0]) if d > 0 else \
                self.add(type='spline', x0=-x0, x1=-x0 + ls, r_root=rs - 1.3, r_tip=rs, teeth=opt.get('teeth', 27),
                         chamfer=1.4, mat=opt.get('spline_mat', 'machined'), mirror=True)
            return x0 + d * ls
        if kind == 'stub_uj':
            return self.stub_uj_end(xw, d, opt)
        if kind == 'rigid_flange':
            return self.rigid_flange_end(xw, d, opt)
        if kind == 'cv_can':
            return self.cv_can_end(xw, d, opt)
        if kind in ('cv', 'cv_boot'):
            return self.cv_end(xw, d, opt)
        if kind == 'flex':
            return self.flex_end(xw, d, opt)
        raise ValueError(kind)

    def boot(self, x0, x1, r0, r1, ribs=5):
        """Ribbed rubber boot from x0 (radius r0) to x1 (radius r1), x1 > x0."""
        L = x1 - x0
        ribs = max(3, min(9, ribs))
        prof = [(0, max(r0 - 1.5, 1)), (2.5, r0 + 1.0)]
        step = (L - 9) / ribs
        for i in range(ribs):
            rr = lerp(r0, r1, (i + 0.5) / ribs)
            prof += [(4.5 + i * step + step * 0.25, rr + 3.2), (4.5 + i * step + step * 0.75, rr - 1.6)]
        prof += [(L - 2.5, r1 + 1.0), (L, max(r1 - 1.5, 1))]
        self.lathe(prof, 'rubber', x0, 1, segs=96, fillet=1.3)

    def mirrored(self, n0, x_at):
        """Mirror every object added since index n0 about the plane x = x_at (used to build a left-hand variant)."""
        for o in self.objs[n0:]:
            o['mirror_x_at'] = x_at

    def stub_uj_end(self, xw, d, opt):
        """Tube yoke, u-joint, then a yoke shaft with a splined stub (optional rubber boot)."""
        xc = self.tube_yoke(xw, d)
        self.joint(xc, cap_mat=opt.get('cap_mat'))
        g = self.fork_geom()
        rs = opt.get('stub_r', 0.19 * self.w)
        ls = opt.get('stub_len', 1.2 * self.w)
        n0 = len(self.objs)
        body_len = 0.9 * self.dc
        mesh = self.fork_mesh(rs * 1.35, body_len + 4)
        self.place_fork(mesh, xc, 1, axis_z=True)
        x0 = xc + g['xb'] + body_len
        self.lathe([(-2, rs * 1.35), (10, rs * 1.35), (14, rs + 0.6)], self.yoke_mat, x0, 1, fillet=1.0)
        sh = 0.0
        if opt.get('shield') in ('gold', 'silver'):
            # stamped dust shield behind the stub: wide lip against the yoke, cup open toward the spline tip
            rc, dep = 0.60 * self.w, 0.26 * self.w
            self.lathe([(0, rs + 1), (0, rc + 9), (1.5, rc + 9), (1.5, rc), (dep, rc), (dep, rc - 1.5), (3, rc - 1.5), (3, rs + 1)],
                       'zinc_gold' if opt['shield'] == 'gold' else 'zinc', x0 + 1, 1, segs=128, fillet=0.5)
            self.lathe([(3, rs + 1), (3, rs + 11), (8, rs + 11), (8, rs + 1)], 'seal', x0 + 1, 1, segs=96, fillet=1.0)
            # smooth shoulder from inside the cup to a little past its mouth; the teeth start after it
            sh = max(dep + 4.0, dep - 6.0 + opt.get('shoulder_len', 0.12 * self.w + 6.0))     # shoulder as read past the cup mouth
            self.lathe([(8, rs + 0.6), (10 + sh, rs + 0.6), (10 + sh, rs - 1)], opt.get('spline_mat', 'machined'), x0, 1, fillet=0.4)
        nose = min(0.34 * rs, 0.2 * ls)          # the turned nose is part of the read tip-to-shoulder length
        self.add(type='spline', x0=x0 + 10 + sh, x1=x0 + 10 + sh + ls - nose, r_root=rs - 1.3, r_tip=rs, teeth=opt.get('teeth', 27),
                 chamfer=1.4, nose=nose, mat=opt.get('spline_mat', 'machined'))
        if opt.get('boot'):
            self.boot(x0 + 6, x0 + 6 + ls * 0.6, rs * 1.5, rs + 3, 5)
        ls += sh
        tip = x0 + 10 + ls
        if d < 0:
            self.mirrored(n0, xc)
            tip = 2 * xc - tip
        return tip

    def rigid_flange_end(self, xw, d, opt):
        """Flange fixed straight to the tube end (no u-joint): swaged neck + round disc with bolt holes."""
        R = self.R
        if opt.get('outline') in ('two_ear', 'three_arm'):
            # forged flange with 2 opposite ears (or 3 arms) and a machined pilot nose, welded straight to the tube
            na = 2 if opt['outline'] == 'two_ear' else 3
            rbc = opt.get('ear_r', max(1.35 * R, 46.0))
            t = 13.0
            fy = self.sdf('flex_yoke', dict(R=rbc, t=t, r_arm=13.5 if na == 2 else 11.5, r_bc=rbc, r_hub=R * 0.70, r_hole=6.2,
                                            neck=[[t - 2, R * 0.66], [t + 8, R * 0.66], [t + 16, R - 0.4], [t + 22, R - 0.4]],
                                            phase=90, k=12.0, r_pilot=1.0, n=na),
                          [-1, -rbc - 16, -rbc - 16], [t + 23, rbc + 16, rbc + 16], 0.3)
            xf = xw + d * (t + 22)
            self.weld_bead(xw, R - 0.3, self.alu)
            self.add(type='ply', file=fy, mat=opt.get('flange_mat', self.yoke_mat), loc=[xf, 0, 0], rot=[self.phase, 0, 0],
                     mirror=(d > 0), decimate=0.45)
            rn = 0.36 * R
            self.lathe([(-2, rn + 3), (10, rn + 3), (12, rn), (20, rn), (21, rn - 1.2), (21, rn - 4), (6, rn - 4), (6, 0)],
                       'machined', xf, d, segs=96, fillet=0.5)
            return xf + d * 21
        rf = opt.get('flange_r', max(1.25 * R, 44.0))
        t = opt.get('flange_t', 11.0)
        ln = opt.get('neck_len', 0.9 * R)
        self.weld_bead(xw, R - 0.3, self.alu)
        hub = 0.62 * R
        prof = [(-6, R - 1.0), (0, R - 0.4), (ln * 0.35, R * 0.8), (ln, hub), (ln + 6, hub), (ln + 6, rf), (ln + 6 + t, rf),
                (ln + 6 + t, hub * 0.55), (ln + t, hub * 0.55), (ln + t, 0)]
        self.lathe(prof, opt.get('flange_mat', self.yoke_mat), xw, d, segs=128, fillet=1.2)
        xf = xw + d * (ln + 6 + t)
        for i in range(opt.get('bolts', 6)):
            a = math.radians(self.phase + i * 360 / opt.get('bolts', 6))
            self.add(type='ring', r_in=0.0, r_out=4.6, x0=-0.4, x1=0.6, mat='steel_dark',
                     loc=[xf, (rf - 9) * math.cos(a), (rf - 9) * math.sin(a)], segs=24)
        return xf

    def cv_can_end(self, xw, d, opt):
        """Compact CV joint: metal can / stepped disc on a short neck, small dust boot only."""
        R = self.R
        rc = opt.get('can_r', max(1.2 * R, 42.0))
        lcan = opt.get('can_len', 0.75 * rc)
        rs = opt.get('neck_r', max(0.42 * R, 12.0))
        ln = opt.get('neck_len', 1.0 * R)
        self.weld_bead(xw, R - 0.3, self.alu)
        sw = min(0.55 * R, 0.4 * ln)          # short swage off the tube, then a parallel neck up to the can
        self.lathe([(-6, R - 1.0), (0, R - 0.4), (sw, rs + 1.0), (ln + 8, rs + 1.0)], self.yoke_mat, xw, d, fillet=2.0)
        x0 = xw + d * ln
        if opt.get('boot', True):
            small = [(0, rs + 1), (3, rs + 5), (9, rc * 0.55), (14, rc * 0.62), (16, rc * 0.5)]
            self.lathe(small, 'rubber', x0 - d * 12, d, segs=96, fillet=1.5)
        cm = opt.get('can_mat', 'zinc')
        xf = x0 + d * lcan
        if opt.get('nose', False):
            can = [(0, rc * 0.5), (0, rc * 0.80), (4, rc * 0.86), (lcan * 0.35, rc * 0.86), (lcan * 0.38, rc), (lcan * 0.8, rc),
                   (lcan * 0.84, rc * 0.93), (lcan, rc * 0.93), (lcan, rc * 0.45), (lcan - 5, rc * 0.45), (lcan - 5, 0)]
            self.lathe(can, cm, x0, d, segs=128, fillet=0.8)
            xface, rb = xf, rc * 0.74
            # splined nose sticking out of the can face (front-axle / transfer-case CVs)
            rn = max(10.0, 0.30 * rc)
            ln_ = opt.get('nose_len', 0.55 * rc)
            self.lathe([(-2, rn + 3), (6, rn + 3), (8, rn), (ln_ - 2, rn), (ln_, rn - 1.5), (ln_, 0)], 'steel_dark', xf, d,
                       segs=96, fillet=0.6)
            xf = xf + d * ln_
        else:
            # flanged can as photographed: slim body, wide bolt flange with a black gasket line, domed dust cap on the face
            g0, g1, fp = (lcan * 0.50, lcan * 0.80, lcan * 0.86) if opt.get('band') == 'dark' else (lcan * 0.60, lcan * 0.70, lcan * 0.86)
            can = [(0, rc * 0.45), (0, rc * 0.70), (3, rc * 0.75), (lcan * 0.44, rc * 0.75), (lcan * 0.46, rc), (g0, rc),
                   (g0, rc * 0.93), (g1, rc * 0.93), (g1, rc), (fp, rc), (fp, rc * 0.79), (fp + rc * 0.05, rc * 0.76),
                   (fp + rc * 0.13, rc * 0.60), (fp + rc * 0.17, rc * 0.34), (fp + rc * 0.18, 0)]
            if opt.get('mouth') in ('internal_spline', 'smooth_open') or opt.get('thread'):
                # open collar instead of the dust cap: bore (splined when the photo shows teeth), threaded outside when read
                rco, lco = rc * 0.52, rc * 0.42
                rbo = rco * 0.72
                can = can[:-5] + [(fp, rco + 2.5), (fp + 2.5, rco), (fp + lco - 1, rco), (fp + lco, rco - 1), (fp + lco, rbo + 1),
                                  (fp + lco - 1, rbo), (fp - lcan * 0.3, rbo), (fp - lcan * 0.3, 0)]
                if opt.get('thread'):
                    n = int(lco / 2.2)
                    for k in range(n):
                        xk = fp + 4 + k * 2.2
                        self.add(type='ring', r_in=rco - 0.3, r_out=rco + 0.7, x0=-0.5, x1=0.5, mat=cm, loc=[x0 + d * xk, 0, 0], segs=96)
                if opt.get('mouth') == 'internal_spline':
                    xa, xb_ = x0 + d * (fp - lcan * 0.3 + 0.5), x0 + d * (fp + lco - 3)
                    self.add(type='ispline', x0=min(xa, xb_), x1=max(xa, xb_), r_out=rbo + 0.4, r_root=rbo - 0.15, r_tip=rbo * 0.875,
                             teeth=opt.get('teeth', 28), mat='machined')
            self.lathe(can, cm, x0, d, segs=128, fillet=0.8)
            self.lathe([(g0 + 0.2, rc * 0.92), (g0 + 0.2, rc * 0.992), (g1 - 0.2, rc * 0.992), (g1 - 0.2, rc * 0.92)], 'rubber',
                       x0, d, segs=128, fillet=0.3)
            xface, rb = x0 + d * fp, rc * 0.895
            xf = x0 + d * (fp + (rc * 0.42 if (opt.get('mouth') in ('internal_spline', 'smooth_open') or opt.get('thread')) else rc * 0.18))
        if opt.get('outline') == 'square':
            # quad-prong / square bolt plate on the can (corners carry the holes)
            tp = max(8.0, 0.14 * rc)
            pl = self.sdf('sq_plate', dict(a=round(rc * 1.0, 2), t=round(tp, 2), r_corner=round(0.30 * rc, 2), r_bc=round(1.12 * rc, 2),
                                           r_hole=round(0.085 * rc, 2), r_in=round(rc * 0.70, 2)),
                          [-1, -1.45 * rc, -1.45 * rc], [tp + 1, 1.45 * rc, 1.45 * rc], 0.35)
            self.add(type='ply', file=pl, mat=cm, loc=[xface - d * tp if d > 0 else xface + tp, 0, 0], rot=[self.phase + 45, 0, 0],
                     decimate=0.5)
            return xf
        # bolt heads sit ON the flange face (never beyond it)
        nb = opt.get('bolts', 6)
        for i in range(nb):
            a = math.radians(self.phase + i * 360.0 / nb)
            if opt.get('bolt_heads'):       # bolted housing next to a centre bearing: hex heads standing proud of the flange
                self.add(type='hexnut', x0=0 if d > 0 else -7.0, length=7.0, af=min(13.0, rc * 0.24), mat='zinc_dark',
                         loc=[xface, rb * math.cos(a), rb * math.sin(a)])
                continue
            self.add(type='ring', r_in=0.0, r_out=min(3.8, rc * 0.075), x0=-0.6, x1=0.6, mat='steel_dark',
                     loc=[xface, rb * math.cos(a), rb * math.sin(a)], segs=20)
        return xf

    def cv_end(self, xw, d, opt):
        R = self.R
        Rh = opt.get('cv_r', 50.0)
        Lh = opt.get('cv_len', 34.0)
        rs = opt.get('cv_shaft_r', 13.0)
        self.weld_bead(xw, R - 0.3, self.alu)
        # tube-end adapter (swaged down to the CV shaft)
        lc = 0.8 * R
        prof = [(-8, R - 1.2), (0, R - 0.4), (lc * 0.3, R - 1.2), (lc, rs + 3), (lc + 6, rs)]
        self.lathe(prof, self.yoke_mat, xw, d, fillet=2.0)
        lboot = opt.get('boot_len', 62.0)
        xb0 = xw + d * (lc + 2)
        # convoluted boot from the shaft to the housing can
        nconv = opt.get('boot_ribs', 5)
        nk = opt.get('neck_len', 0.0)          # exposed shaft + clamp between the bellows and the can (read from the photo)
        rb0, rb1 = rs + 2.5, (rs + 11.0 if nk else Rh * 0.78)      # with a neck the bellows is narrow, nearly cylindrical
        bp = [(0, rs + 1.0), (3, rb0)]
        for i in range(nconv):
            t0 = 6 + i * (lboot - 14) / nconv
            rr = lerp(rb0 + 4, rb1, (i + 0.5) / nconv)
            bp += [(t0 + (lboot - 14) / nconv * 0.25, rr + 3.2), (t0 + (lboot - 14) / nconv * 0.75, rr - 1.8)]
        bp += [(lboot - 6, rb1 + 0.5), (lboot, rb1 + 0.5), (lboot, rs)]
        self.lathe(bp, 'rubber', xb0, d, segs=96, fillet=3.2 if nk else 1.6)
        # boot clamps
        self.lathe([(-2.5, rs + 1.6), (-2.5, rs + 3.4), (4.0, rs + 3.4), (4.0, rs + 1.6)], 'zinc', xb0 + d * 2, d, segs=64, fillet=0.4)
        # metal can + housing
        xh = xb0 + d * (lboot - 4)
        if nk:
            self.lathe([(0, rs + 1.0), (nk + 6, rs + 1.0)], 'machined', xh, d, segs=64, fillet=0.3)
            self.lathe([(-1, rs + 1.6), (-1, rs + 3.6), (6, rs + 3.6), (6, rs + 1.6)], 'zinc', xh + d * 2, d, segs=64, fillet=0.4)
            xh = xh + d * nk
            can = [(0, rs + 1.5), (2, Rh * 0.50), (10, Rh * 0.93), (16, Rh * 0.98), (16, Rh * 0.6)]
        else:
            can = [(0, rb1 - 0.5), (2, rb1 + 1.2), (10, Rh * 0.93), (16, Rh * 0.98), (16, Rh * 0.6)]
        self.lathe(can, 'zinc', xh, d, segs=128, fillet=1.0)
        hous = self.sdf('cv_housing', dict(R=Rh, L=Lh, n=opt.get('bolts', 6), r_bc=Rh * 0.80, r_hole=4.6,
                                           **({'solid': True} if opt.get('bore') == 'solid' else {})),
                        [-0.2 * Rh - 2 if opt.get('bore') == 'solid' else -1, -Rh - 1, -Rh - 1], [Lh + 1, Rh + 1, Rh + 1], 0.35)
        xface = xh + d * (16 + Lh)
        self.add(type='ply', file=hous, mat=opt.get('cv_mat', 'zinc'), loc=[xface, 0, 0], rot=[0, 0, 0],
                 mirror=(d > 0), decimate=0.45)
        self.marks['cv'] = xh
        return xface

    def flex_end(self, xw, d, opt):
        """Three-arm flange welded to the tube end with a machined pilot nose; the rubber flex disc either bolted on
        or, as PTI photographs them, lying loose on the table next to the end (disc_loose)."""
        R = self.R
        Rd = opt.get('disc_r', 53.0)                  # across-corners radius of the disc
        td = opt.get('disc_t', 22.0)
        corner = opt.get('disc_corner', 15.0)
        rbc = Rd - corner                             # bushing circle = yoke arm bolt circle
        self.weld_bead(xw, R - 0.3, self.alu)
        t = 12.0
        fy = self.sdf('flex_yoke', dict(R=Rd, t=t, r_arm=11.5, r_bc=rbc, r_hub=R * 0.66, r_hole=5.8,
                                        neck=[[t - 2, R * 0.66], [t + 8, R * 0.66], [t + 16, R - 0.4], [t + 22, R - 0.4]],
                                        phase=90, k=11.0, r_pilot=1.0),
                      [-1, -rbc - 14, -rbc - 14], [t + 23, rbc + 14, rbc + 14], 0.3)
        xf = xw + d * (t + 22)
        self.add(type='ply', file=fy, mat=self.yoke_mat, loc=[xf, 0, 0], rot=[self.phase, 0, 0], mirror=(d > 0), decimate=0.45)
        # machined pilot nose with its centring bush
        rn = opt.get('nose_r', min(0.27 * 2 * R, Rd * 0.3 - 1.5))
        ln = opt.get('nose_len', 0.45 * 2 * R)
        self.lathe([(-2, rn + 3.5), (0, rn + 3.5), (1.5, rn), (ln - 1.2, rn), (ln, rn - 1.2), (ln, rn * 0.62), (ln - 9, rn * 0.62), (ln - 9, 0)],
                   opt.get('pilot_mat', 'machined'), xf, d, segs=96, fillet=0.4, name='pilot_nose')
        self.lathe([(ln - 0.5, rn * 0.62), (ln - 0.5, rn * 0.40), (ln - 6, rn * 0.40), (ln - 6, rn * 0.62)], 'seal', xf, d, segs=64, fillet=0.3)
        disc = self.sdf('flex_disc', dict(R=Rd, t=td, corner=corner, r_center=max(rn + 1.5, Rd * 0.36), r_hole=8.4, pad_h=2.2,
                                          pad_r=corner * 0.82, edge=3.0),
                        [-td / 2 - 3, -Rd - 2, -Rd - 2], [td / 2 + 3, Rd + 2, Rd + 2], 0.25)
        tip = xf + d * ln
        if opt.get('disc') == 'none':
            pass
        elif opt.get('disc_loose', True):
            # lies flat on the table in front of the end, like the catalog photos
            self.loose.append(dict(disc=disc, x=xf - d * Rd * 0.35, Rd=Rd, td=td, rbc=rbc, d=d))
        else:
            xd = xf + d * (td / 2 + 0.5)
            self.add(type='ply', file=disc, mat='rubber_disc', loc=[xd, 0, 0], rot=[self.phase + 30, 0, 0], decimate=0.5)
            for i in range(6):
                a = math.radians(self.phase + 30 + i * 60)
                cy, cz = rbc * math.cos(a), rbc * math.sin(a)
                self.add(type='ring', r_in=5.6, r_out=8.3, x0=-td / 2 - 2.2, x1=td / 2 + 2.2, mat='zinc', loc=[xd, cy, cz], segs=32)
                if i % 2 == 1:
                    xo = td / 2 + 3.8 if d > 0 else -td / 2 - 3.8 - 7.5
                    self.add(type='hexnut', x0=xo, length=7.5, af=15.0, mat='zinc_dark', loc=[xd, cy, cz])
            tip = max(tip, xd + td / 2) if d > 0 else min(tip, xd - td / 2)
        self.marks['flex'] = xf
        return tip

    def place_loose(self):
        """Loose flex discs: flat on the floor (axis Z), in front of their shaft end (camera side, -Y)."""
        for L in self.loose:
            Rd, td, rbc = L['Rd'], L['td'], L['rbc']
            y = -(max(self.R, self.w / 2) + Rd + 30)
            z = self.zlow + td / 2 + 1.6
            self.add(type='ply', file=L['disc'], mat='rubber_disc', loc=[L['x'], y, z], rot=[0, -90, 0], decimate=0.55)
            for i in range(6):
                b = math.radians(i * 60)
                dx, dy = -rbc * math.sin(b), rbc * math.cos(b)
                self.add(type='ring', r_in=5.6, r_out=8.3, x0=-td / 2 - 2.2, x1=td / 2 + 2.2, mat='cap',
                         loc=[L['x'] + dx, y + dy, z], rot=[0, -90, 0], segs=40)
            self.marks.setdefault('loose', []).append([L['x'], y, Rd, L['d']])

    # ------------------------------------------------------------------ centre bearing joints
    def tele_joint(self, xw, opt):
        """Telescoping slip inside a one-piece shaft: tube A ends in a collar, a bare slip shaft, tube B starts with a
        swaged nose. Returns the x where tube B's full diameter starts."""
        if opt.get('flip'):
            # collar on the right-hand (thinner, sleeve) tube: build the mirror image
            n0 = len(self.objs)
            nt = len(self.marks.get('tele', []))
            keep = self.R
            self.R = opt.get('R_next', keep)
            xw2 = self.tele_joint(xw, dict(opt, flip=False, R_next=keep))
            self.R = keep
            mid = (xw + xw2) / 2
            self.mirrored(n0, mid)
            lst = self.marks.get('tele', [])
            for i in range(nt, len(lst)):
                lst[i] = 2 * mid - lst[i]
            return xw2
        R = self.R
        Rn = opt.get('R_next', R)
        lcol = opt.get('collar_len', 0.65 * 2 * R)
        rcol = opt.get('collar_r', R * 1.10)
        lsh = opt.get('shaft_len', 1.0 * 2 * R)
        rsh = opt.get('shaft_r', 0.30 * 2 * R)
        self.lathe([(-3, R - 0.3), (0, R), (2, rcol), (lcol - 2, rcol), (lcol, R * 0.75), (lcol, rsh)], self.yoke_mat, xw, 1,
                   segs=128, fillet=1.6, name='tele_collar')
        self.lathe([(lcol - 1, 0), (lcol - 1, rsh), (lcol + lsh + 6, rsh), (lcol + lsh + 6, 0)], opt.get('shaft_mat', 'steel_dark'),
                   xw, 1, segs=64, fillet=0.6)
        xn = xw + lcol + lsh
        nose = 0.35 * 2 * Rn
        self.lathe([(0, rsh + 1.5), (nose * 0.25, rsh + 3), (nose * 0.7, Rn * 0.9), (nose, Rn), (nose + 4, Rn)], self.tube_mat,
                   xn, 1, segs=128, fillet=2.0, name='tele_nose')
        if opt.get('boot'):
            self.boot(xw + lcol - 6, xn + nose * 0.5, rcol * 0.95, rsh + 5, 6)
        self.marks.setdefault('tele', []).append(xw + lcol)
        return xn + nose

    def cb_joint(self, xw, opt):
        """Centre-bearing zone. order='joint_first' builds the mirror image (joint, then bearing)."""
        if opt.get('order') == 'joint_first':
            n0 = len(self.objs)
            ncb, ncj = len(self.marks.get('cb', [])), len(self.marks.get('cb_joint', []))
            o2 = dict(opt, order='bearing_first', R_next=self.R)
            keep = self.R
            self.R = opt.get('R_next', keep)
            xw2 = self._cb_core(xw, o2)
            self.R = keep
            mid = (xw + xw2) / 2
            self.mirrored(n0, mid)
            for key, n in (('cb', ncb), ('cb_joint', ncj)):
                lst = self.marks.get(key, [])
                for i in range(n, len(lst)):
                    lst[i] = 2 * mid - lst[i]
            return xw2
        return self._cb_core(xw, opt)

    def _cb_core(self, xw, opt):
        if opt.get('yoke_mat') or opt.get('retainer_mat'):
            keep = (self.yoke_mat, self.ret_mat)
            self.yoke_mat, self.ret_mat = opt.get('yoke_mat', keep[0]), opt.get('retainer_mat', keep[1])
            try:
                return self._cb_core2(xw, {k: v for k, v in opt.items() if k not in ('yoke_mat', 'retainer_mat')})
            finally:
                self.yoke_mat, self.ret_mat = keep
        return self._cb_core2(xw, opt)

    def _cb_core2(self, xw, opt):
        """From the end of a tube at xw (going right): stub, centre bearing, end yoke / slip yoke, cross, next tube yoke.
        Returns the x of the next tube's weld."""
        R, w, dc = self.R, self.w, self.dc
        Rn = opt.get('R_next', R)
        if opt.get('joint') == 'dc':
            self.slim = True          # slim ears that tuck inside the H-yoke, as on the CV head
        ss = opt.get('slip_style')
        if ss:
            opt = dict(opt, slip=(ss != 'none'), spline_mat={'blue_spline': 'spline_blue'}.get(ss, 'machined'),
                       boot_cover=(ss == 'boot'))
        rs = opt.get('shaft_r', 0.18 * w if w < 90 else 0.20 * w)
        lc = opt.get('cone_len', 0.75 * R)
        self.weld_bead(xw, R - 0.3, self.alu)
        x_cb = xw + lc + 26 + opt.get('pre_extra', 0)
        prof = [(-8, R - 1.2), (0, R - 0.4), (lc * 0.2, R - 0.9), (lc, rs + 5), (lc + 8, rs + 5), (lc + 10, rs + 1.5),
                (x_cb - xw + 30, rs + 1.5), (x_cb - xw + 32, rs - 0.5)]
        self.lathe(prof, self.yoke_mat, xw, 1, fillet=2.0, name='cb_stub')
        if opt.get('pre_boot'):
            wc_ = opt.get('cushion_w', 40.0)
            b0, b1 = xw + lc * 0.55, x_cb - wc_ / 2 - 3
            self.boot(b0, b1, rs + 4.5, rs + 7.5, opt.get('pre_boot_ribs', 7))
            for xr, rr in ((b0 + 2.5, rs + 6.0), (b1 - 2.5, rs + 9.0)):
                self.lathe([(-2.2, rr - 0.8), (-2.2, rr + 1.4), (2.2, rr + 1.4), (2.2, rr - 0.8)], 'spline_blue', xr, 1, segs=96, fillet=0.8)
        # bearing + cushion + slingers + bracket
        ri, ro = rs + 1.5, rs + 15
        rcush = opt.get('cushion_r', ro + (0.24 if w < 90 else 0.34) * w)
        wc = opt.get('cushion_w', 40.0)
        self.lathe([(-10, ri), (-10, ri + 3), (10, ri + 3), (10, ri)], 'machined', x_cb - 0, 1, fillet=0.6)
        self.lathe([(-9, ri + 3), (-9, ro - 2.5), (9, ro - 2.5), (9, ri + 3)], 'seal', x_cb, 1, fillet=0.6)
        self.lathe([(-10, ro - 2.5), (-10, ro), (10, ro), (10, ro - 2.5)], 'machined', x_cb, 1, fillet=0.5)
        # rubber cushion as on the catalog bearings: fat outer roll, a deep annular groove in each side face, inner lip
        hc = rcush - ro
        half = [(wc / 2 - 3, ro), (wc / 2 - 1, ro + 0.16 * hc), (wc / 2 - 9, ro + 0.34 * hc), (wc / 2 - 9, ro + 0.56 * hc),
                (wc / 2, ro + 0.74 * hc), (wc / 2 - 2, rcush - 3), (wc / 2 - 6, rcush - 1)]
        cush = [(-x, r) for x, r in half] + [(x, r) for x, r in reversed(half)]
        self.lathe(cush, 'rubber', x_cb, 1, segs=96, fillet=2.0)
        for s in (-1, 1):   # stamped slingers
            sl = [(0, ri + 1), (0, ro + 7), (s * 1.0, ro + 7.5), (s * 1.0, ri + 1)]
            self.lathe(sl, 'zinc', x_cb + s * (wc / 2 + 1.5), 1, segs=96, fillet=0.3)
        bstyle = opt.get('bracket', 'zinc_u')
        bmat = opt.get('bracket_mat', 'zinc' if bstyle == 'zinc_u' else 'forged')
        drop = opt.get('drop', (0.62 if bstyle == 'black_hanger' else 0.30) * rcush)
        span = opt.get('span', (2.3 if bstyle == 'black_hanger' else 2.9) * rcush)
        mount = opt.get('mount')     # catalog dimensions of this shaft's bearing part, mm: holes, h (centreline to base), w
        if not mount and bstyle == 'two_ear':
            # photographed from above: feet seen as an ear on each side. Typical import-car pedestal carrier.
            mount = dict(holes=1.75 * 2 * rcush / 1.22, h=rcush + 6.0, w=wc - 2)
        kind = 'none' if bstyle == 'donut' or (mount and mount['holes'] <= 0) else 'strap'
        if mount and kind != 'none':
            kind = 'ears' if mount['h'] <= 0.72 * rcush else 'strap'
            bw = max(18.0, min(wc + 6.0, mount['w']))
            if kind == 'ears':
                br = self.sdf('cb_ears', dict(R=rcush - 1.0, t=2.8, width=min(bw, wc + 2), h=mount['h'], holes=mount['holes'],
                                              tab_w=max(22.0, min(bw, 46.0))),
                              [-wc / 2 - 8, -(mount['holes'] / 2 + 18), -(rcush + 6)], [wc / 2 + 8, mount['holes'] / 2 + 18, rcush + 6], 0.4)
                self.add(type='ply', file=br, mat=bmat, loc=[x_cb, 0, 0], rot=[0, 0, 0], decimate=0.45)
                self.zlow = min(self.zlow, -rcush - 2)
            else:
                drop = max(3.0, mount['h'] - (rcush - 1.0))
                span = max(mount['holes'] + 26.0, 2.0 * rcush + 40.0)
        if kind == 'strap':
            if bstyle == 'plate':
                self.lathe([(-2.5, ro + 2), (-2.5, rcush * 1.22), (2.5, rcush * 1.22), (2.5, ro + 2)], bmat, x_cb, 1, segs=96, fillet=0.8)
            br = self.sdf('cb_bracket', dict(R=rcush - 1.0, t=2.6, width=(min(bw, wc) if mount else wc - 4), drop=drop, span=span,
                                             hole_r=5.5 if mount else 5.0, slot=1.0 if mount else 4.0, hole_in=13 if mount else 12,
                                             gap_deg=opt.get('gap_deg', 40), splay=opt.get('splay', 5.0), bend=5.0,
                                             **({'foot_w': round(min(1.4 * min(bw, wc), 62.0), 1)} if mount else {})),
                          [-wc / 2 - 14, -(span / 2 + 6), -(rcush + drop) - 8], [wc / 2 + 14, span / 2 + 6, rcush + 6], 0.4)
            self.add(type='ply', file=br, mat=bmat, loc=[x_cb, 0, 0], rot=[0, 0, 0], decimate=0.45)
            self.zlow = min(self.zlow, -((rcush - 1.0) + drop + 1.3))
        elif kind == 'none':
            self.zlow = min(self.zlow, -rcush - 1)
        self.marks.setdefault('cb', []).append(x_cb)
        g = self.fork_geom()
        if opt.get('joint') == 'cv':
            # CV joint right after the bearing (import cars): its can faces the bearing, its neck is welded to the next tube
            xs0 = x_cb + wc / 2 + 2
            keep = self.R
            self.R = Rn
            rc = max(1.2 * Rn, 42.0)
            hl = clamp(opt.get('housing_len', 0.75 * rc), 0.5 * rc, 2.6 * rc)
            total = 1.0 * Rn + 0.86 * hl + 0.18 * rc
            xw2 = xs0 + 8 + total
            self.lathe([(-4, rs + 1.5), (10 + 0.2 * rc, rs + 1.5)], self.yoke_mat, xs0, 1, fillet=0.5)
            self.cv_can_end(xw2, -1, dict(can_len=hl, bolt_heads=True, **({'can_mat': opt['housing_mat']} if opt.get('housing_mat') else {})))
            self.R = keep
            self.marks.setdefault('cb_joint', []).append(xw2 - 1.0 * Rn - 0.4 * rc)
            return xw2
        if opt.get('joint') == 'end_stub':
            # the shaft section ends right after the bearing in a splined stub (slides into the next section's slip yoke)
            xs0 = x_cb + wc / 2 + 2
            ls = opt.get('stub_len', 1.2 * w)
            self.lathe([(-4, rs + 1.5), (8, rs + 1.5), (10, rs)], self.yoke_mat, xs0, 1, fillet=0.5)
            self.add(type='spline', x0=xs0 + 8, x1=xs0 + 8 + ls, r_root=rs - 1.3, r_tip=rs, teeth=opt.get('teeth', 30),
                     chamfer=1.4, mat=opt.get('spline_mat', 'machined'))
            return xs0 + 8 + ls
        if opt.get('joint') == 'none':
            # no joint next to the bearing: the shaft swages straight back up into the next tube
            xs0 = x_cb + wc / 2 + 2
            ln = opt.get('neck_len', 0.9 * Rn)
            self.lathe([(-4, rs + 1.5), (ln * 0.25, rs + 3), (ln * 0.8, Rn * 0.92), (ln, Rn - 0.4), (ln + 6, Rn - 1.0)], self.yoke_mat,
                       xs0, 1, fillet=2.0)
            self.weld_bead(xs0 + ln, Rn - 0.3, self.alu)
            return xs0 + ln
        if opt.get('slip'):
            # splined shaft out of the bearing into a slip yoke whose barrel faces the bearing
            ls = opt.get('spline_vis', 0.55 * w) + opt.get('post_extra', 0)
            rb = opt.get('barrel_r', 0.33 * w)
            lb = opt.get('barrel_len', 1.05 * w)
            xs0 = x_cb + wc / 2 + 2
            self.add(type='spline', x0=xs0 - 2, x1=xs0 + ls + 20, r_root=rs - 1.2, r_tip=rs + 0.4, teeth=opt.get('teeth', 30),
                     chamfer=1.0, mat=opt.get('spline_mat', 'spline_blue'))
            xbar0 = xs0 + ls
            bprof = [(0, rb - 5), (0, rb - 1.5), (1.5, rb), (lb, rb), (lb + 6, rb * 1.06)]
            self.lathe(bprof, opt.get('barrel_mat', self.yoke_mat), xbar0, 1, segs=96, fillet=0.6)
            if opt.get('boot_cover'):
                self.boot(xs0 + 2, xbar0 + 16, rs + 4, rb + 1.5, 5)
            if opt.get('boot'):
                bt = [(-14, rb + 1.2), (-2, rb + 1.2), (4, rb - 3.0), (14, rs + 7), (24, rs + 2.0), (27, rs + 0.6)]
                self.lathe([(x0, r) for x0, r in bt], 'rubber', xbar0 + 12, -1, segs=96, fillet=1.5)
            body_len = 0.95 * dc
            xc = xbar0 + lb + body_len - 2 + g['xb']
            mesh = self.fork_mesh(rb * 1.06, body_len + 4)
            self.place_fork(mesh, xc, -1, axis_z=True, mat=opt.get('slip_mat'))
        elif opt.get('after') == 'flange':
            # companion flange on the bearing stub, bolted face to face to a flange yoke that carries the cross
            rh = rs + 7
            xh0 = x_cb + wc / 2 + 3
            lh = opt.get('hub_len', 0.22 * w)
            t = 0.38 * dc + 1
            rf = opt.get('flange_r', 0.62 * w)
            rbc = rf - 0.13 * w
            nb = opt.get('bolts', 4)
            self.lathe([(0, rh - 1.5), (1.5, rh), (lh - 3, rh), (lh, rf - 4), (lh, rf), (lh + t, rf), (lh + t, 0)], self.yoke_mat, xh0, 1,
                       segs=96, fillet=1.2, name='cb_companion')
            xface = xh0 + lh + t
            x_fl = g['xb'] + 0.30 * dc
            fl = dict(kind='round', x=x_fl, t=t, n=nb, r=rf, r_bc=rbc, r_hole=0.058 * w, phase=45, pilot_r=0.26 * w, pilot_d=0.0)
            mesh = self.fork_mesh(0.3 * w, 0.30 * dc + 2, flange=fl)
            xc = xface + x_fl + t
            self.place_fork(mesh, xc, -1, axis_z=True)
            for i in range(nb):
                a = math.radians(self.phase + 45 + i * 360.0 / nb)
                cy, cz = rbc * math.cos(a), rbc * math.sin(a)
                self.add(type='hexnut', x0=-7.0, length=7.0, af=min(14.0, 0.15 * w), mat='zinc_dark', loc=[xh0 + lh, cy, cz])
                self.add(type='hexnut', x0=0.0, length=7.0, af=min(14.0, 0.15 * w), mat='zinc_dark', loc=[xface + t, cy, cz])
        else:
            # end yoke on the bearing stub, nut toward the bearing
            rh = rs + 7
            lh = opt.get('hub_len', 0.42 * w)
            xh0 = x_cb + wc / 2 + 3
            self.add(type='hexnut', x0=xh0, length=9, af=2 * rs + 6, mat='zinc_dark')
            em = opt.get('endyoke_mat', self.yoke_mat)
            self.lathe([(9, rh - 2), (10.5, rh), (lh, rh), (lh + 6, rh * 1.04)], em, xh0, 1, fillet=0.8)
            body_len = 0.85 * dc
            xc = xh0 + lh + body_len - 2 + g['xb']
            sad = opt.get('joint') == 'end_yoke'
            mesh = self.fork_mesh(rh * 1.04, body_len + 4, saddle=sad)
            self.place_fork(mesh, xc, -1, axis_z=True, mat=em)
            if sad:
                # the section ends in a bare strap-type end yoke: half-round seats, no cross fitted
                return xc + 0.10 * dc
        self.joint(xc, cap_mat=opt.get('cap_mat'))
        dcj = opt.get('joint') == 'dc'
        if dcj:
            # double-cardan at the bearing: the H-yoke holds this cross and a second one, both on the axis the end yoke
            # does not use; the next tube's yoke takes the second cross on the end yoke's axis
            sp = DC_SPAN.get(next((k for k, v in SERIES.items() if v == (self.dc, self.w)), ''), 2.6 * dc)
            re = g['ew'] / 2 + 1.0
            cp = dict(s=sp, dc=dc, w=w, ring_len=round(sp + 0.2 * dc, 2), scoop_r=round(re + 2.0, 2), waist=0.0)
            rr, er = w / 2 + 3, 0.76 * dc + 1.5
            coup = self.sdf('h_yoke', cp, [-sp / 2 - er - 3, -rr, -rr], [sp / 2 + er + 3, rr, rr], 0.3 if dc < 40 else 0.4)
            self.add(type='ply', file=coup, mat=self.yoke_mat, loc=[xc + sp / 2, 0, 0], rot=[self.phase + 90, 0, 0], decimate=0.45)
            self.marks.setdefault('cb_joint', []).append(xc + sp / 2)
            xc = xc + sp
            self.joint(xc, cap_mat=opt.get('cap_mat'))
        # next tube yoke: weld at xc + (xb + body + neck)
        body_len = 1.05 * dc + max(0.0, (Rn - w / 2)) * 0.6
        neck = 0.28 * dc
        xw2 = xc + g['xb'] + body_len + neck
        mesh = self.fork_mesh(Rn - 2.2, body_len + neck)
        self.place_fork(mesh, xc, 1, axis_z=dcj)
        if dcj:
            self.slim = False
            self.lathe([(-4, Rn - 0.6), (0, Rn - 0.6), (2.5, Rn - 2.0)], self.yoke_mat, xw2, -1, fillet=0.4)
            self.weld_bead(xw2, Rn - 0.3, self.alu)
            return xw2
        self.lathe([(-4, Rn - 0.6), (0, Rn - 0.6), (2.5, Rn - 2.0)], self.yoke_mat, xw2, -1, fillet=0.4)
        self.weld_bead(xw2, Rn - 0.3, self.alu)
        self.marks.setdefault('cb_joint', []).append(xc)
        return xw2

    # ------------------------------------------------------------------ tube + details
    def tube(self, x0, x1, idx, rl=None, rr=None, nl=None, nr=None):
        """Tube from weld x0 to weld x1. rl / rr: reduced radius at that end when the tube is swaged down to a
        smaller yoke (short straight neck, then a cone up to the full diameter)."""
        R = self.R
        L = x1 - x0
        prof = [(0, (rl or R) - 3.5), (0, rl or R)]
        if rl and rl < R - 1:
            n, c = nl or 0.30 * R, 1.25 * (R - rl) + 0.25 * R          # nl / nr: long parallel neck read from the photo
            if n + c < (0.9 if nl else 0.42) * L:
                prof += [(n, rl), (n + c, R)]
        if rr and rr < R - 1:
            n, c = nr or 0.30 * R, 1.25 * (R - rr) + 0.25 * R
            if n + c < (0.9 if nr else 0.42) * L:
                prof += [(L - n - c, R), (L - n, rr)]
        prof += [(L, rr or R), (L, (rr or R) - 3.5)]
        self.lathe(prof, self.tube_mat, x0, 1, segs=160, fillet=1.5 if len(prof) > 4 else 0.0, name=f'tube_{idx}')
        if self.s.get('balance_weights', True):
            L = x1 - x0
            for k in range(self.rng.choice([1, 2, 2, 3])):
                near = self.rng.choice([0, 1])
                xc = x0 + (self.rng.uniform(40, 120) if near == 0 else L - self.rng.uniform(40, 120))
                a = self.rng.uniform(0, 360)
                lw, ww = self.rng.choice([(22, 16), (28, 18), (18, 14)])
                span = math.degrees(ww / R)
                self.add(type='patch', r=R - 0.05, t=2.4, x0=xc - lw / 2, x1=xc + lw / 2, a0=a, a1=a + span,
                         mat=self.tube_mat if not self.alu else 'alu', segs=8)

    def sticker(self, x, angle=160):
        if self.s.get('no_catalog_stickers'):
            return
        R = self.R
        span = math.degrees(13.0 / R)
        img = os.path.join(ROOT, 'pipeline', 'assets', 'arrow_sticker.png')
        self.add(type='sticker', r=R + 0.05, t=0.15, x0=x - 10, x1=x + 10, a0=angle - span / 2, a1=angle + span / 2,
                 image=img, segs=8)

    # ------------------------------------------------------------------ assembly
    def build(self):
        s = self.s
        tubes = s['tubes']
        joints = s.get('joints', [{}] * (len(tubes) - 1))
        lend, rend = s['ends']
        ods = s.get('tube_ods') or [s['tube_od']] * len(tubes)
        # build from the first weld at x = 0
        xw = 0.0
        tap = s.get('tube_taper') or [None] * len(tubes)

        def neck(i, side):
            """Radius of tube i at that end: reduced when the photo shows the tube swaged down there."""
            R = ods[i] / 2
            if tap[i] in (side, 'both'):
                return max(0.70 * R, 0.30 * self.w, 19.0) if R > 24 else R
            return R

        self.R = neck(0, 'left')
        self.marks['left_tip'] = self.end(lend['type'], xw, -1, lend)
        stations = []
        for i, L in enumerate(tubes):
            self.R = ods[i] / 2
            x0, x1 = xw, xw + L
            tn = (s.get('tube_neck') or [{}] * len(tubes))[i]
            self.tube(x0, x1, i, rl=neck(i, 'left'), rr=neck(i, 'right'), nl=tn.get('left'), nr=tn.get('right'))
            stations.append((x0, x1))
            self.R = neck(i, 'right')
            if i < len(tubes) - 1:
                if s.get('stickers', True) and joints[i].get('type') != 'tele':
                    self.R = ods[i] / 2
                    self.sticker(x1 - 0.45 * L if L < 320 else x1 - 150)
                    self.R = neck(i, 'right')
                jt = dict(joints[i], R_next=neck(i + 1, 'left'))
                xw = self.tele_joint(x1, jt) if jt.get('type') == 'tele' else self.cb_joint(x1, jt)
                self.R = ods[i + 1] / 2
                if s.get('stickers', True) and jt.get('type') != 'tele':
                    self.sticker(xw + (0.45 * tubes[i + 1] if tubes[i + 1] < 320 else 150))
            else:
                xw = x1
        self.marks['right_tip'] = self.end(rend['type'], xw, 1, rend)
        self.marks['tubes'] = stations
        self.place_loose()
        return self

    # ------------------------------------------------------------------ views
    def views(self):
        m = self.marks
        lo, hi = min(m['left_tip'], m['right_tip']), max(m['left_tip'], m['right_tip'])
        L = hi - lo
        ods = self.s.get('tube_ods') or [self.s['tube_od']]
        R = max(max(ods) / 2, self.w / 2)
        v = [dict(name='main', size=[1200, 1200], az=-50, el=30, lens=60, margin=0.05),
             dict(name='side', size=[2400, 600], az=0, el=7, lens=200, margin=0.03, samples=160)]
        ext = 3.4 * max(self.w, 2 * self.R)
        bl = [[lo, -R * 1.2, -R * 1.2], [lo + ext, R * 1.2, R * 1.2]]
        br = [[hi - ext, -R * 1.2, -R * 1.2], [hi, R * 1.2, R * 1.2]]
        for x, y, Rd, d in m.get('loose', []):     # keep the loose flex disc in the end shot
            bx = bl if d < 0 else br
            bx[0][0] = min(bx[0][0], x - Rd)
            bx[1][0] = max(bx[1][0], x + Rd)
            bx[0][1] = min(bx[0][1], y - Rd)
            bx[0][2] = min(bx[0][2], self.zlow)
        v.append(dict(name='end_left', size=[1200, 1200], az=-38, el=24, lens=70, margin=0.05, box=bl, dof=8.0))
        v.append(dict(name='end_right', size=[1200, 1200], az=38, el=24, lens=70, margin=0.05, box=br, dof=8.0))
        for i, xc in enumerate(m.get('cb', [])):
            cj = m.get('cb_joint', [])
            xj = cj[i] if i < len(cj) else xc + 2.0 * R
            v.append(dict(name=f'center_{i + 1}', size=[1200, 1200], az=-30, el=22, lens=70, margin=0.05,
                          box=[[xc - 0.9 * R - 40, -R * 1.5, -R * 2.0], [xj + 1.2 * R, R * 1.5, R * 1.3]], dof=8.0))
        return v


def load_spec(path_or_pn):
    """Spec = specs/auto/<pn>.json with specs/override/<pn>.json (photo-checked fields) laid on top."""
    if os.path.exists(path_or_pn):
        spec = json.load(open(path_or_pn))
    else:
        spec = json.load(open(os.path.join(HERE, 'specs', 'auto', path_or_pn.replace('/', '_') + '.json')))
    chain = os.path.join(HERE, 'specs', 'chain', spec['pn'].replace('/', '_') + '.json')
    if os.path.exists(chain) and os.path.abspath(path_or_pn) != chain:
        spec = json.load(open(chain))          # layout read from the photos beats the automatic guess
    ov = os.path.join(HERE, 'specs', 'override', spec['pn'].replace('/', '_') + '.json')
    if os.path.exists(ov) and os.path.dirname(os.path.abspath(path_or_pn)) != os.path.dirname(ov):
        o = json.load(open(ov))
        spec.update({k: v for k, v in o.items() if not k.startswith('_')})
        spec.setdefault('source', {})['override'] = o.get('_note', 'photo-checked')
    return spec


def run(spec_path, views=None, samples=None, render=True):
    spec = load_spec(spec_path)
    pn = spec['pn']
    out = os.path.join(ROOT, 'out', pn)
    os.makedirs(out, exist_ok=True)
    sh = Shaft(spec).build()
    # meshes
    meshes = {name: sdfgen.mesh_part(j['kind'], j['params'], j['bmin'], j['bmax'], j['voxel']) for name, j in sh.jobs.items()}
    objs = []
    for o in sh.objs:
        if o.get('type') == 'ply':
            o = dict(o, file=meshes[o['file']])
        objs.append({k: v for k, v in o.items() if v is not None})
    scene = dict(pn=pn, out=out, objects=objs, views=sh.views(), style=spec.get('style', {}),
                 samples=samples or spec.get('samples', 192), exposure=spec.get('exposure', 0.0),
                 light=spec.get('light', 1.0), world=spec.get('world', 0.55), render=render, res_pct=int(os.environ.get('RES_PCT', 100)))
    sp = os.path.join(out, 'scene.json')
    json.dump(scene, open(sp, 'w'), indent=1)
    json.dump(dict(marks=sh.marks, overall_mm=sh.marks['right_tip'] - sh.marks['left_tip']), open(os.path.join(out, 'layout.json'), 'w'), indent=1)
    cmd = [BLENDER, '-b', '--factory-startup', '-P', os.path.join(HERE, 'shaftgen.py'), '--', sp, views or '']
    print(' '.join(cmd), flush=True)
    r = subprocess.run(cmd, capture_output=True, text=True, errors='replace')
    log = r.stdout + r.stderr
    open(os.path.join(out, 'blender.log'), 'w', encoding='utf-8').write(log)
    for line in log.splitlines():
        if any(k in line for k in ('RENDERED', 'GLB', 'Error', 'Traceback', 'error:')):
            print(line)
    if r.returncode != 0:
        print(log[-4000:])
        raise SystemExit(r.returncode)
    return out


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('spec')
    ap.add_argument('--views', default=None)
    ap.add_argument('--samples', type=int, default=None)
    ap.add_argument('--no-render', action='store_true')
    a = ap.parse_args()
    run(a.spec, a.views, a.samples, not a.no_render)
