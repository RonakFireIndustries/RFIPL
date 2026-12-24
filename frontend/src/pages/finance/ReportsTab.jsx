import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import {
  getFiscalYears, getTrialBalance, getProfitAndLoss, getBalanceSheet,
  getCashFlow, getBudgetVsActual, getGstSummary, formatINR, formatDate,
} from '@/api/finance';
import Table from '@/components/ui/Table';
import styles from '@/pages/ModulePage.module.css';
import fin from '@/pages/Finance.module.css';

const REPORTS = [
  { key: 'trialBalance', label: 'Trial Balance' },
  { key: 'profitAndLoss', label: 'Profit & Loss' },
  { key: 'balanceSheet', label: 'Balance Sheet' },
  { key: 'cashFlow', label: 'Cash Flow' },
  { key: 'budgetVsActual', label: 'Budget vs Actual' },
  { key: 'gstSummary', label: 'GST Summary' },
];

const today = () => new Date().toISOString().slice(0, 10);
const firstOfMonth = () => `${today().slice(0, 7)}-01`;
const money = (v) => <span className={fin.money}>{formatINR(v)}</span>;

const ACCOUNT_COLS = [
  { key: 'code', label: 'Code', width: '120px' },
  { key: 'name', label: 'Account' },
  { key: 'debit', label: 'Debit', align: 'right', render: money },
  { key: 'credit', label: 'Credit', align: 'right', render: money },
  { key: 'balance', label: 'Balance', align: 'right', render: money },
];

export default function ReportsTab() {
  const { accessToken } = useAuth();
  const [subTab, setSubTab] = useState('trialBalance');
  const [fiscalYears, setFiscalYears] = useState([]);
  const [filters, setFilters] = useState({ asOn: today(), from: firstOfMonth(), to: today(), fiscalYearId: '' });
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const rows = await getFiscalYears(accessToken);
        if (active) setFiscalYears(Array.isArray(rows) ? rows : []);
      } catch { /* lookup optional */ }
    })();
    return () => { active = false; };
  }, [accessToken]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      let data;
      switch (subTab) {
        case 'trialBalance': data = await getTrialBalance({ asOn: filters.asOn }, accessToken); break;
        case 'profitAndLoss': data = await getProfitAndLoss({ from: filters.from, to: filters.to }, accessToken); break;
        case 'balanceSheet': data = await getBalanceSheet({ asOn: filters.asOn }, accessToken); break;
        case 'cashFlow': data = await getCashFlow({ from: filters.from, to: filters.to }, accessToken); break;
        case 'budgetVsActual': data = await getBudgetVsActual({ fiscalYearId: filters.fiscalYearId }, accessToken); break;
        case 'gstSummary': data = await getGstSummary({ from: filters.from, to: filters.to }, accessToken); break;
        default: data = null;
      }
      setReport(data);
    } catch (err) { setError(err.message || 'Failed to load report'); }
    finally { setLoading(false); }
  }, [subTab, filters, accessToken]);

  useEffect(() => { load(); }, [load]);

  const setFilter = (key, value) => setFilters((prev) => ({ ...prev, [key]: value }));

  const renderReport = () => {
    if (!report) return null;
    switch (subTab) {
      case 'trialBalance': {
        const rows = report.accounts || [];
        return (
          <>
            <p className={fin.reportNote}>As on {formatDate(report.asOn)}</p>
            <Table columns={ACCOUNT_COLS} data={rows} emptyMessage="No trial balance entries" />
            <div className={fin.totalsRow}>
              <span>Total Debit: <strong>{formatINR(report.totalDebit)}</strong></span>
              <span>Total Credit: <strong>{formatINR(report.totalCredit)}</strong></span>
              <span>{report.isBalanced ? <span className={styles.badgeGreen}>Balanced</span> : <span className={styles.badgeRed}>Out of balance</span>}</span>
            </div>
          </>
        );
      }
      case 'profitAndLoss': {
        const income = report.income || [];
        const expenses = report.expenses || [];
        return (
          <>
            <p className={fin.reportNote}>{formatDate(report.from)} to {formatDate(report.to)}</p>
            <h2 className={fin.sectionTitle} style={{ marginBottom: 8 }}>Income</h2>
            <Table columns={ACCOUNT_COLS} data={income} emptyMessage="No income accounts" />
            <h2 className={fin.sectionTitle} style={{ margin: '20px 0 8px' }}>Expenses</h2>
            <Table columns={ACCOUNT_COLS} data={expenses} emptyMessage="No expense accounts" />
            <div className={fin.totalsRow}>
              <span>Total Income: <strong>{formatINR(report.totalIncome)}</strong></span>
              <span>Total Expenses: <strong>{formatINR(report.totalExpenses)}</strong></span>
              <span>Net Profit: <strong>{formatINR(report.netProfit)}</strong></span>
            </div>
          </>
        );
      }
      case 'balanceSheet': {
        const cols = [
          { key: 'code', label: 'Code', width: '120px' },
          { key: 'name', label: 'Account' },
          { key: 'balance', label: 'Balance', align: 'right', render: money },
        ];
        return (
          <>
            <p className={fin.reportNote}>As on {formatDate(report.asOn)}</p>
            <h2 className={fin.sectionTitle} style={{ marginBottom: 8 }}>Assets</h2>
            <Table columns={cols} data={report.assets || []} emptyMessage="No asset accounts" />
            <div className={fin.totalsRow}><span>Total Assets: <strong>{formatINR(report.totalAssets)}</strong></span></div>
            <h2 className={fin.sectionTitle} style={{ margin: '20px 0 8px' }}>Liabilities</h2>
            <Table columns={cols} data={report.liabilities || []} emptyMessage="No liability accounts" />
            <h2 className={fin.sectionTitle} style={{ margin: '20px 0 8px' }}>Equity</h2>
            <Table columns={cols} data={report.equity || []} emptyMessage="No equity accounts" />
            <div className={fin.totalsRow}>
              <span>Current Earnings: <strong>{formatINR(report.currentEarnings)}</strong></span>
              <span>Total Liabilities: <strong>{formatINR(report.totalLiabilities)}</strong></span>
              <span>Total Equity: <strong>{formatINR(report.totalEquity)}</strong></span>
              <span>Total Liabilities &amp; Equity: <strong>{formatINR(report.totalLiabilitiesAndEquity)}</strong></span>
              <span>{report.isBalanced ? <span className={styles.badgeGreen}>Balanced</span> : <span className={styles.badgeRed}>Out of balance</span>}</span>
            </div>
          </>
        );
      }
      case 'cashFlow': {
        const periods = report.periods || [];
        const totalInflow = periods.reduce((s, p) => s + (Number(p.inflow) || 0), 0);
        const totalOutflow = periods.reduce((s, p) => s + (Number(p.outflow) || 0), 0);
        const detailRows = periods.flatMap((p) => (p.accounts || []).map((a) => ({ ...a, period: p.period })));
        return (
          <>
            <p className={fin.reportNote}>{formatDate(report.from)} to {formatDate(report.to)}</p>
            <Table
              columns={[
                { key: 'period', label: 'Period' },
                { key: 'inflow', label: 'Inflow', align: 'right', render: money },
                { key: 'outflow', label: 'Outflow', align: 'right', render: money },
                { key: 'net', label: 'Net', align: 'right', render: money },
              ]}
              data={periods}
              emptyMessage="No cash flow periods"
            />
            <div className={fin.totalsRow}>
              <span>Total Inflow: <strong>{formatINR(totalInflow)}</strong></span>
              <span>Total Outflow: <strong>{formatINR(totalOutflow)}</strong></span>
              <span>Net Cash Flow: <strong>{formatINR(totalInflow - totalOutflow)}</strong></span>
            </div>
            {detailRows.length > 0 && (
              <div className={fin.section}>
                <h2 className={fin.sectionTitle} style={{ marginBottom: 8 }}>Account Details</h2>
                <Table
                  columns={[
                    { key: 'period', label: 'Period', width: '140px' },
                    { key: 'code', label: 'Code', width: '120px' },
                    { key: 'name', label: 'Account' },
                    { key: 'inflow', label: 'Inflow', align: 'right', render: money },
                    { key: 'outflow', label: 'Outflow', align: 'right', render: money },
                    { key: 'net', label: 'Net', align: 'right', render: money },
                  ]}
                  data={detailRows}
                  emptyMessage="No account details"
                  paginate pageSize={20}
                />
              </div>
            )}
          </>
        );
      }
      case 'budgetVsActual': {
        const rows = Array.isArray(report) ? report : [];
        const totalBudget = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
        const totalActual = rows.reduce((s, r) => s + (Number(r.actual) || 0), 0);
        return (
          <>
            <Table
              columns={[
                { key: 'name', label: 'Budget' },
                { key: 'fiscalYearName', label: 'Fiscal Year' },
                { key: 'accountCode', label: 'Account' },
                { key: 'costCenterCode', label: 'Cost Centre' },
                { key: 'amount', label: 'Budgeted', align: 'right', render: money },
                { key: 'actual', label: 'Actual', align: 'right', render: money },
                { key: 'utilizationPct', label: 'Utilization', align: 'right', render: (v) => `${Number(v || 0).toFixed(1)}%` },
                { key: 'isAlert', label: 'Alert', render: (v) => v ? <span className={styles.badgeRed}>Alert</span> : <span className={styles.badgeGreen}>OK</span> },
              ]}
              data={rows}
              emptyMessage="No budget vs actual data"
            />
            <div className={fin.totalsRow}>
              <span>Total Budgeted: <strong>{formatINR(totalBudget)}</strong></span>
              <span>Total Actual: <strong>{formatINR(totalActual)}</strong></span>
            </div>
          </>
        );
      }
      case 'gstSummary': {
        const rows = report.rows || [];
        return (
          <>
            <p className={fin.reportNote}>{formatDate(report.from)} to {formatDate(report.to)}</p>
            <Table
              columns={[
                { key: 'code', label: 'Code' },
                { key: 'name', label: 'Tax' },
                { key: 'taxType', label: 'Type' },
                { key: 'direction', label: 'Direction' },
                { key: 'filingPeriod', label: 'Period' },
                { key: 'transactions', label: 'Transactions', align: 'right' },
                { key: 'taxableAmount', label: 'Taxable', align: 'right', render: money },
                { key: 'taxAmount', label: 'Tax Amount', align: 'right', render: money },
              ]}
              data={rows}
              emptyMessage="No GST summary rows"
            />
            <div className={fin.totalsRow}>
              <span>Input Credit: <strong>{formatINR(report.inputCredit)}</strong></span>
              <span>Output Tax: <strong>{formatINR(report.outputTax)}</strong></span>
              <span>Net Payable: <strong>{formatINR(report.netPayable)}</strong></span>
            </div>
          </>
        );
      }
      default:
        return null;
    }
  };

  return (
    <div>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Financial Reports</h1>
          <p className={styles.pageSub}>Trial balance, statements, budgets and GST</p>
        </div>
      </div>

      <div className={fin.subTabs}>
        {REPORTS.map((r) => (
          <button key={r.key} className={`${styles.tab} ${subTab === r.key ? styles.tabActive : ''}`} onClick={() => setSubTab(r.key)}>
            {r.label}
          </button>
        ))}
      </div>

      <div className={fin.filterBar}>
        {(subTab === 'trialBalance' || subTab === 'balanceSheet') && (
          <label className={styles.checkLabel}>
            As On
            <input type="date" className={fin.filterInput} value={filters.asOn} onChange={(e) => setFilter('asOn', e.target.value)} />
          </label>
        )}
        {['profitAndLoss', 'cashFlow', 'gstSummary'].includes(subTab) && (
          <>
            <label className={styles.checkLabel}>
              From
              <input type="date" className={fin.filterInput} value={filters.from} onChange={(e) => setFilter('from', e.target.value)} />
            </label>
            <label className={styles.checkLabel}>
              To
              <input type="date" className={fin.filterInput} value={filters.to} onChange={(e) => setFilter('to', e.target.value)} />
            </label>
          </>
        )}
        {subTab === 'budgetVsActual' && (
          <select className={styles.filterSelect} value={filters.fiscalYearId} onChange={(e) => setFilter('fiscalYearId', e.target.value)}>
            <option value="">All Fiscal Years</option>
            {fiscalYears.map((fy) => <option key={fy.id} value={fy.id}>{fy.name}</option>)}
          </select>
        )}
      </div>
      {error && <div className={styles.error} style={{ marginBottom: 12 }}>{error}</div>}
      {loading ? <div className={styles.loading}>Loading...</div> : renderReport()}
    </div>
  );
}
