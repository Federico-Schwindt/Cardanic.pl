"""Renders every hero frame and does not give up: on the graphics card while it has room, on the CPU while it has not.

    python tools/render-hero.py [out dir, default blender/renders/full]

The scene needs about 3.5 GB of video memory. A game or another 3D app can take that away mid-render (Cycles then
crashes), so the frames are rendered in batches: before each batch the free video memory is read and the batch goes to
the card (about 35 s a frame) or to the CPU at low priority (about 160 s a frame, nothing else on the PC slows down).
Frames already on disk are kept, a frame cut short by a crash is rendered again.

To keep the graphics card free (for a game, say), create an empty file named  cpu-only  next to the frames folder
(blender/renders/cpu-only): every batch then goes to the CPU. Delete the file and the next batch may use the card again.
"""
import os
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BLENDER = os.environ.get('BLENDER', r'D:\Blender\blender.exe')
OUT = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.join(ROOT, 'blender', 'renders', 'full')
FRAMES = range(1, 181)
CARD_GB = float(os.environ.get('CARD_GB', 8.0))       # dedicated memory of the card
NEED_GB = float(os.environ.get('NEED_GB', 3.5))       # free memory the scene needs to render on it
WHOLE = 50_000
CPU_ONLY = os.path.join(os.path.dirname(OUT), 'cpu-only')


def missing():
    return [f for f in FRAMES if not (os.path.exists(p := os.path.join(OUT, 'f_%04d.png' % f)) and os.path.getsize(p) > WHOLE)]


def free_video_gb():
    """Free dedicated video memory, from the Windows performance counters; None when they cannot be read."""
    ps = "(Get-Counter '\\GPU Adapter Memory(*)\\Dedicated Usage').CounterSamples | Sort-Object CookedValue -Descending | Select-Object -First 1 -ExpandProperty CookedValue"
    try:
        out = subprocess.run(['powershell', '-NoProfile', '-Command', ps], capture_output=True, text=True, timeout=60).stdout.strip()
        return CARD_GB - float(out.replace(',', '.')) / 2 ** 30
    except Exception:  # noqa: BLE001
        return None


def batch(cpu, count):
    cmd = [BLENDER, '-b', os.path.join(ROOT, 'blender', 'cardanic_hero.blend'), '-P', os.path.join(ROOT, 'blender', 'render.py'), '--',
           '--all', '--out', OUT, '--skip-existing', '--max', str(count)]
    flags = 0
    if cpu:
        cmd += ['--cpu', '--threads', str(max(1, (os.cpu_count() or 4) - 2))]
        flags = subprocess.BELOW_NORMAL_PRIORITY_CLASS
    with open(OUT + '_render.log', 'a', encoding='utf-8', errors='replace') as log:
        return subprocess.run(cmd, stdout=log, stderr=subprocess.STDOUT, creationflags=flags).returncode


os.makedirs(OUT, exist_ok=True)
card_crashes = 0
t0 = time.time()
while True:
    todo = missing()
    if not todo:
        break
    free = free_video_gb()
    forced = os.path.exists(CPU_ONLY)
    on_card = not forced and free is not None and free >= NEED_GB and card_crashes < 2
    before = len(todo)
    t = time.time()
    code = batch(cpu=not on_card, count=24 if on_card else 2)
    made = before - len(missing())
    print('%s  %s  free video %s GB  +%d frames in %.0f s  (%d of %d done, exit %d)' % (
        time.strftime('%H:%M:%S'), 'card' if on_card else 'cpu (asked)' if forced else 'cpu ', '?' if free is None else '%.1f' % free, made, time.time() - t,
        len(FRAMES) - len(missing()), len(FRAMES), code), flush=True)
    if on_card:
        # two crashes in a row on the card: the next batch goes to the CPU, then the card gets another chance
        card_crashes = card_crashes + 1 if code != 0 else 0
    else:
        card_crashes = 0
    if made == 0 and code != 0 and not on_card:
        print('the CPU batch failed too: stopping, see', OUT + '_render.log', flush=True)
        sys.exit(1)
print('all %d frames in %s after %.0f min' % (len(FRAMES), OUT, (time.time() - t0) / 60), flush=True)
