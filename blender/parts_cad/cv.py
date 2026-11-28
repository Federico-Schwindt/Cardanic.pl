"""Weld adapter, turned shaft and moulded boot for the bolt-on CV joint. Stations are in mm."""
from __future__ import annotations

from build123d import Axis, Bezier, BuildLine, BuildSketch, Face, Line, Polyline, Solid, TangentArc, Wire, make_face

from cadlib import Piece, revolve_x
from ujoint import PAINT

LITE_SCALE = 2.0


def _boot():
    """A cubic meridian with an axial tangent at each crown and root. The inner
    relief follows the roots and leaves a 2.5 mm wall at the large clamp seat."""
    folds = [(-43.05, 14.6), (-47.5, 21), (-51.4, 17), (-57.2, 29.5), (-61, 23.5),
             (-67.2, 37.6), (-71.1, 31.4), (-77.2, 45.8), (-81.2, 39),
             (-86.4, 52), (-90.0, 46)]
    # Keep the tangent flanks as individual faces so the mesher samples each crown independently.
    curves = [Polyline((-37.6, 13), (-37.6, 15.3), (-37.8, 15.5), (-38.0, 15.5), (-38.25, 14.6), folds[0])]
    for (x0, r0), (x1, r1) in zip(folds, folds[1:]):
        dx = (x1 - x0) * 0.48
        curves.append(Bezier((x0, r0), (x0 + dx, r0), (x1 - dx, r1), (x1, r1)))
    # Draft and tool radii on the narrow lead-in to the can seat.
    curves.extend([TangentArc(folds[-1], (-90.8, 46.4), tangent=(-1, 0)),
                   Line((-90.8, 46.4), (-92.75, 49.0)),
                   TangentArc((-92.75, 49.0), (-93.22, 49.03), tangent=(-3, 4)),
                   Polyline((-93.22, 49.03), (-93.50, 48.75), (-96.65, 48.75), (-96.95, 49.25),
                            (-97.35, 49.25), (-97.6, 48.9), (-97.6, 46.25), (-92.0, 45.1),
                            (-81.2, 36.4), (-71.1, 28.9), (-61, 21), (-51.4, 14.35), (-44, 13), (-37.6, 13))])
    section = Face(Wire([edge for curve in curves for edge in curve.edges()]))
    return Solid.revolve(section, 360, Axis.X)


def cv_end():
    # Relieve the last 4 mm of the spigot under the small cuff so its clamp can seat at r=14.6.
    with BuildSketch() as section:
        with BuildLine():
            Polyline((-41.6, 0), (-41.6, 13), (-37.6, 13), (-37.6, 16), (-35.6, 16))
            Bezier((-35.6, 16), (-23.4, 16), (-14, 45.1), (-3.5, 45.1))
            Polyline((-3.5, 45.1), (-1, 45.1), (0, 44.1), (0, 0), (-41.6, 0))
        make_face()
    adapter = Solid.revolve(section.sketch.faces()[0], 360, Axis.X)
    shaft = revolve_x([(-100, 0), (-100, 12.5), (-99.5, 13), (-41.6, 13), (-41.6, 0)])
    return [Piece(adapter, PAINT, lin=0.08, ang=0.30, lite_scale=LITE_SCALE, name='weld_adapter'),
            Piece(shaft, 'steel_machined', lin=0.08, ang=0.40, lite_scale=LITE_SCALE, name='cv_shaft'),
            Piece(_boot(), 'rubber', lin=0.13, ang=0.40, lite_scale=LITE_SCALE, name='cv_boot')], dict(
                cv_tip_mm=145.6, can_at_mm=93.6, boot_r_mm=48.75, shaft_r_mm=13.0, clamp_at_mm=40.35, tip_mm=-145.6)
