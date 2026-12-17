import uuid

from gallery.models import MAX_PUBLISHED, Build
from tests.conftest import PUBLISH, SAVE, Api

GALLERY = """query($sort: GallerySort! = NEWEST, $first: Int! = 12, $after: String, $v: ID) {
  gallery(sort: $sort, first: $first, after: $after, viewerProfileId: $v) {
    next items { id name author plusCount playCount plusedByMe profileId data }
  }
}"""
PLUS = "mutation($b: ID!, $p: ID!) { plusOne(buildId: $b, profileId: $p) { error build { plusCount plusedByMe } } }"
UNPLUS = "mutation($b: ID!, $p: ID!) { removePlusOne(buildId: $b, profileId: $p) { error build { plusCount plusedByMe } } }"
REPORT = "mutation($b: ID!, $p: ID) { reportBuild(buildId: $b, reason: RUDE, profileId: $p) { error } }"
GET = "query($id: ID!) { build(id: $id) { id name published } }"
DATA = {"ids": ["start", "straight"], "colors": [None, 0xFF0000], "world": "earth", "count": 5}


def test_save_and_list(family):
    b = family.save()
    assert b["pieceCount"] == 3 and b["author"] == "HappyOtter11" and b["profileId"] == str(family.profile.id)
    r = family.api("query($p: ID!) { myBuilds(profileId: $p) { items { id } next } }", p=str(family.profile.id))
    assert [x["id"] for x in r["myBuilds"]["items"]] == [b["id"]]


def test_save_is_idempotent_on_client_id(family):
    cid = str(uuid.uuid4())
    a = family.api(SAVE, profileId=str(family.profile.id), clientId=cid, data=DATA)["saveBuild"]["build"]
    b = family.api(SAVE, profileId=str(family.profile.id), clientId=cid, data=DATA)["saveBuild"]["build"]
    assert a["id"] == b["id"] and Build.objects.count() == 1


def test_save_checks_shape(family):
    bad = [
        {},
        {**DATA, "ids": []},
        {**DATA, "ids": ["Start!"]},
        {**DATA, "colors": [None]},
        {**DATA, "colors": [None, "red"]},
        {**DATA, "count": 0},
        {**DATA, "count": True},
        {**DATA, "note": "hello"},
        {**DATA, "ids": ["straight"] * 501, "colors": None},
        {**DATA, "terrain": {"map": "hills", "seed": 1, "x": 2}},
    ]
    for data in bad:
        r = family.api(SAVE, profileId=str(family.profile.id), clientId=str(uuid.uuid4()), data=data)
        assert r["saveBuild"]["error"] == "INVALID", data
    ok = {**DATA, "terrain": {"map": "hills", "seed": 7}}
    assert family.api(SAVE, profileId=str(family.profile.id), clientId=str(uuid.uuid4()), data=ok)["saveBuild"]["error"] is None


def test_cannot_save_to_another_familys_profile(family, other):
    r = family.api(SAVE, profileId=str(other.profile.id), clientId=str(uuid.uuid4()), data=DATA)
    assert r["saveBuild"]["error"] == "NOT_FOUND"
    r = Api()(SAVE, profileId=str(other.profile.id), clientId=str(uuid.uuid4()), data=DATA)
    assert r["saveBuild"]["error"] == "NOT_SIGNED_IN"


def test_unpublished_builds_are_private(family, other, anon):
    b = family.save()
    assert anon(GET, id=b["id"])["build"] is None
    assert other.api(GET, id=b["id"])["build"] is None
    assert family.api(GET, id=b["id"])["build"]["id"] == b["id"]
    assert anon(GALLERY)["gallery"]["items"] == []


def test_publish_names_and_gallery(family, other, anon):
    r = family.publish()
    assert r["error"] is None and r["build"]["name"] == "Wobbly Golden Spaceship"
    items = anon(GALLERY)["gallery"]["items"]
    assert [i["name"] for i in items] == ["Wobbly Golden Spaceship"]
    assert items[0]["author"] == "HappyOtter11" and items[0]["profileId"] is None
    assert items[0]["data"]["ids"] == ["start", "straight", "finish"]
    q = "query($w: [String!]!) { buildByName(words: $w) { id } }"
    assert anon(q, w=["wobbly", "golden", "spaceship"])["buildByName"]["id"] == items[0]["id"]
    # the same name again is refused
    assert other.publish()["error"] == "NAME_TAKEN"
    assert other.publish(("Free", "Text", "Here"))["error"] == "INVALID"


def test_sharing_off(family):
    family.profile.can_publish = False
    family.profile.save()
    assert family.publish()["error"] == "SHARING_OFF"


def test_name_kept_through_unpublish(family, other, anon):
    b = family.publish()["build"]
    r = family.api("mutation($b: ID!) { unpublishBuild(buildId: $b) { error build { published name } } }", b=b["id"])
    assert r["unpublishBuild"]["build"] == {"published": False, "name": "Wobbly Golden Spaceship"}
    assert anon(GET, id=b["id"])["build"] is None
    assert other.publish()["error"] == "NAME_TAKEN"
    r = family.api(PUBLISH, buildId=b["id"], name=["Tiny", "Red", "Boat"])["publishBuild"]
    assert r["build"]["name"] == "Wobbly Golden Spaceship"


def test_publish_limit(family):
    for i in range(MAX_PUBLISHED):
        b = family.save()
        Build.objects.filter(pk=b["id"]).update(published=True, name=f"n{i}")
    assert family.publish(("Tiny", "Red", "Boat"))["error"] == "LIMIT"


def test_plus_one_once_and_undo(family, other):
    b = other.publish()["build"]
    p = str(family.profile.id)
    for _ in range(2):
        r = family.api(PLUS, b=b["id"], p=p)["plusOne"]
        assert r["build"] == {"plusCount": 1, "plusedByMe": True}
    assert family.api(GALLERY, v=p)["gallery"]["items"][0]["plusedByMe"] is True
    for _ in range(2):
        r = family.api(UNPLUS, b=b["id"], p=p)["removePlusOne"]
        assert r["build"] == {"plusCount": 0, "plusedByMe": False}


def test_no_plus_one_inside_a_family(family):
    b = family.publish()["build"]
    assert family.api(PLUS, b=b["id"], p=str(family.profile.id))["plusOne"]["error"] == "INVALID"


def test_plus_one_needs_own_profile(family, other, third):
    b = other.publish()["build"]
    assert family.api(PLUS, b=b["id"], p=str(third.profile.id))["plusOne"]["error"] == "NOT_FOUND"


def test_top_sort_and_paging(family, other, third, anon):
    names = [("Tiny", "Red", "Boat"), ("Tiny", "Blue", "Boat"), ("Tiny", "Green", "Boat")]
    ids = [other.publish(n)["build"]["id"] for n in names]
    family.api(PLUS, b=ids[1], p=str(family.profile.id))
    page = anon(GALLERY, sort="TOP", first=2)["gallery"]
    assert page["items"][0]["id"] == ids[1] and page["next"]
    rest = anon(GALLERY, sort="TOP", first=2, after=page["next"])["gallery"]
    assert len(rest["items"]) == 1 and rest["next"] is None
    assert len(anon(GALLERY, sort="RANDOM")["gallery"]["items"]) == 3


def test_reports_from_three_families_hide(family, other, third, anon, db):
    from tests.conftest import Family

    b = family.publish()["build"]
    anon(REPORT, b=b["id"])  # anonymous: queued, does not count
    other.api(REPORT, b=b["id"], p=str(other.profile.id))
    third.api(REPORT, b=b["id"], p=str(third.profile.id))
    third.api(REPORT, b=b["id"], p=str(third.profile.id))  # again: ignored
    assert anon(GET, id=b["id"])["build"] is not None
    fourth = Family("d@example.com", "KindBear44")
    fourth.api(REPORT, b=b["id"], p=str(fourth.profile.id))
    assert anon(GET, id=b["id"])["build"] is None
    assert family.api(GET, id=b["id"])["build"] is not None  # the family still sees it
    assert Build.objects.get(pk=b["id"]).report_count == 4


def test_hidden_and_deactivated_are_invisible(family, anon):
    b = family.publish()["build"]
    Build.objects.filter(pk=b["id"]).update(hidden=True)
    assert anon(GALLERY)["gallery"]["items"] == []
    Build.objects.filter(pk=b["id"]).update(hidden=False)
    family.user.is_active = False
    family.user.save()
    assert anon(GALLERY)["gallery"]["items"] == []


def test_record_play(family, anon):
    b = family.publish()["build"]
    assert anon("mutation($b: ID!) { recordPlay(buildId: $b) { error } }", b=b["id"])["recordPlay"]["error"] is None
    assert Build.objects.get(pk=b["id"]).play_count == 1
    unpub = family.save()
    assert anon("mutation($b: ID!) { recordPlay(buildId: $b) { error } }", b=unpub["id"])["recordPlay"]["error"] == "NOT_FOUND"


def test_delete_build_frees_name(family, other):
    b = family.publish()["build"]
    assert other.api("mutation($b: ID!) { deleteBuild(buildId: $b) { error } }", b=b["id"])["deleteBuild"]["error"] == "NOT_FOUND"
    assert family.api("mutation($b: ID!) { deleteBuild(buildId: $b) { error } }", b=b["id"])["deleteBuild"]["error"] is None
    assert other.publish()["error"] is None


def test_record_fit_needs_key(family, anon):
    b = family.save()
    q = "mutation($k: String!, $f: [FitInput!]!) { recordFit(key: $k, fits: $f) { error } }"
    f = [{"buildId": b["id"], "fits": 2, "checkedVersion": "v2"}]
    assert anon(q, k="wrong", f=f)["recordFit"]["error"] == "NOT_SIGNED_IN"
    assert anon(q, k="test-checker-key", f=f)["recordFit"]["error"] is None
    assert Build.objects.get(pk=b["id"]).fits == 2
