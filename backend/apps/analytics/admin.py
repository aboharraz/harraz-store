"""StoreEvent is inspectable in Django admin, never editable there."""
from django.contrib import admin

from .models import StoreEvent


@admin.register(StoreEvent)
class StoreEventAdmin(admin.ModelAdmin):
    list_display = ("event_type", "product", "category_slug",
                    "search_term", "results_count", "created_at")
    list_filter = ("event_type",)
    search_fields = ("search_term", "category_slug", "path")
    readonly_fields = [field.name for field in StoreEvent._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
