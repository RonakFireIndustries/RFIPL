import express from "express";
import { pool } from "../../config/db.js";
import { authMiddleware } from "../../config/auth.js";
import { createJournal } from "../../utils/financePosting.js";

const router = express.Router();
router.use(authMiddleware);

const handleError = (res, label, error) => {
    console.error(`Error ${label}:`, error);
    if (error.status) return res.status(error.status).json({ message: error.message });
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "Duplicate voucher number" });
    return res.status(500).json({ message: `Error ${label}`, error: error.message });
};

const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

async function postVoucher(voucher, userId) {
    if (voucher.journalId) return voucher;
    const amount = round2(voucher.amount);
    const gst = round2(voucher.gstAmount);
    const creditCode = voucher.paymentMethod === "cash" ? "1110"
        : voucher.paymentMethod === "reimbursement" ? "2116" : "1120";
    const lines = [];
    if (amount > 0) {
        lines.push({ accountId: voucher.accountId || undefined, accountCode: voucher.accountId ? undefined : "5390",
                     debit: amount, credit: 0, narration: voucher.description });
    }
    if (gst > 0) {
        lines.push({ accountCode: "1140", debit: gst, credit: 0, narration: `GST input ${voucher.voucherNumber}`,
                     gstAmount: gst, taxConfigCode: "GST18", taxDirection: "input", taxableAmount: amount });
    }
    lines.push({ accountCode: creditCode, debit: 0, credit: round2(amount + gst),
                 narration: `${voucher.paymentMethod} ${voucher.voucherNumber}` });

    const journal = await createJournal({
        journalDate: voucher.expenseDate,
        journalType: "expense",
        description: `Expense ${voucher.voucherNumber}: ${voucher.description || ""}`,
        referenceNo: voucher.voucherNumber,
        costCenterId: voucher.costCenterId,
        status: "posted",
        lines,
        createdBy: userId,
        postedBy: userId,
    });
    await pool.query(
        "UPDATE fin_expense_vouchers SET status = 'posted', journalId = ? WHERE id = ?",
        [journal.journal.id, voucher.id]
    );
    const [rows] = await pool.query("SELECT * FROM fin_expense_vouchers WHERE id = ?", [voucher.id]);
    return rows[0];
}

router.get("/expenses", async (req, res) => {
    try {
        const { status, costCenterId, from, to, sourceModule } = req.query;
        let sql = `SELECT v.*, cc.code AS costCenterCode, a.code AS accountCode, a.name AS accountName,
                          cat.name AS categoryName, j.journalNumber
                   FROM fin_expense_vouchers v
                   LEFT JOIN fin_cost_centers cc ON cc.id = v.costCenterId
                   LEFT JOIN fin_accounts a ON a.id = v.accountId
                   LEFT JOIN expense_categories cat ON cat.id = v.expenseCategoryId
                   LEFT JOIN fin_journals j ON j.id = v.journalId
                   WHERE v.deletedAt IS NULL`;
        const params = [];
        if (status) { sql += " AND v.status = ?"; params.push(status); }
        if (costCenterId) { sql += " AND v.costCenterId = ?"; params.push(costCenterId); }
        if (from) { sql += " AND v.expenseDate >= ?"; params.push(from); }
        if (to) { sql += " AND v.expenseDate <= ?"; params.push(to); }
        if (sourceModule) { sql += " AND v.sourceModule = ?"; params.push(sourceModule); }
        sql += " ORDER BY v.expenseDate DESC, v.id DESC LIMIT 500";
        const [rows] = await pool.query(sql, params);
        res.json(rows);
    } catch (error) { handleError(res, "fetching expense vouchers", error); }
});

router.get("/expenses/:id", async (req, res) => {
    try {
        const [rows] = await pool.query(
            "SELECT * FROM fin_expense_vouchers WHERE id = ? AND deletedAt IS NULL",
            [req.params.id]
        );
        if (!rows.length) return res.status(404).json({ message: "Expense voucher not found" });
        res.json(rows[0]);
    } catch (error) { handleError(res, "fetching expense voucher", error); }
});

router.post("/expenses", async (req, res) => {
    try {
        const {
            voucherNumber, expenseDate, expenseCategoryId = null, accountId = null,
            costCenterId = null, employeeId = null, amount, gstAmount = 0,
            paymentMethod = "bank_transfer", description, status = "pending_approval",
        } = req.body;
        if (!voucherNumber || !expenseDate || !description || Number(amount) <= 0) {
            return res.status(400).json({ message: "voucherNumber, expenseDate, description and positive amount are required" });
        }
        const totalAmount = round2(Number(amount) + Number(gstAmount));
        const [result] = await pool.query(
            `INSERT INTO fin_expense_vouchers
             (voucherNumber, expenseDate, expenseCategoryId, accountId, costCenterId, employeeId,
              amount, gstAmount, totalAmount, paymentMethod, description, status, createdBy)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [voucherNumber, expenseDate, expenseCategoryId, accountId, costCenterId, employeeId,
             round2(amount), round2(gstAmount), totalAmount, paymentMethod, description, status,
             req.user?.id || null]
        );
        const [rows] = await pool.query("SELECT * FROM fin_expense_vouchers WHERE id = ?", [result.insertId]);
        res.status(201).json(rows[0]);
    } catch (error) { handleError(res, "creating expense voucher", error); }
});

router.patch("/expenses/:id/approve", async (req, res) => {
    try {
        const { post = true } = req.body || {};
        const [rows] = await pool.query(
            "SELECT * FROM fin_expense_vouchers WHERE id = ? AND deletedAt IS NULL",
            [req.params.id]
        );
        if (!rows.length) return res.status(404).json({ message: "Expense voucher not found" });
        if (!["draft", "pending_approval"].includes(rows[0].status)) {
            return res.status(400).json({ message: "Voucher is not awaiting approval" });
        }
        await pool.query(
            "UPDATE fin_expense_vouchers SET status = 'approved', approvedBy = ?, approvedAt = NOW() WHERE id = ?",
            [req.user?.id || null, req.params.id]
        );
        const [updated] = await pool.query("SELECT * FROM fin_expense_vouchers WHERE id = ?", [req.params.id]);
        if (post) return res.json(await postVoucher(updated[0], req.user?.id || null));
        res.json(updated[0]);
    } catch (error) { handleError(res, "approving expense voucher", error); }
});

router.patch("/expenses/:id/reject", async (req, res) => {
    try {
        const [result] = await pool.query(
            "UPDATE fin_expense_vouchers SET status = 'rejected' WHERE id = ? AND status IN ('draft', 'pending_approval')",
            [req.params.id]
        );
        if (result.affectedRows === 0) return res.status(400).json({ message: "Voucher cannot be rejected" });
        const [rows] = await pool.query("SELECT * FROM fin_expense_vouchers WHERE id = ?", [req.params.id]);
        res.json(rows[0]);
    } catch (error) { handleError(res, "rejecting expense voucher", error); }
});

router.post("/expenses/:id/post", async (req, res) => {
    try {
        const [rows] = await pool.query(
            "SELECT * FROM fin_expense_vouchers WHERE id = ? AND deletedAt IS NULL",
            [req.params.id]
        );
        if (!rows.length) return res.status(404).json({ message: "Expense voucher not found" });
        if (!["draft", "approved"].includes(rows[0].status)) {
            return res.status(400).json({ message: "Voucher must be draft or approved to post" });
        }
        res.json(await postVoucher(rows[0], req.user?.id || null));
    } catch (error) { handleError(res, "posting expense voucher", error); }
});

router.delete("/expenses/:id", async (req, res) => {
    try {
        const [result] = await pool.query(
            "UPDATE fin_expense_vouchers SET deletedAt = NOW() WHERE id = ? AND status = 'draft' AND journalId IS NULL",
            [req.params.id]
        );
        if (result.affectedRows === 0) return res.status(400).json({ message: "Only draft vouchers can be deleted" });
        res.json({ message: "Expense voucher deleted successfully" });
    } catch (error) { handleError(res, "deleting expense voucher", error); }
});

export default router;
