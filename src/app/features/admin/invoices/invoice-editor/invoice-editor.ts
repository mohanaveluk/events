import { LowerCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, OnInit, signal } from '@angular/core';
import { rxResource, takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatDialog } from '@angular/material/dialog';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import {
  catchError,
  debounceTime,
  distinctUntilChanged,
  filter,
  map,
  Observable,
  of,
  startWith,
  Subject,
  switchMap,
  tap,
} from 'rxjs';

import { describeHttpError } from '../../../../core/api/api.models';
import { applyServerErrors, controlPath, focusFirstError } from '../../../../core/api/form-errors';
import { InvoicesApi } from '../../../../core/api/invoices.api';
import { CalculationPreview, DiscountType, InvoiceDetail } from '../../../../core/api/invoices.models';
import {
  CompanySettingsApi,
  CustomersApi,
  ProductsApi,
  TaxCategoriesApi,
} from '../../../../core/api/master-data.api';
import { Customer, Product, PRODUCT_TYPES } from '../../../../core/api/master-data.models';
import { ConfirmService } from '../../../../shared/components/confirm-dialog/confirm-dialog';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { TrimZerosPipe } from '../../../../shared/pipes/trim-zeros.pipe';
import {
  calculationInput,
  discountMessage,
  formValueOf,
  invoiceForm,
  LineForm,
  lineForm,
  lineFromItem,
  lineFromProduct,
  MAX_LINES,
  saveInput,
} from './invoice-form.model';
import { QuickAddProductComponent, QuickAddProductData } from './quick-add-product';

const SEARCH_PAGE = 8;

type CalcOutcome = { preview: CalculationPreview; err: null } | { preview: null; err: unknown };

@Component({
  selector: 'app-invoice-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatAutocompleteModule,
    MatProgressBarModule,
    MatTooltipModule,
    MoneyPipe,
    LowerCasePipe,
    TrimZerosPipe,
  ],
  templateUrl: './invoice-editor.html',
  styleUrls: ['../../back-office.scss', '../invoices.scss', './invoice-editor.scss'],
})
export class InvoiceEditorComponent implements OnInit {
  private readonly api = inject(InvoicesApi);
  private readonly customersApi = inject(CustomersApi);
  private readonly productsApi = inject(ProductsApi);
  private readonly taxApi = inject(TaxCategoriesApi);
  private readonly settingsApi = inject(CompanySettingsApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toastr = inject(ToastrService);
  private readonly confirm = inject(ConfirmService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);

  /** Route param: present when editing a draft. */
  readonly id = input<string>();

  protected readonly types = PRODUCT_TYPES;
  protected readonly typeLabel: Record<string, string> = Object.fromEntries(PRODUCT_TYPES.map((t) => [t.value, t.label]));
  protected readonly maxLines = MAX_LINES;
  protected readonly discountMessage = discountMessage;

  protected readonly form = invoiceForm();
  protected readonly lines = this.form.controls.items;

  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Set when the draft was saved elsewhere since it was loaded. */
  protected readonly conflict = signal(false);
  protected readonly invoice = signal<InvoiceDetail | null>(null);
  protected readonly customer = signal<Customer | null>(null);
  /** Lines whose details row (description, type, tax, notes) is open. */
  protected readonly expanded = signal<ReadonlySet<LineForm>>(new Set());

  protected readonly isEdit = computed(() => !!this.id());
  protected readonly isRevision = computed(() => !!this.invoice()?.revisesInvoiceId);
  protected readonly currency = computed(() => this.invoice()?.currency ?? this.settings.value()?.currency ?? 'USD');

  protected readonly settings = rxResource({ stream: () => this.settingsApi.get() });
  private readonly allTaxCategories = rxResource({ stream: () => this.taxApi.list(true) });

  /** Active tax categories, plus inactive ones already used on this draft. */
  protected readonly taxCategories = computed(() => {
    const used = new Set(this.invoice()?.items.map((i) => i.taxCategoryId) ?? []);
    return (this.allTaxCategories.value() ?? []).filter((t) => t.isActive || used.has(t.id));
  });

  // --- Customer picker ---------------------------------------------------------------------
  protected readonly customerSearch = new Subject<string>();
  protected readonly customerResults = toSignal(
    this.customerSearch.pipe(
      debounceTime(250),
      distinctUntilChanged(),
      switchMap((search) =>
        this.customersApi.list({ search: search.trim() || undefined, isActive: true, pageSize: SEARCH_PAGE, sort: 'displayName' }).pipe(
          map((p) => p.items),
          catchError(() => of([] as Customer[])),
        ),
      ),
    ),
    { initialValue: [] as Customer[] },
  );

  // --- Product picker (one search shared by the line being typed in) ---------------------
  protected readonly productTerm = signal('');
  private readonly productSearch = new Subject<string>();
  protected readonly productResults = toSignal(
    this.productSearch.pipe(
      debounceTime(200),
      distinctUntilChanged(),
      switchMap((search) =>
        this.productsApi.list({ search: search.trim() || undefined, isActive: true, pageSize: SEARCH_PAGE, sort: 'productName' }).pipe(
          map((p) => p.items),
          catchError(() => of([] as Product[])),
        ),
      ),
    ),
    { initialValue: [] as Product[] },
  );

  // --- Live totals -----------------------------------------------------------------------
  protected readonly preview = signal<CalculationPreview | null>(null);
  /** The preview no longer matches the form (something is invalid or a request is pending). */
  protected readonly stale = signal(false);
  protected readonly calculating = signal(false);
  protected readonly calcError = signal<string | null>(null);
  /** Field messages from the last calculation, keyed by form path (`items.0.quantity`). */
  protected readonly calcErrors = signal<Record<string, string>>({});

  protected readonly totals = computed(() => this.preview()?.totals ?? null);

  ngOnInit(): void {
    this.watchTotals();

    const id = this.id();
    if (id) {
      this.load(id);
      return;
    }

    // New invoice: company defaults, an optional customer from ?customerId=, one empty line.
    this.settingsApi.get().subscribe((s) => {
      if (this.form.controls.termsAndConditions.pristine && !this.form.controls.termsAndConditions.value) {
        this.form.patchValue(
          { paymentTermsDays: s.defaultPaymentTermsDays, termsAndConditions: s.termsAndConditions ?? '' },
          { emitEvent: false },
        );
      }
    });
    const customerId = this.route.snapshot.queryParamMap.get('customerId');
    if (customerId) {
      this.customersApi.get(customerId).subscribe((c) => this.pickCustomer(c));
    }
    this.addLine();
  }

  private load(id: string): void {
    this.loading.set(true);
    this.api.get(id).subscribe({
      next: (inv) => {
        this.loading.set(false);
        this.applyInvoice(inv);
        this.customersApi.get(inv.customerId).subscribe((c) => this.customer.set(c));
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(describeHttpError(err).message);
      },
    });
  }

  private applyInvoice(inv: InvoiceDetail): void {
    this.invoice.set(inv);
    this.conflict.set(false);
    this.lines.clear({ emitEvent: false });
    for (const it of inv.items) this.lines.push(lineForm(lineFromItem(it)), { emitEvent: false });
    this.form.reset({ ...formValueOf(inv), items: this.lines.getRawValue() }, { emitEvent: false });
    if (inv.status !== 'DRAFT') this.form.disable({ emitEvent: false });
    this.expanded.set(new Set(this.lines.controls.filter((l) => !!l.value.itemNotes || !!l.value.description)));
    this.form.updateValueAndValidity();
  }

  /** Debounced POST /invoices/calculate whenever the form changes. */
  private watchTotals(): void {
    // Body of the last successful calculation: an edit that ends where it started needs no request.
    let lastBody: string | null = null;
    this.form.valueChanges
      .pipe(
        startWith(null),
        tap(() => this.stale.set(true)),
        debounceTime(350),
        map(() => {
          const input = calculationInput(this.form, this.id() ?? null);
          return input ? JSON.stringify(input) : null;
        }),
        // switchMap also drops a pending request whose values the user has since changed.
        switchMap((body): Observable<CalcOutcome | null> => {
          if (body === null) return of(null);
          const current = this.preview();
          if (body === lastBody && current) return of({ preview: current, err: null });
          this.calculating.set(true);
          return this.api.calculate(JSON.parse(body)).pipe(
            map((preview): CalcOutcome => {
              lastBody = body;
              return { preview, err: null };
            }),
            catchError((err: unknown) => of<CalcOutcome>({ preview: null, err })),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((outcome) => {
        this.calculating.set(false);
        if (!outcome || outcome.preview) {
          // Invalid input keeps the last totals, marked out of date; the form shows its own errors.
          if (outcome?.preview) {
            this.preview.set(outcome.preview);
            this.stale.set(false);
          }
          this.calcError.set(null);
          this.calcErrors.set({});
          return;
        }
        const { message, details } = describeHttpError(outcome.err);
        this.calcErrors.set(Object.fromEntries((details ?? []).map((d) => [controlPath(d.field), d.message])));
        this.calcError.set(details?.length ? 'Totals can’t be worked out until the highlighted values are fixed.' : message);
      });
  }

  /** The calculated amounts for line i, once the preview matches the form. */
  protected lineResult(i: number) {
    const p = this.preview();
    return p && p.items.length === this.lines.length ? (p.items[i] ?? null) : null;
  }

  protected calcErrorFor(i: number, field: string): string | null {
    return this.calcErrors()[`items.${i}.${field}`] ?? null;
  }

  /** One message for a line cell: the API's, then the live calculation's, then the form's own. */
  protected lineError(line: LineForm, i: number, field: keyof LineForm['controls'] | 'discount'): string | null {
    if (field === 'discount') {
      const c = line.controls.discountValue;
      return (
        (c.errors?.['server'] as string | undefined) ??
        this.calcErrorFor(i, 'discountValue') ??
        (c.touched || line.controls.discountType.dirty ? discountMessage(line.errors) : null)
      );
    }
    const c = line.controls[field];
    const server = c.errors?.['server'] as string | undefined;
    if (server) return server;
    const calc = this.calcErrorFor(i, field);
    if (calc) return calc;
    if (!c.touched || !c.invalid) return null;
    switch (field) {
      case 'itemName':
        return c.hasError('required') ? 'Pick a product or type an item name.' : 'At most 150 characters.';
      case 'quantity':
        return 'Above 0, at most 3 decimals.';
      case 'unitPrice':
        return 'An amount like 4.50.';
      case 'unitOfMeasure':
        return 'Required.';
      case 'taxCategoryId':
        return 'Choose a tax category.';
      default:
        return 'Check this value.';
    }
  }

  /** Line has an error in a field that only shows in its details row. */
  protected detailsHaveError(line: LineForm, i: number): boolean {
    return (['description', 'productType', 'taxCategoryId', 'itemNotes'] as const).some((f) => !!this.lineError(line, i, f));
  }

  // --- Customer --------------------------------------------------------------------------
  protected pickCustomer(c: Customer): void {
    this.customer.set(c);
    this.form.controls.customerId.setValue(c.id);
    this.form.controls.customerId.markAsDirty();
  }

  protected clearCustomer(): void {
    this.customer.set(null);
    this.form.controls.customerId.setValue('');
    this.customerSearch.next('');
  }

  protected customerAddress(c: Customer): string {
    const cityLine = [c.city, [c.state, c.postalCode].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    return [c.billingAddressLine1, c.billingAddressLine2, cityLine].filter(Boolean).join(', ');
  }

  // --- Lines -----------------------------------------------------------------------------
  protected addLine(product?: Product): LineForm {
    const line = lineForm(product ? lineFromProduct(product) : this.defaultFreeLine());
    this.lines.push(line);
    return line;
  }

  /** A free-text line starts with the first active tax category so only name and price are needed. */
  private defaultFreeLine() {
    const tax = this.taxCategories().find((t) => t.isActive);
    return { taxCategoryId: tax?.id ?? '' };
  }

  protected removeLine(i: number): void {
    const line = this.lines.at(i);
    this.lines.removeAt(i);
    this.expanded.update((s) => {
      const next = new Set(s);
      next.delete(line);
      return next;
    });
    this.form.markAsDirty();
  }

  protected moveLine(i: number, delta: -1 | 1): void {
    const j = i + delta;
    if (j < 0 || j >= this.lines.length) return;
    const line = this.lines.at(i);
    this.lines.removeAt(i, { emitEvent: false });
    this.lines.insert(j, line);
    this.form.markAsDirty();
  }

  protected duplicateLine(i: number): void {
    const copy = lineForm(this.lines.at(i).getRawValue());
    this.lines.insert(i + 1, copy);
    this.form.markAsDirty();
  }

  protected toggleDetails(line: LineForm): void {
    this.expanded.update((s) => {
      const next = new Set(s);
      if (next.has(line)) next.delete(line);
      else next.add(line);
      return next;
    });
  }

  protected onItemNameInput(value: string): void {
    this.productTerm.set(value);
    this.productSearch.next(value);
  }

  protected onItemNameFocus(line: LineForm): void {
    const term = line.controls.productId.value ? '' : line.controls.itemName.value;
    this.productTerm.set(term);
    this.productSearch.next(term);
  }

  /** Picks a catalogue product for an existing line; the quantity typed so far is kept. */
  protected pickProduct(line: LineForm, p: Product): void {
    const quantity = line.controls.quantity.value || '1';
    line.patchValue({ itemNotes: line.controls.itemNotes.value, ...lineFromProduct(p, quantity) });
    line.markAsDirty();
  }

  /** Turns a product line into free text (the copied details stay and can be edited). */
  protected unlinkProduct(line: LineForm): void {
    line.patchValue({ productId: null, productCode: null });
    line.markAsDirty();
  }

  protected quickAdd(line: LineForm, name: string): void {
    this.dialog
      .open<QuickAddProductComponent, QuickAddProductData, Product>(QuickAddProductComponent, {
        data: { name },
        autoFocus: 'first-tabbable',
      })
      .afterClosed()
      .pipe(filter((p): p is Product => !!p))
      .subscribe((p) => {
        this.pickProduct(line, p);
        this.toastr.success(`${p.productName} added to the catalogue as ${p.productCode}.`);
      });
  }

  protected setDiscountType(line: LineForm | null, type: DiscountType): void {
    const target = line ?? this.form;
    target.controls.discountType.setValue(type);
    if (type === 'NONE') target.controls.discountValue.setValue('');
  }

  // --- Save ------------------------------------------------------------------------------
  save(issueAfter = false): void {
    if (this.form.invalid || (this.lines.length === 0 && issueAfter)) {
      this.form.markAllAsTouched();
      this.error.set(
        this.lines.length === 0 && issueAfter ? 'Add at least one line before issuing.' : 'Please correct the highlighted fields.',
      );
      focusFirstError();
      return;
    }
    const body = saveInput(this.form.getRawValue());
    const current = this.invoice();
    this.saving.set(true);
    this.error.set(null);
    const request = current ? this.api.update(current.id, { ...body, version: current.version }) : this.api.create(body);
    request.subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.invoice.set(saved);
        this.form.markAsPristine();
        if (issueAfter) {
          this.issue(saved);
          return;
        }
        this.toastr.success(current ? 'Draft saved.' : 'Draft created.');
        this.router.navigate(['/admin/invoices', saved.id]);
      },
      error: (err) => {
        this.saving.set(false);
        if (describeHttpError(err).code === 'VERSION_CONFLICT') {
          this.conflict.set(true);
          this.error.set(null);
          return;
        }
        this.error.set(applyServerErrors(this.form, err));
        focusFirstError();
      },
    });
  }

  private issue(saved: InvoiceDetail): void {
    this.confirm
      .ask({
        title: 'Issue this invoice?',
        message: `It gets its invoice number and can no longer be edited. Total ${new MoneyPipe().transform(saved.grandTotal, saved.currency)}.`,
        confirmText: 'Issue invoice',
        icon: 'task_alt',
      })
      .subscribe((ok) => {
        if (!ok) {
          this.toastr.info('Draft saved. It has not been issued.');
          this.router.navigate(['/admin/invoices', saved.id]);
          return;
        }
        this.saving.set(true);
        this.api.issue(saved.id).subscribe({
          next: (issued) => {
            this.saving.set(false);
            this.toastr.success(`Invoice ${issued.invoiceNumber} issued.`);
            this.router.navigate(['/admin/invoices', issued.id]);
          },
          error: (err) => {
            this.saving.set(false);
            this.error.set(`The draft was saved but not issued: ${describeHttpError(err).message}`);
          },
        });
      });
  }

  /** After a version conflict: throw away local edits and load the latest draft. */
  reload(): void {
    const id = this.invoice()?.id;
    if (id) this.load(id);
  }
}
