import { useAuth } from '@/hooks/useAuth';
import {
  getReceivables, getReceivable, createReceivable, recordReceivablePayment, cancelReceivable,
} from '@/api/finance';
import PartyLedgerTab from './PartyLedgerTab';

const CONFIG = {
  title: 'Receivables',
  partyLabel: 'Customer',
  paidLabel: 'Received',
  docLabel: 'Invoice',
  numberLabel: 'receiptNumber',
  paidField: 'receivedAmount',
  partyIdField: 'customerId',
  partyNameField: 'customerName',
  partyGstinField: 'customerGstin',
  extraField: { key: 'notes', label: 'Notes' },
  paymentAction: 'Receive',
  list: getReceivables,
  detail: getReceivable,
  create: createReceivable,
  payment: recordReceivablePayment,
  cancel: cancelReceivable,
};

export default function ReceivablesTab() {
  const { accessToken } = useAuth();
  return <PartyLedgerTab config={CONFIG} token={accessToken} />;
}
