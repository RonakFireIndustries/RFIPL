import apiClient from './client';

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});

export function formatINR(value) {
  const n = Number(value);
  return inrFormatter.format(Number.isFinite(n) ? n : 0);
}

export function formatDate(value) {
  return value ? String(value).split('T')[0] : '';
}

function qs(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') search.set(key, value);
  });
  const str = search.toString();
  return str ? `?${str}` : '';
}

// Dashboard
export function getFinanceDashboard(token) {
  return apiClient('GET', '/finance/dashboard', null, token);
}

// Chart of Accounts
export function getAccounts(params, token) {
  return apiClient('GET', `/finance/accounts${qs(params)}`, null, token);
}
export function getAccount(id, token) {
  return apiClient('GET', `/finance/accounts/${id}`, null, token);
}
export function createAccount(data, token) {
  return apiClient('POST', '/finance/accounts', data, token);
}
export function updateAccount(id, data, token) {
  return apiClient('PUT', `/finance/accounts/${id}`, data, token);
}
export function deleteAccount(id, token) {
  return apiClient('DELETE', `/finance/accounts/${id}`, null, token);
}

// Cost Centres
export function getCostCenters(token) {
  return apiClient('GET', '/finance/cost-centers', null, token);
}
export function createCostCenter(data, token) {
  return apiClient('POST', '/finance/cost-centers', data, token);
}
export function updateCostCenter(id, data, token) {
  return apiClient('PUT', `/finance/cost-centers/${id}`, data, token);
}
export function deleteCostCenter(id, token) {
  return apiClient('DELETE', `/finance/cost-centers/${id}`, null, token);
}

// Fiscal Years
export function getFiscalYears(token) {
  return apiClient('GET', '/finance/fiscal-years', null, token);
}
export function createFiscalYear(data, token) {
  return apiClient('POST', '/finance/fiscal-years', data, token);
}
export function lockFiscalYear(id, isLocked, token) {
  return apiClient('PATCH', `/finance/fiscal-years/${id}/lock`, { isLocked }, token);
}

// Journals
export function getJournals(params, token) {
  return apiClient('GET', `/finance/journals${qs(params)}`, null, token);
}
export function getJournal(id, token) {
  return apiClient('GET', `/finance/journals/${id}`, null, token);
}
export function createJournal(data, token) {
  return apiClient('POST', '/finance/journals', data, token);
}
export function postJournal(id, token) {
  return apiClient('POST', `/finance/journals/${id}/post`, null, token);
}
export function cancelJournal(id, token) {
  return apiClient('POST', `/finance/journals/${id}/cancel`, null, token);
}
export function deleteJournal(id, token) {
  return apiClient('DELETE', `/finance/journals/${id}`, null, token);
}

// Ledger
export function getLedger(params, token) {
  return apiClient('GET', `/finance/ledger${qs(params)}`, null, token);
}

// Receivables
export function getReceivables(params, token) {
  return apiClient('GET', `/finance/receivables${qs(params)}`, null, token);
}
export function getReceivable(id, token) {
  return apiClient('GET', `/finance/receivables/${id}`, null, token);
}
export function createReceivable(data, token) {
  return apiClient('POST', '/finance/receivables', data, token);
}
export function recordReceivablePayment(id, data, token) {
  return apiClient('POST', `/finance/receivables/${id}/payments`, data, token);
}
export function cancelReceivable(id, token) {
  return apiClient('PATCH', `/finance/receivables/${id}/cancel`, null, token);
}

// Payables
export function getPayables(params, token) {
  return apiClient('GET', `/finance/payables${qs(params)}`, null, token);
}
export function getPayable(id, token) {
  return apiClient('GET', `/finance/payables/${id}`, null, token);
}
export function createPayable(data, token) {
  return apiClient('POST', '/finance/payables', data, token);
}
export function recordPayablePayment(id, data, token) {
  return apiClient('POST', `/finance/payables/${id}/payments`, data, token);
}
export function cancelPayable(id, token) {
  return apiClient('PATCH', `/finance/payables/${id}/cancel`, null, token);
}

// Expenses
export function getExpenses(params, token) {
  return apiClient('GET', `/finance/expenses${qs(params)}`, null, token);
}
export function createExpense(data, token) {
  return apiClient('POST', '/finance/expenses', data, token);
}
export function approveExpense(id, data = { post: true }, token) {
  return apiClient('PATCH', `/finance/expenses/${id}/approve`, data, token);
}
export function rejectExpense(id, token) {
  return apiClient('PATCH', `/finance/expenses/${id}/reject`, null, token);
}
export function postExpense(id, token) {
  return apiClient('POST', `/finance/expenses/${id}/post`, null, token);
}
export function deleteExpense(id, token) {
  return apiClient('DELETE', `/finance/expenses/${id}`, null, token);
}

// Budgets
export function getBudgets(params, token) {
  return apiClient('GET', `/finance/budgets${qs(params)}`, null, token);
}
export function createBudget(data, token) {
  return apiClient('POST', '/finance/budgets', data, token);
}
export function updateBudget(id, data, token) {
  return apiClient('PUT', `/finance/budgets/${id}`, data, token);
}
export function deleteBudget(id, token) {
  return apiClient('DELETE', `/finance/budgets/${id}`, null, token);
}

// GST & Tax
export function getTaxConfigs(params, token) {
  return apiClient('GET', `/finance/taxes/configs${qs(params)}`, null, token);
}
export function createTaxConfig(data, token) {
  return apiClient('POST', '/finance/taxes/configs', data, token);
}
export function updateTaxConfig(id, data, token) {
  return apiClient('PUT', `/finance/taxes/configs/${id}`, data, token);
}
export function getTaxTransactions(params, token) {
  return apiClient('GET', `/finance/taxes/transactions${qs(params)}`, null, token);
}
export function fileTaxTransaction(id, data, token) {
  return apiClient('PATCH', `/finance/taxes/transactions/${id}/file`, data, token);
}

// Reports
export function getTrialBalance(params, token) {
  return apiClient('GET', `/finance/reports/trial-balance${qs(params)}`, null, token);
}
export function getProfitAndLoss(params, token) {
  return apiClient('GET', `/finance/reports/profit-and-loss${qs(params)}`, null, token);
}
export function getBalanceSheet(params, token) {
  return apiClient('GET', `/finance/reports/balance-sheet${qs(params)}`, null, token);
}
export function getCashFlow(params, token) {
  return apiClient('GET', `/finance/reports/cash-flow${qs(params)}`, null, token);
}
export function getBudgetVsActual(params, token) {
  return apiClient('GET', `/finance/reports/budget-vs-actual${qs(params)}`, null, token);
}
export function getGstSummary(params, token) {
  return apiClient('GET', `/finance/reports/gst-summary${qs(params)}`, null, token);
}

// Integrations
export function getIntegrationStatus(token) {
  return apiClient('GET', '/finance/integrations/status', null, token);
}
export function syncIntegrations(token) {
  return apiClient('POST', '/finance/integrations/sync', null, token);
}
export function postIntegration(source, id, token) {
  return apiClient('POST', `/finance/integrations/${source}/${id}`, null, token);
}
