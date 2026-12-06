import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';

import { ApiResponse, describeHttpError } from '../../../../core/api/api.models';
import { TransactionsApi } from '../../../../core/api/payments.api';
import { TransactionDetail } from '../../../../core/api/payments.models';

export interface CloseTransactionData {
  transaction: TransactionDetail;
  billToEmail: string | null;
}

/** Closes a settled order after the ADMIN confirms the administrative checks. */
@Component({
  selector: 'app-close-transaction-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatDialogModule],
  styleUrls: ['../../back-office.scss'],
  template: `
    <div class="ct">
      <h2 mat-dialog-title>Close {{ t.transactionNumber }}?</h2>
      <p class="muted">
        Closing locks the order: its invoices and payments can't change until an administrator reopens it.
        Nothing is deleted or altered.
      </p>

      <ul class="ct__checks">
        @for (c of t.closeChecks; track c.code) {
          <li><span class="material-icons ok" aria-hidden="true">check_circle</span>{{ c.label }}</li>
        }
      </ul>

      @if (error(); as message) {
        <div class="alert alert--error" role="alert">
          <span class="material-icons" aria-hidden="true">error_outline</span>{{ message }}
        </div>
      }

      <label class="check">
        <input type="checkbox" [checked]="checked()" (change)="checked.set($any($event.target).checked)" />
        <span>
          I have completed the administrative checks
          <small class="muted">Items returned or collected, no open disputes, nothing left to do for this order.</small>
        </span>
      </label>
      <div class="field">
        <label for="ct-notes">Closing notes</label>
        <textarea id="ct-notes" rows="3" maxlength="1000" placeholder="Optional" [value]="notes()" (input)="notes.set($any($event.target).value)"></textarea>
      </div>
      @if (data.billToEmail) {
        <label class="check">
          <input type="checkbox" [checked]="notify()" (change)="notify.set($any($event.target).checked)" />
          <span>Send a paid-in-full thank-you to {{ data.billToEmail }}</span>
        </label>
      }

      <div class="ct__actions">
        <button type="button" class="btn-ghost" (click)="ref.close()">Cancel</button>
        <button type="button" class="btn-gold" [disabled]="!checked() || saving()" (click)="save()">
          <span class="material-icons" aria-hidden="true">lock</span> {{ saving() ? 'Closing…' : 'Close transaction' }}
        </button>
      </div>
    </div>
  `,
  styles: `
    .ct { padding: 24px; width: min(560px, 94vw); }
    h2 { margin: 0 0 4px; padding: 0; font-size: 1.2rem; }
    p.muted { margin: 0 0 14px; color: var(--brand-muted); font-size: 0.88rem; }
    .ct__checks { list-style: none; margin: 0 0 16px; padding: 0; display: grid; gap: 6px; font-size: 0.88rem; }
    .ct__checks li { display: flex; gap: 8px; align-items: center; }
    .ct__checks .ok { color: #22693b; font-size: 18px; }
    .check { display: flex; gap: 8px; align-items: flex-start; font-size: 0.9rem; cursor: pointer; margin: 10px 0; }
    .check input { margin-top: 3px; accent-color: var(--brand-gold); }
    .check small { display: block; }
    .ct__actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 18px; }
    .ct__actions .material-icons { font-size: 18px; vertical-align: -4px; }
  `,
})
export class CloseTransactionDialogComponent {
  private readonly api = inject(TransactionsApi);
  protected readonly data = inject<CloseTransactionData>(MAT_DIALOG_DATA);
  protected readonly ref = inject(MatDialogRef<CloseTransactionDialogComponent, ApiResponse<TransactionDetail>>);
  protected readonly t = this.data.transaction;

  protected readonly checked = signal(false);
  protected readonly notes = signal('');
  protected readonly notify = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  save(): void {
    if (!this.checked()) return;
    this.saving.set(true);
    this.error.set(null);
    this.api.close(this.t.id, this.notes().trim() || null, this.notify()).subscribe({
      next: (r) => this.ref.close(r),
      error: (err) => {
        this.saving.set(false);
        this.error.set(describeHttpError(err).message);
      },
    });
  }
}
