import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';

import { describeHttpError } from '../../../../core/api/api.models';
import { InvoicesApi } from '../../../../core/api/invoices.api';
import { CreateCreditNoteInput, CreditNote, InvoiceDetail, InvoiceItem } from '../../../../core/api/invoices.models';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { MONEY_PATTERN, QUANTITY_PATTERN } from '../invoice-editor/invoice-form.model';

type Mode = 'quantity' | 'amount';

interface Row {
  item: InvoiceItem;
  mode: Mode;
  value: string;
}

/** Exact a − b for fixed two-decimal API amounts ("12.50"), using integer cents. */
export function subtractMoney(a: string, b: string): string {
  const cents = (v: string) => BigInt(v.replace('.', ''));
  const d = cents(a) - cents(b);
  const sign = d < 0n ? '-' : '';
  const abs = (d < 0n ? -d : d).toString().padStart(3, '0');
  return `${sign}${abs.slice(0, -2)}.${abs.slice(-2)}`;
}

/** Builds the request from the rows the user filled in; null when a value is malformed. Exported for tests. */
export function creditNoteInput(reason: string, issueDate: string, rows: Row[]): CreateCreditNoteInput | null {
  const lines: CreateCreditNoteInput['lines'] = [];
  for (const r of rows) {
    const v = r.value.trim();
    if (!v) continue;
    if (r.mode === 'quantity') {
      if (!QUANTITY_PATTERN.test(v) || Number(v) <= 0) return null;
      lines.push({ invoiceItemId: r.item.id, quantity: v });
    } else {
      if (!MONEY_PATTERN.test(v) || Number(v) <= 0) return null;
      lines.push({ invoiceItemId: r.item.id, amount: v });
    }
  }
  return { reason: reason.trim(), issueDate: issueDate || null, lines };
}

/**
 * Credits part of an issued invoice: returned quantities or an amount off a line.
 * The API works out the tax to reverse and refuses credits above what is left.
 */
@Component({
  selector: 'app-credit-note-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatDialogModule, MoneyPipe],
  styleUrls: ['../../back-office.scss'],
  template: `
    <div class="cn">
      <h2 mat-dialog-title>Credit note for {{ invoice.invoiceNumber }}</h2>
      <p class="muted">
        Enter a returned quantity or an amount (before tax) for each line to credit. Tax is reversed in proportion.
        Balance due: <strong>{{ invoice.balanceDue | money: invoice.currency }}</strong>. Crediting more than is still owed leaves a refund due to the customer.
      </p>

      @if (error(); as message) {
        <div class="alert alert--error" role="alert">
          <span class="material-icons" aria-hidden="true">error_outline</span>{{ message }}
        </div>
      }

      <div class="cn__lines" role="table" aria-label="Lines to credit">
        <div class="cn__row cn__row--head" role="row">
          <span role="columnheader">Item</span>
          <span role="columnheader" class="num">Invoiced</span>
          <span role="columnheader">Credit by</span>
          <span role="columnheader" class="num">Credit</span>
        </div>
        @for (r of rows(); track r.item.id; let i = $index) {
          <div class="cn__row" role="row">
            <span role="cell">
              <strong>{{ r.item.itemName }}</strong>
              <small class="muted">{{ r.item.quantity }} × {{ r.item.unitPrice | money: invoice.currency }}</small>
            </span>
            <span role="cell" class="num">{{ net(r.item) | money: invoice.currency }}</span>
            <span role="cell">
              <select class="in" [value]="r.mode" (change)="setMode(i, $any($event.target).value)" [attr.aria-label]="'Credit by, ' + r.item.itemName">
                <option value="quantity">Quantity</option>
                <option value="amount">Amount</option>
              </select>
            </span>
            <span role="cell">
              <input
                class="in num"
                inputmode="decimal"
                [placeholder]="r.mode === 'quantity' ? 'Qty' : '0.00'"
                [value]="r.value"
                (input)="setValue(i, $any($event.target).value)"
                [attr.aria-label]="'Credit for ' + r.item.itemName"
              />
            </span>
          </div>
        }
      </div>

      <div class="form-grid gap-top">
        <div class="field span-2">
          <label for="cn-reason">Reason <span class="req">*</span></label>
          <input id="cn-reason" maxlength="500" placeholder="e.g. 10 chairs returned unused" [value]="reason()" (input)="reason.set($any($event.target).value)" />
        </div>
        <div class="field">
          <label for="cn-date">Credit note date</label>
          <input id="cn-date" type="date" [value]="issueDate()" (change)="issueDate.set($any($event.target).value)" />
          <small class="hint">Blank: today.</small>
        </div>
      </div>

      <div class="cn__actions">
        <button type="button" class="btn-ghost" (click)="ref.close()">Cancel</button>
        <button type="button" class="btn-gold" [disabled]="saving() || !canSubmit()" (click)="submit()">
          {{ saving() ? 'Issuing…' : 'Issue credit note' }}
        </button>
      </div>
    </div>
  `,
  styles: `
    .cn { padding: 24px; width: min(720px, 94vw); }
    h2 { margin: 0 0 4px; padding: 0; font-size: 1.2rem; }
    .muted { color: var(--brand-muted); font-size: 0.88rem; }
    p.muted { margin: 0 0 16px; }
    .cn__lines { max-height: 40vh; overflow: auto; }
    .cn__row {
      display: grid; grid-template-columns: minmax(0, 1fr) 110px 120px 110px; gap: 10px; align-items: center;
      padding: 8px 0; border-bottom: 1px solid #f0ebe0;
    }
    .cn__row > span:first-child { display: flex; flex-direction: column; min-width: 0; }
    .cn__row--head { font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.4px; color: var(--brand-muted); }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .in {
      width: 100%; padding: 7px 9px; border: 1.5px solid #e4ddcd; border-radius: 8px;
      font-family: var(--font-body); font-size: 0.9rem; background: #fff;
    }
    .in:focus { outline: none; border-color: var(--brand-gold); }
    .cn__actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 20px; }
  `,
})
export class CreditNoteDialogComponent {
  private readonly api = inject(InvoicesApi);
  protected readonly ref = inject(MatDialogRef<CreditNoteDialogComponent, CreditNote>);
  protected readonly invoice = inject<InvoiceDetail>(MAT_DIALOG_DATA);

  protected readonly rows = signal<Row[]>(this.invoice.items.map((item) => ({ item, mode: 'quantity', value: '' })));
  protected readonly reason = signal('');
  protected readonly issueDate = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  private readonly request = computed(() => creditNoteInput(this.reason(), this.issueDate(), this.rows()));
  protected readonly canSubmit = computed(() => {
    const r = this.request();
    return !!r && !!r.reason && r.lines.length > 0;
  });

  /** The line's amount after discounts, before tax: the most that can be credited on it. */
  protected net(item: InvoiceItem): string {
    return subtractMoney(item.lineTotal, item.invoiceDiscountShare);
  }

  setMode(i: number, mode: Mode): void {
    this.rows.update((rows) => rows.map((r, j) => (j === i ? { ...r, mode, value: '' } : r)));
  }

  setValue(i: number, value: string): void {
    this.rows.update((rows) => rows.map((r, j) => (j === i ? { ...r, value } : r)));
  }

  submit(): void {
    const body = this.request();
    if (!body) {
      this.error.set('Quantities are positive with at most 3 decimals; amounts at most 2 decimals.');
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    this.api.createCreditNote(this.invoice.id, body).subscribe({
      next: (note) => this.ref.close(note),
      error: (err) => {
        this.saving.set(false);
        const { message, details } = describeHttpError(err);
        this.error.set(details?.length ? `${message}: ${details.map((d) => d.message).join('; ')}` : message);
      },
    });
  }
}
