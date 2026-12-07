import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useInteractions } from '@/components/ui/interactions';
import Table from '@/components/ui/Table';
import Drawer from '@/components/ui/Drawer';
import moduleStyles from './ModulePage.module.css';
import local from './SalesOrders.module.css';
import { getSalesOrder, getSalesOrders } from '@/api/sales';
import { formatDate, formatDateTime, formatMoney, formatQty, titleCase } from './inventory/utils';
import { DetailField, StatusBadge } from './inventory/PurchasingShared';

const SOURCE_OPTIONS = [
  { value: '', label: 'All sources' },
  { value: 'ronakfire', label: 'Ronakfire website' },
  { value: 'manual', label: 'Manual' },
];

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'approved', label: 'Approved' },
  { value: 'draft', label: 'Draft' },
  { value: 'pending_manager', label: 'Pending manager' },
  { value: 'partially_dispatched', label: 'Partially dispatched' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

function parseJson(value) {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function addressLines(address) {
  const parts = [
    address.company_name,
    address.contact_name,
    address.address_line1,
    address.address_line2,
    [address.city, address.state].filter(Boolean).join(', '),
    address.pincode,
    address.gstin ? `GSTIN: ${address.gstin}` : null,
  ].filter((part) => part !== null && part !== undefined && String(part).trim() !== '');
  return parts.length ? parts : null;
}

function AddressBlock({ title, value }) {
  const lines = addressLines(parseJson(value));
  return (
    <div className={local.addressBlock}>
      <span className={local.addressTitle}>{title}</span>
      {lines ? (
        lines.map((line, index) => <span key={index} className={local.addressLine}>{line}</span>)
      ) : (
        <span className={local.addressLine}>Not provided</span>
      )}
    </div>
  );
}

function optionSummary(optionsJson) {
  const options = parseJson(optionsJson);
  const groups = Array.isArray(options.groups) ? options.groups : [];
  if (!groups.length) return '';
  return groups.map((group) => group.value_label || group.name || '').filter(Boolean).join(', ');
}

export default function SalesOrders() {
  const { accessToken } = useAuth();
  const { error: toastError } = useInteractions();

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getSalesOrders(accessToken, { source, status, search });
      setRows(data);
    } catch (err) {
      toastError(err.message || 'Failed to load sales orders');
    } finally {
      setLoading(false);
    }
  }, [accessToken, source, status, search, toastError]);

  useEffect(() => { load(); }, [load]);

  const openDetail = async (row) => {
    setDetailLoading(true);
    try {
      setDetail(await getSalesOrder(row.id, accessToken));
    } catch (err) {
      toastError(err.message || 'Failed to load sales order detail');
    } finally {
      setDetailLoading(false);
    }
  };

  const columns = useMemo(() => [
    {
      key: 'displayOrderNo',
      label: 'Order No',
      getValue: (row) => row.externalOrderNo || row.salesOrderNumber,
      render: (row) => (
        <span className={local.orderNo}>
          {row.externalOrderNo || row.salesOrderNumber}
          {row.source === 'ronakfire' && <span className={local.webTag}>Website</span>}
        </span>
      ),
    },
    {
      key: 'customerName',
      label: 'Customer',
      render: (row) => row.customerName || row.customerCode || '—',
    },
    {
      key: 'orderDate',
      label: 'Order Date',
      render: (row) => formatDate(row.orderDate),
    },
    {
      key: 'poNumber',
      label: 'PO No',
      render: (row) => row.poNumber || '—',
    },
    {
      key: 'salesOwner',
      label: 'Sales Owner',
      render: (row) => row.salesOwner || '—',
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'grandTotal',
      label: 'Grand Total',
      align: 'right',
      getValue: (row) => Number(row.grandTotal || row.totalAmount || 0),
      render: (row) => formatMoney(row.grandTotal ?? row.totalAmount),
    },
  ], []);

  return (
    <div>
      <div className={moduleStyles.pageHeader}>
        <div>
          <h1 className={moduleStyles.pageTitle}>Sales Orders</h1>
          <p className={moduleStyles.pageSub}>
            Orders accepted on ronakfire.com arrive here automatically. Click a row for items,
            GST breakdown and addresses.
          </p>
        </div>
        <button type="button" className={moduleStyles.cancelBtn} onClick={load} disabled={loading}>
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      <div className={local.filters}>
        <label className={local.filter}>
          <span>Source</span>
          <select value={source} onChange={(e) => setSource(e.target.value)}>
            {SOURCE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>
        <label className={local.filter}>
          <span>Status</span>
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>
        <label className={`${local.filter} ${local.filterWide}`}>
          <span>Search</span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Order no, PO no or customer"
          />
        </label>
      </div>

      {loading && rows.length === 0 ? (
        <div className={moduleStyles.loading}>Loading sales orders…</div>
      ) : (
        <Table
          columns={columns}
          data={rows}
          onRowClick={openDetail}
          searchable={false}
          paginate
          pageSize={15}
          emptyMessage="No sales orders found for these filters"
        />
      )}

      <Drawer
        isOpen={Boolean(detail || detailLoading)}
        onClose={() => { setDetail(null); setDetailLoading(false); }}
        title={detail ? `Order ${detail.externalOrderNo || detail.salesOrderNumber}` : 'Order'}
        width={640}
      >
        {detailLoading || !detail ? (
          <div className={moduleStyles.loading}>Loading order…</div>
        ) : (
          <div className={local.detail}>
            <div className={local.detailGrid}>
              <DetailField label="Status"><StatusBadge status={detail.status} /></DetailField>
              <DetailField label="Source">{titleCase(detail.source || 'manual')}</DetailField>
              <DetailField label="Order date">{formatDate(detail.orderDate)}</DetailField>
              <DetailField label="Confirmed at">{formatDateTime(detail.managerApprovedAt)}</DetailField>
              <DetailField label="Customer">{detail.customerName || '—'}</DetailField>
              <DetailField label="Sales owner">{detail.salesOwner || '—'}</DetailField>
              <DetailField label="PO number">{detail.poNumber || '—'}</DetailField>
              <DetailField label="Synced at">{formatDateTime(detail.syncedAt)}</DetailField>
            </div>

            <h4 className={local.sectionTitle}>Items</h4>
            {detail.items?.length ? (
              <div className={local.tableScroll}>
                <table className={local.itemsTable}>
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>SKU</th>
                      <th className={local.right}>Qty</th>
                      <th className={local.right}>Rate</th>
                      <th className={local.right}>GST</th>
                      <th className={local.right}>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.items.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <span>{item.productName || item.finishedProductName || '—'}</span>
                          {optionSummary(item.optionsJson) && (
                            <span className={local.itemOptions}>{optionSummary(item.optionsJson)}</span>
                          )}
                        </td>
                        <td>{item.sku || '—'}</td>
                        <td className={local.right}>{formatQty(item.orderedQuantity)}</td>
                        <td className={local.right}>{formatMoney(item.unitPrice)}</td>
                        <td className={local.right}>{formatMoney(item.gstAmount)}</td>
                        <td className={local.right}>{formatMoney(item.lineTotal ?? item.totalAmount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className={local.muted}>No items recorded.</p>
            )}

            <h4 className={local.sectionTitle}>Amounts</h4>
            <div className={local.detailGrid}>
              <DetailField label="Taxable value">{formatMoney(detail.taxableAmount)}</DetailField>
              <DetailField label="GST">{formatMoney(detail.gstAmount)}</DetailField>
              <DetailField label="Freight">{formatMoney(detail.freightAmount)}</DetailField>
              <DetailField label="Discount">{formatMoney(detail.discountAmount)}</DetailField>
              <DetailField label="Grand total"><strong>{formatMoney(detail.grandTotal)}</strong></DetailField>
            </div>

            <h4 className={local.sectionTitle}>Addresses</h4>
            <div className={local.addressGrid}>
              <AddressBlock title="Billing" value={detail.billingJson} />
              <AddressBlock title="Shipping" value={detail.shippingJson} />
            </div>

            {(detail.notes || detail.adminNote || detail.managerRemarks) && (
              <>
                <h4 className={local.sectionTitle}>Notes</h4>
                {detail.notes && <p className={local.note}>{detail.notes}</p>}
                {detail.adminNote && <p className={local.note}>{detail.adminNote}</p>}
                {detail.managerRemarks && <p className={local.note}>{detail.managerRemarks}</p>}
              </>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}
