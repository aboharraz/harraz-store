# HARRAZ STORE

HARRAZ STORE is an Egypt-focused e-commerce platform for mobile
accessories, serving retail customers and approved wholesale traders.
The storefront is Arabic-first with full English support, RTL/LTR
layouts, and a mobile-first progressive web app experience.

Live storefront: https://harraz-store.vercel.app

## What the platform includes

- Bilingual catalogue with categories, brands, search, product pages,
  wishlist, comparison, cart, and checkout.
- Guest ordering with server-calculated prices, shipping, totals, and
  deposit amounts.
- Availability confirmation before a customer is asked to pay a deposit.
- WhatsApp order handoff after the order has been saved.
- Customer accounts, registration, and sign-in.
- Approval-only wholesale access with a minimum quantity of 30 units
  per product. Wholesale and cost prices are never sent to anonymous,
  retail, or pending accounts.
- Dakahlia delivery areas with server-calculated shipping. Shipping is
  shared 40% by the store and 60% by the customer, and dispatch takes
  place on Wednesday or Thursday each week.
- Published returns policy, two-year manufacturing-defect warranty,
  and product quality classification shown inside the product page.
- Administration for products, orders, customers, wholesale requests,
  shipping areas, activity, and sales analytics.

## Technology

- Frontend: React, Vite, TypeScript/JavaScript, CSS, Lucide icons,
  Alexandria and Inter Tight fonts.
- Backend: Django and Django REST Framework.
- Database: PostgreSQL.
- Frontend hosting: Vercel.
- Backend hosting: Render.
- Database hosting: Neon.

## Local development

Install frontend dependencies and start the development server:

```bash
npm install
npm run dev
```

Useful frontend checks:

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run preview
```

Backend setup and deployment notes are in `DEPLOY_BACKEND_AR.md`.
Frontend deployment notes are in `DEPLOY_AR.md`.

## Configuration

Copy `.env.example` to a local environment file and set the API base
URL for the environment being used. Production secrets belong in the
hosting provider's environment settings, never in source control.

## Documentation

- `DESIGN_SYSTEM.md` — visual identity and interface rules.
- `docs/ADMIN_API.md` — administration API reference.
- `docs/QUALITY_CLASSIFICATION.md` — product quality rules.
- `docs/SECURITY_REPORT.md` — security posture and remaining risks.
- `docs/TEST_REPORT.md` — recorded verification results.
