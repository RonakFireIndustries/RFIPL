import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { getIntegrationStatus, syncIntegrations, postIntegration } from '@/api/finance';
import Table from '@/components/ui/Table';
import StatsCard from '@/components/ui/StatsCard';
import styles from '@/pages/ModulePage.module.css';
import fin from '@/pages/Finance.module.css';

const SOURCES = [
  { key: 'payroll', label: 'Payroll', path: 'payroll', idLabel: 'Payroll ID' },
  { key: 'expense_claims', label: 'Expense Claims', path: 'expense-claim', idLabel: 'Claim ID' },
  { key: 'sales_orders', label: 'Sales Orders', path: 'sales-order', idLabel: 'Sales Order ID' },
  { key: 'invoices', label: 'Invoices', path: 'invoice', idLabel: 'Invoice ID' },
];

export default function IntegrationsTab() {
  const { accessToken } = useAuth();
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState(null);
  const [ids, setIds] = useState({ payroll: '', expense_claims: '', sales_orders: '', invoices: '' });
  const [posting, setPosting] = useState('');
  const [postMessage, setPostMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try { setStatus(await getIntegrationStatus(accessToken)); }
    catch (err) { setError(err.message || 'Failed to load integration status'); }
    finally { setLoading(false); }
  }, [accessToken]);

  useEffect(() => { load(); }, [load]);

  const handleSync = async () => {
    setSyncing(true);
    setError('');
    setSyncResult(null);
    try {
      setSyncResult(await syncIntegrations(accessToken));
      load();
    } catch (err) { setError(err.message || 'Sync failed'); }
    finally { setSyncing(false); }
  };

  const handlePost = async (source) => {
    const id = String(ids[source.key] || '').trim();
    if (!id) { setPostMessage(`Enter a ${source.idLabel.toLowerCase()} first.`); return; }
    setPosting(source.key);
    setPostMessage('');
    setError('');
    try {
      const result = await postIntegration(source.path, id, accessToken);
      setPostMessage(`${source.label} #${id}: ${result?.message || 'Posted successfully'}`);
      load();
    } catch (err) { setError(err.message || 'Post failed'); }
    finally { setPosting(''); }
  };

  const sources = status?.sources || {};
  const report = syncResult?.report;
  const reportRows = Array.isArray(report)
    ? report
    : report && typeof report === 'object'
      ? Object.entries(report).map(([key, value]) => ({ source: key, result: typeof value === 'object' ? JSON.stringify(value) : value }))
      : [];

  return (
    <div>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Integrations</h1>
          <p className={styles.pageSub}>Post source-module documents to finance</p>
        </div>
        <button className={styles.primaryBtn} onClick={handleSync} disabled={syncing}>{syncing ? 'Syncing...' : 'Run Full Sync'}</button>
      </div>

      {error && <div className={styles.error} style={{ marginBottom: 14 }}>{error}</div>}
      {loading ? <div className={styles.loading}>Loading...</div> : (
        <>
          <div className={fin.statsGrid}>
            {SOURCES.map((s) => (
              <StatsCard
                key={s.key}
                label={`${s.label}: ${sources[s.key]?.posted ?? 0} / ${sources[s.key]?.eligible ?? 0} posted`}
                value={`${sources[s.key]?.eligible ?? 0}`}
                color="#059669"
              />
            ))}
          </div>

          {syncResult && (
            <div className={fin.section}>
              <h2 className={fin.sectionTitle} style={{ marginBottom: 8 }}>Sync Result</h2>
              <p className={fin.reportNote}>{syncResult.message || 'Sync completed'}</p>
              {reportRows.length > 0 && (
                <Table
                  columns={Object.keys(reportRows[0]).map((k) => ({ key: k, label: k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()) }))}
                  data={reportRows}
                  emptyMessage="No report details"
                />
              )}
            </div>
          )}

          <div className={fin.section}>
            <h2 className={fin.sectionTitle} style={{ marginBottom: 8 }}>Posted By Source</h2>
            <Table
              columns={Object.keys(status?.postedBySource?.[0] || {}).length
                ? Object.keys(status.postedBySource[0]).map((k) => ({ key: k, label: k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()) }))
                : [{ key: 'source', label: 'Source' }, { key: 'posted', label: 'Posted' }]}
              data={status?.postedBySource || []}
              emptyMessage="No postings recorded"
            />
          </div>

          <div className={fin.section}>
            <h2 className={fin.sectionTitle} style={{ marginBottom: 12 }}>Manual Post</h2>
            {postMessage && <p className={fin.reportNote}>{postMessage}</p>}
            <div className={fin.statsGrid}>
              {SOURCES.map((s) => (
                <div key={s.key} className={styles.form} style={{ padding: 14, border: '1px solid var(--border)', borderRadius: 'var(--r-md)' }}>
                  <strong style={{ color: 'var(--text-h)' }}>{s.label}</strong>
                  <input
                    type="number"
                    className={fin.filterInput}
                    placeholder={s.idLabel}
                    value={ids[s.key]}
                    onChange={(e) => setIds({ ...ids, [s.key]: e.target.value })}
                  />
                  <button className={styles.primaryBtn} onClick={() => handlePost(s)} disabled={posting === s.key}>
                    {posting === s.key ? 'Posting...' : 'Post to Finance'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
