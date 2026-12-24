import express from "express";
import { pool } from "../../config/db.js";
import { authMiddleware } from "../../config/auth.js";
import { createJournal, postJournal, cancelJournal } from "../../utils/financePosting.js";

const router = express.Router();
router.use(authMiddleware);

const handleError = (res, label, error) => {
    console.error(`Error ${label}:`, error);
    if (error.status) return res.status(error.status).json({ message: error.message });
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "Duplicate journal or journal number" });
    return res.status(500).json({ message: `Error ${label}`, error: error.message });
};

router.get("/journals", async (req, res) => {
    try {
        const { status, journalType, from, to, search, sourceModule, costCenterId } = req.query;
        let sql = `SELECT j.*, cc.name AS costCenterName, u.email AS createdByEmail
                   FROM fin_journals j
                   LEFT JOIN fin_cost_centers cc ON j.costCenterId = cc.id
                   LEFT JOIN users u ON j.createdBy = u.id
                   WHERE j.deletedAt IS NULL`;
        const params = [];
        if (status) { sql += " AND j.status = ?"; params.push(status); }
        if (journalType) { sql += " AND j.journalType = ?"; params.push(journalType); }
        if (from) { sql += " AND j.journalDate >= ?"; params.push(from); }
        if (to) { sql += " AND j.journalDate <= ?"; params.push(to); }
        if (sourceModule) { sql += " AND j.sourceModule = ?"; params.push(sourceModule); }
        if (costCenterId) { sql += " AND j.costCenterId = ?"; params.push(costCenterId); }
        if (search) {
            sql += " AND (j.journalNumber LIKE ? OR j.description LIKE ? OR j.referenceNo LIKE ?)";
            const like = `%${search}%`;
            params.push(like, like, like);
        }
        sql += " ORDER BY j.journalDate DESC, j.id DESC LIMIT 500";
        const [rows] = await pool.query(sql, params);
        res.json(rows);
    } catch (error) { handleError(res, "fetching journals", error); }
});

router.get("/journals/:id", async (req, res) => {
    try {
        const [rows] = await pool.query(
            `SELECT j.*, cc.name AS costCenterName, u.email AS createdByEmail
             FROM fin_journals j
             LEFT JOIN fin_cost_centers cc ON j.costCenterId = cc.id
             LEFT JOIN users u ON j.createdBy = u.id
             WHERE j.id = ? AND j.deletedAt IS NULL`,
            [req.params.id]
        );
        if (!rows.length) return res.status(404).json({ message: "Journal not found" });
        const [lines] = await pool.query(
            `SELECT l.*, a.code AS accountCode, a.name AS accountName, a.accountType,
                    cc.code AS costCenterCode
             FROM fin_journal_lines l
             JOIN fin_accounts a ON l.accountId = a.id
             LEFT JOIN fin_cost_centers cc ON l.costCenterId = cc.id
             WHERE l.journalId = ?
             ORDER BY l.id ASC`,
            [req.params.id]
        );
        res.json({ ...rows[0], lines });
    } catch (error) { handleError(res, "fetching journal", error); }
});

router.post("/journals", async (req, res) => {
    try {
        const result = await createJournal({
            ...req.body,
            createdBy: req.user?.id || req.body.createdBy || null,
            postedBy: req.user?.id || null,
        });
        if (result.duplicate) return res.status(200).json({ ...result.journal, duplicate: true });
        const [lines] = await pool.query(
            `SELECT l.*, a.code AS accountCode, a.name AS accountName
             FROM fin_journal_lines l JOIN fin_accounts a ON l.accountId = a.id
             WHERE l.journalId = ? ORDER BY l.id ASC`,
            [result.journal.id]
        );
        res.status(201).json({ ...result.journal, lines });
    } catch (error) { handleError(res, "creating journal", error); }
});

router.post("/journals/:id/post", async (req, res) => {
    try {
        const result = await postJournal(req.params.id, req.user?.id || null);
        res.json({ ...result.journal, duplicate: result.duplicate || false });
    } catch (error) { handleError(res, "posting journal", error); }
});

router.post("/journals/:id/cancel", async (req, res) => {
    try {
        const journal = await cancelJournal(req.params.id);
        res.json(journal);
    } catch (error) { handleError(res, "cancelling journal", error); }
});

router.delete("/journals/:id", async (req, res) => {
    try {
        const [result] = await pool.query(
            "UPDATE fin_journals SET deletedAt = NOW() WHERE id = ? AND status = 'draft' AND deletedAt IS NULL",
            [req.params.id]
        );
        if (result.affectedRows === 0) {
            return res.status(400).json({ message: "Only draft journals can be deleted" });
        }
        res.json({ message: "Journal deleted successfully" });
    } catch (error) { handleError(res, "deleting journal", error); }
});

export default router;
