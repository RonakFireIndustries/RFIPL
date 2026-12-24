import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import {
  getAccounts, getCostCenters, getJournals, getJournal, createJournal, postJournal, cancelJournal, deleteJournal,
  formatINR, formatDate,
} from '@/api/finance';
import Table from '@/components/ui/Table';
import Modal from '@/components/ui/Modal';
import FormField from '@/components/ui/FormField';
import styles from '@/pages/ModulePage.module.css';
import fin from '@/pages/Finance.module.css';

const JOURNAL_TYPES = [
  { value: 'journal', label: 'Journal' },
  { value: 'payment', label: 'Payment' },
  { value: 'receipt', label: 'Receipt' },
  { value: 'contra', label: 'Contra' },
  { value: 'sales', label: 'Sales' },
  { value: 'purchase', label: 'Purchase' },
  { value: 'credit_note', label: 'Credit Note' },
  { value: 'debit_note', label: 'Debit Note' },
  { value: 'payroll', label: 'Payroll' },
  { value: 'expense', label: 'Expense' },
];

const STATUSES = [
  { value: 'posted', label: 'Posted' },
  { value: 'draft', label: 'Draft' },
];

const emptyLine = () => ({ accountCode: '', debit: '', credit: '', narration: '' });
const today = () => new Date().toISOString().slice(0, 10);
const emptyForm = () => ({
  journalDate: today(), journalType: 'journal', description: '', referenceNo: '',
  costCenterId: '', status: 'posted', lines: [emptyLine(), emptyLine()],
});

const statusBadge = (v) => (
  <span className={v === 'posted' ? styles.badgeGreen : v === 'cancelled' ? styles.badgeRed : styles.badgeGray}>{v}</span>
);

export default function JournalsTab() {
  const { accessToken } = useAuth();
  const [data, setData] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [costCenters, setCostCenters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({ status: '', journalType: '', from: '', to: '', search: '', sourceModule: '' });
  const [modalOpen, setModalOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detail, setDetail] = useState(null);
  const [form, setForm] = useState(emptyForm());
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const rows = await getJournals(filters, accessToken);
      setData(Array.isArray(rows) ? rows : []);
    } catch (err) { setError(err.message || 'Failed to load journals'); }
    finally { setLoading(false); }
  }, [accessToken, filters]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [acc, cc] = await Promise.all([
          getAccounts({}, accessToken),
          getCostCenters(accessToken),
        ]);
        if (active) {
          setAccounts(Array.isArray(acc) ? acc : []);
          setCostCenters(Array.isArray(cc) ? cc : []);
        }
      } catch { /* filters remain usable without lookups */ }
    })();
    return () => { active = false; };
  }, [accessToken]);

  const openCreate = () => { setForm(emptyForm()); setFormError(''); setModalOpen(true); };

  const updateLine = (index, patch) => {
    setForm((prev) => ({
      ...prev,
      lines: prev.lines.map((line, i) => (i === index ? { ...line, ...patch } : line)),
    }));
  };

  const totalDebit = form.lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
  const totalCredit = form.lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
  const isBalanced = Math.abs(totalDebit - totalCredit) < 0.005 && totalDebit > 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!isBalanced) {
      setFormError('Total debit must equal total credit and be greater than zero.');
      return;
    }
    const lines = form.lines.map((l) => ({
      accountCode: String(l.accountCode).trim(),
      debit: Number(l.debit) || 0,
      credit: Number(l.credit) || 0,
      narration: l.narration || '',
    }));
    if (lines.some((l) => !l.accountCode)) {
      setFormError('Every line requires an account code.');
      return;
    }
    setSubmitting(true);
    try {
      await createJournal({
        journalDate: form.journalDate,
        journalType: form.journalType,
        description: form.description,
        referenceNo: form.referenceNo,
        costCenterId: form.costCenterId ? Number(form.costCenterId) : null,
        status: form.status,
        lines,
      }, accessToken);
      setModalOpen(false);
      load();
    } catch (err) { setFormError(err.message || 'Failed to create journal'); }
    finally { setSubmitting(false); }
  };

  const openDetail = async (row) => {
    try {
      setDetail(await getJournal(row.id, accessToken));
      setDetailOpen(true);
    } catch (err) { alert(err.message); }
  };

  const handleAction = async (row, action) => {
    if (action === 'delete' && !confirm(`Delete journal "${row.journalNumber}"?`)) return;
    if (action === 'cancel' && !confirm(`Cancel journal "${row.journalNumber}"?`)) return;
    try {
      if (action === 'post') await postJournal(row.id, accessToken);
      else if (action === 'cancel') await cancelJournal(row.id, accessToken);
      else await deleteJournal(row.id, accessToken);
      load();
    } catch (err) { alert(err.message); }
  };

  const columns = [
    { key: 'journalNumber', label: 'Voucher No.', width: '130px' },
    { key: 'journalDate', label: 'Date', width: '115px', render: (v) => formatDate(v) },
    { key: 'journalType', label: 'Type', width: '120px' },
    { key: 'description', label: 'Description' },
    { key: 'totalDebit', label: 'Debit', align: 'right', render: (v) => <span className={fin.money}>{formatINR(v)}</span> },
    { key: 'status', label: 'Status', width: '100px', render: statusBadge },
    { key: 'sourceModule', label: 'Source', width: '120px' },
    { key: 'id', label: '', width: '200px', render: (_, row) => (
      <div className={styles.actions}>
        <button className={styles.editBtn} onClick={(e) => { e.stopPropagation(); openDetail(row); }}>View</button>
        {row.status === 'draft' && <button className={styles.editBtn} onClick={(e) => { e.stopPropagation(); handleAction(row, 'post'); }}>Post</button>}
        {(row.status === 'draft' || row.status === 'posted') && <button className={styles.editBtn} onClick={(e) => { e.stopPropagation(); handleAction(row, 'cancel'); }}>Cancel</button>}
        {row.status === 'draft' && <button className={styles.deleteBtn} onClick={(e) => { e.stopPropagation(); handleAction(row, 'delete'); }}>Del</button>}
      </div>
    ) },
  ];

  return (
    <div>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Journals</h1>
          <p className={styles.pageSub}>{data.length} vouchers</p>
        </div>
        <button className={styles.primaryBtn} onClick={openCreate}>+ New Journal</button>
      </div>

      <div className={fin.filterBar}>
        <input type="search" className={fin.filterInput} placeholder="Search voucher, description, ref..." value={filters.search} onChange={(e) => setFilters({ ...filters, search: e.target.value })} />
        <select className={styles.filterSelect} value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
          <option value="">All Status</option>
          <option value="draft">Draft</option>
          <option value="posted">Posted</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <select className={styles.filterSelect} value={filters.journalType} onChange={(e) => setFilters({ ...filters, journalType: e.target.value })}>
          <option value="">All Types</option>
          {JOURNAL_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
        <input type="date" className={fin.filterInput} title="From date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} />
        <input type="date" className={fin.filterInput} title="To date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} />
      </div>
      {error && <div className={styles.error} style={{ marginBottom: 12 }}>{error}</div>}
      {loading ? <div className={styles.loading}>Loading...</div> : (
        <Table columns={columns} data={data} onRowClick={openDetail} emptyMessage="No journals found" paginate pageSize={20} />
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="New Journal Voucher" wide>
        <form onSubmit={handleSubmit} className={styles.form}>
          {formError && <div className={styles.error}>{formError}</div>}
          <div className={styles.formGrid}>
            <FormField label="Journal Date" type="date" value={form.journalDate} onChange={(e) => setForm({ ...form, journalDate: e.target.value })} required />
            <FormField label="Journal Type" type="select" value={form.journalType} onChange={(e) => setForm({ ...form, journalType: e.target.value })} options={JOURNAL_TYPES} required />
            <FormField label="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            <FormField label="Reference No." value={form.referenceNo} onChange={(e) => setForm({ ...form, referenceNo: e.target.value })} />
            <FormField label="Cost Centre" type="select" value={form.costCenterId} onChange={(e) => setForm({ ...form, costCenterId: e.target.value })}
              options={costCenters.map((c) => ({ value: c.id, label: `${c.code} - ${c.name}` }))} />
            <FormField label="Status" type="select" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} options={STATUSES} />
          </div>

          <datalist id="fin-journal-account-codes">
            {accounts.map((a) => <option key={a.id} value={a.code}>{a.name}</option>)}
          </datalist>
          <div>
            <table className={fin.lineTable}>
              <thead>
                <tr>
                  <th style={{ width: '32%' }}>Account Code</th>
                  <th style={{ width: '18%' }}>Debit</th>
                  <th style={{ width: '18%' }}>Credit</th>
                  <th>Narration</th>
                  <th style={{ width: '46px' }} />
                </tr>
              </thead>
              <tbody>
                {form.lines.map((line, i) => (
                  <tr key={i}>
                    <td><input list="fin-journal-account-codes" value={line.accountCode} onChange={(e) => updateLine(i, { accountCode: e.target.value })} placeholder="e.g. 1000" required /></td>
                    <td><input type="number" step="0.01" min="0" value={line.debit} onChange={(e) => updateLine(i, { debit: e.target.value, credit: e.target.value ? '' : line.credit })} /></td>
                    <td><input type="number" step="0.01" min="0" value={line.credit} onChange={(e) => updateLine(i, { credit: e.target.value, debit: e.target.value ? '' : line.debit })} /></td>
                    <td><input value={line.narration} onChange={(e) => updateLine(i, { narration: e.target.value })} /></td>
                    <td><button type="button" className={styles.deleteBtn} onClick={() => setForm({ ...form, lines: form.lines.filter((_, idx) => idx !== i) })} title="Remove line">&times;</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <button type="button" className={styles.editBtn} onClick={() => setForm({ ...form, lines: [...form.lines, emptyLine()] })}>+ Add Line</button>
              <div className={fin.lineTotals}>
                <span>Debit: {formatINR(totalDebit)}</span>
                <span>Credit: {formatINR(totalCredit)}</span>
                <span style={{ color: isBalanced ? '#059669' : '#dc2626' }}>{isBalanced ? 'Balanced' : 'Out of balance'}</span>
              </div>
            </div>
          </div>

          <div className={styles.formActions}>
            <button type="button" className={styles.cancelBtn} onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" className={styles.primaryBtn} disabled={submitting || !isBalanced}>{submitting ? 'Saving...' : 'Create Journal'}</button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={detailOpen} onClose={() => setDetailOpen(false)} title={detail ? `Journal ${detail.journalNumber}` : 'Journal'} wide>
        {detail && (
          <div>
            <div className={fin.detailList}>
              <div className={fin.detailItem}>Date<strong>{formatDate(detail.journalDate)}</strong></div>
              <div className={fin.detailItem}>Type<strong>{detail.journalType}</strong></div>
              <div className={fin.detailItem}>Status<strong>{statusBadge(detail.status)}</strong></div>
              <div className={fin.detailItem}>Reference<strong>{detail.referenceNo || '-'}</strong></div>
              <div className={fin.detailItem}>Description<strong>{detail.description || '-'}</strong></div>
              <div className={fin.detailItem}>Cost Centre<strong>{detail.costCenterName || '-'}</strong></div>
              <div className={fin.detailItem}>Total Debit<strong>{formatINR(detail.totalDebit)}</strong></div>
              <div className={fin.detailItem}>Total Credit<strong>{formatINR(detail.totalCredit)}</strong></div>
            </div>
            <Table
              columns={[
                { key: 'accountCode', label: 'Account Code', width: '120px' },
                { key: 'accountName', label: 'Account' },
                { key: 'debit', label: 'Debit', align: 'right', render: (v) => formatINR(v) },
                { key: 'credit', label: 'Credit', align: 'right', render: (v) => formatINR(v) },
                { key: 'narration', label: 'Narration' },
              ]}
              data={detail.lines || []}
              emptyMessage="No lines found"
            />
          </div>
        )}
      </Modal>
    </div>
  );
}
