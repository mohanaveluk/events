import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ToastrService } from 'ngx-toastr';
import { startWith } from 'rxjs';

import { describeHttpError } from '../../../../core/api/api.models';
import { applyServerErrors, blankToNull, focusFirstError } from '../../../../core/api/form-errors';
import { CompanySettingsApi } from '../../../../core/api/master-data.api';
import { CompanySettings, CompanySettingsUpdate, RoundingMode, TaxRoundingLevel } from '../../../../core/api/master-data.models';

const PHONE = /^\+?[0-9 ().-]{7,20}$/;
const URL = /^(https?:\/\/)?[^\s.]+\.\S+$/i;

/** Common US time zones first; any IANA zone the browser knows is also offered. */
const PREFERRED_ZONES = [
  'America/Chicago',
  'America/New_York',
  'America/Denver',
  'America/Phoenix',
  'America/Los_Angeles',
  'America/Anchorage',
  'Pacific/Honolulu',
];

const TEXT_FIELDS = [
  'legalName', 'logoUrl', 'addressLine1', 'addressLine2', 'city', 'state', 'postalCode', 'phone', 'email',
  'website', 'taxIdentifier', 'registrationInfo', 'paymentInstructions', 'bankDetails', 'acceptedPaymentMethods',
  'termsAndConditions', 'cancellationPolicy', 'refundPolicy', 'invoiceFooterNotes',
] as const;

@Component({
  selector: 'app-company-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, DatePipe],
  templateUrl: './company-settings.html',
  styleUrls: ['../../back-office.scss', './company-settings.scss'],
})
export class CompanySettingsComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly api = inject(CompanySettingsApi);
  private readonly toastr = inject(ToastrService);

  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly saved = signal<CompanySettings | null>(null);

  protected readonly timezones = (() => {
    const all: string[] =
      typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : PREFERRED_ZONES;
    return [...PREFERRED_ZONES, ...all.filter((z) => !PREFERRED_ZONES.includes(z))];
  })();

  protected readonly form = this.fb.nonNullable.group({
    companyName: ['', [Validators.required, Validators.maxLength(150)]],
    legalName: ['', Validators.maxLength(150)],
    logoUrl: ['', [Validators.pattern(/^https?:\/\/\S+$/i), Validators.maxLength(500)]],
    addressLine1: ['', Validators.maxLength(200)],
    addressLine2: ['', Validators.maxLength(200)],
    city: ['', Validators.maxLength(100)],
    state: ['', Validators.maxLength(100)],
    postalCode: ['', Validators.maxLength(20)],
    country: ['United States', [Validators.required, Validators.maxLength(100)]],
    phone: ['', Validators.pattern(PHONE)],
    email: ['', [Validators.email, Validators.maxLength(255)]],
    website: ['', [Validators.pattern(URL), Validators.maxLength(255)]],
    taxIdentifier: ['', Validators.maxLength(50)],
    registrationInfo: ['', Validators.maxLength(255)],
    currency: ['USD', [Validators.required, Validators.pattern(/^[A-Za-z]{3}$/)]],
    timezone: ['America/Chicago', Validators.required],
    invoicePrefix: ['PALMO', [Validators.required, Validators.pattern(/^[A-Za-z0-9]{1,20}$/)]],
    invoiceNumberPadding: [6, [Validators.required, Validators.min(3), Validators.max(10)]],
    defaultPaymentTermsDays: [0, [Validators.required, Validators.min(0), Validators.max(365)]],
    roundingMode: this.fb.nonNullable.control<RoundingMode>('HALF_UP'),
    taxRoundingLevel: this.fb.nonNullable.control<TaxRoundingLevel>('LINE'),
    paymentInstructions: ['', Validators.maxLength(5000)],
    bankDetails: ['', Validators.maxLength(2000)],
    acceptedPaymentMethods: ['', Validators.maxLength(255)],
    termsAndConditions: ['', Validators.maxLength(10000)],
    cancellationPolicy: ['', Validators.maxLength(5000)],
    refundPolicy: ['', Validators.maxLength(5000)],
    invoiceFooterNotes: ['', Validators.maxLength(2000)],
    showSignatureSection: [false],
  });

  private readonly numbering = toSignal(
    this.form.valueChanges.pipe(startWith(this.form.getRawValue())),
    { requireSync: true },
  );

  /** Live preview of the invoice number format (the API assigns real numbers at issue). */
  protected readonly invoiceNumberPreview = computed(() => {
    const v = this.numbering();
    const prefix = (v.invoicePrefix ?? '').toUpperCase() || 'PREFIX';
    const pad = Math.min(10, Math.max(3, Number(v.invoiceNumberPadding) || 6));
    return `${prefix}-${new Date().getFullYear()}-${'1'.padStart(pad, '0')}`;
  });

  ngOnInit(): void {
    this.api.get().subscribe({
      next: (s) => {
        this.fill(s);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(describeHttpError(err).message);
      },
    });
  }

  private fill(s: CompanySettings): void {
    this.saved.set(s);
    const text = Object.fromEntries(TEXT_FIELDS.map((k) => [k, s[k] ?? '']));
    this.form.reset({
      ...text,
      companyName: s.companyName,
      country: s.country,
      currency: s.currency,
      timezone: s.timezone,
      invoicePrefix: s.invoicePrefix,
      invoiceNumberPadding: s.invoiceNumberPadding,
      defaultPaymentTermsDays: s.defaultPaymentTermsDays,
      roundingMode: s.roundingMode,
      taxRoundingLevel: s.taxRoundingLevel,
      showSignatureSection: s.showSignatureSection,
    });
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error.set('Please correct the highlighted fields.');
      focusFirstError();
      return;
    }
    const v = this.form.getRawValue();
    const body: CompanySettingsUpdate = {
      ...Object.fromEntries(TEXT_FIELDS.map((k) => [k, blankToNull(v[k])])),
      companyName: v.companyName.trim(),
      country: v.country.trim(),
      currency: v.currency.trim().toUpperCase(),
      timezone: v.timezone,
      invoicePrefix: v.invoicePrefix.trim().toUpperCase(),
      invoiceNumberPadding: Number(v.invoiceNumberPadding),
      defaultPaymentTermsDays: Number(v.defaultPaymentTermsDays),
      roundingMode: v.roundingMode,
      taxRoundingLevel: v.taxRoundingLevel,
      showSignatureSection: v.showSignatureSection,
    };
    this.saving.set(true);
    this.error.set(null);
    this.api.update(body).subscribe({
      next: (s) => {
        this.saving.set(false);
        this.fill(s);
        this.toastr.success('Company settings saved.');
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(applyServerErrors(this.form, err));
        focusFirstError();
      },
    });
  }

  discard(): void {
    const s = this.saved();
    if (s) this.fill(s);
    this.error.set(null);
  }
}
