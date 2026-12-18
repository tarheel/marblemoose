"""Writes each file's byte count from public/desert/ into src/real/desert.ts (run after build.py or meshes.mjs)."""
import os, re
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..', '..')
p = os.path.join(ROOT, 'src', 'real', 'desert.ts'); s = open(p).read()
def fix(m):
    f = os.path.join(ROOT, 'public', m.group(1))
    return f"file: '{m.group(1)}'{m.group(2)}bytes: {os.path.getsize(f)},"
s = re.sub(r"file: '(desert/[^']+)'(.*?)bytes: \d+,", fix, s)
open(p, 'w').write(s)
