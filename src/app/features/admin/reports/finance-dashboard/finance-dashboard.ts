import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { DISPLAY_STATUS, DisplayStatus } from '../../../../core/api/invoices.models';
import { CompanySettingsApi } from '../../../../core/api/master-data.api';
import { ReportsApi } from '../../../../core/api/reports.api';
import { Dashboard } from '../../../../core/api/reports.models';
import { DayjsDatePipe } from '../../../../shared/pipes/dayjs-date.pipe';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { localToday } from '../../payments/payment-dialogs';
import { RANGE_PRESETS, RangePreset, periodLabel, rangeFor } from '../../taxes/tax-report/tax-report';
import { BarChartComponent } from '../charts/bar-chart';
import { SERIES_COLORS, compactMoney, shortPeriod } from '../charts/chart-scale';
import { HBarItem, HBarListComponent } from '../charts/hbar-list';
import { ChartSeries, LineChartComponent } from '../charts/line-chart';

export type ChartId = 'sales' | 'receivables' | 'years' | 'tax';

/** The dashboard's month series as chart input. Exported for tests. */
export function monthSeries(d: Pick<Dashboard, 'monthly' | 'taxTrend'>) {
  const spansYears = new Set(d.monthly.map((m) => m.period.slice(0, 4))).size > 1;
  return {
    labels: d.monthly.map((m) => periodLabel(m.period)),
    short: d.monthly.map((m) => shortPeriod(m.period, spansYears)),
    sales: [
      { name: 'Net invoiced', values: d.monthly.map((m) => Number(m.netSales)) },
      { name: 'Collected', values: d.monthly.map((m) => Number(m.collected)) },
    ] as ChartSeries[],
    tax: (() => {
      const byPeriod = new Map(d.taxTrend.map((t) => [t.period, t]));
      return [
        { name: 'Charged', values: d.monthly.map((m) => Number(byPeriod.get(m.period)?.charged ?? 0)) },
        { name: 'Collected', values: d.monthly.map((m) => Number(byPeriod.get(m.period)?.collected ?? 0)) },
      ] as ChartSeries[];
    })(),
  };
}

/** ADMIN: the money side of the business at a glance, for any period. */
@Component({
  selector: 'app-finance-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MoneyPipe, DayjsDatePipe, LineChartComponent, BarChartComponent, HBarListComponent],
  templateUrl: './finance-dashboard.html',
  styleUrls: ['../../back-office.scss', '../../invoices/invoices.scss', '../../taxes/tax-report/tax-report.scss', './finance-dashboard.scss'],
})
export class FinanceDashboardComponent {
  private readonly api = inject(ReportsApi);
  private readonly settingsApi = inject(CompanySettingsApi);

  private readonly today = localToday();
  protected readonly presets = RANGE_PRESETS;
  protected readonly colors = SERIES_COLORS;

  protected readonly from = signal(rangeFor('this-year', this.today).from);
  protected readonly to = signal(this.today);
  /** Charts shown as tables. */
  protected readonly tables = signal<ReadonlySet<ChartId>>(new Set());

  protected readonly rangeError = computed(() =>
    !this.from() || !this.to() ? 'Choose both dates.' : this.from() > this.to() ? 'The end date is before the start date.' : null,
  );
  protected readonly dashboard = rxResource({
    params: () => (this.rangeError() ? undefined : { from: this.from(), to: this.to() }),
    stream: ({ params }) => this.api.dashboard(params),
  });
  private readonly settings = rxResource({ stream: () => this.settingsApi.get() });
  protected readonly currency = computed(() => this.settings.value()?.currency ?? 'USD');

  protected readonly activePreset = computed(
    () =>
      RANGE_PRESETS.find((p) => {
        const r = rangeFor(p.value, this.today);
        return r.from === this.from() && r.to === this.to();
      })?.value ?? null,
  );

  protected readonly formatMoney = computed(() => {
    const f = new Intl.NumberFormat('en-US', { style: 'currency', currency: this.currency() });
    return (n: number) => f.format(n);
  });
  protected readonly axisMoney = computed(() => {
    const c = this.currency();
    return (n: number) => compactMoney(n, c);
  });

  protected readonly months = computed(() => {
    const d = this.dashboard.value();
    return d ? monthSeries(d) : null;
  });
  protected readonly receivables = computed(() => {
    const d = this.dashboard.value();
    if (!d) return null;
    const spansYears = new Set(d.outstandingTrend.map((p) => p.date.slice(0, 4))).size > 1;
    return {
      labels: d.outstandingTrend.map((p) => monthEndLabel(p.date)),
      short: d.outstandingTrend.map((p) => shortPeriod(p.date.slice(0, 7), spansYears)),
      series: [{ name: 'Owed by customers', values: d.outstandingTrend.map((p) => Number(p.amount)) }] as ChartSeries[],
    };
  });
  protected readonly years = computed(() => {
    const d = this.dashboard.value();
    return d ? { labels: d.yearly.map((y) => y.period), values: d.yearly.map((y) => Number(y.netSales)) } : null;
  });

  protected readonly statusItems = computed<HBarItem[]>(() =>
    (this.dashboard.value()?.statuses ?? []).map((s) => ({
      label: DISPLAY_STATUS[s.status as DisplayStatus]?.label ?? s.status,
      value: s.invoices,
      display: `${s.invoices}`,
      note: this.formatMoney()(Number(s.amount)),
    })),
  );
  protected readonly methodItems = computed<HBarItem[]>(() =>
    (this.dashboard.value()?.methods ?? []).map((m) => ({
      label: m.label,
      value: Number(m.amount),
      display: this.formatMoney()(Number(m.amount)),
      note: `${m.payments} ${m.payments === 1 ? 'payment' : 'payments'}`,
    })),
  );
  protected readonly customerItems = computed<HBarItem[]>(() =>
    (this.dashboard.value()?.topCustomers ?? []).map((c) => ({
      label: c.name,
      value: Number(c.invoiced),
      display: this.formatMoney()(Number(c.invoiced)),
      note: Number(c.balance) > 0 ? `owes ${this.formatMoney()(Number(c.balance))}` : undefined,
      link: ['/admin/customers', c.customerId],
    })),
  );
  protected readonly categoryItems = computed<HBarItem[]>(() =>
    (this.dashboard.value()?.topCategories ?? []).map((c) => ({
      label: c.name,
      value: Number(c.sales),
      display: this.formatMoney()(Number(c.sales)),
    })),
  );

  applyPreset(preset: RangePreset): void {
    const r = rangeFor(preset, this.today);
    this.from.set(r.from);
    this.to.set(r.to);
  }

  protected isTable(id: ChartId): boolean {
    return this.tables().has(id);
  }

  protected toggleTable(id: ChartId): void {
    const next = new Set(this.tables());
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.tables.set(next);
  }

  protected isNegative(v: string): boolean {
    return v.startsWith('-');
  }
}

/** 'End of Mar 2026', or 'Mar 2026 (to the 14th)' for a month cut short. Exported for tests. */
export function monthEndLabel(date: string): string {
  const last = new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0)).getUTCDate();
  const day = Number(date.slice(8, 10));
  const month = periodLabel(date.slice(0, 7));
  if (day === last) return `End of ${month}`;
  const suffix = day % 10 === 1 && day !== 11 ? 'st' : day % 10 === 2 && day !== 12 ? 'nd' : day % 10 === 3 && day !== 13 ? 'rd' : 'th';
  return `${month} (to the ${day}${suffix})`;
}
