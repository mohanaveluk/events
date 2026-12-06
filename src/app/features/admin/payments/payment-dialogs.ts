import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';

import { ApiResponse, describeHttpError } from '../../../core/api/api.models';
import { PaymentsApi } from '../../../core/api/payments.api';
import {
  Payment,
  PAYMENT_METHODS,
  PaymentMethod,
  RecordPaymentInput,
  RefundInput,
} from '../../../core/api/payments.models';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { MONEY_PATTERN } from '../invoices/invoice-editor/invoice-form.model';

/** Integer cents of a two-decimal amount string ("12.5" -> 1250n); null when malformed. */
export function centsOf(value: string): bigint | null {
  const v = value.trim();
  if (!MONEY_PATTERN.test(v)) return null;
  const [int, frac = ''] = v.split('.');
  return BigInt(int) * 100n + BigInt(frac.padEnd(2, '0'));
}

/** Today as YYYY-MM-DD in the browser's time zone (the API checks against the company's). */
export const localToday = (now = new Date()): string =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

/** Why an amount can't be used, or null: must be > 0 and at most `max`. Exported for tests. */
export function amountProblem(value: string, max: string): string | null {
  const c = centsOf(value);
  if (c === null) return 'Enter an amount like 250 or 250.00.';
  if (c <= 0n) return 'Enter an amount greater than 0.';
  const m = centsOf(max.replace('-', ''));
  if (max.startsWith('-') || m === null || c > m) return `At most ${max}.`;
  return null;
}

/** A random key per dialog: a double-clicked or retried submit records one payment. */
export const newIdempotencyKey = (): string =>
  (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, '');

export interface RecordPaymentData {
  invoiceId: string;
  invoiceNumber: string;
  currency: string;
  /** What can still be paid: the balance less pending payments. */
  available: string;
  billToEmail: string | null;
}

/** Records money received (or pending) against an issued invoice. */
@Component({
  selector: 'app-record-payment-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatDialogModule, MoneyPipe],
  styleUrls: ['../back-office.scss'],
  template: `
    <div class="pd">
      <h2 mat-dialog-title>Record a payment on {{ data.invoiceNumber }}</h2>
      <p class="muted">
        Up to <strong>{{ data.available | money: data.currency }}</strong> can be recorded. Overpayments are not accepted.
      </p>

      @if (error(); as message) {
        <div class="alert alert--error" role="alert">
          <span class="material-icons" aria-hidden="true">error_outline</span>{{ message }}
        </div>
      }

      <div class="form-grid">
        <div class="field">
          <label for="pd-amount">Amount <span class="req">*</span></label>
          <div class="pd__amount">
            <input id="pd-amount" inputmode="decimal" autocomplete="off" [value]="amount()" (input)="amount.set($any($event.target).value)" [class.is-invalid]="touched() && !!amountError()" />
            <button type="button" class="btn-link" (click)="amount.set(data.available)">Full balance</button>
          </div>
          @if (touched() && amountError(); as e) {
            <small class="field-error">{{ e }}</small>
          }
        </div>
        <div class="field">
          <label for="pd-date">Payment date</label>
          <input id="pd-date" type="date" [max]="today" [value]="date()" (change)="date.set($any($event.target).value)" />
        </div>
        <div class="field">
          <label for="pd-method">Method <span class="req">*</span></label>
          <select id="pd-method" [value]="method()" (change)="method.set($any($event.target).value)">
            @for (m of methods; track m.value) {
              <option [value]="m.value">{{ m.label }}</option>
            }
          </select>
        </div>
        <div class="field">
          <label for="pd-ref">Reference</label>
          <input id="pd-ref" maxlength="100" placeholder="Check no., confirmation…" [value]="reference()" (input)="reference.set($any($event.target).value)" />
        </div>
        <div class="field span-2">
          <label for="pd-notes">Notes</label>
          <textarea id="pd-notes" rows="2" maxlength="1000" [value]="notes()" (input)="notes.set($any($event.target).value)"></textarea>
        </div>
      </div>

      <div class="pd__checks">
        <label class="check">
          <input type="checkbox" [checked]="pending()" (change)="pending.set($any($event.target).checked)" />
          <span>Pending: not yet cleared <small class="muted">(e.g. a check not yet deposited). It counts once you confirm it.</small></span>
        </label>
        <label class="check">
          <input type="checkbox" [checked]="deposit()" (change)="deposit.set($any($event.target).checked)" />
          <span>This is a deposit or advance payment</span>
        </label>
        @if (data.billToEmail && !pending()) {
          <label class="check">
            <input type="checkbox" [checked]="notify()" (change)="notify.set($any($event.target).checked)" />
            <span>Email the receipt to {{ data.billToEmail }}</span>
          </label>
        }
      </div>

      <div class="pd__actions">
        <button type="button" class="btn-ghost" (click)="ref.close()">Cancel</button>
        <button type="button" class="btn-gold" [disabled]="saving()" (click)="save()">
          <span class="material-icons" aria-hidden="true">payments</span>
          {{ saving() ? 'Saving…' : pending() ? 'Record pending payment' : 'Record payment' }}
        </button>
      </div>
    </div>
  `,
  styles: `
    .pd { padding: 24px; width: min(620px, 94vw); }
    h2 { margin: 0 0 4px; padding: 0; font-size: 1.2rem; }
    p.muted { margin: 0 0 16px; color: var(--brand-muted); font-size: 0.88rem; }
    .pd__amount { display: flex; gap: 8px; align-items: center; }
    .pd__amount input { flex: 1; }
    .pd__checks { display: grid; gap: 8px; margin-top: 14px; }
    .check { display: flex; gap: 8px; align-items: flex-start; font-size: 0.9rem; cursor: pointer; }
    .check input { margin-top: 3px; accent-color: var(--brand-gold); }
    .field-error { color: #c0392b; font-size: 0.8rem; }
    .is-invalid { border-color: #c0392b !important; }
    .pd__actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 20px; }
    .pd__actions .material-icons { font-size: 18px; vertical-align: -4px; }
  `,
})
export class RecordPaymentDialogComponent {
  private readonly api = inject(PaymentsApi);
  protected readonly data = inject<RecordPaymentData>(MAT_DIALOG_DATA);
  protected readonly ref = inject(MatDialogRef<RecordPaymentDialogComponent, ApiResponse<Payment>>);

  protected readonly methods = PAYMENT_METHODS;
  protected readonly today = localToday();
  private readonly key = newIdempotencyKey();

  protected readonly amount = signal('');
  protected readonly date = signal(this.today);
  protected readonly method = signal<PaymentMethod>('CHECK');
  protected readonly reference = signal('');
  protected readonly notes = signal('');
  protected readonly pending = signal(false);
  protected readonly deposit = signal(false);
  protected readonly notify = signal(!!this.data.billToEmail);
  protected readonly saving = signal(false);
  protected readonly touched = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly amountError = computed(() => amountProblem(this.amount(), this.data.available));

  save(): void {
    this.touched.set(true);
    if (this.amountError()) return;
    const body: RecordPaymentInput = {
      invoiceId: this.data.invoiceId,
      amount: this.amount().trim(),
      paymentDate: this.date() || undefined,
      method: this.method(),
      transactionReference: this.reference().trim() || null,
      notes: this.notes().trim() || null,
      isDeposit: this.deposit(),
      status: this.pending() ? 'PENDING' : 'RECEIVED',
      idempotencyKey: this.key,
      notifyCustomer: !this.pending() && this.notify(),
    };
    this.saving.set(true);
    this.error.set(null);
    this.api.record(body).subscribe({
      next: (r) => this.ref.close(r),
      error: (err) => {
        this.saving.set(false);
        this.error.set(describeHttpError(err).message);
      },
    });
  }
}

export interface RefundData {
  payment: Payment;
  billToEmail: string | null;
  /** Suggested amount, e.g. what is due back after a credit note. */
  suggested: string | null;
}

/** Refunds all or part of a received payment. */
@Component({
  selector: 'app-refund-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatDialogModule, MoneyPipe],
  styleUrls: ['../back-office.scss'],
  template: `
    <div class="pd">
      <h2 mat-dialog-title>Refund {{ p.paymentNumber }}</h2>
      <p class="muted">
        {{ p.amount | money: p.currency }} received {{ p.paymentDate }}.
        Up to <strong>{{ p.refundable | money: p.currency }}</strong> can be refunded.
      </p>

      @if (error(); as message) {
        <div class="alert alert--error" role="alert">
          <span class="material-icons" aria-hidden="true">error_outline</span>{{ message }}
        </div>
      }

      <div class="form-grid">
        <div class="field">
          <label for="rf-amount">Amount <span class="req">*</span></label>
          <input id="rf-amount" inputmode="decimal" autocomplete="off" [value]="amount()" (input)="amount.set($any($event.target).value)" [class.is-invalid]="touched() && !!amountError()" />
          @if (touched() && amountError(); as e) {
            <small class="field-error">{{ e }}</small>
          }
        </div>
        <div class="field">
          <label for="rf-date">Refund date</label>
          <input id="rf-date" type="date" [min]="p.paymentDate" [max]="today" [value]="date()" (change)="date.set($any($event.target).value)" />
        </div>
        <div class="field">
          <label for="rf-method">Refunded by</label>
          <select id="rf-method" [value]="method()" (change)="method.set($any($event.target).value)">
            @for (m of methods; track m.value) {
              <option [value]="m.value">{{ m.label }}</option>
            }
          </select>
        </div>
        <div class="field">
          <label for="rf-ref">Reference</label>
          <input id="rf-ref" maxlength="100" [value]="reference()" (input)="reference.set($any($event.target).value)" />
        </div>
        <div class="field span-2">
          <label for="rf-reason">Reason <span class="req">*</span></label>
          <input id="rf-reason" maxlength="500" placeholder="e.g. Overpaid after credit note" [value]="reason()" (input)="reason.set($any($event.target).value)" [class.is-invalid]="touched() && !reason().trim()" />
        </div>
      </div>
      @if (data.billToEmail) {
        <label class="check gap-top">
          <input type="checkbox" [checked]="notify()" (change)="notify.set($any($event.target).checked)" />
          <span>Email the refund confirmation to {{ data.billToEmail }}</span>
        </label>
      }

      <div class="pd__actions">
        <button type="button" class="btn-ghost" (click)="ref.close()">Cancel</button>
        <button type="button" class="btn-gold" [disabled]="saving()" (click)="save()">
          <span class="material-icons" aria-hidden="true">undo</span> {{ saving() ? 'Saving…' : 'Record refund' }}
        </button>
      </div>
    </div>
  `,
  styles: `
    .pd { padding: 24px; width: min(620px, 94vw); }
    h2 { margin: 0 0 4px; padding: 0; font-size: 1.2rem; }
    p.muted { margin: 0 0 16px; color: var(--brand-muted); font-size: 0.88rem; }
    .gap-top { margin-top: 14px; }
    .check { display: flex; gap: 8px; align-items: flex-start; font-size: 0.9rem; cursor: pointer; }
    .check input { margin-top: 3px; accent-color: var(--brand-gold); }
    .field-error { color: #c0392b; font-size: 0.8rem; }
    .is-invalid { border-color: #c0392b !important; }
    .pd__actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 20px; }
    .pd__actions .material-icons { font-size: 18px; vertical-align: -4px; }
  `,
})
export class RefundDialogComponent {
  private readonly api = inject(PaymentsApi);
  protected readonly data = inject<RefundData>(MAT_DIALOG_DATA);
  protected readonly ref = inject(MatDialogRef<RefundDialogComponent, ApiResponse<Payment>>);
  protected readonly p = this.data.payment;

  protected readonly methods = PAYMENT_METHODS;
  protected readonly today = localToday();
  protected readonly amount = signal(this.data.suggested ?? this.p.refundable);
  protected readonly date = signal(this.today);
  protected readonly method = signal<PaymentMethod>(this.p.method);
  protected readonly reference = signal('');
  protected readonly reason = signal('');
  protected readonly notify = signal(!!this.data.billToEmail);
  protected readonly saving = signal(false);
  protected readonly touched = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly amountError = computed(() => amountProblem(this.amount(), this.p.refundable));

  save(): void {
    this.touched.set(true);
    if (this.amountError() || !this.reason().trim()) return;
    const body: RefundInput = {
      amount: this.amount().trim(),
      refundDate: this.date() || undefined,
      reason: this.reason().trim(),
      method: this.method(),
      externalReference: this.reference().trim() || null,
      notifyCustomer: this.notify(),
    };
    this.saving.set(true);
    this.error.set(null);
    this.api.refund(this.p.id, body).subscribe({
      next: (r) => this.ref.close(r),
      error: (err) => {
        this.saving.set(false);
        this.error.set(describeHttpError(err).message);
      },
    });
  }
}

/** 1250n -> "12.50" (negative amounts keep their sign). */
export function formatCents(c: bigint): string {
  const sign = c < 0n ? '-' : '';
  const abs = (c < 0n ? -c : c).toString().padStart(3, '0');
  return `${sign}${abs.slice(0, -2)}.${abs.slice(-2)}`;
}

/** What can still be recorded on an invoice: its balance less payments awaiting confirmation. */
export function availableToPay(balanceDue: string, payments: { status: string; amount: string }[]): string {
  const cents = (v: string) => (v.startsWith('-') ? -(centsOf(v.slice(1)) ?? 0n) : (centsOf(v) ?? 0n));
  const pending = payments.filter((p) => p.status === 'PENDING').reduce((acc, p) => acc + cents(p.amount), 0n);
  const left = cents(balanceDue) - pending;
  return formatCents(left < 0n ? 0n : left);
}
