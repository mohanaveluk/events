import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatMenuModule } from '@angular/material/menu';
import { RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';

import { describeBlobError, saveFile } from '../../../../core/api/download';
import { CompanySettingsApi } from '../../../../core/api/master-data.api';
import { TaxJurisdictionsApi, TaxReportsApi } from '../../../../core/api/taxes.api';
import { LEVEL_LABEL, PeriodGrain, TAX_REPORT_CSV, TaxReportQuery } from '../../../../core/api/taxes.models';
import { DayjsDatePipe } from '../../../../shared/pipes/dayjs-date.pipe';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { localToday } from '../../payments/payment-dialogs';

export type RangePreset = 'this-month' | 'this-quarter' | 'this-year' | 'last-quarter' | 'last-year';

export const RANGE_PRESETS: { value: RangePreset; label: string }[] = [
  { value: 'this-month', label: 'This month' },
  { value: 'this-quarter', label: 'This quarter' },
  { value: 'last-quarter', label: 'Last quarter' },
  { value: 'this-year', label: 'This year' },
  { value: 'last-year', label: 'Last year' },
];

const pad = (n: number) => String(n).padStart(2, '0');
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m is 1-based

/** First and last day of a preset range around `today` (YYYY-MM-DD). Exported for tests. */
export function rangeFor(preset: RangePreset, today: string): { from: string; to: string } {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const quarter = (year: number, q: number) => ({
    from: `${year}-${pad(q * 3 - 2)}-01`,
    to: `${year}-${pad(q * 3)}-${pad(lastDay(year, q * 3))}`,
  });
  const q = Math.ceil(m / 3);
  switch (preset) {
    case 'this-month':
      return { from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(lastDay(y, m))}` };
    case 'this-quarter':
      return quarter(y, q);
    case 'last-quarter':
      return q === 1 ? quarter(y - 1, 4) : quarter(y, q - 1);
    case 'this-year':
      return { from: `${y}-01-01`, to: `${y}-12-31` };
    case 'last-year':
      return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
  }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** '2026-03' -> 'Mar 2026', '2026-Q1' -> 'Q1 2026', '2026' -> '2026'. Exported for tests. */
export function periodLabel(period: string): string {
  const quarter = /^(\d{4})-(Q[1-4])$/.exec(period);
  if (quarter) return `${quarter[2]} ${quarter[1]}`;
  const month = /^(\d{4})-(\d{2})$/.exec(period);
  if (month) return `${MONTHS[Number(month[2]) - 1]} ${month[1]}`;
  return period;
}

const KIND_LABEL = { CREDIT_NOTE: 'Credit note', REFUND: 'Refund', REVERSAL: 'Reversal' } as const;

/** ADMIN: tax charged (accrual) and collected (cash), with Excel and CSV downloads. */
@Component({
  selector: 'app-tax-report',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatMenuModule, MoneyPipe, DayjsDatePipe],
  templateUrl: './tax-report.html',
  styleUrls: ['../../back-office.scss', './tax-report.scss'],
})
export class TaxReportComponent {
  private readonly reports = inject(TaxReportsApi);
  private readonly jurisdictionsApi = inject(TaxJurisdictionsApi);
  private readonly settingsApi = inject(CompanySettingsApi);
  private readonly toastr = inject(ToastrService);

  private readonly today = localToday();
  protected readonly presets = RANGE_PRESETS;
  protected readonly csvTables = TAX_REPORT_CSV;
  protected readonly levelLabel = LEVEL_LABEL;
  protected readonly kindLabel = KIND_LABEL;
  protected readonly periodLabel = periodLabel;

  protected readonly from = signal(rangeFor('this-year', this.today).from);
  protected readonly to = signal(this.today);
  protected readonly jurisdictionId = signal('');
  protected readonly grain = signal<PeriodGrain>('month');
  protected readonly downloading = signal(false);

  protected readonly query = computed<TaxReportQuery>(() => ({
    from: this.from(),
    to: this.to(),
    jurisdictionId: this.jurisdictionId() || undefined,
  }));
  protected readonly rangeError = computed(() =>
    !this.from() || !this.to() ? 'Choose both dates.' : this.from() > this.to() ? 'The end date is before the start date.' : null,
  );

  protected readonly report = rxResource({
    params: () => (this.rangeError() ? undefined : this.query()),
    stream: ({ params }) => this.reports.get(params),
  });
  protected readonly jurisdictions = rxResource({ stream: () => this.jurisdictionsApi.list(true) });
  private readonly settings = rxResource({ stream: () => this.settingsApi.get() });
  protected readonly currency = computed(() => this.settings.value()?.currency ?? 'USD');

  protected readonly activePreset = computed(() =>
    RANGE_PRESETS.find((p) => {
      const r = rangeFor(p.value, this.today);
      return r.from === this.from() && r.to === this.to();
    })?.value ?? null,
  );

  protected readonly periods = computed(() => this.report.value()?.periods[this.grain()] ?? []);

  /** Column totals of the period table. */
  protected readonly periodTotals = computed(() => {
    const rows = this.periods();
    const total = (k: 'totalSales' | 'taxableSales' | 'nonTaxableSales' | 'exemptSales' | 'taxCharged' | 'taxCollected') =>
      (rows.reduce((acc, r) => acc + Math.round(Number(r[k]) * 100), 0) / 100).toFixed(2);
    return {
      totalSales: total('totalSales'),
      taxableSales: total('taxableSales'),
      nonTaxableSales: total('nonTaxableSales'),
      exemptSales: total('exemptSales'),
      taxCharged: total('taxCharged'),
      taxCollected: total('taxCollected'),
    };
  });

  protected readonly owed = computed(() =>
    (this.report.value()?.outstanding ?? []).filter((o) => !o.taxOutstanding.startsWith('-')),
  );
  protected readonly overcollected = computed(() =>
    (this.report.value()?.outstanding ?? []).filter((o) => o.taxOutstanding.startsWith('-')),
  );

  applyPreset(preset: RangePreset): void {
    const r = rangeFor(preset, this.today);
    this.from.set(r.from);
    this.to.set(r.to);
  }

  download(format: 'xlsx' | 'csv', sheet?: string): void {
    if (this.rangeError()) return;
    this.downloading.set(true);
    this.reports.export(this.query(), format, sheet).subscribe({
      next: (res) => {
        this.downloading.set(false);
        saveFile(res, format === 'xlsx' ? 'tax-report.xlsx' : `tax-report_${sheet}.csv`);
      },
      error: async (err) => {
        this.downloading.set(false);
        this.toastr.error(await describeBlobError(err), 'Download failed');
      },
    });
  }

  protected isNegative(v: string): boolean {
    return v.startsWith('-');
  }
}
