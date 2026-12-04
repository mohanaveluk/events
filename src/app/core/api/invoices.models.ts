/** Shapes returned by the Palmo Events API for invoices and credit notes (step 7). */
import { ListQuery, ProductType, RoundingMode, TaxRoundingLevel } from './master-data.models';

export type InvoiceStatus = 'DRAFT' | 'ISSUED' | 'CANCELLED' | 'VOID';
export type PaymentStatus = 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'PARTIALLY_REFUNDED' | 'REFUNDED';
export type DiscountType = 'NONE' | 'PERCENT' | 'AMOUNT';

/** One badge combining document and payment status. */
export type DisplayStatus =
  | 'DRAFT'
  | 'ISSUED'
  | 'SENT'
  | 'OVERDUE'
  | 'PARTIALLY_PAID'
  | 'PAID'
  | 'CREDITED'
  | 'REFUND_DUE'
  | 'PARTIALLY_REFUNDED'
  | 'REFUNDED'
  | 'CANCELLED'
  | 'VOID';

export const DISPLAY_STATUS: Record<DisplayStatus, { label: string; tone: 'muted' | 'info' | 'warn' | 'ok' | 'bad' }> = {
  DRAFT: { label: 'Draft', tone: 'muted' },
  ISSUED: { label: 'Issued', tone: 'info' },
  SENT: { label: 'Sent', tone: 'info' },
  OVERDUE: { label: 'Overdue', tone: 'bad' },
  PARTIALLY_PAID: { label: 'Partially paid', tone: 'warn' },
  PAID: { label: 'Paid', tone: 'ok' },
  CREDITED: { label: 'Credited', tone: 'muted' },
  REFUND_DUE: { label: 'Refund due', tone: 'bad' },
  PARTIALLY_REFUNDED: { label: 'Partly refunded', tone: 'warn' },
  REFUNDED: { label: 'Refunded', tone: 'muted' },
  CANCELLED: { label: 'Cancelled', tone: 'muted' },
  VOID: { label: 'Void', tone: 'muted' },
};

export interface InvoiceSummary {
  id: string;
  invoiceNumber: string | null;
  status: InvoiceStatus;
  paymentStatus: PaymentStatus;
  displayStatus: DisplayStatus;
  isOverdue: boolean;
  revisionNo: number;
  /** The order (business transaction) the invoice belongs to. */
  transactionId: string | null;
  customerId: string;
  customerCode: string;
  billToName: string;
  issueDate: string | null;
  dueDate: string | null;
  eventName: string | null;
  eventDate: string | null;
  currency: string;
  grandTotal: string;
  creditTotal: string;
  amountPaid: string;
  balanceDue: string;
  /** First and latest time the invoice was emailed to the customer. */
  sentAt: string | null;
  lastSentAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TaxSummaryRow {
  taxRateId: string;
  taxName: string;
  jurisdictionName: string;
  ratePercent: string;
  taxableAmount: string;
  taxAmount: string;
}

export interface InvoiceItem {
  id: string;
  lineNo: number;
  productId: string | null;
  productCode: string | null;
  itemName: string;
  description: string | null;
  productType: ProductType;
  unitOfMeasure: string;
  taxCategoryId: string;
  taxCategoryCode: string;
  taxCategoryName: string;
  isTaxable: boolean;
  quantity: string;
  unitPrice: string;
  discountType: DiscountType;
  discountValue: string | null;
  lineSubtotal: string;
  discountAmount: string;
  lineTotal: string;
  invoiceDiscountShare: string;
  taxableAmount: string;
  taxAmount: string;
  itemNotes: string | null;
  taxes: TaxSummaryRow[];
}

export interface CompanySnapshot {
  companyName: string;
  legalName: string | null;
  logoUrl: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string;
  phone: string | null;
  email: string | null;
  website: string | null;
  taxIdentifier: string | null;
  registrationInfo: string | null;
  paymentInstructions: string | null;
  bankDetails: string | null;
  acceptedPaymentMethods: string | null;
  cancellationPolicy: string | null;
  refundPolicy: string | null;
  invoiceFooterNotes: string | null;
  showSignatureSection: boolean;
}

export interface InvoiceLink {
  id: string;
  invoiceNumber: string | null;
  status: InvoiceStatus;
  revisionNo: number;
}

export interface CreditNoteSummary {
  id: string;
  creditNoteNumber: string;
  issueDate: string;
  reason: string;
  total: string;
}

export interface InvoiceDetail extends InvoiceSummary {
  billToContactName: string | null;
  billToEmail: string | null;
  billToPhone: string | null;
  billToAddressLine1: string | null;
  billToAddressLine2: string | null;
  billToCity: string | null;
  billToState: string | null;
  billToPostalCode: string | null;
  billToCountry: string;
  billToTaxIdentifier: string | null;
  isTaxExempt: boolean;
  taxExemptNumber: string | null;
  paymentTermsDays: number;
  eventLocation: string | null;
  deliveryDate: string | null;
  deliveryAddress: string | null;
  pickupDate: string | null;
  referenceNumber: string | null;
  notes: string | null;
  internalNotes: string | null;
  termsAndConditions: string | null;
  roundingMode: RoundingMode;
  taxRoundingLevel: TaxRoundingLevel;
  discountType: DiscountType;
  discountValue: string | null;
  itemsSubtotal: string;
  chargesSubtotal: string;
  subtotal: string;
  lineDiscountTotal: string;
  invoiceDiscountAmount: string;
  discountTotal: string;
  netTotal: string;
  taxableTotal: string;
  taxTotal: string;
  amountRefunded: string;
  /** Null until issued: drafts show the current company settings. */
  companySnapshot: CompanySnapshot | null;
  issuedAt: string | null;
  issuedBy: string | null;
  cancelledAt: string | null;
  cancelledBy: string | null;
  cancellationReason: string | null;
  voidedAt: string | null;
  voidedBy: string | null;
  voidReason: string | null;
  revisesInvoiceId: string | null;
  version: number;
  items: InvoiceItem[];
  taxSummary: TaxSummaryRow[];
  revises: InvoiceLink | null;
  revisions: InvoiceLink[];
  creditNotes: CreditNoteSummary[];
  transaction: { id: string; transactionNumber: string; status: string } | null;
}

// --- Requests ------------------------------------------------------------------------------

export interface InvoiceItemInput {
  productId?: string | null;
  itemName?: string;
  description?: string | null;
  productType?: ProductType;
  unitOfMeasure?: string;
  quantity: string;
  unitPrice?: string;
  discountType?: DiscountType;
  discountValue?: string | null;
  taxCategoryId?: string;
  isTaxable?: boolean;
  itemNotes?: string | null;
}

export interface InvoicePricingInput {
  issueDate?: string | null;
  discountType?: DiscountType;
  discountValue?: string | null;
  items: InvoiceItemInput[];
}

export interface CalculateInvoiceInput extends InvoicePricingInput {
  customerId?: string | null;
  invoiceId?: string | null;
}

export interface SaveInvoiceInput extends InvoicePricingInput {
  customerId: string;
  paymentTermsDays?: number;
  dueDate?: string | null;
  eventName?: string | null;
  eventDate?: string | null;
  eventLocation?: string | null;
  deliveryDate?: string | null;
  deliveryAddress?: string | null;
  pickupDate?: string | null;
  referenceNumber?: string | null;
  notes?: string | null;
  internalNotes?: string | null;
  termsAndConditions?: string | null;
}

export interface UpdateInvoiceInput extends SaveInvoiceInput {
  version: number;
}

export interface InvoiceQuery extends ListQuery {
  status?: InvoiceStatus;
  paymentStatus?: PaymentStatus;
  customerId?: string;
  dateFrom?: string;
  dateTo?: string;
  overdue?: boolean;
}

// --- Live calculation (POST /invoices/calculate) --------------------------------------------

export interface CalcLineTax {
  taxRateId: string;
  name: string;
  jurisdictionName: string;
  ratePercent: string;
  taxableAmount: string;
  taxAmount: string;
}

export interface CalcLineResult {
  lineSubtotal: string;
  discountAmount: string;
  lineTotal: string;
  invoiceDiscountShare: string;
  taxableAmount: string;
  taxAmount: string;
  taxes: CalcLineTax[];
}

export interface CalcTotals {
  itemsSubtotal: string;
  chargesSubtotal: string;
  subtotal: string;
  lineDiscountTotal: string;
  invoiceDiscountAmount: string;
  discountTotal: string;
  netTotal: string;
  taxableTotal: string;
  taxTotal: string;
  grandTotal: string;
}

export interface CalculationPreview {
  items: CalcLineResult[];
  taxSummary: CalcLineTax[];
  totals: CalcTotals;
  /** The date whose tax rates were used. */
  taxDate: string;
}

// --- History ---------------------------------------------------------------------------------

export type InvoiceHistoryAction = 'ISSUED' | 'CANCELLED' | 'REVISION_STARTED' | 'VOIDED' | 'CREDIT_NOTE_ISSUED';

export interface InvoiceHistory {
  revisions: {
    id: string;
    revisionNo: number;
    action: InvoiceHistoryAction;
    reason: string | null;
    relatedId: string | null;
    createdAt: string;
    createdBy: string | null;
  }[];
  audit: {
    id: string;
    action: string;
    userId: string | null;
    userName: string | null;
    createdAt: string;
  }[];
}

// --- Credit notes ----------------------------------------------------------------------------

export interface CreditNoteLineInput {
  invoiceItemId: string;
  quantity?: string;
  amount?: string;
}

export interface CreateCreditNoteInput {
  reason: string;
  issueDate?: string | null;
  lines: CreditNoteLineInput[];
}

export interface CreditNote {
  id: string;
  creditNoteNumber: string;
  invoiceId: string;
  customerId: string;
  issueDate: string;
  reason: string;
  currency: string;
  subtotal: string;
  taxTotal: string;
  total: string;
}

// --- Documents and email (step 9) ----------------------------------------------------------------

export type EmailStatus = 'SENT' | 'FAILED' | 'SKIPPED';

export const EMAIL_TEMPLATE_LABEL: Partial<Record<string, string>> = {
  INVOICE_ISSUED: 'Invoice',
  INVOICE_SENT: 'Invoice (copy)',
  PAYMENT_REMINDER: 'Payment reminder',
  OVERDUE_INVOICE: 'Overdue notice',
  INVOICE_CANCELLED: 'Cancellation notice',
  CREDIT_NOTE_ISSUED: 'Credit note',
  PAYMENT_RECEIVED: 'Payment received',
  PARTIAL_PAYMENT_RECEIVED: 'Partial payment received',
  TRANSACTION_COMPLETED: 'Paid in full',
  REFUND_PROCESSED: 'Refund processed',
};

export const EMAIL_STATUS: Record<EmailStatus, { label: string; tone: 'ok' | 'bad' | 'muted' }> = {
  SENT: { label: 'Sent', tone: 'ok' },
  FAILED: { label: 'Failed', tone: 'bad' },
  SKIPPED: { label: 'Not sent (email off)', tone: 'muted' },
};

export interface EmailLog {
  id: string;
  template: string;
  to: string[];
  cc: string[];
  subject: string;
  relatedType: 'INVOICE' | 'CREDIT_NOTE' | 'PAYMENT';
  relatedId: string;
  documentId: string | null;
  status: EmailStatus;
  attempt: number;
  error: string | null;
  sentAt: string | null;
  createdAt: string;
  createdBy: string | null;
}

export interface SendEmailInput {
  to?: string[];
  cc?: string[];
  message?: string | null;
  kind?: 'INVOICE' | 'REMINDER';
}

export type DocumentType = 'INVOICE_PDF' | 'CREDIT_NOTE_PDF' | 'RECEIPT_PDF' | 'ATTACHMENT';

export interface StoredDocument {
  id: string;
  ownerType: 'INVOICE' | 'CREDIT_NOTE' | 'CUSTOMER' | 'PAYMENT';
  ownerId: string;
  docType: DocumentType;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  isFinancial: boolean;
  description: string | null;
  createdAt: string;
  createdBy: string | null;
}

/** File types the API accepts as attachments (10 MB at most). */
export const ATTACHMENT_ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.csv,.txt';
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
