"""Forged yokes as B-rep solids (Spicer 1350 geometry from ujoint.py).

Construction follows the real part: a turned blank (ears' outer surface, bell, neck or flange) is trimmed by the ear
outline (round eyes about the bore axis, tangent flanks flaring into the body), the trimmed edges get a forged roll,
the saddle between the ears is a cylinder about the bore axis with blended corners, then the machined features are
cut: bearing bores with chamfers, circlip grooves and spot faces, flange faces, pilots and bolt holes.

Yoke-local frame: cross centre at the origin, the body toward +X, bores on the Y axis. Millimetres.
"""
from __future__ import annotations

import math

from build123d import (BuildLine, BuildPart, BuildSketch, Circle, Line, Locations, Plane, ThreePointArc, extrude,
                       make_face)

from cadlib import FaceInfo, about_x_to, cyl_axis, edges_on, fillet_multi, junction_edges, revolve_x, safe_fillet
from ujoint import GROOVE, RC, RE, RG, SPOT_R, YI, YO, YS, near, par

R_EAR = 51.5              # forged ear blank radius about the shaft axis; the ears are milled flat at YO
R_EAR_FL = 51.2           # flange yokes: turned ear blank, the ears' outer faces milled flat at YO
XW_TUBE = 64.93           # cross centre to tube weld (1350 tube yoke)
R_NECK = 43.6             # tube yoke neck radius at the weld (89 mm tube, 44.5 weld radius)
X_FL = 33.82              # flange back face from the cross centre (1350 flange yoke)
X_BARREL = 116.38 - XW_TUBE   # slip yoke: barrel neck station from the cross centre (the viewer builds the barrel)
R_BARREL = 29.68


def ear_keep(xf, hw, x_end=None, half_y=80.0):
    """Prism across the whole yoke (along Y) of the XZ ear outline: eye circle RE about the bore axis, flanks tangent
    to it aimed at (xf, +-hw) and carried straight on to x_end."""
    x_end = x_end if x_end is not None else xf + 60.0
    d = math.hypot(xf, hw)
    th = math.atan2(hw, xf) + math.acos(RE / d)
    tu = (RE * math.cos(th), RE * math.sin(th))
    k = (hw - tu[1]) / max(xf - tu[0], 1e-6)
    he = hw + k * (x_end - xf)
    pl = Plane(origin=(0, -half_y, 0), x_dir=(1, 0, 0), z_dir=(0, 1, 0))
    with BuildPart() as bp:
        with BuildSketch(pl):
            with BuildLine():
                ThreePointArc((tu[0], -tu[1]), (-RE, 0), tu)
                Line(tu, (x_end, he))
                Line((x_end, he), (x_end, -he))
                Line((x_end, -he), (tu[0], -tu[1]))
            make_face()
        extrude(amount=2 * half_y)
    return bp.part


def ear_flats():
    """Slab |y| <= YO: the ears' outer faces are milled flat (the spot face sits inside the flat)."""
    from build123d import Box
    return Box(600, 2 * YO, 600)


def saddle_cutter(rs):
    return cyl_axis(rs, (0, -YI, 0), (0, YI, 0))


def bore_cutter():
    """Machined features of one ear about +X (turned onto +Y by the caller): inner chamfer, bore, circlip groove,
    mouth chamfer and the spot face recess."""
    prof = [(YI - 3.0, 0), (YI - 3.0, RC + 1.4), (YI - 0.6, RC + 0.6), (YI + 0.2, RC), (GROOVE[0], RC), (GROOVE[0], RG),
            (GROOVE[1], RG), (GROOVE[1], RC), (YS - 0.7, RC), (YS, RC + 0.7), (YS, SPOT_R), (YS + 0.35, SPOT_R + 0.6),
            (R_EAR + 6.0, SPOT_R + 0.6), (R_EAR + 6.0, 0)]
    return revolve_x(prof, [0, 0, 0, 0, 0.1, 0.1, 0.1, 0.1, 0, 0, 0, 0, 0, 0])


def cut_bores(shape):
    for s in (1, -1):
        shape = shape - about_x_to(bore_cutter(), (0, 0, 0), (0, s, 0))
    return shape


def yoke_classify(extra=None):
    """Face -> material: spot faces 'steel_spot', bores / grooves / chamfers 'steel_machined', the rest stays paint."""
    def f(fi: FaceInfo):
        if extra:
            m = extra(fi)
            if m:
                return m
        c = fi.center
        if fi.kind == 'PLANE' and par(fi.normal, (0, 1, 0)) and near(abs(c[1]), YS, 0.05):
            return 'steel_spot'
        if fi.kind == 'CYLINDER' and par(fi.axis, (0, 1, 0)) and fi.radius is not None:
            if near(fi.radius, SPOT_R, 0.02) and abs(c[1]) > YS - 0.1:
                return 'steel_spot'
            if near(fi.radius, RC, 0.02) or near(fi.radius, RG, 0.02):
                return 'steel_machined'
        if fi.kind == 'CONE' and par(fi.axis, (0, 1, 0)) and abs(c[1]) > YS - 0.05:
            return 'steel_spot'
        if fi.kind == 'CONE' and par(fi.axis, (0, 1, 0)) and YI - 1.0 < abs(c[1]) < YS + 0.1:
            return 'steel_machined'
        if fi.kind == 'PLANE' and par(fi.normal, (0, 1, 0)) and (near(abs(c[1]), GROOVE[0], 0.05) or
                                                               near(abs(c[1]), GROOVE[1], 0.05)):
            return 'steel_machined'
        if fi.kind == 'TORUS' and fi.axis is not None and par(fi.axis, (0, 1, 0)) and abs(c[1]) > YS - 0.4:
            return 'steel_spot'
        return None
    return f


def fork(blank, xf, hw, rs, roll=2.4, inner_fil=7.0, edge_fil=3.0, label='yoke', x_keep_all=None, root_fil=3.2,
         x_cut=None):
    """Turned blank -> ears: trim with the ear outline, roll the trimmed edges, cut the saddle between the ears and
    blend it (concave corners at the ear inner faces, rolled outer edges). x_keep_all: the blank is left whole from
    there on (a flange); the flanks then meet its back face in a concave root fillet."""
    keep = ear_keep(xf, hw)
    if x_keep_all is not None:
        from build123d import Box
        keep = keep + Box(400, 400, 400).translate((x_keep_all + 200, 0, 0))
    y = blank & keep
    es = edges_on(y, keep)
    if x_keep_all is not None:
        roots = [e for e in es if abs(e.position_at(0.5).X - x_keep_all) < 0.02]
        rolls = [e for e in es if abs(e.position_at(0.5).X - x_keep_all) >= 0.02]
        y2 = fillet_multi(y, [(rolls, roll), (roots, root_fil)], label + ' ear roll + roots')
        if y2 is y:
            y2 = safe_fillet(y, [(roots, root_fil)], label + ' ear roots')
            y2 = safe_fillet(y2, [(edges_on(y2, keep), roll)], label + ' ear roll')
        y = y2
    else:
        if x_cut is not None:
            es = [e for e in es if abs(e.position_at(0.5).X - x_cut) > 0.05]
        y2 = fillet_multi(y, [(es, roll)], label + ' ear roll')
        y = y2 if y2 is not y else safe_fillet(y, [(es, roll)], label + ' ear roll (isolated)')
    return saddle(y, rs, 0.0, inner_fil, edge_fil, label)


def saddle(y, rs, xc=0.0, inner_fil=7.0, edge_fil=3.0, label='yoke'):
    """Cut the saddle between the ears round the cross at x = xc and blend it."""
    sad = saddle_cutter(rs).translate((xc, 0, 0))
    y = y - sad
    concave, convex = [], []
    for e in edges_on(y, sad):
        p = e.position_at(0.5)
        if abs(abs(p.Y) - YI) < 0.02 and abs(math.hypot(p.X - xc, p.Z) - rs) < 0.05:
            concave.append(e)
        else:
            convex.append(e)
    y2 = fillet_multi(y, [(concave, inner_fil), (convex, edge_fil)], label + ' saddle')
    if y2 is y:
        y = fillet_multi(y, [(concave, inner_fil)], label + ' saddle corners')
        y = fillet_multi(y, [(edges_on(y, sad), edge_fil)], label + ' saddle edges')
    else:
        y = y2
    return y


def tube_yoke():
    """Weld (tube) yoke: forged ears on a bell that necks down into the tube seat, weld prep and a short pilot."""
    blank = revolve_x([(-30.0, 0), (-30.0, R_EAR), (14.0, R_EAR), (40.0, R_NECK), (XW_TUBE - 1.4, R_NECK),
                       (XW_TUBE, R_NECK - 1.4), (XW_TUBE, 41.9), (XW_TUBE + 3.0, 41.9), (XW_TUBE + 3.0, 0)],
                      [0, 0, 18.0, 24.0, 0.4, 0.3, 0.3, 0.3, 0]) & ear_flats()
    y = fork(blank, 30.0, 36.0, 29.0, label='tube yoke')
    return cut_bores(y)


def flange_disc(x0, t, rf, phase=45.0, lobed=None, r_bc=0.0):
    """Round (or lobed 4-arm) flange from x0 to x0 + t, mating face at x0 + t (+X)."""
    xf = x0 + t
    if lobed:
        r_core, r_lobe = lobed
        pl = Plane(origin=(x0, 0, 0), x_dir=(0, 1, 0), z_dir=(1, 0, 0))
        with BuildPart() as bp:
            with BuildSketch(pl):
                Circle(r_core)
                for i in range(4):
                    a = math.radians(phase + 90 * i)
                    with Locations((r_bc * math.cos(a), r_bc * math.sin(a))):
                        Circle(r_lobe)
            extrude(amount=t)
        d = bp.part
        ve = [e for e in d.edges() if abs(e.tangent_at(0.5).X) > 0.99]
        d = fillet_multi(d, [(ve, 8.0)], 'lobes')
        front = [e for e in d.edges() if abs(e.position_at(0.5).X - xf) < 1e-3]
        try:
            d = d.chamfer(0.9, None, front)
        except Exception:
            pass
        back = [e for e in d.edges() if abs(e.position_at(0.5).X - x0) < 1e-3]
        d = fillet_multi(d, [(back, 1.2)], 'lobe back')
    else:
        d = revolve_x([(x0, 0), (x0, rf), (xf - 1.0, rf), (xf, rf - 1.0), (xf, 0)], [0, 0.5, 0.2, 0.2, 0])
    return d, xf


def flange_cutters(x0, xf, bolts, r_bc, r_hole, pilot_r, pilot_d, phase=45.0):
    """Bolt holes chamfered both sides, pilot recess with a mouth chamfer, centre-drilled relief."""
    cuts = []
    for i in range(bolts):
        a = math.radians(phase + 360.0 * i / bolts)
        cy, cz = r_bc * math.cos(a), r_bc * math.sin(a)
        prof = [(x0 - 2, 0), (x0 - 2, r_hole + 2.5), (x0 + 0.5, r_hole), (xf - 0.7, r_hole), (xf, r_hole + 0.7),
                (xf + 2, r_hole + 2.7), (xf + 2, 0)]
        cuts.append(revolve_x(prof).translate((0, cy, cz)))
    rp = [(xf - pilot_d, 0), (xf - pilot_d, pilot_r), (xf - 0.6, pilot_r), (xf, pilot_r + 0.6), (xf + 3, pilot_r + 0.6),
          (xf + 3, 0)]
    cuts.append(revolve_x(rp, [0, 0.4, 0, 0, 0, 0]))
    cuts.append(revolve_x([(xf - pilot_d - 3.0, 0), (xf - pilot_d - 1.6, 4.2), (xf - pilot_d + 1, 4.2),
                           (xf - pilot_d + 1, 0)]))
    return cuts


def flange_classify(xf, pilot_r):
    def f(fi: FaceInfo):
        c = fi.center
        if fi.kind == 'PLANE' and par(fi.normal, (1, 0, 0)) and fi.normal[0] > 0 and c[0] > xf - 3.5:
            return 'steel_faced'
        if fi.kind in ('CYLINDER', 'TORUS') and fi.axis is not None and par(fi.axis, (1, 0, 0)) and c[0] > xf - 3.5 \
                and fi.radius is not None and (near(fi.radius, pilot_r, 0.6) or fi.radius < 5.0):
            return 'steel_machined'
        if fi.kind == 'CONE' and fi.axis is not None and par(fi.axis, (1, 0, 0)) and c[0] > xf - 3.5:
            return 'steel_machined'
        return None
    return f


def flange_yoke(kind='round4'):
    """Flange yoke: ears standing on the flange's back face round the saddle; round 4 / 6 bolt or lobed 4-arm."""
    t = 9.5
    if kind == 'round4':
        rf, n, rbc, rh, pr, lobed = 54.0, 4, 39.7, 5.3, 23.9, None
    elif kind == 'round6':
        rf, n, rbc, rh, pr, lobed = 64.0, 6, 57.0, 5.3, 23.9, None
    else:
        rf, n, rbc, rh, pr, lobed = 0, 4, 50.0, 5.6, 24.9, (R_EAR_FL, 15.0)
    disc, xf = flange_disc(X_FL, t, rf, 45.0, lobed, rbc)
    from build123d import Box
    # turned ear blank with milled flats (the ears' outer faces), standing on the flange's back face
    import cadlib
    ears = revolve_x([(-30.0, 0), (-30.0, R_EAR_FL), (X_FL, R_EAR_FL), (X_FL, 0)]) & Box(80, 2 * YO, 140).translate((X_FL - 40, 0, 0))
    # A: one fillet pass on ears + flange (rolls and roots together); B: roll the ears, then glue them on
    n0 = len(cadlib.FAILS)
    y2 = fork(ears + disc, X_FL, 28.0, 28.5, label='flange yoke A', x_keep_all=X_FL)
    if len(cadlib.FAILS) > n0:
        del cadlib.FAILS[n0:]
        y = fork(ears, X_FL, 28.0, 28.5, label='flange yoke B', x_cut=X_FL)
        y2 = y + disc
        roots = [e for e in y2.edges() if abs(e.position_at(0.5).X - X_FL) < 0.02
                 and math.hypot(e.position_at(0.5).Y, e.position_at(0.5).Z) < (rf or 60.0) - 0.8]
        y2 = safe_fillet(y2, [(roots, 3.0)], 'ears on flange')
    y2 = cut_bores(y2)
    for c in flange_cutters(X_FL, xf, n, rbc, rh, pr, 2.6):
        y2 = y2 - c
    return y2, xf, yoke_classify(flange_classify(xf, pr))


def slip_yoke():
    """Slip yoke: ears on a neck that tapers into the barrel (barrel and splines come from the viewer), with the
    expansion plug pressed into the closed end between the ears."""
    blank = revolve_x([(-30.0, 0), (-30.0, R_EAR), (12.0, R_EAR), (44.0, R_BARREL), (X_BARREL + 2.5, R_BARREL),
                       (X_BARREL + 2.5, 0)], [0, 0, 16.0, 20.0, 0, 0]) & ear_flats()
    rs = 28.0
    y = fork(blank, 30.0, 34.0, rs, label='slip yoke')
    y = cut_bores(y)
    plug_seat = revolve_x([(rs - 3.0, 0), (rs - 3.0, 10.2), (rs + 1.6, 10.2), (rs + 2.4, 9.4), (rs + 2.4, 0)])
    y = y - plug_seat
    plug = revolve_x([(rs + 2.3, 0), (rs + 2.3, 9.3), (rs + 1.2, 10.15), (rs + 0.6, 10.15), (rs + 0.9, 7.5),
                      (rs + 1.5, 0)], [0, 0.2, 0.2, 0.2, 3.0, 0])
    return y, plug, yoke_classify()


DC_SPAN = 73.0            # 1350 double cardan: cross centre to cross centre (catalogue H-yoke dimension)


def h_keep(sp, hw, half_y=80.0):
    """XZ outline of the centring yoke's side plates (an eye round each bore, straight flanks between them), extruded
    across the yoke."""
    a = sp / 2
    pl = Plane(origin=(0, -half_y, 0), x_dir=(1, 0, 0), z_dir=(0, 1, 0))
    with BuildPart() as bp:
        with BuildSketch(pl):
            with BuildLine():
                ThreePointArc((-a, -RE), (-a - RE, 0), (-a, RE))
                Line((-a, RE), (a, RE))
                ThreePointArc((a, RE), (a + RE, 0), (a, -RE))
                Line((a, -RE), (-a, -RE))
            make_face()
        extrude(amount=2 * half_y)
    k = bp.part
    if hw > RE:
        # waisted centre body: a round boss about Y between the eyes (houses the centring ball and socket)
        k = k + cyl_axis(hw, (0, -half_y, 0), (0, half_y, 0))
    return k


def h_yoke(sp=DC_SPAN, rs=27.0, boss=26.5):
    """Double cardan centring (H) yoke: two side plates with an eye at each end on the same bore axis, a central web
    and boss between the saddles. Local frame: centre at the origin, crosses at x = +-sp/2, bores on Y."""
    L = sp / 2 + RE + 2
    blank = revolve_x([(-L, 0), (-L, R_EAR), (L, R_EAR), (L, 0)]) & ear_flats()
    keep = h_keep(sp, boss)
    y = blank & keep
    es = edges_on(y, keep)
    y2 = fillet_multi(y, [(es, 2.4)], 'h yoke roll')
    y = y2 if y2 is not y else safe_fillet(y, [(es, 2.4)], 'h yoke roll (isolated)')
    for xc in (sp / 2, -sp / 2):
        y = saddle(y, rs, xc, 7.0, 3.0, 'h yoke')
        for sgn in (1, -1):
            y = y - about_x_to(bore_cutter(), (xc, 0, 0), (0, sgn, 0))
    return y, yoke_classify()


def end_yoke(hub_r, hub_end, rs=28.0):
    """End yoke on a splined stub (centre bearing side): ears on a neck that tapers into a turned hub of radius hub_r
    ending at x = hub_end (yoke-local, body toward +X), where the stub nut seats."""
    blank = revolve_x([(-30.0, 0), (-30.0, R_EAR), (12.0, R_EAR), (44.0, hub_r), (hub_end - 1.2, hub_r),
                       (hub_end, hub_r - 1.2), (hub_end, 0)], [0, 0, 16.0, 14.0, 0.3, 0.3, 0]) & ear_flats()
    y = fork(blank, 30.0, 34.0, rs, label='end yoke')
    return cut_bores(y), yoke_classify()
