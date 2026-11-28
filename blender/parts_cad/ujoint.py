"""U-joint hardware as B-rep solids: Spicer 1350, inside-lock (ISR) bearing cups.

Yoke-local frame: cross centre at the origin, the yoke body runs toward +X, the bearing bores are on the Y axis
(ears at +Y and -Y). Cross-local frame: arms on +-Y and +-Z, the shaft axis is X. Millimetres.
"""
from __future__ import annotations

import math

from build123d import (Axis, BuildPart, BuildSketch, Circle, Locations, Mode, Plane, Rectangle, RectangleRounded,
                       extrude)

from cadlib import FaceInfo, about_x_to, cyl_axis, fillet_multi, hex_x, junction_edges, revolve_x, rot_x, rot_z, xform

# ---------------------------------------------------------------------------------------------- Spicer 1350
DC = 30.2                 # bearing cup OD
RC = DC / 2
CUP_FACE = 46.05          # cup face from the cross centre (92.1 across the cups)
YO = 47.55                # forged ear outer face
SPOT_D = 0.3              # machined spot face, recess below the forged face
YS = YO - SPOT_D
TE = 13.37                # ear thickness (bore length)
YI = YO - TE              # ear inner face
RE = 25.5                 # ear eye radius about the bore
SPOT_R = 17.4             # spot face radius (inside the milled ear flat, feathered edge to 18.0)
ZERK_AT = 21.6            # grease nipple seat from the cross centre
GROOVE = (46.12, 47.08)   # circlip groove in the bore, axial
RG = 16.15                # groove radius
TRUN_R = 10.4             # ground trunnion radius
ARM_END = 44.0            # trunnion end (inside the cup bottom)
SEAL = (31.0, YI + 0.4)   # lip seal, axial

PAINT = 'paint_satin_black'


def near(a, b, tol=0.05):
    return abs(a - b) < tol


def par(v, axis, tol=1e-3):
    """v parallel to axis (unit tuples)."""
    return v is not None and abs(abs(v[0] * axis[0] + v[1] * axis[1] + v[2] * axis[2]) - 1) < tol


# ---------------------------------------------------------------------------------------------- joint parts
def cup():
    """Bearing cup about +X; face at CUP_FACE, open end hidden inside the ear behind the seal."""
    a0 = YI + 0.6
    prof = [(a0, 0), (a0, RC - 0.5), (a0 + 0.5, RC), (CUP_FACE - 0.55, RC), (CUP_FACE, RC - 0.55), (CUP_FACE, 0)]
    return revolve_x(prof, [0, 0, 0, 0.25, 0.25, 0])


def cup_free():
    """Loose outboard cup (strap / weld-on caps): the whole cup body shows, so it gets a pressed lip at the open end."""
    a0 = YI + 0.6
    prof = [(a0, 0), (a0, RC - 0.8), (a0 + 0.8, RC + 0.35), (a0 + 2.0, RC + 0.35), (a0 + 2.6, RC), (CUP_FACE - 0.55, RC),
            (CUP_FACE, RC - 0.55), (CUP_FACE, 0)]
    return revolve_x(prof, [0, 0.2, 0.2, 0.2, 0.3, 0.25, 0.25, 0])


def seal():
    prof = [(SEAL[0], TRUN_R + 0.15), (SEAL[0], 12.9), (SEAL[0] + 0.9, 15.0), (SEAL[1], 15.5), (SEAL[1], TRUN_R + 0.15)]
    return revolve_x(prof, [0, 0.5, 0.8, 0, 0])


def circlip():
    """DIN 472 internal circlip in the bore groove above the cup: open band with two inward lugs and tool holes.
    Authored about +X; the gap is on the local +Y side."""
    th = 0.95
    a0 = GROOVE[0] + 0.01
    pl = Plane(origin=(a0, 0, 0), x_dir=(0, 1, 0), z_dir=(1, 0, 0))
    r_out, r_in = RG - 0.06, RC - 1.15
    with BuildPart() as bp:
        with BuildSketch(pl):
            Circle(r_out)
            Circle(r_in, mode=Mode.SUBTRACT)
            with Locations((r_in + 1.0, 0)):
                Rectangle(5.0, 2.4, mode=Mode.SUBTRACT)
            for s in (1, -1):
                with Locations((r_in - 0.9, s * 3.25)):
                    RectangleRounded(4.6, 3.9, 1.5)
            for s in (1, -1):
                with Locations((r_in - 1.4, s * 3.25)):
                    Circle(0.8, mode=Mode.SUBTRACT)
        extrude(amount=th)
    return bp.part


def zerk():
    """Grease nipple about +X from its seat (a = 0) on the cross boss."""
    h = hex_x(7.0, 0.0, 3.2)
    body = revolve_x([(-1.6, 0), (-1.6, 2.8), (3.1, 2.8), (3.1, 2.2), (5.0, 2.2), (5.5, 1.85), (6.2, 1.85), (6.7, 2.6),
                      (8.1, 2.85), (9.4, 2.2), (9.8, 1.1), (9.8, 0)], [0, 0, 0, 0.15, 0.2, 0.2, 0.2, 0.3, 0.9, 0.5, 0.3, 0])
    return h + body


def cross(slim=False):
    """Forged spider: four arms with ground trunnions, a flattened hub and a zerk boss between two arms."""
    E = ARM_END
    half = [(E, 0), (E, TRUN_R - 0.6), (E - 0.6, TRUN_R), (SEAL[0] + 0.4, TRUN_R), (SEAL[0] - 0.4, 11.3),
            (SEAL[0] - 1.6, 12.7), (21.0, 12.7), (16.0, 15.6)]
    prof = half + [(-x, r) for x, r in reversed(half)]
    radii = [0, 0, 0.2, 0.3, 0.4, 0.6, 5.0, 0] + [0, 5.0, 0.6, 0.4, 0.3, 0.2, 0, 0]
    arm = revolve_x(prof, radii)
    arm_y = arm.rotate(Axis.Z, 90)
    arm_z = arm.rotate(Axis.Y, -90)
    c = arm_y + arm_z
    # full forged centre: a ball hub the four arms grow out of (round circle junctions, blended), then the trimmed
    # forging flats either side of the cross plane
    from build123d import Box, Solid
    ball = Solid.make_sphere(18.6)
    c2 = c + ball
    c = fillet_multi(c2, [(junction_edges(c2, c, ball), 2.5)], 'cross hub')
    d = (0.0, math.cos(math.radians(45)), math.sin(math.radians(45)))
    boss = cyl_axis(4.6, (0, 14 * d[1], 14 * d[2]), (0, ZERK_AT * d[1], ZERK_AT * d[2]))
    c2 = c + boss
    c2 = fillet_multi(c2, [(junction_edges(c2, c, boss), 0.8)], 'zerk boss')
    return c2, (0.0, ZERK_AT * d[1], ZERK_AT * d[2]), d


def cross_classify(fi: FaceInfo):
    if fi.kind == 'CYLINDER' and fi.radius is not None and near(fi.radius, TRUN_R, 0.02):
        return 'steel_machined'
    if fi.kind == 'PLANE' and fi.normal is not None:
        c = fi.center
        if max(abs(c[1]), abs(c[2])) > ARM_END - 0.05:
            return 'steel_machined'
    if fi.kind == 'CONE':
        c = fi.center
        if max(abs(c[1]), abs(c[2])) > ARM_END - 1.0:
            return 'steel_machined'
    return None


# ---------------------------------------------------------------------------------------------- joint set
def joint_pieces(phase, xc, free_outboard=False, spins=(20.0, 160.0, 250.0, 70.0), free_pair=1):
    """[(shape, mat, kind)] for one U-joint at shaft station xc: cross, four cups with seals and circlips (the
    outboard pair loose when free_outboard), grease zerk. kind marks cups for UVs."""
    out = []
    c, zp, zd = cross()
    out.append(dict(shape=c, mat='steel_cross', classify=cross_classify, kind='cross',
                    xform=xform(rot_x(phase), (xc, 0, 0))))
    for k in range(4):
        ang = math.radians(phase + 90 * k)
        d = (0.0, math.cos(ang), math.sin(ang))
        loose = free_outboard and k % 2 == free_pair
        cp = about_x_to(cup_free() if loose else cup(), (xc, 0, 0), d)
        out.append(dict(shape=cp, mat='steel_cup', kind='cup', uv=dict(origin=(xc, CUP_FACE * d[1], CUP_FACE * d[2]),
                                                                        axis=d, size=DC)))
        out.append(dict(shape=about_x_to(seal(), (xc, 0, 0), d), mat='rubber_seal', kind='seal'))
        if not loose:
            out.append(dict(shape=about_x_to(circlip(), (xc, 0, 0), d, spin=spins[k]), mat='steel_black_oxide',
                            kind='clip'))
    zd2 = (0.0, math.cos(math.radians(phase + 45)), math.sin(math.radians(phase + 45)))
    z = about_x_to(zerk(), (xc, ZERK_AT * zd2[1], ZERK_AT * zd2[2]), zd2)
    out.append(dict(shape=z, mat='zinc_plated', kind='zerk'))
    return out


def tube_xf(phase, xc):
    """Tube yoke: body toward +X (the weld), bores on the cross's k = 0 / 2 arms."""
    return xform(rot_x(phase), (xc, 0, 0))


def outboard_xf(phase, xc):
    """Outboard yoke: body toward -X, bores on the cross's k = 1 / 3 arms."""
    return xform(rot_x(phase + 90) @ rot_z(180), (xc, 0, 0))
