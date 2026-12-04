/** Tax jurisdictions, dated rates and the tax report (ADMIN). Mirrors the API's DTOs. */

export type JurisdictionLevel = 'STATE' | 'COUNTY' | 'CITY' | 'SPECIAL';

export const JURISDICTION_LEVELS: { value: JurisdictionLevel; label: string }[] = [
  { value: 'STATE', label: 'State' },
  { value: 'COUNTY', label: 'County' },
  { value: 'CITY', label: 'City' },
  { value: 'SPECIAL', label: 'Special district' },
];

export const LEVEL_LABEL: Record<JurisdictionLevel, string> = {
  STATE: 'State',
  COUNTY: 'County',
  CITY: 'City',
  SPECIAL: 'Special district',
};

export interface TaxJurisdiction {
  id: string;
  name: string;
  level: JurisdictionLevel;
  state: string | null;
  county: string | null;
  city: string | null;
  sortOrder: number;
  isActive: boolean;
  rateCount: number;
  createdAt: string;
  updatedAt: string;
}

export type TaxJurisdictionInput = Pick<TaxJurisdiction, 'name' | 'level' | 'state' | 'county' | 'city' | 'sortOrder'>;

export interface TaxCategoryRef {
  id: string;
  code: string;
  name: string;
}

export interface TaxRate {
  id: string;
  jurisdictionId: string;
  jurisdictionName: string;
  name: string;
  /** "6.2500" */
  ratePercent: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  isActive: boolean;
  taxCategories: TaxCategoryRef[];
  createdAt: string;
  updatedAt: string;
}

export interface TaxRateInput {
  jurisdictionId: string;
  name: string;
  ratePercent: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  taxCategoryIds: string[];
}

// --- Report ----------------------------------------------------------------------------------

export type PeriodGrain = 'month' | 'quarter' | 'year';

export interface TaxReportQuery {
  from?: string;
  to?: string;
  jurisdictionId?: string;
}

export interface TaxPeriodRow {
  period: string;
  totalSales: string;
  taxableSales: string;
  nonTaxableSales: string;
  exemptSales: string;
  taxCharged: string;
  taxCollected: string;
}

export interface TaxJurisdictionRow {
  jurisdictionId: string;
  name: string;
  level: JurisdictionLevel | null;
  taxableSales: string;
  taxCharged: string;
  taxCollected: string;
}

export interface TaxCategoryRow {
  code: string;
  name: string;
  totalSales: string;
  taxableSales: string;
  taxCharged: string;
  taxCollected: string;
}

export interface TaxAdjustmentRow {
  date: string;
  basis: 'ACCRUAL' | 'CASH';
  kind: 'CREDIT_NOTE' | 'REFUND' | 'REVERSAL';
  number: string;
  invoiceNumber: string;
  customerName: string;
  amount: string;
  tax: string;
}

export interface TaxOutstandingRow {
  invoiceId: string;
  invoiceNumber: string;
  customerName: string;
  issueDate: string;
  taxCharged: string;
  taxCollected: string;
  taxOutstanding: string;
}

export interface TaxReport {
  from: string;
  to: string;
  jurisdictionId: string | null;
  jurisdictionName: string | null;
  disclaimer: string;
  notes: { accrual: string; cash: string; allocation: string };
  summary: {
    accrual: {
      totalSales: string;
      taxableSales: string;
      nonTaxableSales: string;
      exemptSales: string;
      taxCharged: string;
      taxCredited: string;
      netTaxCharged: string;
    };
    cash: {
      amountReceived: string;
      amountReturned: string;
      taxReceived: string;
      taxReturned: string;
      revisionAdjustments: string;
      netTaxCollected: string;
    };
    outstanding: { taxNotCollected: string; invoiceCount: number; taxOvercollected: string };
  };
  periods: Record<PeriodGrain, TaxPeriodRow[]>;
  jurisdictions: TaxJurisdictionRow[];
  categories: TaxCategoryRow[];
  adjustments: TaxAdjustmentRow[];
  outstanding: TaxOutstandingRow[];
  detailCounts: { accrual: number; cash: number };
}

/** Tables a CSV export can pick; Excel gets them all. */
export const TAX_REPORT_CSV: { sheet: string; label: string }[] = [
  { sheet: 'summary', label: 'Summary' },
  { sheet: 'months', label: 'By month' },
  { sheet: 'quarters', label: 'By quarter' },
  { sheet: 'years', label: 'By year' },
  { sheet: 'jurisdictions', label: 'By jurisdiction' },
  { sheet: 'categories', label: 'By category' },
  { sheet: 'adjustments', label: 'Refunds and credits' },
  { sheet: 'outstanding', label: 'Outstanding tax' },
  { sheet: 'invoice-lines', label: 'Invoice lines (tax charged)' },
  { sheet: 'payments', label: 'Payments (tax collected)' },
];
