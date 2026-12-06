export type ReportFilterKey = 'period' | 'customer' | 'status' | 'paymentStatus' | 'jurisdiction' | 'method' | 'search';

export interface Option {
  value: string;
  label: string;
}

export interface ReportInfo {
  name: string;
  title: string;
  description: string;
  filters: ReportFilterKey[];
  statusOptions: Option[];
  paymentStatusOptions: Option[];
  groupings: { id: string; label: string }[];
}

export interface ReportCatalogue {
  reports: ReportInfo[];
  methods: Option[];
}

export type ReportColumnKind = 'text' | 'money' | 'percent' | 'date' | 'integer' | 'quantity';

export interface ReportColumn {
  key: string;
  header: string;
  kind?: ReportColumnKind;
  total?: boolean;
  labels?: Record<string, string>;
  sortable?: boolean;
}

export type ReportRow = Record<string, string | number | null>;

export interface ReportResult {
  report: { name: string; title: string; description: string };
  groupBy: string;
  groupings: { id: string; label: string }[];
  from: string;
  to: string;
  today: string;
  explicitPeriod: boolean;
  columns: ReportColumn[];
  sort: string;
  rows: ReportRow[];
  totals: ReportRow;
  total: number;
  page: number;
  pageSize: number;
}

export interface ReportQuery {
  from?: string;
  to?: string;
  groupBy?: string;
  customerId?: string;
  status?: string;
  paymentStatus?: string;
  jurisdictionId?: string;
  method?: string;
  search?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
}

export interface DashboardKpis {
  invoicesIssued: number;
  invoiced: string;
  creditNotes: number;
  credited: string;
  netInvoiced: string;
  discounts: string;
  netTaxCharged: string;
  paymentsReceived: number;
  received: string;
  refunded: string;
  netCollected: string;
  paidInvoices: number;
  partiallyPaidInvoices: number;
  unpaidInvoices: number;
  outstanding: string;
  outstandingInvoices: number;
  overdue: string;
  overdueInvoices: number;
  refundDue: string;
  refundDueInvoices: number;
  pendingPayments: number;
  pendingAmount: string;
  draftInvoices: number;
  closedTransactions: number;
  openTransactions: number;
}

export interface RevenuePoint {
  period: string;
  sales: string;
  invoiced: string;
  credits: string;
  collected: string;
  netSales: string;
}

export interface Dashboard {
  from: string;
  to: string;
  today: string;
  chartFrom: string;
  kpis: DashboardKpis;
  monthly: RevenuePoint[];
  yearly: RevenuePoint[];
  outstandingTrend: { date: string; amount: string }[];
  statuses: { status: string; invoices: number; amount: string }[];
  methods: { method: string; label: string; payments: number; amount: string }[];
  topCustomers: { customerId: string; name: string; invoices: number; invoiced: string; balance: string }[];
  topCategories: { name: string; sales: string }[];
  taxTrend: { period: string; charged: string; collected: string }[];
}
