"""Send a Python file to the Blender window started with live_bridge.py and print what it returns.

    python tools/blender-live/live_send.py commands.py [timeout seconds]
"""
import json
import os
import shutil
import sys
import tempfile
import time

DIR = os.path.join(tempfile.gettempdir(), 'blender_live')
src = sys.argv[1]
timeout = float(sys.argv[2]) if len(sys.argv) > 2 else 120.0
name = '%d_%s' % (int(time.time() * 1000), os.path.splitext(os.path.basename(src))[0])
out = os.path.join(DIR, 'out', name + '.json')
tmp = os.path.join(DIR, 'in', name + '.tmp')
shutil.copyfile(src, tmp)
os.replace(tmp, os.path.join(DIR, 'in', name + '.py'))
t0 = time.time()
while not os.path.exists(out):
    if time.time() - t0 > timeout:
        print('TIMEOUT after %.0f s (is Blender open with live_bridge.py?)' % timeout)
        sys.exit(2)
    time.sleep(0.25)
time.sleep(0.1)
with open(out, encoding='utf-8') as f:
    res = json.load(f)
os.remove(out)
if res.get('stdout'):
    print(res['stdout'].rstrip())
if not res['ok']:
    print(res['error'])
    sys.exit(1)
print('result:', json.dumps(res.get('result'))[:4000], '(%.1f s)' % res['seconds'])
