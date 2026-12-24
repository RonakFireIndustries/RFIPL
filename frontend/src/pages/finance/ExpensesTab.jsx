import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import {
  getAccounts, getCostCenters, getExpenses, createExpense,
  approveExpense, rejectExpense, postExpense, deleteExpense,
  formatINR, formatDate,
} from '@/api/finance';
import Table from '@/components/ui/Table';
import Modal from '@/components/ui/Modal';
import FormField from '@/components/ui/FormField';
import styles from '@/pages/ModulePage.module.css';
import fin from '@/pages/Finance.module.css';

const STATUSES = ['draft', 'pending_approval', 'approved', 'rejected', 'posted', 'cancelled'];
const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'upi', label: 'UPI' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'card', label: 'Card' },
  { value: 'reimbursement', label: 'Reimbursement' },
];

const today = () => new Date().toISOString().slice(0, 10);
const emptyForm = () => ({
  voucherNumber: '', expenseDate: today(), accountId: '', costCenterId: '', employeeId: '',
  amount: 0, gstAmount: 0, paymentMethod: 'bank_transfer', description: '', status: 'pending_approval',
});

const badgeClass = (v) => (
  v === 'approved' || v === 'posted' ? styles.badgeGreen
    : v === 'rejected' || v === 'cancelled' ? styles.badgeRed
      : styles.badgeGray
);

export default function ExpensesTab() {
  const { accessToken } = useAuth();
  const [accounts, setAccounts] = useState([]);
  const [costCenters, setCostCenters] = useState([]);
  const [filters, setFilters] = useState({ status: '', costCenterId: '', from: '', to: '' });
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm());
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [acc, cc] = await Promise.all([getAccounts({}, accessToken), getCostCenters(accessToken)]);
        if (active) {
          setAccounts(Array.isArray(acc) ? acc : []);
          setCostCenters(Array.isArray(cc) ? cc : []);
        }
      } catch { /* lookups optional */ }
    })();
    return () => { active = false; };
  }, [accessToken]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const rows = await getExpenses(filters, accessToken);
      setData(Array.isArray(rows) ? rows : []);
    } catch (err) { setError(err.message || 'Failed to load expenses'); }
    finally { setLoading(false); }
  }, [accessToken, filters]);

  useEffect(() => { load(); }, [load]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);
    try {
      await createExpense({
        ...form,
        accountId: form.accountId ? Number(form.accountId) : null,
        costCenterId: form.costCenterId ? Number(form.costCenterId) : null,
        employeeId: form.employeeId ? Number(form.employeeId) : null,
        amount: Number(form.amount) || 0,
        gstAmount: Number(form.gstAmount) || 0,
      }, accessToken);
      setModalOpen(false);
      load();
    } catch (err) { setFormError(err.message || 'Failed to create expense'); }
    finally { setSubmitting(false); }
  };

  const handleAction = async (row, action) => {
    const labels = { approve: 'Approve', reject: 'Reject', post: 'Post', delete: 'Delete' };
    if (action === 'delete' && !confirm(`Delete expense "${row.voucherNumber}"?`)) return;
    try {
      if (action === 'approve') await approveExpense(row.id, { post: true }, accessToken);
      else if (action === 'reject') await rejectExpense(row.id, accessToken);
      else if (action === 'post') await postExpense(row.id, accessToken);
      else await deleteExpense(row.id, accessToken);
      load();
    } catch (err) { alert(`${labels[action]} failed: ${err.message}`); }
  };

  const columns = [
    { key: 'voucherNumber', label: 'Voucher', width: '130px' },
    { key: 'expenseDate', label: 'Date', width: '115px', render: (v) => formatDate(v) },
    { key: 'accountCode', label: 'Account', render: (v, row) => `${v || ''}${row.accountName ? ` - ${row.accountName}` : ''}` },
    { key: 'categoryName', label: 'Category' },
    { key: 'costCenterCode', label: 'Cost Centre', width: '110px' },
    { key: 'amount', label: 'Amount', align: 'right', render: (v) => <span className={fin.money}>{formatINR(v)}</span> },
    { key: 'gstAmount', label: 'GST', align: 'right', render: (v) => <span className={fin.money}>{formatINR(v)}</span> },
    { key: 'totalAmount', label: 'Total', align: 'right', render: (v) => <span className={fin.money}>{formatINR(v)}</span> },
    { key: 'paymentMethod', label: 'Payment', width: '130px' },
    { key: 'description', label: 'Description' },
    { key: 'status', label: 'Status', width: '135px', render: (v) => <span className={badgeClass(v)}>{v?.replace('_', ' ')}</span> },
    { key: 'id', label: '', width: '215px', render: (_, row) => (
      <div className={styles.actions}>
        {['draft', 'pending_approval'].includes(row.status) && <button className={styles.editBtn} onClick={(e) => { e.stopPropagation(); handleAction(row, 'approve'); }}>Approve</button>}
        {['draft', 'pending_approval', 'approved'].includes(row.status) && <button className={styles.editBtn} onClick={(e) => { e.stopPropagation(); handleAction(row, 'reject'); }}>Reject</button>}
        {['draft', 'approved'].includes(row.status) && <button className={styles.editBtn} onClick={(e) => { e.stopPropagation(); handleAction(row, 'post'); }}>Post</button>}
        {['draft', 'rejected'].includes(row.status) && <button className={styles.deleteBtn} onClick={(e) => { e.stopPropagation(); handleAction(row, 'delete'); }}>Del</button>}
      </div>
    ) },
  ];

  return (
    <div>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Expenses</h1>
          <p className={styles.pageSub}>{data.length} vouchers</p>
        </div>
        <button className={styles.primaryBtn} onClick={() => { setForm(emptyForm()); setFormError(''); setModalOpen(true); }}>+ New Expense</button>
      </div>

      <div className={fin.filterBar}>
        <select className={styles.filterSelect} value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
          <option value="">All Status</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
        </select>
        <select className={styles.filterSelect} value={filters.costCenterId} onChange={(e) => setFilters({ ...filters, costCenterId: e.target.value })}>
          <option value="">All Cost Centres</option>
          {costCenters.map((c) => <option key={c.id} value={c.id}>{c.code} - {c.name}</option>)}
        </select>
        <input type="date" className={fin.filterInput} title="From date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} />
        <input type="date" className={fin.filterInput} title="To date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} />
      </div>
      {error && <div className={styles.error} style={{ marginBottom: 12 }}>{error}</div>}
      {loading ? <div className={styles.loading}>Loading...</div> : (
        <Table columns={columns} data={data} emptyMessage="No expenses found" paginate pageSize={20} />
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="New Expense Voucher" wide>
        <form onSubmit={handleSubmit} className={styles.form}>
          {formError && <div className={styles.error}>{formError}</div>}
          <div className={styles.formGrid}>
            <FormField label="Voucher Number" value={form.voucherNumber} onChange={(e) => setForm({ ...form, voucherNumber: e.target.value })} placeholder="Auto if blank" />
            <FormField label="Expense Date" type="date" value={form.expenseDate} onChange={(e) => setForm({ ...form, expenseDate: e.target.value })} required />
            <FormField label="Account" type="select" value={form.accountId} onChange={(e) => setForm({ ...form, accountId: e.target.value })}
              options={accounts.map((a) => ({ value: a.id, label: `${a.code} - ${a.name}` }))} required />
            <FormField label="Cost Centre" type="select" value={form.costCenterId} onChange={(e) => setForm({ ...form, costCenterId: e.target.value })}
              options={costCenters.map((c) => ({ value: c.id, label: `${c.code} - ${c.name}` }))} />
            <FormField label="Employee ID" type="number" value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })} />
            <FormField label="Amount" type="number" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required />
            <FormField label="GST Amount" type="number" step="0.01" value={form.gstAmount} onChange={(e) => setForm({ ...form, gstAmount: e.target.value })} />
            <FormField label="Payment Method" type="select" value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })} options={PAYMENT_METHODS} />
            <FormField label="Status" type="select" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} options={STATUSES.slice(0, 5).map((s) => ({ value: s, label: s.replace('_', ' ') }))} />
          </div>
          <FormField label="Description" type="textarea" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div className={styles.formActions}>
            <button type="button" className={styles.cancelBtn} onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" className={styles.primaryBtn} disabled={submitting}>{submitting ? 'Saving...' : 'Create'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
