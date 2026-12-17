from accounts.models import Device, User
from tests.conftest import Api

SIGNIN = """mutation($t: String!, $touch: Boolean! = false) {
  signInWithGoogle(idToken: $t, touch: $touch) { error token me { email profiles { username } devices { kind thisDevice } } }
}"""
ME = "{ me { email profiles { id username } devices { id kind thisDevice } } }"


def test_invite_only_refuses_strangers(anon, fake_google):
    r = anon(SIGNIN, t="good:s1:stranger@example.com")["signInWithGoogle"]
    assert r["error"] == "NOT_INVITED" and r["token"] is None
    assert not User.objects.exists()


def test_invited_sign_in_links_a_device(anon, fake_google, invite):
    r = anon(SIGNIN, t="good:s1:New@Example.com", touch=True)["signInWithGoogle"]
    assert r["error"] is None and r["token"]
    assert r["me"]["email"] == "new@example.com"
    me = Api(r["token"])(ME)["me"]
    assert me["email"] == "new@example.com" and me["devices"][0]["thisDevice"]


def test_bad_google_token(anon, fake_google, invite):
    assert anon(SIGNIN, t="forged")["signInWithGoogle"]["error"] == "SIGN_IN_FAILED"


def test_existing_parent_signs_in_without_invite(anon, fake_google, family):
    r = anon(SIGNIN, t="good:sub-a@example.com:a@example.com")["signInWithGoogle"]
    assert r["error"] is None and r["me"]["profiles"] == [{"username": "HappyOtter11"}]


def test_no_token_no_me(anon):
    assert anon(ME)["me"] is None
    assert Api("nonsense")(ME)["me"] is None


def test_sign_out_and_revoke(family, fake_google):
    second, token2 = Device.issue(family.user)
    api2 = Api(token2)
    assert api2(ME)["me"]
    r = family.api("mutation($d: ID!) { revokeDevice(deviceId: $d) { error } }", d=str(second.id))
    assert r["revokeDevice"]["error"] is None
    assert api2(ME)["me"] is None
    assert family.api("mutation { signOutDevice { error } }")["signOutDevice"]["error"] is None
    assert family.api(ME)["me"] is None


def test_cannot_revoke_another_familys_device(family, other):
    r = family.api("mutation($d: ID!) { revokeDevice(deviceId: $d) { error } }", d=str(other.device.id))
    assert r["revokeDevice"]["error"] == "NOT_FOUND"
    assert other.api(ME)["me"]


def test_deactivated_parent_is_rejected(family):
    User.objects.filter(pk=family.user.pk).update(is_active=False)
    assert family.api(ME)["me"] is None


def test_sign_in_rate_limit(anon, fake_google):
    codes = [anon(SIGNIN, t="forged")["signInWithGoogle"]["error"] for _ in range(11)]
    assert codes[:10] == ["SIGN_IN_FAILED"] * 10 and codes[10] == "RATE_LIMITED"


def test_cors_only_for_the_game(client):
    r = client.options("/graphql", HTTP_ORIGIN="https://tarheel.github.io")
    assert r.status_code == 204 and r["Access-Control-Allow-Origin"] == "https://tarheel.github.io"
    assert "Access-Control-Allow-Credentials" not in r
    r = client.options("/graphql", HTTP_ORIGIN="https://evil.example")
    assert "Access-Control-Allow-Origin" not in r


def test_delete_account_needs_fresh_google(family, other, fake_google):
    b = other.publish()["build"]
    family.api("mutation($b: ID!, $p: ID!) { plusOne(buildId: $b, profileId: $p) { error } }", b=b["id"], p=str(family.profile.id))
    q = "mutation($t: String!) { deleteAccount(idToken: $t) { error } }"
    assert family.api(q, t="good:someone-else:x@example.com")["deleteAccount"]["error"] == "SIGN_IN_FAILED"
    assert family.api(q, t="good:sub-a@example.com:a@example.com")["deleteAccount"]["error"] is None
    assert not User.objects.filter(email="a@example.com").exists()
    assert other.api("query($id: ID!) { build(id: $id) { plusCount } }", id=b["id"])["build"]["plusCount"] == 0


def test_make_owner(db, monkeypatch):
    from django.core.management import call_command

    from accounts.models import Invite

    monkeypatch.setenv("DJANGO_SUPERUSER_PASSWORD", "long-enough-pw")
    call_command("make_owner", "Owner@Example.com")
    u = User.objects.get(email="owner@example.com")
    assert u.is_superuser and u.check_password("long-enough-pw")
    assert Invite.objects.filter(email="owner@example.com").exists()
