# Integration Instructions (Windows / PowerShell)

This package was generated greenfield because no project ZIP existed.
Integrate it into a REVIEW directory first — never over your only copy.

## 1. Extract to a separate review directory
```powershell
mkdir C:\Users\CS\Harraz-Store-Review
Expand-Archive .\Harraz-Store-Phase01.zip -DestinationPath C:\Users\CS\Harraz-Store-Review
cd C:\Users\CS\Harraz-Store-Review\Harraz-Store
```

## 2. Review before touching the original
```powershell
# Compare the trees (file names only) against the original scaffold:
Compare-Object (Get-ChildItem -Recurse -File C:\Users\CS\Harraz-Store | ForEach-Object { $_.FullName.Replace('C:\Users\CS\Harraz-Store','') }) (Get-ChildItem -Recurse -File . | ForEach-Object { $_.FullName.Replace((Get-Location).Path,'') })
```
Key structural change to expect: the original single file
`config\settings.py` is replaced by a `config\settings\` package
(base / development / production / test). That is the only original
file whose form changes; manage.py, config\urls.py, asgi.py, wsgi.py
keep their standard roles.

## 3. Try it in the review directory first
```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env   # then edit values
docker compose up -d db       # or point .env at your local PostgreSQL
python manage.py migrate
python manage.py createsuperuser
python manage.py check
python -m pytest
python manage.py runserver
# Health check: http://127.0.0.1:8000/api/v1/health/
```

## 4. Integrate into the original only after the review passes
Back up the original directory first, then copy the reviewed files in.
CRITICAL: if the original project already ran `migrate` with Django's
default user model against a database you care about, STOP and plan
the custom-user migration separately — do not overwrite and migrate
blindly. If it only ever ran against a throwaway dev database, the
safe path is a fresh database for the new user model.

## 5. Settings module
Development is the default (manage.py). For production set:
```powershell
$env:DJANGO_SETTINGS_MODULE = "config.settings.production"
```
