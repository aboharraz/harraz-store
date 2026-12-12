# HARRAZ STORE — Test Report (2026-12-12)

Environment: Linux VM, Python 3.12.3 / Django 5.2.20 / DRF 3.18.3 /
pytest 9.2.0 (existing venv), Node 24.22.1. SQLite test settings.
No production data, no deploy.

## Baseline (commit 821371a exact tree)
| Command | Result |
|---|---|
| `npm test` | 69/69 pass |
| `npm run typecheck` | exit 0 |
| `npm run lint` | 0 errors, 14 warnings |
| `pytest -q` (backend) | 2 failed: stale empty-category test; secret-key boot test polluted by local untracked `.env` |
| `manage.py check --settings=config.settings.test` | no issues |
| `makemigrations --check --dry-run` | no changes |

## After repairs (local commits cd72eef frontend, 524500a backend)
| Command | Result |
|---|---|
| `npm test` | **79/79 pass** (10 new guest-checkout tests) |
| `npm run typecheck` | exit 0 |
| `npm run lint` | 0 errors, 14 warnings (pre-existing) |
| `npm run build` | success; largest chunk vendor-react 218 kB (68 kB gzip), index 59 kB (18.5 kB gzip) |
| `pytest -q -p no:cacheprovider` (full backend) | exit 0, all pass (279 tests reported by repair run) |
| `pytest tests/orders/test_guest_checkout_repair.py` | 13/13 pass |
| `manage.py check` / `makemigrations --check` | clean / no changes |

## Untested areas
- PostgreSQL concurrency suite (no PG in VM; sqlite only).
- Live browser/mobile visual QA of repaired flows (needs deploy approval).
- Brevo live mail delivery + OTP end-to-end (credentials pending owner).
- Dependency vulnerability audit (offline).
- Load/performance on real Android devices; Render cold-start behaviour.
- Coverage % not measured (no coverage tooling configured); test counts:
  backend ~251 test functions, frontend 79 tests.
