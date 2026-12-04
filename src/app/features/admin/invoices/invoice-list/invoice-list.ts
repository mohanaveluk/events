import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSortModule, Sort } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { Router, RouterLink } from '@angular/router';
import { debounceTime, distinctUntilChanged } from 'rxjs';

import { InvoicesApi } from '../../../../core/api/invoices.api';
import {
  DISPLAY_STATUS,
  DisplayStatus,
  InvoiceQuery,
  InvoiceSummary,
  PaymentStatus,
} from '../../../../core/api/invoices.models';
import { DayjsDatePipe } from '../../../../shared/pipes/dayjs-date.pipe';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';

/** Status filter: document statuses plus "overdue" (issued, past due, with a balance). */
export type InvoiceStatusFilter = '' | 'DRAFT' | 'ISSUED' | 'OVERDUE' | 'CANCELLED' | 'VOID';

export const STATUS_FILTERS: { value: InvoiceStatusFilter; label: string }[] = [
  { value: '', label: 'All statuses' },
  { value: 'DRAFT', label: 'Drafts' },
  { value: 'ISSUED', label: 'Issued' },
  { value: 'OVERDUE', label: 'Overdue' },
  { value: 'CANCELLED', label: 'Cancelled' },
  { value: 'VOID', label: 'Void' },
];

export const PAYMENT_FILTERS: { value: PaymentStatus | ''; label: string }[] = [
  { value: '', label: 'Any payment' },
  { value: 'UNPAID', label: 'Unpaid' },
  { value: 'PARTIALLY_PAID', label: 'Partially paid' },
  { value: 'PAID', label: 'Paid' },
  { value: 'PARTIALLY_REFUNDED', label: 'Partly refunded' },
  { value: 'REFUNDED', label: 'Refunded' },
];

const SORT_FIELDS: Record<string, string> = {
  number: 'invoiceNumber',
  customer: 'billToName',
  issued: 'issueDate',
  due: 'dueDate',
  total: 'grandTotal',
  balance: 'balanceDue',
  created: 'createdAt',
};

/** List filters -> API query. Exported for tests. */
export function invoiceQueryOf(f: {
  page: number;
  pageSize: number;
  sort: Sort;
  search: string;
  status: InvoiceStatusFilter;
  paymentStatus: PaymentStatus | '';
  dateFrom: string;
  dateTo: string;
}): InvoiceQuery {
  const field = SORT_FIELDS[f.sort.active] ?? 'createdAt';
  return {
    page: f.page,
    pageSize: f.pageSize,
    sort: f.sort.direction === 'asc' ? field : `-${field}`,
    search: f.search.trim() || undefined,
    status: f.status === 'OVERDUE' ? 'ISSUED' : f.status || undefined,
    overdue: f.status === 'OVERDUE' ? true : undefined,
    paymentStatus: f.paymentStatus || undefined,
    dateFrom: f.dateFrom || undefined,
    dateTo: f.dateTo || undefined,
  };
}

@Component({
  selector: 'app-invoice-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatTableModule, MatPaginatorModule, MatSortModule, MatProgressBarModule, MoneyPipe, DayjsDatePipe],
  templateUrl: './invoice-list.html',
  styleUrls: ['../../back-office.scss', '../invoices.scss'],
})
export class InvoiceListComponent {
  private readonly api = inject(InvoicesApi);
  private readonly router = inject(Router);

  protected readonly columns = ['number', 'customer', 'event', 'issued', 'due', 'total', 'balance', 'status'];
  protected readonly statusFilters = STATUS_FILTERS;
  protected readonly paymentFilters = PAYMENT_FILTERS;

  protected readonly search = signal('');
  protected readonly status = signal<InvoiceStatusFilter>('');
  protected readonly paymentStatus = signal<PaymentStatus | ''>('');
  protected readonly dateFrom = signal('');
  protected readonly dateTo = signal('');
  protected readonly pageIndex = signal(0);
  protected readonly pageSize = signal(25);
  protected readonly sort = signal<Sort>({ active: 'created', direction: 'desc' });

  private readonly debouncedSearch = toSignal(
    toObservable(this.search).pipe(debounceTime(300), distinctUntilChanged()),
    { initialValue: '' },
  );

  protected readonly result = rxResource({
    params: () =>
      invoiceQueryOf({
        page: this.pageIndex() + 1,
        pageSize: this.pageSize(),
        sort: this.sort(),
        search: this.debouncedSearch(),
        status: this.status(),
        paymentStatus: this.paymentStatus(),
        dateFrom: this.dateFrom(),
        dateTo: this.dateTo(),
      }),
    stream: ({ params }) => this.api.list(params),
  });

  protected readonly rows = computed<InvoiceSummary[]>(() => this.result.value()?.items ?? []);
  protected readonly total = computed(() => this.result.value()?.total ?? 0);
  protected readonly filtered = computed(
    () =>
      !!this.debouncedSearch().trim() || !!this.status() || !!this.paymentStatus() || !!this.dateFrom() || !!this.dateTo(),
  );

  setFilter(which: 'status' | 'payment' | 'from' | 'to', value: string): void {
    if (which === 'status') this.status.set(value as InvoiceStatusFilter);
    if (which === 'payment') this.paymentStatus.set(value as PaymentStatus | '');
    if (which === 'from') this.dateFrom.set(value);
    if (which === 'to') this.dateTo.set(value);
    this.pageIndex.set(0);
  }

  clearFilters(): void {
    this.search.set('');
    this.status.set('');
    this.paymentStatus.set('');
    this.dateFrom.set('');
    this.dateTo.set('');
    this.pageIndex.set(0);
  }

  onSearch(value: string): void {
    this.search.set(value);
    this.pageIndex.set(0);
  }

  onSort(sort: Sort): void {
    this.sort.set(sort.direction ? sort : { active: 'created', direction: 'desc' });
    this.pageIndex.set(0);
  }

  onPage(e: PageEvent): void {
    this.pageIndex.set(e.pageIndex);
    this.pageSize.set(e.pageSize);
  }

  protected statusBadge(status: DisplayStatus) {
    return DISPLAY_STATUS[status];
  }

  open(i: InvoiceSummary): void {
    this.router.navigate(['/admin/invoices', i.id]);
  }
}
