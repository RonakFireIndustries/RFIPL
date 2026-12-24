import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import {
  getAccounts, getCostCenters, getFiscalYears, getBudgets, createBudget, updateBudget, deleteBudget,
  formatINR,
} from '@/api/finance';
import Table from '@/components/ui/Table';
import Modal from '@/components/ui/Modal';
import FormField from '@/components/ui/FormField';
import styles from '@/pages/ModulePage.module.css';
import fin from '@/pages/Finance.module.css';

const EMPTY = {
  name: '', fiscalYearId: '', costCenterId: '', accountId: '', amount: 0, alertThresholdPct: 80,
};

export default function BudgetsTab() {
  const { accessToken } = useAuth();
  const [accounts, setAccounts] = useState([]);
  const [costCenters, setCostCenters] = useState([]);
  const [fiscalYears, setFiscalYears] = useState([]);
  const [filters, setFilters] = useState({ fiscalYearId: '', costCenterId: '' });
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [acc, cc, fy] = await Promise.all([
          getAccounts({}, accessToken), getCostCenters(accessToken), getFiscalYears(accessToken),
        ]);
        if (active) {
          setAccounts(Array.isArray(acc) ? acc : []);
          setCostCenters(Array.isArray(cc) ? cc : []);
          setFiscalYears(Array.isArray(fy) ? fy : []);
        }
      } catch { /* lookups optional */ }
    })();
    return () => { active = false; };
  }, [accessToken]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const rows = await getBudgets(filters, accessToken);
      setData(Array.isArray(rows) ? rows : []);
    } catch (err) { setError(err.message || 'Failed to load budgets'); }
    finally { setLoading(false); }
  }, [accessToken, filters]);

  useEffect(() => { load(); }, [load]);

  const openCreate = () => { setEditing(null); setForm(EMPTY); setFormError(''); setModalOpen(true); };
  const openEdit = (row) => {
    setEditing(row);
    setForm({
      name: row.name || '', fiscalYearId: row.fiscalYearId || '', costCenterId: row.costCenterId || '',
      accountId: row.accountId || '', amount: row.amount ?? 0, alertThresholdPct: row.alertThresholdPct ?? 80,
    });
    setFormError(''); setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);
    try {
      const payload = {
        ...form,
        fiscalYearId: form.fiscalYearId ? Number(form.fiscalYearId) : null,
        costCenterId: form.costCenterId ? Number(form.costCenterId) : null,
        accountId: form.accountId ? Number(form.accountId) : null,
        amount: Number(form.amount) || 0,
        alertThresholdPct: Number(form.alertThresholdPct) || 0,
      };
      if (editing) await updateBudget(editing.id, payload, accessToken);
      else await createBudget(payload, accessToken);
      setModalOpen(false);
      load();
    } catch (err) { setFormError(err.message || 'Failed to save budget'); }
    finally { setSubmitting(false); }
  };

  const handleDelete = async (row) => {
    if (!confirm(`Delete budget "${row.name}"?`)) return;
    try { await deleteBudget(row.id, accessToken); load(); } catch (err) { alert(err.message); }
  };

  const columns = [
    { key: 'name', label: 'Budget' },
    { key: 'fiscalYearName', label: 'Fiscal Year' },
    { key: 'accountCode', label: 'Account', render: (v, row) => `${v || ''}${row.accountName ? ` - ${row.accountName}` : ''}` },
    { key: 'costCenterCode', label: 'Cost Centre' },
    { key: 'amount', label: 'Budgeted', align: 'right', render: (v) => <span className={fin.money}>{formatINR(v)}</span> },
    { key: 'actual', label: 'Actual', align: 'right', render: (v) => <span className={fin.money}>{formatINR(v)}</span> },
    { key: 'utilizationPct', label: 'Utilization', align: 'right', render: (v) => `${Number(v || 0).toFixed(1)}%` },
    { key: 'alertThresholdPct', label: 'Alert At', align: 'right', render: (v) => `${v ?? 80}%` },
    { key: 'isAlert', label: 'Alert', width: '90px', render: (v) => v ? <span className={styles.badgeRed}>Alert</span> : <span className={styles.badgeGreen}>OK</span> },
    { key: 'id', label: '', width: '130px', render: (_, row) => (
      <div className={styles.actions}>
        <button className={styles.editBtn} onClick={(e) => { e.stopPropagation(); openEdit(row); }}>Edit</button>
        <button className={styles.deleteBtn} onClick={(e) => { e.stopPropagation(); handleDelete(row); }}>Del</button>
      </div>
    ) },
  ];

  return (
    <div>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Budgets</h1>
          <p className={styles.pageSub}>{data.length} budgets</p>
        </div>
        <button className={styles.primaryBtn} onClick={openCreate}>+ New Budget</button>
      </div>

      <div className={fin.filterBar}>
        <select className={styles.filterSelect} value={filters.fiscalYearId} onChange={(e) => setFilters({ ...filters, fiscalYearId: e.target.value })}>
          <option value="">All Fiscal Years</option>
          {fiscalYears.map((fy) => <option key={fy.id} value={fy.id}>{fy.name}</option>)}
        </select>
        <select className={styles.filterSelect} value={filters.costCenterId} onChange={(e) => setFilters({ ...filters, costCenterId: e.target.value })}>
          <option value="">All Cost Centres</option>
          {costCenters.map((c) => <option key={c.id} value={c.id}>{c.code} - {c.name}</option>)}
        </select>
      </div>
      {error && <div className={styles.error} style={{ marginBottom: 12 }}>{error}</div>}
      {loading ? <div className={styles.loading}>Loading...</div> : (
        <Table columns={columns} data={data} emptyMessage="No budgets found" paginate pageSize={20} />
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Budget' : 'New Budget'} wide>
        <form onSubmit={handleSubmit} className={styles.form}>
          {formError && <div className={styles.error}>{formError}</div>}
          <div className={styles.formGrid}>
            <FormField label="Budget Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            <FormField label="Fiscal Year" type="select" value={form.fiscalYearId} onChange={(e) => setForm({ ...form, fiscalYearId: e.target.value })}
              options={fiscalYears.map((fy) => ({ value: fy.id, label: fy.name }))} required />
            <FormField label="Cost Centre" type="select" value={form.costCenterId} onChange={(e) => setForm({ ...form, costCenterId: e.target.value })}
              options={costCenters.map((c) => ({ value: c.id, label: `${c.code} - ${c.name}` }))} />
            <FormField label="Account" type="select" value={form.accountId} onChange={(e) => setForm({ ...form, accountId: e.target.value })}
              options={accounts.map((a) => ({ value: a.id, label: `${a.code} - ${a.name}` }))} />
            <FormField label="Budget Amount" type="number" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required />
            <FormField label="Alert Threshold (%)" type="number" step="0.01" value={form.alertThresholdPct} onChange={(e) => setForm({ ...form, alertThresholdPct: e.target.value })} />
          </div>
          <div className={styles.formActions}>
            <button type="button" className={styles.cancelBtn} onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" className={styles.primaryBtn} disabled={submitting}>{submitting ? 'Saving...' : 'Save'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
