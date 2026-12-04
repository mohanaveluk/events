import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { Observable } from 'rxjs';

import { ApiResponse, describeHttpError } from '../../../../core/api/api.models';
import { InvoicesApi } from '../../../../core/api/invoices.api';
import { PaymentsApi } from '../../../../core/api/payments.api';
import { EmailLog, SendEmailInput } from '../../../../core/api/invoices.models';

export interface SendEmailData {
  /** What is sent: the invoice (or a reminder about it), a credit note, or a payment receipt. */
  target: 'INVOICE' | 'CREDIT_NOTE' | 'RECEIPT';
  id: string;
  /** Shown in the title, e.g. PALMO-2026-000001. */
  number: string;
  defaultTo: string | null;
  /** Offer the reminder option (issued invoices). */
  allowReminder: boolean;
  /** Start on the reminder (e.g. an overdue invoice). */
  reminder?: boolean;
  /** For a cancelled invoice, the email is the cancellation notice. */
  cancelled?: boolean;
}

/** What the page needs to know after the dialog closes. */
export interface SendEmailResult {
  /** Set when the email was accepted by the mail server. */
  sent: EmailLog | null;
  /** True when an attempt was made (sent, failed or skipped): the email log changed. */
  attempted: boolean;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 'a@x.com, b@y.com; c@z.com' -> ['a@x.com', 'b@y.com', 'c@z.com']. Exported for tests. */
export function splitEmails(value: string): string[] {
  return value
    .split(/[,;\s]+/)
    .map((v) => v.trim())
    .filter(Boolean);
}

/** The addresses that do not look like email addresses. */
export const invalidEmails = (list: string[]): string[] => list.filter((e) => !EMAIL.test(e));

/** Request body from the dialog fields; null when an address is malformed or no one would receive it. */
export function sendEmailInput(to: string, cc: string, message: string, kind: 'INVOICE' | 'REMINDER' | null): SendEmailInput | null {
  const toList = splitEmails(to);
  const ccList = splitEmails(cc);
  if (!toList.length || invalidEmails([...toList, ...ccList]).length || toList.length > 5 || ccList.length > 5) return null;
  return {
    to: toList,
    cc: ccList.length ? ccList : undefined,
    message: message.trim() || null,
    ...(kind ? { kind } : {}),
  };
}

/**
 * Emails an invoice (PDF attached), a payment reminder, or a credit note. The API sends
 * it and logs every attempt; this dialog only collects the recipients and a note.
 */
@Component({
  selector: 'app-send-email-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatDialogModule],
  styleUrls: ['../../back-office.scss'],
  template: `
    <div class="se">
      <h2 mat-dialog-title>{{ title() }}</h2>
      <p class="muted">{{ intro() }}</p>

      @if (error(); as message) {
        <div class="alert alert--error" role="alert">
          <span class="material-icons" aria-hidden="true">error_outline</span>{{ message }}
        </div>
      }

      @if (data.allowReminder) {
        <div class="se__kind" role="radiogroup" aria-label="What to send">
          <label [class.is-on]="kind() === 'INVOICE'">
            <input type="radio" name="kind" value="INVOICE" [checked]="kind() === 'INVOICE'" (change)="kind.set('INVOICE')" />
            Invoice
          </label>
          <label [class.is-on]="kind() === 'REMINDER'">
            <input type="radio" name="kind" value="REMINDER" [checked]="kind() === 'REMINDER'" (change)="kind.set('REMINDER')" />
            Payment reminder
          </label>
        </div>
      }

      <div class="form-grid">
        <div class="field span-2">
          <label for="se-to">To <span class="req">*</span></label>
          <input id="se-to" type="text" autocomplete="off" [value]="to()" (input)="to.set($any($event.target).value)" [class.is-invalid]="badTo()" />
          <small class="hint">Separate several addresses with commas (up to 5).</small>
        </div>
        <div class="field span-2">
          <label for="se-cc">Cc</label>
          <input id="se-cc" type="text" autocomplete="off" [value]="cc()" (input)="cc.set($any($event.target).value)" [class.is-invalid]="badCc()" />
        </div>
        <div class="field span-2">
          <label for="se-msg">Personal note</label>
          <textarea id="se-msg" rows="3" maxlength="2000" placeholder="Optional. Shown above the standard text." [value]="message()" (input)="message.set($any($event.target).value)"></textarea>
        </div>
      </div>

      <div class="se__actions">
        <button type="button" class="btn-ghost" (click)="close()">Cancel</button>
        <button type="button" class="btn-gold" [disabled]="sending() || !body()" (click)="send()">
          <span class="material-icons" aria-hidden="true">send</span> {{ sending() ? 'Sending…' : 'Send' }}
        </button>
      </div>
    </div>
  `,
  styles: `
    .se { padding: 24px; width: min(560px, 94vw); }
    h2 { margin: 0 0 4px; padding: 0; font-size: 1.2rem; }
    .muted { color: var(--brand-muted); font-size: 0.88rem; }
    p.muted { margin: 0 0 16px; }
    .se__kind { display: flex; gap: 8px; margin-bottom: 16px; }
    .se__kind label {
      display: flex; align-items: center; gap: 6px; padding: 7px 14px; border: 1.5px solid #e4ddcd;
      border-radius: 999px; cursor: pointer; font-size: 0.9rem;
    }
    .se__kind label.is-on { border-color: var(--brand-gold); background: #faf5e6; }
    .se__kind input { accent-color: var(--brand-gold); }
    .is-invalid { border-color: #c0392b !important; }
    .se__actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 20px; }
    .se__actions .material-icons { font-size: 18px; vertical-align: -4px; }
  `,
})
export class SendEmailDialogComponent {
  private readonly api = inject(InvoicesApi);
  private readonly payments = inject(PaymentsApi);
  protected readonly data = inject<SendEmailData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<SendEmailDialogComponent, SendEmailResult>);

  protected readonly kind = signal<'INVOICE' | 'REMINDER'>(this.data.reminder ? 'REMINDER' : 'INVOICE');
  protected readonly to = signal(this.data.defaultTo ?? '');
  protected readonly cc = signal('');
  protected readonly message = signal('');
  protected readonly sending = signal(false);
  protected readonly error = signal<string | null>(null);
  /** An attempt was logged even if it failed, so the page reloads its email list. */
  private attempted = false;

  protected readonly badTo = computed(() => invalidEmails(splitEmails(this.to())).length > 0);
  protected readonly badCc = computed(() => invalidEmails(splitEmails(this.cc())).length > 0);
  protected readonly body = computed(() =>
    sendEmailInput(this.to(), this.cc(), this.message(), this.data.target === 'INVOICE' ? this.kind() : null),
  );

  protected readonly title = computed(() => {
    if (this.data.target === 'CREDIT_NOTE') return `Email credit note ${this.data.number}`;
    if (this.data.target === 'RECEIPT') return `Email receipt ${this.data.number}`;
    if (this.data.cancelled) return `Email cancellation of ${this.data.number}`;
    return this.kind() === 'REMINDER' ? `Send a reminder for ${this.data.number}` : `Email invoice ${this.data.number}`;
  });

  protected readonly intro = computed(() => {
    if (this.data.target === 'CREDIT_NOTE') return 'The credit note is attached as a PDF.';
    if (this.data.target === 'RECEIPT') return 'Thanks the customer for the payment, with the receipt attached as a PDF.';
    if (this.data.cancelled) return 'Tells the customer the invoice was cancelled, with the cancelled PDF attached.';
    return this.kind() === 'REMINDER'
      ? 'A friendly reminder of the amount due (an overdue notice once past the due date), with the invoice attached.'
      : 'The invoice is attached as a PDF, with the amount due and how to pay.';
  });

  send(): void {
    const body = this.body();
    if (!body) return;
    this.sending.set(true);
    this.error.set(null);
    const request: Observable<ApiResponse<EmailLog>> =
      this.data.target === 'CREDIT_NOTE'
        ? this.api.sendCreditNote(this.data.id, body)
        : this.data.target === 'RECEIPT'
          ? this.payments.sendReceipt(this.data.id, body)
          : this.api.send(this.data.id, body);
    request.subscribe({
      next: (r) => this.ref.close({ sent: r.data, attempted: true }),
      error: (err) => {
        this.sending.set(false);
        const { message, code } = describeHttpError(err);
        if (code === 'EMAIL_DISABLED' || code === 'EMAIL_FAILED') this.attempted = true;
        this.error.set(message);
      },
    });
  }

  close(): void {
    this.ref.close({ sent: null, attempted: this.attempted });
  }
}
