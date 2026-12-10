# Deployment Guide

## What "ready" means here
The codebase is deployment-PREPARED (Dockerfile, production
settings that fail closed, gunicorn). It has NOT been deployed or
verified against a production-equivalent environment by the build
environment — see KNOWN_LIMITATIONS.md. Do not claim production
readiness until the checklist below is executed on the target.

## Target checklist
1. Provision PostgreSQL 16+; create the database and a least-
   privilege application user (separate admin credentials for
   migrations if your policy requires it).
2. Set environment: DJANGO_SETTINGS_MODULE=config.settings.production,
   DJANGO_SECRET_KEY (≥50 random chars), DJANGO_ALLOWED_HOSTS
   (explicit hosts, no wildcard), DJANGO_CSRF_TRUSTED_ORIGINS,
   POSTGRES_* or DATABASE_URL, EMAIL_BACKEND (real SMTP) +
   DEFAULT_FROM_EMAIL, MOCK_WEBHOOK_SECRET only in test/staging.
3. Build & run the image (Dockerfile) behind a TLS-terminating
   reverse proxy. `python manage.py migrate`,
   `python manage.py collectstatic`, `python manage.py check --deploy`
   must pass with zero warnings (a real SECRET_KEY clears W009).
4. Create the owner: `python manage.py createsuperuser`.
5. Configure business data: shipping rates per governorate,
   catalog, stock, warehouses.
6. Verify on the target: full test suite against PostgreSQL
   (commands in DATABASE_SETUP.md), webhook signature flow in
   staging, email delivery for reset/verification.
7. Backups: enable automated PostgreSQL backups before launch
   (BACKUP_AND_RECOVERY.md) and test one restore.

## Local full-stack (development only)
```powershell
docker compose --profile app up -d   # db + app on development settings
python manage.py migrate             # or rely on the app service command
```
The compose app service uses DEVELOPMENT settings and a local-only
secret; it is not a production topology.
