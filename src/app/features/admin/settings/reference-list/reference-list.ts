import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatTableModule } from '@angular/material/table';
import { RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { filter, Observable, switchMap } from 'rxjs';

import { applyServerErrors, blankToNull } from '../../../../core/api/form-errors';
import { ProductCategoriesApi, TaxCategoriesApi } from '../../../../core/api/master-data.api';
import { ProductCategory, TaxCategory } from '../../../../core/api/master-data.models';
import { ConfirmService } from '../../../../shared/components/confirm-dialog/confirm-dialog';

export type ReferenceKind = 'product-categories' | 'tax-categories';

type Row = (ProductCategory | TaxCategory) & { code?: string; productCount?: number };

interface KindConfig {
  title: string;
  intro: string;
  singular: string;
  hasCode: boolean;
}

const CONFIG: Record<ReferenceKind, KindConfig> = {
  'product-categories': {
    title: 'Product categories',
    intro: 'Groups for browsing products and for sales reports.',
    singular: 'category',
    hasCode: false,
  },
  'tax-categories': {
    title: 'Tax categories',
    intro:
      'How items are treated for sales tax. Each product has one; tax rates are linked to categories, so rentals, labor and delivery can be taxed differently.',
    singular: 'tax category',
    hasCode: true,
  },
};

/** ADMIN screen for the two small reference lists. Which one comes from route data. */
@Component({
  selector: 'app-reference-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatTableModule, RouterLink],
  templateUrl: './reference-list.html',
  styleUrls: ['../../back-office.scss', './reference-list.scss'],
})
export class ReferenceListComponent {
  private readonly fb = inject(FormBuilder);
  private readonly productCategories = inject(ProductCategoriesApi);
  private readonly taxCategories = inject(TaxCategoriesApi);
  private readonly confirm = inject(ConfirmService);
  private readonly toastr = inject(ToastrService);

  /** From route data. */
  readonly kind = input.required<ReferenceKind>();

  protected readonly config = computed(() => CONFIG[this.kind()]);
  protected readonly columns = computed(() => [
    ...(this.config().hasCode ? ['code'] : []),
    'name',
    ...(this.kind() === 'product-categories' ? ['products'] : []),
    'order',
    'status',
    'actions',
  ]);

  protected readonly rows = rxResource<Row[], ReferenceKind>({
    params: () => this.kind(),
    stream: ({ params }) =>
      (params === 'tax-categories' ? this.taxCategories.list(true) : this.productCategories.list(true)) as Observable<Row[]>,
  });

  /** null = editor closed; 'new' = adding; otherwise the row being edited. */
  protected readonly editing = signal<Row | 'new' | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = this.fb.nonNullable.group({
    code: ['', [Validators.pattern(/^[A-Za-z][A-Za-z0-9_]{1,29}$/)]],
    name: ['', [Validators.required, Validators.maxLength(100)]],
    description: ['', Validators.maxLength(255)],
    sortOrder: [0, [Validators.min(-1000), Validators.max(1000)]],
  });

  startAdd(): void {
    const next = Math.max(0, ...(this.rows.value() ?? []).map((r) => r.sortOrder)) + 10;
    this.form.reset({ code: '', name: '', description: '', sortOrder: next });
    this.form.controls.code.enable();
    this.form.controls.code.setValidators(
      this.config().hasCode ? [Validators.required, Validators.pattern(/^[A-Za-z][A-Za-z0-9_]{1,29}$/)] : [],
    );
    this.form.controls.code.updateValueAndValidity();
    this.error.set(null);
    this.editing.set('new');
  }

  startEdit(row: Row): void {
    this.form.reset({
      code: row.code ?? '',
      name: row.name,
      description: row.description ?? '',
      sortOrder: row.sortOrder,
    });
    // Codes are copied onto invoices, so they never change.
    this.form.controls.code.disable();
    this.error.set(null);
    this.editing.set(row);
  }

  cancel(): void {
    this.editing.set(null);
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const body = { name: v.name.trim(), description: blankToNull(v.description), sortOrder: Number(v.sortOrder) || 0 };
    const target = this.editing();
    const isTax = this.kind() === 'tax-categories';

    let request: Observable<unknown>;
    if (target === 'new') {
      request = isTax
        ? this.taxCategories.create({ ...body, code: v.code.trim().toUpperCase() })
        : this.productCategories.create(body);
    } else if (target) {
      request = isTax ? this.taxCategories.update(target.id, body) : this.productCategories.update(target.id, body);
    } else {
      return;
    }

    this.saving.set(true);
    this.error.set(null);
    request.subscribe({
      next: () => {
        this.saving.set(false);
        this.editing.set(null);
        this.toastr.success(target === 'new' ? `${this.capital()} added.` : `${this.capital()} updated.`);
        this.rows.reload();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(applyServerErrors(this.form, err));
      },
    });
  }

  toggleStatus(row: Row): void {
    const api = this.kind() === 'tax-categories' ? this.taxCategories : this.productCategories;
    const activate = !row.isActive;
    const run = () => api.setStatus(row.id, activate);
    const request = activate
      ? run()
      : this.confirm
          .ask({
            title: `Deactivate ${this.config().singular}?`,
            message: `“${row.name}” won't be offered for new products. Products that already use it keep it.`,
            confirmText: 'Deactivate',
            danger: true,
          })
          .pipe(filter(Boolean), switchMap(run));
    request.subscribe(() => {
      this.toastr.success(`${this.capital()} ${activate ? 'activated' : 'deactivated'}.`);
      this.rows.reload();
    });
  }

  remove(row: Row): void {
    const api = this.kind() === 'tax-categories' ? this.taxCategories : this.productCategories;
    this.confirm
      .ask({
        title: `Delete ${this.config().singular}?`,
        message: `“${row.name}” will be permanently removed. This is only possible while no product uses it; otherwise deactivate it.`,
        confirmText: 'Delete',
        danger: true,
      })
      .pipe(
        filter(Boolean),
        switchMap(() => api.remove(row.id)),
      )
      .subscribe(() => {
        this.toastr.success(`${this.capital()} deleted.`);
        this.rows.reload();
      });
  }

  protected isEditingRow(row: Row): boolean {
    const e = this.editing();
    return e !== null && e !== 'new' && e.id === row.id;
  }

  private capital(): string {
    const s = this.config().singular;
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
}
