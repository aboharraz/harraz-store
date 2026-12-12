# Wholesale Rules

Updated 2026-12-12 08:20 EET (Ahmed; supersedes open wholesale
registration). Wholesale is approval-based:

- Registration (`POST /auth/wholesale/register/`) requires shop/
  store name (`business_name`, اسم المتجر), owner name, email and
  phone. The account is created `wholesale_status=pending`,
  `is_wholesale_approved=False`. An existing authenticated account
  (retail or OWNER) applies instead via
  `POST /auth/wholesale/apply/` {business_name, phone} (alias
  `.../reapply/` for rejected accounts); its role is kept.
- Pending/rejected accounts see NO wholesale prices and are priced
  as retail in catalog, cart and checkout at any quantity. The
  single gate is approved status + flag
  (`wholesale_status=approved` AND `is_wholesale_approved=True`),
  regardless of role — see `User.is_wholesale` and
  `catalog.pricing.is_wholesale_user`. Staff-role catalog
  visibility is the only exception (catalog management; pricing
  applied to staff stays retail until approved).
- Approval: store-admin «Requests» —
  `GET /admin/wholesale-requests/` (staff; pending by default),
  `POST /admin/wholesale-requests/<id>/approve|reject/`
  (OWNER/ADMINISTRATOR), mirrored by the Django-admin
  «Wholesale requests» queue with approve/reject actions. Every
  decision is audit-logged (`WHOLESALE_APPROVED` /
  `WHOLESALE_REJECTED`). An OWNER may approve their own
  application; nobody else may approve themselves. Rejected
  accounts may reapply. Existing approved accounts stay approved
  (migration 0004 backfills status from the flag).
- `Profile` exposes `wholesale_status` (none|pending|approved|
  rejected) and `is_wholesale` (true only when approved).
  Wholesale login accepts applicants (pending/rejected/approved)
  so they can see their status; retail-only accounts get the
  generic invalid-credentials error.
- Pricing: wholesale unit price (variant first, else product)
  applies only when the buyer is approved wholesale AND the line
  quantity meets the product's `min_wholesale_qty` (MOQ 30 for the
  current intake; variants of one product aggregate, different
  products never combine). Decided server-side at cart/checkout.
- Legacy `WholesaleApplication` review still works and keeps the
  account-level status in sync; approval delegates to
  `apps.accounts.services.approve_wholesale()` — the only path
  that establishes approved wholesale. The Django admin user form
  cannot set approved status/flag.

## Email OTP verification

- `EMAIL_OTP_REQUIRED=false` (default): registration behaves as
  before (active account + session) — safe before SMTP exists.
- With Brevo SMTP configured (`EMAIL_HOST_USER`,
  `EMAIL_HOST_PASSWORD` = Brevo SMTP key, `DEFAULT_FROM_EMAIL` =
  verified sender; host/port/TLS default to
  smtp-relay.brevo.com:587 STARTTLS) set `EMAIL_OTP_REQUIRED=true`:
  retail and wholesale registration then create an INACTIVE
  account, email a 6-digit code (10 min, max 5 attempts, hashed
  at rest) and return `201 {verification_required, email}` with
  no session. `POST /auth/verify-email-code/` {email, code}
  activates + logs in; `POST /auth/resend-email-code/` {email}
  always returns a generic 200. Login with the correct password
  before verification returns error code `email_not_verified`.
  Wholesale accounts land in `pending` after verification.
