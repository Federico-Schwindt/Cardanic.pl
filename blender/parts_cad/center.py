"""Centre bearing section (U-joint at the bearing) as B-rep solids, part frame from the front tube weld (x = 0) toward
+X up to the next tube weld (length_mm).

Stub swaged down from the tube, ribbed boot with two band clamps, sealed centre bearing between stamped slingers, the
stub nut, an end yoke on the stub, the U-joint and the next tube yoke. The carrier round the bearing (OEM rubber,
Cardanic PU, JXB billet) is built by the viewer at its real size from bearing_at_mm / bearing_r_mm, so it is not here.
"""
from __future__ import annotations

import math

from cadlib import Piece, hex_x, revolve_smooth, revolve_x, rot_x, rot_z, xform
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


def center_bearing():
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
    # end yoke: body toward -X (the bearing), ears on the cross's k = 1 / 3 arms
    ey, cls = Y.end_yoke(RH, XC - (XH0 + 10.0))
    pieces.append(Piece(ey, U.PAINT, classify=cls, name='end_yoke', xform=xform(rot_x(PHASE + 90) @ rot_z(180), (XC, 0, 0)),
                        **FORGED))
    for d in U.joint_pieces(PHASE, XC):
        k = d['kind']
        q = JOINT_Q.get(k, JOINT_Q['cross'])
        pieces.append(Piece(d['shape'], d['mat'], classify=d.get('classify'), uv=d.get('uv'), name=k, xform=d.get('xform'), **q))
    # next tube yoke: body toward +X, welded to the next tube at XW2
    pieces.append(Piece(Y.tube_yoke(), U.PAINT, classify=Y.yoke_classify(), name='tube_yoke2',
                        xform=xform(rot_x(PHASE), (XC, 0, 0)), **FORGED))
    meta = dict(length_mm=round(XW2, 3), weld_r2_mm=R, joint_at_mm=round(XC, 3), bearing_at_mm=round(X_CB, 3),
                bearing_r_mm=round(RO, 3), stub_r_mm=round(RI, 3), tip_mm=round(XW2, 3))
    return pieces, meta
