"""Pressed centre-bearing carrier. X is the shaft axis, +Y is up. Dimensions in mm."""
from __future__ import annotations

import math

from build123d import (Box, BuildLine, BuildSketch, Circle, GeomType, Line, Locations, Mode, Plane, Rectangle,
                       SlotOverall, ThreePointArc, extrude, make_face, sweep)

from cadlib import (Piece, about_x_to, cyl_axis, edges_on, fillet_multi, hex_x, junction_edges, profile_face,
                    revolve_x, safe_fillet)


def _polar(radius, degrees):
    a = math.radians(degrees)
    return radius * math.cos(a), radius * math.sin(a)


def _cushion():
    # One half of the mould section, from the bonded sleeve out to the pressed ring.
    # The flat valley takes the window mouths; both sealing beads stand proud of it.
    section = [(18.2, 36), (19.3, 37.2), (19.3, 38.4), (17.4, 39.8),
               (14.2, 40.7), (14.2, 51.2), (16.7, 52.8), (17.2, 54.0),
               (16.8, 55.0), (15.7, 56)]
    blends = [0, 0.8, 0.85, 1.2, 0.9, 1.0, 1.2, 0.8, 0.65, 0]
    rubber = revolve_x(section + [(-x, r) for x, r in reversed(section)], blends + blends[::-1])
    with BuildSketch(Plane.YZ.offset(-23)) as windows:
        for angle in (129, 180, 231):
            # Annular slots with round ends, all lying beneath the bearing axis.
            start, end = angle - 15, angle + 15
            radius, half = 46, 3.8
            def cap_mid(a, sign):
                y, z = _polar(radius, a)
                dy, dz = _polar(half, a + sign * 90)
                return y + dy, z + dz

            with BuildLine():
                ThreePointArc(_polar(radius + half, start), _polar(radius + half, angle), _polar(radius + half, end))
                ThreePointArc(_polar(radius + half, end), cap_mid(end, 1), _polar(radius - half, end))
                ThreePointArc(_polar(radius - half, end), _polar(radius - half, angle), _polar(radius - half, start))
                ThreePointArc(_polar(radius - half, start), cap_mid(start, -1), _polar(radius + half, start))
            make_face()
    holes = extrude(windows.sketch, amount=46, dir=(1, 0, 0))
    rubber = rubber.cut(*holes.solids())
    mouths = [e for e in edges_on(rubber, holes) if abs(abs(e.position_at(0.5).X) - 14.2) < 0.001]
    return fillet_multi(rubber, [(mouths, 0.9)], 'carrier cushion window mouths')


def _strap():
    # The swept path follows the underside of the feet and the inside of the crown.
    # A 5.7 mm bend on this skin gives a 3 mm inside radius above each flat foot.
    radius, bend, floor, end = 58.0, 5.7, -76.0, 121.5
    angle = math.radians(71)
    c, s = math.cos(angle), math.sin(angle)
    tangent = (radius * c, -radius * s)
    cy = floor + bend
    knee_y = cy - bend * c
    knee_z = tangent[1] - (tangent[0] - knee_y) * c / s
    cz = knee_z - bend * s
    arc_mid = (cy - bend * math.cos(angle / 2), cz + bend * math.sin(angle / 2))
    with BuildLine() as spine:
        Line((floor, -end), (floor, cz))
        ThreePointArc((floor, cz), arc_mid, (knee_y, knee_z))
        Line((knee_y, knee_z), tangent)
        ThreePointArc(tangent, (radius, 0), (tangent[0], -tangent[1]))
        Line((tangent[0], -tangent[1]), (knee_y, -knee_z))
        ThreePointArc((knee_y, -knee_z), (arc_mid[0], -arc_mid[1]), (floor, -cz))
        Line((floor, -cz), (floor, end))

    # Both edges turn up at 32 degrees. Offset the top skin along the sheet normal
    # so the returns retain the gauge through the fold and out to the sheared edge.
    t, root, tip = 2.7, 13.3, 17.7
    tilt = math.radians(32)
    rise = (tip - root) * math.tan(tilt)
    lip_x, lip_y = tip - t * math.sin(tilt), rise + t * math.cos(tilt)
    inner_root = root - t * math.tan(tilt / 2)
    section = [(-tip, rise), (-root, 0), (root, 0), (tip, rise),
               (lip_x, lip_y), (inner_root, t), (-inner_root, t), (-lip_x, lip_y)]
    plane = Plane(origin=(0, floor, -end), x_dir=(1, 0, 0), z_dir=(0, 0, 1))
    gauge = profile_face(section, [0.4, 5.7, 5.7, 0.4, 0.4, 3, 3, 0.4], plane)
    strap = sweep(gauge, path=Plane.YZ.from_local_coords(spine.wire()))

    # A radiused blank leaves a broad flat washer land and rounds off both returns
    # at each toe. Plane.XZ has its normal towards -Y.
    toe = end - 1
    blank = profile_face([(-18, -toe), (18, -toe), (18, toe), (-18, toe)], 12, Plane.XZ.offset(-80))
    trim = extrude(blank, amount=170, dir=(0, -1, 0))
    strap = strap & trim
    with BuildSketch(Plane.XZ.offset(70)) as slots:
        with Locations((0, -105.5), (0, 105.5)):
            SlotOverall(16, 10.5, rotation=90)
    punch = extrude(slots.sketch, amount=11, dir=(0, -1, 0))
    strap = strap.cut(*punch.solids())
    return fillet_multi(strap, [(edges_on(strap, trim), 0.16), (edges_on(strap, punch), 0.35)],
                        'carrier rolled toes and slots')


def carrier_oem():
    # The 20 mm bearing seat has lead-ins on both sides of the 68 mm bore.
    sleeve = revolve_x([(-21, 34.9), (-10, 34), (10, 34), (21, 34.9),
                        (21, 36), (-21, 36)], [0.22, 0, 0, 0.22, 0.28, 0.28])
    outer = revolve_x([(-18.5, 56), (18.5, 56), (18.5, 58), (-18.5, 58)], 0.45)
    metal = dict(lin=0.11, ang=0.39, min_size=0.55, lite_scale=3.4)
    pieces = [
        Piece(sleeve, 'zinc_plated', name='bearing_sleeve', **metal),
        Piece(_cushion(), 'rubber', name='bonded_cushion', lin=0.12, ang=0.38, min_size=0.55, lite_scale=3.2),
        Piece(outer, 'zinc_plated', name='outer_shell', **metal),
        Piece(_strap(), 'paint_satin_black', name='pressed_saddle', **metal),
    ]
    return pieces, {}


# ---------------------------------------------------------------------------------------------- Cardanic PU
# Billet housing with two flat mounting tabs and the cast polyurethane insert (their BMW unit, photos pu-bmw-1..3).
# Like the OEM carrier it is modelled round a 34 mm bearing seat with the bearing centre at the origin; the viewer
# scales it to the bearing and picks the finish (bare or powder coated housing, PU 85A or 95A).
RB = 34.0
PU_RO, PU_RI, PU_HW = 60.0, 50.6, 22.0          # housing: outer radius, bore radius, half width
PU_TAB_Y, PU_TAB_T, PU_TAB_W = -40.0, 6.0, 32.0  # tab: top face, thickness, width along the shaft
PU_TAB_END, PU_SLOT_Z = 94.0, 77.0


def _plate(points, radii, y_top, thick):
    """Flat plate lying in X-Z: outline [(x, z)] with rounded corners, top face at y_top."""
    return extrude(profile_face(points, radii, Plane.XZ.offset(-y_top)), amount=thick, dir=(0, -1, 0))


def _along_x(e):
    """A straight edge parallel to the shaft (where a root blend runs out on a flat face, for one)."""
    a, b = e.position_at(0), e.position_at(1)
    return abs(a.Y - b.Y) < 1e-3 and abs(a.Z - b.Z) < 1e-3 and abs(a.X - b.X) > 1.0


def _broken_edges(shape, keep, size, label):
    """Small chamfer on the edges that pass `keep(edge, midpoint)` (sheared or milled edges are never left sharp).
    Tried at the full size, then finer; the shape comes back untouched if none works."""
    edges = [e for e in shape.edges() if keep(e, e.position_at(0.5))]
    for k in (1.0, 0.6):
        try:
            out = shape.chamfer(size * k, None, edges)
            if out.is_valid:
                return out
        except Exception:
            pass
    print(f'  chamfer {label}: FAILED ({len(edges)} edges)', flush=True)
    return shape


def _pu_housing():
    ring = revolve_x([(-PU_HW, PU_RI), (-PU_HW, PU_RO - 1.0), (-PU_HW + 1.0, PU_RO), (PU_HW - 1.0, PU_RO),
                      (PU_HW, PU_RO - 1.0), (PU_HW, PU_RI)], [0.3, 0.25, 0.25, 0.25, 0.25, 0.3])
    # Each tab is a root (it starts inside the housing wall and takes the weld blend) and the free plate beyond it.
    # The plate gets its slot and its broken edges while it is still a plain prism: a chamfer that has to stop
    # where the weld blend runs out does not build.
    hw, z0, zr = PU_TAB_W / 2, 36.0, 60.0
    with BuildSketch(Plane.XZ.offset(-(PU_TAB_Y + 1))) as slots:
        with Locations((0, -PU_SLOT_Z), (0, PU_SLOT_Z)):
            SlotOverall(20, 11, rotation=90)
    punch = extrude(slots.sketch, amount=PU_TAB_T + 2, dir=(0, -1, 0))

    def sheared(e, p):
        on_face = abs(p.Y - PU_TAB_Y) < 0.01 or abs(p.Y - PU_TAB_Y + PU_TAB_T) < 0.01
        return on_face and not (_along_x(e) and abs(abs(p.Z) - zr) < 0.01)      # not the face it shares with the root

    roots, plates = [], []
    for s in (1, -1):
        roots.append(_plate([(-hw, s * z0), (hw, s * z0), (hw, s * zr), (-hw, s * zr)], 0, PU_TAB_Y, PU_TAB_T))
        plate = _plate([(-hw, s * zr), (hw, s * zr), (hw, s * PU_TAB_END), (-hw, s * PU_TAB_END)], [0, 0, 7, 7],
                       PU_TAB_Y, PU_TAB_T).cut(*punch.solids())
        plates.append(_broken_edges(plate, sheared, 0.6, 'pu tab edges'))
    body = ring + roots[0] + roots[1]
    # the welds: a generous blend where each tab runs into the ring
    seams = junction_edges(body, ring, roots[0]) + junction_edges(body, ring, roots[1])
    body = safe_fillet(body, [(seams, 4.5)], 'pu tab roots')
    return body + plates[0] + plates[1]


def _pu_insert():
    """One casting: the body pressed into the housing bore, a lip over the housing face, a trough and the raised
    collar that reaches forward round the bearing."""
    pts = [(21.0, RB), (-33.0, RB), (-34.0, RB + 1.0), (-34.0, 41.0), (-8.0, 42.0), (-8.0, 48.6), (-24.5, 49.4),
           (-24.5, 60.8), (-22.0, 60.8), (-22.0, PU_RI), (20.2, PU_RI), (21.0, PU_RI - 0.8)]
    return revolve_x(pts, [0.4, 0, 0.5, 2.2, 2.6, 2.6, 2.0, 1.2, 0.4, 0, 0.3, 0.3])


def carrier_pu():
    alu = dict(lin=0.08, ang=0.26, min_size=0.5, lite_scale=3.0)
    pieces = [
        Piece(_pu_housing(), 'billet_aluminium', name='housing', **alu),
        Piece(_pu_insert(), 'pu_orange', name='pu_insert', lin=0.08, ang=0.24, min_size=0.5, lite_scale=3.0),
    ]
    return pieces, {}


# ---------------------------------------------------------------------------------------------- JXB billet
# Two-piece anodised billet ring with a drilled ear on each side at the split line, a black split insert round the
# bearing and its stepped boot toward the front tube (photos jxb-1, jxb-2). The laser etching on the front face is a
# texture the viewer lays over it.
JX_RO, JX_RI, JX_HW = 58.0, 47.0, 18.0
JX_EAR_T, JX_EAR_W, JX_EAR_FILLET = 10.0, 30.0, 8.0   # ear: thickness (it stands on the split plane), width, root radius
JX_EYE_Z, JX_EYE_R = 84.0, 10.5
JX_SCREW_Z = 66.0
STUB_R = 19.92                                   # shaft in front of the bearing (centre.py RI)


def _jxb_housing():
    # The ears are milled from the same billet. The middle of the ring, as wide as the ears, is one extrusion of the
    # section seen along the shaft (the ring and both ears, run together through a large concave radius) trimmed
    # round the eyes in plan; the two shoulders of the ring beside it are turned. They meet on flat faces only, which
    # keeps the booleans clean (a ring fused with ears that share its cylinder comes out invalid).
    hw, z0, z1 = JX_EAR_W / 2, 50.0, JX_EYE_Z + JX_EAR_W / 2 + 1
    with BuildSketch(Plane.YZ) as sk:            # local (u, v) = (Y, Z)
        Circle(JX_RO)
        Circle(JX_RI, mode=Mode.SUBTRACT)
        with Locations((JX_EAR_T / 2, (z0 + z1) / 2), (JX_EAR_T / 2, -(z0 + z1) / 2)):
            Rectangle(JX_EAR_T, z1 - z0)
    section = max(sk.sketch.faces(), key=lambda f: f.area)
    roots = [v for v in section.vertices() if JX_RO - 2 < abs(v.Z) < JX_RO + 0.5 and -0.1 < v.Y < JX_EAR_T + 0.1]
    section = section.fillet_2d(JX_EAR_FILLET, roots)
    plan = Box(JX_EAR_W + 2, 4 * JX_RO, 2 * JX_EYE_Z)
    for s in (1, -1):
        plan = plan + cyl_axis(hw, (0, -20, s * JX_EYE_Z), (0, 20, s * JX_EYE_Z))
    body = extrude(section, amount=hw, both=True) & plan
    for s in (1, -1):
        body = body + revolve_x([(s * hw, JX_RI), (s * hw, JX_RO), (s * (JX_HW - 1.4), JX_RO), (s * JX_HW, JX_RO - 1.4),
                                 (s * JX_HW, JX_RI + 0.8), (s * (JX_HW - 0.8), JX_RI)], [0, 0, 0.3, 0.3, 0.3, 0.2])
    for s in (1, -1):
        body = body - cyl_axis(JX_EYE_R, (0, JX_EAR_T + 1, s * JX_EYE_Z), (0, -1, s * JX_EYE_Z))
        # counterbore for the clamp screw that pulls the two halves together
        body = body - cyl_axis(5.6, (0, JX_EAR_T + 1, s * JX_SCREW_Z), (0, JX_EAR_T - 5.5, s * JX_SCREW_Z))
    # the split line between the upper and the lower half: a fine groove across both faces (the ears cover it outside)
    for sx in (1, -1):
        for sz in (1, -1):
            body = body - Box(0.9, 0.5, JX_RO - JX_RI + 2).translate((sx * JX_HW, 0, sz * (JX_RO + JX_RI) / 2))
    # set screw seat in the band
    a = math.radians(32)
    d = (0.0, math.cos(a), math.sin(a))
    body = body - cyl_axis(3.4, (6.0, d[1] * (JX_RO - 2.2), d[2] * (JX_RO - 2.2)), (6.0, d[1] * (JX_RO + 1), d[2] * (JX_RO + 1)))
    def bores(e, p):
        # the mouths of the eyes and of the screw counterbores (the ear outline runs tangent into the root radius,
        # where a chamfer cannot stop)
        on_face = abs(p.Y - JX_EAR_T) < 0.01 or abs(p.Y) < 0.01
        return on_face and e.geom_type == GeomType.CIRCLE and e.radius < JX_EYE_R + 0.5 and abs(p.Z) > JX_RO
    return _broken_edges(body, bores, 0.8, 'jxb eye mouths'), d


def _cap_screw(z):
    """M6 socket head cap screw standing in its counterbore, hex socket up."""
    head = cyl_axis(5.0, (0, JX_EAR_T - 5.5, z), (0, JX_EAR_T + 0.4, z))
    socket = hex_x(5.0, 0, 3.6, chamfer=(False, False))
    return head - about_x_to(socket, (0, JX_EAR_T + 0.4 - 3.5, z), (0, 1, 0))


def _jxb_insert():
    ring = revolve_x([(16.5, RB), (-15.6, RB), (-16.4, RB + 0.8), (-16.4, JX_RI - 0.5), (16.5, JX_RI - 0.5)],
                     [0.3, 0, 0.3, 0.4, 0.4])
    return ring - Box(40, 0.9, 2 * JX_RI + 2)      # split like the housing


def _jxb_boot():
    """Stepped sleeve from the insert down to the shaft, three steps."""
    r0, r1, steps = 40.0, STUB_R + 1.5, 3
    pts = [(-15.0, r1 - 1.5), (-15.0, r0 - 1.0)]
    x = -16.5
    for i in range(steps):
        r = r0 - (r0 - r1) * i / steps
        rn = r0 - (r0 - r1) * (i + 1) / steps
        pts += [(x, r), (x - 5.2, r), (x - 6.0, rn + 0.6)]
        x -= 6.0
    pts += [(x - 2.5, r1), (x - 3.0, r1 - 1.5)]
    return revolve_x(pts[::-1], 0.5)


def carrier_jxb():
    alu = dict(lin=0.08, ang=0.26, min_size=0.5, lite_scale=3.0)
    small = dict(lin=0.08, ang=0.4, min_size=0.3, lite_scale=2.5)
    housing, d = _jxb_housing()
    grub = cyl_axis(2.9, (6.0, d[1] * (JX_RO - 2.2), d[2] * (JX_RO - 2.2)), (6.0, d[1] * (JX_RO - 0.5), d[2] * (JX_RO - 0.5)))
    pieces = [
        Piece(housing, 'anodized_black', name='housing', **alu),
        Piece(_jxb_insert(), 'insert_black', name='split_insert', **alu),
        Piece(_jxb_boot(), 'insert_black', name='stepped_boot', lin=0.1, ang=0.3, min_size=0.5, lite_scale=3.0),
        Piece(grub, 'steel_black_oxide', name='set_screw', **small),
    ]
    pieces += [Piece(_cap_screw(s * JX_SCREW_Z), 'zinc_plated', name='clamp_screw', **small) for s in (1, -1)]
    return pieces, {}
