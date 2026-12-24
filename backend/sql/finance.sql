-- ============================================================
-- RFIPL - Finance Module
-- ------------------------------------------------------------
-- Self-contained double-entry accounting with deep integration hooks
-- into existing HRMS / inventory records (payroll, expense claims,
-- sales orders, invoices). All tables are prefixed fin_ so this file
-- can be applied to the live database without touching existing data.
--
-- Conventions (matching the rest of RFIPL):
--   * camelCase columns, BIGINT UNSIGNED ids, InnoDB utf8mb4
--   * createdAt / updatedAt / deletedAt soft-delete pattern
--   * DECIMAL(14,2) for money, INT basis points for tax rates
--   * openingBalance is signed: positive = debit, negative = credit
--   * Idempotent external posting via sourceModule + sourceId + sourceEvent
--
-- Usage:
--   mysql -h <host> -u <user> -p <database> < backend/sql/finance.sql
-- ============================================================

SET NAMES utf8mb4;

-- ------------------------------------------------------------
-- 1. MASTER / CONFIGURATION
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS fin_fiscal_years (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(50) NOT NULL,
    startDate DATE NOT NULL,
    endDate DATE NOT NULL,
    isLocked TINYINT(1) NOT NULL DEFAULT 0,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_fin_fiscal_year_name (name),
    KEY idx_fin_fiscal_year_dates (startDate, endDate)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fin_cost_centers (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    code VARCHAR(30) NOT NULL,
    name VARCHAR(150) NOT NULL,
    description TEXT NULL,
    isActive TINYINT(1) NOT NULL DEFAULT 1,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deletedAt DATETIME NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_fin_cost_center_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fin_accounts (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    code VARCHAR(30) NOT NULL,
    name VARCHAR(150) NOT NULL,
    accountType ENUM('asset', 'liability', 'equity', 'income', 'expense') NOT NULL,
    accountGroup VARCHAR(100) NULL,
    parentId BIGINT UNSIGNED NULL,
    isGroup TINYINT(1) NOT NULL DEFAULT 0,
    openingBalance DECIMAL(14,2) NOT NULL DEFAULT 0,
    currency VARCHAR(10) NOT NULL DEFAULT 'INR',
    gstApplicable TINYINT(1) NOT NULL DEFAULT 0,
    isActive TINYINT(1) NOT NULL DEFAULT 1,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deletedAt DATETIME NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_fin_account_code (code),
    KEY idx_fin_account_type (accountType),
    KEY idx_fin_account_parent (parentId),
    CONSTRAINT fk_fin_account_parent
        FOREIGN KEY (parentId) REFERENCES fin_accounts(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fin_tax_configs (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    taxType ENUM('gst', 'tds', 'cess') NOT NULL DEFAULT 'gst',
    code VARCHAR(50) NOT NULL,
    name VARCHAR(150) NOT NULL,
    rateBp INT UNSIGNED NOT NULL DEFAULT 0,
    accountId BIGINT UNSIGNED NULL,
    effectiveFrom DATE NULL,
    isActive TINYINT(1) NOT NULL DEFAULT 1,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_fin_tax_code (code),
    CONSTRAINT fk_fin_tax_account
        FOREIGN KEY (accountId) REFERENCES fin_accounts(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 2. DOUBLE-ENTRY JOURNALS & LEDGER
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS fin_journals (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    journalNumber VARCHAR(50) NOT NULL,
    journalDate DATE NOT NULL,
    fiscalYearId BIGINT UNSIGNED NULL,
    journalType ENUM(
        'journal', 'payment', 'receipt', 'contra', 'sales', 'purchase',
        'credit_note', 'debit_note', 'payroll', 'expense'
    ) NOT NULL DEFAULT 'journal',
    description TEXT NULL,
    referenceNo VARCHAR(100) NULL,
    costCenterId BIGINT UNSIGNED NULL,
    totalDebit DECIMAL(14,2) NOT NULL DEFAULT 0,
    totalCredit DECIMAL(14,2) NOT NULL DEFAULT 0,
    status ENUM('draft', 'posted', 'cancelled') NOT NULL DEFAULT 'draft',
    postedAt DATETIME NULL,
    createdBy BIGINT UNSIGNED NULL,
    postedBy BIGINT UNSIGNED NULL,
    sourceModule VARCHAR(50) NULL,
    sourceId BIGINT UNSIGNED NULL,
    sourceEvent VARCHAR(80) NULL,
    sourceJson JSON NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deletedAt DATETIME NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_fin_journal_number (journalNumber),
    UNIQUE KEY uq_fin_journal_source (sourceModule, sourceId, sourceEvent),
    KEY idx_fin_journal_date_status (journalDate, status),
    KEY idx_fin_journal_type (journalType),
    CONSTRAINT fk_fin_journal_fiscal_year
        FOREIGN KEY (fiscalYearId) REFERENCES fin_fiscal_years(id) ON DELETE SET NULL,
    CONSTRAINT fk_fin_journal_cost_center
        FOREIGN KEY (costCenterId) REFERENCES fin_cost_centers(id) ON DELETE SET NULL,
    CONSTRAINT fk_fin_journal_created_by
        FOREIGN KEY (createdBy) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_fin_journal_posted_by
        FOREIGN KEY (postedBy) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fin_journal_lines (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    journalId BIGINT UNSIGNED NOT NULL,
    accountId BIGINT UNSIGNED NOT NULL,
    costCenterId BIGINT UNSIGNED NULL,
    debit DECIMAL(14,2) NOT NULL DEFAULT 0,
    credit DECIMAL(14,2) NOT NULL DEFAULT 0,
    narration VARCHAR(300) NULL,
    gstRateBp INT UNSIGNED NULL,
    gstAmount DECIMAL(14,2) NOT NULL DEFAULT 0,
    hsnSac VARCHAR(20) NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_fin_journal_line_journal (journalId),
    KEY idx_fin_journal_line_account (accountId),
    CONSTRAINT fk_fin_journal_line_journal
        FOREIGN KEY (journalId) REFERENCES fin_journals(id) ON DELETE CASCADE,
    CONSTRAINT fk_fin_journal_line_account
        FOREIGN KEY (accountId) REFERENCES fin_accounts(id),
    CONSTRAINT fk_fin_journal_line_cost_center
        FOREIGN KEY (costCenterId) REFERENCES fin_cost_centers(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Posted-only ledger entries. Written on journal post, removed on cancel.
CREATE TABLE IF NOT EXISTS fin_ledger_entries (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    journalId BIGINT UNSIGNED NOT NULL,
    journalLineId BIGINT UNSIGNED NOT NULL,
    accountId BIGINT UNSIGNED NOT NULL,
    costCenterId BIGINT UNSIGNED NULL,
    fiscalYearId BIGINT UNSIGNED NULL,
    entryDate DATE NOT NULL,
    debit DECIMAL(14,2) NOT NULL DEFAULT 0,
    credit DECIMAL(14,2) NOT NULL DEFAULT 0,
    sourceModule VARCHAR(50) NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_fin_ledger_account_date (accountId, entryDate),
    KEY idx_fin_ledger_date (entryDate),
    KEY idx_fin_ledger_cost_center (costCenterId),
    KEY idx_fin_ledger_journal (journalId),
    CONSTRAINT fk_fin_ledger_journal
        FOREIGN KEY (journalId) REFERENCES fin_journals(id) ON DELETE CASCADE,
    CONSTRAINT fk_fin_ledger_line
        FOREIGN KEY (journalLineId) REFERENCES fin_journal_lines(id) ON DELETE CASCADE,
    CONSTRAINT fk_fin_ledger_account
        FOREIGN KEY (accountId) REFERENCES fin_accounts(id),
    CONSTRAINT fk_fin_ledger_cost_center
        FOREIGN KEY (costCenterId) REFERENCES fin_cost_centers(id) ON DELETE SET NULL,
    CONSTRAINT fk_fin_ledger_fiscal_year
        FOREIGN KEY (fiscalYearId) REFERENCES fin_fiscal_years(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 3. RECEIVABLES (AR) & PAYABLES (AP)
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS fin_receivables (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    documentNumber VARCHAR(50) NOT NULL,
    documentDate DATE NOT NULL,
    dueDate DATE NOT NULL,
    customerId BIGINT UNSIGNED NULL,
    customerName VARCHAR(200) NOT NULL,
    customerGstin VARCHAR(50) NULL,
    salesOrderId BIGINT UNSIGNED NULL,
    fiscalYearId BIGINT UNSIGNED NULL,
    costCenterId BIGINT UNSIGNED NULL,
    currency VARCHAR(10) NOT NULL DEFAULT 'INR',
    taxableAmount DECIMAL(14,2) NOT NULL DEFAULT 0,
    gstAmount DECIMAL(14,2) NOT NULL DEFAULT 0,
    totalAmount DECIMAL(14,2) NOT NULL DEFAULT 0,
    receivedAmount DECIMAL(14,2) NOT NULL DEFAULT 0,
    balanceAmount DECIMAL(14,2) NOT NULL DEFAULT 0,
    status ENUM('draft', 'posted', 'partially_paid', 'paid', 'overdue', 'cancelled') NOT NULL DEFAULT 'draft',
    gstBreakdownJson JSON NULL,
    journalId BIGINT UNSIGNED NULL,
    sourceModule VARCHAR(50) NULL,
    sourceId BIGINT UNSIGNED NULL,
    notes TEXT NULL,
    createdBy BIGINT UNSIGNED NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deletedAt DATETIME NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_fin_receivable_number (documentNumber),
    UNIQUE KEY uq_fin_receivable_source (sourceModule, sourceId),
    KEY idx_fin_receivable_customer (customerId),
    KEY idx_fin_receivable_due (dueDate, status),
    CONSTRAINT fk_fin_receivable_fiscal_year
        FOREIGN KEY (fiscalYearId) REFERENCES fin_fiscal_years(id) ON DELETE SET NULL,
    CONSTRAINT fk_fin_receivable_cost_center
        FOREIGN KEY (costCenterId) REFERENCES fin_cost_centers(id) ON DELETE SET NULL,
    CONSTRAINT fk_fin_receivable_journal
        FOREIGN KEY (journalId) REFERENCES fin_journals(id) ON DELETE SET NULL,
    CONSTRAINT fk_fin_receivable_created_by
        FOREIGN KEY (createdBy) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fin_receivable_payments (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    receiptNumber VARCHAR(50) NOT NULL,
    receivableId BIGINT UNSIGNED NOT NULL,
    paymentDate DATE NOT NULL,
    amount DECIMAL(14,2) NOT NULL,
    paymentMethod ENUM('cash', 'bank_transfer', 'upi', 'cheque', 'card', 'adjustment') NOT NULL DEFAULT 'bank_transfer',
    referenceNumber VARCHAR(100) NULL,
    bankAccountId BIGINT UNSIGNED NULL,
    remarks TEXT NULL,
    receivedBy BIGINT UNSIGNED NULL,
    journalId BIGINT UNSIGNED NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_fin_receipt_number (receiptNumber),
    KEY idx_fin_receipt_receivable (receivableId),
    CONSTRAINT fk_fin_receipt_receivable
        FOREIGN KEY (receivableId) REFERENCES fin_receivables(id) ON DELETE CASCADE,
    CONSTRAINT fk_fin_receipt_bank_account
        FOREIGN KEY (bankAccountId) REFERENCES fin_accounts(id) ON DELETE SET NULL,
    CONSTRAINT fk_fin_receipt_received_by
        FOREIGN KEY (receivedBy) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_fin_receipt_journal
        FOREIGN KEY (journalId) REFERENCES fin_journals(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fin_payables (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    documentNumber VARCHAR(50) NOT NULL,
    documentDate DATE NOT NULL,
    dueDate DATE NOT NULL,
    supplierId BIGINT UNSIGNED NULL,
    supplierName VARCHAR(200) NOT NULL,
    supplierGstin VARCHAR(50) NULL,
    purchaseOrderId BIGINT UNSIGNED NULL,
    fiscalYearId BIGINT UNSIGNED NULL,
    costCenterId BIGINT UNSIGNED NULL,
    currency VARCHAR(10) NOT NULL DEFAULT 'INR',
    taxableAmount DECIMAL(14,2) NOT NULL DEFAULT 0,
    gstAmount DECIMAL(14,2) NOT NULL DEFAULT 0,
    totalAmount DECIMAL(14,2) NOT NULL DEFAULT 0,
    paidAmount DECIMAL(14,2) NOT NULL DEFAULT 0,
    balanceAmount DECIMAL(14,2) NOT NULL DEFAULT 0,
    status ENUM('draft', 'posted', 'partially_paid', 'paid', 'overdue', 'cancelled') NOT NULL DEFAULT 'draft',
    gstBreakdownJson JSON NULL,
    journalId BIGINT UNSIGNED NULL,
    sourceModule VARCHAR(50) NULL,
    sourceId BIGINT UNSIGNED NULL,
    notes TEXT NULL,
    createdBy BIGINT UNSIGNED NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deletedAt DATETIME NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_fin_payable_number (documentNumber),
    UNIQUE KEY uq_fin_payable_source (sourceModule, sourceId),
    KEY idx_fin_payable_supplier (supplierId),
    KEY idx_fin_payable_due (dueDate, status),
    CONSTRAINT fk_fin_payable_fiscal_year
        FOREIGN KEY (fiscalYearId) REFERENCES fin_fiscal_years(id) ON DELETE SET NULL,
    CONSTRAINT fk_fin_payable_cost_center
        FOREIGN KEY (costCenterId) REFERENCES fin_cost_centers(id) ON DELETE SET NULL,
    CONSTRAINT fk_fin_payable_journal
        FOREIGN KEY (journalId) REFERENCES fin_journals(id) ON DELETE SET NULL,
    CONSTRAINT fk_fin_payable_created_by
        FOREIGN KEY (createdBy) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fin_payable_payments (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    paymentNumber VARCHAR(50) NOT NULL,
    payableId BIGINT UNSIGNED NOT NULL,
    paymentDate DATE NOT NULL,
    amount DECIMAL(14,2) NOT NULL,
    paymentMethod ENUM('cash', 'bank_transfer', 'upi', 'cheque', 'card', 'adjustment') NOT NULL DEFAULT 'bank_transfer',
    referenceNumber VARCHAR(100) NULL,
    bankAccountId BIGINT UNSIGNED NULL,
    remarks TEXT NULL,
    paidBy BIGINT UNSIGNED NULL,
    journalId BIGINT UNSIGNED NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_fin_payment_number (paymentNumber),
    KEY idx_fin_payment_payable (payableId),
    CONSTRAINT fk_fin_payment_payable
        FOREIGN KEY (payableId) REFERENCES fin_payables(id) ON DELETE CASCADE,
    CONSTRAINT fk_fin_payment_bank_account
        FOREIGN KEY (bankAccountId) REFERENCES fin_accounts(id) ON DELETE SET NULL,
    CONSTRAINT fk_fin_payment_paid_by
        FOREIGN KEY (paidBy) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_fin_payment_journal
        FOREIGN KEY (journalId) REFERENCES fin_journals(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 4. EXPENSE VOUCHERS, BUDGETS & TAX LEDGER
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS fin_expense_vouchers (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    voucherNumber VARCHAR(50) NOT NULL,
    expenseDate DATE NOT NULL,
    expenseCategoryId BIGINT UNSIGNED NULL,
    accountId BIGINT UNSIGNED NULL,
    costCenterId BIGINT UNSIGNED NULL,
    employeeId BIGINT UNSIGNED NULL,
    amount DECIMAL(14,2) NOT NULL,
    gstAmount DECIMAL(14,2) NOT NULL DEFAULT 0,
    totalAmount DECIMAL(14,2) NOT NULL,
    paymentMethod ENUM('cash', 'bank_transfer', 'upi', 'cheque', 'card', 'reimbursement') NOT NULL DEFAULT 'bank_transfer',
    description TEXT NOT NULL,
    status ENUM('draft', 'pending_approval', 'approved', 'rejected', 'posted', 'cancelled') NOT NULL DEFAULT 'draft',
    approvedBy BIGINT UNSIGNED NULL,
    approvedAt DATETIME NULL,
    journalId BIGINT UNSIGNED NULL,
    sourceModule VARCHAR(50) NULL,
    sourceId BIGINT UNSIGNED NULL,
    createdBy BIGINT UNSIGNED NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deletedAt DATETIME NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_fin_expense_voucher_number (voucherNumber),
    UNIQUE KEY uq_fin_expense_voucher_source (sourceModule, sourceId),
    KEY idx_fin_expense_voucher_status (status),
    KEY idx_fin_expense_voucher_date (expenseDate),
    CONSTRAINT fk_fin_expense_voucher_category
        FOREIGN KEY (expenseCategoryId) REFERENCES expense_categories(id) ON DELETE SET NULL,
    CONSTRAINT fk_fin_expense_voucher_account
        FOREIGN KEY (accountId) REFERENCES fin_accounts(id) ON DELETE SET NULL,
    CONSTRAINT fk_fin_expense_voucher_cost_center
        FOREIGN KEY (costCenterId) REFERENCES fin_cost_centers(id) ON DELETE SET NULL,
    CONSTRAINT fk_fin_expense_voucher_employee
        FOREIGN KEY (employeeId) REFERENCES employees(id) ON DELETE SET NULL,
    CONSTRAINT fk_fin_expense_voucher_approved_by
        FOREIGN KEY (approvedBy) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_fin_expense_voucher_journal
        FOREIGN KEY (journalId) REFERENCES fin_journals(id) ON DELETE SET NULL,
    CONSTRAINT fk_fin_expense_voucher_created_by
        FOREIGN KEY (createdBy) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fin_budgets (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(150) NOT NULL,
    fiscalYearId BIGINT UNSIGNED NOT NULL,
    costCenterId BIGINT UNSIGNED NULL,
    accountId BIGINT UNSIGNED NULL,
    amount DECIMAL(14,2) NOT NULL,
    alertThresholdPct DECIMAL(5,2) NOT NULL DEFAULT 80.00,
    isActive TINYINT(1) NOT NULL DEFAULT 1,
    createdBy BIGINT UNSIGNED NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deletedAt DATETIME NULL,
    PRIMARY KEY (id),
    KEY idx_fin_budget_fiscal_year (fiscalYearId),
    KEY idx_fin_budget_account (accountId),
    CONSTRAINT fk_fin_budget_fiscal_year
        FOREIGN KEY (fiscalYearId) REFERENCES fin_fiscal_years(id),
    CONSTRAINT fk_fin_budget_cost_center
        FOREIGN KEY (costCenterId) REFERENCES fin_cost_centers(id) ON DELETE SET NULL,
    CONSTRAINT fk_fin_budget_account
        FOREIGN KEY (accountId) REFERENCES fin_accounts(id) ON DELETE SET NULL,
    CONSTRAINT fk_fin_budget_created_by
        FOREIGN KEY (createdBy) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fin_tax_transactions (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    taxConfigId BIGINT UNSIGNED NOT NULL,
    journalId BIGINT UNSIGNED NULL,
    journalLineId BIGINT UNSIGNED NULL,
    transactionDate DATE NOT NULL,
    direction ENUM('input', 'output', 'tds_deducted') NOT NULL,
    taxableAmount DECIMAL(14,2) NOT NULL DEFAULT 0,
    taxAmount DECIMAL(14,2) NOT NULL DEFAULT 0,
    partyName VARCHAR(200) NULL,
    partyGstin VARCHAR(50) NULL,
    documentNumber VARCHAR(50) NULL,
    filingPeriod VARCHAR(20) NULL,
    isFiled TINYINT(1) NOT NULL DEFAULT 0,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_fin_tax_txn_date (transactionDate),
    KEY idx_fin_tax_txn_config (taxConfigId),
    KEY idx_fin_tax_txn_period (filingPeriod),
    CONSTRAINT fk_fin_tax_txn_config
        FOREIGN KEY (taxConfigId) REFERENCES fin_tax_configs(id),
    CONSTRAINT fk_fin_tax_txn_journal
        FOREIGN KEY (journalId) REFERENCES fin_journals(id) ON DELETE SET NULL,
    CONSTRAINT fk_fin_tax_txn_line
        FOREIGN KEY (journalLineId) REFERENCES fin_journal_lines(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 5. DEFAULT REFERENCE DATA (idempotent)
-- ------------------------------------------------------------

INSERT IGNORE INTO fin_fiscal_years (name, startDate, endDate) VALUES
('2024-2025', '2024-04-01', '2025-03-31'),
('2025-2026', '2025-04-01', '2026-03-31'),
('2026-2027', '2026-04-01', '2027-03-31'),
('2027-2028', '2027-04-01', '2028-03-31');

INSERT IGNORE INTO fin_cost_centers (code, name, description) VALUES
('GEN', 'General', 'Unallocated / company-wide costs'),
('ADMIN', 'Administration', 'Corporate and administrative overheads'),
('HR', 'Human Resources', 'HR and payroll costs'),
('PROD', 'Production', 'Manufacturing and plant operations'),
('SALES', 'Sales & Marketing', 'Sales, dispatch and marketing costs'),
('ACCTS', 'Accounts & Finance', 'Finance and compliance costs');

-- Standard Indian Chart of Accounts. openingBalance > 0 = debit, < 0 = credit.
INSERT IGNORE INTO fin_accounts (code, name, accountType, accountGroup, isGroup, openingBalance) VALUES
('1000', 'Assets', 'asset', 'Assets', 1, 0),
('1100', 'Current Assets', 'asset', 'Current Assets', 1, 0),
('1110', 'Cash in Hand', 'asset', 'Cash & Bank', 0, 0),
('1120', 'Bank Accounts', 'asset', 'Cash & Bank', 0, 0),
('1130', 'Accounts Receivable', 'asset', 'Receivables', 0, 0),
('1140', 'GST Input Credit', 'asset', 'Tax Assets', 0, 0),
('1150', 'Advances & Prepayments', 'asset', 'Current Assets', 0, 0),
('1200', 'Fixed Assets', 'asset', 'Non-Current Assets', 1, 0),
('1210', 'Plant & Machinery', 'asset', 'Non-Current Assets', 0, 0),
('1220', 'Buildings', 'asset', 'Non-Current Assets', 0, 0),
('1230', 'Furniture & Fixtures', 'asset', 'Non-Current Assets', 0, 0),
('1240', 'Vehicles', 'asset', 'Non-Current Assets', 0, 0),
('1250', 'Accumulated Depreciation', 'asset', 'Non-Current Assets', 0, 0),
('2000', 'Liabilities', 'liability', 'Liabilities', 1, 0),
('2100', 'Current Liabilities', 'liability', 'Current Liabilities', 1, 0),
('2110', 'GST Output Liability', 'liability', 'Tax Liabilities', 0, 0),
('2115', 'Salary Payable', 'liability', 'Current Liabilities', 0, 0),
('2116', 'Employee Reimbursement Payable', 'liability', 'Current Liabilities', 0, 0),
('2120', 'TDS & Statutory Payable', 'liability', 'Tax Liabilities', 0, 0),
('2130', 'Accounts Payable', 'liability', 'Payables', 0, 0),
('2140', 'Advances from Customers', 'liability', 'Current Liabilities', 0, 0),
('2200', 'Long-Term Borrowings', 'liability', 'Non-Current Liabilities', 0, 0),
('3000', 'Equity', 'equity', 'Equity', 1, 0),
('3100', 'Owner Capital', 'equity', 'Equity', 0, 0),
('3200', 'Retained Earnings', 'equity', 'Equity', 0, 0),
('4000', 'Income', 'income', 'Income', 1, 0),
('4100', 'Sales Revenue', 'income', 'Operating Income', 0, 0),
('4200', 'Other Income', 'income', 'Non-Operating Income', 0, 0),
('5000', 'Expenses', 'expense', 'Expenses', 1, 0),
('5100', 'Cost of Goods Sold', 'expense', 'Direct Expenses', 0, 0),
('5200', 'Employee Benefit Expenses', 'expense', 'Indirect Expenses', 1, 0),
('5210', 'Salaries & Wages', 'expense', 'Employee Expenses', 0, 0),
('5220', 'Bonus & Incentives', 'expense', 'Employee Expenses', 0, 0),
('5230', 'PF & Statutory Contributions', 'expense', 'Employee Expenses', 0, 0),
('5300', 'Operating Expenses', 'expense', 'Indirect Expenses', 1, 0),
('5310', 'Travel & Conveyance', 'expense', 'Operating Expenses', 0, 0),
('5320', 'Office Supplies', 'expense', 'Operating Expenses', 0, 0),
('5330', 'Utilities & Power', 'expense', 'Operating Expenses', 0, 0),
('5340', 'Rent & Lease', 'expense', 'Operating Expenses', 0, 0),
('5350', 'Repairs & Maintenance', 'expense', 'Operating Expenses', 0, 0),
('5360', 'Freight & Logistics', 'expense', 'Operating Expenses', 0, 0),
('5370', 'Marketing & Advertising', 'expense', 'Operating Expenses', 0, 0),
('5390', 'Miscellaneous Expenses', 'expense', 'Operating Expenses', 0, 0);

-- Link parent groups after inserting flat seed rows (safe to re-run).
UPDATE fin_accounts SET parentId = (SELECT id FROM (SELECT id FROM fin_accounts WHERE code = '1000') x) WHERE code = '1100' AND parentId IS NULL;
UPDATE fin_accounts SET parentId = (SELECT id FROM (SELECT id FROM fin_accounts WHERE code = '1000') x) WHERE code = '1200' AND parentId IS NULL;
UPDATE fin_accounts SET parentId = (SELECT id FROM (SELECT id FROM fin_accounts WHERE code = '2000') x) WHERE code = '2100' AND parentId IS NULL;
UPDATE fin_accounts SET parentId = (SELECT id FROM (SELECT id FROM fin_accounts WHERE code = '3000') x) WHERE code IN ('3100', '3200') AND parentId IS NULL;
UPDATE fin_accounts SET parentId = (SELECT id FROM (SELECT id FROM fin_accounts WHERE code = '4000') x) WHERE code IN ('4100', '4200') AND parentId IS NULL;
UPDATE fin_accounts SET parentId = (SELECT id FROM (SELECT id FROM fin_accounts WHERE code = '5000') x) WHERE code IN ('5100', '5200', '5300') AND parentId IS NULL;
UPDATE fin_accounts SET parentId = (SELECT id FROM (SELECT id FROM fin_accounts WHERE code = '5200') x) WHERE code IN ('5210', '5220', '5230') AND parentId IS NULL;
UPDATE fin_accounts SET parentId = (SELECT id FROM (SELECT id FROM fin_accounts WHERE code = '5300') x) WHERE code LIKE '53__' AND code <> '5300' AND parentId IS NULL;
UPDATE fin_accounts SET parentId = (SELECT id FROM (SELECT id FROM fin_accounts WHERE code = '1100') x) WHERE code IN ('1110', '1120', '1130', '1140', '1150') AND parentId IS NULL;
UPDATE fin_accounts SET parentId = (SELECT id FROM (SELECT id FROM fin_accounts WHERE code = '1200') x) WHERE code LIKE '12__' AND code <> '1200' AND parentId IS NULL;
UPDATE fin_accounts SET parentId = (SELECT id FROM (SELECT id FROM fin_accounts WHERE code = '2100') x) WHERE code LIKE '21__' AND code <> '2100' AND parentId IS NULL;

INSERT IGNORE INTO fin_tax_configs (taxType, code, name, rateBp, accountId) VALUES
('gst', 'CGST9',  'Central GST 9%',   900,  (SELECT id FROM fin_accounts WHERE code = '2110')),
('gst', 'SGST9',  'State GST 9%',     900,  (SELECT id FROM fin_accounts WHERE code = '2110')),
('gst', 'IGST18', 'Integrated GST 18%', 1800, (SELECT id FROM fin_accounts WHERE code = '2110')),
('gst', 'GST18',  'GST 18%',          1800, (SELECT id FROM fin_accounts WHERE code = '2110')),
('gst', 'GST5',   'GST 5%',           500,  (SELECT id FROM fin_accounts WHERE code = '2110')),
('gst', 'GST12',  'GST 12%',          1200, (SELECT id FROM fin_accounts WHERE code = '2110')),
('gst', 'GST0',   'GST Exempt',       0,    (SELECT id FROM fin_accounts WHERE code = '2110')),
('tds', 'TDS192', 'TDS u/s 192 (Salary)', 1000, (SELECT id FROM fin_accounts WHERE code = '2120')),
('tds', 'TDS194J','TDS u/s 194J (Professional)', 1000, (SELECT id FROM fin_accounts WHERE code = '2120')),
('tds', 'TDS194C','TDS u/s 194C (Contractor)', 100, (SELECT id FROM fin_accounts WHERE code = '2120'));
