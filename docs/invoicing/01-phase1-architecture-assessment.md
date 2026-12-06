# Palmo Events: Invoicing & Financial Management
## Phase 1: Architecture assessment and implementation plan

Status: **draft for review**. No application code has been changed.
Branch: `PE05-implement-invoice-feature` · Date: 2026-12-02

---

## 1. What exists today

I inspected four codebases. Only the first is in this repo; the others are siblings on disk.

| Codebase | Path | What it is | Verdict |
|---|---|---|---|
| **Palmo Events web** | `D:\projects\palmo\events` | Angular 21 public portfolio and a small `/admin` area | **Host for the new UI** |
| Palmo Invoice API | `D:\projects\palmo-invoice\palmo-invoice-api` | NestJS 10 + TypeORM + MySQL prototype (customers, products, rental orders) | Prototype; reuse ideas, not code as-is |
| Palmo Invoice web | `D:\projects\palmo-invoice\palmo-invoice-web` | Angular 17 NgModule app (order dashboard, plus face-detection experiments) | Superseded by the events app; don't extend |
| Nest auth template | `D:\projects\nodejs\base-api\nest-project-with-authentication` | Your NestJS base with JWT, roles, audit interceptor, Winston, GCS, moment-timezone | **Source of conventions for the new API** |

### 1.1 Frontend: `palmo/events`

| Concern | Finding |
|---|---|
| Angular | 21.x, **standalone components, zoneless, Signals**, `@angular/build` application builder |
| UI kit | Angular Material 21 + CDK, SCSS design tokens (`--brand-*`, gold `#C8A74E`), Cormorant Garamond / Poppins |
| Routing | `app.routes.ts`: public site under `MainLayoutComponent`; `/admin` lazy-loads `features/admin/admin.routes.ts` behind `adminGuard`. A one-segment `:categorySlug` catch-all exists, so new top-level routes must be declared before it |
| Data | **No backend.** All data is in signal stores seeded from JSON (`events.data.json`, `pricing-packages.data.json`) |
| HTTP | `provideHttpClient(withFetch())` is registered; `errorInterceptor` exists but is **not registered** |
| Auth | `AuthService` is a mock: `isAdmin = signal(true)`. **`/admin` is open to anyone today.** That's harmless while data is mock, but it must change before any real API is wired in |
| Environments | No `src/environments`, so there's nowhere to put an API base URL yet |
| Dates | `dayjs` with a custom `dayjsDate` pipe |
| Notifications | `ngx-toastr` |
| Tests | Vitest is configured (`@angular/build:unit-test`), but there are **0 spec files** |
| Deployment | Docker multi-stage → nginx → **Cloud Run** (`cloudbuild.yaml`, us-central1, `--allow-unauthenticated`). `netlify.toml` points at a stale `dist/demo/browser` path |

Conventions to follow: feature folders under `features/`, files named `x.ts / x.html / x.scss` (no `.component` suffix), `ChangeDetectionStrategy.OnPush`, `inject()`, signals for state, `@if/@for` control flow, lazy `loadComponent`.

### 1.2 Backend prototype: `palmo-invoice-api`

What it does well: NestJS module layout, TypeORM + MySQL, `class-validator` DTOs, Swagger with a Bearer scheme declared, Nodemailer `EmailService`, a generic `ApiResponse<T>` wrapper, and Winston dependencies installed.

Problems that rule out using it as-is for financial data:

1. **No authentication or authorization at all.** Every endpoint is public. JWT guards are commented out in `main.ts`.
2. **`synchronize: true` whenever `NODE_ENV !== 'production'`**, together with `migrationsRun: true`. This is a schema-drift risk.
3. The migration `1704428169000-InitialSchema.ts` creates unrelated tables (`password_archive_tbl`, `inquiry_*`) that were copied from another project.
4. `orders.totalAmount` is calculated from the *live* product price, and `order_details` stores no price snapshot. Historical orders would change if a price changed.
5. `CORS origin: true` combined with `credentials: true` reflects any origin.
6. `EmailService` swallows errors with `console.error`, so there's no delivery log.
7. Entities glob only `dist/**`, and `ts-node` migrations won't find them.
8. Git refuses the repo ("dubious ownership"), which means it was created under a different Windows user SID.

### 1.3 Your Nest auth template

This template already has the patterns the brief asks for: `JwtAuthGuard`, `RolesGuard`, `@Public()`, `@Roles()`, `@User()`, `AllExceptionsFilter`, `LoggingInterceptor`, `TimeoutInterceptor`, `AuditInterceptor`, a Winston `CustomLoggerService`, `bcrypt`, `@google-cloud/storage` and `moment-timezone`. **I'll follow these patterns** so the new API looks like your other services.

---

## 2. Key architectural decisions (recommendations)

These are my calls. Each one notes where it departs from the brief and why.

### D1. Backend: a new `palmo-events-api` NestJS service *(needs your confirmation)*
The brief says to integrate into the existing app and not to create a separate application. There's no backend to integrate into, though: the events app is frontend-only. Options:

- **A (recommended):** create a new repo at `D:\projects\palmo\events-api` using NestJS (same major version family as your template), TypeORM 0.3 and MySQL 8. Port the useful parts of `palmo-invoice-api` (email service, response DTO, Swagger setup) and the auth/guard/audit patterns from your template. Start with a clean migration history.
- B: evolve `palmo-invoice-api` in place. That means first deleting its foreign migrations, turning off synchronize, retrofitting auth and redesigning its tables. That's more work than A, and it carries the risk of disturbing the `palmo_rental` database if it holds live data.

The Angular UI goes **into the existing events app**, not a new frontend.

**Decided 2026-12-02:** Option A. Versions are **NestJS 11 + TypeORM 0.3.31**, the maintained "legacy" lines closest to your existing services. npm `latest` is NestJS 12 / TypeORM 1.x, which would be a jump from what your other APIs use; that upgrade can be done later as a separate change. Local development reuses the MySQL account from `palmo-invoice-api` with two new databases (`palmo_events`, `palmo_events_test`); `palmo_rental` is untouched.

### D2. Separate *document status* from *payment status*
The brief's single status list mixes three independent dimensions. Combining them into one column leads to invalid combinations, such as "SENT but PAID?" or "OVERDUE and PARTIALLY_PAID?". Instead:

| Column | Values | Who sets it |
|---|---|---|
| `status` | `DRAFT → ISSUED → CANCELLED` (`VOID` for a superseded revision) | User actions |
| `payment_status` | `UNPAID, PARTIALLY_PAID, PAID, PARTIALLY_REFUNDED, REFUNDED` | **Derived** inside the payment DB transaction |
| `sent_at` / `last_sent_at` | timestamp | Email service |
| Overdue | computed: `status=ISSUED AND due_date < today(business TZ) AND balance_due > 0` | Query, plus a nightly job for reminders |

The UI shows one combined badge that covers every state in the brief (Draft, Issued, Sent, Partially paid, Paid, Overdue, Cancelled, Refunded).

### D3. Invoice numbers are assigned at issue, not at draft
Drafts have no number. When an invoice is issued, the number comes from a `number_sequences` row (`scope='INVOICE', year=2026`) locked with `SELECT … FOR UPDATE` inside the issue transaction, and a `UNIQUE(invoice_number)` constraint backs it up. This gives gap-free numbers like `PALMO-2026-000001` (format configurable in company settings) and stays correct under concurrent requests. The same mechanism produces payment, receipt, credit-note and transaction numbers.

### D4. Issued invoices are immutable; corrections use credit notes or revisions
- **Credit note** (`credit_notes` + `credit_note_items`) for partial corrections: price reductions, returned items, goodwill. It reduces the balance due and is reported as negative sales and tax.
- **Revision** for wholesale changes: the original becomes `VOID` (it keeps its number and PDF), and a new invoice is created with `revises_invoice_id` and `revision_no+1`. Payments already received move to the new revision through recorded adjustments.
- Every issue, cancel and revise action writes a full JSON snapshot to `invoice_revisions` and an `audit_logs` row.
- *As built in step 7:*
  - A revision is numbered from its original: `PALMO-2026-000042-R2`. The original stays ISSUED while the revision is a draft and becomes VOID only when the revision is issued. Deleting the revision draft abandons it, and only one revision draft can be open at a time.
  - Issuing re-prices the stored lines with the tax rates in effect on the issue date, then freezes the customer and company details.
  - A credit note can't exceed the current balance due; once payments exist, use a refund (step 10). An invoice with credit notes can't be cancelled or revised: credit the remainder instead.
  - Credit notes are numbered `CN-2026-000001`, per issue year.

### D5. Charges are line items, not special fields
Delivery, setup, pickup, decoration labor and cleaning are products with `product_type = CHARGE` and their own tax category. This handles the fact that in many jurisdictions delivery and labor are taxed differently from rentals. The totals panel still shows "Additional charges" as its own sub-total.

### D6. Money handling
- MySQL `DECIMAL(12,2)` for amounts, `DECIMAL(12,3)` for quantities, and `DECIMAL(7,4)` for tax rates (8.2500%).
- Backend math uses **`decimal.js`**, so floats never touch money. *(Built in step 6:)* DECIMAL columns are read and written as fixed-scale strings (`"125.00"`). They become `Decimal` only inside the calculators (`common/money/decimal.ts`). This replaced the planned column transformer, so API responses never carry a `Decimal` object or an exponent.
- Rounding mode and level (per-line vs per-invoice) live in `company_settings`. The default is half-up, per line, to cents.
- Order of operations: line subtotal → line discount → prorate invoice-level discount across lines → taxable base per line → tax per rate → totals.
- **The server is authoritative.** Angular sends only quantities, prices, discounts and selections. A `POST /invoices/calculate` endpoint returns server-computed totals for live preview (debounced), so the screen and the PDF always agree.

### D7. Payments, refunds and the cash-basis tax split
- `payments` are never edited after reaching `RECEIVED`. Corrections and refunds are rows in `payment_adjustments` (`REFUND`, `REVERSAL`, `CORRECTION`) that reference the original payment.
- Each payment stores `tax_portion = amount × invoice.tax_total / invoice.grand_total`, captured at receipt time. *(Step 14: taken cumulatively, so the parts of a fully paid invoice add up to its exact tax.)* Cash-basis "tax actually collected" reports then come from a simple SUM, without retroactive recalculation.
- `invoices.amount_paid`, `amount_refunded` and `balance_due` are **cached** values. They're recalculated from `payments` and `payment_adjustments` inside the same DB transaction that writes the payment, with a row lock on the invoice. The payment rows are the source of truth.
- An `idempotency_key` (unique) on payment creation prevents duplicate submissions from double-clicks or retries.
- Overpayment is rejected in v1. A customer-credit workflow can come later.

- *As built in step 10:*
  - **Statuses:** a payment is `PENDING` (awaiting clearance, e.g. a check), `RECEIVED`, `FAILED`, `CANCELLED` (entered by mistake) or `REFUNDED` (fully). Pending payments count for nothing until confirmed. Confirming assigns the receipt number (`RCPT-YYYY-NNNNNN`). Payments are numbered `PAY-YYYY-NNNNNN`.
  - **Adjustments:** `REFUND`, `REVERSAL` and `TRANSFER`. There is no `CORRECTION`: a wrong entry is cancelled and recorded again. Each refund carries its share of tax in the payment's own proportion, so repeated refunds never drift.
  - **Overpayment:** rejected. The limit is the balance less pending payments.
  - **Credit notes after payment:** a credit note can go up to the uncredited amount, even below what was paid. The balance then turns negative and the invoice shows **Refund due** until the money is refunded.
  - **Revisions:** issuing a revision moves the original's received payments to it (a `TRANSFER` adjustment on the old payment, a new payment on the revision). It is refused while payments are pending, or when the revision totals less than what was paid.
  - **Cancel:** refused while anything is paid (refund first) or a payment is pending.
  - **Invoice payment status:** `UNPAID`, `PARTIALLY_PAID`, `PAID`, `PARTIALLY_REFUNDED` or `REFUNDED`, derived from the payment rows each time they change.
  - **Receipts:** one receipt PDF per received payment, stored like invoice PDFs and stamped REFUNDED or VOID when that applies. Emails (payment received, partial payment, refund) go out after the commit and never undo the action.
  - **Access:** payments, refunds and receipts are ADMIN only.

### D8. "Transaction" vs. database transaction
The brief uses "transaction" for the customer order lifecycle. To avoid confusion with DB transactions and the payment `transaction_reference` field, the entity is **`BusinessTransaction`** (table `business_transactions`, number `TXN-2026-000001`). The UI still says "Transactions". It's created automatically with the first invoice and becomes the anchor for future quotations, scheduling and rental inventory (your Next-phase items).

- *As built in step 10:*
  - **One per invoice chain:** a transaction opens with the first draft and is shared by its revisions. A duplicated invoice opens a new one. The migration backfilled transactions for existing invoices.
  - **Status** follows the current invoice: New, Invoiced, Payment pending, Partially paid, Payment completed, Refund due, Cancelled. **Closed** stays until an administrator reopens it.
  - **Closing** needs an issued invoice, nothing owed either way, no pending payment, no open revision, and the administrator confirming the checks. It can email a paid-in-full thank-you.
  - **While closed,** its invoices and payments can't change (409 `TRANSACTION_CLOSED`). Reopening needs a reason. Both are logged in `business_transaction_events`.
  - **Screens:** Transactions (list, plus a detail page with the closing checklist, invoices, payments, credit notes, documents and a merged history) and Payments, both ADMIN only. Payments are recorded, confirmed, refunded and receipted from the invoice or transaction page.

### D9. Registration
Open self-registration for a financial back office is risky. `POST /auth/register` will create a **`USER` that is `is_active = false`** until an ADMIN activates it. Admins can also create users directly. A seeded ADMIN is created from env vars on first migration.

### D10. Tokens
Short-lived access JWT (15 min) plus a rotating refresh token (7 days). Refresh tokens are stored **hashed** in `refresh_tokens`. Reuse of a rotated token revokes the whole family. Logout revokes the refresh token. Password-reset tokens are hashed, single-use and expire after 30 minutes. Login and forgot-password are rate limited with `@nestjs/throttler`.

On the frontend, the access token is kept in memory and the refresh token in an `HttpOnly; Secure; SameSite=Strict` cookie scoped to `/api/palmo-events/v1/auth`. This needs the API on the same site as the web app (for example `app.palmoevents…/api` through a load balancer, or a `api.` subdomain of the same registrable domain).

### D11. Logging on Cloud Run
Cloud Run's filesystem is ephemeral, so **Winston daily-rotate files are lost on every restart or scale-down**. Plan:
- Production: Winston Console transport in JSON, which Cloud Logging picks up automatically with severity mapping.
- Local / VM: daily-rotate files (`app-%DATE%.log`, `error-%DATE%.log`, `http-%DATE%.log`, `audit-%DATE%.log`) with configurable retention.
- **The durable audit trail is the `audit_logs` table**, not log files. In production the app's DB user is granted `INSERT, SELECT` only on that table, so even a compromised app can't rewrite history.

### D12. PDF generation: `pdfkit`
It's pure JS with no headless Chrome, so the Cloud Run image stays small and cold starts stay fast. It handles repeated table headers, page breaks and long descriptions with explicit layout code. Puppeteer with HTML templates is the alternative if you want to design the invoice in HTML/CSS, at the cost of roughly 300 MB extra image size. I recommend pdfkit and will match the layout of your existing `palmo/invoice/invoice21.pdf` unless you say otherwise.
- *As built in step 9:*
  - **Layout:** the invoice21.pdf layout on Letter paper: logo and name top left, a large INVOICE with number, dates and Job top right, then company address beside Bill to. The table has a black header that repeats on every page, rows never split across pages, and the totals box sits on the right. Every page carries the document number and "Page x of y". Drafts, cancelled and void invoices get a diagonal watermark.
  - **Version pin:** pdfkit is pinned to 0.17.x. 0.21 depends on an ESM-only `fontkit` that Jest cannot load. The built-in fonts only cover Windows-1252, so other characters print as `?`. Embedding a Unicode font is the fix if customer names need it.
  - **Downloads:** they stream through the authenticated API (`GET /invoices/:id/pdf`, `/credit-notes/:id/pdf`, `/documents/:id/download`) instead of signed-URL redirects. The bucket never needs public or signed access, and every download passes the role guards.
  - **Storage:** without `GOOGLE_CLOUD_STORAGE_BUCKET`, files go to a local folder (refused in production).
  - **When a PDF is stored:** an issued, cancelled or void invoice's PDF is stored the first time it is needed and reused while its printed figures are unchanged (status, totals, credits, payments). A change stores a new file next to the old one, so every version ever sent stays on record. Drafts are drawn on request and never stored.
  - **Integrity:** each file's SHA-256 is checked on every read. Generated PDFs can't be deleted; attachments are soft-deleted (ADMIN).
  - **Logo:** fetched from the settings' logo URL. It must be public https, PNG or JPEG, at most 2 MB, within a 3 s timeout. Otherwise the PDF is drawn without it.
  - **Attachments:** invoices and customers take PDF, PNG, JPEG, WebP, DOCX, XLSX, CSV and TXT files up to 10 MB. The file's first bytes are checked against its claimed type.
  - **Email:** `POST /invoices/:id/send` (USER and ADMIN) emails the PDF. The first send uses the "issued" template and later ones the "sent" template. `kind: REMINDER` sends a payment reminder, or an overdue notice once past due. A cancelled invoice can only have its cancellation notice resent.
  - **Email log:** every attempt is written to `email_logs` and the audit log: sent, failed (502), or skipped because `MAIL_ENABLED=false` (409). Successful sends set `sent_at`/`last_sent_at` without touching the version column, and the display status becomes **Sent**.
  - **Cancel notice:** cancel takes `notifyCustomer`. The email goes out after the cancellation commits, so a mail problem never undoes it.
  - **Templates:** the 9 billing templates plus a credit-note one live in `billing.templates.ts`. The payment, partial-payment, paid-in-full and refund templates are wired up in step 10, together with receipt PDFs.

### D13. Timezones
Everything is stored in UTC (TypeORM `timezone: 'Z'`). Business dates (invoice, due, event, delivery, pickup) are stored as MySQL `DATE`, not timestamps, so they never shift. The business timezone (default `America/Chicago`) is configurable. The backend uses `moment-timezone` (your convention). The frontend keeps `dayjs` and adds its `utc`/`timezone` plugins rather than adding a second date library.

### D14. Charts and exports
- Charts: `chart.js` + `ng2-charts`. I'll confirm Angular 21 peer compatibility when installing. If it isn't compatible, I'll use plain `chart.js` with a thin wrapper component.
- Exports: `exceljs` on the backend for `.xlsx`, and streamed CSV. Exports are generated server-side so permissions and totals match the on-screen report.
- *As built in step 11 (tax reports):*
  - **Accrual basis (tax charged):** issued invoices count on their issue date; credit notes subtract on their own date. Cancelled and replaced invoices are left out, and a revision counts on its own issue date.
  - **Cash basis (tax collected):** each received payment's stored tax share counts on its payment date; refunds and reversals subtract theirs. A payment moved to a revision is dated on the day it moved, so only the change in tax share shows up in that period and nothing is counted twice.
  - **Splitting collected tax:** payments hold one tax figure, so collected tax is split across jurisdictions and categories in proportion to the tax charged on the payment's invoice. The split uses exact cents, so the parts always add up.
  - **Sales buckets:**
    - *Taxable* means a rate actually applied.
    - A taxable item that no jurisdiction taxes (delivery here) counts as *non-taxable*.
    - Every taxable item on an exempt customer's invoice counts as *exempt*.
  - **Outstanding tax:** tax charged on invoices issued by the end date, less what was collected by then. Tax collected beyond the charge (credited after payment) is shown separately as refund due.
  - **Jurisdiction filter:** limits every tax figure and the taxable base to that jurisdiction. Non-taxable and exempt sales stay company-wide.
  - **Exports:** `GET /tax-reports` returns the screen data; `GET /tax-reports/export?format=xlsx|csv&sheet=…` gives an Excel workbook with ten tabs (summary, by month, quarter, year, jurisdiction and category, refunds and credits, outstanding, invoice lines, payments) or one table as CSV.
  - **Export safety:** CSV files carry a UTF-8 BOM. Text that looks like a formula gets a leading apostrophe so it stays text. Every export is audited (`EXPORT`). `exceljs` was added to the API.
  - **Rate edits:** a rate's percentage can no longer change once an invoice has charged it (409 `TAX_RATE_IN_USE`). The way to change a rate is to end it and add a new one.
  - **Screens:** *Settings → Tax Rates* lists each jurisdiction with its dated rates and shows the combined rate each category is charged today. *Business → Tax Report* has date presets, a jurisdiction filter, Excel/CSV downloads and the disclaimer. Both are ADMIN only.

- *As built in step 12 (reports and finance dashboard):*
  - **Reports:** `GET /reports` lists eight reports with their layouts and filters: invoices, payments, refunds and reversals, business performance (revenue), outstanding receivables, customers, products and services, and events. `GET /reports/:name` pages, sorts and totals one; `GET /reports/:name/export?format=xlsx|csv` downloads every row with a totals row. Sales tax stays on the step 11 tax report.
  - **One engine:** each layout is a SQL query whose columns are declared once, so the screen, the totals and the exports come from the same figures. Totals are summed over every row, not the page. Sorting only accepts declared columns. A unit test checks that every layout binds exactly one parameter per placeholder, whatever the filters.
  - **Periods:** `from`/`to`, or `month`, `quarter` or `year` (the most specific wins). The default is 1 January to today. *Outstanding* is "as of today" unless a period is chosen, which then limits it to invoices issued in it.
  - **Dating rules (match the tax report):**
    - Invoices count on their issue date; drafts count on the day they were created.
    - Credit notes count on their own date.
    - Payments count on their payment date; a payment moved to a revision is not counted again.
    - Refunds and reversals count on their adjustment date.
    - Summaries count issued invoices unless a status is chosen. Cancelled and replaced invoices are not sales.
  - **Products report:** lines sold on issued invoices less credit-note lines, after discounts and before tax. Custom lines are grouped as "Custom items". Invoice counts per product are not summed, because one invoice can hold several products.
  - **Dashboard:** `GET /reports/dashboard` returns:
    - figures for the period: net invoiced, net collected, net tax charged, discounts, invoice counts by payment state, closed transactions;
    - figures for today: owed, overdue, refunds due, pending payments, open transactions, draft invoices;
    - chart series: monthly net invoiced and collected (up to 24 months), net invoiced for the last five years, receivables at each month end, invoices by status, payments by method, top customers and categories, and monthly tax from the tax report.
  - **Receivables at a month end:** each of today's issued invoices, less credit notes and payments dated by then, plus refunds, reversals and moved-out payments dated by then, never below zero. Invoices replaced by a revision since then are not shown, only the revision.
  - **Exports:** same safeguards as step 11 (BOM, formula-safe text), audited as `EXPORT` under the new `REPORTS` audit module. Quantities keep three decimals (new `quantity` column kind). The limit is 50,000 rows; past that, the API asks for a shorter period.
  - **Screens (ADMIN):**
    - *Business → Finance:* date presets, figure tiles that link to the matching report, and line, bar and ranked-bar charts.
    - *Business → Reports:* report tabs, layout switch, filters kept in the URL, sortable paged table with totals, Excel/CSV.
    - Charts are hand-drawn SVG, so no new dependency. They use three colour-blind-checked series colours, a legend plus end labels, hover and keyboard tooltips, and a table view on every chart.

- *As built in step 13 (users, audit log, overdue reminders):*
  - **Users (ADMIN, *Settings → Users*):**
    - Search, role and status filters. Each user gets one status, most urgent first: *Locked*, *Awaiting approval* (registered, never activated), *Inactive*, *Active*. A banner counts the registrations waiting.
    - Create (with a first password under the same policy as the API) and edit name, phone and role. Email is fixed once created.
    - Activate and deactivate, with a confirmation. You cannot deactivate yourself, and the API still refuses to remove the last active admin.
    - New `POST /users/:id/unlock` clears a lockout.
    - New `POST /users/:id/password-reset` sends the same email as "Forgot password". It is audited as sent by that administrator, and refused for inactive users. The response says whether email is turned on, so the screen can say no link went out.
    - Each user links to their activity in the audit log.
  - **Audit log (ADMIN, *Settings → Audit Log*):**
    - Read-only and paged, newest first.
    - Filters: module, action and record type (lists come from new `GET /audit-logs/facets`), dates (local days, end exclusive), and user email or record id. Filters for one user or one record come from links (`?userId=`, `?entityId=`), and each record id in the list opens that record's history.
    - An entry opens to show who, when, IP, browser and request id, and its values before and after. Changed fields are highlighted and listed first. Secrets were already redacted when the entry was written.
  - **Overdue reminders:**
    - Eligible invoices: issued, with a balance, and at least `OVERDUE_GRACE_DAYS` (default 1) past due.
    - An invoice gets a reminder when it has had none yet, or when `OVERDUE_REMINDER_INTERVAL_DAYS` (default 7) have passed since the last one. A daily run may start up to 2 hours early. After `OVERDUE_REMINDER_MAX` reminders (default 3; 0 turns reminders off) it gets no more.
    - Invoices are skipped when the customer has no email address or a payment is pending. A paid invoice drops out on its own.
    - A reminder sent by hand from an invoice counts too: always toward the interval, and toward the limit once the invoice is overdue (it is then the same overdue email).
    - The send is the step 9 overdue email with the PDF, so every email is logged in the email log.
    - `POST /jobs/overdue-reminders` is for Cloud Scheduler. It is public but needs the `X-Job-Token` header to match `JOBS_TOKEN` (at least 32 characters). Without a configured token the endpoint does not exist (404). Suggested schedule: daily at 09:00 in the company's time zone.
    - A MySQL named lock keeps two runs from overlapping; the second gets `409 JOB_RUNNING`. Each run is audited as `JOB_RUN` (module `JOBS`) with its counts: by the scheduler (no user) or by the administrator who pressed the button.
    - *Settings → Overdue Reminders* shows the schedule, whether email and the scheduler are set up, the last run, and every overdue invoice with what the next run will do. *Send due reminders now* runs it on demand and lists any failures.
  - **Dialogs:** Material caps dialogs at 560px, which clipped the wider payment and credit-note dialogs. The app now defaults dialogs to a 94vw maximum, and each dialog sets its own width.

- *As built in step 14 (financial scenarios, regression check, deployment docs):*
  - **Scenarios:** `palmo-events-api/test/financial-scenarios.e2e-spec.ts` runs the brief's 12 critical scenarios end to end, with every expected amount worked out by hand.
  - **Fix found by scenario 5–7:** each payment's tax share (D7) was rounded on its own, so an invoice paid in parts could record a cent less tax collected than charged. A payment's share is now the tax on everything received so far (net of refunds and transfers), less what earlier payments already hold, kept between 0 and the amount. A fully paid invoice now collects exactly its tax total. Payments moved to a revision use the same running method. Refunds already took exact shares.
  - **Regression:** all suites pass (API 212 unit and 112 e2e, web 96). The public site was checked on this branch, and the invoicing commits never touched its content or pages.
  - **Docs:** `palmo-events-api/docs/DEPLOYMENT.md` covers local setup, every environment variable, migrations, Cloud Run, Cloud SQL, the private bucket, Secret Manager, the single-site load balancer, the scheduler, smoke tests and operations. [`02-implementation-summary.md`](02-implementation-summary.md) lists what was built: tables, all 108 endpoints, routes, tests and limitations.

---

## 3. Entity relationship design

```mermaid
erDiagram
  roles ||--o{ users : has
  users ||--o{ refresh_tokens : owns
  users ||--o{ password_reset_tokens : owns

  customers ||--o{ business_transactions : places
  customers ||--o{ invoices : billed
  customers ||--o{ payments : pays

  product_categories ||--o{ products : groups
  tax_categories ||--o{ products : classifies

  tax_jurisdictions ||--o{ tax_rates : defines
  tax_rates ||--o{ tax_rate_categories : "applies to"
  tax_categories ||--o{ tax_rate_categories : "taxed by"

  business_transactions ||--o{ invoices : "has (revisions)"
  invoices ||--o{ invoice_items : contains
  invoice_items ||--o{ invoice_item_taxes : "tax snapshot"
  invoices ||--o{ invoice_revisions : "snapshots"
  invoices ||--o{ credit_notes : "corrected by"
  credit_notes ||--o{ credit_note_items : contains
  invoices ||--o{ payments : "settled by"
  payments ||--o{ payment_adjustments : "refunded/reversed by"
  invoices |o--o| invoices : "revises"

  documents }o--|| users : "uploaded by"
  email_logs }o--|| users : "sent by"
  audit_logs }o--o| users : "performed by"
```

### Table summary

All tables have `id`, `created_at`, `updated_at` (UTC). Master data also has `created_by`, `updated_by` and `deleted_at` (soft delete). Financial tables have **no cascading deletes**: all FKs are `ON DELETE RESTRICT`.

| Table | Key columns / constraints |
|---|---|
| `roles` | `code` UNIQUE (`ADMIN`, `USER`) |
| `users` | brief's fields; `email` UNIQUE; `failed_login_count`, `locked_until` |
| `refresh_tokens` | `token_hash` UNIQUE, `family_id`, `expires_at`, `revoked_at`, `replaced_by_id`, `ip`, `user_agent` |
| `password_reset_tokens` | `token_hash` UNIQUE, `expires_at`, `used_at` |
| `customers` | brief's fields; `customer_code` UNIQUE (`CUST-000123`); `is_tax_exempt`, `tax_exempt_certificate_doc_id`; indexes on email, phone, names |
| `product_categories` | `name` UNIQUE, `sort_order`, `is_active`; seeded with your categories |
| `products` | brief's fields; `product_code` UNIQUE; `tax_category_id`; `cost_price` (stripped from responses for non-admins) |
| `tax_categories` | `RENTAL`, `SALE`, `SERVICE`, `LABOR`, `DELIVERY`, `EXEMPT` (editable) |
| `tax_jurisdictions` | `level` (STATE/COUNTY/CITY/SPECIAL), state, county, city |
| `tax_rates` | `jurisdiction_id`, `rate DECIMAL(7,4)`, `effective_from`, `effective_to`, `is_active`; index on (jurisdiction, dates) |
| `tax_rate_categories` | which rates apply to which tax categories (the applicability matrix) |
| `company_settings` | single row: legal and contact details, logo doc, numbering format, default terms, payment instructions, bank details, policies, currency, timezone, rounding |
| `number_sequences` | UNIQUE(`scope`, `year`), `next_value`; row-locked on use |
| `business_transactions` | brief's fields; `transaction_number` UNIQUE; closure fields; `reopened_at/by/reason` |
| `invoices` | `invoice_number` UNIQUE NULL (drafts); `status`, `payment_status`; `revision_no`, `revises_invoice_id`; bill-to **snapshot** columns; `company_snapshot` JSON; event, delivery and pickup fields; all totals; cached `amount_paid`, `amount_refunded`, `credit_total`, `balance_due`; `version` (optimistic lock); `issued_at/by`, `cancelled_at/by/reason`. Indexes: (status, payment_status), (customer_id), (issue_date), (due_date) |
| `invoice_items` | `line_no`; nullable `product_id`; **snapshot** of code, name, description, unit, unit price, tax category; `quantity`; discount type, value and amount; `line_subtotal`, `taxable_amount`, `tax_amount`, `line_total`; `item_notes` |
| `invoice_item_taxes` | the brief's `invoice_taxes`: `tax_rate_id` + snapshot of name, jurisdiction and rate; `taxable_amount`, `tax_amount` |
| `invoice_revisions` | `invoice_id`, `revision_no`, `action`, full JSON snapshot, `reason`, `created_by` |
| `credit_notes`, `credit_note_items` | `credit_note_number` UNIQUE; mirrors invoice item and tax snapshot structure |
| `payments` | brief's fields; `payment_reference` UNIQUE, `idempotency_key` UNIQUE, `is_deposit`, `tax_portion`; indexes on (invoice_id), (payment_date), (method) |
| `payment_adjustments` | `payment_id`, `type`, `amount`, `tax_portion`, `reason`, `external_reference`, `processed_by` |
| `documents` | `owner_type` / `owner_id`, `doc_type`, `bucket`, `object_name`, `file_name`, `mime_type`, `size_bytes`, `sha256`, `is_financial` (financial docs can't be deleted) |
| `email_logs` | `template`, `to`, `cc`, `subject`, `related_type/id`, `status`, `attempt`, `provider_message_id`, `error`, `sent_at` |
| `audit_logs` | brief's fields + `request_id`; BIGINT id; insert-only |

---

## 4. Proposed backend structure (`palmo-events-api`)

```
src/
├── main.ts                      # prefix api/palmo-events/v1, Swagger at /api/docs, helmet, CORS allowlist
├── app.module.ts
├── config/                      # typed config + Joi validation of env vars
├── database/
│   ├── data-source.ts           # CLI data source (migrations), synchronize: false always
│   ├── migrations/
│   └── seeds/                   # roles, admin, categories, tax categories, company settings
├── common/
│   ├── decorators/              # @Public @Roles @CurrentUser @Audit
│   ├── guards/                  # JwtAuthGuard (global), RolesGuard (global)
│   ├── filters/                 # AllExceptionsFilter -> consistent error body
│   ├── interceptors/            # response envelope, request logging, audit, timeout
│   ├── dto/                     # ApiResponse<T>, PaginatedResponse<T>, PageQueryDto
│   ├── money/                   # Decimal transformer, rounding, formatters
│   ├── numbering/               # NumberSequenceService (FOR UPDATE)
│   └── utils/
├── infrastructure/
│   ├── logger/                  # Winston (console JSON prod / rotate files local)
│   ├── storage/                 # GcsStorageService (upload, signed URL, validate)
│   ├── mail/                    # MailService + templates/ (9 templates)
│   └── pdf/                     # InvoicePdfRenderer, ReceiptPdfRenderer (pdfkit)
└── modules/
    ├── auth/  users/  roles/
    ├── customers/
    ├── product-categories/  products/
    ├── taxes/                   # categories, jurisdictions, rates, TaxCalculatorService
    ├── company-settings/
    ├── invoices/                # InvoiceCalculatorService (pure, heavily unit-tested),
    │                            # InvoiceLifecycleService, revisions, credit-notes
    ├── payments/                # PaymentService, adjustments, receipts
    ├── transactions/            # BusinessTransaction lifecycle + closure rules
    ├── documents/
    ├── email-logs/
    ├── reports/                 # aggregation queries + exporters (csv/xlsx)
    ├── dashboard/
    ├── audit-logs/
    └── jobs/                    # overdue marker + reminder emails (Cloud Scheduler -> endpoint)
```

Each module follows the same layering: `controller` (HTTP only) → `service` (business rules, DB transaction boundaries via `DataSource.transaction`) → TypeORM `Repository`.

---

## 5. Proposed frontend structure (inside `palmo/events`)

The new screens live **inside the existing `/admin` shell**. That shell becomes the back office, and its nav is filtered by role. The public site is untouched.

```
src/
├── environments/                        # NEW: environment.ts / environment.development.ts (apiBaseUrl)
└── app/
    ├── core/
    │   ├── auth/                         # REAL AuthService (signals), token store, refresh flow
    │   ├── guards/                       # authGuard, roleGuard(['ADMIN']); adminGuard -> real check
    │   ├── interceptors/                 # authInterceptor (bearer + 401 refresh), errorInterceptor (register it)
    │   └── api/                          # typed clients per resource + shared models
    ├── shared/
    │   ├── components/                   # data-table (server paging), confirm-dialog, status-badge,
    │   │                                 #   money-input, date-range-filter, page-header, kpi-card
    │   └── pipes/                        # money (currency from settings), businessDate (tz)
    └── features/
        ├── auth/                         # login, forgot-password, reset-password, profile
        └── admin/
            ├── (existing: dashboard, event-management, event-form, gallery-upload, pricing-management)
            ├── finance-dashboard/
            ├── customers/                # list, form, detail (invoices, payments, balances)
            ├── products/                 # list, form, categories
            ├── invoices/
            │   ├── invoice-list/
            │   ├── invoice-editor/       # reactive FormArray; line-items-grid (CDK drag reorder),
            │   │                         #   customer-picker, product-picker, quick-add-product dialog,
            │   │                         #   totals-panel (server /calculate preview)
            │   ├── invoice-detail/       # actions: issue, send, cancel, revise, credit note, PDF, history
            │   └── invoice-preview/
            │   # As built in step 8: lines reorder with up/down buttons (no CDK drag; keyboard
            │   # friendly, no new dependency); pickers are mat-autocomplete inside the editor;
            │   # the preview prints from the browser until PDFs arrive in step 9; "Sent" and
            │   # PDF/email actions also wait for step 9. USER home is now /admin/invoices.
            ├── payments/                 # ADMIN
            ├── transactions/             # ADMIN
            ├── taxes/                    # ADMIN
            ├── reports/                  # ADMIN
            ├── users/                    # ADMIN
            ├── company-settings/         # ADMIN
            └── audit-logs/               # ADMIN
```

### Routes
The brief suggests `/palmo-events/...`. On a site that already *is* Palmo Events, I recommend extending the existing `/admin` area instead:

| Route | Roles |
|---|---|
| `/login`, `/forgot-password`, `/reset-password` | public |
| `/admin` (finance dashboard for ADMIN, quick links for USER) | any signed-in |
| `/admin/customers`, `/new`, `/:id`, `/:id/edit` | ADMIN, USER |
| `/admin/products`, `/new`, `/:id/edit` | ADMIN, USER |
| `/admin/invoices`, `/new`, `/:id`, `/:id/edit`, `/:id/preview` | ADMIN, USER |
| `/admin/payments`, `/admin/transactions`, `/admin/taxes`, `/admin/reports`, `/admin/users`, `/admin/settings`, `/admin/audit-logs` | ADMIN |
| existing `/admin/events…`, `/admin/pricing`, `/admin/upload-gallery/:id` | ADMIN |

---

## 6. API contract

Base path: `/api/palmo-events/v1`. Swagger UI at `/api/docs` (enabled by `SWAGGER_ENABLED`; on in dev, off by default in prod).

**Envelope** (keeps your existing `ApiResponse<T>` shape):
```json
{ "success": true, "message": "Invoice issued", "data": { }, "meta": { "page": 1, "pageSize": 25, "total": 312 } }
{ "success": false, "message": "Validation failed", "error": "VALIDATION_ERROR", "details": [ { "field": "items[2].quantity", "message": "must be > 0" } ], "requestId": "…" }
```
**List queries:** `?page=1&pageSize=25&sort=-issueDate&search=…&<filters>`. `pageSize` is capped at 100.

I'll implement every endpoint in the brief's Phase 16. Additions and changes:

| Endpoint | Why |
|---|---|
| `POST /invoices/calculate` | Server-side totals for live preview (D6) |
| `POST /invoices/:id/duplicate` | Fast re-quoting of repeat events |
| `POST /invoices/:id/credit-notes`, `GET /credit-notes`, `GET /credit-notes/:id/pdf` | D4 |
| `POST /invoices/:id/revise` | Voids the original and returns the new draft revision (D4) |
| `DELETE /invoices/:id` | **Drafts only**; issued invoices return `409` |
| `PATCH /products/:id/status` | ADMIN deactivate/activate; `DELETE` is a soft delete, refused when referenced |
| `GET /tax-categories`, `/tax-jurisdictions` (+ CRUD, ADMIN) | Tax model (§3) |
| `POST /payments/:id/send-receipt` | Resend a receipt |
| `POST /documents` (multipart), `GET /documents/:id/download` (302 to a 5-minute signed URL) | GCS without public buckets |
| `GET /email-logs` (ADMIN) | Delivery history |
| `GET /reports/{name}/export?format=csv|xlsx` | Server-side exports |
| `POST /jobs/overdue-reminders` (scheduler-auth) | Daily overdue status and reminders via Cloud Scheduler |

**Authorization matrix** (enforced by `@Roles()` on the API; Angular only mirrors it):

| Capability | USER | ADMIN |
|---|:-:|:-:|
| Customers: create, edit, view | ✓ | ✓ |
| Products: create, edit | ✓ | ✓ |
| Products: deactivate, delete; see `cost_price` | | ✓ |
| Invoices: create, edit draft, issue, PDF, send | ✓ (own + shared*) | ✓ (all) |
| Invoices: cancel, revise, credit note | | ✓ |
| Payments, refunds, adjustments | | ✓ |
| Transactions close/reopen | | ✓ |
| Taxes, company settings, users, reports, audit logs | | ✓ |

\* "Invoices they are authorized to access": **by default USERs see all invoices** (small team). It's a one-line policy switch to restrict to `created_by = me`.

---

## 7. Development sequence

Each step ends with: build passes, tests pass, migrations run against a clean MySQL, permissions verified, and the existing site still works.

| # | Deliverable | Repo |
|---|---|---|
| 1 | ✅ This assessment | web |
| 2 | API scaffold: config validation, data source, migrations runner, Winston, exception filter, response envelope, Swagger, health check, Dockerfile, `.env.example` | api |
| 3 | Auth: users, roles, refresh tokens, password reset, guards, seed ADMIN, audit interceptor + `audit_logs` | api |
| 4 | Frontend auth: environments, real AuthService, interceptors, login/reset screens, guards, role-filtered admin nav | web |
| 5 | Company settings, customers, product categories, products, tax categories (API + UI) | both |
| 6 | **Money and tax core:** decimal helpers, `TaxCalculatorService`, `InvoiceCalculatorService`, with exhaustive unit tests *before* any invoice UI. Also the tax jurisdictions and dated rates (tables, ADMIN API, `TaxRateResolver`), so step 7 can price real invoices | api |
| 7 | Invoices: drafts, `/calculate`, issue (numbering), cancel, revise, credit notes, history | api |
| 8 | Invoice editor UI (FormArray grid, pickers, quick-add, live totals), list, detail, preview | web |
| 9 | ✅ GCS storage, documents, PDF (invoice, credit note; receipts move to step 10), Nodemailer + email log + 9 templates, plus web actions | both |
| 10 | ✅ Payments + adjustments + receipts; business transactions + closure/reopen rules (API + UI) | both |
| 11 | ✅ Tax jurisdictions and rates UI (the API exists from step 6); tax reports (accrual vs cash) | both |
| 12 | ✅ Reports + CSV/XLSX export; finance dashboard + charts | both |
| 13 | ✅ Audit-log viewer, user admin UI, overdue job | both |
| 14 | ✅ E2E financial scenario tests (the brief's 12 scenarios), regression check of the public site, deployment docs | both |

Steps 1–10 make a usable invoicing system. Steps 11–14 complete the brief.

---

## 8. Conflicts and risks found

| # | Item | Resolution |
|---|---|---|
| C1 | No backend exists for the events app | D1: new `palmo-events-api` |
| C2 | `/admin` is open (`isAdmin = signal(true)`) | Replaced with real auth in step 4. Existing portfolio admin screens become ADMIN-only |
| C3 | The brief asks for moment-timezone; the frontend uses dayjs | moment-timezone on the backend only; dayjs + tz plugin on the frontend (D13) |
| C4 | Winston rotating files on Cloud Run | D11 |
| C5 | The brief's single invoice status list | D2 |
| C6 | "Transactions" naming collision | D8 |
| C7 | `palmo-invoice-api` / `palmo_rental` DB may hold live orders | Need your answer (Q2). If yes, I'll write a one-off import script |
| C8 | Cross-site refresh cookie | Needs the API and web on the same site (D10, Q3) |
| C9 | `netlify.toml` publishes a non-existent path | Leave or fix; it's unrelated to this feature |
| C10 | Zero existing frontend tests | New features ship with Vitest specs. I won't backfill tests for the portfolio |
| C11 | Tax rules | The app makes rates and taxability configurable per jurisdiction and date. **Which items are taxable in Texas, and at what rates, must be confirmed with your tax professional.** I won't seed real rates as fact, and the app isn't a substitute for tax advice |

---

## 9. Questions for you (only the essential ones)

1. **Backend location:** create a new repo `D:\projects\palmo\events-api` (recommended), or evolve `palmo-invoice-api`?
2. **Existing data:** is the `palmo-invoice-api` / `palmo_rental` database used in production with real customers or orders that must be migrated?
3. **Hosting:** Cloud Run for the API plus Cloud SQL for MySQL, on a domain that shares the site with the web app (for example `palmoevents.com` + `api.palmoevents.com`)? If you have the domain names, tell me.
4. **Invoice look:** should the PDF follow your current `palmo/invoice/invoice21.pdf` layout?

Defaults if you don't specify: 1 → new repo; 2 → no migration; 3 → Cloud Run + Cloud SQL, with the domain configured later via env; 4 → match `invoice21.pdf`.

---

## 10. Deferred (Next phase)

Quotations → invoice conversion, rental inventory availability and double-booking prevention, delivery/setup/pickup scheduling with staff assignment, expense and profitability tracking, online card payments (Stripe/Square), customer credit balances (overpayments), and a customer self-service portal. The schema already leaves room for these: `business_transactions` is the anchor, and `products.product_type = RENTAL` plus event and delivery dates are captured on every invoice.
