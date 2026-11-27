"""Forged-part mesh generator (signed distance fields + marching cubes).

Runs with the system Python (numpy + scikit-image), not inside Blender. Every forged / cast part of a driveshaft
(tube yokes, slip yokes, flange yokes, end yokes, crosses, bearing brackets, CV housings, flex discs...) is described
as an SDF in millimetres so fillets and blends come out like a real forging. Output: binary PLY, cached by a hash of
the parameters, imported by shaftgen.py (Blender).

Local frames
  fork:   u-joint cross centre at the origin, bearing axis = Y, the fork body runs toward +X.
  disc parts: axis = X.
"""
import hashlib
import math
import json
import os
import sys

import numpy as np
from skimage import measure

CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'cache', 'mesh')


# ---------------------------------------------------------------- primitives (numpy, broadcasting on X, Y, Z)
def smin(a, b, k):
    if k <= 0:
        return np.minimum(a, b)
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def length2(a, b):
    return np.sqrt(a * a + b * b)


def cyl(u, v, t, r, t0, t1):
    """Capped cylinder: radial coords (u, v), axial coord t in [t0, t1]."""
    d_r = length2(u, v) - r
    tc, h = (t0 + t1) / 2, (t1 - t0) / 2
    d_a = np.abs(t - tc) - h
    return np.minimum(np.maximum(d_r, d_a), 0) + length2(np.maximum(d_r, 0), np.maximum(d_a, 0))


def box(X, Y, Z, c, h, r=0.0):
    qx, qy, qz = np.abs(X - c[0]) - h[0] + r, np.abs(Y - c[1]) - h[1] + r, np.abs(Z - c[2]) - h[2] + r
    out = np.sqrt(np.maximum(qx, 0) ** 2 + np.maximum(qy, 0) ** 2 + np.maximum(qz, 0) ** 2)
    return out + np.minimum(np.maximum(qx, np.maximum(qy, qz)), 0) - r


def loft(X, Y, Z, st, ry=None):
    """Elliptic loft along X through stations [(x, a_y, b_z), ...] (piecewise linear), capped at both ends."""
    xs = np.array([s[0] for s in st], dtype=np.float32)
    a = np.interp(X, xs, [s[1] for s in st]).astype(np.float32)
    b = np.interp(X, xs, [s[2] for s in st]).astype(np.float32)
    d = (np.sqrt((Y / a) ** 2 + (Z / b) ** 2) - 1.0) * np.minimum(a, b)
    return np.maximum(d, np.maximum(xs[0] - X, X - xs[-1]))


def revolve(X, Y, Z, prof):
    """Solid of revolution around X from a radius profile [(x, r), ...] (piecewise linear), capped."""
    xs = np.array([p[0] for p in prof], dtype=np.float32)
    r = np.interp(X, xs, [p[1] for p in prof]).astype(np.float32)
    d = length2(Y, Z) - r
    return np.maximum(d, np.maximum(xs[0] - X, X - xs[-1]))


# ---------------------------------------------------------------- parts
def fork_ears(X, Y, Z, p):
    """Two lugs of a yoke around the cross at the origin (bearing axis Y), body side toward +X.
    Each lug is an eye around the bearing bore (radius ew/2) that widens toward its root (half-width hb at x=xb),
    like the forged weld / slip yokes in the catalog: a machined spot face around the bore, the rest of the outer
    face falling away, and the lug getting thicker toward the root."""
    dc, w, te, ew, xb = p['dc'], p['w'], p['te'], p['ew'], p['xb']
    yin = w / 2 - te
    re = ew / 2
    hb = p.get('hb', re * 1.28)
    t = np.clip(X / max(xb, 1e-6), 0.0, 1.0)
    half = re + (hb - re) * t * t * (3 - 2 * t)
    prof = np.where(X < 0, length2(X, Z) - re, smax(np.abs(Z) - half, X - (xb + 0.30 * dc), 0.35 * dc))
    rb = length2(X, Z)
    spot = dc / 2 + p.get('spot', 0.11 * dc + 1.0)
    fall = np.clip((rb - spot) / (0.5 * dc), 0.0, 1.0)
    outer = w / 2 - p.get('camber', 0.07 * dc) * fall * fall * (3 - 2 * fall) - 0.9 * (rb > spot)
    inner = yin - p.get('root', 0.16) * w / 2 * t * t
    slab = np.maximum(inner - np.abs(Y), np.abs(Y) - outer)
    ear = smax(slab, prof, 1.6)
    return ear, yin


def fork(X, Y, Z, p):
    """Yoke: ears + forged body (elliptic loft) + optional disc flange / lobed flange at the body end."""
    dc, w = p['dc'], p['w']
    ear, yin = fork_ears(X, Y, Z, p)
    body = loft(X, Y, Z, p['body'])
    # clearance for the cross and the mating yoke's ears: carve the crotch between the ears
    rc = p.get('crotch', yin * 1.0)
    carve = np.minimum(length2(length2(X, Y), Z) - rc,
                       cyl(X, Y, Z, rc * 0.96, -w, w))
    body = smax(body, -carve, 2.5)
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
                l = cyl(Y - cy, Z - cz, X, fl['r_lobe'], x0, x0 + t)
                lobes = l if lobes is None else np.minimum(lobes, l)
            disc = smin(core, lobes, fl.get('k', 9.0))
            disc = np.maximum(disc, np.maximum(X - (x0 + t), x0 - X))      # the blend must not bulge the flat faces
        else:
            disc = cyl(Y, Z, X, fl['r'], x0, x0 + t)
        # rounded rim
        disc = smax(disc, length2(Y, Z) - 1e9, 0)
        shape = smin(shape, disc, p.get('k_fl', 5.0))
        shape = np.maximum(shape, X - (x0 + t))       # the mating face stays a true plane after the blend
        for i in range(fl['n']):
            ang = np.radians(fl.get('phase', 45) + i * 360.0 / fl['n'])
            cy, cz = fl['r_bc'] * np.cos(ang), fl['r_bc'] * np.sin(ang)
            shape = smax(shape, -cyl(Y - cy, Z - cz, X, fl['r_hole'], x0 - 50, x0 + t + 50), 0.6)
        if fl.get('pilot_r') and fl.get('pilot_d', 2.5) > 0:
            # pilot recess in the mating face (face at x0 + t when the disc is on the +X side)
            pr, pd = fl['pilot_r'], fl.get('pilot_d', 2.5)
            fx = x0 + t
            shape = smax(shape, -cyl(Y, Z, X, pr, fx - pd, fx + 10), 0.5)
    # bearing bores through the ears
    shape = smax(shape, -cyl(X, Z, Y, dc / 2 + 0.25, -w, w), 0.7)
    if p.get('saddle'):
        # strap / u-bolt end yoke: the outer half of each eye is open, leaving half-round bearing seats
        shape = smax(shape, (-0.10 * dc) - X, 0.8)
    return shape


def cross(X, Y, Z, p):
    """U-joint spider: body + four trunnions (Y and Z arms)."""
    dc, w = p['dc'], p['w']
    rj = dc * 0.30
    reach = w / 2 - p.get('cap_len', dc * 0.62) + 2.0
    body = box(X, Y, Z, (0, 0, 0), (dc * 0.40, dc * 0.52, dc * 0.52), dc * 0.22)
    arms = np.minimum(cyl(X, Z, Y, rj, -reach, reach), cyl(X, Y, Z, rj, -reach, reach))
    return smin(body, arms, dc * 0.18)


def seg_dist(py, pz, a, b):
    ay, az = a
    by, bz = b
    vy, vz = by - ay, bz - az
    t = np.clip(((py - ay) * vy + (pz - az) * vz) / (vy * vy + vz * vz), 0, 1)
    return length2(py - ay - t * vy, pz - az - t * vz)


def cb_bracket(X, Y, Z, p):
    """Stamped centre-bearing hanger: omega strap around the cushion (axis X), legs down to two feet with slots.
    2D stroke in the YZ plane extruded along X, rolled lips on both edges."""
    R, t, wd = p['R'], p['t'], p['width']
    drop, span = p['drop'], p['span']
    Rc = R + t / 2
    phi0 = np.radians(p.get('gap_deg', 38))
    zf = -(R + drop)
    ey, ez = Rc * np.sin(phi0), -Rc * np.cos(phi0)
    splay = p.get('splay', 6.0)
    r_bend = p.get('bend', 6.0)
    # arc
    phi = np.arctan2(Y, -Z)
    rr = length2(Y, Z)
    on_arc = np.abs(phi) >= phi0
    d = np.where(on_arc, np.abs(rr - Rc), 1e9)
    for s in (-1, 1):
        a = (s * ey, ez)
        b = (s * (ey + splay), zf + r_bend)
        c = (s * (ey + splay + r_bend), zf)
        e = (s * span / 2, zf)
        d = np.minimum(d, seg_dist(Y, Z, a, b))
        d = np.minimum(d, seg_dist(Y, Z, b, c))
        d = np.minimum(d, seg_dist(Y, Z, c, e))
    half = t / 2 + np.where(np.abs(X) > wd / 2 - t * 1.1, t * 0.9, 0.0)
    shape = d - half
    fw = p.get('foot_w', wd)
    if fw > wd:    # feet pressed wider than the strap, tapering back into it
        y_foot = ey + splay + r_bend
        k = np.clip((np.abs(Y) - y_foot) / 14.0, 0.0, 1.0)
        shape = smax(shape, np.abs(X) - (wd / 2 + (fw - wd) / 2 * k * k * (3 - 2 * k)), 1.2)
    else:
        shape = smax(shape, np.abs(X) - wd / 2, 1.2)
    # slots in the feet
    for s in (-1, 1):
        cy = s * (span / 2 - p.get('hole_in', 14))
        slot = length2(np.maximum(np.abs(Y - cy) - p.get('slot', 4), 0), X) - p.get('hole_r', 5.5)
        slot = np.maximum(slot, np.abs(Z - zf) - 8)
        shape = smax(shape, -slot, 0.5)
    return shape


def cv_housing(X, Y, Z, p):
    """Bolt-on CV outer race / flange (axis X, mating face at x=0, body toward +X)."""
    R, L, n = p['R'], p['L'], p['n']
    prof = [(0, R), (L * 0.55, R), (L * 0.75, R * 0.93), (L, R * 0.80)]
    shape = revolve(X, Y, Z, prof)
    if p.get('solid'):
        # closed face: a low domed cap projecting from the mating face (as on capped CV heads in the catalog)
        shape = smin(shape, revolve(X, Y, Z, [(-0.17 * R, 0.0), (-0.165 * R, R * 0.16), (-0.145 * R, R * 0.30), (-0.11 * R, R * 0.42),
                                              (-0.06 * R, R * 0.52), (0, R * 0.58), (2, R * 0.58)]), 2.5)       # smooth convex cap
    else:
        shape = smax(shape, -(cyl(Y, Z, X, R * 0.55, -5, L * 0.3)), 0.6)   # spline bore / recess in the face
    for i in range(n):
        a = np.radians(30 + i * 360 / n)
        shape = smax(shape, -cyl(Y - p['r_bc'] * np.cos(a), Z - p['r_bc'] * np.sin(a), X, p['r_hole'], -5, L * 0.8), 0.5)
        # scallops between the bolts on the back side
        a2 = np.radians(i * 360 / n)
        sc = cyl(Y - (R + p['r_hole'] * 0.9) * np.cos(a2), Z - (R + p['r_hole'] * 0.9) * np.sin(a2), X, p['r_hole'] * 1.9, L * 0.35, L * 2)
        shape = smax(shape, -sc, 2.0)
    return shape


def hexagon2(u, v, r):
    """Exact 2D SDF of a regular hexagon with apothem r, corners on the u axis (0, 60, 120 deg)."""
    kx, ky, kz = -0.866025404, 0.5, 0.577350269
    pu, pv = np.abs(v), np.abs(u)          # iq's hexagon has corners on its y axis -> swap
    dt = np.minimum(kx * pu + ky * pv, 0.0)
    pu, pv = pu - 2 * dt * kx, pv - 2 * dt * ky
    pu = pu - np.clip(pu, -kz * r, kz * r)
    pv = pv - r
    return length2(pu, pv) * np.sign(pv)


def flex_disc(X, Y, Z, p):
    """Rubber flex coupling (guibo), axis X, as moulded: hexagon with straight flats and rounded corners at the six
    bushings, raised round pads around every bushing on both faces, short moulded slots between the pads, large
    centre hole, lightly rounded edges."""
    R, t, rcr = p['R'], p['t'], p['corner']
    rbc = R - rcr                                   # bushings sit on the corner arcs
    apo = (R - rcr) * 0.8660254 + rcr
    rr = length2(Y, Z)
    d2 = hexagon2(Y, Z, apo - rcr) - rcr
    e = p.get('edge', 3.5)
    hx = np.abs(X) - t / 2
    qx, qy = d2 + e, hx + e
    shape = length2(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - e
    hp, rp = p.get('pad_h', 1.6), p.get('pad_r', rcr * 0.9)
    for i in range(6):
        b = np.radians(i * 60)
        cy, cz = rbc * np.cos(b), rbc * np.sin(b)
        rl = length2(Y - cy, Z - cz)
        pad = np.maximum(rl - rp, np.abs(X) - (t / 2 + hp))
        pad = smax(pad, d2, 0.8)                     # pads never overhang the outline
        shape = smin(shape, pad, 0.9)
    for j in range(6):                               # moulded slots between neighbouring pads
        m = np.radians(30 + 60 * j)
        u = Y * np.cos(m) + Z * np.sin(m)
        v = -Y * np.sin(m) + Z * np.cos(m)
        for rs, ln in ((apo - 7.5, 3.2), (p['r_center'] + 7.0, 2.6)):
            sl = box(u - rs, v, X * 0, (0, 0, 0), (ln, 1.1, 1.0), 0.6)
            sl = np.maximum(sl, (t / 2 - 1.5) - np.abs(X))
            shape = smax(shape, -sl, 0.4)
    shape = smax(shape, -cyl(Y, Z, X, p['r_center'], -t, t), 1.2)
    for i in range(6):
        b = np.radians(i * 60)
        shape = smax(shape, -cyl(Y - rbc * np.cos(b), Z - rbc * np.sin(b), X, p['r_hole'], -t, t), 0.5)
    return shape


def flex_yoke(X, Y, Z, p):
    """Three-arm flange welded to the tube end (axis X): arms at 0/120/240 deg, neck toward +X."""
    R, t, r_arm = p['R'], p['t'], p['r_arm']
    hub = cyl(Y, Z, X, p['r_hub'], 0, t)
    arms = None
    na = p.get('n', 3)          # 3 = flex-disc flange, 2 = two-ear flange
    for i in range(na):
        b = np.radians(p.get('phase', 90) + i * 360.0 / na)
        cy, cz = p['r_bc'] * np.cos(b), p['r_bc'] * np.sin(b)
        # arm = capsule from the hub out to the bolt boss, tapering slightly
        tt = np.clip((Y * cy + Z * cz) / (cy * cy + cz * cz), 0, 1)
        rad = r_arm * (1.25 - 0.25 * tt)
        a2 = length2(Y - tt * cy, Z - tt * cz) - rad
        qx, qy = a2 + 1.5, np.abs(X - t / 2) - t / 2 + 1.5
        a = length2(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - 1.5
        arms = a if arms is None else np.minimum(arms, a)
    shape = smin(hub, arms, p.get('k', 10.0))
    neck = revolve(X, Y, Z, p['neck'])
    shape = smin(shape, neck, 5.0)
    for i in range(na):
        b = np.radians(p.get('phase', 90) + i * 360.0 / na)
        cy, cz = p['r_bc'] * np.cos(b), p['r_bc'] * np.sin(b)
        shape = smax(shape, -cyl(Y - cy, Z - cz, X, p['r_hole'], -10, t + 10), 0.6)
    shape = smax(shape, -cyl(Y, Z, X, p.get('r_pilot', 6), -10, 6), 0.6)
    return shape


def coupling_yoke(X, Y, Z, p):
    """Double-cardan centre yoke after the catalog photo of Spicer 915629: two thick rounded-rectangle plates (at +-Z),
    each carrying two caps side by side, joined by a broad belt (rounded-square ring) around the shaft axis between the
    crosses. Crosses at x = -s/2 and +s/2, both held on Z."""
    s, dc, w, te = p['s'], p['dc'], p['w'], p['te']
    tp = 0.58 * dc
    zin = w / 2 - tp
    hx, hy, rc = s / 2 + 0.74 * dc, 0.80 * dc, 0.52 * dc
    qx, qy = np.abs(X) - hx + rc, np.abs(Y) - hy + rc
    plan = length2(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - rc
    slab = np.maximum(zin - np.abs(Z), np.abs(Z) - w / 2)
    e = 2.5
    a, b = plan + e, slab + e
    plates = length2(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - e
    # belt: rounded-square ring section in YZ
    H, rq = w / 2, 0.30 * w
    by, bz = np.abs(Y) - H + rq, np.abs(Z) - H + rq
    sq = length2(np.maximum(by, 0), np.maximum(bz, 0)) + np.minimum(np.maximum(by, bz), 0) - rq
    wall = 0.55 * dc
    belt = np.maximum(sq, -(sq + wall))
    half = p.get('belt', 0.44) * s
    belt = smax(belt, np.abs(X) - half, 3.0)
    for xc in (-s / 2, s / 2):      # saddle scoops where the neighbouring yoke's caps sit (side faces only)
        belt = smax(belt, -(length2(X - xc, Z) - (dc / 2 + 5.0)), 3.5)
    # raised rib across each plate between its two caps
    rib = np.maximum(np.maximum(np.abs(X) - 0.16 * s, np.abs(Y) - hy * 0.92), np.abs(np.abs(Z) - w / 2) - 1.8)
    plates = smin(plates, rib, 2.0)
    body = smin(plates, belt, 0.50 * dc)
    for xc in (-s / 2, s / 2):
        body = smax(body, -(length2(length2(X - xc, Y), Z) - 0.80 * dc), 2.0)
        body = smax(body, -cyl(X - xc, Y, Z, dc / 2 + 0.25, -w, w), 0.6)
    return body


PARTS = {'fork': fork, 'cross': cross, 'cb_bracket': cb_bracket, 'cv_housing': cv_housing,
         'flex_disc': flex_disc, 'flex_yoke': flex_yoke, 'coupling_yoke': coupling_yoke}


# ---------------------------------------------------------------- meshing
def write_ply(path, verts, faces):
    verts = np.ascontiguousarray(verts, dtype='<f4')
    faces = np.ascontiguousarray(faces, dtype='<i4')
    with open(path, 'wb') as f:
        f.write((f'ply\nformat binary_little_endian 1.0\nelement vertex {len(verts)}\n'
                 'property float x\nproperty float y\nproperty float z\n'
                 f'element face {len(faces)}\nproperty list uchar int vertex_indices\nend_header\n').encode())
        rec = np.empty(len(faces), dtype=[('n', 'u1'), ('i', '<i4', (3,))])
        rec['n'] = 3
        rec['i'] = faces
        f.write(verts.tobytes())
        f.write(rec.tobytes())


def mesh_part(kind, params, bmin, bmax, voxel=0.4):
    import inspect
    src = inspect.getsource(PARTS[kind]) + (inspect.getsource(hexagon2) if kind == 'flex_disc' else '') + (inspect.getsource(fork_ears) if kind == 'fork' else '')
    key = hashlib.md5(json.dumps([kind, params, bmin, bmax, voxel, src], sort_keys=True).encode()).hexdigest()[:16]
    os.makedirs(CACHE, exist_ok=True)
    out = os.path.join(CACHE, f'{kind}_{key}.ply')
    if os.path.exists(out):
        return out
    pad = 3 * voxel
    xs = np.arange(bmin[0] - pad, bmax[0] + pad, voxel, dtype=np.float32)
    ys = np.arange(bmin[1] - pad, bmax[1] + pad, voxel, dtype=np.float32)
    zs = np.arange(bmin[2] - pad, bmax[2] + pad, voxel, dtype=np.float32)
    vol = np.empty((len(xs), len(ys), len(zs)), dtype=np.float32)
    fn = PARTS[kind]
    step = max(1, int(4_000_000 / (len(ys) * len(zs))))
    for i0 in range(0, len(xs), step):
        X, Y, Z = np.meshgrid(xs[i0:i0 + step], ys, zs, indexing='ij')
        vol[i0:i0 + step] = fn(X, Y, Z, params)
    # force closed surfaces at the grid boundary
    vol[0, :, :] = vol[-1, :, :] = vol[:, 0, :] = vol[:, -1, :] = vol[:, :, 0] = vol[:, :, -1] = 1.0
    verts, faces, _, _ = measure.marching_cubes(vol, 0.0, spacing=(voxel, voxel, voxel))
    verts += np.array([xs[0], ys[0], zs[0]], dtype=np.float32)
    faces = faces[:, ::-1]   # outward normals for Blender
    write_ply(out, verts, faces)
    return out


if __name__ == '__main__':
    job = json.load(open(sys.argv[1]))
    res = {}
    for name, spec in job.items():
        res[name] = mesh_part(spec['kind'], spec['params'], spec['bmin'], spec['bmax'], spec.get('voxel', 0.4))
        print(name, res[name], flush=True)
    json.dump(res, open(sys.argv[2], 'w'), indent=1)


def cb_two_ear(X, Y, Z, p):
    """Flat stamped centre-bearing carrier (import cars / Toyota style): a rolled band around the cushion (axis X) on a
    flat plate normal to the shaft, with two opposite ears (along +-Y), one bolt hole each."""
    R, t, wd = p['R'], p['t'], p['width']
    ye, re_, rh = p['ear_y'], p['ear_r'], p['hole_r']
    rr = length2(Y, Z)
    # plate outline: ring + two tapered ears
    out = rr - (R + t + 3.0)
    for s in (-1, 1):
        ear = seg_dist(Y, Z, (s * R * 0.55, 0.0), (s * ye, 0.0)) - re_
        out = smin(out, ear, p.get('blend', 14.0))
    plate = smax(out, np.abs(X - p.get('plate_x', 0.0)) - t / 2, 0.8)
    # stiffening lip pressed along the ear edges
    band = smax(np.abs(rr - (R + t / 2)) - t / 2, np.abs(X) - wd / 2, 0.8)
    shape = smin(plate, band, 2.5)
    shape = smax(shape, -(rr - R), 0.6)
    for s in (-1, 1):
        hole = length2(Y - s * ye, Z) - rh
        shape = smax(shape, -hole, 0.5)
    return shape


PARTS['cb_two_ear'] = cb_two_ear


def cb_ears(X, Y, Z, p):
    """Centre bearing carrier with mounting ears at (or near) the shaft centreline: steel band around the cushion
    (axis X) and two flat tabs going out sideways (+-Y) at height z=-h, one vertical bolt hole each.
    Dimensions come from the bearing's catalog data: hole spacing, bracket width, centreline-to-base."""
    R, t, wd = p['R'], p['t'], p['width']
    h, half, wt = p['h'], p['holes'] / 2, p['tab_w']
    Rc = R + t / 2
    rr = length2(Y, Z)
    band = np.abs(rr - Rc) - (t / 2 + np.where(np.abs(X) > wd / 2 - t * 1.1, t * 0.6, 0.0))
    band = smax(band, np.abs(X) - wd / 2, 1.0)
    y_in = np.sqrt(max(Rc * Rc - h * h, 1.0)) - 2.0
    y_out = half + p.get('hole_out', 13.0)
    tt = p.get('tab_t', 3.4)
    ay = np.abs(Y)
    # rounded rectangle in the XY plane, thin in Z
    rc = min(p.get('corner', 9.0), wt / 2 - 1)
    qx = np.maximum(np.abs(X) - (wt / 2 - rc), 0)
    qy = np.maximum(np.abs(ay - (y_in + y_out) / 2) - ((y_out - y_in) / 2 - rc), 0)
    tab = smax(length2(qx, qy) - rc, np.abs(Z + h) - tt / 2, 0.8)
    shape = smin(band, tab, 3.0)
    shape = smax(shape, -(rr - R), 0.6)
    slot = length2(np.maximum(np.abs(ay - half) - p.get('slot', 2.5), 0), X) - p.get('hole_r', 5.5)
    shape = smax(shape, -np.maximum(slot, np.abs(Z + h) - 10), 0.5)
    return shape


PARTS['cb_ears'] = cb_ears


def h_yoke(X, Y, Z, p):
    """Double-cardan centre (H) yoke after the catalog H-yokes (Spicer 2-26-xxx): two side walls at +-Z, each a bar with
    a bearing eye at both ends (crosses at x = -s/2 and +s/2, both held on Z), joined in the middle by a short waisted
    ring around the shaft axis. Everything else is open, so both crosses and the outer yokes show through."""
    s, dc, w = p['s'], p['dc'], p['w']
    tp = p.get('wall_t', 0.40 * dc + 2.0)
    zin = w / 2 - tp
    re = p.get('eye_r', 0.5 * dc + 0.26 * dc + 1.5)
    lr = p['ring_len']
    # wall outline in the XY plane: two eyes + waisted bar
    eyes = np.minimum(length2(X - s / 2, Y), length2(X + s / 2, Y)) - re
    bar = length2(np.maximum(np.abs(X) - s / 2, 0), Y) - p.get('bar_r', 0.66 * re)
    outline = smin(eyes, bar, 0.30 * dc)
    rb = np.minimum(length2(X - s / 2, Y), length2(X + s / 2, Y))
    spot = dc / 2 + 0.11 * dc + 1.0
    outer = w / 2 - 1.1 * (rb > spot)
    wall = smax(outline, np.maximum(zin - np.abs(Z), np.abs(Z) - outer), 1.4)
    # ring between the crosses
    rr = length2(Y, Z)
    u = np.clip(np.abs(X) / (lr / 2), 0.0, 1.0)
    ro = w / 2 - 0.6 - p.get('waist', 0.10 * dc) * (1 - u * u)
    tr = p.get('ring_t', 0.27 * dc)
    ring = smax(np.abs(rr - (ro - tr / 2)) - tr / 2, np.abs(X) - lr / 2, 0.12 * dc)
    # the saddle is scooped out where the outer yokes' ears (on +-Y, around each cross) swing
    sc = p.get('scoop_r')
    if sc:
        for sx in (-1, 1):
            ring = smax(ring, -(length2(X - sx * s / 2, Z) - sc), 0.10 * dc)
    shape = smin(wall, ring, 0.22 * dc)
    for sx in (-1, 1):
        shape = smax(shape, -cyl(X - sx * s / 2, Y, Z, dc / 2 + 0.25, -w, w), 0.7)
    return shape


PARTS['h_yoke'] = h_yoke


def sq_plate(X, Y, Z, p):
    """Square bolt plate (axis X, from x=0 to x=t): rounded square of half-side a, a hole near each corner, open centre."""
    a, t, rc = p['a'], p['t'], p['r_corner']
    qy, qz = np.abs(Y) - (a - rc), np.abs(Z) - (a - rc)
    sq = length2(np.maximum(qy, 0), np.maximum(qz, 0)) + np.minimum(np.maximum(qy, qz), 0) - rc
    shape = np.maximum(sq, np.maximum(-X, X - t))
    k = p['r_bc'] / np.sqrt(2.0)
    for sy in (-1, 1):
        for sz in (-1, 1):
            shape = smax(shape, -cyl(Y - sy * k, Z - sz * k, X, p['r_hole'], -5, t + 5), 0.5)
    shape = smax(shape, -cyl(Y, Z, X, p['r_in'], -5, t + 5), 0.5)
    return shape
PARTS['sq_plate'] = sq_plate
