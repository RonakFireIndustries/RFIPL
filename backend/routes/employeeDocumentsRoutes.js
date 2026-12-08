import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { pool } from "../config/db.js";

const router = express.Router();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const uploadsRoot = path.join(__dirname, "..", "uploads", "employee-documents");

function ensureUploadsDir() {
    fs.mkdirSync(uploadsRoot, { recursive: true });
}

function safeName(name = "document") {
    const base = path.basename(String(name)).replace(/[^a-zA-Z0-9._-]/g, "_");
    return base || "document";
}

function saveUploadedFile(fileData, fileName) {
    if (!fileData || typeof fileData !== "string") return null;
    const match = fileData.match(/^data:([^;]+);base64,(.+)$/);
    const base64 = match ? match[2] : fileData;
    const buffer = Buffer.from(base64, "base64");
    if (!buffer.length) return null;

    ensureUploadsDir();
    const stamp = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    const storedName = `${stamp}-${safeName(fileName)}`;
    const fullPath = path.join(uploadsRoot, storedName);
    fs.writeFileSync(fullPath, buffer);
    return `/uploads/employee-documents/${storedName}`;
}

function maybeResolveFilePath(body, existingPath = null) {
    const uploadedPath = saveUploadedFile(body.fileData, body.fileName || body.documentName || "document");
    if (uploadedPath) return uploadedPath;
    if (typeof body.filePath === "string" && body.filePath.trim()) return body.filePath.trim();
    return existingPath;
}

router.get("/employee/:employeeId", async (req, res) => {
    try {
        const [documents] = await pool.query(
            "SELECT * FROM employee_documents WHERE employeeId = ? AND deletedAt IS NULL ORDER BY documentType",
            [req.params.employeeId]
        );
        res.json(documents);
    } catch (error) {
        console.error("Error fetching employee documents:", error);
        res.status(500).json({ message: "Error fetching employee documents", error: error.message });
    }
});

router.get("/:id", async (req, res) => {
    try {
        const [documents] = await pool.query(
            "SELECT * FROM employee_documents WHERE id = ? AND deletedAt IS NULL",
            [req.params.id]
        );
        if (documents.length === 0) {
            return res.status(404).json({ message: "Document not found" });
        }
        res.json(documents[0]);
    } catch (error) {
        console.error("Error fetching document:", error);
        res.status(500).json({ message: "Error fetching document", error: error.message });
    }
});

router.post("/", async (req, res) => {
    try {
        const { employeeId, documentType, documentName, issuedDate, expiryDate } = req.body;
        const filePath = maybeResolveFilePath(req.body);
        if (!employeeId || !documentType || !filePath) {
            return res.status(400).json({ message: "employeeId, documentType and file are required" });
        }
        const finalName = (documentName && String(documentName).trim()) || safeName(req.body.fileName || "document");
        const [result] = await pool.query(
            `INSERT INTO employee_documents (employeeId, documentType, documentName, filePath, issuedDate, expiryDate)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [employeeId, documentType, finalName, filePath, issuedDate || null, expiryDate || null]
        );
        const [newDocument] = await pool.query("SELECT * FROM employee_documents WHERE id = ?", [result.insertId]);
        res.status(201).json(newDocument[0]);
    } catch (error) {
        console.error("Error creating document:", error);
        res.status(500).json({ message: "Error creating document", error: error.message });
    }
});

router.put("/:id", async (req, res) => {
    try {
        const [existingRows] = await pool.query(
            "SELECT * FROM employee_documents WHERE id = ? AND deletedAt IS NULL",
            [req.params.id]
        );
        if (existingRows.length === 0) {
            return res.status(404).json({ message: "Document not found" });
        }
        const existing = existingRows[0];
        const { documentType, documentName, issuedDate, expiryDate } = req.body;
        const filePath = maybeResolveFilePath(req.body, existing.filePath);
        const finalName = (documentName && String(documentName).trim()) || existing.documentName;

        const [result] = await pool.query(
            `UPDATE employee_documents SET documentType = ?, documentName = ?, filePath = ?,
             issuedDate = ?, expiryDate = ? WHERE id = ? AND deletedAt IS NULL`,
            [documentType || existing.documentType, finalName, filePath, issuedDate || null, expiryDate || null, req.params.id]
        );
        if (result.affectedRows === 0) {
            return res.status(404).json({ message: "Document not found" });
        }
        const [updatedDocument] = await pool.query("SELECT * FROM employee_documents WHERE id = ?", [req.params.id]);
        res.json(updatedDocument[0]);
    } catch (error) {
        console.error("Error updating document:", error);
        res.status(500).json({ message: "Error updating document", error: error.message });
    }
});

router.delete("/:id", async (req, res) => {
    try {
        const [result] = await pool.query(
            "UPDATE employee_documents SET deletedAt = NOW() WHERE id = ? AND deletedAt IS NULL",
            [req.params.id]
        );
        if (result.affectedRows === 0) {
            return res.status(404).json({ message: "Document not found" });
        }
        res.json({ message: "Document deleted successfully" });
    } catch (error) {
        console.error("Error deleting document:", error);
        res.status(500).json({ message: "Error deleting document", error: error.message });
    }
});

export default router;
