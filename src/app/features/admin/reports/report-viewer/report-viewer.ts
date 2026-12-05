import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, ParamMap, Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { map } from 'rxjs';

import { describeBlobError, saveFile } from '../../../../core/api/download';
import { DISPLAY_STATUS, DisplayStatus } from '../../../../core/api/invoices.models';
import { CompanySettingsApi, CustomersApi } from '../../../../core/api/master-data.api';
import { ReportsApi } from '../../../../core/api/reports.api';
import { ReportColumn, ReportInfo, ReportQuery, ReportRow } from '../../../../core/api/reports.models';
import { TaxJurisdictionsApi } from '../../../../core/api/taxes.api';
import { DayjsDatePipe } from '../../../../shared/pipes/dayjs-date.pipe';
import { localToday } from '../../payments/payment-dialogs';
import { RANGE_PRESETS, RangePreset, periodLabel, rangeFor } from '../../taxes/tax-report/tax-report';

/** Query parameters the screen keeps in the URL. */
const KEYS = ['from', 'to', 'groupBy', 'customerId', 'status', 'paymentStatus', 'jurisdictionId', 'method', 'search', 'sort', 'page', 'pageSize'] as const;
type Key = (typeof KEYS)[number];

/** The URL's query parameters as a report query (unknown and empty ones dropped). Exported for tests. */
export function queryFromParams(params: ParamMap): ReportQuery {
  const q: Record<string, string | number> = {};
  for (const k of KEYS) {
    const v = params.get(k);
    if (v === null || v === '') continue;
    q[k] = k === 'page' || k === 'pageSize' ? Math.max(1, Math.floor(Number(v)) || 1) : v;
  }
  if (q['pageSize'] && ![25, 50, 100].includes(q['pageSize'] as number)) delete q['pageSize'];
  return q as ReportQuery;
}

/** The next sort after clicking a column: new columns sort the natural way, the same one flips. Exported for tests. */
export function nextSort(current: string, column: ReportColumn): string {
  const desc = current.startsWith('-');
  const key = desc ? current.slice(1) : current;
  if (key === column.key) return desc ? column.key : `-${column.key}`;
  // Money, counts and dates read best largest / newest first.
  return column.kind && column.kind !== 'text' ? `-${column.key}` : column.key;
}

export type Tone = 'muted' | 'info' | 'warn' | 'ok' | 'bad';

/** A badge colour for status-like cells, or null for plain text. Exported for tests. */
export function cellTone(report: string, column: ReportColumn, value: string | number | null): Tone | null {
  if (typeof value !== 'string' || !column.labels) return null;
  if (report === 'invoices' && column.key === 'status') return DISPLAY_STATUS[value as DisplayStatus]?.tone ?? null;
  if (column.key === 'aging') return value === 'CURRENT' ? 'ok' : value === 'REFUND_DUE' ? 'warn' : 'bad';
  if (column.key === 'status' && report === 'payments') {
    return value === 'RECEIVED' ? 'ok' : value === 'PENDING' ? 'info' : value === 'REFUNDED' ? 'warn' : 'muted';
  }
  return null;
}

/** Where a cell links to, from the ids the report sends along. Exported for tests. */
export function cellLink(column: ReportColumn, row: ReportRow): unknown[] | null {
  if ((column.key === 'invoiceNumber' || column.key === 'eventName') && row['invoiceId']) return ['/admin/invoices', row['invoiceId']];
  if (column.key === 'paymentNumber' && row['invoiceId']) return ['/admin/invoices', row['invoiceId']];
  if (column.key === 'customerName' && row['customerId']) return ['/admin/customers', row['customerId']];
  if (column.key === 'transactionNumber' && row['transactionId']) return ['/admin/transactions', row['transactionId']];
  return null;
}

/** ADMIN: any financial report, filtered, grouped, sorted and paged, with Excel and CSV downloads. */
@Component({
  selector: 'app-report-viewer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DayjsDatePipe],
  templateUrl: './report-viewer.html',
  styleUrls: ['../../back-office.scss', '../../invoices/invoices.scss', '../../taxes/tax-report/tax-report.scss', './report-viewer.scss'],
})
export class ReportViewerComponent {
  private readonly api = inject(ReportsApi);
  private readonly customersApi = inject(CustomersApi);
  private readonly jurisdictionsApi = inject(TaxJurisdictionsApi);
  private readonly settingsApi = inject(CompanySettingsApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toastr = inject(ToastrService);

  private readonly today = localToday();
  protected readonly presets = RANGE_PRESETS;
  protected readonly pageSizes = [25, 50, 100];

  protected readonly name = toSignal(this.route.paramMap.pipe(map((p) => p.get('name') ?? 'invoices')), { initialValue: 'invoices' });
  protected readonly params = toSignal(this.route.queryParamMap.pipe(map(queryFromParams)), { initialValue: {} as ReportQuery });

  protected readonly catalogue = rxResource({ stream: () => this.api.catalogue() });
  protected readonly info = computed<ReportInfo | null>(() => this.catalogue.value()?.reports.find((r) => r.name === this.name()) ?? null);
  protected readonly uses = (k: ReportInfo['filters'][number]) => this.info()?.filters.includes(k) ?? false;

  /** Outstanding is "as of today" unless a period is chosen; the others default to the year so far. */
  protected readonly asOfToday = computed(() => this.name() === 'outstanding' && !this.params().from && !this.params().to);

  protected readonly query = computed<ReportQuery>(() => {
    const p = this.params();
    if (this.name() === 'outstanding' || p.from || p.to) return p;
    return { ...p, ...rangeFor('this-year', this.today), to: this.today };
  });
  protected readonly rangeError = computed(() => {
    const { from, to } = this.query();
    return from && to && from > to ? 'The end date is before the start date.' : null;
  });

  protected readonly result = rxResource({
    params: () => (this.rangeError() || !this.info() ? undefined : { name: this.name(), query: this.query() }),
    stream: ({ params }) => this.api.run(params.name, params.query),
  });

  protected readonly customers = rxResource({
    stream: () => this.customersApi.list({ pageSize: 100 }).pipe(map((p) => [...p.items].sort((a, b) => a.displayName.localeCompare(b.displayName)))),
  });
  protected readonly jurisdictions = rxResource({ stream: () => this.jurisdictionsApi.list(true) });
  private readonly settings = rxResource({ stream: () => this.settingsApi.get() });
  protected readonly currency = computed(() => this.settings.value()?.currency ?? 'USD');
  private readonly moneyFmt = computed(() => new Intl.NumberFormat('en-US', { style: 'currency', currency: this.currency() }));

  protected readonly pages = computed(() => {
    const r = this.result.value();
    return r ? Math.max(1, Math.ceil(r.total / r.pageSize)) : 1;
  });
  protected readonly hasTotals = computed(() => this.result.value()?.columns.some((c) => c.total) ?? false);

  protected readonly activePreset = computed(() => {
    const { from, to } = this.query();
    return RANGE_PRESETS.find((p) => {
      const r = rangeFor(p.value, this.today);
      return r.from === from && r.to === to;
    })?.value ?? null;
  });

  protected readonly downloading = signal<'xlsx' | 'csv' | null>(null);
  protected readonly searchText = signal('');
  private searchTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.searchText.set(this.route.snapshot.queryParamMap.get('search') ?? '');
    inject(DestroyRef).onDestroy(() => clearTimeout(this.searchTimer));
  }

  /** Changes query parameters (null clears one); any change but paging goes back to page 1. */
  protected set(changes: Partial<Record<Key, string | number | null>>): void {
    const paging = Object.keys(changes).every((k) => k === 'page');
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { ...changes, ...(paging ? {} : { page: null }) },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected value(e: Event): string | null {
    return (e.target as HTMLInputElement | HTMLSelectElement).value || null;
  }

  protected applyPreset(preset: RangePreset): void {
    this.set(rangeFor(preset, this.today));
  }

  protected onSearch(text: string): void {
    this.searchText.set(text);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.set({ search: text.trim() || null }), 350);
  }

  protected chooseReport(name: string): void {
    // Keep the period, drop what belongs to the old report.
    const { from, to } = this.params();
    this.searchText.set('');
    this.router.navigate(['/admin/reports', name], { queryParams: { from, to } });
  }

  protected sortBy(c: ReportColumn): void {
    if (c.sortable === false) return;
    this.set({ sort: nextSort(this.result.value()?.sort ?? '', c) });
  }

  protected sortState(c: ReportColumn): 'ascending' | 'descending' | 'none' {
    const s = this.result.value()?.sort ?? '';
    return s === c.key ? 'ascending' : s === `-${c.key}` ? 'descending' : 'none';
  }

  protected clearFilters(): void {
    this.searchText.set('');
    const keep = this.name() === 'outstanding' ? {} : { from: this.params().from ?? null, to: this.params().to ?? null };
    this.router.navigate([], { relativeTo: this.route, queryParams: { groupBy: this.params().groupBy ?? null, ...keep }, replaceUrl: true });
  }

  protected readonly filtered = computed(() => {
    const p = this.params();
    return Boolean(p.customerId || p.status || p.paymentStatus || p.jurisdictionId || p.method || p.search);
  });

  // --- Cells -------------------------------------------------------------------------------

  protected isNumeric(c: ReportColumn): boolean {
    return c.kind === 'money' || c.kind === 'integer' || c.kind === 'quantity' || c.kind === 'percent';
  }

  protected text(c: ReportColumn, row: ReportRow): string {
    const v = row[c.key];
    if (v === null || v === undefined || v === '') return c.kind === 'money' ? this.moneyFmt().format(0) : '—';
    if (c.labels && typeof v === 'string') return c.labels[v] ?? v;
    if (c.kind === 'money') return this.moneyFmt().format(Number(v));
    if (c.kind === 'quantity') return String(Number(v));
    if (c.key === 'period') return periodLabel(String(v));
    return String(v);
  }

  protected isDate(c: ReportColumn, row: ReportRow): boolean {
    return c.kind === 'date' && !!row[c.key];
  }

  protected raw(c: ReportColumn, row: ReportRow): string {
    return String(row[c.key] ?? '');
  }

  protected tone(c: ReportColumn, row: ReportRow): Tone | null {
    return cellTone(this.name(), c, row[c.key]);
  }

  protected link(c: ReportColumn, row: ReportRow): unknown[] | null {
    return cellLink(c, row);
  }

  protected negative(c: ReportColumn, row: ReportRow): boolean {
    return c.kind === 'money' && String(row[c.key] ?? '').startsWith('-');
  }

  protected totalText(c: ReportColumn): string {
    const t = this.result.value()?.totals[c.key];
    if (t === undefined || t === null) return '';
    return c.kind === 'money' ? this.moneyFmt().format(Number(t)) : String(t);
  }

  download(format: 'xlsx' | 'csv'): void {
    if (this.rangeError()) return;
    this.downloading.set(format);
    this.api.export(this.name(), this.query(), format).subscribe({
      next: (res) => {
        this.downloading.set(null);
        saveFile(res, `${this.name()}.${format}`);
      },
      error: async (err) => {
        this.downloading.set(null);
        this.toastr.error(await describeBlobError(err), 'Download failed');
      },
    });
  }
}
