/** Shapes returned by the Palmo Events API for payments and transactions (step 10). */
import { DocumentType, InvoiceStatus, DisplayStatus, StoredDocument } from './invoices.models';
import { ListQuery } from './master-data.models';

export type PaymentMethod = 'CASH' | 'CHECK' | 'BANK_TRANSFER' | 'ZELLE' | 'CREDIT_CARD' | 'DEBIT_CARD' | 'OTHER';
export type PaymentRecordStatus = 'PENDING' | 'RECEIVED' | 'FAILED' | 'CANCELLED' | 'REFUNDED';
export type AdjustmentType = 'REFUND' | 'REVERSAL' | 'TRANSFER';

export const PAYMENT_METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'CASH', label: 'Cash' },
  { value: 'CHECK', label: 'Check' },
  { value: 'BANK_TRANSFER', label: 'Bank transfer' },
  { value: 'ZELLE', label: 'Zelle' },
  { value: 'CREDIT_CARD', label: 'Credit card' },
  { value: 'DEBIT_CARD', label: 'Debit card' },
  { value: 'OTHER', label: 'Other' },
];
export const METHOD_LABEL = Object.fromEntries(PAYMENT_METHODS.map((m) => [m.value, m.label])) as Record<PaymentMethod, string>;

type Tone = 'muted' | 'info' | 'warn' | 'ok' | 'bad';

export const PAYMENT_STATUS: Record<PaymentRecordStatus, { label: string; tone: Tone }> = {
  PENDING: { label: 'Pending', tone: 'warn' },
  RECEIVED: { label: 'Received', tone: 'ok' },
  FAILED: { label: 'Failed', tone: 'bad' },
  CANCELLED: { label: 'Cancelled', tone: 'muted' },
  REFUNDED: { label: 'Refunded', tone: 'muted' },
};

export const ADJUSTMENT_LABEL: Record<AdjustmentType, string> = {
  REFUND: 'Refund',
  REVERSAL: 'Reversal',
  TRANSFER: 'Moved to revision',
};

export interface PaymentAdjustment {
  id: string;
  paymentId: string;
  invoiceId: string;
  type: AdjustmentType;
  amount: string;
  taxPortion: string;
  adjustmentDate: string;
  reason: string;
  method: PaymentMethod | null;
  externalReference: string | null;
  relatedPaymentId: string | null;
  createdAt: string;
  createdBy: string | null;
}

export interface Payment {
  id: string;
  paymentNumber: string;
  receiptNumber: string | null;
  invoiceId: string;
  invoiceNumber: string | null;
  customerId: string;
  billToName: string | null;
  transactionId: string | null;
  transactionNumber: string | null;
  paymentDate: string;
  amount: string;
  currency: string;
  method: PaymentMethod;
  transactionReference: string | null;
  status: PaymentRecordStatus;
  notes: string | null;
  isDeposit: boolean;
  taxPortion: string;
  amountRefunded: string;
  amountTransferred: string;
  /** What can still be refunded. */
  refundable: string;
  balanceAfter: string | null;
  receivedAt: string | null;
  receivedBy: string | null;
  statusReason: string | null;
  transferredFromPaymentId: string | null;
  createdAt: string;
  createdBy: string | null;
  updatedAt: string;
  adjustments?: PaymentAdjustment[];
}

export interface RecordPaymentInput {
  invoiceId: string;
  amount: string;
  paymentDate?: string;
  method: PaymentMethod;
  transactionReference?: string | null;
  notes?: string | null;
  isDeposit?: boolean;
  status?: 'RECEIVED' | 'PENDING';
  idempotencyKey?: string;
  notifyCustomer?: boolean;
}

export type AdjustAction = 'CONFIRM' | 'FAILED' | 'CANCELLED';

export interface RefundInput {
  amount: string;
  refundDate?: string;
  reason: string;
  method?: PaymentMethod;
  externalReference?: string | null;
  notifyCustomer?: boolean;
}

export interface PaymentQuery extends ListQuery {
  invoiceId?: string;
  customerId?: string;
  transactionId?: string;
  status?: PaymentRecordStatus | '';
  method?: PaymentMethod | '';
  dateFrom?: string;
  dateTo?: string;
}

// --- Transactions --------------------------------------------------------------------------

export type TransactionStatus =
  | 'NEW'
  | 'INVOICED'
  | 'PAYMENT_PENDING'
  | 'PARTIALLY_PAID'
  | 'PAYMENT_COMPLETED'
  | 'REFUND_DUE'
  | 'CLOSED'
  | 'CANCELLED';

export const TRANSACTION_STATUS: Record<TransactionStatus, { label: string; tone: Tone }> = {
  NEW: { label: 'New', tone: 'muted' },
  INVOICED: { label: 'Invoiced', tone: 'info' },
  PAYMENT_PENDING: { label: 'Payment pending', tone: 'info' },
  PARTIALLY_PAID: { label: 'Partially paid', tone: 'warn' },
  PAYMENT_COMPLETED: { label: 'Payment completed', tone: 'ok' },
  REFUND_DUE: { label: 'Refund due', tone: 'bad' },
  CLOSED: { label: 'Closed', tone: 'ok' },
  CANCELLED: { label: 'Cancelled', tone: 'muted' },
};

export interface Transaction {
  id: string;
  transactionNumber: string;
  customerId: string;
  customerName: string | null;
  invoiceId: string | null;
  invoiceNumber: string | null;
  invoiceStatus: InvoiceStatus | null;
  transactionDate: string;
  eventName: string | null;
  eventDate: string | null;
  currency: string;
  totalAmount: string;
  amountReceived: string;
  outstandingAmount: string;
  status: TransactionStatus;
  closedAt: string | null;
  closedBy: string | null;
  closureNotes: string | null;
  reopenedAt: string | null;
  reopenedBy: string | null;
  reopenReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CloseCheck {
  code: 'INVOICE_ISSUED' | 'BALANCE_SETTLED' | 'NO_PENDING_PAYMENTS' | 'NO_OPEN_REVISION';
  label: string;
  ok: boolean;
}

export interface TransactionDetail extends Transaction {
  invoices: {
    id: string;
    invoiceNumber: string | null;
    status: InvoiceStatus;
    displayStatus: DisplayStatus;
    revisionNo: number;
    issueDate: string | null;
    dueDate: string | null;
    grandTotal: string;
    creditTotal: string;
    amountPaid: string;
    amountRefunded: string;
    balanceDue: string;
    isCurrent: boolean;
  }[];
  payments: Payment[];
  creditNotes: { id: string; creditNoteNumber: string; invoiceId: string; invoiceNumber: string | null; issueDate: string; total: string; reason: string }[];
  documents: StoredDocument[];
  closeChecks: CloseCheck[];
  canClose: boolean;
}

export interface TransactionHistoryEntry {
  at: string;
  kind: 'TRANSACTION' | 'INVOICE' | 'PAYMENT' | 'ADJUSTMENT' | 'CREDIT_NOTE' | 'EMAIL';
  action: string;
  title: string;
  detail: string | null;
  amount: string | null;
  by: string | null;
  byName: string | null;
  relatedId: string | null;
}

export interface TransactionQuery extends ListQuery {
  customerId?: string;
  status?: TransactionStatus | '';
  invoiceNumber?: string;
  dateFrom?: string;
  dateTo?: string;
}

export const DOC_TYPE_LABEL: Record<DocumentType, string> = {
  INVOICE_PDF: 'Invoice PDF',
  CREDIT_NOTE_PDF: 'Credit note PDF',
  RECEIPT_PDF: 'Receipt',
  ATTACHMENT: 'Attachment',
};
