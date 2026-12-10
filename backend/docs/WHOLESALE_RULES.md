# Wholesale Rules

- Wholesale status = role WHOLESALE_CUSTOMER **and**
  is_wholesale_approved=True, established ONLY by
  `apps.accounts.services.approve_wholesale()` (see Phase 01/03
  security docs). The Django admin cannot establish it; generic
  role assignment refuses it; the wholesale application review
  delegates to it.
- Flow: customer submits a WholesaleApplication → OWNER/ADMINISTRATOR
  reviews it (`/customers/wholesale-applications/{id}/review/`) →
  approval calls approve_wholesale; rejection changes nothing about
  the account. Reviews are audit-logged; double review is rejected.
- Pricing: wholesale unit price (variant first, else product)
  applies only when the buyer is approved wholesale AND the line
  quantity meets the product's `min_wholesale_qty`. Otherwise the
  retail price applies — decided server-side per line at cart and
  checkout time.
- Orders record `is_wholesale=True` when any line priced wholesale;
  analytics split retail vs wholesale on this flag.
- Eligibility is re-evaluated from the CURRENT database role/flag
  at pricing time; revoking approval (role change clears the flag)
  immediately returns the account to retail pricing.
