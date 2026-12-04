import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSortModule, Sort } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { Router, RouterLink } from '@angular/router';
import { debounceTime, distinctUntilChanged } from 'rxjs';

import { PaymentsApi } from '../../../../core/api/payments.api';
import {
  METHOD_LABEL,
  Payment,
  PAYMENT_METHODS,
  PAYMENT_STATUS,
  PaymentMethod,
  PaymentQuery,
  PaymentRecordStatus,
} from '../../../../core/api/payments.models';
import { DayjsDatePipe } from '../../../../shared/pipes/dayjs-date.pipe';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { PaymentActions } from '../payment-actions';

const SORT_FIELDS: Record<string, string> = { number: 'paymentNumber', date: 'paymentDate', amount: 'amount' };

/** List filters -> API query. Exported for tests. */
export function paymentQueryOf(f: {
  page: number;
  pageSize: number;
  sort: Sort;
  search: string;
  status: PaymentRecordStatus | '';
  method: PaymentMethod | '';
  dateFrom: string;
  dateTo: string;
}): PaymentQuery {
  const field = SORT_FIELDS[f.sort.active] ?? 'paymentDate';
  return {
    page: f.page,
    pageSize: f.pageSize,
    sort: f.sort.direction === 'asc' ? field : `-${field}`,
    search: f.search.trim() || undefined,
    status: f.status || undefined,
    method: f.method || undefined,
    dateFrom: f.dateFrom || undefined,
    dateTo: f.dateTo || undefined,
  };
}

/** Every payment across invoices (ADMIN), with receipts. Changes are made from the invoice. */
@Component({
  selector: 'app-payment-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatTableModule, MatPaginatorModule, MatSortModule, MatProgressBarModule, MoneyPipe, DayjsDatePipe],
  templateUrl: './payment-list.html',
  styleUrls: ['../../back-office.scss', '../../invoices/invoices.scss'],
})
export class PaymentListComponent {
  private readonly api = inject(PaymentsApi);
  private readonly router = inject(Router);
  private readonly actions = inject(PaymentActions);

  protected readonly columns = ['number', 'date', 'customer', 'invoice', 'method', 'status', 'amount', 'receipt'];
  protected readonly methods = PAYMENT_METHODS;
  protected readonly methodLabel = METHOD_LABEL;
  protected readonly statusInfo = PAYMENT_STATUS;
  protected methodOf = (m: PaymentMethod) => METHOD_LABEL[m];
  protected statusOf = (s: PaymentRecordStatus) => PAYMENT_STATUS[s];
  protected readonly statuses = Object.entries(PAYMENT_STATUS).map(([value, s]) => ({ value: value as PaymentRecordStatus, label: s.label }));

  protected readonly search = signal('');
  protected readonly status = signal<PaymentRecordStatus | ''>('');
  protected readonly method = signal<PaymentMethod | ''>('');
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
      paymentQueryOf({
        page: this.pageIndex() + 1,
        pageSize: this.pageSize(),
        sort: this.sort(),
        search: this.debouncedSearch(),
        status: this.status(),
        method: this.method(),
        dateFrom: this.dateFrom(),
        dateTo: this.dateTo(),
      }),
    stream: ({ params }) => this.api.list(params),
  });

  protected readonly rows = computed<Payment[]>(() => this.result.value()?.items ?? []);
  protected readonly total = computed(() => this.result.value()?.total ?? 0);
  protected readonly filtered = computed(
    () => !!this.debouncedSearch().trim() || !!this.status() || !!this.method() || !!this.dateFrom() || !!this.dateTo(),
  );

  setFilter(which: 'status' | 'method' | 'from' | 'to', value: string): void {
    if (which === 'status') this.status.set(value as PaymentRecordStatus | '');
    if (which === 'method') this.method.set(value as PaymentMethod | '');
    if (which === 'from') this.dateFrom.set(value);
    if (which === 'to') this.dateTo.set(value);
    this.pageIndex.set(0);
  }

  clearFilters(): void {
    this.search.set('');
    this.status.set('');
    this.method.set('');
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

  receipt(p: Payment, e: Event): void {
    e.stopPropagation();
    this.actions.receipt(p);
  }

  open(p: Payment): void {
    this.router.navigate(['/admin/invoices', p.invoiceId]);
  }
}
