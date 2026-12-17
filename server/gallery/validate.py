"""Shape checks for a build's data. The server does not know the pieces or the rules: the game does."""

import json
import re

SLUG = re.compile(r"^[a-z0-9][a-z0-9_-]{0,39}$")
MAX_BYTES = 64 * 1024
MAX_PIECES = 500
MAX_MARBLES = 60


def check_build_data(data) -> bool:
    if not isinstance(data, dict):
        return False
    if len(json.dumps(data, separators=(",", ":"))) > MAX_BYTES:
        return False
    ids = data.get("ids")
    if not isinstance(ids, list) or not (1 <= len(ids) <= MAX_PIECES):
        return False
    if not all(isinstance(i, str) and SLUG.match(i) for i in ids):
        return False
    colors = data.get("colors")
    if colors is not None:
        if not isinstance(colors, list) or len(colors) != len(ids):
            return False
        if not all(c is None or (isinstance(c, int) and not isinstance(c, bool) and 0 <= c <= 0xFFFFFF) for c in colors):
            return False
    world = data.get("world")
    if not isinstance(world, str) or not SLUG.match(world):
        return False
    count = data.get("count")
    if not isinstance(count, int) or isinstance(count, bool) or not (1 <= count <= MAX_MARBLES):
        return False
    terrain = data.get("terrain")
    if terrain is not None:
        if not isinstance(terrain, dict) or set(terrain) - {"map", "seed"}:
            return False
        if not isinstance(terrain.get("map"), str) or not SLUG.match(terrain["map"]):
            return False
        if not isinstance(terrain.get("seed"), int) or isinstance(terrain.get("seed"), bool):
            return False
    allowed = {"ids", "colors", "world", "count", "terrain"}
    return not (set(data) - allowed)
