# HARRAZ STORE — Backend (Complete, Phases 01–11)

Django 5.2 LTS + DRF + PostgreSQL modular monolith, API-first.
**Backend complete — ready for frontend integration.** No frontend
is included or implied.

Start here:
- docs/API_INTEGRATION_GUIDE.md — how the frontend consumes the API
- docs/API_DOCUMENTATION.md + docs/openapi.yaml — the contract
- docs/PHASE_COMPLETION_REPORT.md — what was built and verified
- docs/KNOWN_LIMITATIONS.md — what is NOT done / NOT claimed
- docs/DEPLOYMENT_GUIDE.md, docs/DATABASE_SETUP.md — running it

Quick start (development):
```powershell
py -3.12 -m venv .venv; .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
docker compose up -d db
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
# API docs: http://127.0.0.1:8000/api/docs/
```
