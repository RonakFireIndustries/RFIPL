import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { getFinanceDashboard, formatINR, formatDate } from '@/api/finance';
import Table from '@/components/ui/Table';
import StatsCard from '@/components/ui/StatsCard';
import styles from '@/pages/ModulePage.module.css';
import fin from '@/pages/Finance.module.css';

export default function OverviewTab() {
  const { accessToken } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await getFinanceDashboard(accessToken));
    } catch (err) {
      setError(err.message || 'Failed to load finance dashboard');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => { load(); }, [load]);

  if (loading) return <div className={styles.loading}>Loading...</div>;
  if (error) return <div className={styles.error}>{error}</div>;
  if (!data) return null;

  const receivables = data.receivables || {};
  const payables = data.payables || {};
  const thisMonth = data.thisMonth || {};
  const recentJournals = data.recentJournals || [];

  const columns = [
    { key: 'journalNumber', label: 'Voucher', width: '130px' },
    { key: 'journalDate', label: 'Date', width: '115px', render: (v) => formatDate(v) },
    { key: 'journalType', label: 'Type', width: '130px' },
    { key: 'description', label: 'Description' },
    { key: 'totalDebit', label: 'Amount', align: 'right', render: (v) => <span className={fin.money}>{formatINR(v)}</span> },
    { key: 'status', label: 'Status', width: '110px', render: (v) => (
      <span className={v === 'posted' ? styles.badgeGreen : v === 'cancelled' ? styles.badgeRed : styles.badgeGray}>{v}</span>
    ) },
  ];

  return (
    <div>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Finance Overview</h1>
          <p className={styles.pageSub}>As on {formatDate(data.asOn) || 'today'}</p>
        </div>
      </div>

      <div className={fin.statsGrid}>
        <StatsCard label="Cash Balance" value={formatINR(data.cashBalance)} color="#059669" />
        <StatsCard label="Receivables Outstanding" value={formatINR(receivables.outstanding)} color="#2563eb" />
        <StatsCard label="Receivables Overdue" value={formatINR(receivables.overdue)} color="#dc2626" />
        <StatsCard label="Payables Outstanding" value={formatINR(payables.outstanding)} color="#d97706" />
        <StatsCard label="Payables Overdue" value={formatINR(payables.overdue)} color="#dc2626" />
        <StatsCard label="Income This Month" value={formatINR(thisMonth.income)} color="#059669" />
        <StatsCard label="Expenses This Month" value={formatINR(thisMonth.expenses)} color="#dc2626" />
        <StatsCard label="Net Profit This Month" value={formatINR(thisMonth.netProfit)} color="#7c3aed" />
        <StatsCard label="Active Budgets" value={data.activeBudgets ?? 0} color="#2563eb" />
      </div>

      <div className={fin.section}>
        <div className={fin.sectionHeader}>
          <h2 className={fin.sectionTitle}>Recent Journals</h2>
        </div>
        <Table columns={columns} data={recentJournals} emptyMessage="No recent journals" paginate pageSize={10} />
      </div>
    </div>
  );
}
