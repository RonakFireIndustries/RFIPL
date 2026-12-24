import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import {
  getAccounts, getTaxConfigs, createTaxConfig, updateTaxConfig,
  getTaxTransactions, fileTaxTransaction, getGstSummary,
  formatINR, formatDate,
} from '@/api/finance';
import Table from '@/components/ui/Table';
import Modal from '@/components/ui/Modal';
import FormField from '@/components/ui/FormField';
import StatsCard from '@/components/ui/StatsCard';
import styles from '@/pages/ModulePage.module.css';
import fin from '@/pages/Finance.module.css';

const TAX_TYPES = [
  { value: 'gst', label: 'GST' },
  { value: 'tds', label: 'TDS' },
  { value: 'cess', label: 'Cess' },
];
const DIRECTIONS = [
  { value: 'input', label: 'Input' },
  { value: 'output', label: 'Output' },
  { value: 'tds_deducted', label: 'TDS Deducted' },
];
const EMPTY_CONFIG = { taxType: 'gst', code: '', name: '', rateBp: 1800, accountId: '', effectiveFrom: '', isActive: true };

export default function TaxesTab() {
  const { accessToken } = useAuth();
  const [subTab, setSubTab] = useState('transactions');
  const [accounts, setAccounts] = useState([]);
  const [summary, setSummary] = useState(null);
  const [summaryFilters, setSummaryFilters] = useState({ from: '', to: '' });
  const [configs, setConfigs] = useState([]);
  const [configFilter, setConfigFilter] = useState({ taxType: '' });
  const [transactions, setTransactions] = useState([]);
  const [txFilters, setTxFilters] = useState({ from: '', to: '', taxType: '', direction: '', filingPeriod: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_CONFIG);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const rows = await getAccounts({}, accessToken);
        if (active) setAccounts(Array.isArray(rows) ? rows : []);
      } catch { /* lookup optional */ }
    })();
    return () => { active = false; };
  }, [accessToken]);

  const loadSummary = useCallback(async () => {
    try { setSummary(await getGstSummary(summaryFilters, accessToken)); }
    catch (err) { setError(err.message || 'Failed to load GST summary'); }
  }, [accessToken, summaryFilters]);

  const loadConfigs = useCallback(async () => {
    try {
      const rows = await getTaxConfigs(configFilter, accessToken);
      setConfigs(Array.isArray(rows) ? rows : []);
    } catch (err) { setError(err.message || 'Failed to load tax configs'); }
  }, [accessToken, configFilter]);

  const loadTransactions = useCallback(async () => {
    try {
      const rows = await getTaxTransactions(txFilters, accessToken);
      setTransactions(Array.isArray(rows) ? rows : []);
    } catch (err) { setError(err.message || 'Failed to load tax transactions'); }
  }, [accessToken, txFilters]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    await Promise.allSettled([loadSummary(), loadConfigs(), loadTransactions()]);
    setLoading(false);
  }, [loadSummary, loadConfigs, loadTransactions]);

  useEffect(() => { load(); }, [load]);

  const openCreate = () => { setEditing(null); setForm(EMPTY_CONFIG); setFormError(''); setModalOpen(true); };
  const openEdit = (row) => {
    setEditing(row);
    setForm({
      taxType: row.taxType || 'gst', code: row.code || '', name: row.name || '',
      rateBp: row.rateBp ?? 0, accountId: row.accountId || '',
      effectiveFrom: formatDate(row.effectiveFrom), isActive: row.isActive !== false,
    });
    setFormError(''); setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError(''); setSubmitting(true);
    try {
      const payload = {
        ...form,
        rateBp: Number(form.rateBp) || 0,
        accountId: form.accountId ? Number(form.accountId) : null,
      };
      if (editing) await updateTaxConfig(editing.id, payload, accessToken);
      else await createTaxConfig(payload, accessToken);
      setModalOpen(false);
      load();
    } catch (err) { setFormError(err.message || 'Failed to save tax config'); }
    finally { setSubmitting(false); }
  };

  const handleFile = async (row) => {
    const isFiled = !row.isFiled;
    const filingPeriod = row.filingPeriod || prompt('Filing period (e.g. 2026-12):', '');
    if (isFiled && !filingPeriod) return;
    try {
      await fileTaxTransaction(row.id, { isFiled, filingPeriod: filingPeriod || row.filingPeriod || null }, accessToken);
      load();
    } catch (err) { alert(err.message); }
  };

  const summaryRows = summary?.rows || [];
  const configColumns = [
    { key: 'code', label: 'Code', width: '110px' },
    { key: 'name', label: 'Name' },
    { key: 'taxType', label: 'Type', width: '100px', render: (v) => <span className={styles.badge}>{v}</span> },
    { key: 'rateBp', label: 'Rate (%)', align: 'right', render: (v) => `${((Number(v) || 0) / 100).toFixed(2)}%` },
    { key: 'accountCode', label: 'Account' },
    { key: 'effectiveFrom', label: 'Effective From', width: '130px', render: (v) => formatDate(v) },
    { key: 'isActive', label: 'Status', width: '100px', render: (v) => <span className={v ? styles.badgeGreen : styles.badgeGray}>{v ? 'Active' : 'Inactive'}</span> },
    { key: 'id', label: '', width: '90px', render: (_, row) => (
      <button className={styles.editBtn} onClick={(e) => { e.stopPropagation(); openEdit(row); }}>Edit</button>
    ) },
  ];

  const txColumns = [
    { key: 'transactionDate', label: 'Date', width: '115px', render: (v) => formatDate(v) },
    { key: 'documentNumber', label: 'Document', width: '130px' },
    { key: 'partyName', label: 'Party' },
    { key: 'taxCode', label: 'Tax', width: '110px' },
    { key: 'direction', label: 'Direction', width: '120px', render: (v) => <span className={styles.badge}>{v}</span> },
    { key: 'taxableAmount', label: 'Taxable', align: 'right', render: (v) => <span className={fin.money}>{formatINR(v)}</span> },
    { key: 'taxAmount', label: 'Tax', align: 'right', render: (v) => <span className={fin.money}>{formatINR(v)}</span> },
    { key: 'filingPeriod', label: 'Period', width: '110px' },
    { key: 'isFiled', label: 'Filing', width: '130px', render: (v, row) => (
      <div className={styles.actions}>
        <span className={v ? styles.badgeGreen : styles.badgeGray}>{v ? 'Filed' : 'Pending'}</span>
        <button className={styles.editBtn} onClick={(e) => { e.stopPropagation(); handleFile(row); }}>{v ? 'Unfile' : 'File'}</button>
      </div>
    ) },
  ];

  return (
    <div>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>GST &amp; Tax</h1>
          <p className={styles.pageSub}>Tax configuration, transactions and GST summary</p>
        </div>
      </div>
      {error && <div className={styles.error} style={{ marginBottom: 12 }}>{error}</div>}

      {loading ? <div className={styles.loading}>Loading...</div> : (
        <>
          <div className={fin.sectionHeader}>
            <h2 className={fin.sectionTitle}>GST Summary</h2>
            <div className={fin.filterBar} style={{ marginBottom: 0 }}>
              <input type="date" className={fin.filterInput} title="From date" value={summaryFilters.from} onChange={(e) => setSummaryFilters({ ...summaryFilters, from: e.target.value })} />
              <input type="date" className={fin.filterInput} title="To date" value={summaryFilters.to} onChange={(e) => setSummaryFilters({ ...summaryFilters, to: e.target.value })} />
            </div>
          </div>
          <div className={fin.statsGrid}>
            <StatsCard label="Input Credit" value={formatINR(summary?.inputCredit)} color="#2563eb" />
            <StatsCard label="Output Tax" value={formatINR(summary?.outputTax)} color="#d97706" />
            <StatsCard label="Net Payable" value={formatINR(summary?.netPayable)} color="#dc2626" />
          </div>
          <Table
            columns={[
              { key: 'code', label: 'Code' },
              { key: 'name', label: 'Tax' },
              { key: 'taxType', label: 'Type' },
              { key: 'direction', label: 'Direction' },
              { key: 'filingPeriod', label: 'Period' },
              { key: 'transactions', label: 'Transactions', align: 'right' },
              { key: 'taxableAmount', label: 'Taxable', align: 'right', render: (v) => <span className={fin.money}>{formatINR(v)}</span> },
              { key: 'taxAmount', label: 'Tax Amount', align: 'right', render: (v) => <span className={fin.money}>{formatINR(v)}</span> },
            ]}
            data={summaryRows}
            emptyMessage="No GST summary rows found"
          />

          <div className={fin.section}>
            <div className={fin.subTabs}>
              <button className={`${styles.tab} ${subTab === 'transactions' ? styles.tabActive : ''}`} onClick={() => setSubTab('transactions')}>Tax Transactions</button>
              <button className={`${styles.tab} ${subTab === 'configs' ? styles.tabActive : ''}`} onClick={() => setSubTab('configs')}>Tax Configs</button>
            </div>

            {subTab === 'transactions' && (
              <div>
                <div className={fin.filterBar}>
                  <input type="date" className={fin.filterInput} title="From date" value={txFilters.from} onChange={(e) => setTxFilters({ ...txFilters, from: e.target.value })} />
                  <input type="date" className={fin.filterInput} title="To date" value={txFilters.to} onChange={(e) => setTxFilters({ ...txFilters, to: e.target.value })} />
                  <select className={styles.filterSelect} value={txFilters.taxType} onChange={(e) => setTxFilters({ ...txFilters, taxType: e.target.value })}>
                    <option value="">All Tax Types</option>
                    {TAX_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </select>
                  <select className={styles.filterSelect} value={txFilters.direction} onChange={(e) => setTxFilters({ ...txFilters, direction: e.target.value })}>
                    <option value="">All Directions</option>
                    {DIRECTIONS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                  </select>
                  <input type="text" className={fin.filterInput} placeholder="Filing period" value={txFilters.filingPeriod} onChange={(e) => setTxFilters({ ...txFilters, filingPeriod: e.target.value })} />
                </div>
                <Table columns={txColumns} data={transactions} emptyMessage="No tax transactions found" paginate pageSize={20} />
              </div>
            )}

            {subTab === 'configs' && (
              <div>
                <div className={fin.sectionHeader}>
                  <h2 className={fin.sectionTitle}>Tax Configurations</h2>
                  <div className={fin.filterBar} style={{ marginBottom: 0 }}>
                    <select className={styles.filterSelect} value={configFilter.taxType} onChange={(e) => setConfigFilter({ taxType: e.target.value })}>
                      <option value="">All Tax Types</option>
                      {TAX_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                    </select>
                    <button className={styles.primaryBtn} onClick={openCreate}>+ New Config</button>
                  </div>
                </div>
                <Table columns={configColumns} data={configs} emptyMessage="No tax configurations found" />
              </div>
            )}
          </div>
        </>
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Tax Config' : 'New Tax Config'}>
        <form onSubmit={handleSubmit} className={styles.form}>
          {formError && <div className={styles.error}>{formError}</div>}
          <div className={styles.formGrid}>
            <FormField label="Tax Type" type="select" value={form.taxType} onChange={(e) => setForm({ ...form, taxType: e.target.value })} options={TAX_TYPES} required />
            <FormField label="Code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} required />
            <FormField label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            <FormField label="Rate (basis points)" type="number" value={form.rateBp} onChange={(e) => setForm({ ...form, rateBp: e.target.value })} required />
            <FormField label="Account" type="select" value={form.accountId} onChange={(e) => setForm({ ...form, accountId: e.target.value })}
              options={accounts.map((a) => ({ value: a.id, label: `${a.code} - ${a.name}` }))} />
            <FormField label="Effective From" type="date" value={form.effectiveFrom} onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })} />
          </div>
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
