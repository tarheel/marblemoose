"""The word lists for usernames and build names. words.json only ever grows by appending; a word
that turns out badly goes on its `retired` list: never offered again, still accepted in old names
until the owner rerolls them in admin."""

import json
import random
import re
from functools import cache
from pathlib import Path

PATH = Path(__file__).with_name("words.json")
LISTS = ("usernameAdjectives", "usernameAnimals", "buildName1", "buildName2", "buildName3")


@cache
def words() -> dict:
    data = json.loads(PATH.read_text())
    data.setdefault("retired", [])
    return data


def offered(key: str) -> list[str]:
    retired = set(words()["retired"])
    return [w for w in words()[key] if w not in retired]


USERNAME = re.compile(r"^([A-Z][a-z]+)([A-Z][a-z]+)(\d\d)$")


def valid_username(name: str) -> bool:
    m = USERNAME.match(name or "")
    return bool(m) and m[1] in offered("usernameAdjectives") and m[2] in offered("usernameAnimals")


def random_username(rng=random) -> str:
    return f"{rng.choice(offered('usernameAdjectives'))}{rng.choice(offered('usernameAnimals'))}{rng.randint(10, 99)}"


def valid_build_name(parts: list[str]) -> bool:
    return len(parts) == 3 and parts[0] in offered("buildName1") and parts[1] in offered("buildName2") and parts[2] in offered("buildName3")


def random_build_name(rng=random) -> list[str]:
    return [rng.choice(offered(k)) for k in ("buildName1", "buildName2", "buildName3")]


def join(parts: list[str]) -> str:
    return " ".join(parts)
