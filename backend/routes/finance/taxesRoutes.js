import express from "express";
import { pool } from "../../config/db.js";
import { authMiddleware } from "../../config/auth.js";

const router = express.Router();
router.use(authMiddleware);

const handleError = (res, label, error) => {
    console.error(`Error ${label}:`, error);
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "Tax code already exists" });
    return res.status(500).json({ message: `Error ${label}`, error: error.message });
};

router.get("/taxes/configs", async (req, res) => {
    try {
        const { taxType, isActive } = req.query;
        let sql = `SELECT tc.*, a.code AS accountCode, a.name AS accountName
                   FROM fin_tax_configs tc
                   LEFT JOIN fin_accounts a ON a.id = tc.accountId
                   WHERE 1 = 1`;
        const params = [];
        if (taxType) { sql += " AND tc.taxType = ?"; params.push(taxType); }
        if (isActive !== undefined) { sql += " AND tc.isActive = ?"; params.push(isActive === "false" || isActive === "0" ? 0 : 1); }
        sql += " ORDER BY tc.taxType ASC, tc.code ASC";
        const [rows] = await pool.query(sql, params);
        res.json(rows);
    } catch (error) { handleError(res, "fetching tax configs", error); }
});

router.post("/taxes/configs", async (req, res) => {
    try {
        const { taxType = "gst", code, name, rateBp = 0, accountId = null,
                effectiveFrom = null, isActive = 1 } = req.body;
        if (!code || !name) return res.status(400).json({ message: "code and name are required" });
        const [result] = await pool.query(
            `INSERT INTO fin_tax_configs (taxType, code, name, rateBp, accountId, effectiveFrom, isActive)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [taxType, code, name, rateBp, accountId, effectiveFrom, isActive ? 1 : 0]
        );
        const [rows] = await pool.query("SELECT * FROM fin_tax_configs WHERE id = ?", [result.insertId]);
        res.status(201).json(rows[0]);
    } catch (error) { handleError(res, "creating tax config", error); }
});

router.put("/taxes/configs/:id", async (req, res) => {
    try {
        const { code, name, rateBp, accountId, effectiveFrom, isActive } = req.body;
        const [result] = await pool.query(
            `UPDATE fin_tax_configs
             SET code = COALESCE(?, code), name = COALESCE(?, name), rateBp = COALESCE(?, rateBp),
                 accountId = COALESCE(?, accountId), effectiveFrom = COALESCE(?, effectiveFrom),
                 isActive = COALESCE(?, isActive)
             WHERE id = ?`,
            [code ?? null, name ?? null, rateBp ?? null, accountId ?? null, effectiveFrom ?? null,
             isActive === undefined ? null : (isActive ? 1 : 0), req.params.id]
        );
        if (result.affectedRows === 0) return res.status(404).json({ message: "Tax config not found" });
        const [rows] = await pool.query("SELECT * FROM fin_tax_configs WHERE id = ?", [req.params.id]);
        res.json(rows[0]);
    } catch (error) { handleError(res, "updating tax config", error); }
});

router.get("/taxes/transactions", async (req, res) => {
    try {
        const { from, to, taxType, direction, filingPeriod, isFiled } = req.query;
        let sql = `SELECT tt.*, tc.code AS taxCode, tc.name AS taxName, tc.taxType,
                          j.journalNumber
                   FROM fin_tax_transactions tt
                   JOIN fin_tax_configs tc ON tc.id = tt.taxConfigId
                   LEFT JOIN fin_journals j ON j.id = tt.journalId
                   WHERE 1 = 1`;
        const params = [];
        if (from) { sql += " AND tt.transactionDate >= ?"; params.push(from); }
        if (to) { sql += " AND tt.transactionDate <= ?"; params.push(to); }
        if (taxType) { sql += " AND tc.taxType = ?"; params.push(taxType); }
        if (direction) { sql += " AND tt.direction = ?"; params.push(direction); }
        if (filingPeriod) { sql += " AND tt.filingPeriod = ?"; params.push(filingPeriod); }
        if (isFiled !== undefined) { sql += " AND tt.isFiled = ?"; params.push(isFiled === "true" || isFiled === "1" ? 1 : 0); }
        sql += " ORDER BY tt.transactionDate DESC, tt.id DESC LIMIT 1000";
        const [rows] = await pool.query(sql, params);
        res.json(rows);
    } catch (error) { handleError(res, "fetching tax transactions", error); }
});

router.patch("/taxes/transactions/:id/file", async (req, res) => {
    try {
        const { isFiled = true, filingPeriod = null } = req.body || {};
        const [result] = await pool.query(
            "UPDATE fin_tax_transactions SET isFiled = ?, filingPeriod = COALESCE(?, filingPeriod) WHERE id = ?",
            [isFiled ? 1 : 0, filingPeriod, req.params.id]
        );
        if (result.affectedRows === 0) return res.status(404).json({ message: "Tax transaction not found" });
        const [rows] = await pool.query("SELECT * FROM fin_tax_transactions WHERE id = ?", [req.params.id]);
        res.json(rows[0]);
    } catch (error) { handleError(res, "updating tax transaction", error); }
});

export default router;
