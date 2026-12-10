from django.urls import path

from .views import (
    CustomerStatsView, InventorySummaryView, OperationsSummaryView,
    OverviewView, ProfitView, SalesOverTimeView, TopProductsView,
)

urlpatterns = [
    path("analytics/overview/", OverviewView.as_view(), name="analytics-overview"),
    path("analytics/profit/", ProfitView.as_view(), name="analytics-profit"),
    path("analytics/sales-over-time/", SalesOverTimeView.as_view(), name="analytics-sales"),
    path("analytics/top-products/", TopProductsView.as_view(), name="analytics-top-products"),
    path("analytics/inventory/", InventorySummaryView.as_view(), name="analytics-inventory"),
    path("analytics/customers/", CustomerStatsView.as_view(), name="analytics-customers"),
    path("analytics/operations/", OperationsSummaryView.as_view(), name="analytics-operations"),
]
