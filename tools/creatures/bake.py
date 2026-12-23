"""Bakes the creatures: python3 tools/creatures/bake.py [name ...] writes public/creatures/<name>.bin (all of them by default)."""
import os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from models import ALL
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'creatures'); os.makedirs(OUT, exist_ok=True)
for name in sys.argv[1:] or ALL:
    t = time.time(); m, o = ALL[name](); m.bake(os.path.join(OUT, name + '.bin'), **o); print(f'  {time.time() - t:.1f}s')
