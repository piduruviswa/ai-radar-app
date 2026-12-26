#!/usr/bin/env python3
"""Change the app's visible name everywhere: python3 scripts/rename_app.py "New Name"
Reads the current name from app.json. Leaves the bundle id, link scheme and Expo project alone."""
import json, pathlib, subprocess, sys

root = pathlib.Path(__file__).resolve().parent.parent
if len(sys.argv) != 2 or not sys.argv[1].strip():
    sys.exit(__doc__)
new = sys.argv[1].strip()
if len(new) > 30 or not all(c.isalnum() or c in ' -.&' for c in new):
    sys.exit('Use at most 30 letters, digits, spaces or - . &')
old = json.loads((root / 'app.json').read_text())['expo']['name']
# Old migrations stay as they were applied. The feed holds news, which may mention the name.
skip = ('feed/', 'assets/', 'server/migrations/', 'package-lock.json', 'server/package-lock.json')
for f in subprocess.check_output(['git', 'ls-files'], cwd=root, text=True).splitlines():
    if f.startswith(skip) or not f.endswith(('.ts', '.tsx', '.js', '.json', '.md', '.yml', '.yaml', '.py', '.example')):
        continue
    p = root / f
    text = p.read_text()
    if old in text:
        p.write_text(text.replace(old, new))
        print(f'{f}: {text.count(old)}')
