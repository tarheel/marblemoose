"""Checking a Google sign-in. Tests replace `verify` with a fake."""

from django.conf import settings
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token


class GoogleError(Exception):
    pass


def verify(token: str) -> dict:
    """Return the verified claims of a Google ID token, or raise GoogleError."""
    if not settings.GOOGLE_CLIENT_ID:
        raise GoogleError("sign-in is not configured")
    try:
        claims = id_token.verify_oauth2_token(token, google_requests.Request(), settings.GOOGLE_CLIENT_ID)
    except ValueError as e:
        raise GoogleError(str(e)) from e
    if not claims.get("email_verified") or not claims.get("email") or not claims.get("sub"):
        raise GoogleError("email not verified")
    return claims
