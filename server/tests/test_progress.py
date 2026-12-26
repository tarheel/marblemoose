SAVE = """mutation($p: ID!, $g: JSON!) { saveProgress(profileId: $p, progress: $g) { error progress } }"""


def save(fam, **g):
    return fam.api(SAVE, p=str(fam.profile.id), g=g)["saveProgress"]


def test_progress_merges_across_devices(family):
    a = save(
        family, stars={"1-1": 3, "1-2": 1}, unlocks=["earth"], lineup=[{"design": "cat", "color": "red", "material": "glass"}], lineupAt=100
    )
    assert a["error"] is None
    # Another iPad: fewer stars on 1-1, more on 1-2, a new prize, an older lineup.
    b = save(
        family,
        stars={"1-1": 1, "1-2": 3, "2-1": 2},
        unlocks=["diamond"],
        lineup=[{"design": "poop", "color": "red", "material": "mud"}],
        lineupAt=50,
    )
    g = b["progress"]
    assert g["stars"] == {"1-1": 3, "1-2": 3, "2-1": 2}
    assert g["unlocks"] == ["diamond", "earth"]
    assert g["lineup"][0]["design"] == "cat" and g["lineupAt"] == 100
    # Nothing new: just reading it back.
    assert save(family, stars={}, unlocks=[], lineupAt=0)["progress"] == g
    c = save(family, stars={}, unlocks=[], lineup=[{"design": "frog", "color": "green", "material": "wood"}], lineupAt=200)
    assert c["progress"]["lineup"][0]["design"] == "frog"


def test_bad_progress_refused(family):
    for bad in [
        {"stars": {"1-1": 4}},
        {"stars": {"<script>": 1}},
        {"unlocks": [1]},
        {"lineup": [{"design": "cat"}]},
        {"lineup": [{"design": "cat", "color": "red", "material": "glass"}] * 11},
        {"lineupAt": -1},
    ]:
        assert save(family, **bad)["error"] == "INVALID", bad


def test_cannot_touch_another_familys_progress(family, other):
    r = family.api(SAVE, p=str(other.profile.id), g={"stars": {"1-1": 3}})["saveProgress"]
    assert r["error"] == "NOT_FOUND"
    other.profile.refresh_from_db()
    assert other.profile.progress == {}
