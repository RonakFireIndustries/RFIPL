import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { getPayrollPeriods } from '@/api/payrollPeriods';
import { getEmployees } from '@/api/dropdowns';
import { getPayrolls, generatePayroll, updatePayrollStatus, deletePayroll, getPayroll } from '@/api/payroll';
import Table from '@/components/ui/Table';
import Drawer from '@/components/ui/Drawer';
import styles from '@/pages/ModulePage.module.css';

export default function PayrollManagementTab() {
  const { accessToken } = useAuth();
  const [periods, setPeriods] = useState([]);
  const [periodId, setPeriodId] = useState('');
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [genMessage, setGenMessage] = useState('');
  const [detailOpen, setDetailOpen] = useState(false);
  const [detail, setDetail] = useState(null);

  const loadPeriods = useCallback(async () => {
    try { setPeriods(await getPayrollPeriods(accessToken)); } catch { /* empty */ }
  }, [accessToken]);

  useEffect(() => { loadPeriods(); }, [loadPeriods]);

  const loadPayrolls = useCallback(async (pid) => {
    setLoading(true);
    try {
      const rows = await getPayrolls({ payrollPeriodId: pid }, accessToken);
      setData(Array.isArray(rows) ? rows : []);
    } catch {
      setData([]);
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (!periodId) {
      setData([]);
      setGenMessage('');
      return;
    }

    let cancelled = false;
    const run = async () => {
      setGenerating(true);
      setGenMessage('Generating payroll for active employees...');
      try {
        const employees = await getEmployees(accessToken);
        const active = (Array.isArray(employees) ? employees : []).filter((e) => {
          const status = (e.employmentStatus || e.status || 'active').toLowerCase();
          return status === 'active';
        });

        const results = await Promise.allSettled(
          active.map((e) => generatePayroll({ payrollPeriodId: periodId, employeeId: e.id }, accessToken))
        );

        if (cancelled) return;
        let created = 0;
        let alreadyExists = 0;
        let missingStructure = 0;
        let failed = 0;
        const missingNames = [];
        results.forEach((r, idx) => {
          if (r.status === 'fulfilled') {
            created += 1;
            return;
          }
          const msg = (r.reason?.message || '').toLowerCase();
          if (msg.includes('already exists')) {
            alreadyExists += 1;
          } else if (msg.includes('no active salary structure')) {
            missingStructure += 1;
            const emp = active[idx];
            if (emp) missingNames.push(`${emp.firstName || ''} ${emp.lastName || ''}`.trim() || emp.employeeCode || `#${emp.id}`);
          } else {
            failed += 1;
          }
        });

        const parts = [];
        if (created) parts.push(`${created} generated`);
        if (alreadyExists) parts.push(`${alreadyExists} already existed`);
        if (missingStructure) parts.push(`${missingStructure} missing salary structure${missingNames.length ? ` (${missingNames.join(', ')})` : ''}`);
        if (failed) parts.push(`${failed} failed`);
        setGenMessage(parts.length ? `Payroll sync: ${parts.join(', ')}.` : 'No active employees found for payroll generation.');
      } catch (err) {
        if (!cancelled) setGenMessage(err.message || 'Failed to auto-generate payroll.');
      } finally {
        if (!cancelled) {
          setGenerating(false);
          await loadPayrolls(periodId);
        }
      }
    };

    run();
    return () => { cancelled = true; };
  }, [periodId, accessToken, loadPayrolls]);

  const openDetail = async (row) => {
    try {
      const d = await getPayroll(row.id, accessToken);
      setDetail(d);
      setDetailOpen(true);
    } catch (err) { alert(err.message); }
  };

  const handleStatus = async (row, status) => {
    try {
      await updatePayrollStatus(row.id, status, accessToken);
      if (periodId) await loadPayrolls(periodId);
      if (detailOpen && detail && detail.id === row.id) setDetail({ ...detail, status });
    } catch (err) { alert(err.message); }
  };

  const handleDelete = async (row) => {
    if (row.status !== 'generated') { alert('Only generated payrolls can be deleted'); return; }
    if (!confirm('Delete this payroll record?')) return;
    try { await deletePayroll(row.id, accessToken); if (periodId) await loadPayrolls(periodId); } catch (err) { alert(err.message); }
  };

  const statusColor = { draft: '#6b7280', generated: '#3b82f6', locked: '#16a34a', paid: '#8b5cf6' };

  const columns = [
    { key: 'employeeCode', label: 'Code', width: '90px' },
    { key: 'firstName', label: 'Employee', render: (_, r) => `${r.firstName} ${r.lastName || ''}` },
    { key: 'periodName', label: 'Period' },
    { key: 'payableDays', label: 'Days', width: '60px' },
    { key: 'grossEarnings', label: 'Gross', width: '110px', align: 'right', render: (v) => `₹${Number(v || 0).toLocaleString('en-IN')}` },
    { key: 'totalDeductions', label: 'Deductions', width: '110px', align: 'right', render: (v) => `₹${Number(v || 0).toLocaleString('en-IN')}` },
    { key: 'netSalary', label: 'Net', width: '110px', align: 'right', render: (v) => `₹${Number(v || 0).toLocaleString('en-IN')}` },
    { key: 'status', label: 'Status', width: '110px', render: (v) => <span className={styles.badge} style={{ color: statusColor[v], background: `${statusColor[v]}15` }}>{v}</span> },
    { key: 'id', label: '', width: '140px', render: (_, row) => (
      <div className={styles.actions}>
        <button className={styles.editBtn} onClick={(e) => { e.stopPropagation(); openDetail(row); }}>View</button>
        {row.status === 'generated' && <button className={styles.editBtn} onClick={(e) => { e.stopPropagation(); handleStatus(row, 'locked'); }}>Lock</button>}
        <button className={styles.deleteBtn} onClick={(e) => { e.stopPropagation(); handleDelete(row); }}>Del</button>
      </div>
    )},
  ];

  return (
    <div>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Payroll</h1>
          <p className={styles.pageSub}>{data.length} payroll records</p>
        </div>
        <div className={styles.actions} style={{ gap: 10 }}>
          <select className={styles.filterSelect} style={{ padding: '8px 12px', border: '1px solid #e5e7eb', borderRadius: 8, fontSize: 13 }} value={periodId} onChange={(e) => setPeriodId(e.target.value)}>
            <option value="">Select Payroll Period</option>
            {periods.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
      </div>

      {genMessage && <div style={{ marginBottom: 12, fontSize: 13, color: generating ? '#92400e' : '#6b7280' }}>{genMessage}</div>}

      {!periodId ? <div className={styles.emptyText} style={{ textAlign: 'center', color: '#9ca3af', padding: 40 }}>Select a payroll period to view payroll records.</div> : (
        (loading || generating) ? <div className={styles.loading}>{generating ? 'Generating payroll...' : 'Loading...'}</div> : <Table columns={columns} data={data} onRowClick={openDetail} emptyMessage="No payroll records for this period" />
      )}

      <Drawer isOpen={detailOpen} onClose={() => setDetailOpen(false)} title={detail ? `Payroll: ${detail.firstName} ${detail.lastName || ''}` : 'Payroll'} width={520}>
        {detail && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className={styles.detailRow}><span>Period</span><strong>{detail.periodName}</strong></div>
            <div className={styles.detailRow}><span>Employee</span><strong>{detail.firstName} {detail.lastName || ''} ({detail.employeeCode})</strong></div>
            <div className={styles.detailRow}><span>Calendar / Payable Days</span><strong>{detail.totalCalendarDays} / {detail.payableDays}</strong></div>
            <div className={styles.detailRow}><span>Absent / Half / Paid Leave</span><strong>{Number(detail.absentDays || 0)} / {Number(detail.halfDays || 0)} / {Number(detail.paidLeaveDays || 0)}</strong></div>
            <div className={styles.detailRow}><span>Late Deductions (Half/Full)</span><strong>{Number(detail.lateHalfDayDeductions || 0)} / {Number(detail.lateFullDayDeductions || 0)}</strong></div>
            <div className={styles.detailRow}><span>Gross Earnings</span><strong>₹{Number(detail.grossEarnings || 0).toLocaleString('en-IN')}</strong></div>
            <div className={styles.detailRow}><span>Total Deductions</span><strong>₹{Number(detail.totalDeductions || 0).toLocaleString('en-IN')}</strong></div>
            <div className={styles.detailRow}><span>Overtime</span><strong>₹{Number(detail.overtimeAmount || 0).toLocaleString('en-IN')}</strong></div>
            <div className={styles.detailRow}><span>Bonus/Incentive</span><strong>₹{Number(detail.bonusIncentiveAmount || 0).toLocaleString('en-IN')}</strong></div>
            <div className={styles.detailRow}><span>Net Salary</span><strong style={{ color: '#D4AF37', fontSize: 18 }}>₹{Number(detail.netSalary || 0).toLocaleString('en-IN')}</strong></div>
            <div className={styles.detailRow}><span>Status</span><strong style={{ textTransform: 'capitalize' }}>{detail.status}</strong></div>

            {detail.items && detail.items.length > 0 && (
              <div>
                <h4 style={{ margin: '0 0 8px', fontSize: 13, color: '#6b7280', textTransform: 'uppercase' }}>Pay Items</h4>
                <div style={{ borderTop: '1px solid #e5e7eb' }}>
                  {detail.items.map((it) => (
                    <div key={it.id} style={{ display: 'grid', gridTemplateColumns: '1fr auto', padding: '8px 0', borderBottom: '1px solid #f3f4f6', fontSize: 13 }}>
                      <span>{it.componentName}</span>
                      <span>{it.calculatedAmount ? `₹${Number(it.calculatedAmount).toLocaleString('en-IN')}` : '-'}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className={styles.actions}>
              {detail.status === 'generated' && <button className={styles.primaryBtn} onClick={() => handleStatus(detail, 'locked')}>Lock Payroll</button>}
              {detail.status === 'locked' && <button className={styles.cancelBtn} onClick={() => handleStatus(detail, 'generated')}>Unlock</button>}
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
