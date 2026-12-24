import express from "express";
import { pool } from "../../config/db.js";
import { authMiddleware } from "../../config/auth.js";
import { createJournal, cancelJournal } from "../../utils/financePosting.js";

const router = express.Router();
router.use(authMiddleware);

const handleError = (res, label, error) => {
    console.error(`Error ${label}:`, error);
    if (error.status) return res.status(error.status).json({ message: error.message });
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ message: `${label}: duplicate document or payment number` });
    return res.status(500).json({ message: `Error ${label}`, error: error.message });
};

const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

router.get("/payables", async (req, res) => {
    try {
        const { status, supplierId, from, to, overdueOnly, search } = req.query;
        let sql = `SELECT p.*, cc.code AS costCenterCode, j.journalNumber
                   FROM fin_payables p
                   LEFT JOIN fin_cost_centers cc ON cc.id = p.costCenterId
                   LEFT JOIN fin_journals j ON j.id = p.journalId
                   WHERE p.deletedAt IS NULL`;
        const params = [];
        if (status) { sql += " AND p.status = ?"; params.push(status); }
        if (supplierId) { sql += " AND p.supplierId = ?"; params.push(supplierId); }
        if (from) { sql += " AND p.documentDate >= ?"; params.push(from); }
        if (to) { sql += " AND p.documentDate <= ?"; params.push(to); }
        if (overdueOnly === "true" || overdueOnly === "1") { sql += " AND p.dueDate < CURDATE() AND p.balanceAmount > 0"; }
        if (search) {
            sql += " AND (p.documentNumber LIKE ? OR p.supplierName LIKE ?)";
            const like = `%${search}%`;
            params.push(like, like);
        }
        sql += " ORDER BY p.documentDate DESC, p.id DESC LIMIT 500";
        const [rows] = await pool.query(sql, params);
        res.json(rows);
    } catch (error) { handleError(res, "fetching payables", error); }
});

router.get("/payables/:id", async (req, res) => {
    try {
        const [rows] = await pool.query(
            "SELECT * FROM fin_payables WHERE id = ? AND deletedAt IS NULL",
            [req.params.id]
        );
        if (!rows.length) return res.status(404).json({ message: "Payable not found" });
        const [payments] = await pool.query(
            `SELECT p.*, a.code AS bankAccountCode, a.name AS bankAccountName
             FROM fin_payable_payments p
             LEFT JOIN fin_accounts a ON a.id = p.bankAccountId
             WHERE p.payableId = ? ORDER BY p.paymentDate DESC, p.id DESC`,
            [req.params.id]
        );
        res.json({ ...rows[0], payments });
    } catch (error) { handleError(res, "fetching payable", error); }
});

router.post("/payables", async (req, res) => {
    try {
        const {
            documentNumber, documentDate, dueDate, supplierId = null, supplierName,
            supplierGstin = null, purchaseOrderId = null, costCenterId = null,
            taxableAmount = 0, gstAmount = 0, totalAmount, expenseAccountCode = "5100",
            gstBreakdownJson = null, notes = null, status = "posted",
        } = req.body;
        if (!documentNumber || !documentDate || !dueDate || !supplierName) {
            return res.status(400).json({ message: "documentNumber, documentDate, dueDate and supplierName are required" });
        }
        const total = round2(totalAmount ?? (Number(taxableAmount) + Number(gstAmount)));
        const gst = round2(gstAmount);
        const taxable = round2(taxableAmount ?? Math.max(0, total - gst));
        if (total <= 0) return res.status(400).json({ message: "totalAmount must be positive" });

        let journalId = null;
        if (status === "posted") {
            const lines = [
                { accountCode: expenseAccountCode, debit: taxable, credit: 0, narration: `Purchase ${documentNumber}` },
            ];
            if (gst > 0) lines.push({
                accountCode: "1140", debit: gst, credit: 0,
                narration: `GST input ${documentNumber}`,
                gstAmount: gst, gstRateBp: taxable > 0 ? Math.round((gst / taxable) * 10000) : 1800,
                taxConfigCode: "GST18", taxDirection: "input", taxableAmount: taxable,
                partyName: supplierName, partyGstin: supplierGstin,
            });
            lines.push({ accountCode: "2130", debit: 0, credit: total, narration: `AP ${documentNumber} - ${supplierName}` });
            const journal = await createJournal({
                journalDate: documentDate,
                journalType: "purchase",
                description: `Payable ${documentNumber} - ${supplierName}`,
                referenceNo: documentNumber,
                costCenterId,
                status: "posted",
                lines,
                createdBy: req.user?.id || null,
                postedBy: req.user?.id || null,
            });
            journalId = journal.journal.id;
        }

        const [result] = await pool.query(
            `INSERT INTO fin_payables
             (documentNumber, documentDate, dueDate, supplierId, supplierName, supplierGstin,
              purchaseOrderId, costCenterId, taxableAmount, gstAmount, totalAmount, balanceAmount,
              status, gstBreakdownJson, journalId, notes, createdBy)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                documentNumber, documentDate, dueDate, supplierId, supplierName, supplierGstin,
                purchaseOrderId, costCenterId, taxable, gst, total, total, status,
                gstBreakdownJson ? JSON.stringify(gstBreakdownJson) : null, journalId, notes,
                req.user?.id || null,
            ]
        );
        const [rows] = await pool.query("SELECT * FROM fin_payables WHERE id = ?", [result.insertId]);
        res.status(201).json(rows[0]);
    } catch (error) { handleError(res, "creating payable", error); }
});

router.post("/payables/:id/payments", async (req, res) => {
    try {
        const { paymentNumber, paymentDate, amount, paymentMethod = "bank_transfer",
                referenceNumber = null, bankAccountId = null, remarks = null } = req.body;
        const payAmt = round2(amount);
        if (!paymentNumber || !paymentDate || payAmt <= 0) {
            return res.status(400).json({ message: "paymentNumber, paymentDate and positive amount are required" });
        }
        const [rows] = await pool.query(
            "SELECT * FROM fin_payables WHERE id = ? AND deletedAt IS NULL FOR UPDATE",
            [req.params.id]
        );
        if (!rows.length) return res.status(404).json({ message: "Payable not found" });
        const doc = rows[0];
        if (doc.status === "cancelled") return res.status(400).json({ message: "Payable is cancelled" });
        if (payAmt > round2(doc.balanceAmount)) {
            return res.status(400).json({ message: "Payment exceeds outstanding balance" });
        }

        const bankCode = paymentMethod === "cash" ? "1110" : "1120";
        const journal = await createJournal({
            journalDate: paymentDate,
            journalType: "payment",
            description: `Payment ${paymentNumber} against ${doc.documentNumber}`,
            referenceNo: paymentNumber,
            costCenterId: doc.costCenterId,
            status: "posted",
            lines: [
                { accountCode: "2130", debit: payAmt, credit: 0, narration: `Against ${doc.documentNumber}` },
                { accountCode: bankCode, debit: 0, credit: payAmt, narration: remarks || `Payment to ${doc.supplierName}` },
            ],
            createdBy: req.user?.id || null,
            postedBy: req.user?.id || null,
        });

        const [paymentResult] = await pool.query(
            `INSERT INTO fin_payable_payments
             (paymentNumber, payableId, paymentDate, amount, paymentMethod, referenceNumber,
              bankAccountId, remarks, paidBy, journalId)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [paymentNumber, doc.id, paymentDate, payAmt, paymentMethod, referenceNumber,
             bankAccountId, remarks, req.user?.id || null, journal.journal.id]
        );
        const newPaid = round2(Number(doc.paidAmount) + payAmt);
        const newBalance = round2(Number(doc.balanceAmount) - payAmt);
        const newStatus = newBalance <= 0 ? "paid" : "partially_paid";
        await pool.query(
            "UPDATE fin_payables SET paidAmount = ?, balanceAmount = ?, status = ? WHERE id = ?",
            [newPaid, newBalance, newStatus, doc.id]
        );
        const [payment] = await pool.query(
            "SELECT * FROM fin_payable_payments WHERE id = ?",
            [paymentResult.insertId]
        );
        res.status(201).json(payment[0]);
    } catch (error) { handleError(res, "recording payment", error); }
});

router.patch("/payables/:id/cancel", async (req, res) => {
    try {
        const [rows] = await pool.query("SELECT * FROM fin_payables WHERE id = ?", [req.params.id]);
        if (!rows.length) return res.status(404).json({ message: "Payable not found" });
        if (Number(rows[0].paidAmount) > 0) {
            return res.status(400).json({ message: "Cannot cancel a payable with payments" });
        }
        if (rows[0].journalId) await cancelJournal(rows[0].journalId);
        await pool.query("UPDATE fin_payables SET status = 'cancelled' WHERE id = ?", [req.params.id]);
        const [updated] = await pool.query("SELECT * FROM fin_payables WHERE id = ?", [req.params.id]);
        res.json(updated[0]);
    } catch (error) { handleError(res, "cancelling payable", error); }
});

router.delete("/payables/:id", async (req, res) => {
    try {
        const [result] = await pool.query(
            "UPDATE fin_payables SET deletedAt = NOW() WHERE id = ? AND status = 'draft' AND paidAmount = 0",
            [req.params.id]
        );
        if (result.affectedRows === 0) {
            return res.status(400).json({ message: "Only draft payables without payments can be deleted" });
        }
        res.json({ message: "Payable deleted successfully" });
    } catch (error) { handleError(res, "deleting payable", error); }
});

export default router;
