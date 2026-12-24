# RFIPL Finance Module

Full-stack finance module covering **core accounting**, **receivables & payables**, **expenses & budgets**, and **GST & statutory**, with deep integration into existing HRMS and sales records.

> **Status:** Files are written but `backend/sql/finance.sql` has **not** been applied to the configured MySQL database. Apply the SQL before starting or testing the finance APIs.

## Files added / changed

| Area | Files |
| --- | --- |
| Schema & seed | `backend/sql/finance.sql` |
| Posting engine | `backend/utils/financePosting.js` |
| Backend routes | `backend/routes/finance/*.js` (mounted at `/api/finance` in `backend/index.js`) |
| HRMS hooks | `backend/routes/payrollRoutes.js`, `backend/routes/expenseClaimsRoutes.js` |
| Frontend | `frontend/src/api/finance.js`, `frontend/src/pages/Finance.jsx`, `frontend/src/pages/Finance.module.css`, `frontend/src/pages/finance/*`, plus nav, icon, route and dashboard links in `App.jsx`, `Layout.jsx`, `Icon.jsx`, `Dashboard.jsx` |
| Postman | `backend/postman/RFIPL_Finance_API.postman_collection.json` |

## Applying the SQL

```bash
mysql -u <user> -p <database> < backend/sql/finance.sql
```

The migration is self-contained and idempotent:
- 15 `fin_*` tables created with `CREATE TABLE IF NOT EXISTS`; no existing tables are altered or dropped, and no existing rows are touched.
- Guarded FKs reference only `users(id)`, `employees(id)`, `expense_categories(id)` and other `fin_*` tables. `customerId`, `supplierId`, `salesOrderId`, `purchaseOrderId` and `invoiceId` are plain ID columns so the schema loads even if some sales/inventory tables are absent.
- Default fiscal years, cost centres, Indian standard Chart of Accounts and GST/TDS configs are seeded with `INSERT IGNORE`.

Money is stored in rupees as `DECIMAL(14,2)`; tax rates are basis points (`rateBp`, e.g. `1800` = 18%). `fin_accounts.openingBalance` is signed: positive = debit balance, negative = credit balance.

### Seeded account codes used by the posting engine

| Code | Account | Code | Account |
| --- | --- | --- | --- |
| `1110` | Cash | `4100` | Sales Revenue |
| `1120` | Bank | `5100` | COGS / Purchases |
| `1130` | Accounts Receivable | `5210` | Salaries & Wages |
| `1140` | GST Input Credit | `5310`–`5390` | Expense accounts (`5390` = Miscellaneous Expenses) |
| `2110` | GST Output Liability | `2115` | Salary Payable |
| `2120` | TDS & Statutory Payable | `2116` | Employee Reimbursement Payable |
| `2130` | Accounts Payable | | |

## Schema overview

| Table | Purpose |
| --- | --- |
| `fin_fiscal_years`, `fin_cost_centers` | Accounting periods (with `isLocked`) and cost centres |
| `fin_accounts` | Chart of Accounts (group/leaf, type, opening balance, GST flag) |
| `fin_tax_configs`, `fin_tax_transactions` | GST/TDS rate configs and posted tax input/output ledger |
| `fin_journals`, `fin_journal_lines` | Journal vouchers with double-entry lines and source tracking |
| `fin_ledger_entries` | Posted general ledger rows used by all reports |
| `fin_receivables`, `fin_receivable_payments` | Customer invoices/bills and receipts |
| `fin_payables`, `fin_payable_payments` | Supplier bills and payments |
| `fin_expense_vouchers` | Direct expense vouchers with approval workflow |
| `fin_budgets` | Budgets by fiscal year, account and cost centre with alert threshold |

All mutable tables carry `createdAt`, `updatedAt` and `deletedAt` (soft delete). Every `fin_journals` row may carry `sourceModule`, `sourceId`, `sourceEvent`, `sourceJson` for idempotent integration.

## API endpoints (`/api/finance`, JWT Bearer auth)

### Dashboard & reports
- `GET /dashboard` — cash balance, AR/AP outstanding & overdue, this-month P&L, active budgets, recent journals
- `GET /reports/trial-balance?asOn=YYYY-MM-DD`
- `GET /reports/profit-and-loss?from=&to=`
- `GET /reports/balance-sheet?asOn=`
- `GET /reports/cash-flow?from=&to=`
- `GET /reports/budget-vs-actual?fiscalYearId=`
- `GET /reports/gst-summary?from=&to=` — input credit, output tax, net payable

### Master data
- `GET|POST /accounts`, `GET|PUT|DELETE /accounts/:id` (delete blocked if ledger entries exist)
- `GET|POST|PUT|DELETE /cost-centers[/:id]`
- `GET|POST /fiscal-years`, `PATCH /fiscal-years/:id/lock` (`{ isLocked }`)

### Journals & ledger
- `GET /journals` (filters: `status`, `journalType`, `from`, `to`, `sourceModule`, `costCenterId`, `search`)
- `GET /journals/:id` — includes `lines`
- `POST /journals` — validates balanced debit = credit, at least 2 lines, unlocked fiscal year; `status: "draft" | "posted"`
- `POST /journals/:id/post` — posts draft to ledger and tax transactions
- `POST /journals/:id/cancel` — removes ledger/tax rows and marks cancelled
- `DELETE /journals/:id` — draft journals only
- `GET /ledger?accountId=|accountCode=|from=&to=&costCenterId=` — running balance when a single account is selected

### Receivables / Payables
- `GET|POST /receivables`, `GET|DELETE /receivables/:id`, `PATCH /receivables/:id/cancel`
- `POST /receivables/:id/payments` — creates receipt journal (Cash `1110` or Bank `1120` debit, AR `1130` credit), updates `receivedAmount`, `balanceAmount` and `status`
- `GET|POST /payables`, `GET|DELETE /payables/:id`, `PATCH /payables/:id/cancel`
- `POST /payables/:id/payments` — creates payment journal (AP `2130` debit, Cash/Bank credit), updates `paidAmount`, `balanceAmount` and `status`

Creating a posted receivable posts AR / Sales Revenue / GST Output Liability; creating a posted payable posts Expense (`5100` by default, configurable via `expenseAccountCode`) / GST Input Credit (`1140`) / AP (`2130`). GST lines also create `fin_tax_transactions` rows. Cancelling a document with receipts/payments is rejected.

### Expenses & budgets
- `GET|POST /expenses`, `GET|DELETE /expenses/:id`
- `PATCH /expenses/:id/approve` (`{ post: true }` approves and posts voucher)
- `PATCH /expenses/:id/reject`, `POST /expenses/:id/post`
- `GET /budgets?fiscalYearId=&costCenterId=&includeActuals=true`, `POST /budgets`, `PUT|DELETE /budgets/:id`

### GST & statutory
- `GET|POST /taxes/configs`, `PUT /taxes/configs/:id`
- `GET /taxes/transactions` (filters: `from`, `to`, `taxType`, `direction`, `filingPeriod`, `isFiled`)
- `PATCH /taxes/transactions/:id/file` (`{ isFiled, filingPeriod }`)

### Integrations
- `GET /integrations/status` — eligible vs posted counts by source module
- `POST /integrations/sync` — idempotent backfill for approved/locked payrolls, `accounts_approved` expense claims, and approved/completed sales orders
- `POST /integrations/payroll/:id`, `/expense-claim/:id`, `/sales-order/:id`, `/invoice/:id` — post a single source record

## Integration behaviour

| Source | Trigger | Journal lines | Source key |
| --- | --- | --- | --- |
| Payroll | `PATCH /api/payrolls/:id/status` when status becomes `approved` or `locked` | Dr `5210` gross; Cr `2120` deductions, Cr `2115` net | `payroll / id / payroll.approved` |
| Expense claim | `PATCH /api/expense-claims/:id/approve` when status becomes `accounts_approved` | Dr category-mapped expense account (`5390` default); Cr `2116` reimbursement payable | `expense_claims / id / accounts_approved` |
| Sales order | `/integrations/sales-order/:id` or `/integrations/sync`; also mirrors a row into `fin_receivables` | Dr `1130`; Cr `4100` taxable, Cr `2110` GST output | `sales_orders / id / order.approved` |
| Invoice | `/integrations/invoice/:id` (when an `invoices` table is present) | Dr `1130`; Cr `4100` taxable, Cr `2110` GST output | `invoices / id / invoice.created` |

`createJournal` checks the `(sourceModule, sourceId, sourceEvent)` key inside the posting transaction and returns the existing journal with `duplicate: true` on replay, so hooks and manual backfills never double-post. Hook failures in `payrollRoutes.js` and `expenseClaimsRoutes.js` are logged to the console and do not fail the HRMS response.

## Verification

1. Apply `backend/sql/finance.sql` (not yet done).
2. Start the backend and run `backend/postman/RFIPL_Finance_API.postman_collection.json`: run **Auth > Login**, then **Dashboard & Reports**, **Chart of Accounts**, **Journals**, **Receivables**, **Payables**, **Expenses**, **Budgets**, **GST & Statutory**, and **Integrations**.
3. Check `GET /reports/trial-balance` returns `isBalanced: true` after posting a test journal, and `GET /reports/gst-summary` shows matching input/output tax when GST lines are posted.
4. Re-run `POST /integrations/sync`; `created` should be `0` and `duplicates` should match the eligible source count.
5. Open `/finance` in the frontend and confirm the tabs load data and a new journal can be created and posted.

Verified so far: syntax checks (`node --check`) on all backend files, Postman collection JSON parsing, and frontend production build (see final report for exact status). **Live MySQL execution and end-to-end API calls were intentionally skipped** because the SQL file was not applied to the database.
