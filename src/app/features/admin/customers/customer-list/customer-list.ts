import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSortModule, Sort } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { Router, RouterLink } from '@angular/router';
import { debounceTime, distinctUntilChanged } from 'rxjs';

import { CustomersApi } from '../../../../core/api/master-data.api';
import { Customer, CustomerQuery, CustomerType } from '../../../../core/api/master-data.models';

type StatusFilter = 'active' | 'inactive' | 'all';

const SORT_FIELDS: Record<string, string> = {
  name: 'displayName',
  code: 'customerCode',
  city: 'city',
  created: 'createdAt',
};

@Component({
  selector: 'app-customer-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatTableModule, MatPaginatorModule, MatSortModule, MatProgressBarModule],
  templateUrl: './customer-list.html',
  styleUrls: ['../../back-office.scss'],
})
export class CustomerListComponent {
  private readonly api = inject(CustomersApi);
  private readonly router = inject(Router);

  protected readonly columns = ['name', 'code', 'contact', 'city', 'status'];

  protected readonly search = signal('');
  protected readonly type = signal<CustomerType | ''>('');
  protected readonly status = signal<StatusFilter>('active');
  protected readonly pageIndex = signal(0);
  protected readonly pageSize = signal(25);
  protected readonly sort = signal<Sort>({ active: 'name', direction: 'asc' });

  private readonly debouncedSearch = toSignal(
    toObservable(this.search).pipe(debounceTime(300), distinctUntilChanged()),
    { initialValue: '' },
  );

  private readonly query = computed<CustomerQuery & { customerType?: CustomerType }>(() => {
    const s = this.sort();
    const field = SORT_FIELDS[s.active] ?? 'displayName';
    const status = this.status();
    return {
      page: this.pageIndex() + 1,
      pageSize: this.pageSize(),
      sort: s.direction === 'desc' ? `-${field}` : field,
      search: this.debouncedSearch().trim() || undefined,
      customerType: this.type() || undefined,
      isActive: status === 'all' ? undefined : status === 'active',
    };
  });

  protected readonly result = rxResource({
    params: () => this.query(),
    stream: ({ params }) => this.api.list(params),
  });

  protected readonly rows = computed<Customer[]>(() => this.result.value()?.items ?? []);
  protected readonly total = computed(() => this.result.value()?.total ?? 0);
  protected readonly filtered = computed(() => !!this.debouncedSearch().trim() || !!this.type() || this.status() !== 'active');

  onSearch(value: string): void {
    this.search.set(value);
    this.pageIndex.set(0);
  }

  onType(value: string): void {
    this.type.set(value as CustomerType | '');
    this.pageIndex.set(0);
  }

  onStatus(value: string): void {
    this.status.set(value as StatusFilter);
    this.pageIndex.set(0);
  }

  onSort(sort: Sort): void {
    this.sort.set(sort.direction ? sort : { active: 'name', direction: 'asc' });
    this.pageIndex.set(0);
  }

  onPage(e: PageEvent): void {
    this.pageIndex.set(e.pageIndex);
    this.pageSize.set(e.pageSize);
  }

  open(c: Customer): void {
    this.router.navigate(['/admin/customers', c.id]);
  }
}
