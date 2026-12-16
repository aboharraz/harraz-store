"""Staff/owner admin data APIs + insights (admin rebuild)."""
from decimal import Decimal

import pytest

from apps.accounts.models import Role, User
from apps.analytics.models import StoreEvent
from apps.audit.models import AuditLog
from apps.audit.services import record_audit
from apps.catalog.models import Brand, Category, Product, ProductStatus
from apps.inventory.models import StockLevel, Warehouse
from apps.orders.models import DepositStatus, Order, OrderItem, OrderStatus
from apps.payments.models import (
    AttemptStatus, PaymentAttempt, PaymentTransaction, TransactionStatus,
    TransactionType,
)
from apps.shipping.models import Governorate

pytestmark = pytest.mark.django_db


def _order(*, user=None, phone="01012345678", name="Buyer",
           governorate="Dakahlia", total="250.00", deposit="125.00",
           deposit_status=DepositStatus.PENDING,
           status=OrderStatus.PLACED, is_wholesale=False, key=None):
    total = Decimal(total)
    deposit = Decimal(deposit)
    return Order.objects.create(
        user=user, recipient_name=name, phone=phone,
        governorate_name=governorate,
        subtotal=total, shipping_fee=Decimal("0"), total=total,
        deposit_amount=deposit, remaining_amount=total - deposit,
        deposit_status=deposit_status, status=status,
        collected_amount=(total if deposit_status == DepositStatus.FULLY_PAID
                          else deposit if deposit_status == DepositStatus.VERIFIED
                          else Decimal("0")),
        is_wholesale=is_wholesale,
        idempotency_key=key or f"key-{Order.objects.count() + 1}")


def _item(order, product, *, quantity=1, unit_price="200.00"):
    unit_price = Decimal(unit_price)
    return OrderItem.objects.create(
        order=order, product=product, sku_snapshot=product.sku,
        name_snapshot=product.name, unit_price=unit_price,
        quantity=quantity, line_total=unit_price * quantity)


# ---------------------------------------------------------------------------
# Permissions
# ---------------------------------------------------------------------------

def test_admin_endpoints_permission_matrix(api_client, owner, administrator,
                                           staff, customer, product,
                                           governorate):
    order = _order()
    get_urls = [
        "/api/v1/admin/dashboard/",
        "/api/v1/admin/products/",
        "/api/v1/admin/products/export/",
        "/api/v1/admin/orders/",
        f"/api/v1/admin/orders/{order.pk}/",
        "/api/v1/admin/customers/",
        "/api/v1/admin/catalog-meta/",
        "/api/v1/admin/shipping-fees/",
        "/api/v1/admin/audit-log/",
        "/api/v1/admin/insights/",
    ]
    api_client.force_authenticate(user=None)
    for url in get_urls:
        assert api_client.get(url).status_code in (401, 403), url
    api_client.force_authenticate(customer)
    for url in get_urls:
        assert api_client.get(url).status_code == 403, url
    # Write endpoints are equally closed to customers/anonymous.
    assert api_client.patch(
        f"/api/v1/admin/products/{product.pk}/status/",
        {"status": "DRAFT"}, format="json").status_code == 403
    assert api_client.post(
        f"/api/v1/admin/orders/{order.pk}/transition/",
        {"status": "CONFIRMED"}, format="json").status_code == 403
    assert api_client.patch(
        f"/api/v1/admin/shipping-fees/{governorate.pk}/",
        {"fee": "10.00"}, format="json").status_code == 403
    for user in (staff, administrator, owner):
        api_client.force_authenticate(user)
        for url in get_urls:
            # Product export carries cost/wholesale: owner/admin only
            # (audit 2026-12-16); STAFF gets 403 there, 200 elsewhere.
            expected = (403 if user is staff
                        and url.endswith("/export/") else 200)
            assert api_client.get(url).status_code == expected, (
                user.role, url)


# ---------------------------------------------------------------------------
# Dashboard
# ---------------------------------------------------------------------------

def test_dashboard_kpis(api_client, owner, customer, make_user, product):
    pending_applicant = make_user()
    User.objects.filter(pk=pending_applicant.pk).update(
        wholesale_status="pending")
    Product.objects.create(
        name="Drafty", slug="drafty", sku="DR-1", category=product.category,
        base_price="10.00", status=ProductStatus.DRAFT)
    # Low stock on a tracked product.
    Product.objects.filter(pk=product.pk).update(track_stock=True)
    warehouse = Warehouse.objects.create(name="Main", code="MAIN")
    StockLevel.objects.create(
        product=product, warehouse=warehouse, quantity=3, reserved=1,
        low_stock_threshold=5)

    registered = _order(
        user=customer, total="250.00", deposit="125.00",
        deposit_status=DepositStatus.VERIFIED, key="dash-1")
    _order(total="100.00", deposit="50.00",
           status=OrderStatus.CONFIRMED, key="dash-2")
    _order(total="999.00", deposit="499.50",
           status=OrderStatus.CANCELLED, key="dash-3")
    attempt = PaymentAttempt.objects.create(
        order=registered, method="COD", status=AttemptStatus.CONFIRMED,
        amount=Decimal("125.00"))
    PaymentTransaction.objects.create(
        attempt=attempt, type=TransactionType.CHARGE,
        status=TransactionStatus.SUCCESS, amount=Decimal("125.00"))
    PaymentTransaction.objects.create(
        attempt=attempt, type=TransactionType.REFUND,
        status=TransactionStatus.SUCCESS, amount=Decimal("25.00"))

    api_client.force_authenticate(owner)
    data = api_client.get("/api/v1/admin/dashboard/").data
    assert data["orders"]["total"] == 3
    assert data["orders"]["today"] == 3
    assert data["orders"]["pending"] == 1
    assert data["orders"]["by_status"]["CANCELLED"] == 1
    assert data["orders"]["by_status"]["DELIVERED"] == 0
    # Gross excludes cancelled; collected = SUM(per-order
    # «المحصّل فعليًا» entries) = verified deposit 125.
    assert data["revenue"] == {
        "gross": "350.00", "collected": "125.00",
        "deposit_pending": "50.00", "deposit_collected": "125.00"}
    assert data["products"] == {
        "total": 2, "active": 1, "draft": 1, "archived": 0}
    assert data["wholesale_requests_pending"] == 1
    assert data["customers"] == {"total": 2, "new_7d": 2}
    assert data["low_stock_count"] == 1


# ---------------------------------------------------------------------------
# Products
# ---------------------------------------------------------------------------

def test_admin_products_table_filters_and_sort(api_client, staff, product):
    brand = Brand.objects.create(name="Acme", slug="acme")
    other = Product.objects.create(
        name="Charger", name_ar="شاحن", slug="charger", sku="CH-1",
        category=product.category, brand=brand, base_price="200.00",
        compare_at_price="250.00", wholesale_price="180.00",
        cost_price="150.00", min_wholesale_qty=30,
        status=ProductStatus.DRAFT)
    api_client.force_authenticate(staff)

    data = api_client.get("/api/v1/admin/products/").data
    assert data["count"] == 2
    rows = {row["sku"]: row for row in data["results"]}
    # Cost/wholesale ARE present here (staff-only endpoint).
    assert rows["CASE-001"]["cost_price"] == "100.00"
    assert rows["CASE-001"]["wholesale_price"] == "150.00"
    assert rows["CASE-001"]["retail_price"] == "200.00"
    assert rows["CASE-001"]["stock_quantity"] is None  # untracked
    assert rows["CH-1"]["discount_pct"] == 20.0
    assert rows["CH-1"]["moq"] == 30
    assert rows["CH-1"]["brand"]["slug"] == "acme"

    searched = api_client.get("/api/v1/admin/products/?q=ch-1").data
    assert [r["sku"] for r in searched["results"]] == ["CH-1"]
    by_status = api_client.get(
        "/api/v1/admin/products/?status=DRAFT").data
    assert [r["sku"] for r in by_status["results"]] == ["CH-1"]
    by_brand = api_client.get("/api/v1/admin/products/?brand=acme").data
    assert by_brand["count"] == 1
    by_category = api_client.get(
        f"/api/v1/admin/products/?category={product.category.slug}").data
    assert by_category["count"] == 2
    page = api_client.get("/api/v1/admin/products/?page_size=1").data
    assert page["count"] == 2 and len(page["results"]) == 1
    assert api_client.get(
        "/api/v1/admin/products/?ordering=password").status_code == 400
    assert api_client.get(
        "/api/v1/admin/products/?status=NOPE").status_code == 400
    assert other.pk  # silence unused


def test_admin_products_page_size_capped_at_200(api_client, staff, category):
    Product.objects.bulk_create([
        Product(name=f"P{i}", slug=f"p-{i}", sku=f"P-{i}",
                category=category, base_price="10.00",
                status=ProductStatus.ACTIVE)
        for i in range(205)])
    api_client.force_authenticate(staff)
    data = api_client.get("/api/v1/admin/products/?page_size=500").data
    assert data["count"] == 205
    assert len(data["results"]) == 200


def test_admin_products_export_csv(api_client, owner, product):
    Product.objects.create(
        name="Drafty", slug="drafty", sku="DR-1", category=product.category,
        base_price="10.00", status=ProductStatus.DRAFT)
    api_client.force_authenticate(owner)
    response = api_client.get("/api/v1/admin/products/export/?status=DRAFT")
    assert response.status_code == 200
    assert response["Content-Type"].startswith("text/csv")
    body = response.content
    assert body.startswith(b"\xef\xbb\xbf")  # utf-8-sig BOM
    text = body.decode("utf-8-sig")
    assert "sku" in text.splitlines()[0]
    assert "DR-1" in text
    assert "CASE-001" not in text


def test_admin_product_status_toggle_audited(api_client, staff, product):
    api_client.force_authenticate(staff)
    url = f"/api/v1/admin/products/{product.pk}/status/"
    response = api_client.patch(url, {"status": "DRAFT"}, format="json")
    assert response.status_code == 200
    assert response.data["status"] == "DRAFT"
    product.refresh_from_db()
    assert product.status == ProductStatus.DRAFT
    entry = AuditLog.objects.get(action="ADMIN_PRODUCT_STATUS_CHANGED")
    assert entry.actor_id == staff.pk
    assert entry.metadata["from"] == "ACTIVE"
    assert entry.metadata["to"] == "DRAFT"
    assert api_client.patch(
        url, {"status": "ARCHIVED"}, format="json").status_code == 400
    assert api_client.patch(
        url, {"status": "ACTIVE", "cost_price": "1"},
        format="json").status_code == 400


# ---------------------------------------------------------------------------
# Orders
# ---------------------------------------------------------------------------

def test_admin_orders_list_detail_and_filters(api_client, staff, customer,
                                              product):
    registered = _order(user=customer, key="ord-1")
    _item(registered, product, quantity=2)
    guest = _order(name="Guest Buyer", phone="01112345678",
                   status=OrderStatus.CONFIRMED, is_wholesale=True,
                   key="ord-2")
    _item(guest, product, quantity=1)
    api_client.force_authenticate(staff)

    data = api_client.get("/api/v1/admin/orders/").data
    assert data["count"] == 2
    rows = {row["number"]: row for row in data["results"]}
    reg = rows[registered.number]
    assert reg["is_guest"] is False
    assert reg["customer_email"] == customer.email
    assert reg["items_count"] == 1
    assert reg["items_quantity"] == 2
    assert reg["items_summary"][0]["sku"] == product.sku
    assert reg["whatsapp_phone"] == "201012345678"
    guest_row = rows[guest.number]
    assert guest_row["is_guest"] is True
    assert guest_row["customer_email"] is None
    assert guest_row["customer_name"] == "Guest Buyer"

    wholesale = api_client.get("/api/v1/admin/orders/?wholesale=true").data
    assert [r["number"] for r in wholesale["results"]] == [guest.number]
    by_status = api_client.get("/api/v1/admin/orders/?status=PLACED").data
    assert [r["number"] for r in by_status["results"]] == [registered.number]
    searched = api_client.get(
        f"/api/v1/admin/orders/?q={customer.email}").data
    assert searched["count"] == 1
    assert api_client.get(
        "/api/v1/admin/orders/?status=NOPE").status_code == 400

    detail = api_client.get(f"/api/v1/admin/orders/{registered.pk}/").data
    assert detail["items"][0]["product_id"] == product.pk
    assert detail["deposit_amount"] == "125.00"
    assert detail["remaining_amount"] == "125.00"


def test_admin_order_transition_validates_and_audits(api_client, staff,
                                                     product):
    order = _order(key="trans-1")
    _item(order, product)
    api_client.force_authenticate(staff)
    url = f"/api/v1/admin/orders/{order.pk}/transition/"
    # PLACED -> DELIVERED is not an allowed transition.
    assert api_client.post(
        url, {"status": "DELIVERED"}, format="json").status_code == 400
    assert api_client.post(
        url, {"status": "NOPE"}, format="json").status_code == 400
    response = api_client.post(
        url, {"status": "CONFIRMED"}, format="json")
    assert response.status_code == 200
    assert response.data["status"] == "CONFIRMED"
    order.refresh_from_db()
    assert order.status == OrderStatus.CONFIRMED
    assert AuditLog.objects.filter(
        action="ORDER_TRANSITION", target_id=str(order.pk)).exists()


# ---------------------------------------------------------------------------
# Customers / catalog meta / shipping / audit
# ---------------------------------------------------------------------------

def test_admin_customers_aggregates(api_client, staff, customer, product):
    first = _order(user=customer, total="250.00", key="cust-1")
    _item(first, product)
    _order(user=customer, total="999.00", status=OrderStatus.CANCELLED,
           key="cust-2")
    _order(name="Guest Only", key="cust-3")  # not attributed to anyone
    api_client.force_authenticate(staff)

    data = api_client.get(
        f"/api/v1/admin/customers/?q={customer.email}").data
    assert data["count"] == 1
    row = data["results"][0]
    assert row["orders_count"] == 2
    assert row["total_spent"] == "250.00"  # cancelled excluded
    assert row["last_order_at"] is not None
    assert row["role"] == Role.CUSTOMER
    by_role = api_client.get("/api/v1/admin/customers/?role=STAFF").data
    assert all(r["role"] == "STAFF" for r in by_role["results"])
    assert api_client.get(
        "/api/v1/admin/customers/?role=NOPE").status_code == 400
    assert api_client.get(
        "/api/v1/admin/customers/?wholesale_status=nope").status_code == 400


def test_admin_catalog_meta_counts(api_client, staff, product):
    brand = Brand.objects.create(name="Acme", slug="acme")
    Product.objects.create(
        name="Drafty", slug="drafty", sku="DR-1", category=product.category,
        brand=brand, base_price="10.00", status=ProductStatus.DRAFT)
    api_client.force_authenticate(staff)
    data = api_client.get("/api/v1/admin/catalog-meta/").data
    category_row = next(
        c for c in data["categories"] if c["slug"] == product.category.slug)
    assert category_row["products_total"] == 2
    assert category_row["products_active"] == 1
    assert category_row["products_draft"] == 1
    brand_row = next(b for b in data["brands"] if b["slug"] == "acme")
    assert brand_row["products_draft"] == 1


def test_admin_shipping_fees_editor(api_client, owner):
    staff = owner  # writes are owner/admin only (finding 8)
    governorate = Governorate.objects.create(name="Test Governorate A")
    api_client.force_authenticate(staff)

    listing = api_client.get("/api/v1/admin/shipping-fees/").data["results"]
    row = next(r for r in listing if r["governorate_id"] == governorate.pk)
    # No fee configured: null, never an invented value.
    assert row["fee"] is None and row["has_rate"] is False

    url = f"/api/v1/admin/shipping-fees/{governorate.pk}/"
    assert api_client.patch(
        url, {"estimated_days_min": 2}, format="json").status_code == 400
    created = api_client.patch(
        url, {"fee": "65.50", "estimated_days_min": 2,
              "estimated_days_max": 4}, format="json")
    assert created.status_code == 201
    assert created.data["fee"] == "65.50"
    updated = api_client.patch(url, {"fee": "70.00"}, format="json")
    assert updated.status_code == 200
    assert updated.data["fee"] == "70.00"
    assert AuditLog.objects.filter(
        action="ADMIN_SHIPPING_FEE_UPDATED").count() == 2
    assert api_client.patch(
        url, {"fee": "-5"}, format="json").status_code == 400
    assert api_client.patch(
        url, {"fee": "10.999"}, format="json").status_code == 400
    assert api_client.patch(
        url, {"fee": "10.00", "surprise": 1},
        format="json").status_code == 400
    assert api_client.patch(
        url, {"estimated_days_min": 9, "estimated_days_max": 1},
        format="json").status_code == 400


def test_admin_audit_log(api_client, staff):
    record_audit(actor=staff, action="ADMIN_TEST_ACTION",
                 target_type="Product", target_id=7,
                 metadata={"sku": "X-1"})
    record_audit(action="SYSTEM_ACTION")
    api_client.force_authenticate(staff)
    data = api_client.get("/api/v1/admin/audit-log/").data
    assert data["count"] == 2
    filtered = api_client.get(
        "/api/v1/admin/audit-log/?action=ADMIN_TEST_ACTION").data
    assert filtered["count"] == 1
    row = filtered["results"][0]
    assert row["actor"]["email"] == staff.email
    assert row["metadata"] == {"sku": "X-1"}


# ---------------------------------------------------------------------------
# Insights
# ---------------------------------------------------------------------------

def test_insights_empty_is_honest(api_client, staff):
    api_client.force_authenticate(staff)
    data = api_client.get("/api/v1/admin/insights/").data
    assert data["tracking_since"] is None
    assert data["has_tracking_data"] is False
    assert data["top_ordered_products"] == []
    assert data["top_searches"] == []
    assert data["repeat_customers"] == []
    assert data["funnel"]["page_views"] == 0
    assert data["funnel"]["orders"] == 0
    assert data["funnel"]["product_view_rate_pct"] is None
    assert len(data["price_band_demand"]) == 5
    assert all(b["items_quantity"] == 0 for b in data["price_band_demand"])
    assert api_client.get(
        "/api/v1/admin/insights/?days=0").status_code == 400
    assert api_client.get(
        "/api/v1/admin/insights/?days=abc").status_code == 400


def test_insights_seeded_correctness(api_client, staff, customer, product):
    chargers = Category.objects.create(name="Chargers", slug="chargers")
    cheap = Product.objects.create(
        name="Cable", slug="cable", sku="CB-1", category=chargers,
        base_price="50.00", status=ProductStatus.ACTIVE)

    first = _order(user=customer, phone="01012345678", key="ins-1")
    _item(first, product, quantity=2, unit_price="200.00")
    _item(first, cheap, quantity=1, unit_price="50.00")
    wholesale = _order(name="Shop", phone="01112345678",
                       is_wholesale=True, key="ins-2")
    _item(wholesale, product, quantity=1, unit_price="200.00")
    repeat_guest = _order(name="Buyer Again", phone="01012345678",
                          governorate="Cairo", key="ins-3")
    _item(repeat_guest, cheap, quantity=3, unit_price="50.00")
    cancelled = _order(status=OrderStatus.CANCELLED, key="ins-4")
    _item(cancelled, product, quantity=99, unit_price="200.00")

    def event(event_type, **kwargs):
        kwargs.setdefault("session_key_hash", "a" * 64)
        return StoreEvent.objects.create(event_type=event_type, **kwargs)

    for _ in range(3):
        event("page_view", path="/")
    event("product_view", product=product)
    event("product_view", product=product)
    event("product_view", product=cheap)
    event("add_to_cart", product=product)
    event("checkout_start", path="/checkout/")
    event("search", search_term="case", results_count=5)
    event("search", search_term="case", results_count=5)
    event("search", search_term="xyz-none", results_count=0)

    api_client.force_authenticate(staff)
    data = api_client.get("/api/v1/admin/insights/").data

    assert data["has_tracking_data"] is True
    assert data["tracking_since"] is not None
    by_sku = {r["sku"]: r for r in data["top_ordered_products"]}
    assert by_sku["CASE-001"]["quantity"] == 3  # cancelled 99 excluded
    assert by_sku["CASE-001"]["revenue"] == "600.00"
    assert by_sku["CB-1"]["quantity"] == 4
    by_category = {r["slug"]: r for r in data["top_ordered_categories"]}
    assert by_category["cases"]["quantity"] == 3
    assert by_category["chargers"]["quantity"] == 4

    govs = {r["governorate"]: r for r in data["governorate_distribution"]}
    assert govs["Dakahlia"]["orders"] == 2
    assert govs["Cairo"]["orders"] == 1

    # Registered order + guest order sharing a phone = one repeat buyer.
    assert data["repeat_customers_count"] == 1
    assert data["repeat_customers"][0]["orders_count"] == 2
    assert data["repeat_customers"][0]["email"] == customer.email

    assert data["wholesale_vs_retail"]["wholesale"]["orders"] == 1
    assert data["wholesale_vs_retail"]["retail"]["orders"] == 2

    bands = {b["label"]: b for b in data["price_band_demand"]}
    assert bands["0–99.99"]["items_quantity"] == 4
    assert bands["100–249.99"]["items_quantity"] == 3
    assert bands["1000+"]["items_quantity"] == 0

    funnel = data["funnel"]
    assert funnel["page_views"] == 3
    assert funnel["product_views"] == 3
    assert funnel["add_to_cart"] == 1
    assert funnel["checkout_start"] == 1
    assert funnel["orders"] == 3
    assert funnel["product_view_rate_pct"] == 100.0

    assert data["top_viewed_products"][0]["sku"] == "CASE-001"
    assert data["top_viewed_products"][0]["views"] == 2
    assert data["top_cart_add_products"][0]["adds"] == 1
    assert data["top_searches"][0]["search_term"] == "case"
    assert data["top_searches"][0]["searches"] == 2
    assert data["top_searches"][0]["avg_results_count"] == 5.0
    assert data["zero_result_searches"] == [
        {"search_term": "xyz-none", "searches": 1}]


# ---------------------------------------------------------------------------
# Public JSON must stay clean
# ---------------------------------------------------------------------------

def test_public_product_json_has_no_cost_or_wholesale(api_client, customer,
                                                      product):
    for user in (None, customer):
        api_client.force_authenticate(user=user)
        listing = api_client.get("/api/v1/catalog/products/").data
        row = listing["results"][0]
        assert "cost_price" not in row
        assert "wholesale_price" not in row
        detail = api_client.get(
            f"/api/v1/catalog/products/{product.pk}/").data
        assert "cost_price" not in detail
        assert "wholesale_price" not in detail
