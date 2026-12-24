import { useState, useEffect, useCallback } from 'react';
import Table from '@/components/ui/Table';
import Modal from '@/components/ui/Modal';
import FormField from '@/components/ui/FormField';
import { formatINR, formatDate } from '@/api/finance';
import styles from '@/pages/ModulePage.module.css';
import fin from '@/pages/Finance.module.css';

const STATUSES = ['draft', 'posted', 'partially_paid', 'paid', 'overdue', 'cancelled'];
const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'upi', label: 'UPI' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'card', label: 'Card' },
  { value: 'adjustment', label: 'Adjustment' },
];

const today = () => new Date().toISOString().slice(0, 10);
const badgeClass = (v) => (
  v === 'paid' || v === 'posted' ? styles.badgeGreen
    : v === 'cancelled' || v === 'overdue' ? styles.badgeRed
      : styles.badgeGray
);

export default function PartyLedgerTab({ config, token }) {
  const {
    title, partyLabel, paidLabel, docLabel, numberLabel,
    partyIdField, partyNameField, partyGstinField, extraField,
    list, detail, create, payment, cancel,
  } = config;

  const emptyDoc = () => ({
    documentNumber: '', documentDate: today(), dueDate: '',
    [partyIdField]: '', [partyNameField]: '', [partyGstinField]: '',
    taxableAmount: 0, gstAmount: 0, totalAmount: '',
    [extraField?.key || 'notes']: '', status: 'posted',
  });
  const emptyPayment = () => ({
    [numberLabel]: '', paymentDate: today(), amount: '', paymentMethod: 'bank_transfer',
    referenceNumber: '', bankAccountId: '', remarks: '',
  });

  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({ status: '', from: '', to: '', overdueOnly: false, search: '' });
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(emptyDoc());
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailData, setDetailData] = useState(null);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [paymentTarget, setPaymentTarget] = useState(null);
  const [paymentForm, setPaymentForm] = useState(emptyPayment());
  const [paymentError, setPaymentError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const rows = await list(filters, token);
      setData(Array.isArray(rows) ? rows : []);
    } catch (err) { setError(err.message || `Failed to load ${title.toLowerCase()}`); }
    finally { setLoading(false); }
  }, [list, filters, token, title]);

  useEffect(() => { load(); }, [load]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setFormError('');
    const taxable = Number(form.taxableAmount) || 0;
    const gst = Number(form.gstAmount) || 0;
    setSubmitting(true);
    try {
      await create({
        ...form,
        [partyIdField]: form[partyIdField] ? Number(form[partyIdField]) : null,
        taxableAmount: taxable,
        gstAmount: gst,
        totalAmount: form.totalAmount === '' ? taxable + gst : Number(form.totalAmount),
      }, token);
      setCreateOpen(false);
      load();
    } catch (err) { setFormError(err.message || 'Failed to save'); }
    finally { setSubmitting(false); }
  };

  const openDetail = async (row) => {
    try {
      setDetailData(await detail(row.id, token));
      setDetailOpen(true);
    } catch (err) { alert(err.message); }
  };

  const openPayment = (row) => {
    setPaymentTarget(row);
    setPaymentForm({ ...emptyPayment(), amount: row.balanceAmount || '' });
    setPaymentError('');
    setPaymentOpen(true);
  };

  const handlePayment = async (e) => {
    e.preventDefault();
    setPaymentError('');
    setSubmitting(true);
    try {
      await payment(paymentTarget.id, {
        ...paymentForm,
        amount: Number(paymentForm.amount),
        bankAccountId: paymentForm.bankAccountId ? Number(paymentForm.bankAccountId) : null,
      }, token);
      setPaymentOpen(false);
      load();
    } catch (err) { setPaymentError(err.message || 'Failed to record payment'); }
    finally { setSubmitting(false); }
  };

  const handleCancel = async (row) => {
    if (!confirm(`Cancel ${docLabel} "${row.documentNumber}"?`)) return;
    try { await cancel(row.id, token); load(); } catch (err) { alert(err.message); }
  };

  const columns = [
    { key: 'documentNumber', label: docLabel, width: '130px' },
    { key: 'documentDate', label: 'Date', width: '115px', render: (v) => (v ? String(v).split('T')[0] : '') },
    { key: 'dueDate', label: 'Due Date', width: '115px', render: (v) => (v ? String(v).split('T')[0] : '') },
    { key: partyNameField, label: partyLabel },
    { key: 'taxableAmount', label: 'Taxable', align: 'right', render: (v) => <span className={fin.money}>{formatINR(v)}</span> },
    { key: 'gstAmount', label: 'GST', align: 'right', render: (v) => <span className={fin.money}>{formatINR(v)}</span> },
    { key: 'totalAmount', label: 'Total', align: 'right', render: (v) => <span className={fin.money}>{formatINR(v)}</span> },
    { key: config.paidField, label: paidLabel, align: 'right', render: (v) => <span className={fin.money}>{formatINR(v)}</span> },
    { key: 'balanceAmount', label: 'Balance', align: 'right', render: (v) => <span className={fin.money}>{formatINR(v)}</span> },
    { key: 'status', label: 'Status', width: '130px', render: (v) => <span className={badgeClass(v)}>{v}</span> },
    { key: 'id', label: '', width: '190px', render: (_, row) => (
      <div className={styles.actions}>
        <button className={styles.editBtn} onClick={(e) => { e.stopPropagation(); openDetail(row); }}>View</button>
        {row.status !== 'cancelled' && row.status !== 'paid' && (
          <button className={styles.editBtn} onClick={(e) => { e.stopPropagation(); openPayment(row); }}>{config.paymentAction}</button>
        )}
        {row.status !== 'cancelled' && (
          <button className={styles.deleteBtn} onClick={(e) => { e.stopPropagation(); handleCancel(row); }}>Cancel</button>
        )}
      </div>
    ) },
  ];

  return (
    <div>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>{title}</h1>
          <p className={styles.pageSub}>{data.length} documents</p>
        </div>
        <button className={styles.primaryBtn} onClick={() => { setForm(emptyDoc()); setFormError(''); setCreateOpen(true); }}>+ New {docLabel}</button>
      </div>

      <div className={fin.filterBar}>
        <input type="search" className={fin.filterInput} placeholder={`Search ${docLabel}, ${partyLabel.toLowerCase()}...`} value={filters.search} onChange={(e) => setFilters({ ...filters, search: e.target.value })} />
        <select className={styles.filterSelect} value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
          <option value="">All Status</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
        </select>
        <input type="date" className={fin.filterInput} title="From date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} />
        <input type="date" className={fin.filterInput} title="To date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} />
        <label className={styles.checkLabel}>
          <input type="checkbox" checked={filters.overdueOnly} onChange={(e) => setFilters({ ...filters, overdueOnly: e.target.checked })} /> Overdue only
        </label>
      </div>
      {error && <div className={styles.error} style={{ marginBottom: 12 }}>{error}</div>}
      {loading ? <div className={styles.loading}>Loading...</div> : (
        <Table columns={columns} data={data} onRowClick={openDetail} emptyMessage={`No ${title.toLowerCase()} found`} paginate pageSize={20} />
      )}

      <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title={`New ${docLabel}`} wide>
        <form onSubmit={handleCreate} className={styles.form}>
          {formError && <div className={styles.error}>{formError}</div>}
          <div className={styles.formGrid}>
            <FormField label={docLabel} value={form.documentNumber} onChange={(e) => setForm({ ...form, documentNumber: e.target.value })} required />
            <FormField label="Document Date" type="date" value={form.documentDate} onChange={(e) => setForm({ ...form, documentDate: e.target.value })} required />
            <FormField label="Due Date" type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
            <FormField label={`${partyLabel} ID`} type="number" value={form[partyIdField]} onChange={(e) => setForm({ ...form, [partyIdField]: e.target.value })} />
            <FormField label={`${partyLabel} Name`} value={form[partyNameField]} onChange={(e) => setForm({ ...form, [partyNameField]: e.target.value })} required />
            <FormField label={`${partyLabel} GSTIN`} value={form[partyGstinField]} onChange={(e) => setForm({ ...form, [partyGstinField]: e.target.value })} />
            <FormField label="Taxable Amount" type="number" step="0.01" value={form.taxableAmount} onChange={(e) => setForm({ ...form, taxableAmount: e.target.value })} />
            <FormField label="GST Amount" type="number" step="0.01" value={form.gstAmount} onChange={(e) => setForm({ ...form, gstAmount: e.target.value })} />
            <FormField label="Total Amount" type="number" step="0.01" value={form.totalAmount} onChange={(e) => setForm({ ...form, totalAmount: e.target.value })} placeholder="Auto if blank" />
            <FormField label="Status" type="select" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} options={STATUSES.filter((s) => s !== 'cancelled').map((s) => ({ value: s, label: s.replace('_', ' ') }))} />
            {extraField && <FormField label={extraField.label} value={form[extraField.key]} onChange={(e) => setForm({ ...form, [extraField.key]: e.target.value })} />}
          </div>
          <div className={styles.formActions}>
            <button type="button" className={styles.cancelBtn} onClick={() => setCreateOpen(false)}>Cancel</button>
            <button type="submit" className={styles.primaryBtn} disabled={submitting}>{submitting ? 'Saving...' : 'Create'}</button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={detailOpen} onClose={() => setDetailOpen(false)} title={detailData ? `${docLabel} ${detailData.documentNumber}` : docLabel} wide>
        {detailData && (
          <div>
            <div className={fin.detailList}>
              <div className={fin.detailItem}>{partyLabel}<strong>{detailData[partyNameField] || '-'}</strong></div>
              <div className={fin.detailItem}>Document Date<strong>{formatDate(detailData.documentDate)}</strong></div>
              <div className={fin.detailItem}>Due Date<strong>{formatDate(detailData.dueDate)}</strong></div>
              <div className={fin.detailItem}>Status<strong>{detailData.status}</strong></div>
              <div className={fin.detailItem}>Total<strong>{formatINR(detailData.totalAmount)}</strong></div>
              <div className={fin.detailItem}>Balance<strong>{formatINR(detailData.balanceAmount)}</strong></div>
              <div className={fin.detailItem}>Journal<strong>{detailData.journalNumber || '-'}</strong></div>
            </div>
            <h3 className={fin.sectionTitle} style={{ marginBottom: 8 }}>Payments</h3>
            <Table
              columns={[
                { key: numberLabel, label: 'Payment No.' },
                { key: 'paymentDate', label: 'Date', render: (v) => formatDate(v) },
                { key: 'amount', label: 'Amount', align: 'right', render: (v) => formatINR(v) },
                { key: 'paymentMethod', label: 'Method' },
                { key: 'referenceNumber', label: 'Reference' },
                { key: 'remarks', label: 'Remarks' },
              ]}
              data={detailData.payments || []}
              emptyMessage="No payments recorded"
            />
          </div>
        )}
      </Modal>

      <Modal isOpen={paymentOpen} onClose={() => setPaymentOpen(false)} title={`${config.paymentAction} - ${paymentTarget?.documentNumber || ''}`}>
        <form onSubmit={handlePayment} className={styles.form}>
          {paymentError && <div className={styles.error}>{paymentError}</div>}
          <div className={styles.formGrid}>
            <FormField label="Number" value={paymentForm[numberLabel]} onChange={(e) => setPaymentForm({ ...paymentForm, [numberLabel]: e.target.value })} required />
            <FormField label="Payment Date" type="date" value={paymentForm.paymentDate} onChange={(e) => setPaymentForm({ ...paymentForm, paymentDate: e.target.value })} required />
            <FormField label="Amount" type="number" step="0.01" value={paymentForm.amount} onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })} required />
            <FormField label="Payment Method" type="select" value={paymentForm.paymentMethod} onChange={(e) => setPaymentForm({ ...paymentForm, paymentMethod: e.target.value })} options={PAYMENT_METHODS} />
            <FormField label="Reference Number" value={paymentForm.referenceNumber} onChange={(e) => setPaymentForm({ ...paymentForm, referenceNumber: e.target.value })} />
            <FormField label="Bank Account ID" type="number" value={paymentForm.bankAccountId} onChange={(e) => setPaymentForm({ ...paymentForm, bankAccountId: e.target.value })} />
          </div>
          <FormField label="Remarks" type="textarea" value={paymentForm.remarks} onChange={(e) => setPaymentForm({ ...paymentForm, remarks: e.target.value })} />
          <div className={styles.formActions}>
            <button type="button" className={styles.cancelBtn} onClick={() => setPaymentOpen(false)}>Cancel</button>
            <button type="submit" className={styles.primaryBtn} disabled={submitting}>{submitting ? 'Saving...' : 'Record'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
