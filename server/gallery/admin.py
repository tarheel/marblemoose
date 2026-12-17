from django.conf import settings
from django.contrib import admin
from django.utils.html import format_html

from . import words as W
from .models import Build, PlusOne, Profile, Report

GAME_URL = (settings.GAME_ORIGINS[0] if settings.GAME_ORIGINS else "") + "/marblemoose/"


@admin.register(Profile)
class ProfileAdmin(admin.ModelAdmin):
    list_display = ("username", "parent", "can_publish", "created_at")
    search_fields = ("username", "parent__email")
    actions = ["reroll_username"]

    @admin.action(description="Reroll username")
    def reroll_username(self, request, queryset):
        for p in queryset:
            for _ in range(50):
                name = W.random_username()
                if not Profile.objects.filter(username=name).exists():
                    p.username = name
                    p.save(update_fields=["username"])
                    break


class ReportInline(admin.TabularInline):
    model = Report
    extra = 0
    readonly_fields = ("profile", "reason", "created_at")


@admin.register(Build)
class BuildAdmin(admin.ModelAdmin):
    list_display = ("__str__", "profile", "published", "hidden", "plus_count", "play_count", "report_count", "open_link")
    list_filter = ("published", "hidden")
    search_fields = ("name", "profile__username")
    readonly_fields = (
        "id",
        "profile",
        "client_id",
        "data",
        "format",
        "game_version",
        "piece_count",
        "plus_count",
        "play_count",
        "report_count",
        "fits",
        "checked_version",
        "created_at",
        "updated_at",
        "open_link",
    )
    inlines = [ReportInline]
    actions = ["hide", "unhide", "reroll_name"]

    @admin.display(description="Open in game")
    def open_link(self, b):
        return format_html('<a href="{}?build={}" target="_blank">open</a>', GAME_URL, b.id)

    @admin.action(description="Hide from everyone outside the family")
    def hide(self, request, queryset):
        queryset.update(hidden=True)

    @admin.action(description="Unhide, and mark its reports looked at")
    def unhide(self, request, queryset):
        queryset.update(hidden=False)
        Report.objects.filter(build__in=queryset).update(resolved=True)

    @admin.action(description="Reroll name")
    def reroll_name(self, request, queryset):
        for b in queryset.exclude(name=None):
            for _ in range(50):
                name = W.join(W.random_build_name())
                if not Build.objects.filter(name=name).exists():
                    b.name = name
                    b.save(update_fields=["name"])
                    break


@admin.register(Report)
class ReportAdmin(admin.ModelAdmin):
    list_display = ("build", "reason", "profile", "created_at", "resolved")
    list_filter = ("resolved", "reason")


admin.site.register(PlusOne)
