# Database Setup (PostgreSQL)

The application expects PostgreSQL. Tests use in-memory SQLite via
config.settings.test and never touch a real database.

## Option A — Docker Compose (database only)
1. Copy `.env.example` to `.env` and replace the placeholder password.
2. Start the database:
   - PowerShell: `docker compose up -d db`
   - The service uses a persistent named volume `harraz_postgres_data`
     and a `pg_isready` health check.
3. Verify: `docker compose ps` (status should become healthy).

## Option B — Existing local PostgreSQL
Set POSTGRES_DB / POSTGRES_USER / POSTGRES_PASSWORD / POSTGRES_HOST /
POSTGRES_PORT in `.env`, or set a single DATABASE_URL.

## Initialize the application database (safe, non-destructive)
```powershell
python manage.py migrate
python manage.py createsuperuser   # email + password; becomes OWNER
python manage.py check
```
Rules: never run `migrate --fake` casually, never delete migrations,
never use flush/reset commands against a database with real data.
The initial migrations in this package (accounts 0001, audit 0001)
create the custom user and audit tables from scratch.

## Note for the original Windows project
If the original `C:\Users\CS\Harraz-Store` already ran `migrate` with
Django's default user model, STOP: do not copy these migrations over
it blindly. The custom user model must be introduced before the first
real migration, or via a planned data migration. See INTEGRATION.md.

## PostgreSQL verification (REQUIRED on the target machine)
The build environment had no PostgreSQL server, so this exact pass
is owed on the target before any production claim:
```powershell
docker compose up -d db
$env:DJANGO_SETTINGS_MODULE = "config.settings.development"
# .env must point POSTGRES_* at the compose database (host 127.0.0.1)
python manage.py migrate
python manage.py check
python -m pytest
```
Expected: migrations apply cleanly (including the governorate
seed), checks pass, and the suite passes against PostgreSQL —
any failure here is a real finding, not a formality: row-locking
and constraint behaviour differ from SQLite.
