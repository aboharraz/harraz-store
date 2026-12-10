# Security Baseline (Phase 01)

## Implemented
- Secrets only via environment (django-environ); `.env` is git-ignored;
  `.env.example` contains placeholders only.
- Production settings fail closed: boot is refused without
  DJANGO_SECRET_KEY, and with missing or wildcard ALLOWED_HOSTS.
- Production: HTTPS redirect, Secure session/CSRF cookies, HSTS
  (30 days), proxy SSL header.
- Password validation: similarity, minimum length 10, common, numeric.
- Passwords stored with Django's PBKDF2 hasher; never logged, never
  serialized (UserSerializer is read-only and excludes password,
  is_superuser, and permission internals).
- CSRF middleware on; X-Frame-Options DENY; content-type nosniff;
  same-origin referrer policy.
- DRF: IsAuthenticated by default; AnonRateThrottle 100/hour,
  UserRateThrottle 1000/day (strategy baseline; tune before launch).
- Standard error envelope: no stack traces, SQL, or internals to clients.
- Logging filter redacts password/secret/token/authorization values
  (defence-in-depth; code must not log secrets at all).
- Audit metadata sanitizer drops sensitive keys recursively.
- Audit records: no user-facing API; Django admin is read-only.
- Role rules enforced in services.assign_role / approve_wholesale and
  covered by escalation tests (see ROLE_PERMISSION_MATRIX.md).

## Still requires real deployment values (not done, not claimed)
- A real generated SECRET_KEY (>= 50 chars) in the deployment secret store.
- Real ALLOWED_HOSTS and DJANGO_CSRF_TRUSTED_ORIGINS for the domain.
- TLS termination in front of the app; raise HSTS after verification.
- Real PostgreSQL credentials, backups, and access control.
- Rate-limit tuning and monitoring/alerting.
- This project is NOT production-ready and has NOT been deployed.

## Security Correction Pass (2026-12-06) — implemented protections

Verified by the test suite (see PHASE_01_REPORT.md for exact counts):

1. **User manager hardening.** create_user() enforces CUSTOMER and
   rejects any privileged role, is_staff, is_superuser, and
   pre-approved wholesale flags. create_superuser() enforces OWNER
   and rejects contradictory role/flag arguments instead of using
   setdefault semantics.
2. **Django admin enforcement.** UserAdmin.save_model() re-checks the
   acting admin's CURRENT database role and applies the service-layer
   rules to role, is_staff, is_superuser, and wholesale changes:
   no self-modification, OWNER grant requires OWNER, is_staff /
   is_superuser changes require OWNER. Readonly fields are only a
   usability layer; save_model() is the enforcement.
3. **Audit integrity — application level.** Existing AuditLog rows
   cannot be updated or deleted through the model instance, the
   queryset (update/delete), or the admin (read-only, no add/change/
   delete permissions).
4. **Audit sanitization.** Recursive over dicts and lists/tuples at
   any depth; sensitive-key detection covers case/dash/camelCase
   variants of password, secret, token, credential, API key,
   authorization, cookie, session, private key, OTP and more.
5. **Role service hardening.** assign_role() and approve_wholesale()
   re-fetch and row-lock actor and target inside transaction.atomic()
   and authorize on the actor's CURRENT database role; stale
   in-memory instances and deactivated actors are rejected.
6. **Test quality.** Broad `pytest.raises(Exception)` assertions were
   replaced with the exact expected exceptions (ValueError,
   PermissionDenied, ValidationError); every protection above has a
   negative test that attempts the bypass.

## Explicit limitations (NOT implemented, NOT claimed)
- **Database-level audit immutability is NOT implemented.** The
  protections above are application-level. Anyone with direct
  database access (DBA, raw SQL, compromised DB credentials) can
  still modify audit rows. Deployment-phase options: revoke
  UPDATE/DELETE grants for the application DB user, add database
  rules/triggers, or ship logs to an external append-only store.
- Admin enforcement is application-level for the same reason:
  direct database writes bypass it.
- select_for_update() locking is real on PostgreSQL and a no-op on
  SQLite (tests); behaviour on PostgreSQL must be re-verified on the
  target machine.
- Still NOT production-ready; see the deployment-values list above.

## Final Security Patch (2026-12-06) — implemented

1. **is_active is a sensitive field** in UserAdmin enforcement, with
   the exact matrix documented in the UserAdmin module docstring and
   docs/ROLE_PERMISSION_MATRIX.md: an ADMINISTRATOR cannot activate
   or deactivate an OWNER or another ADMINISTRATOR, and nobody can
   change their own protected status. Enforcement is in save_model().
2. **Deletion protection.** delete_model() and delete_queryset()
   enforce: administrators may delete only non-privileged targets
   (never an OWNER, never another ADMINISTRATOR, never themselves);
   bulk deletion validates EVERY target first and deletes nothing
   when any target is protected. has_delete_permission() returns
   False for non-privileged actors. The delete button's visibility
   is not part of the protection.
3. **Wholesale consistency.** assign_role() now REFUSES the
   WHOLESALE_CUSTOMER role for every actor, including the owner.
   approve_wholesale() is the only operation that sets the role, and
   it always sets is_wholesale_approved=True with it; leaving the
   wholesale role clears the flag. The admin path applies the same
   rule (wholesale role without the flag in the same authorized
   action is rejected).
4. **Groups / user_permissions.** Only an OWNER may change group
   membership or direct user permissions (enforced in
   UserAdmin.save_related(), before save_m2m runs). Relationship:
   Django groups/permissions govern DJANGO admin and model access;
   HARRAZ STORE roles govern business/API authorization. Neither
   substitutes for the other, and neither grants the other
   automatically.

All four items carry adversarial tests with exact
PermissionDenied assertions (tests/accounts/test_final_security_patch.py,
24 tests).

## Final Micro-Fix (2026-12-06) — wholesale admin bypass closed
The correction-pass rule allowed an admin to set role and flag
together. That is now rejected: Django Admin can NEVER establish
(WHOLESALE_CUSTOMER, is_wholesale_approved=True) — not via the role,
not via the flag, not via both in one request, and any inconsistent
final combination is rejected. approve_wholesale() is the only
establishing operation. A consistent admin exit from wholesale
(role changed away AND flag cleared together) remains possible, as
does leaving wholesale through assign_role(). Adversarial tests:
tests/accounts/test_wholesale_admin_bypass.py (owner and
administrator variants, exact PermissionDenied assertions).

## Backend completion (Phases 02–11) — security posture
- Every new endpoint was classified before implementation:
  public reads (catalog, geography), authenticated own-data
  (profile, addresses, cart, orders — querysets scoped to the
  caller, which is the IDOR protection and is tested),
  staff-only (inventory, shipments), owner/administrator
  (user administration, refunds processing, shipping rates),
  owner-only (analytics).
- Checkout is the trust boundary: server-side pricing only,
  atomic stock reservation, idempotency key per user, shipping
  fee only from configured rates. Client totals are not part of
  the request schema at all.
- Payments: attempts confirm only via staff-recorded COD
  collection after delivery or HMAC-verified webhooks; webhook
  replays are idempotent; refunds are capped at confirmed paid
  amounts and processed only by owner/administrator.
- Auth endpoints are scope-throttled (login 5/min, register
  10/hour, password reset 5/hour); reset/verification responses
  do not enumerate accounts; password change invalidates other
  sessions; registration cannot mass-assign privileged fields
  (tested).
- Sensitive administrative actions (role changes, wholesale
  approvals/reviews, order transitions, COD collection, refunds)
  write audit records.
- Remaining gaps are listed in docs/KNOWN_LIMITATIONS.md
  (no CAPTCHA/lockout counter, PostgreSQL re-verification owed,
  no real provider/carrier integrations).
