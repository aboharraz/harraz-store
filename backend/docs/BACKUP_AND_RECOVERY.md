# Backup and Recovery

Scope: PostgreSQL database + uploaded media files. The application
itself is stateless and reproducible from the delivered archive.

## Database
- Logical backup: `pg_dump -Fc -f harraz-$(date +%F).dump $DATABASE_URL`
  (run from a host with PostgreSQL client tools; in Docker:
  `docker compose exec db pg_dump -U harraz -Fc harraz_store > backup.dump`).
- Schedule: daily minimum, retained 30 days, stored OFF the
  application host, encrypted at rest.
- Restore (into a NEW database first, never over production
  blindly): `pg_restore -d $NEW_DATABASE_URL backup.dump`, run
  `python manage.py check`, verify row counts, then cut over.
- Test a restore at least once before launch and after any major
  migration; an untested backup is a hope, not a backup.

## Media
Product images live under MEDIA_ROOT (`media/` volume
`harraz_media` in compose). Back it up with the same cadence
(file-level copy/rsync to off-host storage).

## Code & configuration
The delivered ZIP + this docs set is the code baseline; secrets
live only in the deployment environment (never in backups of the
codebase, never in Git).
