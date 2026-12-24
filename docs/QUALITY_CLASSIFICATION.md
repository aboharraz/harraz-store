# Quality classification (Ahmed, 2026-12-24; customer wording corrected 22:24)

Customer-facing labels are exactly two quality levels:

- **HIGH — جودة عالية / High Quality**
- **MID — جودة متوسطة / Mid Quality**

Shown inside the product page only (قسم «تصنيف الجودة والضمان»),
in the shop quality filter, and explained on `/quality` — never on
catalogue cards or beside the price. No price-segment or
purchase-price language reaches the customer.

## How the class is computed (internal)

Server-side only, from the product's supplier purchase cost
(`cost_price`) against its category's configured range
(`CategoryPriceRange`, editable by the owner at
`/store-ops/price-ranges`):

- cost inside `[mid_min, mid_max]` → MID
- cost above `mid_max` → HIGH (screen protectors: cost ≥ 30 HIGH,
  below MID, never BELOW_RANGE)
- cost below `mid_min` → BELOW_RANGE (admin + shop filter only;
  never rendered on the product page as a third quality tier)
- cost missing/zero/invalid, or category unconfigured →
  UNCLASSIFIED (never guessed; no classification line shown)

`cost_price` and `supplier_name` are internal and never sent by
the public API. Every segment move is logged in
`ClassificationChange`. Bulk classification is owner-only and
preview-first (`/catalog/classification-bulk/preview|apply/`).

## Ranges

Defaults live in `backend/apps/catalog/classification.py`
(`DEFAULT_RANGES`, mirrored in `src/domain/quality/quality.ts`):
the original 15 categories (migration 0008) plus the 21
completion categories (migration 0009, owner brief 2026-12-24
22:20 — speakers, holders-tripods, headphones,
photography-lighting, watch-straps, otg-adapters, card-readers,
batteries, phone-cooling, audio-adapters-cables,
straps-phone-accessories, selfie-sticks, watch-accessories,
selfie-lights, portable-fans, led-lights, phone-accessories,
adapters-accessories, gaming-accessories, charging-accessories,
neck-fans). Note `audio-adapters-cables` (محولات ووصلة صوت,
15–60) is a different category from `audio-cables` (كابلات صوت,
15–50); both keep independent ranges.

Live before migration 0009: 604 published — HIGH 175, MID 273,
BELOW_RANGE 6, UNCLASSIFIED 150 (the 21 categories above).
