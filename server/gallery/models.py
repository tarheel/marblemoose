"""Child profiles, their builds, +1s and reports. A child profile holds no personal information:
only a username made from the word lists and whether a grown-up lets it share."""

import uuid

from django.conf import settings
from django.db import models
from django.db.models import F

MAX_PROFILES = 6
MAX_BUILDS = 100
MAX_PUBLISHED = 30
REPORTS_TO_HIDE = 3


class Profile(models.Model):
    parent = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="profiles")
    username = models.CharField(max_length=40, unique=True)
    can_publish = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    # The player's game progress (gallery/progress.py): challenge stars, prizes won, marble lineup. Only the family sees it.
    progress = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["created_at", "id"]

    def __str__(self):
        return self.username


class Build(models.Model):
    """A saved run. `data` is the game's SavedRun (src/save.ts) as it was sent; the server never rewrites it."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    profile = models.ForeignKey(Profile, on_delete=models.CASCADE, related_name="builds")
    client_id = models.UUIDField()
    data = models.JSONField()
    format = models.PositiveSmallIntegerField()
    game_version = models.CharField(max_length=40)
    piece_count = models.PositiveIntegerField()
    name = models.CharField(max_length=80, unique=True, null=True, blank=True)
    published = models.BooleanField(default=False)
    published_at = models.DateTimeField(null=True, blank=True)
    hidden = models.BooleanField(default=False, help_text="Hidden from everyone outside the family.")
    hidden_note = models.TextField(blank=True, help_text="For the owner only.")
    plus_count = models.PositiveIntegerField(default=0)
    play_count = models.PositiveIntegerField(default=0)
    report_count = models.PositiveIntegerField(default=0)
    fits = models.PositiveIntegerField(null=True, blank=True, help_text="Pieces that still fit, from the checker.")
    checked_version = models.CharField(max_length=40, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [models.UniqueConstraint(fields=["profile", "client_id"], name="build_once_per_client_id")]
        indexes = [
            models.Index(fields=["published", "hidden", "-published_at"]),
            models.Index(fields=["published", "hidden", "-plus_count"]),
        ]

    def __str__(self):
        return self.name or f"build {self.id}"

    def recount_plus(self):
        Build.objects.filter(pk=self.pk).update(plus_count=self.plusones.count())


class PlusOne(models.Model):
    profile = models.ForeignKey(Profile, on_delete=models.CASCADE, related_name="plusones")
    build = models.ForeignKey(Build, on_delete=models.CASCADE, related_name="plusones")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["profile", "build"], name="plus_once")]


class Report(models.Model):
    class Reason(models.TextChoices):
        RUDE = "RUDE", "Rude or mean"
        BROKEN = "BROKEN", "Broken"
        OTHER = "OTHER", "Other"

    build = models.ForeignKey(Build, on_delete=models.CASCADE, related_name="reports")
    profile = models.ForeignKey(Profile, on_delete=models.CASCADE, null=True, blank=True, related_name="reports")
    reason = models.CharField(max_length=10, choices=Reason.choices)
    created_at = models.DateTimeField(auto_now_add=True)
    resolved = models.BooleanField(default=False)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["build", "profile"], condition=models.Q(profile__isnull=False), name="report_once")]


def bump(model, pk, field, by=1):
    model.objects.filter(pk=pk).update(**{field: F(field) + by})
