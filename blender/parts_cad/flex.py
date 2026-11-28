"""Three-arm weld flange and six-bush flexible disc coupling. Dimensions in the part frame, mm."""
from __future__ import annotations

import math

from build123d import Axis, BuildLine, BuildSketch, Locations, Plane, SlotOverall, ThreePointArc, extrude, make_face

from cadlib import FaceInfo, Piece, about_x_to, cyl_x, edges_on, fillet_multi, hex_x, profile_face, revolve_x
from ujoint import PAINT, near, par

PHASE = 25.0
BOLT_CIRCLE = 44.0
ANGLES = tuple(PHASE + 30 + 60 * i for i in range(6))
LITE_SCALE = 3.8         # the six sets of turned hardware dominate the phone mesh
SMALL = dict(lin=0.09, ang=0.44, lite_scale=LITE_SCALE)
RUBBER = dict(lin=0.14, ang=0.43, min_size=0.48, lite_scale=LITE_SCALE)
FRONT, BACK = -60.5, -34.5       # rubber faces, before the raised pads
SLEEVE_FRONT, SLEEVE_BACK = FRONT - 4.4, BACK + 4.4
WASHER_THICKNESS = 1.15
POCKET_DEPTH = 5.6
WEB_WIDTH = 2.8
INSERT_TOP = 7.15


def _rotate(y, z, angle):
    a = math.radians(angle)
    return (y * math.cos(a) - z * math.sin(a), y * math.sin(a) + z * math.cos(a))


def _rim_edges(shape, x):
    return [e for e in shape.edges() if near(e.bounding_box().min.X, x, 0.001)
            and near(e.bounding_box().max.X, x, 0.001)]


def _flange_blank():
    # Each R10 root circle is externally tangent to both the R12 eye and the circular hub.
    hub, eye, root = 30.65, 12.0, 10.0
    bc = BOLT_CIRCLE
    cy = ((hub + root)**2 + bc**2 - (eye + root)**2) / (2 * bc)
    cz = math.sqrt((hub + root)**2 - cy**2)
    uy, uz = -cy / (hub + root), -cz / (hub + root)
    vy, vz = (bc - cy) / (eye + root), -cz / (eye + root)
    h = (cy + root * uy, cz + root * uz)
    t = (cy + root * vy, cz + root * vz)
    d = math.hypot(uy + vy, uz + vz)
    m = (cy + root * (uy + vy) / d, cz + root * (uz + vz) / d)

    with BuildSketch(Plane.YZ.offset(-34.0)) as sk:
        with BuildLine():
            for a in ANGLES[1::2]:
                hl, ml, tl = [_rotate(y, -z, a) for y, z in (h, m, t)]
                hr, mr, tr = [_rotate(y, z, a) for y, z in (h, m, t)]
                ThreePointArc(hl, ml, tl)
                ThreePointArc(tl, _rotate(bc + eye, 0, a), tr)
                ThreePointArc(tr, mr, hr)
                ThreePointArc(hr, _rotate(hub, 0, a + 60), _rotate(h[0], -h[1], a + 120))
        make_face()
    flange = extrude(sk.sketch, amount=12, dir=(1, 0, 0))
    flange = flange.chamfer(1.0, None, _rim_edges(flange, -34))
    return fillet_multi(flange, [(_rim_edges(flange, -22), 1.5)], 'flex arm back roll')


def _flange_finish(fi: FaceInfo):
    if fi.kind == 'PLANE' and near(fi.center[0], -34) and par(fi.normal, (1, 0, 0)):
        return 'steel_faced'
    if fi.kind in ('CYLINDER', 'CONE') and par(fi.axis, (1, 0, 0)) and near(math.hypot(*fi.loc[1:]), BOLT_CIRCLE):
        if fi.kind == 'CONE' or fi.radius < 9:
            return 'steel_machined'
    return None


def _flange():
    neck = revolve_x([(-22, 0), (-22, 29), (-18.5, 29), (-11, 31), (-5, 45.1),
                      (-1, 45.1), (0, 44.1), (0, 0)], [0, 0, 11, 10, 6, 0, 0, 0])
    flange = _flange_blank() + neck
    # The moulded pads and projecting sleeves register in counterbores on the mating side.
    cutter = revolve_x([(-36, 0), (-36, 14.6), (-34, 14.2), (-32.3, 12.0), (-32.3, 8.45),
                        (SLEEVE_BACK, 8.45), (SLEEVE_BACK, 5.8), (SLEEVE_BACK + 0.55, 5.25),
                        (-22.6, 5.25), (-21, 6.85), (-21, 0)])
    return flange.cut(*(cutter.translate((0, *_rotate(BOLT_CIRCLE, 0, a))) for a in ANGLES[1::2]))


COMPANION_BACK = FRONT + BACK + 22.0     # -73: back face of the companion flange (the weld flange back face, mirrored)


def _companion(hub_r, hub_len):
    """The flange on the other side of the disc (a stub or an output shaft instead of a tube): the three-arm blank
    with its counterbores, mirrored through the mid plane of the disc and turned onto the other three bushes, on a
    turned hub of radius hub_r that starts hub_len behind the flange."""
    cutter = revolve_x([(-36, 0), (-36, 14.6), (-34, 14.2), (-32.3, 12.0), (-32.3, 8.45),
                        (SLEEVE_BACK, 8.45), (SLEEVE_BACK, 5.8), (SLEEVE_BACK + 0.55, 5.25),
                        (-22.6, 5.25), (-21, 6.85), (-21, 0)])
    arms = _flange_blank().cut(*(cutter.translate((0, *_rotate(BOLT_CIRCLE, 0, a))) for a in ANGLES[1::2]))
    arms = arms.mirror(Plane.YZ.offset((FRONT + BACK) / 2)).rotate(Axis.X, 60)
    x0 = COMPANION_BACK - hub_len
    hub = revolve_x([(x0, 0), (x0, hub_r - 1.2), (x0 + 1.2, hub_r), (COMPANION_BACK - 9, hub_r), (COMPANION_BACK, 29.5),
                     (COMPANION_BACK + 3, 29.5), (COMPANION_BACK + 3, 0)], [0, 0, 0.3, 7, 2.5, 0, 0])
    return arms + hub


def _disc_outline(x0, x1, offset, roll):
    # Parallel offsets keep the groove concentric with every eye and waist.
    eye, waist = 16.3, 50.4
    gap = waist - BOLT_CIRCLE * math.cos(math.pi / 6)
    hollow = ((BOLT_CIRCLE / 2)**2 + gap**2 - eye**2) / (2 * (eye - gap))
    cy, cz = _rotate(waist + hollow, 0, 30)
    fraction = (eye + offset) / (eye + hollow)
    ty, tz = BOLT_CIRCLE + (cy - BOLT_CIRCLE) * fraction, cz * fraction
    with BuildSketch(Plane.YZ.offset(x0)) as sk:
        with BuildLine():
            for a in ANGLES:
                end = _rotate(ty, tz, a)
                ThreePointArc(_rotate(ty, -tz, a), _rotate(BOLT_CIRCLE + eye + offset, 0, a), end)
                ThreePointArc(end, _rotate(waist + offset, 0, a + 30), _rotate(ty, -tz, a + 60))
        make_face()
    body = extrude(sk.sketch, amount=x1 - x0, dir=(1, 0, 0))
    if roll:
        body = fillet_multi(body, [(_rim_edges(body, x0) + _rim_edges(body, x1), roll)], 'flex mould perimeter')
    return body


def _disc():
    # Lower the pocket floors symmetrically while keeping both pad seating faces fixed.
    front, back = FRONT - 2.2 + POCKET_DEPTH, BACK + 2.2 - POCKET_DEPTH
    mid = (front + back) / 2
    left, right = mid - 1.8, mid + 1.8
    body = _disc_outline(left - 1, right + 1, -1.45, 0)
    body = body.fuse(_disc_outline(front, left, 1.25, 1.15), _disc_outline(right, back, 1.25, 1.15))
    roots = [e for x in (left, right) for e in _rim_edges(body, x)]
    body = fillet_multi(body, [(roots, 0.45)], 'flex groove roots')
    pad = revolve_x([(-0.4, 0), (-0.4, 15.5), (0, 15.5), (POCKET_DEPTH - 2.2, 14.15),
                     (POCKET_DEPTH - 0.45, 12.35), (POCKET_DEPTH, 11.75), (POCKET_DEPTH, 0)],
                    [0, 0, 0, 1.0, 0.7, 0.35, 0])
    bore_ring = revolve_x([(-0.4, 21.5), (-0.4, 25.8), (0, 25.8), (1.8, 25.0), (1.8, 21.5)],
                          [0, 0, 0, 0.45, 0])
    # Drafted radial webs taper in height towards the mouth of the centre bore.
    web_face = profile_face([(-0.5, 24), (1.65, 24), (4.65, 38), (-0.5, 38)], 0,
                            Plane.XY.offset(-WEB_WIDTH / 2))
    web = extrude(web_face, amount=WEB_WIDTH, dir=(0, 0, 1))
    crowns = [e for e in web.edges() if 24 < e.position_at(0.5).Y < 38 and e.position_at(0.5).X > 0]
    web = fillet_multi(web, [(crowns, 0.45)], 'flex web crowns')
    pads, holes, webs = [], [], []
    for a in ANGLES:
        y, z = _rotate(BOLT_CIRCLE, 0, a)
        pads.extend((pad.translate((back, y, z)), pad.rotate(Axis.Y, 180).translate((front, y, z))))
        webs.extend((web.rotate(Axis.X, a).translate((back, 0, 0)),
                     web.rotate(Axis.Y, 180).rotate(Axis.X, a).translate((front, 0, 0))))
        holes.append(cyl_x(8.3, FRONT - 3, BACK + 3).translate((0, y, z)))
    body = body.fuse(bore_ring.translate((back, 0, 0)), bore_ring.rotate(Axis.Y, 180).translate((front, 0, 0)),
                     *pads, *webs)
    bore = revolve_x([(front - 3, 0), (front - 3, 24.5), (front - 0.5, 22),
                      (back + 0.5, 22), (back + 3, 24.5), (back + 3, 0)])
    # Leave the same 2.8 mm ligament between each pair of window walls as at the radial webs.
    with BuildSketch(Plane.YZ.offset(FRONT - 1)) as slots:
        for a in ANGLES:
            for r, length, width in [(32.5, 15.0, 9.4), (32.5 + 4.7 + WEB_WIDTH + 2.3, 13.0, 4.6)]:
                with Locations(_rotate(r, 0, a + 30)):
                    SlotOverall(length, width, rotation=a + 120)
    windows = extrude(slots.sketch, amount=28, dir=(1, 0, 0))
    body = body.cut(bore, *holes, *windows.solids())
    rims = [e for e in edges_on(body, windows)
            if any(near(e.position_at(0.5).X, x) for x in (front, back))]
    return body.chamfer(0.3, None, rims)


def _light_hex(x0, x1):
    blank = hex_x(16, x0, x1, chamfer=(False, False))
    # Shallow lathe cuts just clip the six corners, leaving the wrench flats tall.
    corner = 16 / math.sqrt(3)
    return blank & revolve_x([(x0, 0), (x0, corner - 0.35), (x0 + 0.35, corner),
                              (x1 - 0.35, corner), (x1, corner - 0.35), (x1, 0)])


def _fasteners():
    # Hardware is turned in local +X, with zero on the outside of each washer.
    washer = revolve_x([(-WASHER_THICKNESS, 5.35), (-WASHER_THICKNESS, 9.5),
                        (-0.1, 9.5), (0, 9.4), (0, 5.35)])
    head = _light_hex(0, 6.4)
    # Rolled lip traps the dark nylon insert, visible around the emerging bolt tip.
    lip = revolve_x([(5.9, 5.05), (5.9, 7.45), (6.55, 7.35), (6.95, 6.75),
                     (6.95, 5.95), (6.65, 5.95), (6.65, 5.05)])
    nut = (_light_hex(0, 6.25) - cyl_x(5.05, -0.2, 6.5)) + lip
    nylon = revolve_x([(6.65, 4.95), (6.65, 5.94), (7.05, 5.94), (INSERT_TOP, 5.8), (INSERT_TOP, 4.95)])
    return washer, head, nut, nylon


def _bolt_shank(length):
    # Two 1.5 mm pitches beyond the insert. Final lead chamfer on the free end.
    end = INSERT_TOP
    return revolve_x([(-length, 0), (-length, 4.95), (end, 4.95), (end + 0.35, 4.45),
                      (end + 0.94, 4.95), (end + 1.4, 4.95), (end + 1.85, 4.45),
                      (end + 2.44, 4.95), (end + 2.7, 4.95), (end + 3.25, 4.4), (end + 3.25, 0)])


def flex_end(companion=None):
    """companion: (hub radius, hub length) adds the flange on the far side of the disc (centre bearing sections)."""
    pilot = revolve_x([(-34, 0), (-34, 10), (-57.1, 10), (-58, 9.1), (-58, 3.4),
                       (-56.9, 2.3), (-55.6, 2.3), (-54.25, 0)])
    bush = revolve_x([(-34, 10), (-34, 14.5), (-35, 15.2), (-37.5, 15.2), (-38.2, 14.3),
                      (-56.6, 14.3), (-57.1, 14.9), (-58.8, 14.9), (-59.5, 14.2),
                      (-59.5, 12.0), (-58.6, 11.6), (-59.0, 10.55), (-58.4, 10)])
    out = [Piece(_flange(), PAINT, classify=_flange_finish, lin=0.08, ang=0.30, lite_scale=LITE_SCALE,
                 name='flex_flange'),
           Piece(pilot, 'steel_machined', name='pilot', **SMALL),
           Piece(bush, 'rubber_seal', name='centring_bush', **SMALL),
           Piece(_disc(), 'rubber_disc', name='flex_disc', **RUBBER)]
    if companion:
        out.append(Piece(_companion(*companion), PAINT, lin=0.08, ang=0.30, lite_scale=LITE_SCALE, name='companion_flange'))
    # bolts of the bushes the weld flange does not hold: on the back face of the companion, or loose on the sleeve ends
    far = COMPANION_BACK if companion else SLEEVE_FRONT
    sleeve = revolve_x([(SLEEVE_FRONT, 5.9), (SLEEVE_FRONT + 0.3, 5.6), (SLEEVE_BACK - 0.3, 5.6),
                        (SLEEVE_BACK, 5.9), (SLEEVE_BACK, 7.95), (SLEEVE_BACK - 0.35, 8.3),
                        (SLEEVE_FRONT + 0.35, 8.3), (SLEEVE_FRONT, 7.95)])
    washer, head, nut, nylon = _fasteners()
    for i, a in enumerate(ANGLES):
        y, z = _rotate(BOLT_CIRCLE, 0, a)
        out.append(Piece(sleeve.translate((0, y, z)), 'zinc_plated', name='bonded_sleeve', **SMALL))
        arm = i % 2 == 1
        head_x, nut_x = ((-22 + WASHER_THICKNESS, SLEEVE_FRONT - WASHER_THICKNESS) if arm
                         else (far - WASHER_THICKNESS, SLEEVE_BACK + WASHER_THICKNESS))
        direction = 1 if arm else -1
        shank = _bolt_shank(abs(head_x - nut_x))
        for shape, x, sign, spin, mat, name in [
                (washer, head_x, direction, 0, 'zinc_dark', 'head_washer'),
                (head, head_x, direction, a, 'zinc_dark', 'bolt_head'),
                (washer, nut_x, -direction, 0, 'zinc_dark', 'nut_washer'),
                (nut, nut_x, -direction, a + 17, 'zinc_dark', 'locknut'),
                (nylon, nut_x, -direction, 0, 'rubber_seal', 'nylon_insert'),
                (shank, nut_x, -direction, 0, 'zinc_plated', 'bolt_shank')]:
            out.append(Piece(about_x_to(shape, (x, y, z), (sign, 0, 0), spin), mat, name=name, **SMALL))
    return out, dict(tip_mm=SLEEVE_FRONT)      # the gearbox flange seats on the bonded sleeves
