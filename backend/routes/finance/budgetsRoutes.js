import express from "express";
import { pool } from "../../config/db.js";
import { authMiddleware } from "../../config/auth.js";

const router = express.Router();
router.use(authMiddleware);

const handleError = (res, label, error) => {
    console.error(`Error ${label}:`, error);
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "Duplicate budget" });
    return res.status(500).json({ message: `Error ${label}`, error: error.message });
};

router.get("/budgets", async (req, res) => {
    try {
        const { fiscalYearId, costCenterId, includeActuals = "true" } = req.query;
        let sql = `SELECT b.*, fy.name AS fiscalYearName, a.code AS accountCode, a.name AS accountName,
                          a.accountType, cc.code AS costCenterCode
                   FROM fin_budgets b
                   JOIN fin_fiscal_years fy ON fy.id = b.fiscalYearId
                   LEFT JOIN fin_accounts a ON a.id = b.accountId
                   LEFT JOIN fin_cost_centers cc ON cc.id = b.costCenterId
                   WHERE b.deletedAt IS NULL`;
        const params = [];
        if (fiscalYearId) { sql += " AND b.fiscalYearId = ?"; params.push(fiscalYearId); }
        if (costCenterId) { sql += " AND b.costCenterId = ?"; params.push(costCenterId); }
        sql += " ORDER BY fy.startDate DESC, b.id DESC";
        const [rows] = await pool.query(sql, params);

        if (includeActuals === "true" || includeActuals === "1") {
            const [fyRows] = await pool.query("SELECT id, startDate, endDate FROM fin_fiscal_years");
            const fyMap = Object.fromEntries(fyRows.map((f) => [f.id, f]));
            for (const row of rows) {
                const fy = fyMap[row.fiscalYearId];
                if (!fy || !row.accountId) { row.actual = 0; row.utilizationPct = 0; row.isAlert = false; continue; }
                const [act] = await pool.query(
                    `SELECT COALESCE(SUM(CASE WHEN ? = 'income'
                                              THEN le.credit - le.debit
                                              ELSE le.debit - le.credit END), 0) AS actual
                     FROM fin_ledger_entries le
                     WHERE le.accountId = ? AND le.entryDate BETWEEN ? AND ?
                       AND (? IS NULL OR le.costCenterId = ?)`,
                    [row.accountType || "expense", row.accountId, fy.startDate, fy.endDate,
                     row.costCenterId, row.costCenterId]
                );
                row.actual = Number(act[0].actual) || 0;
                row.utilizationPct = Number(row.amount) > 0
                    ? Math.round((row.actual / Number(row.amount)) * 10000) / 100 : 0;
                row.isAlert = Number(row.amount) > 0 && row.utilizationPct >= Number(row.alertThresholdPct);
            }
        }
        res.json(rows);
    } catch (error) { handleError(res, "fetching budgets", error); }
});

router.post("/budgets", async (req, res) => {
    try {
        const { name, fiscalYearId, costCenterId = null, accountId = null,
                amount, alertThresholdPct = 80, isActive = 1 } = req.body;
        if (!name || !fiscalYearId || Number(amount) <= 0) {
            return res.status(400).json({ message: "name, fiscalYearId and positive amount are required" });
        }
        const [result] = await pool.query(
            `INSERT INTO fin_budgets
             (name, fiscalYearId, costCenterId, accountId, amount, alertThresholdPct, isActive, createdBy)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [name, fiscalYearId, costCenterId, accountId, amount, alertThresholdPct,
             isActive ? 1 : 0, req.user?.id || null]
        );
        const [rows] = await pool.query("SELECT * FROM fin_budgets WHERE id = ?", [result.insertId]);
        res.status(201).json(rows[0]);
    } catch (error) { handleError(res, "creating budget", error); }
});

router.put("/budgets/:id", async (req, res) => {
    try {
        const allowed = ["name", "fiscalYearId", "costCenterId", "accountId",
                         "amount", "alertThresholdPct", "isActive"];
        const fields = allowed.filter((key) => req.body[key] !== undefined);
        if (!fields.length) return res.status(400).json({ message: "No fields to update" });
        const values = fields.map((key) => key === "isActive" ? (req.body[key] ? 1 : 0) : req.body[key]);
        const setClause = fields.map((key) => `${key} = ?`).join(", ");
        const [result] = await pool.query(
            `UPDATE fin_budgets SET ${setClause} WHERE id = ? AND deletedAt IS NULL`,
            [...values, req.params.id]
        );
        if (result.affectedRows === 0) return res.status(404).json({ message: "Budget not found" });
        const [rows] = await pool.query("SELECT * FROM fin_budgets WHERE id = ?", [req.params.id]);
        res.json(rows[0]);
    } catch (error) { handleError(res, "updating budget", error); }
});

router.delete("/budgets/:id", async (req, res) => {
    try {
        const [result] = await pool.query(
            "UPDATE fin_budgets SET deletedAt = NOW() WHERE id = ? AND deletedAt IS NULL",
            [req.params.id]
        );
        if (result.affectedRows === 0) return res.status(404).json({ message: "Budget not found" });
        res.json({ message: "Budget deleted successfully" });
    } catch (error) { handleError(res, "deleting budget", error); }
});

export default router;
