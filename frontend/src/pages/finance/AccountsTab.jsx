import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import {
  getAccounts, createAccount, updateAccount, deleteAccount,
  getCostCenters, createCostCenter, updateCostCenter, deleteCostCenter,
  getFiscalYears, createFiscalYear, lockFiscalYear,
  formatINR, formatDate,
} from '@/api/finance';
import Table from '@/components/ui/Table';
import Modal from '@/components/ui/Modal';
import FormField from '@/components/ui/FormField';
import styles from '@/pages/ModulePage.module.css';
import fin from '@/pages/Finance.module.css';

const ACCOUNT_TYPES = [
  { value: 'asset', label: 'Asset' },
  { value: 'liability', label: 'Liability' },
  { value: 'equity', label: 'Equity' },
  { value: 'income', label: 'Income' },
  { value: 'expense', label: 'Expense' },
];

const EMPTY_ACCOUNT = {
  code: '', name: '', accountType: 'asset', accountGroup: '', parentId: '',
  isGroup: false, openingBalance: 0, currency: 'INR', gstApplicable: false, isActive: true,
};
const EMPTY_CENTER = { code: '', name: '', description: '', isActive: true };
const EMPTY_YEAR = { name: '', startDate: '', endDate: '' };

const typeBadgeClass = (v) => (
  v === 'asset' ? styles.badgeGreen
    : v === 'liability' || v === 'expense' ? styles.badgeRed
      : styles.badgeGray
);

function AccountsSection({ token }) {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [accountType, setAccountType] = useState('');
  const [isActive, setIsActive] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_ACCOUNT);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const rows = await getAccounts({ search, accountType, isActive }, token);
      setData(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setError(err.message || 'Failed to load accounts');
    } finally {
      setLoading(false);
    }
  }, [token, search, accountType, isActive]);

  useEffect(() => { load(); }, [load]);

  const openCreate = () => { setEditing(null); setForm(EMPTY_ACCOUNT); setError(''); setModalOpen(true); };
  const openEdit = (row) => {
    setEditing(row);
    setForm({
      code: row.code || '', name: row.name || '', accountType: row.accountType || 'asset',
      accountGroup: row.accountGroup || '', parentId: row.parentId || '',
      isGroup: !!row.isGroup, openingBalance: row.openingBalance ?? 0,
      currency: row.currency || 'INR', gstApplicable: !!row.gstApplicable, isActive: row.isActive !== false,
    });
    setError(''); setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const payload = {
        ...form,
        parentId: form.parentId ? Number(form.parentId) : null,
        openingBalance: Number(form.openingBalance) || 0,
      };
      if (editing) await updateAccount(editing.id, payload, token);
      else await createAccount(payload, token);
      setModalOpen(false);
      load();
    } catch (err) { setError(err.message || 'Failed to save account'); }
    finally { setSubmitting(false); }
  };

  const handleDelete = async (row) => {
    if (!confirm(`Delete account "${row.code} - ${row.name}"?`)) return;
    try { await deleteAccount(row.id, token); load(); } catch (err) { alert(err.message); }
  };

  const columns = [
    { key: 'code', label: 'Code', width: '100px' },
    { key: 'name', label: 'Name' },
    { key: 'accountType', label: 'Type', width: '120px', render: (v) => <span className={typeBadgeClass(v)}>{v}</span> },
    { key: 'accountGroup', label: 'Group' },
    { key: 'parentName', label: 'Parent' },
    { key: 'openingBalance', label: 'Opening Balance', align: 'right', render: (v) => <span className={fin.money}>{formatINR(v)}</span> },
    { key: 'isActive', label: 'Status', width: '100px', render: (v) => <span className={v ? styles.badgeGreen : styles.badgeGray}>{v ? 'Active' : 'Inactive'}</span> },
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
          <h1 className={styles.pageTitle}>Chart of Accounts</h1>
          <p className={styles.pageSub}>{data.length} accounts</p>
        </div>
        <button className={styles.primaryBtn} onClick={openCreate}>+ New Account</button>
      </div>

      <div className={fin.filterBar}>
        <input type="search" className={fin.filterInput} placeholder="Search code or name..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className={styles.filterSelect} value={accountType} onChange={(e) => setAccountType(e.target.value)}>
          <option value="">All Types</option>
          {ACCOUNT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
        <select className={styles.filterSelect} value={isActive} onChange={(e) => setIsActive(e.target.value)}>
          <option value="">All Status</option>
          <option value="true">Active</option>
          <option value="false">Inactive</option>
        </select>
      </div>
      {error && <div className={styles.error} style={{ marginBottom: 12 }}>{error}</div>}
      {loading ? <div className={styles.loading}>Loading...</div> : (
        <Table columns={columns} data={data} emptyMessage="No accounts found" paginate pageSize={20} />
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Account' : 'New Account'} wide>
        <form onSubmit={handleSubmit} className={styles.form}>
          {error && <div className={styles.error}>{error}</div>}
          <div className={styles.formGrid}>
            <FormField label="Code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} required />
            <FormField label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            <FormField label="Account Type" type="select" value={form.accountType} onChange={(e) => setForm({ ...form, accountType: e.target.value })} options={ACCOUNT_TYPES} required />
            <FormField label="Account Group" value={form.accountGroup} onChange={(e) => setForm({ ...form, accountGroup: e.target.value })} />
            <FormField label="Parent Account" type="select" value={form.parentId} onChange={(e) => setForm({ ...form, parentId: e.target.value })}
              options={data.filter((a) => a.id !== editing?.id).map((a) => ({ value: a.id, label: `${a.code} - ${a.name}` }))} />
            <FormField label="Opening Balance" type="number" value={form.openingBalance} onChange={(e) => setForm({ ...form, openingBalance: e.target.value })} />
            <FormField label="Currency" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} />
          </div>
          <div className={styles.checkGroup}>
            <label className={styles.checkLabel}><input type="checkbox" checked={form.isGroup} onChange={(e) => setForm({ ...form, isGroup: e.target.checked })} /> Group Account</label>
            <label className={styles.checkLabel}><input type="checkbox" checked={form.gstApplicable} onChange={(e) => setForm({ ...form, gstApplicable: e.target.checked })} /> GST Applicable</label>
            <label className={styles.checkLabel}><input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /> Active</label>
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

function CostCentersSection({ token }) {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_CENTER);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const rows = await getCostCenters(token);
      setData(Array.isArray(rows) ? rows : []);
    } catch (err) { setError(err.message || 'Failed to load cost centres'); }
    finally { setLoading(false); }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const openCreate = () => { setEditing(null); setForm(EMPTY_CENTER); setError(''); setModalOpen(true); };
  const openEdit = (row) => {
    setEditing(row);
    setForm({ code: row.code || '', name: row.name || '', description: row.description || '', isActive: row.isActive !== false });
    setError(''); setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(''); setSubmitting(true);
    try {
      if (editing) await updateCostCenter(editing.id, form, token);
      else await createCostCenter(form, token);
      setModalOpen(false);
      load();
    } catch (err) { setError(err.message || 'Failed to save cost centre'); }
    finally { setSubmitting(false); }
  };

  const handleDelete = async (row) => {
    if (!confirm(`Delete cost centre "${row.code} - ${row.name}"?`)) return;
    try { await deleteCostCenter(row.id, token); load(); } catch (err) { alert(err.message); }
  };

  const columns = [
    { key: 'code', label: 'Code', width: '120px' },
    { key: 'name', label: 'Name' },
    { key: 'description', label: 'Description' },
    { key: 'isActive', label: 'Status', width: '100px', render: (v) => <span className={v ? styles.badgeGreen : styles.badgeGray}>{v ? 'Active' : 'Inactive'}</span> },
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
          <h1 className={styles.pageTitle}>Cost Centres</h1>
          <p className={styles.pageSub}>{data.length} cost centres</p>
        </div>
        <button className={styles.primaryBtn} onClick={openCreate}>+ New Cost Centre</button>
      </div>
      {error && <div className={styles.error} style={{ marginBottom: 12 }}>{error}</div>}
      {loading ? <div className={styles.loading}>Loading...</div> : <Table columns={columns} data={data} emptyMessage="No cost centres found" />}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Cost Centre' : 'New Cost Centre'}>
        <form onSubmit={handleSubmit} className={styles.form}>
          {error && <div className={styles.error}>{error}</div>}
          <FormField label="Code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} required />
          <FormField label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <FormField label="Description" type="textarea" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <label className={styles.checkLabel}><input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /> Active</label>
          <div className={styles.formActions}>
            <button type="button" className={styles.cancelBtn} onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" className={styles.primaryBtn} disabled={submitting}>{submitting ? 'Saving...' : 'Save'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function FiscalYearsSection({ token }) {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_YEAR);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const rows = await getFiscalYears(token);
      setData(Array.isArray(rows) ? rows : []);
    } catch (err) { setError(err.message || 'Failed to load fiscal years'); }
    finally { setLoading(false); }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(''); setSubmitting(true);
    try {
      await createFiscalYear(form, token);
      setModalOpen(false);
      setForm(EMPTY_YEAR);
      load();
    } catch (err) { setError(err.message || 'Failed to save fiscal year'); }
    finally { setSubmitting(false); }
  };

  const handleLock = async (row) => {
    try { await lockFiscalYear(row.id, !row.isLocked, token); load(); } catch (err) { alert(err.message); }
  };

  const columns = [
    { key: 'name', label: 'Fiscal Year' },
    { key: 'startDate', label: 'Start Date', width: '130px', render: (v) => formatDate(v) },
    { key: 'endDate', label: 'End Date', width: '130px', render: (v) => formatDate(v) },
    { key: 'isLocked', label: 'Status', width: '170px', render: (v, row) => (
      <div className={styles.actions}>
        <span className={v ? styles.badgeRed : styles.badgeGreen}>{v ? 'Locked' : 'Open'}</span>
        <button className={styles.editBtn} onClick={(e) => { e.stopPropagation(); handleLock(row); }}>{v ? 'Unlock' : 'Lock'}</button>
      </div>
    ) },
  ];

  return (
    <div>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Fiscal Years</h1>
          <p className={styles.pageSub}>{data.length} fiscal years</p>
        </div>
        <button className={styles.primaryBtn} onClick={() => { setError(''); setModalOpen(true); }}>+ New Fiscal Year</button>
      </div>
      {error && <div className={styles.error} style={{ marginBottom: 12 }}>{error}</div>}
      {loading ? <div className={styles.loading}>Loading...</div> : <Table columns={columns} data={data} emptyMessage="No fiscal years found" />}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="New Fiscal Year">
        <form onSubmit={handleSubmit} className={styles.form}>
          {error && <div className={styles.error}>{error}</div>}
          <FormField label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="FY 2026-27" required />
          <div className={styles.formGrid}>
            <FormField label="Start Date" type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} required />
            <FormField label="End Date" type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} required />
          </div>
          <div className={styles.formActions}>
            <button type="button" className={styles.cancelBtn} onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" className={styles.primaryBtn} disabled={submitting}>{submitting ? 'Saving...' : 'Create'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default function AccountsTab() {
  const { accessToken } = useAuth();
  const [subTab, setSubTab] = useState('accounts');

  return (
    <div>
      <div className={fin.subTabs}>
        {[
          { key: 'accounts', label: 'Chart of Accounts' },
          { key: 'costCenters', label: 'Cost Centres' },
          { key: 'fiscalYears', label: 'Fiscal Years' },
        ].map((t) => (
          <button key={t.key} className={`${styles.tab} ${subTab === t.key ? styles.tabActive : ''}`} onClick={() => setSubTab(t.key)}>
            {t.label}
          </button>
        ))}
      </div>
      {subTab === 'accounts' && <AccountsSection token={accessToken} />}
      {subTab === 'costCenters' && <CostCentersSection token={accessToken} />}
      {subTab === 'fiscalYears' && <FiscalYearsSection token={accessToken} />}
    </div>
  );
}
