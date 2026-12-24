import { useAuth } from '@/hooks/useAuth';
import {
  getPayables, getPayable, createPayable, recordPayablePayment, cancelPayable,
} from '@/api/finance';
import PartyLedgerTab from './PartyLedgerTab';

const CONFIG = {
  title: 'Payables',
  partyLabel: 'Supplier',
  paidLabel: 'Paid',
  docLabel: 'Bill',
  numberLabel: 'paymentNumber',
  paidField: 'paidAmount',
  partyIdField: 'supplierId',
  partyNameField: 'supplierName',
  partyGstinField: 'supplierGstin',
  extraField: { key: 'expenseAccountCode', label: 'Expense Account Code' },
  paymentAction: 'Pay',
  list: getPayables,
  detail: getPayable,
  create: createPayable,
  payment: recordPayablePayment,
  cancel: cancelPayable,
};

export default function PayablesTab() {
  const { accessToken } = useAuth();
  return <PartyLedgerTab config={CONFIG} token={accessToken} />;
}
