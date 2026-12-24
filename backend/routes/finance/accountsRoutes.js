import express from "express";
import { pool } from "../../config/db.js";
import { authMiddleware } from "../../config/auth.js";

const router = express.Router();
router.use(authMiddleware);

const handleError = (res, label, error) => {
    console.error(`Error ${label}:`, error);
    if (error.code === "ER_DUP_ENTRY") {
        return res.status(409).json({ message: `${label} already exists` });
    }
    if (error.code === "ER_ROW_IS_REFERENCED_2") {
        return res.status(409).json({ message: `${label} is in use and cannot be removed` });
    }
    return res.status(500).json({ message: `Error ${label}`, error: error.message });
};

// ---------- Chart of Accounts ----------

router.get("/accounts", async (req, res) => {
    try {
        const { accountType, isActive, search } = req.query;
        let sql = `SELECT a.*, p.name AS parentName,
                          COALESCE(le.debitTotal, 0) AS postedDebit,
                          COALESCE(le.creditTotal, 0) AS postedCredit
                   FROM fin_accounts a
                   LEFT JOIN fin_accounts p ON a.parentId = p.id
                   LEFT JOIN (
                       SELECT accountId, SUM(debit) AS debitTotal, SUM(credit) AS creditTotal
                       FROM fin_ledger_entries GROUP BY accountId
                   ) le ON le.accountId = a.id
                   WHERE a.deletedAt IS NULL`;
        const params = [];
        if (accountType) { sql += " AND a.accountType = ?"; params.push(accountType); }
        if (isActive !== undefined) { sql += " AND a.isActive = ?"; params.push(isActive === "false" || isActive === "0" ? 0 : 1); }
        if (search) {
            sql += " AND (a.code LIKE ? OR a.name LIKE ? OR a.accountGroup LIKE ?)";
            const like = `%${search}%`;
            params.push(like, like, like);
        }
        sql += " ORDER BY a.code ASC";
        const [rows] = await pool.query(sql, params);
        res.json(rows);
    } catch (error) { handleError(res, "fetching accounts", error); }
});

router.get("/accounts/:id", async (req, res) => {
    try {
        const [rows] = await pool.query(
            "SELECT * FROM fin_accounts WHERE id = ? AND deletedAt IS NULL",
            [req.params.id]
        );
        if (!rows.length) return res.status(404).json({ message: "Account not found" });
        res.json(rows[0]);
    } catch (error) { handleError(res, "fetching account", error); }
});

router.post("/accounts", async (req, res) => {
    try {
        const { code, name, accountType, accountGroup = null, parentId = null,
                isGroup = 0, openingBalance = 0, currency = "INR", gstApplicable = 0, isActive = 1 } = req.body;
        if (!code || !name || !accountType) {
            return res.status(400).json({ message: "code, name and accountType are required" });
        }
        const [result] = await pool.query(
            `INSERT INTO fin_accounts
             (code, name, accountType, accountGroup, parentId, isGroup, openingBalance, currency, gstApplicable, isActive)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [code, name, accountType, accountGroup, parentId, isGroup ? 1 : 0, openingBalance || 0, currency, gstApplicable ? 1 : 0, isActive ? 1 : 0]
        );
        const [rows] = await pool.query("SELECT * FROM fin_accounts WHERE id = ?", [result.insertId]);
        res.status(201).json(rows[0]);
    } catch (error) { handleError(res, "creating account", error); }
});

router.put("/accounts/:id", async (req, res) => {
    try {
        const allowed = ["code", "name", "accountType", "accountGroup", "parentId",
                         "isGroup", "openingBalance", "currency", "gstApplicable", "isActive"];
        const fields = allowed.filter((key) => req.body[key] !== undefined);
        if (!fields.length) return res.status(400).json({ message: "No fields to update" });
        const values = fields.map((key) => {
            const v = req.body[key];
            if (["isGroup", "gstApplicable", "isActive"].includes(key)) return v ? 1 : 0;
            return v;
        });
        const setClause = fields.map((key) => `${key} = ?`).join(", ");
        const [result] = await pool.query(
            `UPDATE fin_accounts SET ${setClause} WHERE id = ? AND deletedAt IS NULL`,
            [...values, req.params.id]
        );
        if (result.affectedRows === 0) return res.status(404).json({ message: "Account not found" });
        const [rows] = await pool.query("SELECT * FROM fin_accounts WHERE id = ?", [req.params.id]);
        res.json(rows[0]);
    } catch (error) { handleError(res, "updating account", error); }
});

router.delete("/accounts/:id", async (req, res) => {
    try {
        const [used] = await pool.query(
            "SELECT COUNT(*) AS cnt FROM fin_ledger_entries WHERE accountId = ?",
            [req.params.id]
        );
        if (used[0].cnt > 0) {
            return res.status(409).json({ message: "Account has posted ledger entries and cannot be deleted" });
        }
        const [result] = await pool.query(
            "UPDATE fin_accounts SET deletedAt = NOW() WHERE id = ? AND deletedAt IS NULL",
            [req.params.id]
        );
        if (result.affectedRows === 0) return res.status(404).json({ message: "Account not found" });
        res.json({ message: "Account deleted successfully" });
    } catch (error) { handleError(res, "deleting account", error); }
});

// ---------- Cost Centres ----------

router.get("/cost-centers", async (req, res) => {
    try {
        const [rows] = await pool.query(
            "SELECT * FROM fin_cost_centers WHERE deletedAt IS NULL ORDER BY code ASC"
        );
        res.json(rows);
    } catch (error) { handleError(res, "fetching cost centers", error); }
});

router.post("/cost-centers", async (req, res) => {
    try {
        const { code, name, description = null, isActive = 1 } = req.body;
        if (!code || !name) return res.status(400).json({ message: "code and name are required" });
        const [result] = await pool.query(
            "INSERT INTO fin_cost_centers (code, name, description, isActive) VALUES (?, ?, ?, ?)",
            [code, name, description, isActive ? 1 : 0]
        );
        const [rows] = await pool.query("SELECT * FROM fin_cost_centers WHERE id = ?", [result.insertId]);
        res.status(201).json(rows[0]);
    } catch (error) { handleError(res, "creating cost center", error); }
});

router.put("/cost-centers/:id", async (req, res) => {
    try {
        const { code, name, description, isActive } = req.body;
        const [result] = await pool.query(
            `UPDATE fin_cost_centers
             SET code = COALESCE(?, code), name = COALESCE(?, name),
                 description = COALESCE(?, description), isActive = COALESCE(?, isActive)
             WHERE id = ? AND deletedAt IS NULL`,
            [code ?? null, name ?? null, description ?? null, isActive === undefined ? null : (isActive ? 1 : 0), req.params.id]
        );
        if (result.affectedRows === 0) return res.status(404).json({ message: "Cost center not found" });
        const [rows] = await pool.query("SELECT * FROM fin_cost_centers WHERE id = ?", [req.params.id]);
        res.json(rows[0]);
    } catch (error) { handleError(res, "updating cost center", error); }
});

router.delete("/cost-centers/:id", async (req, res) => {
    try {
        const [result] = await pool.query(
            "UPDATE fin_cost_centers SET deletedAt = NOW() WHERE id = ? AND deletedAt IS NULL",
            [req.params.id]
        );
        if (result.affectedRows === 0) return res.status(404).json({ message: "Cost center not found" });
        res.json({ message: "Cost center deleted successfully" });
    } catch (error) { handleError(res, "deleting cost center", error); }
});

// ---------- Fiscal Years ----------

router.get("/fiscal-years", async (req, res) => {
    try {
        const [rows] = await pool.query("SELECT * FROM fin_fiscal_years ORDER BY startDate DESC");
        res.json(rows);
    } catch (error) { handleError(res, "fetching fiscal years", error); }
});

router.post("/fiscal-years", async (req, res) => {
    try {
        const { name, startDate, endDate } = req.body;
        if (!name || !startDate || !endDate) {
            return res.status(400).json({ message: "name, startDate and endDate are required" });
        }
        const [result] = await pool.query(
            "INSERT INTO fin_fiscal_years (name, startDate, endDate) VALUES (?, ?, ?)",
            [name, startDate, endDate]
        );
        const [rows] = await pool.query("SELECT * FROM fin_fiscal_years WHERE id = ?", [result.insertId]);
        res.status(201).json(rows[0]);
    } catch (error) { handleError(res, "creating fiscal year", error); }
});

router.patch("/fiscal-years/:id/lock", async (req, res) => {
    try {
        const { isLocked = true } = req.body;
        const [result] = await pool.query(
            "UPDATE fin_fiscal_years SET isLocked = ? WHERE id = ?",
            [isLocked ? 1 : 0, req.params.id]
        );
        if (result.affectedRows === 0) return res.status(404).json({ message: "Fiscal year not found" });
        const [rows] = await pool.query("SELECT * FROM fin_fiscal_years WHERE id = ?", [req.params.id]);
        res.json(rows[0]);
    } catch (error) { handleError(res, "locking fiscal year", error); }
});

export default router;
