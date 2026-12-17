import uuid

import pytest
from django.core.cache import cache
from django.test import Client

from accounts import google
from accounts.models import Device, Invite, User
from gallery.models import Profile


@pytest.fixture(autouse=True)
def _clear_cache(db):
    cache.clear()


@pytest.fixture
def fake_google(monkeypatch):
    """Google ID tokens in tests are 'good:<sub>:<email>'; anything else fails."""

    def verify(token):
        if not token.startswith("good:"):
            raise google.GoogleError("bad")
        _, sub, email = token.split(":", 2)
        return {"sub": sub, "email": email, "email_verified": True}

    monkeypatch.setattr(google, "verify", verify)


class Api:
    def __init__(self, token=None):
        self.client = Client()
        self.token = token

    def __call__(self, query, **variables):
        headers = {"HTTP_AUTHORIZATION": f"Bearer {self.token}"} if self.token else {}
        r = self.client.post("/graphql", {"query": query, "variables": variables}, content_type="application/json", **headers)
        body = r.json()
        assert "errors" not in body, body["errors"]
        return body["data"]


@pytest.fixture
def anon():
    return Api()


class Family:
    """A parent with one device and one child profile."""

    def __init__(self, email, username):
        self.user = User.objects.create_user(email, google_sub="sub-" + email)
        self.device, token = Device.issue(self.user)
        self.api = Api(token)
        self.profile = Profile.objects.create(parent=self.user, username=username)

    def save(self, ids=("start", "straight", "finish"), **extra):
        data = {"ids": list(ids), "colors": [None] * len(ids), "world": "earth", "count": 5}
        r = self.api(SAVE, profileId=str(self.profile.id), clientId=str(uuid.uuid4()), data=data, **extra)
        assert r["saveBuild"]["error"] is None, r
        return r["saveBuild"]["build"]

    def publish(self, name=("Wobbly", "Golden", "Spaceship")):
        b = self.save()
        r = self.api(PUBLISH, buildId=b["id"], name=list(name))
        return r["publishBuild"]


@pytest.fixture
def family(db):
    return Family("a@example.com", "HappyOtter11")


@pytest.fixture
def other(db):
    return Family("b@example.com", "BraveLlama22")


@pytest.fixture
def third(db):
    return Family("c@example.com", "CalmPanda33")


@pytest.fixture
def invite(db):
    Invite.objects.create(email="new@example.com")


SAVE = """mutation($profileId: ID!, $clientId: ID!, $data: JSON!, $format: Int! = 2, $gameVersion: String! = "test") {
  saveBuild(profileId: $profileId, clientId: $clientId, data: $data, format: $format, gameVersion: $gameVersion) {
    error build { id clientId name published pieceCount author profileId }
  }
}"""

PUBLISH = """mutation($buildId: ID!, $name: [String!]!) {
  publishBuild(buildId: $buildId, name: $name) { error build { id name published } }
}"""
