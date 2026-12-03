import { LowerCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatMenuModule } from '@angular/material/menu';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSortModule, Sort } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { debounceTime, distinctUntilChanged, filter, switchMap } from 'rxjs';

import { AuthService } from '../../../../core/auth/auth.service';
import { ProductCategoriesApi, ProductsApi } from '../../../../core/api/master-data.api';
import { Product, PRODUCT_TYPES, ProductQuery, ProductType } from '../../../../core/api/master-data.models';
import { ConfirmService } from '../../../../shared/components/confirm-dialog/confirm-dialog';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';

type StatusFilter = 'active' | 'inactive' | 'all';

const SORT_FIELDS: Record<string, string> = {
  name: 'productName',
  code: 'productCode',
  type: 'productType',
  rate: 'defaultRate',
};

@Component({
  selector: 'app-product-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatTableModule, MatPaginatorModule, MatSortModule, MatProgressBarModule, MatMenuModule, MoneyPipe, LowerCasePipe],
  templateUrl: './product-list.html',
  styleUrls: ['../../back-office.scss', './product-list.scss'],
})
export class ProductListComponent {
  private readonly api = inject(ProductsApi);
  private readonly categoriesApi = inject(ProductCategoriesApi);
  private readonly router = inject(Router);
  private readonly confirm = inject(ConfirmService);
  private readonly toastr = inject(ToastrService);
  protected readonly auth = inject(AuthService);

  protected readonly types = PRODUCT_TYPES;
  protected readonly typeLabel: Record<string, string> = Object.fromEntries(PRODUCT_TYPES.map((t) => [t.value, t.label]));

  protected readonly columns = computed(() =>
    this.auth.isAdmin()
      ? ['name', 'code', 'category', 'type', 'rate', 'cost', 'tax', 'status', 'actions']
      : ['name', 'code', 'category', 'type', 'rate', 'tax', 'status'],
  );

  protected readonly search = signal('');
  protected readonly categoryId = signal('');
  protected readonly type = signal<ProductType | ''>('');
  protected readonly status = signal<StatusFilter>('active');
  protected readonly pageIndex = signal(0);
  protected readonly pageSize = signal(25);
  protected readonly sort = signal<Sort>({ active: 'name', direction: 'asc' });

  private readonly debouncedSearch = toSignal(
    toObservable(this.search).pipe(debounceTime(300), distinctUntilChanged()),
    { initialValue: '' },
  );

  protected readonly categories = rxResource({ stream: () => this.categoriesApi.list(true) });

  private readonly query = computed<ProductQuery>(() => {
    const s = this.sort();
    const field = SORT_FIELDS[s.active] ?? 'productName';
    const status = this.status();
    return {
      page: this.pageIndex() + 1,
      pageSize: this.pageSize(),
      sort: s.direction === 'desc' ? `-${field}` : field,
      search: this.debouncedSearch().trim() || undefined,
      categoryId: this.categoryId() || undefined,
      productType: this.type() || undefined,
      isActive: status === 'all' ? undefined : status === 'active',
    };
  });

  protected readonly result = rxResource({
    params: () => this.query(),
    stream: ({ params }) => this.api.list(params),
  });

  protected readonly rows = computed<Product[]>(() => this.result.value()?.items ?? []);
  protected readonly total = computed(() => this.result.value()?.total ?? 0);
  protected readonly filtered = computed(
    () => !!this.debouncedSearch().trim() || !!this.categoryId() || !!this.type() || this.status() !== 'active',
  );

  setFilter(which: 'category' | 'type' | 'status', value: string): void {
    if (which === 'category') this.categoryId.set(value);
    if (which === 'type') this.type.set(value as ProductType | '');
    if (which === 'status') this.status.set(value as StatusFilter);
    this.pageIndex.set(0);
  }

  onSearch(value: string): void {
    this.search.set(value);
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

  open(p: Product): void {
    this.router.navigate(['/admin/products', p.id, 'edit']);
  }

  toggleStatus(p: Product): void {
    const activate = !p.isActive;
    const request = activate
      ? this.api.setStatus(p.id, true)
      : this.confirm
          .ask({
            title: 'Deactivate product?',
            message: `“${p.productName}” won't be offered on new invoices. Existing invoices keep their copy of it.`,
            confirmText: 'Deactivate',
            danger: true,
          })
          .pipe(
            filter(Boolean),
            switchMap(() => this.api.setStatus(p.id, false)),
          );
    request.subscribe(() => {
      this.toastr.success(activate ? 'Product activated.' : 'Product deactivated.');
      this.result.reload();
    });
  }

  remove(p: Product): void {
    this.confirm
      .ask({
        title: 'Delete product?',
        message: `“${p.productName}” (${p.productCode}) will be removed from the catalogue. Its code stays reserved. Products already used on invoices can only be deactivated.`,
        confirmText: 'Delete',
        danger: true,
      })
      .pipe(
        filter(Boolean),
        switchMap(() => this.api.remove(p.id)),
      )
      .subscribe(() => {
        this.toastr.success('Product deleted.');
        this.result.reload();
      });
  }
}
