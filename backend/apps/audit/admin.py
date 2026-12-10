from django.contrib import admin

from .models import AuditLog


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ["created_at", "action", "actor", "target_type", "target_id", "result"]
    list_filter = ["action", "result"]
    search_fields = ["action", "target_type", "target_id"]
    readonly_fields = [
        "actor", "action", "target_type", "target_id", "result",
        "metadata", "created_at", "updated_at",
    ]

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
