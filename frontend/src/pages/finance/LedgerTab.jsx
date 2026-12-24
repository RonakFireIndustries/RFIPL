import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { getAccounts, getCostCenters, getLedger, formatINR, formatDate } from '@/api/finance';
import Table from '@/components/ui/Table';
import styles from '@/pages/ModulePage.module.css';
import fin from '@/pages/Finance.module.css';

export default function LedgerTab() {
  const { accessToken } = useAuth();
  const [accounts, setAccounts] = useState([]);
  const [costCenters, setCostCenters] = useState([]);
  const [filters, setFilters] = useState({ accountId: '', from: '', to: '', costCenterId: '' });
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [acc, cc] = await Promise.all([getAccounts({}, accessToken), getCostCenters(accessToken)]);
        if (active) {
          setAccounts(Array.isArray(acc) ? acc : []);
          setCostCenters(Array.isArray(cc) ? cc : []);
        }
      } catch { /* lookup optional */ }
    })();
    return () => { active = false; };
  }, [accessToken]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const rows = await getLedger(filters, accessToken);
      setData(Array.isArray(rows) ? rows : []);
    } catch (err) { setError(err.message || 'Failed to load ledger'); }
    finally { setLoading(false); }
  }, [accessToken, filters]);

  useEffect(() => { load(); }, [load]);

  const totalDebit = data.reduce((s, r) => s + (Number(r.debit) || 0), 0);
  const totalCredit = data.reduce((s, r) => s + (Number(r.credit) || 0), 0);

  const columns = [
    { key: 'entryDate', label: 'Date', width: '115px', render: (v) => formatDate(v) },
    { key: 'journalNumber', label: 'Voucher', width: '130px' },
    { key: 'journalType', label: 'Type', width: '110px' },
    { key: 'description', label: 'Description' },
    { key: 'accountCode', label: 'Account', width: '160px', render: (v, row) => `${v || ''}${row.accountName ? ` - ${row.accountName}` : ''}` },
    { key: 'costCenterCode', label: 'Cost Centre', width: '110px' },
    { key: 'debit', label: 'Debit', align: 'right', render: (v) => v ? <span className={fin.money}>{formatINR(v)}</span> : '' },
    { key: 'credit', label: 'Credit', align: 'right', render: (v) => v ? <span className={fin.money}>{formatINR(v)}</span> : '' },
    { key: 'runningBalance', label: 'Running Balance', align: 'right', render: (v) => <span className={fin.money}>{formatINR(v)}</span> },
  ];

  return (
    <div>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>General Ledger</h1>
          <p className={styles.pageSub}>{data.length} entries</p>
        </div>
      </div>

      <div className={fin.filterBar}>
        <select className={styles.filterSelect} value={filters.accountId} onChange={(e) => setFilters({ ...filters, accountId: e.target.value })}>
          <option value="">All Accounts</option>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} - {a.name}</option>)}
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
        <>
          <Table columns={columns} data={data} emptyMessage="No ledger entries found" paginate pageSize={25} />
          {data.length > 0 && (
            <div className={fin.totalsRow}>
              <span>Total Debit: <strong>{formatINR(totalDebit)}</strong></span>
              <span>Total Credit: <strong>{formatINR(totalCredit)}</strong></span>
              <span>Closing Balance: <strong>{formatINR(data[data.length - 1].runningBalance)}</strong></span>
            </div>
          )}
        </>
      )}
    </div>
  );
}
