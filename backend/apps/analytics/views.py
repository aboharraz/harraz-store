from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsOwner

from . import selectors


class _OwnerAnalyticsView(APIView):
    permission_classes = [IsOwner]
    selector = None

    def get(self, request):
        return Response(self.selector(request))


class OverviewView(_OwnerAnalyticsView):
    selector = staticmethod(selectors.overview)


class ProfitView(_OwnerAnalyticsView):
    selector = staticmethod(selectors.profit)


class SalesOverTimeView(_OwnerAnalyticsView):
    selector = staticmethod(selectors.sales_over_time)


class TopProductsView(_OwnerAnalyticsView):
    selector = staticmethod(selectors.top_products)


class InventorySummaryView(_OwnerAnalyticsView):
    selector = staticmethod(selectors.inventory_summary)


class CustomerStatsView(_OwnerAnalyticsView):
    selector = staticmethod(selectors.customer_stats)


class OperationsSummaryView(_OwnerAnalyticsView):
    selector = staticmethod(selectors.operations_summary)
