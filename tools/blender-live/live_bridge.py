"""File bridge into a running Blender window: lets a script outside drive the scene you are looking at.

    D:/Blender/blender.exe blender/cardanic_hero.blend -P tools/blender-live/live_bridge.py
    python tools/blender-live/live_send.py some_commands.py [timeout seconds]

Blender polls <temp>/blender_live/in for *.py files, runs each one in the open session (bpy available, assign a
JSON-serialisable value to `result` to get it back) and writes <temp>/blender_live/out/<name>.json.
Used when the MCP add-on cannot bind its port (SketchUp's MCP plugin listens on the same one).
"""
import contextlib
import glob
import io
import json
import os
import tempfile
import time
import traceback

import bpy

DIR = os.path.join(tempfile.gettempdir(), 'blender_live')
os.makedirs(os.path.join(DIR, 'in'), exist_ok=True)
os.makedirs(os.path.join(DIR, 'out'), exist_ok=True)


def _poll():
    for path in sorted(glob.glob(os.path.join(DIR, 'in', '*.py'))):
        name = os.path.splitext(os.path.basename(path))[0]
        try:
            with open(path, encoding='utf-8') as f:
                src = f.read()
            os.remove(path)
        except OSError:
            continue
        buf = io.StringIO()
        res = {'ok': True}
        ns = {'bpy': bpy, '__name__': '__live__', '__file__': path}
        t0 = time.time()
        try:
            with contextlib.redirect_stdout(buf):
                exec(compile(src, name, 'exec'), ns)  # noqa: S102 - this is the point of the bridge
            res['result'] = ns.get('result')
        except BaseException:  # noqa: BLE001 - report everything back, keep the window alive
            res = {'ok': False, 'error': traceback.format_exc()}
        res['stdout'] = buf.getvalue()[-8000:]
        res['seconds'] = round(time.time() - t0, 2)
        with open(os.path.join(DIR, 'out', name + '.json'), 'w', encoding='utf-8') as f:
            json.dump(res, f, default=str)
    return 0.4


bpy.app.timers.register(_poll, first_interval=1.0, persistent=True)
print('blender live bridge: watching', os.path.join(DIR, 'in'))
