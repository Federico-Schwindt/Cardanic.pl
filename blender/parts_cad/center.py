"""Centre bearing sections as B-rep solids, part frame from the front tube weld (x = 0) toward +X up to the next tube
weld (length_mm). One part per centre joint:

  center_bearing        U-joint: end yoke on the stub, the joint, the next tube yoke
  center_bearing_cv     bolt-on CV joint: companion flange on the stub, then the CV end (boot, shaft, weld adapter)
  center_bearing_flex   flexible disc: three-arm companion flange on the stub, the disc and its weld flange
  center_bearing_dc     double cardan: end yoke, two joints on the centring H-yoke, the next tube yoke

All of them start with the same stub section: the tube swaged down to the stub, a ribbed boot with two band clamps, the
sealed centre bearing between stamped slingers and the stub nut. The carrier round the bearing (OEM rubber, Cardanic
PU, JXB billet) is built by the viewer at its real size from bearing_at_mm / bearing_r_mm, so it is not here.
"""
from __future__ import annotations

import math

import numpy as np

from cadlib import Piece, cyl_x, hex_x, revolve_smooth, revolve_x, rot_x, rot_z, xform
import ujoint as U
import yokes as Y

R = 44.5                  # tube radius at both welds
W = 92.1                  # 1350 span (station formulas follow the original exporter)
RS = 0.20 * W             # 18.42 shaft radius
LC = 55.0                 # swage length
X_CB = LC + 26 + 36       # 117: bearing station
RI, RO = RS + 1.5, RS + 15     # bearing bore / outer race radius
WC = 40.0                 # carrier width (slingers sit just outside)
XH0 = X_CB + WC / 2 + 3   # 140: stub nut seat
RH = RS + 7               # 25.42 end yoke hub radius
LH = 0.42 * W             # 38.68 hub length
XC = XH0 + LH + 0.85 * U.DC - 2 + 0.82 * U.DC     # 227.11: cross centre (as before, the viewer's layout knows it)
XW2 = XC + Y.XW_TUBE      # 292.04: next tube weld
X_NUT = XH0 + 10.0        # 150: washer face of the stub nut, where whatever rides on the stub begins
PHASE = 25.0

FORGED = dict(lin=0.06, ang=0.22, lite_scale=3.5, min_size=0.45, weld_deg=25.0)
TURNED = dict(lin=0.06, ang=0.20, lite_scale=3.0, min_size=0.5)
SMALL = dict(lin=0.08, ang=0.35, lite_scale=2.5, min_size=0.3)
RUBBER = dict(lin=0.15, ang=0.28, lite_scale=2.5, min_size=0.9)
JOINT_Q = dict(cup=dict(lin=0.03, ang=0.16, lite_scale=3.0, min_size=0.3), seal=dict(lin=0.3, ang=0.5, lite_scale=2.0, min_size=0.6),
               clip=SMALL, zerk=SMALL, cross=dict(lin=0.10, ang=0.30, lite_scale=3.0, min_size=0.45))


def stub():
    """Tube end swaged down to the shaft: weld chamfer, smooth shoulders, the shaft through the bearing."""
    prof = [(-3.0, 0), (-3.0, R - 2.6), (0.0, R - 0.4), (LC * 0.18, R - 0.9), (LC, RS + 5), (LC + 8, RS + 5),
            (LC + 10, RI), (XH0 + 4, RI), (XH0 + 4, 0)]
    return revolve_x(prof, [0, 0.3, 0.6, 26.0, 8.0, 0.8, 0.6, 0, 0])


def boot():
    """Ribbed rubber boot from the swage to the bearing (rounded crests, clamp seats at both ends)."""
    b0, b1 = LC * 0.55, X_CB - WC / 2 - 3
    r0, r1 = RS + 4.5, RS + 7.5
    ribs = 6
    pts = [(b0, RS + 2.0), (b0, r0 + 1.2), (b0 + 6.0, r0 + 1.2)]
    step = (b1 - b0 - 12.0) / ribs
    for i in range(ribs):
        rr = r0 + (r1 - r0) * (i + 0.5) / ribs
        x = b0 + 6.0 + i * step
        pts += [(x + step * 0.3, rr + 3.4), (x + step * 0.72, rr - 0.6)]
    pts += [(b1 - 6.0, r1 + 1.0), (b1, r1 + 1.0), (b1, RS + 2.0)]
    clamps = [(b0 + 3.0, r0 + 1.2), (b1 - 3.0, r1 + 1.0)]
    return revolve_smooth(pts), clamps


def clamp_band(x, r):
    """Pressed band clamp with a rolled edge."""
    return revolve_x([(x - 2.4, r - 0.2), (x - 2.4, r + 0.9), (x + 2.4, r + 0.9), (x + 2.4, r - 0.2)], [0, 0.35, 0.35, 0])


def bearing():
    """Sealed ball bearing: chamfered races, the rubber seal recessed between them with a lip ring."""
    h = 10.0
    inner = revolve_x([(X_CB - h, RI), (X_CB - h, RI + 3.0), (X_CB + h, RI + 3.0), (X_CB + h, RI)], [0.4, 0.5, 0.5, 0.4])
    outer = revolve_x([(X_CB - h, RO - 2.6), (X_CB - h, RO), (X_CB + h, RO), (X_CB + h, RO - 2.6)], [0.5, 0.7, 0.7, 0.5])
    seal = revolve_x([(X_CB - h + 0.8, RI + 2.9), (X_CB - h + 0.8, RO - 2.5), (X_CB + h - 0.8, RO - 2.5),
                      (X_CB + h - 0.8, RI + 2.9)], [0.3, 0.3, 0.3, 0.3])
    lips = []
    for s in (-1, 1):
        x = X_CB + s * (h - 0.6)
        lips.append(revolve_x([(x - 0.35, RI + 4.6), (x - 0.35, RI + 6.0), (x + 0.35, RI + 6.0), (x + 0.35, RI + 4.6)],
                              [0.2, 0.2, 0.2, 0.2]))
    return inner, outer, seal, lips


def slinger(s):
    """Stamped dust slinger: a dished disc pressed on the shaft beside the bearing."""
    from build123d import Plane
    x = X_CB + WC / 2 + 1.5
    prof = [(x, RI + 0.2), (x, RO + 1.0), (x + 2.2, RO + 6.5), (x + 3.2, RO + 6.5), (x + 1.0, RO + 0.6), (x + 1.0, RI + 0.2)]
    sl = revolve_x(prof, [0, 1.5, 0.4, 0.4, 1.0, 0])
    return sl if s > 0 else sl.mirror(Plane(origin=(X_CB, 0, 0), z_dir=(1, 0, 0)))


def nut():
    """Stub nut (M38 x 1.5, hex AF 55) with a turned washer face toward the yoke."""
    af = 55.0
    n = hex_x(af, XH0, XH0 + 9.0)
    face = revolve_x([(XH0 + 8.5, RI), (XH0 + 8.5, af / 2 - 1.0), (XH0 + 10.0, af / 2 - 2.0), (XH0 + 10.0, RI)],
                     [0, 0.3, 0.3, 0])
    return n + face


def stub_section():
    """The pieces every centre part starts with, up to the stub nut."""
    pieces = []
    pieces.append(Piece(stub(), U.PAINT, name='stub', **TURNED))
    bt, clamps = boot()
    pieces.append(Piece(bt, 'rubber_boot', name='boot', **RUBBER))
    for x, r in clamps:
        pieces.append(Piece(clamp_band(x, r), 'zinc_plated', name='clamp', **SMALL))
    inner, outer, seal, lips = bearing()
    pieces += [Piece(inner, 'steel_machined', name='race_in', **TURNED), Piece(outer, 'steel_machined', name='race_out', **TURNED),
               Piece(seal, 'rubber_seal', name='bearing_seal', **TURNED)]
    pieces += [Piece(l, 'rubber_seal', name='lip', **SMALL) for l in lips]
    for s in (-1, 1):
        pieces.append(Piece(slinger(s), 'zinc_plated', name='slinger', **TURNED))
    pieces.append(Piece(nut(), 'zinc_dark', name='nut', **SMALL))
    return pieces


def section_meta(weld2, joint_at, **extra):
    return dict(length_mm=round(weld2, 3), weld_r2_mm=R, joint_at_mm=round(joint_at, 3), bearing_at_mm=round(X_CB, 3),
                bearing_r_mm=round(RO, 3), stub_r_mm=round(RI, 3), tip_mm=round(weld2, 3), **extra)


def moved(pieces, dx):
    """Pieces authored in an end part frame (tube weld at x = 0, the part toward -X), shifted along the shaft."""
    for p in pieces:
        if p.xform is None:
            p.xform = xform(np.eye(3), (dx, 0, 0))
        else:
            m = np.asarray(p.xform)
            p.xform = xform(m[:, :3], m[:, 3] + np.array([dx, 0.0, 0.0]))
    return pieces


def joint(xc):
    out = []
    for d in U.joint_pieces(PHASE, xc):
        k = d['kind']
        q = JOINT_Q.get(k, JOINT_Q['cross'])
        out.append(Piece(d['shape'], d['mat'], classify=d.get('classify'), uv=d.get('uv'), name=k, xform=d.get('xform'), **q))
    return out


def center_bearing():
    pieces = stub_section()
    # end yoke: body toward -X (the bearing), ears on the cross's k = 1 / 3 arms
    ey, cls = Y.end_yoke(RH, XC - X_NUT)
    pieces.append(Piece(ey, U.PAINT, classify=cls, name='end_yoke', xform=xform(rot_x(PHASE + 90) @ rot_z(180), (XC, 0, 0)),
                        **FORGED))
    pieces += joint(XC)
    # next tube yoke: body toward +X, welded to the next tube at XW2
    pieces.append(Piece(Y.tube_yoke(), U.PAINT, classify=Y.yoke_classify(), name='tube_yoke2',
                        xform=xform(rot_x(PHASE), (XC, 0, 0)), **FORGED))
    return pieces, section_meta(XW2, XC)


# ---------------------------------------------------------------------------------------------- bolt-on CV joint
CV_BOLTS, CV_PCD = 6, 100.0          # the default pattern of the configurator; the viewer builds the race and its bolts
CV_RACE_R = CV_PCD / 2 + 5.2 + 7.5   # 62.7: race radius the viewer derives from that pattern
CV_HUB = 22.0                        # companion flange: hub length on the stub
CV_FLANGE_T = 10.0


def companion_flange(x0, x1, rf, bolts=CV_BOLTS, r_bc=CV_PCD / 2, r_hole=4.3):
    """Companion flange splined on the stub: a turned hub radiused into a round flange whose face (x1) carries the CV
    race. The bolts thread into it, so the back face shows the tapped holes."""
    xd = x1 - CV_FLANGE_T
    body = revolve_x([(x0, 0), (x0, RH - 1.2), (x0 + 1.2, RH), (xd, RH), (xd, rf - 1.0), (xd + 1.0, rf), (x1 - 0.8, rf),
                      (x1, rf - 0.8), (x1, 0)], [0, 0, 0.3, 9.0, 0.4, 0.3, 0.3, 0, 0])
    for i in range(bolts):
        a = math.radians(360.0 * i / bolts)
        body = body - cyl_x(r_hole, xd - 1.0, x1 + 1.0).translate((0, r_bc * math.cos(a), r_bc * math.sin(a)))
    return body


def center_bearing_cv():
    """The stub carries a companion flange; the CV joint bolts to it and its shaft runs into the weld adapter of the
    next tube (cv.py, the same boot and adapter as the CV end). Race, bolts, can and clamps come from the viewer."""
    import cv as CV
    cv_pieces, cv_meta = CV.cv_end()
    face = X_NUT + CV_HUB + CV_FLANGE_T          # 182: flange face = CV race face
    weld2 = face + cv_meta['cv_tip_mm']           # 327.6
    pieces = stub_section()
    pieces.append(Piece(companion_flange(X_NUT, face, CV_RACE_R - 0.9), U.PAINT, name='companion_flange', **TURNED))
    pieces += moved(cv_pieces, weld2)
    stations = {k: cv_meta[k] for k in ('cv_tip_mm', 'can_at_mm', 'boot_r_mm', 'shaft_r_mm', 'clamp_at_mm')}
    return pieces, section_meta(weld2, face + 18.0, **stations)


# ---------------------------------------------------------------------------------------------- flexible disc
FLEX_HUB = 24.0


def center_bearing_flex():
    """A three-arm companion flange on the stub drives the disc; the disc drives the weld flange of the next tube."""
    import flex as F
    fl_pieces, _ = F.flex_end(companion=(RH, FLEX_HUB))
    weld2 = X_NUT + FLEX_HUB - F.COMPANION_BACK   # the hub starts on the nut face
    pieces = stub_section() + moved(fl_pieces, weld2)
    return pieces, section_meta(weld2, weld2 + (F.FRONT + F.BACK) / 2)


# ---------------------------------------------------------------------------------------------- double cardan
def center_bearing_dc():
    """End yoke on the stub, cross A, the centring H-yoke, cross B and the next tube yoke (the head of the double
    cardan end, turned round so that it starts on the stub)."""
    xa = XC
    xb = xa + Y.DC_SPAN
    weld2 = xb + Y.XW_TUBE
    pieces = stub_section()
    ey, cls = Y.end_yoke(RH, xa - X_NUT)
    pieces.append(Piece(ey, U.PAINT, classify=cls, name='end_yoke', xform=xform(rot_x(PHASE) @ rot_z(180), (xa, 0, 0)),
                        **FORGED))
    hy, hcls = Y.h_yoke()
    pieces.append(Piece(hy, U.PAINT, classify=hcls, name='h_yoke', xform=xform(rot_x(PHASE + 90), ((xa + xb) / 2, 0, 0)),
                        **FORGED))
    pieces += joint(xa) + joint(xb)
    pieces.append(Piece(Y.tube_yoke(), U.PAINT, classify=Y.yoke_classify(), name='tube_yoke2',
                        xform=xform(rot_x(PHASE), (xb, 0, 0)), **FORGED))
    return pieces, section_meta(weld2, (xa + xb) / 2)
