from django.contrib import admin

from .models import Device, Invite, User


@admin.register(User)
class UserAdmin(admin.ModelAdmin):
    list_display = ("email", "is_active", "date_joined", "last_seen_at")
    search_fields = ("email",)
    list_filter = ("is_active", "is_staff")
    readonly_fields = ("google_sub", "date_joined", "last_seen_at", "last_login")
    exclude = ("password", "groups", "user_permissions")
    actions = ["deactivate"]

    @admin.action(description="Deactivate: hide their builds and reject their devices")
    def deactivate(self, request, queryset):
        queryset.update(is_active=False)


@admin.register(Device)
class DeviceAdmin(admin.ModelAdmin):
    list_display = ("user", "kind", "created_at", "last_used_at", "revoked_at")
    readonly_fields = ("token_hash",)


@admin.register(Invite)
class InviteAdmin(admin.ModelAdmin):
    list_display = ("email", "created_at")
