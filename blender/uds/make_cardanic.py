"""Cardanic hero shaft from the UDS parametric pipeline (vendored in ./pipeline, Federico's generator).

python blender/uds/make_cardanic.py blender/uds/CARDANIC-G80.json [--samples 48] [--no-render]
Writes blender/uds/out/<pn>/ (studio.blend with collection 'Driveshaft', model.glb, review renders).
Adds Cardanic decals: the white CARDANIC 1000HP+ label on the rear tube and white rotation arrows on both tubes.
"""
import argparse
import json
import math
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PIPE = os.path.join(HERE, 'pipeline')
sys.path.insert(0, PIPE)
import build  # noqa: E402
import sdfgen  # noqa: E402

ASSETS = os.path.join(PIPE, 'assets')


def decal(sh, x_mid, length, aspect, image, R, angle):
    """Wrapped sticker on a tube of radius R (mm), centred at x_mid, image aspect = length / arc."""
    arc = length / aspect
    span = math.degrees(arc / R)
    sh.add(type='sticker', r=R + 0.06, t=0.18, x0=x_mid - length / 2, x1=x_mid + length / 2,
           a0=angle - span / 2, a1=angle + span / 2, image=image, segs=24)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('spec')
    ap.add_argument('--samples', type=int, default=48)
    ap.add_argument('--no-render', action='store_true')
    a = ap.parse_args()
    spec = json.load(open(a.spec))
    pn = spec['pn']
    out = os.path.join(HERE, 'out', pn)
    os.makedirs(out, exist_ok=True)
    sh = build.Shaft(spec).build()

    # tube spans from the weld marks, then decals (angle 160 faces the review camera; the hero scene rotates the shaft)
    welds = sorted(sh.marks.get('welds', []))
    lt, rt = sh.marks['left_tip'], sh.marks['right_tip']
    L = rt - lt
    ang = spec.get('decal_angle', 160)
    r_rear = spec['tube_ods'][-1] / 2
    r_front = spec['tube_ods'][0] / 2
    decal(sh, lt + 0.70 * L, 210.0, 3.2, os.path.join(ASSETS, 'label.png'), r_rear, ang)
    decal(sh, lt + 0.86 * L, 80.0, 3.0, os.path.join(ASSETS, 'arrow.png'), r_rear, ang)
    decal(sh, lt + 0.20 * L, 80.0, 3.0, os.path.join(ASSETS, 'arrow.png'), r_front, ang)

    meshes = {name: sdfgen.mesh_part(j['kind'], j['params'], j['bmin'], j['bmax'], j['voxel']) for name, j in sh.jobs.items()}
    objs = []
    for o in sh.objs:
        if o.get('type') == 'ply':
            o = dict(o, file=meshes[o['file']])
        objs.append({k: v for k, v in o.items() if v is not None})
    scene = dict(pn=pn, out=out, objects=objs, views=sh.views(), style=spec.get('style', {}), samples=a.samples,
                 exposure=spec.get('exposure', 0.0), light=spec.get('light', 1.0), world=spec.get('world', 0.55),
                 render=not a.no_render, res_pct=100)
    sp = os.path.join(out, 'scene.json')
    json.dump(scene, open(sp, 'w'), indent=1)
    json.dump(dict(marks=sh.marks, overall_mm=L), open(os.path.join(out, 'layout.json'), 'w'), indent=1)
    cmd = [build.BLENDER, '-b', '--factory-startup', '-P', os.path.join(PIPE, 'shaftgen.py'), '--', sp, '']
    r = subprocess.run(cmd, capture_output=True, text=True, errors='replace')
    log = r.stdout + r.stderr
    open(os.path.join(out, 'blender.log'), 'w', encoding='utf-8').write(log)
    for line in log.splitlines():
        if any(k in line for k in ('RENDERED', 'GLB', 'Error', 'Traceback', 'error:')):
            print(line)
    print('overall_mm', round(L, 1), 'out', out)
    if r.returncode:
        print(log[-3000:])
        raise SystemExit(r.returncode)


if __name__ == '__main__':
    main()
