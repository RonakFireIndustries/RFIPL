# Ronakfire → RFIPL Sales Orders integration

When the Ronakfire sales team accepts a website order (status changes to `confirmed`),
Ronakfire sends a signed webhook to RFIPL. RFIPL imports it into the **Sales Orders**
area as an approved order, idempotently keyed by source + original order number.

## What is implemented

**RFIPL backend**
- `backend/sql/sales_orders_webhook.sql` — activates `customers`, `sales_orders`,
  `sales_order_items` with source/external-order, GST/freight/discount and user-based
  actor columns. Applied to the live database. No seed rows.
- `backend/routes/webhookRoutes.js` — `POST /api/webhooks/ronakfire/order-confirmed`.
- `backend/routes/salesOrdersRoutes.js` — list/detail API with `source` filter and search.
- `backend/index.js` — mounts `/api/webhooks`, `/api/customers`, `/api/sales-orders`
  and captures the raw JSON body for HMAC verification.
- `backend/sql/reset_all_data.sql` — updated to include the three new tables (80 total).

**RFIPL frontend**
- `frontend/src/pages/SalesOrders.jsx` — list + detail drawer (items, GST, addresses, notes).
- Route `/sales-orders`, Sales nav section and dashboard shortcut.

**Ronakfire site**
- `app/OrderWebhook.php` — builds the payload and sends the signed request.
- `app/controllers/admin.php` — fires the webhook only on transition into `confirmed`.
- `app/config.php` — `webhook` defaults.
- `config.local.php` — local `enabled` + shared secret (git-ignored).

## Configuration required before go-live

1. **RFIPL backend** — set `RONAKFIRE_WEBHOOK_SECRET` in the Vercel backend project
   (same value as `backend/.env`).
2. **Ronakfire production** — on the cPanel host, add to `config.local.php`:

   ```php
   'webhook' => [
       'enabled' => true,
       'secret' => '<same value as RONAKFIRE_WEBHOOK_SECRET>',
   ],
   ```

   The default URL is
   `https://rfipl-backend.vercel.app/api/webhooks/ronakfire/order-confirmed`;
   override `order_confirmed_url` only if the backend URL differs.

3. Deploy in this order: RFIPL backend → RFIPL frontend → Ronakfire site code and
   production `config.local.php`.

## Webhook contract

- Method/path: `POST /api/webhooks/ronakfire/order-confirmed`
- Headers: `X-Ronakfire-Timestamp` (epoch ms), `X-Ronakfire-Signature: sha256=<hex>`
- Signature: `HMAC-SHA256(secret, timestamp + "." + raw JSON body)`, max age 5 minutes.
- Event: `{ "event": "order.confirmed", "eventId": "...", "order": { ... } }`
- Money is sent in **paise** and GST rates in **basis points**; RFIPL stores rupees.
- Response `201` on first import, `200` with `duplicate: true` on replay, `401` on bad
  signature, `400` on unsupported event/non-confirmed status.

## Verification

After deployment, confirm an order in Ronakfire admin and check `/sales-orders` in RFIPL.
The order should appear with status **Approved**, a **Website** tag, item SKUs and GST
breakdown. Replaying the same confirmation must not create a second row.

Local verification already completed: signed import `201`, replay `200 duplicate`,
list/detail API correct, all temporary rows removed.
