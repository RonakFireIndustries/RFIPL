// Double-entry posting engine + deep integration with HRMS / sales records.
// Every externally sourced voucher is idempotent on
// (sourceModule, sourceId, sourceEvent) so hooks and manual syncs can be replayed.

import { pool } from "../config/db.js";

const PREFIX_BY_TYPE = {
    journal: "JV",
    payment: "PAY",
    receipt: "RCT",
    contra: "CNT",
    sales: "SAL",
    purchase: "PUR",
    credit_note: "CN",
    debit_note: "DN",
    payroll: "PR",
    expense: "EX",
};

const EXPENSE_ACCOUNT_BY_CATEGORY = {
    travel: "5310",
    conveyance: "5310",
    fuel: "5310",
    food: "5320",
    accommodation: "5320",
    "office supplies": "5320",
    utilities: "5330",
    rent: "5340",
    repairs: "5350",
    "repairs & maintenance": "5350",
    freight: "5360",
    marketing: "5370",
};

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

async function resolveFiscalYearId(connection, date) {
    const [rows] = await connection.query(
        "SELECT id FROM fin_fiscal_years WHERE startDate <= ? AND endDate >= ? LIMIT 1",
        [date, date]
    );
    return rows.length ? rows[0].id : null;
}

export async function getAccountId(accountCode, connection = pool) {
    const [rows] = await connection.query(
        "SELECT id, code, name, accountType FROM fin_accounts WHERE code = ? AND deletedAt IS NULL LIMIT 1",
        [accountCode]
    );
    if (!rows.length) {
        throw new Error(`Finance account '${accountCode}' not found. Apply backend/sql/finance.sql first.`);
    }
    return rows[0].id;
}

/**
 * Create a journal voucher (draft or posted) inside a single transaction.
 * Returns { journal, lines, duplicate }.
 */
export async function createJournal(payload) {
    const {
        journalDate,
        journalType = "journal",
        description = null,
        referenceNo = null,
        costCenterId = null,
        fiscalYearId = null,
        status = "posted",
        lines = [],
        sourceModule = null,
        sourceId = null,
        sourceEvent = null,
        sourceJson = null,
        createdBy = null,
        postedBy = null,
    } = payload || {};

    if (!journalDate) throw new Error("journalDate is required");
    if (!Array.isArray(lines) || lines.length < 2) {
        throw new Error("A journal needs at least two lines");
    }

    const normalized = lines.map((line) => {
        const debit = round2(line.debit);
        const credit = round2(line.credit);
        if (debit < 0 || credit < 0) throw new Error("Line amounts cannot be negative");
        if (debit > 0 && credit > 0) throw new Error("A line cannot have both debit and credit");
        if (debit === 0 && credit === 0) throw new Error("Each line needs a debit or a credit");
        if (!line.accountId && !line.accountCode) throw new Error("Each line needs accountId or accountCode");
        return { ...line, debit, credit };
    });

    const totalDebit = round2(normalized.reduce((sum, l) => sum + l.debit, 0));
    const totalCredit = round2(normalized.reduce((sum, l) => sum + l.credit, 0));
    if (Math.abs(totalDebit - totalCredit) > 0.01) {
        throw new Error(`Journal is not balanced: debit ${totalDebit} != credit ${totalCredit}`);
    }
    if (!["draft", "posted"].includes(status)) {
        throw new Error("Status must be draft or posted");
    }

    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();

        if (sourceModule && sourceId && sourceEvent) {
            const [existing] = await connection.query(
                `SELECT * FROM fin_journals
                 WHERE sourceModule = ? AND sourceId = ? AND sourceEvent = ? AND deletedAt IS NULL LIMIT 1`,
                [sourceModule, sourceId, sourceEvent]
            );
            if (existing.length) {
                await connection.rollback();
                return { journal: existing[0], lines: [], duplicate: true };
            }
        }

        const fyId = fiscalYearId || (await resolveFiscalYearId(connection, journalDate));
        if (fyId) {
            const [fy] = await connection.query(
                "SELECT isLocked FROM fin_fiscal_years WHERE id = ?",
                [fyId]
            );
            if (fy.length && fy[0].isLocked && status === "posted") {
                throw new Error("Fiscal year is locked");
            }
        }

        const prefix = PREFIX_BY_TYPE[journalType] || "JV";
        const yyyymm = String(journalDate).slice(0, 7).replace("-", "");
        const tempNumber = `TMP-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

        const [journalResult] = await connection.query(
            `INSERT INTO fin_journals
             (journalNumber, journalDate, fiscalYearId, journalType, description, referenceNo,
              costCenterId, totalDebit, totalCredit, status, postedAt, createdBy, postedBy,
              sourceModule, sourceId, sourceEvent, sourceJson)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                tempNumber, journalDate, fyId, journalType, description, referenceNo,
                costCenterId, totalDebit, totalCredit, status,
                status === "posted" ? new Date() : null,
                createdBy, status === "posted" ? (postedBy || createdBy) : null,
                sourceModule, sourceId, sourceEvent,
                sourceJson ? JSON.stringify(sourceJson) : null,
            ]
        );
        const journalId = journalResult.insertId;
        const journalNumber = `${prefix}-${yyyymm}-${String(journalId).padStart(5, "0")}`;
        await connection.query(
            "UPDATE fin_journals SET journalNumber = ? WHERE id = ?",
            [journalNumber, journalId]
        );

        const insertedLines = [];
        for (const line of normalized) {
            const accountId = line.accountId || (await getAccountId(line.accountCode, connection));
            const [lineResult] = await connection.query(
                `INSERT INTO fin_journal_lines
                 (journalId, accountId, costCenterId, debit, credit, narration, gstRateBp, gstAmount, hsnSac)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    journalId, accountId, line.costCenterId || costCenterId,
                    line.debit, line.credit, line.narration || description || null,
                    line.gstRateBp ?? null, round2(line.gstAmount), line.hsnSac || null,
                ]
            );
            const saved = {
                id: lineResult.insertId,
                journalId,
                accountId,
                costCenterId: line.costCenterId || costCenterId,
                debit: line.debit,
                credit: line.credit,
            };
            insertedLines.push(saved);

            if (status === "posted") {
                await connection.query(
                    `INSERT INTO fin_ledger_entries
                     (journalId, journalLineId, accountId, costCenterId, fiscalYearId,
                      entryDate, debit, credit, sourceModule)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    [
                        journalId, saved.id, accountId, saved.costCenterId, fyId,
                        journalDate, line.debit, line.credit, sourceModule,
                    ]
                );
            }

            if (status === "posted" && line.gstAmount > 0 && line.taxConfigCode) {
                const [taxConfig] = await connection.query(
                    "SELECT id FROM fin_tax_configs WHERE code = ? LIMIT 1",
                    [line.taxConfigCode]
                );
                if (taxConfig.length) {
                    await connection.query(
                        `INSERT INTO fin_tax_transactions
                         (taxConfigId, journalId, journalLineId, transactionDate, direction,
                          taxableAmount, taxAmount, partyName, partyGstin, documentNumber, filingPeriod)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                        [
                            taxConfig[0].id, journalId, saved.id, journalDate,
                            line.taxDirection || "output",
                            round2(line.taxableAmount || (line.debit || line.credit)),
                            round2(line.gstAmount),
                            line.partyName || null, line.partyGstin || null,
                            referenceNo || journalNumber, String(journalDate).slice(0, 7),
                        ]
                    );
                }
            }
        }

        await connection.commit();
        const [rows] = await pool.query("SELECT * FROM fin_journals WHERE id = ?", [journalId]);
        return { journal: rows[0], lines: insertedLines, duplicate: false };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

export async function postJournal(journalId, userId = null) {
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        const [journals] = await connection.query(
            "SELECT * FROM fin_journals WHERE id = ? AND deletedAt IS NULL FOR UPDATE",
            [journalId]
        );
        if (!journals.length) throw Object.assign(new Error("Journal not found"), { status: 404 });
        const journal = journals[0];
        if (journal.status === "posted") {
            await connection.rollback();
            return { journal, duplicate: true };
        }
        if (journal.status !== "draft") {
            throw Object.assign(new Error("Only draft journals can be posted"), { status: 400 });
        }
        if (Math.abs(round2(journal.totalDebit) - round2(journal.totalCredit)) > 0.01) {
            throw Object.assign(new Error("Journal is not balanced"), { status: 400 });
        }
        if (journal.fiscalYearId) {
            const [fy] = await connection.query(
                "SELECT isLocked FROM fin_fiscal_years WHERE id = ?",
                [journal.fiscalYearId]
            );
            if (fy.length && fy[0].isLocked) {
                throw Object.assign(new Error("Fiscal year is locked"), { status: 400 });
            }
        }
        const [lines] = await connection.query(
            "SELECT * FROM fin_journal_lines WHERE journalId = ?",
            [journalId]
        );
        for (const line of lines) {
            await connection.query(
                `INSERT INTO fin_ledger_entries
                 (journalId, journalLineId, accountId, costCenterId, fiscalYearId,
                  entryDate, debit, credit, sourceModule)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    journalId, line.id, line.accountId, line.costCenterId, journal.fiscalYearId,
                    journal.journalDate, line.debit, line.credit, journal.sourceModule,
                ]
            );
            if (line.gstAmount > 0) {
                const [taxConfig] = await connection.query(
                    "SELECT id FROM fin_tax_configs WHERE code = ? LIMIT 1",
                    ["GST18"]
                );
                if (taxConfig.length) {
                    await connection.query(
                        `INSERT INTO fin_tax_transactions
                         (taxConfigId, journalId, journalLineId, transactionDate, direction,
                          taxableAmount, taxAmount, documentNumber, filingPeriod)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                        [
                            taxConfig[0].id, journalId, line.id, journal.journalDate,
                            ["purchase", "expense"].includes(journal.journalType) ? "input" : "output",
                            round2(Math.max(line.debit, line.credit)), round2(line.gstAmount),
                            journal.referenceNo || journal.journalNumber,
                            String(journal.journalDate).slice(0, 7),
                        ]
                    );
                }
            }
        }
        await connection.query(
            "UPDATE fin_journals SET status = 'posted', postedAt = NOW(), postedBy = ? WHERE id = ?",
            [userId, journalId]
        );
        await connection.commit();
        const [updated] = await pool.query("SELECT * FROM fin_journals WHERE id = ?", [journalId]);
        return { journal: updated[0], duplicate: false };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

export async function cancelJournal(journalId) {
    const [rows] = await pool.query("SELECT * FROM fin_journals WHERE id = ?", [journalId]);
    if (!rows.length) throw Object.assign(new Error("Journal not found"), { status: 404 });
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        await connection.query("DELETE FROM fin_ledger_entries WHERE journalId = ?", [journalId]);
        await connection.query("DELETE FROM fin_tax_transactions WHERE journalId = ?", [journalId]);
        await connection.query(
            "UPDATE fin_journals SET status = 'cancelled' WHERE id = ?",
            [journalId]
        );
        await connection.commit();
        const [updated] = await pool.query("SELECT * FROM fin_journals WHERE id = ?", [journalId]);
        return updated[0];
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

// ------------------------------------------------------------
// DEEP INTEGRATION POSTING HELPERS
// ------------------------------------------------------------

export async function postPayroll({ payrollId, userId = null }) {
    const [rows] = await pool.query("SELECT * FROM payrolls WHERE id = ?", [payrollId]);
    if (!rows.length) return { skipped: true, reason: "Payroll not found" };
    const payroll = rows[0];
    const gross = round2(payroll.grossEarnings);
    const deductions = round2(payroll.totalDeductions);
    const net = round2(payroll.netSalary);
    if (gross <= 0) return { skipped: true, reason: "Zero gross earnings" };

    const lines = [
        { accountCode: "5210", debit: gross, credit: 0, narration: `Payroll gross earnings #${payrollId}` },
    ];
    if (deductions > 0) {
        lines.push({ accountCode: "2120", debit: 0, credit: deductions, narration: `Payroll deductions #${payrollId}` });
    }
    if (net > 0) {
        lines.push({ accountCode: "2115", debit: 0, credit: net, narration: `Net salary payable #${payrollId}` });
    }
    return createJournal({
        journalDate: new Date().toISOString().slice(0, 10),
        journalType: "payroll",
        description: `Payroll posting for payroll #${payrollId}`,
        referenceNo: `PAYROLL-${payrollId}`,
        status: "posted",
        lines,
        sourceModule: "payroll",
        sourceId: payrollId,
        sourceEvent: "payroll.approved",
        sourceJson: { grossEarnings: gross, totalDeductions: deductions, netSalary: net },
        createdBy: userId,
    });
}

export async function postExpenseClaim({ claimId, userId = null }) {
    const [rows] = await pool.query(
        `SELECT ec.*, cat.name AS categoryName
         FROM expense_claims ec
         LEFT JOIN expense_categories cat ON ec.expenseCategoryId = cat.id
         WHERE ec.id = ?`,
        [claimId]
    );
    if (!rows.length) return { skipped: true, reason: "Expense claim not found" };
    const claim = rows[0];
    const amount = round2(claim.amount);
    if (amount <= 0) return { skipped: true, reason: "Zero claim amount" };
    const key = String(claim.categoryName || "").toLowerCase().trim();
    const accountCode = EXPENSE_ACCOUNT_BY_CATEGORY[key] || "5390";

    return createJournal({
        journalDate: String(claim.expenseDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
        journalType: "expense",
        description: `Expense claim #${claimId}: ${claim.description || claim.categoryName || ""}`,
        referenceNo: `EXP-${claimId}`,
        status: "posted",
        lines: [
            { accountCode, debit: amount, credit: 0, narration: claim.description || null },
            { accountCode: "2116", debit: 0, credit: amount, narration: `Reimbursement to employee #${claim.employeeId}` },
        ],
        sourceModule: "expense_claims",
        sourceId: claimId,
        sourceEvent: "accounts_approved",
        sourceJson: { employeeId: claim.employeeId, category: claim.categoryName, amount },
        createdBy: userId,
    });
}

export async function postSalesOrder({ salesOrderId, userId = null }) {
    const [rows] = await pool.query("SELECT * FROM sales_orders WHERE id = ?", [salesOrderId]);
    if (!rows.length) return { skipped: true, reason: "Sales order not found" };
    const so = rows[0];
    const total = round2(so.grandTotal || so.totalAmount);
    const gst = round2(so.gstAmount);
    const taxable = round2(Math.max(0, total - gst));
    if (total <= 0) return { skipped: true, reason: "Zero order amount" };

    const lines = [{ accountCode: "1130", debit: total, credit: 0, narration: `AR against ${so.salesOrderNumber}` }];
    if (taxable > 0) {
        lines.push({ accountCode: "4100", debit: 0, credit: taxable, narration: `Sales ${so.salesOrderNumber}` });
    }
    if (gst > 0) {
        lines.push({
            accountCode: "2110", debit: 0, credit: gst,
            narration: `GST output on ${so.salesOrderNumber}`,
            gstRateBp: 1800, gstAmount: gst, taxConfigCode: "GST18",
            taxDirection: "output", taxableAmount: taxable,
        });
    }
    if (lines.filter((l) => l.credit > 0).length === 0) {
        lines.push({ accountCode: "4100", debit: 0, credit: total, narration: `Sales ${so.salesOrderNumber}` });
    }

    const result = await createJournal({
        journalDate: String(so.orderDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
        journalType: "sales",
        description: `Sales order ${so.salesOrderNumber}`,
        referenceNo: so.salesOrderNumber,
        status: "posted",
        lines,
        sourceModule: "sales_orders",
        sourceId: salesOrderId,
        sourceEvent: "order.approved",
        sourceJson: { customerId: so.customerId, total, taxable, gst },
        createdBy: userId,
    });

    // Mirror into receivables (idempotent on sourceModule + sourceId).
    const [customer] = so.customerId
        ? await pool.query("SELECT companyName, gstNumber FROM customers WHERE id = ?", [so.customerId])
        : [[]];
    const [fy] = await pool.query(
        "SELECT id FROM fin_fiscal_years WHERE startDate <= ? AND endDate >= ? LIMIT 1",
        [so.orderDate, so.orderDate]
    );
    const dueDate = new Date(so.orderDate);
    dueDate.setDate(dueDate.getDate() + 30);
    await pool.query(
        `INSERT INTO fin_receivables
         (documentNumber, documentDate, dueDate, customerId, customerName, customerGstin,
          salesOrderId, fiscalYearId, taxableAmount, gstAmount, totalAmount, balanceAmount,
          status, journalId, sourceModule, sourceId, createdBy)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'posted', ?, 'sales_orders', ?, ?)
         ON DUPLICATE KEY UPDATE
           totalAmount = VALUES(totalAmount), balanceAmount = VALUES(balanceAmount),
           journalId = VALUES(journalId), updatedAt = NOW()`,
        [
            so.salesOrderNumber, so.orderDate, dueDate.toISOString().slice(0, 10),
            so.customerId || null, customer[0]?.companyName || `Customer #${so.customerId || 0}`,
            customer[0]?.gstNumber || null, salesOrderId, fy[0]?.id || null,
            taxable, gst, total, total, result.journal.id, salesOrderId, userId,
        ]
    );
    return result;
}

export async function postInvoice({ invoiceId, userId = null }) {
    const [rows] = await pool.query("SELECT * FROM invoices WHERE id = ?", [invoiceId]);
    if (!rows.length) return { skipped: true, reason: "Invoice not found" };
    const inv = rows[0];
    const total = round2(inv.totalAmount);
    const gst = round2(inv.gstAmount || 0);
    const taxable = round2(Math.max(0, total - gst));
    if (total <= 0) return { skipped: true, reason: "Zero invoice amount" };

    return createJournal({
        journalDate: String(inv.invoiceDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
        journalType: "sales",
        description: `Invoice ${inv.invoiceNumber}`,
        referenceNo: inv.invoiceNumber,
        status: "posted",
        lines: [
            { accountCode: "1130", debit: total, credit: 0, narration: `AR against ${inv.invoiceNumber}` },
            { accountCode: "4100", debit: 0, credit: taxable, narration: `Sales ${inv.invoiceNumber}` },
            ...(gst > 0 ? [{ accountCode: "2110", debit: 0, credit: gst, gstAmount: gst, taxConfigCode: "GST18", taxDirection: "output", taxableAmount: taxable }] : []),
        ],
        sourceModule: "invoices",
        sourceId: invoiceId,
        sourceEvent: "invoice.created",
        sourceJson: { customerId: inv.customerId, total, gst },
        createdBy: userId,
    });
}

export async function syncIntegrations({ userId = null } = {}) {
    const report = { payroll: { created: 0, duplicates: 0, errors: [] },
                     expenses: { created: 0, duplicates: 0, errors: [] },
                     salesOrders: { created: 0, duplicates: 0, errors: [] } };

    const run = async (rows, label, fn) => {
        for (const row of rows) {
            try {
                const res = await fn(row);
                if (res.skipped) continue;
                if (res.duplicate) report[label].duplicates += 1;
                else report[label].created += 1;
            } catch (error) {
                report[label].errors.push({ id: row.id, message: error.message });
            }
        }
    };

    try {
        const [payrolls] = await pool.query(
            "SELECT id FROM payrolls WHERE status IN ('approved', 'locked') ORDER BY id"
        );
        await run(payrolls, "payroll", (r) => postPayroll({ payrollId: r.id, userId }));
    } catch (error) {
        report.payroll.errors.push({ message: error.message });
    }
    try {
        const [claims] = await pool.query(
            "SELECT id FROM expense_claims WHERE status = 'accounts_approved' AND deletedAt IS NULL ORDER BY id"
        );
        await run(claims, "expenses", (r) => postExpenseClaim({ claimId: r.id, userId }));
    } catch (error) {
        report.expenses.errors.push({ message: error.message });
    }
    try {
        const [orders] = await pool.query(
            "SELECT id FROM sales_orders WHERE status IN ('approved', 'completed') AND deletedAt IS NULL ORDER BY id"
        );
        await run(orders, "salesOrders", (r) => postSalesOrder({ salesOrderId: r.id, userId }));
    } catch (error) {
        report.salesOrders.errors.push({ message: error.message });
    }

    return report;
}
