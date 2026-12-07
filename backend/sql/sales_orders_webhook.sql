-- ============================================================
-- RFIPL - Minimal Sales Orders for Ronakfire webhook
-- ------------------------------------------------------------
-- Activates the sales-order slice needed for confirmed website orders.
-- No seed rows. Actor columns use users(id) so webhook imports can be
-- authored without an employee row.
-- ============================================================

CREATE TABLE IF NOT EXISTS customers (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    customerCode VARCHAR(50) NOT NULL,
    companyName VARCHAR(200) NOT NULL,
    contactPerson VARCHAR(150) NULL,
    phone VARCHAR(30) NULL,
    email VARCHAR(150) NULL,
    billingAddress TEXT NULL,
    shippingAddress TEXT NULL,
    city VARCHAR(100) NULL,
    state VARCHAR(100) NULL,
    country VARCHAR(100) NOT NULL DEFAULT 'India',
    pincode VARCHAR(20) NULL,
    gstNumber VARCHAR(50) NULL,
    source VARCHAR(30) NOT NULL DEFAULT 'manual',
    externalRef VARCHAR(100) NULL,
    isActive TINYINT(1) NOT NULL DEFAULT 1,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deletedAt DATETIME NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_customer_code (customerCode),
    UNIQUE KEY uq_customer_external (source, externalRef),
    KEY idx_customer_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sales_orders (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    salesOrderNumber VARCHAR(50) NOT NULL,
    customerId BIGINT UNSIGNED NOT NULL,
    orderDate DATE NOT NULL,
    expectedDispatchDate DATE NULL,
    totalAmount DECIMAL(14,2) NOT NULL DEFAULT 0,
    status ENUM(
        'draft',
        'pending_manager',
        'approved',
        'rejected',
        'partially_dispatched',
        'completed',
        'cancelled'
    ) NOT NULL DEFAULT 'draft',
    createdBy BIGINT UNSIGNED NULL,
    managerApprovedBy BIGINT UNSIGNED NULL,
    managerApprovedAt DATETIME NULL,
    managerRemarks TEXT NULL,
    source VARCHAR(30) NOT NULL DEFAULT 'manual',
    externalOrderNo VARCHAR(100) NULL,
    externalOrderId VARCHAR(100) NULL,
    poNumber VARCHAR(150) NULL,
    salesOwner VARCHAR(200) NULL,
    notes TEXT NULL,
    adminNote TEXT NULL,
    billingJson TEXT NULL,
    shippingJson TEXT NULL,
    taxableAmount DECIMAL(14,2) NOT NULL DEFAULT 0,
    gstAmount DECIMAL(14,2) NOT NULL DEFAULT 0,
    freightAmount DECIMAL(14,2) NOT NULL DEFAULT 0,
    discountAmount DECIMAL(14,2) NOT NULL DEFAULT 0,
    grandTotal DECIMAL(14,2) NOT NULL DEFAULT 0,
    currency VARCHAR(10) NOT NULL DEFAULT 'INR',
    syncedAt DATETIME NULL,
    webhookEventId VARCHAR(150) NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deletedAt DATETIME NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_sales_order_number (salesOrderNumber),
    UNIQUE KEY uq_sales_order_external (source, externalOrderNo),
    KEY idx_sales_order_status (status),
    KEY idx_sales_order_source (source),
    CONSTRAINT fk_sales_order_customer
        FOREIGN KEY (customerId) REFERENCES customers(id),
    CONSTRAINT fk_sales_order_created_by
        FOREIGN KEY (createdBy) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_sales_order_manager
        FOREIGN KEY (managerApprovedBy) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sales_order_items (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    salesOrderId BIGINT UNSIGNED NOT NULL,
    finishedProductId BIGINT UNSIGNED NOT NULL,
    orderedQuantity DECIMAL(18,4) NOT NULL,
    dispatchedQuantity DECIMAL(18,4) NOT NULL DEFAULT 0,
    unitId BIGINT UNSIGNED NOT NULL,
    unitPrice DECIMAL(14,2) NOT NULL,
    totalAmount DECIMAL(14,2) NOT NULL,
    sku VARCHAR(100) NULL,
    productName VARCHAR(200) NULL,
    optionsJson TEXT NULL,
    gstRateBp INT NULL,
    gstAmount DECIMAL(14,2) NOT NULL DEFAULT 0,
    lineTotal DECIMAL(14,2) NOT NULL DEFAULT 0,
    externalItemId VARCHAR(100) NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_sales_item_order (salesOrderId),
    CONSTRAINT fk_sales_item_order
        FOREIGN KEY (salesOrderId) REFERENCES sales_orders(id) ON DELETE CASCADE,
    CONSTRAINT fk_sales_item_product
        FOREIGN KEY (finishedProductId) REFERENCES finished_products(id),
    CONSTRAINT fk_sales_item_unit
        FOREIGN KEY (unitId) REFERENCES inventory_units(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
