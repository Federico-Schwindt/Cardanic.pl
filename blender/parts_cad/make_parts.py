"""Builds the configurator part GLBs from the B-rep models (replaces the SDF/voxel parts of export_config_parts.py).

    python blender/parts_cad/make_parts.py [--only a,b] [--no-lite | --lite-only] [--preview] [--install]

1. build_parts.py (CAD venv, build123d) -> out/mesh/<name>[_lite].npz + .json
2. blender_stage.py (Blender 5.3) -> out/glb_raw/<name>.glb (named materials, CAD normals, cap UVs, root extras)
3. gltfpack -cc (meshopt) -> out/glb/<name>.glb, budget check (desktop <= 380 KB, phone <= 230 KB, the default
   phone pair ujoint_end_flange_lite + ujoint_end_slip_lite <= 265 KB together)
4. --install copies out/glb/*.glb into site/public/models/parts/ once every file of the run passed.
"""
import json
import os
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
CAD_PY = r'D:\DevCache\cadenv\Scripts\python.exe'
BLENDER = r'D:\Blender\blender.exe'
RAW = os.path.join(HERE, 'out', 'glb_raw')
PACKED = os.path.join(HERE, 'out', 'glb')
PREV = os.path.join(HERE, 'out', 'prev')
SITE = os.path.join(ROOT, 'site', 'public', 'models', 'parts')
BUDGET = {False: 380 * 1024, True: 230 * 1024}
PHONE_PAIR = ('ujoint_end_flange_lite', 'ujoint_end_slip_lite')
PHONE_PAIR_MAX = 265 * 1024


def run(cmd, **kw):
    print('>', ' '.join(cmd) if isinstance(cmd, list) else cmd, flush=True)
    r = subprocess.run(cmd, capture_output=True, text=True, errors='replace', **kw)
    out = r.stdout + r.stderr
    for line in out.splitlines():
        if line.startswith(('PART', 'GLB', 'PREVIEW', 'Traceback', '  fillet')) or 'Error' in line[:60]:
            print('  ' + line, flush=True)
    if r.returncode:
        print(out[-3000:])
        raise SystemExit(r.returncode)
    return out


def main():
    args = sys.argv[1:]
    sys.path.insert(0, HERE)
    only = args[args.index('--only') + 1].split(',') if '--only' in args else None
    sets = [False, True]
    if '--no-lite' in args:
        sets = [False]
    if '--lite-only' in args:
        sets = [True]
    cad = [CAD_PY, os.path.join(HERE, 'build_parts.py')]
    if only:
        cad += ['--only', ','.join(only)]
    if sets == [False]:
        cad.append('--no-lite')
    if sets == [True]:
        cad.append('--lite-only')
    if "--skip-cad" not in args:
        run(cad)
    names = only or run([CAD_PY, os.path.join(HERE, 'build_parts.py'), '--list']).split('NAMES ')[1].split()[0].split(',')
    files = [n + ('_lite' if lite else '') for n in names for lite in sets]
    bl = [BLENDER, '-b', '--factory-startup', '-P', os.path.join(HERE, 'blender_stage.py'), '--', ','.join(files),
          '--glb-dir', RAW]
    if '--preview' in args:
        bl += ['--preview', PREV, '--samples', '32']
    run(bl)
    os.makedirs(PACKED, exist_ok=True)
    ok = True
    sizes = {}
    for f in files:
        src, dst = os.path.join(RAW, f + '.glb'), os.path.join(PACKED, f + '.glb')
        run(f'npx -y gltfpack -i "{src}" -o "{dst}" -cc -kn -km -ke -kv -vtf -vn 10', shell=True, cwd=ROOT)
        n = os.path.getsize(dst)
        sizes[f] = n
        lim = BUDGET[f.endswith('_lite')]
        flag = 'OK' if n <= lim else 'OVER'
        ok &= n <= lim
        info = json.load(open(os.path.join(HERE, 'out', 'mesh', f + '.json')))
        print(f'PACK {f:32s} {os.path.getsize(src) // 1024:5d} KB -> {n // 1024:4d} KB  tris {sum(info["tris"].values()):6d}  {flag}')
    if all(p in sizes for p in PHONE_PAIR):
        pair = sum(sizes[p] for p in PHONE_PAIR)
        ok &= pair <= PHONE_PAIR_MAX
        print(f'PHONE PAIR {pair // 1024} KB (max {PHONE_PAIR_MAX // 1024})')
    if '--install' in args:
        if not ok:
            print('NOT INSTALLED: budget exceeded')
            return 1
        for f in files:
            shutil.copy2(os.path.join(PACKED, f + '.glb'), os.path.join(SITE, f + '.glb'))
        print(f'INSTALLED {len(files)} files into {SITE}')
    return 0 if ok else 1


if __name__ == '__main__':
    raise SystemExit(main())
