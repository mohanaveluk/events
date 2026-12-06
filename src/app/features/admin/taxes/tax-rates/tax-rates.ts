import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ToastrService } from 'ngx-toastr';
import { filter, Observable, switchMap } from 'rxjs';

import { applyServerErrors, blankToNull } from '../../../../core/api/form-errors';
import { TaxCategoriesApi } from '../../../../core/api/master-data.api';
import { TaxCategory } from '../../../../core/api/master-data.models';
import { TaxJurisdictionsApi, TaxRatesApi } from '../../../../core/api/taxes.api';
import { JURISDICTION_LEVELS, LEVEL_LABEL, TaxJurisdiction, TaxRate } from '../../../../core/api/taxes.models';
import { ConfirmService } from '../../../../shared/components/confirm-dialog/confirm-dialog';
import { DayjsDatePipe } from '../../../../shared/pipes/dayjs-date.pipe';
import { localToday } from '../../payments/payment-dialogs';

export type RateState = 'CURRENT' | 'SCHEDULED' | 'ENDED' | 'INACTIVE';

/** Where a rate stands on a given day. Exported for tests. */
export function rateState(r: Pick<TaxRate, 'isActive' | 'effectiveFrom' | 'effectiveTo'>, today: string): RateState {
  if (!r.isActive) return 'INACTIVE';
  if (r.effectiveTo !== null && r.effectiveTo < today) return 'ENDED';
  if (r.effectiveFrom > today) return 'SCHEDULED';
  return 'CURRENT';
}

/** "6.2500" -> "6.25". */
export const percentLabel = (p: string): string => `${Number(p)}%`;

export interface CombinedRate {
  category: Pick<TaxCategory, 'id' | 'code' | 'name'>;
  /** Sum of the rates charged on the category today, e.g. "8.25". */
  total: string;
  parts: { jurisdiction: string; percent: string }[];
}

/**
 * What a line of each category is charged today: the current rates of every active
 * jurisdiction that apply to it (the same rule the invoice calculator uses). Exported for tests.
 */
export function combinedRates(
  jurisdictions: Pick<TaxJurisdiction, 'id' | 'name' | 'isActive'>[],
  rates: TaxRate[],
  categories: Pick<TaxCategory, 'id' | 'code' | 'name' | 'isActive'>[],
  today: string,
): CombinedRate[] {
  const active = new Map(jurisdictions.filter((j) => j.isActive).map((j) => [j.id, j.name]));
  return categories
    .filter((c) => c.isActive)
    .map((c) => {
      const parts = rates
        .filter((r) => active.has(r.jurisdictionId) && rateState(r, today) === 'CURRENT')
        .filter((r) => r.taxCategories.some((t) => t.id === c.id))
        .map((r) => ({ jurisdiction: active.get(r.jurisdictionId)!, percent: r.ratePercent }));
      // Ten-thousandths as integers, so 6.25 + 2 never prints 8.249999.
      const total = parts.reduce((acc, p) => acc + Math.round(Number(p.percent) * 10000), 0) / 10000;
      return { category: { id: c.id, code: c.code, name: c.name }, total: String(total), parts };
    });
}

/** Percent 0–100, up to 4 decimals. */
function percentValidator(control: { value: string }): ValidationErrors | null {
  const v = String(control.value ?? '').trim();
  if (!v) return null;
  if (!/^\d{1,3}(\.\d{1,4})?$/.test(v) || Number(v) > 100) return { percent: true };
  return null;
}

type Editor =
  | { kind: 'jurisdiction'; target: TaxJurisdiction | 'new' }
  | { kind: 'rate'; jurisdiction: TaxJurisdiction; target: TaxRate | 'new' };

const STATE_LABEL: Record<RateState, string> = {
  CURRENT: 'In effect',
  SCHEDULED: 'Scheduled',
  ENDED: 'Ended',
  INACTIVE: 'Inactive',
};

/** ADMIN: tax jurisdictions and their dated rates (which categories each rate applies to). */
@Component({
  selector: 'app-tax-rates',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, NgTemplateOutlet, DayjsDatePipe],
  templateUrl: './tax-rates.html',
  styleUrls: ['../../back-office.scss', '../../settings/reference-list/reference-list.scss', './tax-rates.scss'],
})
export class TaxRatesComponent {
  private readonly fb = inject(FormBuilder);
  private readonly jurisdictionsApi = inject(TaxJurisdictionsApi);
  private readonly ratesApi = inject(TaxRatesApi);
  private readonly categoriesApi = inject(TaxCategoriesApi);
  private readonly confirm = inject(ConfirmService);
  private readonly toastr = inject(ToastrService);

  protected readonly levels = JURISDICTION_LEVELS;
  protected readonly levelLabel = LEVEL_LABEL;
  protected readonly stateLabel = STATE_LABEL;
  protected readonly percentLabel = percentLabel;
  protected readonly today = localToday();

  protected readonly jurisdictions = rxResource({ stream: () => this.jurisdictionsApi.list(true) });
  protected readonly rates = rxResource({ stream: () => this.ratesApi.list(true) });
  protected readonly categories = rxResource({ stream: () => this.categoriesApi.list(true) });

  protected readonly showAll = signal(false);
  protected readonly editor = signal<Editor | null>(null);
  protected readonly addingJurisdiction = computed(() => {
    const e = this.editor();
    return e?.kind === 'jurisdiction' && e.target === 'new';
  });
  protected readonly addingRate = computed(() => {
    const e = this.editor();
    return e?.kind === 'rate' && e.target === 'new';
  });
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly loading = computed(
    () => this.jurisdictions.isLoading() || this.rates.isLoading() || this.categories.isLoading(),
  );
  protected readonly failed = computed(() => !!(this.jurisdictions.error() || this.rates.error() || this.categories.error()));

  /** Jurisdictions with their rates; ended and inactive ones only when asked for. */
  protected readonly groups = computed(() => {
    const all = this.showAll();
    const rates = this.rates.value() ?? [];
    return (this.jurisdictions.value() ?? [])
      .filter((j) => all || j.isActive)
      .map((j) => ({
        jurisdiction: j,
        rates: rates
          .filter((r) => r.jurisdictionId === j.id)
          .map((r) => ({ rate: r, state: rateState(r, this.today) }))
          .filter((x) => all || x.state === 'CURRENT' || x.state === 'SCHEDULED'),
      }));
  });

  protected readonly hiddenCount = computed(() => {
    const js = this.jurisdictions.value() ?? [];
    const rates = this.rates.value() ?? [];
    return (
      js.filter((j) => !j.isActive).length +
      rates.filter((r) => {
        const s = rateState(r, this.today);
        return s === 'ENDED' || s === 'INACTIVE';
      }).length
    );
  });

  protected readonly combined = computed(() =>
    combinedRates(this.jurisdictions.value() ?? [], this.rates.value() ?? [], this.categories.value() ?? [], this.today),
  );

  /** Active categories, plus any inactive one the edited rate still uses. */
  protected readonly categoryChoices = computed(() => {
    const e = this.editor();
    const used = e?.kind === 'rate' && e.target !== 'new' ? e.target.taxCategories.map((c) => c.id) : [];
    return (this.categories.value() ?? []).filter((c) => c.isActive || used.includes(c.id));
  });

  protected readonly jForm = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(100)]],
    level: ['STATE', Validators.required],
    state: ['', Validators.maxLength(100)],
    county: ['', Validators.maxLength(100)],
    city: ['', Validators.maxLength(100)],
    sortOrder: [0, [Validators.min(-1000), Validators.max(1000)]],
  });

  protected readonly rForm = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(100)]],
    ratePercent: ['', [Validators.required, percentValidator]],
    effectiveFrom: ['', Validators.required],
    effectiveTo: [''],
    taxCategoryIds: [[] as string[], Validators.required],
  });

  // --- Jurisdictions ------------------------------------------------------------------------

  addJurisdiction(): void {
    const next = Math.max(0, ...(this.jurisdictions.value() ?? []).map((j) => j.sortOrder)) + 10;
    this.jForm.reset({ name: '', level: 'STATE', state: '', county: '', city: '', sortOrder: next });
    this.open({ kind: 'jurisdiction', target: 'new' });
  }

  editJurisdiction(j: TaxJurisdiction): void {
    this.jForm.reset({
      name: j.name,
      level: j.level,
      state: j.state ?? '',
      county: j.county ?? '',
      city: j.city ?? '',
      sortOrder: j.sortOrder,
    });
    this.open({ kind: 'jurisdiction', target: j });
  }

  saveJurisdiction(): void {
    const e = this.editor();
    if (e?.kind !== 'jurisdiction') return;
    if (this.jForm.invalid) {
      this.jForm.markAllAsTouched();
      return;
    }
    const v = this.jForm.getRawValue();
    const body = {
      name: v.name.trim(),
      level: v.level as TaxJurisdiction['level'],
      state: blankToNull(v.state),
      county: blankToNull(v.county),
      city: blankToNull(v.city),
      sortOrder: Number(v.sortOrder) || 0,
    };
    const request = e.target === 'new' ? this.jurisdictionsApi.create(body) : this.jurisdictionsApi.update(e.target.id, body);
    this.submit(request, this.jForm, e.target === 'new' ? 'Jurisdiction added.' : 'Jurisdiction updated.');
  }

  toggleJurisdiction(j: TaxJurisdiction): void {
    const activate = !j.isActive;
    const run = () => this.jurisdictionsApi.setStatus(j.id, activate);
    const request = activate
      ? run()
      : this.confirm
          .ask({
            title: 'Deactivate jurisdiction?',
            message: `New invoices won't be charged “${j.name}” tax. Invoices already issued keep the tax they were charged.`,
            confirmText: 'Deactivate',
            danger: true,
          })
          .pipe(filter(Boolean), switchMap(run));
    request.subscribe(() => {
      this.toastr.success(activate ? 'Jurisdiction activated.' : 'Jurisdiction deactivated.');
      this.reload();
    });
  }

  removeJurisdiction(j: TaxJurisdiction): void {
    this.confirm
      .ask({
        title: 'Delete jurisdiction?',
        message: `“${j.name}” has no rates and will be permanently removed.`,
        confirmText: 'Delete',
        danger: true,
      })
      .pipe(
        filter(Boolean),
        switchMap(() => this.jurisdictionsApi.remove(j.id)),
      )
      .subscribe(() => {
        this.toastr.success('Jurisdiction deleted.');
        this.reload();
      });
  }

  // --- Rates ----------------------------------------------------------------------------------

  addRate(j: TaxJurisdiction): void {
    this.rForm.reset({ name: '', ratePercent: '', effectiveFrom: this.today, effectiveTo: '', taxCategoryIds: [] });
    this.open({ kind: 'rate', jurisdiction: j, target: 'new' });
  }

  editRate(j: TaxJurisdiction, r: TaxRate): void {
    this.rForm.reset({
      name: r.name,
      ratePercent: String(Number(r.ratePercent)),
      effectiveFrom: r.effectiveFrom,
      effectiveTo: r.effectiveTo ?? '',
      taxCategoryIds: r.taxCategories.map((c) => c.id),
    });
    this.open({ kind: 'rate', jurisdiction: j, target: r });
  }

  toggleCategory(id: string, checked: boolean): void {
    const ids = this.rForm.controls.taxCategoryIds.value;
    this.rForm.controls.taxCategoryIds.setValue(checked ? [...ids, id] : ids.filter((x) => x !== id));
    this.rForm.controls.taxCategoryIds.markAsTouched();
  }

  saveRate(): void {
    const e = this.editor();
    if (e?.kind !== 'rate') return;
    if (this.rForm.invalid) {
      this.rForm.markAllAsTouched();
      return;
    }
    const v = this.rForm.getRawValue();
    const body = {
      name: v.name.trim(),
      ratePercent: v.ratePercent.trim(),
      effectiveFrom: v.effectiveFrom,
      effectiveTo: v.effectiveTo || null,
      taxCategoryIds: v.taxCategoryIds,
    };
    const request =
      e.target === 'new'
        ? this.ratesApi.create({ ...body, jurisdictionId: e.jurisdiction.id })
        : this.ratesApi.update(e.target.id, body);
    this.submit(request, this.rForm, e.target === 'new' ? 'Rate added.' : 'Rate updated.');
  }

  toggleRate(r: TaxRate): void {
    const activate = !r.isActive;
    const run = () => this.ratesApi.setStatus(r.id, activate);
    const request = activate
      ? run()
      : this.confirm
          .ask({
            title: 'Deactivate rate?',
            message: `“${r.name}” won't be charged on new invoices. To stop it from a date instead, set its end date.`,
            confirmText: 'Deactivate',
            danger: true,
          })
          .pipe(filter(Boolean), switchMap(run));
    request.subscribe(() => {
      this.toastr.success(activate ? 'Rate activated.' : 'Rate deactivated.');
      this.reload();
    });
  }

  removeRate(r: TaxRate): void {
    this.confirm
      .ask({
        title: 'Delete rate?',
        message: `“${r.name}” will be permanently removed. This is only possible while no invoice has been charged it; otherwise set an end date.`,
        confirmText: 'Delete',
        danger: true,
      })
      .pipe(
        filter(Boolean),
        switchMap(() => this.ratesApi.remove(r.id)),
      )
      .subscribe(() => {
        this.toastr.success('Rate deleted.');
        this.reload();
      });
  }

  // --- Shared -----------------------------------------------------------------------------------

  cancel(): void {
    this.editor.set(null);
  }

  protected isEditingRate(r: TaxRate): boolean {
    const e = this.editor();
    return e?.kind === 'rate' && e.target !== 'new' && e.target.id === r.id;
  }

  protected isAddingRateTo(j: TaxJurisdiction): boolean {
    const e = this.editor();
    return e?.kind === 'rate' && e.target === 'new' && e.jurisdiction.id === j.id;
  }

  protected isEditingJurisdiction(j: TaxJurisdiction): boolean {
    const e = this.editor();
    return e?.kind === 'jurisdiction' && e.target !== 'new' && e.target.id === j.id;
  }

  protected locationOf(j: TaxJurisdiction): string {
    return [j.city, j.county, j.state].filter(Boolean).join(', ');
  }

  private open(editor: Editor): void {
    this.error.set(null);
    this.editor.set(editor);
  }

  private submit(request: Observable<unknown>, form: typeof this.jForm | typeof this.rForm, done: string): void {
    this.saving.set(true);
    this.error.set(null);
    request.subscribe({
      next: () => {
        this.saving.set(false);
        this.editor.set(null);
        this.toastr.success(done);
        this.reload();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(applyServerErrors(form, err));
      },
    });
  }

  private reload(): void {
    this.jurisdictions.reload();
    this.rates.reload();
  }
}
