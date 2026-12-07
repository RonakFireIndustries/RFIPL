import express from "express";
import crypto from "node:crypto";
import { pool } from "../config/db.js";

const router = express.Router();

function webhookSecret() {
    return process.env.RONAKFIRE_WEBHOOK_SECRET || "";
}

const MAX_AGE_MS = 5 * 60 * 1000;

function error(res, status, message) {
    return res.status(status).json({ ok: false, message });
}

function num(value, fallback = 0) {
    if (value === null || value === undefined || value === "") return fallback;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}

function money(paise, fallback = 0) {
    return (num(paise, fallback) / 100).toFixed(2);
}

function text(value, max = 255) {
    if (value === null || value === undefined) return "";
    return String(value).replace(/[\u0000-\u001F]/g, " ").trim().slice(0, max);
}

function nullableText(value, max = 255) {
    const cleaned = text(value, max);
    return cleaned === "" ? null : cleaned;
}

function jsonText(value) {
    if (value === null || value === undefined) return null;
    if (typeof value === "string") return value.slice(0, 65535);
    try {
        return JSON.stringify(value).slice(0, 65535);
    } catch {
        return null;
    }
}

function signatureIsValid(req) {
    const timestamp = String(req.get("X-Ronakfire-Timestamp") || "");
    const signature = String(req.get("X-Ronakfire-Signature") || "");
    if (!timestamp || !signature || !req.rawBody) return false;

    const sentAt = Number(timestamp);
    if (!Number.isFinite(sentAt) || Math.abs(Date.now() - sentAt) > MAX_AGE_MS) return false;

    const expected = `sha256=${crypto
        .createHmac("sha256", webhookSecret())
        .update(`${timestamp}.${req.rawBody}`)
        .digest("hex")}`;

    const a = Buffer.from(expected);
    const b = Buffer.from(signature);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function customerCodeFor(customer, orderNo) {
    const key = customer.id
        ? `id:${customer.id}`
        : customer.email
            ? `email:${String(customer.email).toLowerCase()}`
            : `order:${orderNo}`;
    return `RONAK-${crypto.createHash("sha1").update(key).digest("hex").slice(0, 10).toUpperCase()}`;
}

function addressLine(address, key) {
    if (!address || typeof address !== "object") return null;
    return nullableText(address[key], 200);
}

async function upsertCustomer(connection, customer, billing, orderNo) {
    const externalRef = customer.id
        ? String(customer.id)
        : customer.email
            ? String(customer.email).toLowerCase()
            : null;
    const customerCode = customerCodeFor(customer, orderNo);
    const companyName = text(customer.companyName || billing.company_name || orderNo, 200);
    const values = [
        companyName,
        nullableText(customer.contactName || billing.contact_name, 150),
        nullableText(customer.phone || billing.phone, 30),
        nullableText(customer.email || billing.email, 150),
        nullableText(
            [billing.address_line1, billing.address_line2].filter(Boolean).join(", "),
            1000
        ),
        nullableText(billing.city, 100),
        nullableText(billing.state, 100),
        nullableText(billing.pincode, 20),
        nullableText(customer.gstin || billing.gstin, 50),
    ];

    const [byExternal] = externalRef
        ? await connection.query(
            "SELECT id FROM customers WHERE source = 'ronakfire' AND externalRef = ? LIMIT 1",
            [externalRef]
        )
        : [[]];
    let customerId = byExternal[0]?.id;

    if (!customerId) {
        const [byCode] = await connection.query(
            "SELECT id FROM customers WHERE customerCode = ? LIMIT 1",
            [customerCode]
        );
        customerId = byCode[0]?.id;
    }

    if (!customerId && values[3]) {
        const [byEmail] = await connection.query(
            "SELECT id FROM customers WHERE email = ? AND deletedAt IS NULL LIMIT 1",
            [values[3]]
        );
        customerId = byEmail[0]?.id;
    }

    if (customerId) {
        await connection.query(
            `UPDATE customers
             SET companyName = ?, contactPerson = ?, phone = ?, email = ?,
                 billingAddress = ?, city = ?, state = ?, pincode = ?, gstNumber = ?,
                 source = 'ronakfire', externalRef = ?, deletedAt = NULL
             WHERE id = ?`,
            [...values, externalRef, customerId]
        );
        return customerId;
    }

    const [result] = await connection.query(
        `INSERT INTO customers
            (customerCode, companyName, contactPerson, phone, email,
             billingAddress, city, state, country, pincode, gstNumber,
             source, externalRef, isActive)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'India', ?, ?, 'ronakfire', ?, 1)`,
        [customerCode, ...values, externalRef]
    );
    return result.insertId;
}

async function ensureFinishedProduct(connection, item, unitId, unitPrice) {
    const sku = text(item.sku || (item.productId ? `RONAK-${item.productId}` : ""), 100)
        || `RONAK-${crypto.createHash("sha1").update(text(item.name, 200)).digest("hex").slice(0, 10)}`;
    const name = text(item.name || sku, 200);

    const [products] = await connection.query(
        "SELECT id FROM finished_products WHERE sku = ? LIMIT 1",
        [sku]
    );
    if (products[0]?.id) return products[0].id;

    const [result] = await connection.query(
        `INSERT INTO finished_products
            (sku, name, unitId, description, sellingPrice, isActive)
         VALUES (?, ?, ?, ?, ?, 1)`,
        [sku, name, unitId, "Imported from Ronakfire", unitPrice]
    );
    return result.insertId;
}

router.post("/ronakfire/order-confirmed", async (req, res) => {
    if (!webhookSecret()) {
        return error(res, 503, "Ronakfire webhook secret is not configured");
    }
    if (!signatureIsValid(req)) {
        return error(res, 401, "Invalid webhook signature");
    }

    const payload = req.body || {};
    if (payload.event !== "order.confirmed") {
        return error(res, 400, "Unsupported webhook event");
    }

    const order = payload.order || {};
    if (order.status !== "confirmed") {
        return error(res, 400, "Only confirmed orders are accepted");
    }

    const orderNo = text(order.orderNo, 100);
    const items = Array.isArray(order.items) ? order.items : [];
    if (!orderNo || items.length === 0) {
        return error(res, 400, "orderNo and at least one item are required");
    }

    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();

        const [existing] = await connection.query(
            "SELECT id, salesOrderNumber FROM sales_orders WHERE source = 'ronakfire' AND externalOrderNo = ? LIMIT 1",
            [orderNo]
        );
        if (existing[0]) {
            await connection.rollback();
            return res.status(200).json({
                ok: true,
                duplicate: true,
                salesOrderId: existing[0].id,
                salesOrderNumber: existing[0].salesOrderNumber,
            });
        }

        const [[unitRow]] = await connection.query(
            "SELECT id FROM inventory_units ORDER BY id LIMIT 1"
        );
        if (!unitRow?.id) {
            throw new Error("No inventory unit is configured");
        }

        const billing = order.billing || {};
        const shipping = order.shipping || {};
        const customer = order.customer || {};
        const customerId = await upsertCustomer(connection, customer, billing, orderNo);

        const preparedItems = [];
        let itemSubtotalPaise = 0;
        let itemGstPaise = 0;

        for (const item of items) {
            const qty = num(item.qty, 0);
            const unitPricePaise = num(item.unitPricePaise, 0);
            if (!(qty > 0)) {
                throw new Error(`Item ${item.sku || item.name || ""} has an invalid quantity`);
            }
            const lineSubtotalPaise = num(
                item.lineSubtotalPaise,
                Math.round(unitPricePaise * qty)
            );
            const lineGstPaise = num(item.lineGstPaise, 0);
            const lineTotalPaise = num(item.lineTotalPaise, lineSubtotalPaise + lineGstPaise);
            const productId = await ensureFinishedProduct(connection, item, unitRow.id, money(unitPricePaise));

            preparedItems.push({
                productId,
                qty,
                unitPrice: money(unitPricePaise),
                lineSubtotal: money(lineSubtotalPaise),
                gstRateBp: item.gstRateBp === undefined || item.gstRateBp === "" ? null : num(item.gstRateBp, null),
                gstAmount: money(lineGstPaise),
                lineTotal: money(lineTotalPaise),
                sku: text(item.sku, 100) || null,
                name: text(item.name, 200) || null,
                options: jsonText(item.options),
                externalItemId: item.id === undefined || item.id === null ? null : String(item.id),
            });
            itemSubtotalPaise += lineSubtotalPaise;
            itemGstPaise += lineGstPaise;
        }

        const amounts = order.amounts || {};
        const subtotalPaise = num(amounts.subtotalPaise, itemSubtotalPaise);
        const gstPaise = num(amounts.gstPaise, itemGstPaise);
        const freightPaise = num(amounts.freightPaise, 0);
        const discountPaise = num(amounts.discountPaise, 0);
        const grandTotalPaise = num(
            amounts.grandTotalPaise,
            subtotalPaise + gstPaise + freightPaise - discountPaise
        );

        const orderDate = text(order.placedAt, 10) || new Date().toISOString().slice(0, 10);
        const salesOwner = order.salesOwner
            ? text(order.salesOwner.name || order.salesOwner.email, 200) || null
            : null;
        const managerRemarks = order.confirmedBy
            ? `Accepted on Ronakfire by ${text(order.confirmedBy.name || order.confirmedBy.email, 200)}`
            : "Accepted on Ronakfire";

        const [result] = await connection.query(
            `INSERT INTO sales_orders
                (salesOrderNumber, customerId, orderDate, totalAmount, status,
                 managerApprovedAt, managerRemarks, source, externalOrderNo,
                 externalOrderId, poNumber, salesOwner, notes, adminNote,
                 billingJson, shippingJson, taxableAmount, gstAmount,
                 freightAmount, discountAmount, grandTotal, currency,
                 syncedAt, webhookEventId)
             VALUES (?, ?, ?, ?, 'approved', ?, ?, 'ronakfire', ?, ?, ?, ?,
                     ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?)`,
            [
                orderNo,
                customerId,
                orderDate,
                money(subtotalPaise),
                order.confirmedAt ? nullableText(order.confirmedAt, 30) : null,
                managerRemarks,
                orderNo,
                order.id === undefined || order.id === null ? null : String(order.id),
                nullableText(order.poNumber, 150),
                salesOwner,
                nullableText(order.notes, 5000),
                nullableText(order.adminNote, 5000),
                jsonText(billing),
                jsonText(shipping),
                money(subtotalPaise),
                money(gstPaise),
                money(freightPaise),
                money(discountPaise),
                money(grandTotalPaise),
                text(amounts.currency, 10) || "INR",
                nullableText(payload.eventId, 150),
            ]
        );

        const salesOrderId = result.insertId;
        for (const item of preparedItems) {
            await connection.query(
                `INSERT INTO sales_order_items
                    (salesOrderId, finishedProductId, orderedQuantity, unitId,
                     unitPrice, totalAmount, sku, productName, optionsJson,
                     gstRateBp, gstAmount, lineTotal, externalItemId)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    salesOrderId,
                    item.productId,
                    item.qty,
                    unitRow.id,
                    item.unitPrice,
                    item.lineSubtotal,
                    item.sku,
                    item.name,
                    item.options,
                    item.gstRateBp,
                    item.gstAmount,
                    item.lineTotal,
                    item.externalItemId,
                ]
            );
        }

        await connection.commit();
        return res.status(201).json({
            ok: true,
            duplicate: false,
            salesOrderId,
            salesOrderNumber: orderNo,
            itemCount: preparedItems.length,
        });
    } catch (error) {
        await connection.rollback();
        console.error("Ronakfire webhook failed:", error);
        if (error?.code === "ER_DUP_ENTRY") {
            const [duplicate] = await pool.query(
                "SELECT id, salesOrderNumber FROM sales_orders WHERE source = 'ronakfire' AND externalOrderNo = ? LIMIT 1",
                [orderNo]
            );
            if (duplicate[0]) {
                return res.status(200).json({
                    ok: true,
                    duplicate: true,
                    salesOrderId: duplicate[0].id,
                    salesOrderNumber: duplicate[0].salesOrderNumber,
                });
            }
        }
        return error(res, 500, error.message || "Failed to import confirmed order");
    } finally {
        connection.release();
    }
});

export default router;
