import { useState } from 'react';
import OverviewTab from './finance/OverviewTab';
import AccountsTab from './finance/AccountsTab';
import JournalsTab from './finance/JournalsTab';
import LedgerTab from './finance/LedgerTab';
import ReceivablesTab from './finance/ReceivablesTab';
import PayablesTab from './finance/PayablesTab';
import ExpensesTab from './finance/ExpensesTab';
import BudgetsTab from './finance/BudgetsTab';
import TaxesTab from './finance/TaxesTab';
import ReportsTab from './finance/ReportsTab';
import IntegrationsTab from './finance/IntegrationsTab';
import styles from './Finance.module.css';

const TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'accounts', label: 'Accounts' },
  { key: 'journals', label: 'Journals' },
  { key: 'ledger', label: 'Ledger' },
  { key: 'receivables', label: 'Receivables' },
  { key: 'payables', label: 'Payables' },
  { key: 'expenses', label: 'Expenses' },
  { key: 'budgets', label: 'Budgets' },
  { key: 'taxes', label: 'GST & Tax' },
  { key: 'reports', label: 'Reports' },
  { key: 'integrations', label: 'Integrations' },
];

export default function Finance() {
  const [tab, setTab] = useState('overview');

  return (
    <div>
      <div className={styles.tabs}>
        {TABS.map((t) => (
          <button key={t.key} className={`${styles.tab} ${tab === t.key ? styles.tabActive : ''}`} onClick={() => setTab(t.key)}>
            {t.label}
          </button>
        ))}
      </div>
      <div className={styles.tabContent}>
        {tab === 'overview' && <OverviewTab />}
        {tab === 'accounts' && <AccountsTab />}
        {tab === 'journals' && <JournalsTab />}
        {tab === 'ledger' && <LedgerTab />}
        {tab === 'receivables' && <ReceivablesTab />}
        {tab === 'payables' && <PayablesTab />}
        {tab === 'expenses' && <ExpensesTab />}
        {tab === 'budgets' && <BudgetsTab />}
        {tab === 'taxes' && <TaxesTab />}
        {tab === 'reports' && <ReportsTab />}
        {tab === 'integrations' && <IntegrationsTab />}
      </div>
    </div>
  );
}
