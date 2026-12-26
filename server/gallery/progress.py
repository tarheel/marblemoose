"""
A player's game progress, kept so it follows them to another iPad: challenge stars per level, prizes won, and the
marble lineup (the game's src/core/marbles.ts). Devices send what they have and get back the merge: the best stars per
level, every prize either side has, and the newer lineup (by the time the device saved it).
"""

import re

MAX_LEVELS = 500
MAX_UNLOCKS = 200
MAX_LINEUP = 10
ID = re.compile(r"^[a-z0-9-]{1,40}$")


def clean(data) -> dict | None:
    """The progress a device sent, checked and trimmed to the shape the game writes; None if it is not that shape."""
    if not isinstance(data, dict):
        return None
    stars, unlocks, lineup, at = data.get("stars", {}), data.get("unlocks", []), data.get("lineup"), data.get("lineupAt", 0)
    if not isinstance(stars, dict) or len(stars) > MAX_LEVELS or not isinstance(unlocks, list) or len(unlocks) > MAX_UNLOCKS:
        return None
    if not all(isinstance(k, str) and ID.match(k) and type(v) is int and 0 <= v <= 3 for k, v in stars.items()):
        return None
    if not all(isinstance(u, str) and ID.match(u) for u in unlocks):
        return None
    if type(at) not in (int, float) or at < 0:
        return None
    out = {"stars": dict(stars), "unlocks": sorted(set(unlocks)), "lineupAt": at}
    if lineup is not None:
        ok = (
            isinstance(lineup, list)
            and len(lineup) <= MAX_LINEUP
            and all(
                isinstance(s, dict)
                and set(s) == {"design", "color", "material"}
                and all(isinstance(v, str) and ID.match(v) for v in s.values())
                for s in lineup
            )
        )
        if not ok:
            return None
        out["lineup"] = lineup
    return out


def merge(old: dict, new: dict) -> dict:
    """Both sides together: best stars, all prizes, the newer lineup."""
    old = clean(old) or {"stars": {}, "unlocks": [], "lineupAt": 0}
    stars = dict(old["stars"])
    for k, v in new["stars"].items():
        stars[k] = max(v, stars.get(k, 0))
    out = {"stars": stars, "unlocks": sorted(set(old["unlocks"]) | set(new["unlocks"])), "lineupAt": old["lineupAt"]}
    if "lineup" in old:
        out["lineup"] = old["lineup"]
    if "lineup" in new and new["lineupAt"] >= old["lineupAt"]:
        out["lineup"], out["lineupAt"] = new["lineup"], new["lineupAt"]
    return out
