import { ChangeDetectionStrategy, Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { startWith } from 'rxjs';

import { describeHttpError } from '../../../../core/api/api.models';
import { applyServerErrors, blankToNull, focusFirstError } from '../../../../core/api/form-errors';
import { CustomersApi } from '../../../../core/api/master-data.api';
import { Customer, CustomerInput, CustomerType } from '../../../../core/api/master-data.models';

export const PHONE_PATTERN = /^\+?[0-9 ().-]{7,20}$/;

/** Mirrors the API's cross-field rules so mistakes show before saving. */
export function customerRules(group: AbstractControl): ValidationErrors | null {
  const v = group.value as {
    customerType: CustomerType;
    firstName: string;
    lastName: string;
    businessName: string;
    email: string;
    phoneNumber: string;
    isTaxExempt: boolean;
    taxExemptNumber: string;
  };
  const errors: ValidationErrors = {};
  if (v.customerType === 'INDIVIDUAL') {
    if (!v.firstName?.trim()) errors['firstNameRequired'] = true;
    if (!v.lastName?.trim()) errors['lastNameRequired'] = true;
  } else if (!v.businessName?.trim()) {
    errors['businessNameRequired'] = true;
  }
  if (!v.email?.trim() && !v.phoneNumber?.trim()) errors['contactRequired'] = true;
  if (v.isTaxExempt && !v.taxExemptNumber?.trim()) errors['exemptNumberRequired'] = true;
  return Object.keys(errors).length ? errors : null;
}

@Component({
  selector: 'app-customer-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './customer-form.html',
  styleUrls: ['../../back-office.scss'],
})
export class CustomerFormComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly api = inject(CustomersApi);
  private readonly router = inject(Router);
  private readonly toastr = inject(ToastrService);

  /** Route param; absent when creating. */
  readonly id = input<string>();

  protected readonly isEdit = computed(() => !!this.id());
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly customer = signal<Customer | null>(null);

  protected readonly form = this.fb.nonNullable.group(
    {
      customerType: this.fb.nonNullable.control<CustomerType>('INDIVIDUAL'),
      firstName: ['', Validators.maxLength(100)],
      lastName: ['', Validators.maxLength(100)],
      businessName: ['', Validators.maxLength(150)],
      email: ['', [Validators.email, Validators.maxLength(255)]],
      phoneNumber: ['', Validators.pattern(PHONE_PATTERN)],
      alternatePhone: ['', Validators.pattern(PHONE_PATTERN)],
      billingAddressLine1: ['', Validators.maxLength(200)],
      billingAddressLine2: ['', Validators.maxLength(200)],
      city: ['', Validators.maxLength(100)],
      state: ['', Validators.maxLength(100)],
      postalCode: ['', Validators.maxLength(20)],
      country: ['United States', [Validators.required, Validators.maxLength(100)]],
      taxIdentifier: ['', Validators.maxLength(50)],
      isTaxExempt: [false],
      taxExemptNumber: ['', Validators.maxLength(50)],
      notes: ['', Validators.maxLength(5000)],
    },
    { validators: customerRules },
  );

  protected readonly type = toSignal(
    this.form.controls.customerType.valueChanges.pipe(startWith(this.form.controls.customerType.value)),
    { requireSync: true },
  );
  protected readonly exempt = toSignal(
    this.form.controls.isTaxExempt.valueChanges.pipe(startWith(this.form.controls.isTaxExempt.value)),
    { requireSync: true },
  );
  protected readonly submitted = signal(false);

  ngOnInit(): void {
    const id = this.id();
    if (!id) return;
    this.loading.set(true);
    this.api.get(id).subscribe({
      next: (c) => {
        this.customer.set(c);
        this.form.reset({
          customerType: c.customerType,
          firstName: c.firstName ?? '',
          lastName: c.lastName ?? '',
          businessName: c.businessName ?? '',
          email: c.email ?? '',
          phoneNumber: c.phoneNumber ?? '',
          alternatePhone: c.alternatePhone ?? '',
          billingAddressLine1: c.billingAddressLine1 ?? '',
          billingAddressLine2: c.billingAddressLine2 ?? '',
          city: c.city ?? '',
          state: c.state ?? '',
          postalCode: c.postalCode ?? '',
          country: c.country,
          taxIdentifier: c.taxIdentifier ?? '',
          isTaxExempt: c.isTaxExempt,
          taxExemptNumber: c.taxExemptNumber ?? '',
          notes: c.notes ?? '',
        });
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(describeHttpError(err).message);
      },
    });
  }

  setType(type: CustomerType): void {
    this.form.controls.customerType.setValue(type);
    this.form.markAsDirty();
  }

  /** Shows a cross-field (group) error once the user has tried to save or touched the field. */
  groupError(key: string, control: keyof typeof this.form.controls): boolean {
    return !!this.form.errors?.[key] && (this.submitted() || this.form.controls[control].touched);
  }

  save(): void {
    this.submitted.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error.set('Please correct the highlighted fields.');
      focusFirstError();
      return;
    }
    const v = this.form.getRawValue();
    const body: CustomerInput = {
      customerType: v.customerType,
      firstName: blankToNull(v.firstName),
      lastName: blankToNull(v.lastName),
      businessName: v.customerType === 'BUSINESS' ? blankToNull(v.businessName) : null,
      email: blankToNull(v.email),
      phoneNumber: blankToNull(v.phoneNumber),
      alternatePhone: blankToNull(v.alternatePhone),
      billingAddressLine1: blankToNull(v.billingAddressLine1),
      billingAddressLine2: blankToNull(v.billingAddressLine2),
      city: blankToNull(v.city),
      state: blankToNull(v.state),
      postalCode: blankToNull(v.postalCode),
      country: v.country.trim(),
      taxIdentifier: blankToNull(v.taxIdentifier),
      isTaxExempt: v.isTaxExempt,
      taxExemptNumber: v.isTaxExempt ? blankToNull(v.taxExemptNumber) : null,
      notes: blankToNull(v.notes),
    };

    this.saving.set(true);
    this.error.set(null);
    const id = this.id();
    const request = id ? this.api.update(id, body) : this.api.create(body);
    request.subscribe({
      next: (c) => {
        this.saving.set(false);
        this.form.markAsPristine();
        this.toastr.success(id ? 'Customer updated.' : `Customer ${c.customerCode} created.`);
        this.router.navigate(['/admin/customers', c.id]);
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(applyServerErrors(this.form, err));
        focusFirstError();
      },
    });
  }
}
