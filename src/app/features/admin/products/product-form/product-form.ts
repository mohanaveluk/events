import { ChangeDetectionStrategy, Component, computed, effect, inject, input, OnInit, signal } from '@angular/core';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { startWith } from 'rxjs';

import { describeHttpError } from '../../../../core/api/api.models';
import { applyServerErrors, blankToNull, focusFirstError } from '../../../../core/api/form-errors';
import { ProductCategoriesApi, ProductsApi, TaxCategoriesApi } from '../../../../core/api/master-data.api';
import {
  DEFAULT_TAX_CODE,
  Product,
  PRODUCT_TYPES,
  ProductInput,
  ProductType,
  STANDARD_UNITS,
} from '../../../../core/api/master-data.models';
import { AuthService } from '../../../../core/auth/auth.service';

/** Same rule as the API: non-negative, at most 10 integer digits and 2 decimals. */
export const MONEY_PATTERN = /^\d{1,10}(\.\d{1,2})?$/;
const CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{1,29}$/;
const URL_PATTERN = /^https?:\/\/\S+$/i;

@Component({
  selector: 'app-product-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './product-form.html',
  styleUrls: ['../../back-office.scss', './product-form.scss'],
})
export class ProductFormComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly api = inject(ProductsApi);
  private readonly categoriesApi = inject(ProductCategoriesApi);
  private readonly taxApi = inject(TaxCategoriesApi);
  private readonly router = inject(Router);
  private readonly toastr = inject(ToastrService);
  protected readonly auth = inject(AuthService);

  readonly id = input<string>();

  protected readonly types = PRODUCT_TYPES;
  protected readonly units = STANDARD_UNITS;
  protected readonly isEdit = computed(() => !!this.id());
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly product = signal<Product | null>(null);

  // Inactive entries are listed only when the product already uses them.
  private readonly allCategories = rxResource({ stream: () => this.categoriesApi.list(true) });
  private readonly allTaxCategories = rxResource({ stream: () => this.taxApi.list(true) });
  protected readonly categories = computed(() =>
    (this.allCategories.value() ?? []).filter((c) => c.isActive || c.id === this.product()?.categoryId),
  );
  protected readonly taxCategories = computed(() =>
    (this.allTaxCategories.value() ?? []).filter((t) => t.isActive || t.id === this.product()?.taxCategoryId),
  );

  protected readonly form = this.fb.nonNullable.group({
    productCode: ['', Validators.pattern(CODE_PATTERN)],
    productName: ['', [Validators.required, Validators.maxLength(150)]],
    description: ['', Validators.maxLength(5000)],
    productType: this.fb.nonNullable.control<ProductType>('RENTAL', Validators.required),
    categoryId: ['', Validators.required],
    unitOfMeasure: ['Each', [Validators.required, Validators.maxLength(30)]],
    defaultRate: ['', [Validators.required, Validators.pattern(MONEY_PATTERN)]],
    costPrice: ['', Validators.pattern(MONEY_PATTERN)],
    taxCategoryId: ['', Validators.required],
    isTaxable: [true],
    imageUrl: ['', [Validators.pattern(URL_PATTERN), Validators.maxLength(500)]],
  });

  protected readonly type = toSignal(
    this.form.controls.productType.valueChanges.pipe(startWith(this.form.controls.productType.value)),
    { requireSync: true },
  );
  protected readonly typeHint = computed(() => PRODUCT_TYPES.find((t) => t.value === this.type())?.hint ?? '');
  protected readonly imageUrl = toSignal(
    this.form.controls.imageUrl.valueChanges.pipe(startWith(this.form.controls.imageUrl.value)),
    { requireSync: true },
  );

  /** Until the user picks a tax category, it follows the product type. */
  private taxChosenByUser = false;

  /** New product: pre-select the suggested tax category once the list arrives. */
  private readonly initialTax = effect(() => {
    if (this.allTaxCategories.value() && !this.id() && !this.form.controls.taxCategoryId.value) {
      this.suggestTaxCategory(this.form.controls.productType.value);
    }
  });

  ngOnInit(): void {
    this.form.controls.productType.valueChanges.subscribe((t) => this.suggestTaxCategory(t));
    this.form.controls.taxCategoryId.valueChanges.subscribe(() => {
      if (this.form.controls.taxCategoryId.dirty) this.taxChosenByUser = true;
    });

    const id = this.id();
    if (!id) return;

    this.taxChosenByUser = true;
    this.loading.set(true);
    this.api.get(id).subscribe({
      next: (p) => {
        this.product.set(p);
        this.form.reset({
          productCode: p.productCode,
          productName: p.productName,
          description: p.description ?? '',
          productType: p.productType,
          categoryId: p.categoryId,
          unitOfMeasure: p.unitOfMeasure,
          defaultRate: p.defaultRate,
          costPrice: p.costPrice ?? '',
          taxCategoryId: p.taxCategoryId,
          isTaxable: p.isTaxable,
          imageUrl: p.imageUrl ?? '',
        });
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(describeHttpError(err).message);
      },
    });
  }

  private suggestTaxCategory(type: ProductType): void {
    if (this.taxChosenByUser) return;
    const match = (this.allTaxCategories.value() ?? []).find((t) => t.isActive && t.code === DEFAULT_TAX_CODE[type]);
    if (match) this.form.controls.taxCategoryId.setValue(match.id, { emitEvent: false });
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error.set('Please correct the highlighted fields.');
      focusFirstError();
      return;
    }
    const v = this.form.getRawValue();
    const body: ProductInput = {
      productName: v.productName.trim(),
      description: blankToNull(v.description),
      productType: v.productType,
      categoryId: v.categoryId,
      unitOfMeasure: v.unitOfMeasure.trim(),
      defaultRate: v.defaultRate.trim(),
      taxCategoryId: v.taxCategoryId,
      isTaxable: v.isTaxable,
      imageUrl: blankToNull(v.imageUrl),
    };
    const code = v.productCode.trim().toUpperCase();
    if (code) body.productCode = code;
    // Only administrators may send cost price; the API refuses it from anyone else.
    if (this.auth.isAdmin()) body.costPrice = blankToNull(v.costPrice);

    this.saving.set(true);
    this.error.set(null);
    const id = this.id();
    (id ? this.api.update(id, body) : this.api.create(body)).subscribe({
      next: (p) => {
        this.saving.set(false);
        this.form.markAsPristine();
        this.toastr.success(id ? 'Product updated.' : `${p.productName} added as ${p.productCode}.`);
        this.router.navigate(['/admin/products']);
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(applyServerErrors(this.form, err));
        focusFirstError();
      },
    });
  }
}
