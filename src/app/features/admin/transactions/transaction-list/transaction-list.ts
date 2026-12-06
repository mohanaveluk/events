import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSortModule, Sort } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { Router } from '@angular/router';
import { debounceTime, distinctUntilChanged } from 'rxjs';

import { TransactionsApi } from '../../../../core/api/payments.api';
import { Transaction, TRANSACTION_STATUS, TransactionQuery, TransactionStatus } from '../../../../core/api/payments.models';
import { DayjsDatePipe } from '../../../../shared/pipes/dayjs-date.pipe';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';

const SORT_FIELDS: Record<string, string> = {
  number: 'transactionNumber',
  date: 'transactionDate',
  event: 'eventDate',
  total: 'totalAmount',
  outstanding: 'outstandingAmount',
};

/** Share of the order paid so far, 0–100 (for the progress bar). Exported for tests. */
export function paidPercent(t: Pick<Transaction, 'totalAmount' | 'amountReceived'>): number {
  const total = Number(t.totalAmount);
  if (!(total > 0)) return 0;
  return Math.max(0, Math.min(100, Math.round((Number(t.amountReceived) / total) * 100)));
}

/** List filters -> API query. Exported for tests. */
export function transactionQueryOf(f: {
  page: number;
  pageSize: number;
  sort: Sort;
  search: string;
  status: TransactionStatus | '';
  dateFrom: string;
  dateTo: string;
}): TransactionQuery {
  const field = SORT_FIELDS[f.sort.active] ?? 'transactionDate';
  return {
    page: f.page,
    pageSize: f.pageSize,
    sort: f.sort.direction === 'asc' ? field : `-${field}`,
    search: f.search.trim() || undefined,
    status: f.status || undefined,
    dateFrom: f.dateFrom || undefined,
    dateTo: f.dateTo || undefined,
  };
}

/** Customer orders (ADMIN): what each is worth, what came in, what is still owed. */
@Component({
  selector: 'app-transaction-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatTableModule, MatPaginatorModule, MatSortModule, MatProgressBarModule, MoneyPipe, DayjsDatePipe],
  templateUrl: './transaction-list.html',
  styleUrls: ['../../back-office.scss', '../../invoices/invoices.scss', '../transactions.scss'],
})
export class TransactionListComponent {
  private readonly api = inject(TransactionsApi);
  private readonly router = inject(Router);

  protected readonly columns = ['number', 'customer', 'event', 'invoice', 'total', 'progress', 'outstanding', 'status'];
  protected readonly statusInfo = TRANSACTION_STATUS;
  protected statusOf = (s: TransactionStatus) => TRANSACTION_STATUS[s];
  protected readonly statuses = Object.entries(TRANSACTION_STATUS).map(([value, s]) => ({ value: value as TransactionStatus, label: s.label }));
  protected readonly paidPercent = paidPercent;

  protected readonly search = signal('');
  protected readonly status = signal<TransactionStatus | ''>('');
  protected readonly dateFrom = signal('');
  protected readonly dateTo = signal('');
  protected readonly pageIndex = signal(0);
  protected readonly pageSize = signal(25);
  protected readonly sort = signal<Sort>({ active: 'date', direction: 'desc' });

  private readonly debouncedSearch = toSignal(toObservable(this.search).pipe(debounceTime(300), distinctUntilChanged()), {
    initialValue: '',
  });

  protected readonly result = rxResource({
    params: () =>
      transactionQueryOf({
        page: this.pageIndex() + 1,
        pageSize: this.pageSize(),
        sort: this.sort(),
        search: this.debouncedSearch(),
        status: this.status(),
        dateFrom: this.dateFrom(),
        dateTo: this.dateTo(),
      }),
    stream: ({ params }) => this.api.list(params),
  });

  protected readonly rows = computed<Transaction[]>(() => this.result.value()?.items ?? []);
  protected readonly total = computed(() => this.result.value()?.total ?? 0);
  protected readonly filtered = computed(() => !!this.debouncedSearch().trim() || !!this.status() || !!this.dateFrom() || !!this.dateTo());

  setFilter(which: 'status' | 'from' | 'to', value: string): void {
    if (which === 'status') this.status.set(value as TransactionStatus | '');
    if (which === 'from') this.dateFrom.set(value);
    if (which === 'to') this.dateTo.set(value);
    this.pageIndex.set(0);
  }

  clearFilters(): void {
    this.search.set('');
    this.status.set('');
    this.dateFrom.set('');
    this.dateTo.set('');
    this.pageIndex.set(0);
  }

  onSearch(value: string): void {
    this.search.set(value);
    this.pageIndex.set(0);
  }

  onSort(sort: Sort): void {
    this.sort.set(sort.direction ? sort : { active: 'date', direction: 'desc' });
    this.pageIndex.set(0);
  }

  onPage(e: PageEvent): void {
    this.pageIndex.set(e.pageIndex);
    this.pageSize.set(e.pageSize);
  }

  open(t: Transaction): void {
    this.router.navigate(['/admin/transactions', t.id]);
  }
}
