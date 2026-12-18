from django.urls import path

from .admin_views import (
    AdminAuditLogView, AdminCatalogMetaView, AdminCustomerListView,
    AdminDashboardView, AdminInsightsView, AdminOrderDetailView,
    AdminOrderCompletionDecisionView, AdminOrderCompletionListView,
    AdminOrderCollectedView, AdminOrderListView,
    AdminOrderTransitionView, AdminProductExportView,
    AdminProductListView, AdminProductStatusView,
    AdminDeliveryAreaListView, AdminDeliveryAreaUpdateView,
    AdminShippingFeeListView, AdminShippingFeeUpdateView,
)
from .event_views import StoreEventIngestView
from .feedback_views import (
    AdminFeedbackListView, AdminFeedbackUpdateView, FeedbackCreateView,
)
from .views import (
    CustomerStatsView, InventorySummaryView, OperationsSummaryView,
    OverviewView, ProfitView, SalesOverTimeView, TopProductsView,
)

urlpatterns = [
    # Owner-only analytics (pre-existing).
    path("analytics/overview/", OverviewView.as_view(), name="analytics-overview"),
    path("analytics/profit/", ProfitView.as_view(), name="analytics-profit"),
    path("analytics/sales-over-time/", SalesOverTimeView.as_view(), name="analytics-sales"),
    path("analytics/top-products/", TopProductsView.as_view(), name="analytics-top-products"),
    path("analytics/inventory/", InventorySummaryView.as_view(), name="analytics-inventory"),
    path("analytics/customers/", CustomerStatsView.as_view(), name="analytics-customers"),
    path("analytics/operations/", OperationsSummaryView.as_view(), name="analytics-operations"),
    # First-party event ingest (public, throttled, strict).
    path("events/", StoreEventIngestView.as_view(), name="store-events"),
    # Customer feedback / suggestions (public, throttled, honeypot).
    path("feedback/", FeedbackCreateView.as_view(), name="feedback-create"),
    path("admin/feedback/", AdminFeedbackListView.as_view(), name="admin-feedback"),
    path("admin/feedback/<int:pk>/", AdminFeedbackUpdateView.as_view(), name="admin-feedback-update"),
    # Staff/owner admin data APIs (admin rebuild).
    path("admin/dashboard/", AdminDashboardView.as_view(), name="admin-dashboard"),
    path("admin/products/", AdminProductListView.as_view(), name="admin-products"),
    path("admin/products/export/", AdminProductExportView.as_view(), name="admin-products-export"),
    path("admin/products/<int:pk>/status/", AdminProductStatusView.as_view(), name="admin-product-status"),
    path("admin/orders/", AdminOrderListView.as_view(), name="admin-orders"),
    path("admin/orders/<int:pk>/", AdminOrderDetailView.as_view(), name="admin-order-detail"),
    path("admin/orders/<int:pk>/transition/", AdminOrderTransitionView.as_view(), name="admin-order-transition"),
    path("admin/orders/<int:pk>/collected/", AdminOrderCollectedView.as_view(), name="admin-order-collected"),
    path("admin/order-completion/", AdminOrderCompletionListView.as_view(), name="admin-order-completion"),
    path("admin/orders/<int:pk>/completion/", AdminOrderCompletionDecisionView.as_view(), name="admin-order-completion-decision"),
    path("admin/customers/", AdminCustomerListView.as_view(), name="admin-customers"),
    path("admin/catalog-meta/", AdminCatalogMetaView.as_view(), name="admin-catalog-meta"),
    path("admin/shipping-fees/", AdminShippingFeeListView.as_view(), name="admin-shipping-fees"),
    path("admin/shipping-fees/<int:governorate_id>/", AdminShippingFeeUpdateView.as_view(), name="admin-shipping-fee-update"),
    path("admin/delivery-areas/", AdminDeliveryAreaListView.as_view(), name="admin-delivery-areas"),
    path("admin/delivery-areas/<int:pk>/", AdminDeliveryAreaUpdateView.as_view(), name="admin-delivery-area-update"),
    path("admin/audit-log/", AdminAuditLogView.as_view(), name="admin-audit-log"),
    path("admin/insights/", AdminInsightsView.as_view(), name="admin-insights"),
]
