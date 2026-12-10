from django.contrib import admin

from .models import StockLevel, StockMovement, Warehouse

admin.site.register(Warehouse)
admin.site.register(StockLevel)


@admin.register(StockMovement)
class StockMovementAdmin(admin.ModelAdmin):
    list_display = ["created_at", "stock_level", "type", "quantity_delta", "reserved_delta", "reference"]
    readonly_fields = [f.name for f in StockMovement._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False
