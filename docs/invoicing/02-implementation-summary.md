# Invoicing and finance module: implementation summary

What was built for the brief, where it lives, and how it was tested. The design and every decision
behind it are in [`01-phase1-architecture-assessment.md`](01-phase1-architecture-assessment.md).
Setup, migrations and production deployment are in the API repository:
[`palmo-events-api/docs/DEPLOYMENT.md`](../../../events-api/docs/DEPLOYMENT.md).

Branch `PE05-implement-invoice-feature` in both repositories.

## 1. What exists now

| Area | Back office screens | Who |
|---|---|---|
| Sign-in | Sign in, request access (inactive until approved), forgot and reset password, My Profile, change password | Everyone |
| Customers | List, search, create, edit, detail with invoices, payments and files; tax-exempt details | All users (deactivate: admin) |
| Products and services | List, create, edit; categories, tax category, default rate, cost price (admin only) | All users (delete, deactivate: admin) |
| Invoices | List with filters, editor with live totals, issue (number assigned), duplicate, PDF, print preview, email and reminders, attachments, history | All users |
| Corrections | Cancel, revise (a new revision replaces the original when issued), credit notes for returned items | Admin |
| Payments | Record (received or pending), confirm, fail or cancel, refund, receipts by PDF and email | Admin |
| Transactions | One per customer order: invoices, payments, credit notes, documents, closing checks, close and reopen | Admin |
| Tax | Jurisdictions and dated rates per tax category; tax report (charged and collected) with Excel/CSV | Admin |
| Reports | Finance dashboard with charts; eight reports with totals and Excel/CSV | Admin |
| Administration | Company settings, product and tax categories, users, audit log, overdue reminders | Admin |

The public website and its admin pages (events, gallery, pricing) are unchanged and keep working.

## 2. Where the code is

**API** (`palmo-events-api`, NestJS 11, TypeORM, MySQL 8), under `src/modules/`:
`auth`, `users`, `audit-logs`, `company-settings`, `customers`, `products`, `taxes`, `tax-reports`,
`invoices` (with `calculation/`), `documents` (PDF, storage, email), `payments`, `transactions`,
`reports`, `jobs`, `health`. Shared money maths: `src/common/money/decimal.ts`. Numbering:
`src/common/numbering/`. Infrastructure (logger, mail, storage): `src/infrastructure/`.

**Web** (`palmo/events`, Angular 21):
- `src/app/core/api/`: one typed client and models per area.
- `src/app/core/auth/`, `core/guards/`, `core/interceptors/`: session, roles and token refresh.
- `src/app/features/auth/`: sign-in screens.
- `src/app/features/admin/`: every back office screen above, with `admin.routes.ts` and the
  role-filtered navigation in `admin-layout/`.
- `src/app/shared/`: confirm dialog, money pipe.

## 3. Database tables

27 tables in six migrations (details and column notes in section 3 of the assessment):

| Migration | Tables |
|---|---|
| `InitAuthAndAudit` | roles, users, refresh_tokens, password_reset_tokens, audit_logs |
| `MasterData` | number_sequences, company_settings, tax_categories, product_categories, products, customers |
| `TaxRates` | tax_jurisdictions, tax_rates, tax_rate_categories |
| `Invoices` | invoices, invoice_items, invoice_item_taxes, invoice_revisions, credit_notes, credit_note_items, credit_note_item_taxes |
| `DocumentsAndEmail` | documents, email_logs |
| `PaymentsAndTransactions` | business_transactions, business_transaction_events, payments, payment_adjustments |

Money is `DECIMAL(12,2)`, quantities `DECIMAL(12,3)` and rates `DECIMAL(7,4)`. Timestamps are UTC.
Business dates (issue, due and payment dates, reports) use the company's time zone.

## 4. API endpoints

Base path `/api/palmo-events/v1`. Every endpoint needs a signed-in user unless marked public; "(ADMIN)"
marks administrator-only ones. Request and response schemas are in Swagger UI (`/api/docs`).

108 endpoints, grouped as in Swagger.

**Audit logs**

| Method | Path | Purpose |
|---|---|---|
| GET | `/audit-logs` | Search the audit trail (ADMIN) |
| GET | `/audit-logs/facets` | Modules, actions and entity types present in the trail, for filters (ADMIN) |
| GET | `/audit-logs/{id}` | Get one audit entry with old/new values (ADMIN) |

**Roles**

| Method | Path | Purpose |
|---|---|---|
| GET | `/roles` | List roles (ADMIN) |

**Users**

| Method | Path | Purpose |
|---|---|---|
| GET | `/users` | List users (ADMIN) |
| POST | `/users` | Create a user (ADMIN) |
| GET | `/users/{id}` | Get a user (ADMIN) |
| PUT | `/users/{id}` | Update name, phone or role (ADMIN) |
| POST | `/users/{id}/unlock` | Clear a sign-in lockout after too many wrong passwords (ADMIN) |
| PATCH | `/users/{id}/status` | Activate or deactivate a user (ADMIN) |
| POST | `/users/{id}/password-reset` | Email the user a password reset link (ADMIN) |

**Auth**

| Method | Path | Purpose |
|---|---|---|
| POST | `/auth/register` | Request an account *(public)* |
| POST | `/auth/login` | Sign in *(public)* |
| POST | `/auth/refresh` | Exchange the refresh token for a new token pair (rotation) |
| POST | `/auth/logout` | Sign out this session (revokes the refresh token) *(public)* |
| POST | `/auth/logout-all` | Sign out of every session and device |
| POST | `/auth/forgot-password` | Email a password reset link (same response whether or not the email exists) *(public)* |
| POST | `/auth/reset-password` | Set a new password using the emailed token; signs out all sessions *(public)* |
| GET | `/auth/profile` | Current user profile |
| PUT | `/auth/profile` | Update own name and phone number |
| POST | `/auth/change-password` | Change own password; other sessions are signed out and a new token pair is returned |

**Company settings**

| Method | Path | Purpose |
|---|---|---|
| GET | `/company-settings` | Company details and invoicing defaults (any signed-in user; used on invoices) |
| PUT | `/company-settings` | Update company details and invoicing defaults (ADMIN) |

**Tax categories**

| Method | Path | Purpose |
|---|---|---|
| GET | `/tax-categories` | List tax categories (any signed-in user; used by the product form) |
| POST | `/tax-categories` | Create a tax category (ADMIN) |
| GET | `/tax-categories/{id}` | Get a tax category |
| PUT | `/tax-categories/{id}` | Update a tax category (ADMIN). The code cannot change. |
| DELETE | `/tax-categories/{id}` | Delete an unused tax category (ADMIN). Refused with 409 when products use it. |
| PATCH | `/tax-categories/{id}/status` | Activate or deactivate a tax category (ADMIN) |

**Tax jurisdictions**

| Method | Path | Purpose |
|---|---|---|
| GET | `/tax-jurisdictions` | List tax jurisdictions (ADMIN) |
| POST | `/tax-jurisdictions` | Create a tax jurisdiction (ADMIN) |
| GET | `/tax-jurisdictions/{id}` | Get a tax jurisdiction (ADMIN) |
| PUT | `/tax-jurisdictions/{id}` | Update a tax jurisdiction (ADMIN) |
| DELETE | `/tax-jurisdictions/{id}` | Delete a jurisdiction without rates (ADMIN). Refused with 409 otherwise. |
| PATCH | `/tax-jurisdictions/{id}/status` | Activate or deactivate a jurisdiction (ADMIN). Inactive jurisdictions charge no tax. |

**Tax rates**

| Method | Path | Purpose |
|---|---|---|
| GET | `/tax-rates` | List tax rates (ADMIN); filter by jurisdiction, category or date in effect |
| POST | `/tax-rates` | Create a tax rate (ADMIN) |
| GET | `/tax-rates/{id}` | Get a tax rate (ADMIN) |
| PUT | `/tax-rates/{id}` | Update a tax rate (ADMIN). Issued invoices keep the rate they were issued with. |
| DELETE | `/tax-rates/{id}` | Delete a tax rate no invoice has used (ADMIN). Refused with 409 otherwise. |
| PATCH | `/tax-rates/{id}/status` | Activate or deactivate a tax rate (ADMIN) |

**Product categories**

| Method | Path | Purpose |
|---|---|---|
| GET | `/product-categories` | List product categories with product counts (any signed-in user) |
| POST | `/product-categories` | Create a product category (ADMIN) |
| GET | `/product-categories/{id}` | Get a product category |
| PUT | `/product-categories/{id}` | Update a product category (ADMIN) |
| DELETE | `/product-categories/{id}` | Delete an empty product category (ADMIN). Refused with 409 when it has products. |
| PATCH | `/product-categories/{id}/status` | Activate or deactivate a product category (ADMIN) |

**Products**

| Method | Path | Purpose |
|---|---|---|
| GET | `/products` | Search and filter products and services. costPrice is included for ADMIN only. |
| POST | `/products` | Create a product or service (any signed-in user; costPrice ADMIN only) |
| GET | `/products/{id}` | Get a product |
| PUT | `/products/{id}` | Update a product (any signed-in user; costPrice ADMIN only) |
| DELETE | `/products/{id}` | Delete a product (ADMIN, soft delete). Refused with 409 once it is on an invoice. |
| PATCH | `/products/{id}/status` | Activate or deactivate a product (ADMIN) |

**Customers**

| Method | Path | Purpose |
|---|---|---|
| GET | `/customers` | Search customers by name, business, email, phone or code |
| POST | `/customers` | Create a customer (any signed-in user). The code CUST-nnnnnn is assigned automatically. |
| GET | `/customers/{id}` | Get a customer |
| PUT | `/customers/{id}` | Update a customer (any signed-in user) |
| PATCH | `/customers/{id}/status` | Activate or deactivate a customer (ADMIN). Customers are never deleted. |
| GET | `/customers/{id}/documents` | Files attached to the customer (contracts, tax-exempt certificates…) |
| POST | `/customers/{id}/documents` | Attach a file to the customer (at most 10 MB) |

**Invoices**

| Method | Path | Purpose |
|---|---|---|
| GET | `/invoices` | List invoices (paged; filter by status, payment status, customer, dates, overdue) |
| POST | `/invoices` | Create a draft |
| POST | `/invoices/calculate` | Price lines without saving (live totals). The server is authoritative. |
| GET | `/invoices/{id}` | Get an invoice with lines, taxes, credit notes and revision links |
| PUT | `/invoices/{id}` | Save a draft. Send the version you loaded; 409 VERSION_CONFLICT if it changed. |
| DELETE | `/invoices/{id}` | Delete a draft. Issued invoices return 409. |
| GET | `/invoices/{id}/history` | History (issue, cancel, revise, credit notes) and audit trail |
| GET | `/invoices/{id}/history/{entryId}` | The invoice as it was at one history entry |
| POST | `/invoices/{id}/issue` | Issue a draft: assigns the number and freezes it |
| POST | `/invoices/{id}/duplicate` | Copy an invoice into a new draft |
| POST | `/invoices/{id}/cancel` | Cancel an issued invoice (ADMIN). With notifyCustomer the customer is emailed after the cancellation commits; a mail problem never undoes it. |
| POST | `/invoices/{id}/revise` | Start a revision draft of an issued invoice (ADMIN); issuing it voids the original |
| POST | `/invoices/{id}/credit-notes` | Issue a credit note against an issued invoice (ADMIN) |
| GET | `/invoices/{id}/pdf` | The invoice as a PDF. Issued invoices are stored and reused; drafts are drawn on request (DRAFT watermark). |
| POST | `/invoices/{id}/send` | Email the issued invoice (PDF attached) to the customer, or a payment reminder. 409 EMAIL_DISABLED / 502 EMAIL_FAILED are still logged. |
| GET | `/invoices/{id}/emails` | Every email about the invoice and its credit notes, with its outcome |
| GET | `/invoices/{id}/documents` | Stored PDFs and attachments of the invoice |
| POST | `/invoices/{id}/documents` | Attach a file (PDF, image, Word, Excel, CSV, text; at most 10 MB) |

**Credit notes**

| Method | Path | Purpose |
|---|---|---|
| GET | `/credit-notes` | List credit notes (ADMIN) |
| GET | `/credit-notes/{id}` | Get a credit note with its lines and taxes (ADMIN) |
| GET | `/credit-notes/{id}/pdf` | The credit note as a PDF (ADMIN) |
| POST | `/credit-notes/{id}/send` | Email the credit note (PDF attached) to the customer (ADMIN) |

**Documents**

| Method | Path | Purpose |
|---|---|---|
| GET | `/documents/{id}/download` | Download a stored document through the API (storage is never public) |
| DELETE | `/documents/{id}` | Delete an attachment (ADMIN). Generated financial documents are kept: 409. |

**Payments**

| Method | Path | Purpose |
|---|---|---|
| GET | `/payments` | List payments (ADMIN; filter by invoice, customer, transaction, status, method, dates) |
| POST | `/payments` | Record a payment on an issued invoice. RECEIVED (default) issues a receipt; PENDING waits for confirmation. 409 PAYMENT_EXCEEDS_BALANCE above what is owed. |
| GET | `/payments/{id}` | A payment with its refunds, reversals and transfers |
| POST | `/payments/{id}/adjust` | CONFIRM a pending payment, or mark one FAILED / CANCELLED with a reason. A received payment is reversed by an adjustment; nothing is deleted. |
| POST | `/payments/{id}/refund` | Refund all or part of a received payment, with a reason |
| GET | `/payments/{id}/receipt` | The payment receipt as a PDF (received payments) |
| POST | `/payments/{id}/send-receipt` | Email the receipt to the customer. 409 EMAIL_DISABLED / 502 EMAIL_FAILED are still logged. |
| GET | `/invoices/{id}/payments` | An invoice's payments with their adjustments (ADMIN) |
| GET | `/customers/{id}/payments` | A customer's payments (ADMIN, paged) |

**Transactions**

| Method | Path | Purpose |
|---|---|---|
| GET | `/transactions` | List customer orders (ADMIN; search by number, filter by customer, invoice number, status) |
| GET | `/transactions/{id}` | An order with its invoices, payments, credit notes, documents and closing checks |
| GET | `/transactions/{id}/history` | Everything that happened to the order, oldest first |
| POST | `/transactions/{id}/close` | Close the order: invoice issued, nothing owed either way, nothing pending, checks confirmed. 409 TRANSACTION_NOT_READY lists what is missing. |
| POST | `/transactions/{id}/reopen` | Reopen a closed order (ADMIN, audited, reason required) |

**Tax reports**

| Method | Path | Purpose |
|---|---|---|
| GET | `/tax-reports` | Tax charged (accrual) and collected (cash) for a date range, by month, quarter, year, jurisdiction and category, with refunds, credit notes and outstanding tax |
| GET | `/tax-reports/export` | Download the tax report: XLSX with every table, or one table as CSV (audited) |

**Reports**

| Method | Path | Purpose |
|---|---|---|
| GET | `/reports` | The reports on offer, with their layouts and filters |
| GET | `/reports/dashboard` | Finance dashboard: headline figures for a period and the chart series |
| GET | `/reports/{name}` | One report (invoices, payments, refunds, revenue, outstanding, customers, products, events), paged, with totals |
| GET | `/reports/{name}/export` | Download a report as XLSX or CSV, every row with a totals row (audited) |

**Jobs**

| Method | Path | Purpose |
|---|---|---|
| POST | `/jobs/overdue-reminders` | Daily overdue reminders, for Cloud Scheduler (off unless JOBS_TOKEN is set) *(public)* |
| GET | `/jobs/overdue-reminders` | Overdue invoices and whether the next run would remind each, with the last run (ADMIN) |
| POST | `/jobs/overdue-reminders/run` | Send the overdue reminders that are due now (ADMIN) |

**Health**

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Liveness/readiness: API up and database reachable *(public)* |

## 5. Angular routes

All under `/admin`, behind sign-in. Routes marked admin also check the role (the API enforces the same
rules on its own).

| Route | Screen | Access |
|---|---|---|
| `/login`, `/register`, `/forgot-password`, `/reset-password` | Sign-in screens | Public |
| `/admin` | Dashboard (users go to Invoices) | Signed in |
| `/admin/profile` | My profile and password | Signed in |
| `/admin/customers`, `/new`, `/:id`, `/:id/edit` | Customers | Signed in |
| `/admin/products`, `/new`, `/:id/edit` | Products and services | Signed in |
| `/admin/invoices`, `/new`, `/:id`, `/:id/edit`, `/:id/preview` | Invoices | Signed in |
| `/admin/payments` | Payments | Admin |
| `/admin/transactions`, `/:id` | Transactions | Admin |
| `/admin/finance` | Finance dashboard | Admin |
| `/admin/reports/:name` | Reports (`/admin/reports` opens Invoices) | Admin |
| `/admin/taxes/report` | Tax report | Admin |
| `/admin/settings` | Company settings | Admin |
| `/admin/settings/product-categories`, `/admin/settings/tax-categories` | Categories | Admin |
| `/admin/settings/tax-rates` | Tax jurisdictions and rates | Admin |
| `/admin/reminders` | Overdue reminders | Admin |
| `/admin/users` | Users | Admin |
| `/admin/audit-logs` | Audit log (`?userId=`, `?entityId=` to narrow) | Admin |
| `/admin/events`, `/events/new`, `/events/edit/:id`, `/upload-gallery/:eventId`, `/pricing` | Website content (existing) | Admin |

## 6. Environment variables

All API variables are listed and explained in `palmo-events-api/.env.example`. The production values
are in section 3 of the deployment guide. Every variable the brief names is there (`API_PREFIX`, `DB_*`,
`JWT_*`, `SMTP_*`, `GOOGLE_*`, `INVOICE_PREFIX`, `DEFAULT_CURRENCY`, `DEFAULT_TIMEZONE`, `LOG_*`), plus
`JOBS_TOKEN` and `OVERDUE_*` for reminders.

The web app needs none: development proxies `/api` to `localhost:3100`, and production calls
`/api/palmo-events/v1` on its own site.

## 7. Tests and results

Last run on 5 December 2026, all passing:

| Suite | Command | Result |
|---|---|---|
| API unit | `npm test` | 16 suites, 212 tests |
| API end to end (real MySQL) | `npm run test:e2e` | 5 suites, 112 tests |
| Web unit | `npx ng test --watch=false` | 12 files, 96 tests |
| Web build | `npx ng build` | Clean, no warnings |

What they cover, against the brief's list:

| Brief | Where |
|---|---|
| Authentication, authorization | `test/auth.e2e-spec.ts`; ADMIN-only checks in every e2e suite; web guards, interceptor and nav specs |
| Customer and product CRUD | `test/master-data.e2e-spec.ts` |
| Invoice calculation | `invoice-calculator.service.spec.ts` and `tax-calculator.service.spec.ts` (exhaustive), `/invoices/calculate` e2e, web `invoices.spec.ts` (form validation, line items, totals) |
| Invoice creation, issue, revision | `test/invoices.e2e-spec.ts` |
| Payments, partial payments, refunds, transaction closure | `test/invoices.e2e-spec.ts` (payments section), `payments.spec.ts`, web `payments.spec.ts` |
| Tax calculation and reports | `test/taxes.e2e-spec.ts`, tax reports e2e, web `taxes.spec.ts` |
| Report aggregation | `reports.spec.ts` (unit), reports e2e (agrees with the invoice, credit note and payments), web `reports.spec.ts` |
| PDF generation, email | `documents.spec.ts` (PDF models, templates), documents section of the invoices e2e, mail mocked in e2e |

**The 12 critical financial scenarios** are in `palmo-events-api/test/financial-scenarios.e2e-spec.ts`.
Every expected amount there is worked out by hand in the comments:

| # | Scenario | Checks |
|---|---|---|
| 1 | Multiple products | Line totals, per-line and per-rate tax, totals |
| 2 | Delivery and setup charges | Items vs charges subtotals; a delivery rate that differs from goods; untaxed labor |
| 3 | Discounts | Line percent and amount discounts, an invoice discount spread across lines, tax on the discounted base |
| 4 | Multiple tax rates | Two jurisdictions over four tax categories; an exempt customer pays none |
| 5–7 | Partial, multiple and full payment | Balances, statuses, overpayment refused, tax collected equals tax charged to the cent |
| 8 | Refund | Credit note for returned items, refund due, refund with its tax share, settled |
| 9 | Cancelled invoice | Refused while money is held; cancelled after the refund; nothing deleted |
| 10 | Closed transaction | Closing checks, refunds and revisions locked, reopen with a reason |
| 11 | Historical invoice after a price change | Issued lines keep their price and name; new invoices use the new price |
| 12 | Concurrent invoice numbers | 8 parallel issues get consecutive, unique numbers |

**Fixed during this testing:** each payment's tax share used to be rounded on its own. An invoice
paid in three parts (100.00, 150.00 and 128.88 of 378.88) then recorded 28.87 of tax collected
against 28.88 charged. A payment's share is now the tax on everything received so far, less what
earlier payments already hold. A fully paid invoice now collects exactly its tax total. The same
method applies when payments move to a revision.

**Manual checks in the browser** after each step covered every screen with seeded data (Texas rates,
eleven invoices from June to December with payments, a credit note, a refund and a pending check):
totals, reports, aging and the tax report agree. The public site (home, categories, events, gallery,
contact, pricing) was checked again on this branch, with no console errors.

## 8. Remaining limitations and pending configuration

- **To configure for production:** Cloud SQL, the private bucket, SMTP, Secret Manager secrets, the
  load balancer (or nginx proxy) that serves `/api` on the web's site, the scheduler job and the first
  admin. The deployment guide has the steps.
- One currency per company. No overpayments or customer credit balance yet.
- The PDF fonts cover Latin-1 only; embed a Unicode font if names need other scripts.
- Tax rates are entered by hand, and the tax report is not tax advice.
- Deferred to a next phase (section 10 of the assessment): quotations, rental availability and
  double-booking checks, delivery and pickup scheduling, expense and profit tracking, online card
  payments, customer credit balances and a customer portal.
