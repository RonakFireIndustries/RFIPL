import express from "express";
import { pool } from "../../config/db.js";
import { authMiddleware } from "../../config/auth.js";

const router = express.Router();
router.use(authMiddleware);

const handleError = (res, label, error) => {
    console.error(`Error ${label}:`, error);
    return res.status(500).json({ message: `Error ${label}`, error: error.message });
};

const TODAY = () => new Date().toISOString().slice(0, 10);

// General ledger with running balance for one or all accounts.
router.get("/ledger", async (req, res) => {
    try {
        const { accountId, from, to, costCenterId, accountCode } = req.query;
        let sql = `SELECT le.id, le.entryDate, le.debit, le.credit, le.journalId,
                          j.journalNumber, j.journalType, j.description, j.referenceNo,
                          a.id AS accountId, a.code AS accountCode, a.name AS accountName,
                          a.accountType, a.openingBalance,
                          cc.code AS costCenterCode
                   FROM fin_ledger_entries le
                   JOIN fin_journals j ON j.id = le.journalId
                   JOIN fin_accounts a ON a.id = le.accountId
                   LEFT JOIN fin_cost_centers cc ON cc.id = le.costCenterId
                   WHERE 1 = 1`;
        const params = [];
        if (accountId) { sql += " AND le.accountId = ?"; params.push(accountId); }
        if (accountCode) { sql += " AND a.code = ?"; params.push(accountCode); }
        if (from) { sql += " AND le.entryDate >= ?"; params.push(from); }
        if (to) { sql += " AND le.entryDate <= ?"; params.push(to); }
        if (costCenterId) { sql += " AND le.costCenterId = ?"; params.push(costCenterId); }
        sql += " ORDER BY le.entryDate ASC, le.id ASC LIMIT 2000";
        const [rows] = await pool.query(sql, params);

        // Running balance per account when a single account is selected.
        if (accountId || accountCode) {
            let balance = Number(rows[0]?.openingBalance || 0);
            for (const row of rows) {
                balance += Number(row.debit) - Number(row.credit);
                row.runningBalance = Math.round(balance * 100) / 100;
            }
        }
        res.json(rows);
    } catch (error) { handleError(res, "fetching ledger", error); }
});

router.get("/reports/trial-balance", async (req, res) => {
    try {
        const asOn = req.query.asOn || TODAY();
        const [rows] = await pool.query(
            `SELECT a.id, a.code, a.name, a.accountType, a.openingBalance,
                    COALESCE(SUM(le.debit), 0) AS debit,
                    COALESCE(SUM(le.credit), 0) AS credit,
                    COALESCE(a.openingBalance, 0) + COALESCE(SUM(le.debit), 0) - COALESCE(SUM(le.credit), 0) AS balance
             FROM fin_accounts a
             LEFT JOIN fin_ledger_entries le ON le.accountId = a.id AND le.entryDate <= ?
             WHERE a.isGroup = 0 AND a.deletedAt IS NULL
             GROUP BY a.id
             HAVING debit <> 0 OR credit <> 0 OR balance <> 0
             ORDER BY a.code ASC`,
            [asOn]
        );
        const totalDebit = rows.reduce((s, r) => s + Number(r.openingBalance > 0 ? r.openingBalance : 0) + Number(r.debit), 0);
        const totalCredit = rows.reduce((s, r) => s + Number(r.openingBalance < 0 ? -r.openingBalance : 0) + Number(r.credit), 0);
        res.json({ asOn, accounts: rows, totalDebit, totalCredit, isBalanced: Math.abs(totalDebit - totalCredit) <= 0.01 });
    } catch (error) { handleError(res, "building trial balance", error); }
});

router.get("/reports/profit-and-loss", async (req, res) => {
    try {
        const from = req.query.from || `${new Date().getFullYear()}-04-01`;
        const to = req.query.to || TODAY();
        const [rows] = await pool.query(
            `SELECT a.id, a.code, a.name, a.accountType,
                    COALESCE(SUM(le.credit), 0) AS credit,
                    COALESCE(SUM(le.debit), 0) AS debit,
                    CASE WHEN a.accountType = 'income'
                         THEN COALESCE(SUM(le.credit), 0) - COALESCE(SUM(le.debit), 0)
                         ELSE COALESCE(SUM(le.debit), 0) - COALESCE(SUM(le.credit), 0)
                    END AS amount
             FROM fin_accounts a
             JOIN fin_ledger_entries le ON le.accountId = a.id
             WHERE a.accountType IN ('income', 'expense')
               AND le.entryDate BETWEEN ? AND ?
               AND a.deletedAt IS NULL
             GROUP BY a.id
             ORDER BY a.code ASC`,
            [from, to]
        );
        const income = rows.filter((r) => r.accountType === "income" && Number(r.amount) > 0);
        const expenses = rows.filter((r) => r.accountType === "expense" && Number(r.amount) > 0);
        const totalIncome = income.reduce((s, r) => s + Number(r.amount), 0);
        const totalExpenses = expenses.reduce((s, r) => s + Number(r.amount), 0);
        res.json({ from, to, income, expenses, totalIncome, totalExpenses, netProfit: totalIncome - totalExpenses });
    } catch (error) { handleError(res, "building profit and loss", error); }
});

router.get("/reports/balance-sheet", async (req, res) => {
    try {
        const asOn = req.query.asOn || TODAY();
        const [rows] = await pool.query(
            `SELECT a.id, a.code, a.name, a.accountType, a.openingBalance,
                    COALESCE(SUM(le.debit), 0) AS debit,
                    COALESCE(SUM(le.credit), 0) AS credit
             FROM fin_accounts a
             LEFT JOIN fin_ledger_entries le ON le.accountId = a.id AND le.entryDate <= ?
             WHERE a.isGroup = 0 AND a.deletedAt IS NULL
             GROUP BY a.id
             ORDER BY a.code ASC`,
            [asOn]
        );
        const assets = [];
        const liabilities = [];
        const equity = [];
        let profit = 0;
        for (const row of rows) {
            const movement = Number(row.debit) - Number(row.credit);
            if (row.accountType === "asset") {
                const amount = Number(row.openingBalance) + movement;
                if (amount !== 0) assets.push({ ...row, amount });
            } else if (row.accountType === "liability") {
                const amount = -Number(row.openingBalance) - movement;
                if (amount !== 0) liabilities.push({ ...row, amount });
            } else if (row.accountType === "equity") {
                const amount = -Number(row.openingBalance) - movement;
                if (amount !== 0) equity.push({ ...row, amount });
            } else {
                // Income (credit balance) minus expense (debit balance) -> retained profit.
                profit += row.accountType === "income" ? -movement : movement;
            }
        }
        const totalAssets = assets.reduce((s, r) => s + Number(r.amount), 0);
        const totalLiabilities = liabilities.reduce((s, r) => s + Number(r.amount), 0);
        const totalEquity = equity.reduce((s, r) => s + Number(r.amount), 0) + profit;
        res.json({
            asOn, assets, liabilities, equity,
            currentEarnings: profit,
            totalAssets, totalLiabilities, totalEquity,
            totalLiabilitiesAndEquity: totalLiabilities + totalEquity,
            isBalanced: Math.abs(totalAssets - (totalLiabilities + totalEquity)) <= 0.01,
        });
    } catch (error) { handleError(res, "building balance sheet", error); }
});

router.get("/reports/cash-flow", async (req, res) => {
    try {
        const from = req.query.from || `${new Date().getFullYear()}-04-01`;
        const to = req.query.to || TODAY();
        const [rows] = await pool.query(
            `SELECT DATE_FORMAT(le.entryDate, '%Y-%m') AS period,
                    a.code AS accountCode, a.name AS accountName,
                    COALESCE(SUM(le.debit), 0) AS inflow,
                    COALESCE(SUM(le.credit), 0) AS outflow
             FROM fin_ledger_entries le
             JOIN fin_accounts a ON a.id = le.accountId
             WHERE a.code IN ('1110', '1120')
               AND le.entryDate BETWEEN ? AND ?
             GROUP BY period, a.id
             ORDER BY period ASC, a.code ASC`,
            [from, to]
        );
        const periods = {};
        for (const row of rows) {
            if (!periods[row.period]) periods[row.period] = { period: row.period, inflow: 0, outflow: 0, accounts: [] };
            periods[row.period].inflow += Number(row.inflow);
            periods[row.period].outflow += Number(row.outflow);
            periods[row.period].accounts.push(row);
        }
        const summary = Object.values(periods).map((p) => ({ ...p, net: p.inflow - p.outflow }));
        res.json({ from, to, periods: summary });
    } catch (error) { handleError(res, "building cash flow", error); }
});

router.get("/reports/budget-vs-actual", async (req, res) => {
    try {
        const fiscalYearId = req.query.fiscalYearId || null;
        let params = [];
        let dateFilter = "";
        if (fiscalYearId) {
            const [fy] = await pool.query("SELECT startDate, endDate FROM fin_fiscal_years WHERE id = ?", [fiscalYearId]);
            if (fy.length) {
                dateFilter = " AND le.entryDate BETWEEN ? AND ?";
                params = [fy[0].startDate, fy[0].endDate];
            }
        }
        const [rows] = await pool.query(
            `SELECT b.*, fy.name AS fiscalYearName, a.code AS accountCode, a.name AS accountName,
                    a.accountType, cc.code AS costCenterCode,
                    COALESCE((
                        SELECT CASE WHEN a.accountType = 'income'
                                    THEN SUM(le.credit) - SUM(le.debit)
                                    ELSE SUM(le.debit) - SUM(le.credit) END
                        FROM fin_ledger_entries le
                        WHERE le.accountId = b.accountId
                          AND (b.costCenterId IS NULL OR le.costCenterId = b.costCenterId)
                          ${dateFilter}
                    ), 0) AS actual
             FROM fin_budgets b
             JOIN fin_fiscal_years fy ON fy.id = b.fiscalYearId
             LEFT JOIN fin_accounts a ON a.id = b.accountId
             LEFT JOIN fin_cost_centers cc ON cc.id = b.costCenterId
             WHERE b.deletedAt IS NULL AND b.isActive = 1
               ${fiscalYearId ? "AND b.fiscalYearId = ?" : ""}
             ORDER BY b.id ASC`,
            [...params, ...(fiscalYearId ? [fiscalYearId] : [])]
        );
        const result = rows.map((r) => ({
            ...r,
            utilizationPct: Number(r.amount) > 0 ? Math.round((Number(r.actual) / Number(r.amount)) * 10000) / 100 : 0,
            isAlert: Number(r.amount) > 0 && (Number(r.actual) / Number(r.amount)) * 100 >= Number(r.alertThresholdPct),
        }));
        res.json(result);
    } catch (error) { handleError(res, "building budget vs actual", error); }
});

router.get("/reports/gst-summary", async (req, res) => {
    try {
        const from = req.query.from || `${new Date().getFullYear()}-04-01`;
        const to = req.query.to || TODAY();
        const [rows] = await pool.query(
            `SELECT tc.code, tc.name, tc.taxType, tt.direction, tt.filingPeriod,
                    COUNT(*) AS transactions,
                    COALESCE(SUM(tt.taxableAmount), 0) AS taxableAmount,
                    COALESCE(SUM(tt.taxAmount), 0) AS taxAmount
             FROM fin_tax_transactions tt
             JOIN fin_tax_configs tc ON tc.id = tt.taxConfigId
             WHERE tt.transactionDate BETWEEN ? AND ?
             GROUP BY tc.id, tt.direction, tt.filingPeriod
             ORDER BY tt.filingPeriod DESC, tc.code ASC`,
            [from, to]
        );
        const inputCredit = rows.filter((r) => r.direction === "input").reduce((s, r) => s + Number(r.taxAmount), 0);
        const outputTax = rows.filter((r) => r.direction === "output").reduce((s, r) => s + Number(r.taxAmount), 0);
        res.json({ from, to, rows, inputCredit, outputTax, netPayable: outputTax - inputCredit });
    } catch (error) { handleError(res, "building GST summary", error); }
});

router.get("/dashboard", async (req, res) => {
    try {
        const today = TODAY();
        const monthStart = `${today.slice(0, 7)}-01`;

        const [cash] = await pool.query(
            `SELECT COALESCE(SUM(a.openingBalance + COALESCE(le.debit, 0) - COALESCE(le.credit, 0)), 0) AS balance
             FROM fin_accounts a
             LEFT JOIN (SELECT accountId, SUM(debit) AS debit, SUM(credit) AS credit FROM fin_ledger_entries GROUP BY accountId) le
               ON le.accountId = a.id
             WHERE a.code IN ('1110', '1120') AND a.deletedAt IS NULL`
        );
        const [ar] = await pool.query(
            `SELECT COALESCE(SUM(balanceAmount), 0) AS outstanding,
                    COALESCE(SUM(CASE WHEN dueDate < ? AND balanceAmount > 0 THEN balanceAmount ELSE 0 END), 0) AS overdue
             FROM fin_receivables WHERE status <> 'cancelled' AND deletedAt IS NULL`,
            [today]
        );
        const [ap] = await pool.query(
            `SELECT COALESCE(SUM(balanceAmount), 0) AS outstanding,
                    COALESCE(SUM(CASE WHEN dueDate < ? AND balanceAmount > 0 THEN balanceAmount ELSE 0 END), 0) AS overdue
             FROM fin_payables WHERE status <> 'cancelled' AND deletedAt IS NULL`,
            [today]
        );
        const [pnl] = await pool.query(
            `SELECT
               COALESCE(SUM(CASE WHEN a.accountType = 'income' THEN le.credit - le.debit ELSE 0 END), 0) AS income,
               COALESCE(SUM(CASE WHEN a.accountType = 'expense' THEN le.debit - le.credit ELSE 0 END), 0) AS expenses
             FROM fin_ledger_entries le JOIN fin_accounts a ON a.id = le.accountId
             WHERE le.entryDate BETWEEN ? AND ? AND a.accountType IN ('income', 'expense')`,
            [monthStart, today]
        );
        const [recentJournals] = await pool.query(
            `SELECT id, journalNumber, journalDate, journalType, description, totalDebit, status
             FROM fin_journals WHERE deletedAt IS NULL ORDER BY id DESC LIMIT 6`
        );
        const [budgetCount] = await pool.query(
            "SELECT COUNT(*) AS count FROM fin_budgets WHERE isActive = 1 AND deletedAt IS NULL"
        );

        res.json({
            asOn: today,
            cashBalance: Number(cash[0].balance) || 0,
            receivables: { outstanding: Number(ar[0].outstanding) || 0, overdue: Number(ar[0].overdue) || 0 },
            payables: { outstanding: Number(ap[0].outstanding) || 0, overdue: Number(ap[0].overdue) || 0 },
            thisMonth: {
                income: Number(pnl[0].income) || 0,
                expenses: Number(pnl[0].expenses) || 0,
                netProfit: (Number(pnl[0].income) || 0) - (Number(pnl[0].expenses) || 0),
            },
            activeBudgets: Number(budgetCount[0].count) || 0,
            recentJournals,
        });
    } catch (error) { handleError(res, "fetching finance dashboard", error); }
});

export default router;
