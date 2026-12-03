import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';

import { applyServerErrors, focusFirstError } from '../../../../core/api/form-errors';
import { ProductCategoriesApi, ProductsApi, TaxCategoriesApi } from '../../../../core/api/master-data.api';
import {
  DEFAULT_TAX_CODE,
  Product,
  PRODUCT_TYPES,
  ProductType,
  STANDARD_UNITS,
} from '../../../../core/api/master-data.models';
import { MONEY_PATTERN } from './invoice-form.model';

export interface QuickAddProductData {
  name: string;
}

/**
 * Adds a product to the catalogue without leaving the invoice. Returns the new product,
 * which the editor puts on the line.
 */
@Component({
  selector: 'app-quick-add-product',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatDialogModule],
  styleUrls: ['../../back-office.scss'],
  template: `
    <form class="quick" [formGroup]="form" (ngSubmit)="save()" novalidate>
      <h2 mat-dialog-title>New product</h2>
      <p class="muted">Added to your catalogue and to this line. You can fill in the rest later.</p>
      @if (error(); as message) {
        <div class="alert alert--error" role="alert">
          <span class="material-icons" aria-hidden="true">error_outline</span>{{ message }}
        </div>
      }
      <div class="form-grid">
        <div class="field span-2">
          <label for="qa-name">Name <span class="req">*</span></label>
          <input id="qa-name" formControlName="productName" cdkFocusInitial />
          @if (form.controls.productName.touched && form.controls.productName.invalid) {
            <small class="err">{{ form.controls.productName.errors?.['server'] ?? 'Name is required.' }}</small>
          }
        </div>
        <div class="field">
          <label for="qa-type">Type <span class="req">*</span></label>
          <select id="qa-type" formControlName="productType" (change)="suggestTax()">
            @for (t of types; track t.value) {
              <option [value]="t.value">{{ t.label }}</option>
            }
          </select>
        </div>
        <div class="field">
          <label for="qa-category">Category <span class="req">*</span></label>
          <select id="qa-category" formControlName="categoryId">
            <option value="" disabled>Choose…</option>
            @for (c of categories.value() ?? []; track c.id) {
              <option [value]="c.id">{{ c.name }}</option>
            }
          </select>
          @if (form.controls.categoryId.touched && form.controls.categoryId.invalid) {
            <small class="err">{{ form.controls.categoryId.errors?.['server'] ?? 'Choose a category.' }}</small>
          }
        </div>
        <div class="field">
          <label for="qa-rate">Rate <span class="req">*</span></label>
          <div class="input-prefix">
            <span aria-hidden="true">$</span>
            <input id="qa-rate" formControlName="defaultRate" inputmode="decimal" placeholder="0.00" />
          </div>
          @if (form.controls.defaultRate.touched && form.controls.defaultRate.invalid) {
            <small class="err">{{ form.controls.defaultRate.errors?.['server'] ?? 'Enter an amount like 4.50.' }}</small>
          }
        </div>
        <div class="field">
          <label for="qa-unit">Unit <span class="req">*</span></label>
          <input id="qa-unit" formControlName="unitOfMeasure" list="qa-units" />
          <datalist id="qa-units">
            @for (u of units; track u) {
              <option [value]="u"></option>
            }
          </datalist>
        </div>
        <div class="field span-2">
          <label for="qa-tax">Tax category <span class="req">*</span></label>
          <select id="qa-tax" formControlName="taxCategoryId">
            <option value="" disabled>Choose…</option>
            @for (t of activeTaxCategories(); track t.id) {
              <option [value]="t.id">{{ t.name }}</option>
            }
          </select>
          @if (form.controls.taxCategoryId.touched && form.controls.taxCategoryId.invalid) {
            <small class="err">{{ form.controls.taxCategoryId.errors?.['server'] ?? 'Choose a tax category.' }}</small>
          }
        </div>
      </div>
      <div class="quick__actions">
        <button type="button" class="btn-ghost" (click)="ref.close()">Cancel</button>
        <button type="submit" class="btn-gold" [disabled]="saving()">{{ saving() ? 'Adding…' : 'Add product' }}</button>
      </div>
    </form>
  `,
  styles: `
    .quick { padding: 24px; width: min(520px, 92vw); }
    h2 { margin: 0 0 4px; padding: 0; font-size: 1.2rem; }
    .muted { margin: 0 0 16px; font-size: 0.88rem; }
    .quick__actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 20px; }
  `,
})
export class QuickAddProductComponent {
  private readonly fb = inject(FormBuilder);
  private readonly products = inject(ProductsApi);
  private readonly categoriesApi = inject(ProductCategoriesApi);
  private readonly taxApi = inject(TaxCategoriesApi);
  protected readonly ref = inject(MatDialogRef<QuickAddProductComponent, Product>);
  private readonly data = inject<QuickAddProductData>(MAT_DIALOG_DATA);

  protected readonly types = PRODUCT_TYPES;
  protected readonly units = STANDARD_UNITS;
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly categories = rxResource({ stream: () => this.categoriesApi.list() });
  private readonly taxCategories = rxResource({ stream: () => this.taxApi.list() });
  protected readonly activeTaxCategories = computed(() => (this.taxCategories.value() ?? []).filter((t) => t.isActive));

  protected readonly form = this.fb.nonNullable.group({
    productName: [this.data.name.trim(), [Validators.required, Validators.maxLength(150)]],
    productType: this.fb.nonNullable.control<ProductType>('RENTAL'),
    categoryId: ['', Validators.required],
    defaultRate: ['', [Validators.required, Validators.pattern(MONEY_PATTERN)]],
    unitOfMeasure: ['Each', [Validators.required, Validators.maxLength(30)]],
    taxCategoryId: ['', Validators.required],
  });

  private taxPicked = false;

  constructor() {
    this.form.controls.taxCategoryId.valueChanges.subscribe(() => {
      if (this.form.controls.taxCategoryId.dirty) this.taxPicked = true;
    });
  }

  /** Suggests a tax category from the type once the list arrives. */
  private readonly initialTax = effect(() => {
    if (this.activeTaxCategories().length && !this.form.controls.taxCategoryId.value) this.suggestTax();
  });

  /** Tax category follows the type until the user picks one. */
  suggestTax(): void {
    if (this.taxPicked) return;
    const code = DEFAULT_TAX_CODE[this.form.controls.productType.value];
    const match = this.activeTaxCategories().find((t) => t.code === code);
    if (match) this.form.controls.taxCategoryId.setValue(match.id, { emitEvent: false });
  }

  save(): void {
    if (!this.form.controls.taxCategoryId.value) this.suggestTax();
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      focusFirstError();
      return;
    }
    const v = this.form.getRawValue();
    this.saving.set(true);
    this.error.set(null);
    this.products
      .create({
        productName: v.productName.trim(),
        productType: v.productType,
        categoryId: v.categoryId,
        defaultRate: v.defaultRate.trim(),
        unitOfMeasure: v.unitOfMeasure.trim(),
        taxCategoryId: v.taxCategoryId,
      })
      .subscribe({
        next: (p) => this.ref.close(p),
        error: (err) => {
          this.saving.set(false);
          this.error.set(applyServerErrors(this.form, err));
        },
      });
  }
}
