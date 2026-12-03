import { AbstractControl, FormArray, FormControl, FormGroup, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';

import { blankToNull } from '../../../../core/api/form-errors';
import {
  CalculateInvoiceInput,
  DiscountType,
  InvoiceDetail,
  InvoiceItem,
  InvoiceItemInput,
  SaveInvoiceInput,
} from '../../../../core/api/invoices.models';
import { Product, ProductType } from '../../../../core/api/master-data.models';
import { trimZeros } from '../../../../shared/pipes/trim-zeros.pipe';

/** Same rules as the API. */
export const MONEY_PATTERN = /^\d{1,10}(\.\d{1,2})?$/;
export const QUANTITY_PATTERN = /^\d{1,9}(\.\d{1,3})?$/;
export const MAX_LINES = 200;

/** Quantity: up to 3 decimals and greater than zero. */
export const quantityValidator: ValidatorFn = (c: AbstractControl): ValidationErrors | null => {
  const v = String(c.value ?? '').trim();
  if (!v) return null;
  if (!QUANTITY_PATTERN.test(v)) return { quantity: true };
  return Number(v) > 0 ? null : { quantity: true };
};

/** A discount type other than NONE needs a value; a percentage is at most 100. */
export const discountValidator: ValidatorFn = (g: AbstractControl): ValidationErrors | null => {
  const type = g.get('discountType')?.value as DiscountType;
  const value = String(g.get('discountValue')?.value ?? '').trim();
  if (type === 'NONE') return null;
  if (!value) return { discountRequired: true };
  if (!MONEY_PATTERN.test(value)) return { discountFormat: true };
  if (type === 'PERCENT' && Number(value) > 100) return { discountPercent: true };
  return null;
};

export type LineForm = FormGroup<{
  productId: FormControl<string | null>;
  /** Shown only; the API copies the code from the product. */
  productCode: FormControl<string | null>;
  itemName: FormControl<string>;
  description: FormControl<string>;
  productType: FormControl<ProductType>;
  unitOfMeasure: FormControl<string>;
  quantity: FormControl<string>;
  unitPrice: FormControl<string>;
  discountType: FormControl<DiscountType>;
  discountValue: FormControl<string>;
  taxCategoryId: FormControl<string>;
  isTaxable: FormControl<boolean>;
  itemNotes: FormControl<string>;
}>;

export type LineValue = ReturnType<LineForm['getRawValue']>;

export function lineForm(v: Partial<LineValue> = {}): LineForm {
  const c = <T>(value: T, validators: ValidatorFn[] = []) => new FormControl<T>(value, { nonNullable: true, validators });
  return new FormGroup(
    {
      productId: new FormControl<string | null>(v.productId ?? null),
      productCode: new FormControl<string | null>(v.productCode ?? null),
      itemName: c(v.itemName ?? '', [Validators.required, Validators.maxLength(150)]),
      description: c(v.description ?? '', [Validators.maxLength(2000)]),
      productType: c<ProductType>(v.productType ?? 'RENTAL', [Validators.required]),
      unitOfMeasure: c(v.unitOfMeasure ?? 'Each', [Validators.required, Validators.maxLength(30)]),
      quantity: c(v.quantity ?? '1', [Validators.required, quantityValidator]),
      unitPrice: c(v.unitPrice ?? '', [Validators.required, Validators.pattern(MONEY_PATTERN)]),
      discountType: c<DiscountType>(v.discountType ?? 'NONE'),
      discountValue: c(v.discountValue ?? ''),
      taxCategoryId: c(v.taxCategoryId ?? '', [Validators.required]),
      isTaxable: c(v.isTaxable ?? true),
      itemNotes: c(v.itemNotes ?? '', [Validators.maxLength(500)]),
    },
    { validators: discountValidator },
  );
}

/** Line values taken from a catalogue product (rate, unit and tax category are defaults). */
export function lineFromProduct(p: Product, quantity = '1'): Partial<LineValue> {
  return {
    productId: p.id,
    productCode: p.productCode,
    itemName: p.productName,
    description: p.description ?? '',
    productType: p.productType,
    unitOfMeasure: p.unitOfMeasure,
    quantity,
    unitPrice: p.defaultRate,
    discountType: 'NONE',
    discountValue: '',
    taxCategoryId: p.taxCategoryId,
    isTaxable: p.isTaxable,
  };
}

/** A stored invoice line back into editable values. */
export function lineFromItem(it: InvoiceItem): Partial<LineValue> {
  return {
    productId: it.productId,
    productCode: it.productCode,
    itemName: it.itemName,
    description: it.description ?? '',
    productType: it.productType,
    unitOfMeasure: it.unitOfMeasure,
    quantity: trimZeros(it.quantity),
    unitPrice: it.unitPrice,
    discountType: it.discountType,
    discountValue: it.discountValue ?? '',
    taxCategoryId: it.taxCategoryId,
    isTaxable: it.isTaxable,
    itemNotes: it.itemNotes ?? '',
  };
}

/**
 * Every field is sent explicitly, so what the user sees is what gets priced; the API
 * only fills product defaults for fields that are missing.
 */
export function lineInput(v: LineValue): InvoiceItemInput {
  const discounted = v.discountType !== 'NONE';
  return {
    productId: v.productId,
    itemName: v.itemName.trim(),
    description: blankToNull(v.description),
    productType: v.productType,
    unitOfMeasure: v.unitOfMeasure.trim(),
    quantity: v.quantity.trim(),
    unitPrice: v.unitPrice.trim(),
    discountType: v.discountType,
    discountValue: discounted ? v.discountValue.trim() : null,
    taxCategoryId: v.taxCategoryId,
    isTaxable: v.isTaxable,
    itemNotes: blankToNull(v.itemNotes),
  };
}

export function invoiceForm() {
  const c = <T>(value: T, validators: ValidatorFn[] = []) => new FormControl<T>(value, { nonNullable: true, validators });
  return new FormGroup(
    {
      customerId: c('', [Validators.required]),
      issueDate: c(''),
      paymentTermsDays: c<number | null>(30, [Validators.required, Validators.min(0), Validators.max(365)]),
      dueDate: c(''),
      referenceNumber: c('', [Validators.maxLength(50)]),
      eventName: c('', [Validators.maxLength(150)]),
      eventDate: c(''),
      eventLocation: c('', [Validators.maxLength(255)]),
      deliveryDate: c(''),
      deliveryAddress: c('', [Validators.maxLength(255)]),
      pickupDate: c(''),
      discountType: c<DiscountType>('NONE'),
      discountValue: c(''),
      notes: c('', [Validators.maxLength(5000)]),
      internalNotes: c('', [Validators.maxLength(5000)]),
      termsAndConditions: c('', [Validators.maxLength(10000)]),
      items: new FormArray<LineForm>([]),
    },
    { validators: discountValidator },
  );
}

export type InvoiceForm = ReturnType<typeof invoiceForm>;
export type InvoiceFormValue = ReturnType<InvoiceForm['getRawValue']>;

/** Header and lines of a loaded draft, ready for `form.reset`. */
export function formValueOf(i: InvoiceDetail): Omit<InvoiceFormValue, 'items'> {
  return {
    customerId: i.customerId,
    issueDate: i.issueDate ?? '',
    paymentTermsDays: i.paymentTermsDays,
    dueDate: i.dueDate ?? '',
    referenceNumber: i.referenceNumber ?? '',
    eventName: i.eventName ?? '',
    eventDate: i.eventDate ?? '',
    eventLocation: i.eventLocation ?? '',
    deliveryDate: i.deliveryDate ?? '',
    deliveryAddress: i.deliveryAddress ?? '',
    pickupDate: i.pickupDate ?? '',
    discountType: i.discountType,
    discountValue: i.discountValue ?? '',
    notes: i.notes ?? '',
    internalNotes: i.internalNotes ?? '',
    termsAndConditions: i.termsAndConditions ?? '',
  };
}

export function saveInput(v: InvoiceFormValue): SaveInvoiceInput {
  const discounted = v.discountType !== 'NONE';
  return {
    customerId: v.customerId,
    issueDate: blankToNull(v.issueDate),
    paymentTermsDays: v.paymentTermsDays ?? 0,
    dueDate: blankToNull(v.dueDate),
    referenceNumber: blankToNull(v.referenceNumber),
    eventName: blankToNull(v.eventName),
    eventDate: blankToNull(v.eventDate),
    eventLocation: blankToNull(v.eventLocation),
    deliveryDate: blankToNull(v.deliveryDate),
    deliveryAddress: blankToNull(v.deliveryAddress),
    pickupDate: blankToNull(v.pickupDate),
    discountType: v.discountType,
    discountValue: discounted ? v.discountValue.trim() : null,
    notes: blankToNull(v.notes),
    internalNotes: blankToNull(v.internalNotes),
    termsAndConditions: blankToNull(v.termsAndConditions),
    items: v.items.map(lineInput),
  };
}

/**
 * What the live preview sends, or null while something it needs is invalid (the
 * preview then keeps the last good totals, marked out of date).
 */
export function calculationInput(form: InvoiceForm, invoiceId: string | null): CalculateInvoiceInput | null {
  const c = form.controls;
  if (c.items.invalid || form.hasError('discountRequired') || form.hasError('discountFormat') || form.hasError('discountPercent')) {
    return null;
  }
  if (c.issueDate.value && !/^\d{4}-\d{2}-\d{2}$/.test(c.issueDate.value)) return null;
  const v = form.getRawValue();
  const discounted = v.discountType !== 'NONE';
  return {
    customerId: v.customerId || null,
    invoiceId,
    issueDate: blankToNull(v.issueDate),
    discountType: v.discountType,
    discountValue: discounted ? v.discountValue.trim() : null,
    items: v.items.map(lineInput),
  };
}

/** Messages for a discount group's errors. */
export function discountMessage(errors: ValidationErrors | null): string | null {
  if (!errors) return null;
  if (errors['discountRequired']) return 'Enter the discount.';
  if (errors['discountFormat']) return 'Use a number with at most 2 decimals.';
  if (errors['discountPercent']) return 'A percentage is at most 100.';
  return null;
}
