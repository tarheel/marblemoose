from gallery import words as W
from gallery.models import MAX_PROFILES, Profile

CREATE = """mutation($u: String!) { createProfile(username: $u) { error profile { id username canPublish } } }"""


def test_create_profile_from_word_lists(family):
    r = family.api(CREATE, u="ZippyKoala42")["createProfile"]
    assert r["error"] is None and r["profile"]["username"] == "ZippyKoala42" and r["profile"]["canPublish"]


def test_free_text_username_refused(family):
    for bad in ["Bob", "ZippyKoala4", "ZippyKoala420", "zippykoala42", "ZippyDragon42", "Zippy Koala42"]:
        assert family.api(CREATE, u=bad)["createProfile"]["error"] == "INVALID", bad


def test_username_taken(family, other):
    assert family.api(CREATE, u="BraveLlama22")["createProfile"]["error"] == "NAME_TAKEN"


def test_profile_limit(family):
    for i in range(MAX_PROFILES - 1):
        assert family.api(CREATE, u=f"ZippyKoala{10 + i}")["createProfile"]["error"] is None
    assert family.api(CREATE, u="ZippyKoala99")["createProfile"]["error"] == "LIMIT"


def test_suggestions_are_valid_and_free(family):
    names = family.api("{ usernameSuggestions(count: 6) }")["usernameSuggestions"]
    assert len(names) == 6 and all(W.valid_username(n) for n in names)
    assert not Profile.objects.filter(username__in=names).exists()
    builds = family.api("{ buildNameSuggestions(count: 3) }")["buildNameSuggestions"]
    assert len(builds) == 3 and all(W.valid_build_name(b) for b in builds)


def test_cannot_touch_another_familys_profile(family, other):
    q = "mutation($p: ID!) { updateProfile(profileId: $p, canPublish: false) { error } }"
    assert family.api(q, p=str(other.profile.id))["updateProfile"]["error"] == "NOT_FOUND"
    q = "mutation($p: ID!) { deleteProfile(profileId: $p) { error } }"
    assert family.api(q, p=str(other.profile.id))["deleteProfile"]["error"] == "NOT_FOUND"
    assert Profile.objects.filter(pk=other.profile.pk).exists()


def test_delete_profile_deletes_builds_and_recounts(family, other):
    b = other.publish()["build"]
    family.save()
    family.api("mutation($b: ID!, $p: ID!) { plusOne(buildId: $b, profileId: $p) { error } }", b=b["id"], p=str(family.profile.id))
    r = family.api("mutation($p: ID!) { deleteProfile(profileId: $p) { error } }", p=str(family.profile.id))
    assert r["deleteProfile"]["error"] is None
    assert not family.user.profiles.exists()
    assert other.api("query($id: ID!) { build(id: $id) { plusCount } }", id=b["id"])["build"]["plusCount"] == 0


def test_word_lists_are_clean():
    data = W.words()
    assert data["version"] >= 1
    for key in W.LISTS:
        lst = data[key]
        assert len(lst) == len(set(lst)) >= 50, key
        assert all(w.isalpha() and w[0].isupper() and w[1:].islower() for w in lst), key


def test_word_lists_query(anon):
    r = anon("{ wordLists { version usernameAdjectives buildName3 } }")["wordLists"]
    assert "Happy" in r["usernameAdjectives"] and len(r["buildName3"]) >= 50
