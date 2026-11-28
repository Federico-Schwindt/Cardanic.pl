"""Stage 1 (CAD Python, build123d): every configurator part as B-rep solids, tessellated with analytic normals into
blender/parts_cad/out/mesh/<name>[_lite].npz + .json (millimetres, part frame: shaft axis +X, tube weld at x = 0,
end parts toward -X, the centre bearing toward +X).

    D:/DevCache/cadenv/Scripts/python.exe blender/parts_cad/build_parts.py [--only a,b] [--lite-only | --no-lite]
"""
from __future__ import annotations

import json
import math
import os
import sys
import time
import traceback

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
OUT = os.path.join(HERE, 'out', 'mesh')

from cadlib import Piece, piece_mesh, rot_x, rot_z, xform  # noqa: E402
import ujoint as U  # noqa: E402
import yokes as Y  # noqa: E402

PHASE = 25.0              # yoke phase about the shaft axis (caps read well from the configurator camera)
R_WELD = 44.5             # tube radius at the weld (89 mm tube, the usual 1350 build)
XC = -Y.XW_TUBE           # cross centre of a single U-joint end


# ---------------------------------------------------------------------------------------------- tessellation presets
# (linear deflection mm, angular deflection rad) per role; the lite set scales them by Piece.lite_scale
FORGED = dict(lin=0.06, ang=0.22, lite_scale=4.6, min_size=0.45, weld_deg=25.0)
MACHINED = dict(lin=0.10, ang=0.30, lite_scale=6.0, min_size=0.45)
SMALL = dict(lin=0.08, ang=0.35, lite_scale=4.0, min_size=0.25)
SEALS = dict(lin=0.30, ang=0.50, lite_scale=3.0, min_size=0.6)
CUPS = dict(lin=0.03, ang=0.16, lite_scale=4.0, min_size=0.3)


def joint(xc, phase=PHASE, free_outboard=False, free_pair=1):
    out = []
    for d in U.joint_pieces(phase, xc, free_outboard, free_pair=free_pair):
        k = d['kind']
        q = CUPS if k == 'cup' else SEALS if k == 'seal' else SMALL if k in ('clip', 'zerk') else MACHINED
        out.append(Piece(d['shape'], d['mat'], classify=d.get('classify'), uv=d.get('uv'), name=k,
                         xform=d.get('xform'), **q))
    return out


def tube_yoke(xc=XC, phase=PHASE):
    return [Piece(Y.tube_yoke(), U.PAINT, classify=Y.yoke_classify(), name='tube_yoke', xform=U.tube_xf(phase, xc),
                  **FORGED)]


# ---------------------------------------------------------------------------------------------- parts
def ujoint_end_weld():
    return tube_yoke() + joint(XC, free_outboard=True), dict(tip_mm=round(XC - U.CUP_FACE - 1.0, 3))


def ujoint_end_flange(kind='round4'):
    def fn():
        y, xf, cls = Y.flange_yoke(kind)
        return tube_yoke() + joint(XC) + [Piece(y, U.PAINT, classify=cls, name='flange_yoke',
                                                xform=U.outboard_xf(PHASE, XC), **FORGED)], {}
    return fn


def ujoint_end_slip():
    y, plug, cls = Y.slip_yoke()
    xf = U.outboard_xf(PHASE, XC)
    meta = dict(barrel_at_mm=round(Y.XW_TUBE + Y.X_BARREL, 3), barrel_r_mm=Y.R_BARREL,
                tip_mm=-round(Y.XW_TUBE + Y.X_BARREL + 138.0, 3))     # barrel length 138 (built by the viewer)
    return tube_yoke() + joint(XC) + [Piece(y, U.PAINT, classify=cls, name='slip_yoke', xform=xf, **FORGED),
                                      Piece(plug, 'steel_machined', name='plug', xform=xf, **SMALL)], meta


XC2 = XC - Y.DC_SPAN      # second cross of the double cardan head
# three yokes and two joints: coarser tessellation so the head stays inside the same file budget
PART_SCALE = {n: 1.9 for n in ("double_cardan", "double_cardan_flange6", "double_cardan_lobed", "double_cardan_slip",
                               "double_cardan_weld")}
PART_SCALE["center_bearing"] = 1.35
PART_SCALE["center_bearing_flex"] = 1.5
PART_SCALE["center_bearing_dc"] = 2.55


def double_cardan(outer):
    """CV head: tube yoke + cross 1 (Y arms), centring H-yoke on both crosses' Z arms, cross 2, outer yoke on Y."""
    def fn():
        hy, hcls = Y.h_yoke()
        pieces = tube_yoke() + joint(XC) + joint(XC2, free_outboard=(outer == 'weld'), free_pair=0)
        pieces.append(Piece(hy, U.PAINT, classify=hcls, name='h_yoke', xform=xform(rot_x(PHASE + 90), (XC - Y.DC_SPAN / 2, 0, 0)),
                            **FORGED))
        xo = xform(rot_x(PHASE) @ rot_z(180), (XC2, 0, 0))
        meta = dict(tip_mm=round(XC2 - U.CUP_FACE - 1.0, 3)) if outer == "weld" else {}
        if outer in ('round4', 'round6', 'lobed'):
            y, xf, cls = Y.flange_yoke(outer)
            pieces.append(Piece(y, U.PAINT, classify=cls, name='flange_yoke', xform=xo, **FORGED))
        elif outer == 'slip':
            y, plug, cls = Y.slip_yoke()
            pieces += [Piece(y, U.PAINT, classify=cls, name='slip_yoke', xform=xo, **FORGED),
                       Piece(plug, 'steel_machined', name='plug', xform=xo, **SMALL)]
            at = -XC2 + Y.X_BARREL
            meta = dict(barrel_at_mm=round(at, 3), barrel_r_mm=Y.R_BARREL, tip_mm=-round(at + 138.0, 3))
        return pieces, meta
    return fn


def module_part(module, fn, up_y=False):
    """Parts that live in their own module (flex.py, cv.py, ...): fn() -> (pieces, meta). up_y: the module models with
    +Y up (carriers); turn it so that it is up in the viewer (CAD +Z is glTF +Y after the Blender export)."""
    def run():
        pieces, meta = getattr(__import__(module), fn)()
        if up_y:
            r = xform(rot_x(90))
            for p in pieces:
                p.xform = r if p.xform is None else xform(r[:, :3] @ p.xform[:, :3], r[:, :3] @ p.xform[:, 3])
        return pieces, meta
    return run


PARTS = {
    'ujoint_end_weld': ujoint_end_weld,
    'ujoint_end_flange': ujoint_end_flange('round4'),
    'ujoint_end_flange6': ujoint_end_flange('round6'),
    'ujoint_end_flange_lobed': ujoint_end_flange('lobed'),
    'ujoint_end_slip': ujoint_end_slip,
    'double_cardan': double_cardan('round4'),
    'double_cardan_flange6': double_cardan('round6'),
    'double_cardan_lobed': double_cardan('lobed'),
    'double_cardan_slip': double_cardan('slip'),
    'double_cardan_weld': double_cardan('weld'),
    'flex_end': module_part('flex', 'flex_end'),
    'cv_end': module_part('cv', 'cv_end'),
    'center_bearing': module_part('center', 'center_bearing'),
    'center_bearing_cv': module_part('center', 'center_bearing_cv'),
    'center_bearing_flex': module_part('center', 'center_bearing_flex'),
    'center_bearing_dc': module_part('center', 'center_bearing_dc'),
    'carrier_oem': module_part('carriers', 'carrier_oem', up_y=True),
    'carrier_pu': module_part('carriers', 'carrier_pu', up_y=True),
    'carrier_jxb': module_part('carriers', 'carrier_jxb', up_y=True),
}


# ---------------------------------------------------------------------------------------------- export
def planar_uv(V, uv):
    o = np.array(uv['origin'], float)
    a = np.array(uv['axis'], float)
    a /= np.linalg.norm(a)
    ref = np.array([1.0, 0, 0]) if abs(a[0]) < 0.9 else np.array([0, 1.0, 0])
    e1 = np.cross(a, ref)
    e1 /= np.linalg.norm(e1)
    e2 = np.cross(a, e1)
    d = V - o
    return np.stack([0.5 + d @ e1 / uv['size'], 0.5 + d @ e2 / uv['size']], 1)


def export(name, pieces, meta, lite):
    k = PART_SCALE.get(name, 1.0)
    groups = {}
    for p in pieces:
        if k != 1.0:
            p = Piece(**{**p.__dict__, "lin": p.lin * k, "ang": min(p.ang * k ** 0.5, 0.7)})
        res = piece_mesh(p, lite)
        for mat, (V, N, T) in res.items():
            UV = planar_uv(V, p.uv) if p.uv else None
            groups.setdefault(mat, []).append((V, N, T, UV))
    arrays = {}
    stats = {}
    for mat, lst in groups.items():
        Vs, Ns, Ts, UVs = [], [], [], []
        off = 0
        any_uv = any(u is not None for *_, u in lst)
        for V, N, T, UV in lst:
            Vs.append(V)
            Ns.append(N)
            Ts.append(T + off)
            if any_uv:
                UVs.append(UV if UV is not None else np.zeros((len(V), 2)))
            off += len(V)
        arrays[mat + '__V'] = np.vstack(Vs).astype(np.float32)
        arrays[mat + '__N'] = np.vstack(Ns).astype(np.float32)
        arrays[mat + '__T'] = np.vstack(Ts).astype(np.int32)
        if any_uv:
            arrays[mat + '__UV'] = np.vstack(UVs).astype(np.float32)
        stats[mat] = int(sum(len(t) for t in Ts))
    os.makedirs(OUT, exist_ok=True)
    fn = name + ('_lite' if lite else '')
    np.savez_compressed(os.path.join(OUT, fn + '.npz'), **arrays)
    allv = np.vstack([a for k, a in arrays.items() if k.endswith('__V')])
    m = dict(dict(weld_r_mm=R_WELD, series='1350', tip_mm=round(float(allv[:, 0].min()), 3)), **meta)
    json.dump(dict(name=fn, meta=m, tris=stats, x=[float(allv[:, 0].min()), float(allv[:, 0].max())],
                   r=float(np.sqrt(allv[:, 1] ** 2 + allv[:, 2] ** 2).max())), open(os.path.join(OUT, fn + '.json'), 'w'),
              indent=1)
    return sum(stats.values())


def main():
    args = sys.argv[1:]
    if '--list' in args:
        print('NAMES ' + ','.join(PARTS))
        return 0
    only = set(args[args.index('--only') + 1].split(',')) if '--only' in args else None
    sets = [False, True]
    if '--lite-only' in args:
        sets = [True]
    if '--no-lite' in args:
        sets = [False]
    ok = True
    for name, fn in PARTS.items():
        if only and name not in only:
            continue
        t = time.time()
        try:
            pieces, meta = fn()
        except Exception:
            traceback.print_exc()
            ok = False
            continue
        for lite in sets:
            n = export(name, pieces, meta, lite)
            print(f'PART {name}{"_lite" if lite else ""}: {n} tris ({time.time() - t:.1f} s)', flush=True)
    return 0 if ok else 1


if __name__ == '__main__':
    raise SystemExit(main())
