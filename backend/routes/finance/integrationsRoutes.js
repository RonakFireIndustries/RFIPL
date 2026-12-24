import express from "express";
import { pool } from "../../config/db.js";
import { authMiddleware } from "../../config/auth.js";
import {
    postPayroll, postExpenseClaim, postSalesOrder, postInvoice,
    syncIntegrations,
} from "../../utils/financePosting.js";

const router = express.Router();
router.use(authMiddleware);

const handleError = (res, label, error) => {
    console.error(`Error ${label}:`, error);
    return res.status(error.status || 500).json({ message: `Error ${label}`, error: error.message });
};

router.get("/integrations/status", async (req, res) => {
    try {
        const count = async (sql, params = []) => {
            try { const [rows] = await pool.query(sql, params); return rows[0]?.cnt || 0; }
            catch { return 0; }
        };
        const [postedBySource] = await pool.query(
            `SELECT sourceModule, COUNT(*) AS journals, COALESCE(SUM(totalDebit), 0) AS amount
             FROM fin_journals WHERE sourceModule IS NOT NULL AND status = 'posted'
             GROUP BY sourceModule`
        );
        res.json({
            sources: {
                payroll: {
                    eligible: await count("SELECT COUNT(*) AS cnt FROM payrolls WHERE status IN ('approved','locked')"),
                    posted: postedBySource.find((r) => r.sourceModule === "payroll")?.journals || 0,
                },
                expense_claims: {
                    eligible: await count("SELECT COUNT(*) AS cnt FROM expense_claims WHERE status = 'accounts_approved' AND deletedAt IS NULL"),
                    posted: postedBySource.find((r) => r.sourceModule === "expense_claims")?.journals || 0,
                },
                sales_orders: {
                    eligible: await count("SELECT COUNT(*) AS cnt FROM sales_orders WHERE status IN ('approved','completed') AND deletedAt IS NULL"),
                    posted: postedBySource.find((r) => r.sourceModule === "sales_orders")?.journals || 0,
                },
                invoices: {
                    eligible: await count("SELECT COUNT(*) AS cnt FROM invoices"),
                    posted: postedBySource.find((r) => r.sourceModule === "invoices")?.journals || 0,
                },
            },
            postedBySource,
        });
    } catch (error) { handleError(res, "fetching integration status", error); }
});

// Idempotent backfill of all eligible source records.
router.post("/integrations/sync", async (req, res) => {
    try {
        const report = await syncIntegrations({ userId: req.user?.id || null });
        res.json({ message: "Integration sync completed", report });
    } catch (error) { handleError(res, "syncing integrations", error); }
});

router.post("/integrations/payroll/:id", async (req, res) => {
    try {
        const result = await postPayroll({ payrollId: req.params.id, userId: req.user?.id || null });
        res.json(result);
    } catch (error) { handleError(res, "posting payroll", error); }
});

router.post("/integrations/expense-claim/:id", async (req, res) => {
    try {
        const result = await postExpenseClaim({ claimId: req.params.id, userId: req.user?.id || null });
        res.json(result);
    } catch (error) { handleError(res, "posting expense claim", error); }
});

router.post("/integrations/sales-order/:id", async (req, res) => {
    try {
        const result = await postSalesOrder({ salesOrderId: req.params.id, userId: req.user?.id || null });
        res.json(result);
    } catch (error) { handleError(res, "posting sales order", error); }
});

router.post("/integrations/invoice/:id", async (req, res) => {
    try {
        const result = await postInvoice({ invoiceId: req.params.id, userId: req.user?.id || null });
        res.json(result);
    } catch (error) { handleError(res, "posting invoice", error); }
});

export default router;
