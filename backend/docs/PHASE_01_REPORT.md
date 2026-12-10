# Phase 01 Report — Foundation, Architecture & Security Baseline

Generated greenfield (no existing project ZIP existed). The original
Windows scaffold was `django-admin startproject config .`; this package
preserves that layout logically (config package at project root,
manage.py at root) and extends it as specified.

## Audit of the starting point (as reported by the owner)
- Fresh Django 5.2 project, requirements.txt, Python 3.12 venv.
- No application code, no custom user, no applied business database.
- Therefore the custom user model is introduced BEFORE the first
  migration — the safe path. No migrations were deleted or reset.

## Verification actually executed in the build environment
- `manage.py check` — no issues.
- `manage.py makemigrations --check --dry-run` — no changes detected
  (migrations consistent with models).
- `pytest` — 32 passed, 0 failed (accounts, security, core suites).
- Fresh-database smoke test on a throwaway SQLite file: all migrations
  applied, `createsuperuser --noinput` created an OWNER user.
- `manage.py check --deploy` with production settings and a short
  throwaway key: exactly 1 expected warning (W009, the throwaway key
  itself is short) — with a real generated key this warning disappears.
- Secret scan over the package: no hardcoded credentials outside the
  documented development/test placeholder keys.
- PostgreSQL itself was NOT run in the build environment (no Docker /
  no server available there). PostgreSQL configuration is verified by
  test (engine resolves to django.db.backends.postgresql) and must be
  re-verified on the target machine — see DATABASE_SETUP.md.

## Bug found and fixed during verification
DATABASE_URL handling initially forced the PostgreSQL engine even for
non-PostgreSQL URLs; fixed to respect the URL scheme. The full suite
and the fresh-migration smoke test were re-run after the fix (32 passed).

## Known limitations
- No authentication endpoints yet (Phase 02), no admin workflows
  beyond Django admin (Phase 03), no catalog/inventory/orders/payments.
- Throttle rates are baseline values, not load-tested.
- Audit logging is a foundation service; call sites arrive with the
  features that perform auditable actions.
- Not production-ready; not deployed anywhere.

## Next phase recommendation
Phase 02 — Authentication and account lifecycle, exactly as roadmapped.
Do not start it without explicit approval.

## Security Correction Pass (2026-12-06)
An independent review identified weaknesses in the first delivery;
all were confirmed in the code and corrected without scope changes,
without removing features, and WITHOUT modifying existing migrations
(`makemigrations --check` reports no changes; the corrections are
code-level only):

- Manager privilege escalation via create_user(role=...) — fixed,
  with parametrized negative tests for OWNER / ADMINISTRATOR /
  STAFF / WHOLESALE_CUSTOMER, is_staff, is_superuser, wholesale
  pre-approval, and contradictory create_superuser() arguments.
- Django admin authorization bypass — fixed in
  UserAdmin.save_model() with fresh-role revalidation; 9 admin tests
  attempt unauthorized changes (including administrator
  self-promotion to OWNER) and verify the database is unchanged.
- Audit log was described as append-only without enforcement —
  corrected twice: enforcement now exists at the application level
  (model save/delete, queryset update/delete, read-only admin), and
  the documentation no longer claims more than that. Database-level
  immutability is an explicit, documented limitation.
- Audit sanitizer missed dicts inside lists and key variants —
  rewritten recursively with expanded detection; adversarial tests
  cover nested arrays, tuples, and mixed-case keys.
- Role services trusted the caller's in-memory actor — they now
  re-fetch and lock actor/target rows atomically; stale-actor and
  deactivated-actor tests prove rejection.
- Broad exception assertions in tests replaced with exact types.

Correction-pass verification (build environment):
- Full suite after the correction pass: 70 passed, 0 failed
  (the initial Phase 01 suite was 32 tests; the correction pass
  added 38 tests across the manager, admin, stale-actor,
  audit-integrity and sanitization suites).
- `manage.py check` — no issues.
- `manage.py makemigrations --check --dry-run` — no changes detected
  (original migrations preserved byte-for-byte).
- PostgreSQL row-locking behaviour remains to be re-verified on the
  target machine (no PostgreSQL server in the build environment).

## Final Security Patch (2026-12-06)
Scope-limited patch on the corrected Phase 01; no rebuild, no scope
change, migrations untouched (verified byte-for-byte against the
original delivery: accounts 0001 sha256 2266b49e…, audit 0001
64d3b291… — identical).

- is_active added to UserAdmin sensitive-field enforcement with an
  exact owner/administrator permission definition (see the UserAdmin
  docstring and ROLE_PERMISSION_MATRIX.md).
- delete_model / delete_queryset / has_delete_permission hardened:
  administrators cannot delete owners, other administrators, or
  themselves; bulk deletion is all-or-nothing validated.
- assign_role() refuses WHOLESALE_CUSTOMER for all actors;
  approve_wholesale() is the single consistent path (role + flag).
- Groups / user_permissions assignment restricted to OWNER in
  save_related(); the Django-permissions vs business-role
  relationship is documented in SECURITY_BASELINE.md and the matrix.
- 24 new adversarial tests (exact PermissionDenied assertions).

Verification: full suite 94 passed, 0 failed; manage.py check
clean; makemigrations --check reports no changes. PostgreSQL was
NOT run in the build environment (tests ran on the isolated SQLite
test settings, as before) — no PostgreSQL pass is claimed.
