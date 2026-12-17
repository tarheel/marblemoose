"""Parents (users) and the devices they have linked. Reusable by other apps: nothing here is game-specific."""

import hashlib
import secrets
from datetime import timedelta

from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.db import models
from django.utils import timezone

# A device token unused this long stops working.
TOKEN_IDLE_LIMIT = timedelta(days=400)


class UserManager(BaseUserManager):
    def create_user(self, email, password=None, **extra):
        user = self.model(email=self.normalize_email(email).lower(), **extra)
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password=None, **extra):
        extra.update(is_staff=True, is_superuser=True)
        return self.create_user(email, password, **extra)


class User(AbstractBaseUser, PermissionsMixin):
    """A grown-up. Only an email and Google's account id are kept: no name, no picture."""

    email = models.EmailField(unique=True)
    google_sub = models.CharField(max_length=255, unique=True, null=True, blank=True)
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    date_joined = models.DateTimeField(default=timezone.now)
    last_seen_at = models.DateTimeField(null=True, blank=True)

    objects = UserManager()
    USERNAME_FIELD = "email"
    EMAIL_FIELD = "email"

    def __str__(self):
        return self.email


class Invite(models.Model):
    """While sign-in is invite-only (SIGNIN_INVITE_ONLY), only these emails may sign in."""

    email = models.EmailField(unique=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def save(self, *args, **kwargs):
        self.email = self.email.strip().lower()
        super().save(*args, **kwargs)

    def __str__(self):
        return self.email


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class Device(models.Model):
    """A browser a parent signed in on. It keeps a random token; only the token's hash is stored here."""

    class Kind(models.TextChoices):
        IPAD = "IPAD", "iPad"
        IPHONE = "IPHONE", "iPhone"
        MAC = "MAC", "Mac"
        WINDOWS = "WINDOWS", "Windows"
        ANDROID = "ANDROID", "Android"
        OTHER = "OTHER", "Other"

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="devices")
    token_hash = models.CharField(max_length=64, unique=True)
    kind = models.CharField(max_length=10, choices=Kind.choices, default=Kind.OTHER)
    created_at = models.DateTimeField(auto_now_add=True)
    last_used_at = models.DateTimeField(default=timezone.now)
    revoked_at = models.DateTimeField(null=True, blank=True)

    @classmethod
    def issue(cls, user: User, user_agent: str = "") -> tuple["Device", str]:
        token = secrets.token_urlsafe(32)
        device = cls.objects.create(user=user, token_hash=hash_token(token), kind=kind_from_agent(user_agent))
        return device, token

    @classmethod
    def from_token(cls, token: str) -> "Device | None":
        if not token:
            return None
        device = (
            cls.objects.select_related("user").filter(token_hash=hash_token(token), revoked_at__isnull=True, user__is_active=True).first()
        )
        if not device:
            return None
        now = timezone.now()
        if now - device.last_used_at > TOKEN_IDLE_LIMIT:
            return None
        # Touch at most every few minutes, not on every request.
        if now - device.last_used_at > timedelta(minutes=5):
            cls.objects.filter(pk=device.pk).update(last_used_at=now)
            type(device.user).objects.filter(pk=device.user_id).update(last_seen_at=now)
        return device

    def revoke(self):
        self.revoked_at = timezone.now()
        self.save(update_fields=["revoked_at"])

    def __str__(self):
        return f"{self.get_kind_display()} of {self.user}"


def kind_from_agent(ua: str) -> str:
    ua = ua or ""
    if "iPad" in ua:
        return Device.Kind.IPAD
    if "iPhone" in ua:
        return Device.Kind.IPHONE
    if "Android" in ua:
        return Device.Kind.ANDROID
    if "Windows" in ua:
        return Device.Kind.WINDOWS
    if "Macintosh" in ua:
        # iPadOS Safari reports itself as a Mac; the game sends a hint when it sees touch.
        return Device.Kind.MAC
    return Device.Kind.OTHER
