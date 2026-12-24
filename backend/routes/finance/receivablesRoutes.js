import express from "express";
import { pool } from "../../config/db.js";
import { authMiddleware } from "../../config/auth.js";
import { createJournal, cancelJournal } from "../../utils/financePosting.js";

const router = express.Router();
router.use(authMiddleware);

const handleError = (res, label, error) => {
    console.error(`Error ${label}:`, error);
    if (error.status) return res.status(error.status).json({ message: error.message });
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ message: `${label}: duplicate document or receipt number` });
    return res.status(500).json({ message: `Error ${label}`, error: error.message });
};

const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

router.get("/receivables", async (req, res) => {
    try {
        const { status, customerId, from, to, overdueOnly, search } = req.query;
        let sql = `SELECT r.*, cc.code AS costCenterCode, j.journalNumber
                   FROM fin_receivables r
                   LEFT JOIN fin_cost_centers cc ON cc.id = r.costCenterId
                   LEFT JOIN fin_journals j ON j.id = r.journalId
                   WHERE r.deletedAt IS NULL`;
        const params = [];
        if (status) { sql += " AND r.status = ?"; params.push(status); }
        if (customerId) { sql += " AND r.customerId = ?"; params.push(customerId); }
        if (from) { sql += " AND r.documentDate >= ?"; params.push(from); }
        if (to) { sql += " AND r.documentDate <= ?"; params.push(to); }
        if (overdueOnly === "true" || overdueOnly === "1") { sql += " AND r.dueDate < CURDATE() AND r.balanceAmount > 0"; }
        if (search) {
            sql += " AND (r.documentNumber LIKE ? OR r.customerName LIKE ?)";
            const like = `%${search}%`;
            params.push(like, like);
        }
        sql += " ORDER BY r.documentDate DESC, r.id DESC LIMIT 500";
        const [rows] = await pool.query(sql, params);
        res.json(rows);
    } catch (error) { handleError(res, "fetching receivables", error); }
});

router.get("/receivables/:id", async (req, res) => {
    try {
        const [rows] = await pool.query(
            "SELECT * FROM fin_receivables WHERE id = ? AND deletedAt IS NULL",
            [req.params.id]
        );
        if (!rows.length) return res.status(404).json({ message: "Receivable not found" });
        const [payments] = await pool.query(
            `SELECT p.*, a.code AS bankAccountCode, a.name AS bankAccountName
             FROM fin_receivable_payments p
             LEFT JOIN fin_accounts a ON a.id = p.bankAccountId
             WHERE p.receivableId = ? ORDER BY p.paymentDate DESC, p.id DESC`,
            [req.params.id]
        );
        res.json({ ...rows[0], payments });
    } catch (error) { handleError(res, "fetching receivable", error); }
});

router.post("/receivables", async (req, res) => {
    try {
        const {
            documentNumber, documentDate, dueDate, customerId = null, customerName,
            customerGstin = null, salesOrderId = null, costCenterId = null,
            taxableAmount = 0, gstAmount = 0, totalAmount, gstBreakdownJson = null,
            notes = null, status = "posted",
        } = req.body;
        if (!documentNumber || !documentDate || !dueDate || !customerName) {
            return res.status(400).json({ message: "documentNumber, documentDate, dueDate and customerName are required" });
        }
        const total = round2(totalAmount ?? (Number(taxableAmount) + Number(gstAmount)));
        const gst = round2(gstAmount);
        const taxable = round2(taxableAmount ?? Math.max(0, total - gst));
        if (total <= 0) return res.status(400).json({ message: "totalAmount must be positive" });

        let journalId = null;
        if (status === "posted") {
            const lines = [
                { accountCode: "1130", debit: total, credit: 0, narration: `AR ${documentNumber} - ${customerName}` },
            ];
            if (taxable > 0) lines.push({ accountCode: "4100", debit: 0, credit: taxable, narration: `Sales ${documentNumber}` });
            if (gst > 0) lines.push({
                accountCode: "2110", debit: 0, credit: gst,
                narration: `GST output ${documentNumber}`,
                gstAmount: gst, gstRateBp: taxable > 0 ? Math.round((gst / taxable) * 10000) : 1800,
                taxConfigCode: "GST18", taxDirection: "output", taxableAmount: taxable,
                partyName: customerName, partyGstin: customerGstin,
            });
            const result = await createJournal({
                journalDate: documentDate,
                journalType: "sales",
                description: `Receivable ${documentNumber} - ${customerName}`,
                referenceNo: documentNumber,
                costCenterId,
                status: "posted",
                lines,
                createdBy: req.user?.id || null,
                postedBy: req.user?.id || null,
            });
            journalId = result.journal.id;
        }

        const [result] = await pool.query(
            `INSERT INTO fin_receivables
             (documentNumber, documentDate, dueDate, customerId, customerName, customerGstin,
              salesOrderId, costCenterId, taxableAmount, gstAmount, totalAmount, balanceAmount,
              status, gstBreakdownJson, journalId, notes, createdBy)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                documentNumber, documentDate, dueDate, customerId, customerName, customerGstin,
                salesOrderId, costCenterId, taxable, gst, total, total, status,
                gstBreakdownJson ? JSON.stringify(gstBreakdownJson) : null, journalId, notes,
                req.user?.id || null,
            ]
        );
        const [rows] = await pool.query("SELECT * FROM fin_receivables WHERE id = ?", [result.insertId]);
        res.status(201).json(rows[0]);
    } catch (error) { handleError(res, "creating receivable", error); }
});

router.post("/receivables/:id/payments", async (req, res) => {
    try {
        const { receiptNumber, paymentDate, amount, paymentMethod = "bank_transfer",
                referenceNumber = null, bankAccountId = null, remarks = null } = req.body;
        const receiptAmt = round2(amount);
        if (!receiptNumber || !paymentDate || receiptAmt <= 0) {
            return res.status(400).json({ message: "receiptNumber, paymentDate and positive amount are required" });
        }
        const [rows] = await pool.query(
            "SELECT * FROM fin_receivables WHERE id = ? AND deletedAt IS NULL FOR UPDATE",
            [req.params.id]
        );
        if (!rows.length) return res.status(404).json({ message: "Receivable not found" });
        const doc = rows[0];
        if (doc.status === "cancelled") return res.status(400).json({ message: "Receivable is cancelled" });
        if (receiptAmt > round2(doc.balanceAmount)) {
            return res.status(400).json({ message: "Receipt exceeds outstanding balance" });
        }

        const bankCode = paymentMethod === "cash" ? "1110" : "1120";
        const journal = await createJournal({
            journalDate: paymentDate,
            journalType: "receipt",
            description: `Receipt ${receiptNumber} against ${doc.documentNumber}`,
            referenceNo: receiptNumber,
            costCenterId: doc.costCenterId,
            status: "posted",
            lines: [
                { accountCode: bankCode, debit: receiptAmt, credit: 0, narration: remarks || `Receipt from ${doc.customerName}` },
                { accountCode: "1130", debit: 0, credit: receiptAmt, narration: `Against ${doc.documentNumber}` },
            ],
            createdBy: req.user?.id || null,
            postedBy: req.user?.id || null,
        });

        const [paymentResult] = await pool.query(
            `INSERT INTO fin_receivable_payments
             (receiptNumber, receivableId, paymentDate, amount, paymentMethod, referenceNumber,
              bankAccountId, remarks, receivedBy, journalId)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [receiptNumber, doc.id, paymentDate, receiptAmt, paymentMethod, referenceNumber,
             bankAccountId, remarks, req.user?.id || null, journal.journal.id]
        );
        const newReceived = round2(Number(doc.receivedAmount) + receiptAmt);
        const newBalance = round2(Number(doc.balanceAmount) - receiptAmt);
        const newStatus = newBalance <= 0 ? "paid" : "partially_paid";
        await pool.query(
            "UPDATE fin_receivables SET receivedAmount = ?, balanceAmount = ?, status = ? WHERE id = ?",
            [newReceived, newBalance, newStatus, doc.id]
        );
        const [payment] = await pool.query(
            "SELECT * FROM fin_receivable_payments WHERE id = ?",
            [paymentResult.insertId]
        );
        res.status(201).json(payment[0]);
    } catch (error) { handleError(res, "recording receipt", error); }
});

router.patch("/receivables/:id/cancel", async (req, res) => {
    try {
        const [rows] = await pool.query("SELECT * FROM fin_receivables WHERE id = ?", [req.params.id]);
        if (!rows.length) return res.status(404).json({ message: "Receivable not found" });
        if (Number(rows[0].receivedAmount) > 0) {
            return res.status(400).json({ message: "Cannot cancel a receivable with receipts" });
        }
        if (rows[0].journalId) await cancelJournal(rows[0].journalId);
        await pool.query("UPDATE fin_receivables SET status = 'cancelled' WHERE id = ?", [req.params.id]);
        const [updated] = await pool.query("SELECT * FROM fin_receivables WHERE id = ?", [req.params.id]);
        res.json(updated[0]);
    } catch (error) { handleError(res, "cancelling receivable", error); }
});

router.delete("/receivables/:id", async (req, res) => {
    try {
        const [result] = await pool.query(
            "UPDATE fin_receivables SET deletedAt = NOW() WHERE id = ? AND status = 'draft' AND receivedAmount = 0",
            [req.params.id]
        );
        if (result.affectedRows === 0) {
            return res.status(400).json({ message: "Only draft receivables without receipts can be deleted" });
        }
        res.json({ message: "Receivable deleted successfully" });
    } catch (error) { handleError(res, "deleting receivable", error); }
});

export default router;
