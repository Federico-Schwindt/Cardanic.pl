"""Pressed centre-bearing carrier. X is the shaft axis, +Y is up. Dimensions in mm."""
from __future__ import annotations

import math

from build123d import (BuildLine, BuildSketch, Line, Locations, Plane, SlotOverall,
                       ThreePointArc, extrude, make_face, sweep)

from cadlib import Piece, edges_on, fillet_multi, profile_face, revolve_x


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
