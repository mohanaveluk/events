import { inject, Injectable } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ToastrService } from 'ngx-toastr';
import { EMPTY, map, Observable, switchMap, tap } from 'rxjs';

import { ApiResponse, describeHttpError } from '../../../core/api/api.models';
import { describeBlobError, saveFile } from '../../../core/api/download';
import { PaymentsApi } from '../../../core/api/payments.api';
import { Payment } from '../../../core/api/payments.models';
import { ConfirmService } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { SendEmailData, SendEmailDialogComponent, SendEmailResult } from '../invoices/invoice-detail/send-email-dialog';
import { RecordPaymentData, RecordPaymentDialogComponent, RefundData, RefundDialogComponent } from './payment-dialogs';

/**
 * Payment actions shared by the invoice, payments and transaction pages. Each returns an
 * observable that emits true once something changed (so the page reloads), and shows the
 * outcome itself: the API's message says whether an email went out.
 */
@Injectable({ providedIn: 'root' })
export class PaymentActions {
  private readonly api = inject(PaymentsApi);
  private readonly dialog = inject(MatDialog);
  private readonly confirm = inject(ConfirmService);
  private readonly toastr = inject(ToastrService);

  record(data: RecordPaymentData): Observable<boolean> {
    return this.dialog
      .open<RecordPaymentDialogComponent, RecordPaymentData, ApiResponse<Payment>>(RecordPaymentDialogComponent, {
        data,
        autoFocus: 'first-tabbable',
      })
      .afterClosed()
      .pipe(map((r) => this.done(r)));
  }

  refund(payment: Payment, billToEmail: string | null, suggested: string | null = null): Observable<boolean> {
    return this.dialog
      .open<RefundDialogComponent, RefundData, ApiResponse<Payment>>(RefundDialogComponent, {
        data: { payment, billToEmail, suggested },
        autoFocus: 'first-tabbable',
      })
      .afterClosed()
      .pipe(map((r) => this.done(r)));
  }

  confirmReceived(p: Payment, billToEmail: string | null): Observable<boolean> {
    const amount = new MoneyPipe().transform(p.amount, p.currency);
    const ask = billToEmail
      ? this.confirm
          .askWithCheck({
            title: `Confirm ${p.paymentNumber}?`,
            message: `${amount} was received (the check cleared, the transfer arrived). A receipt number is assigned.`,
            confirmText: 'Confirm payment',
            icon: 'task_alt',
            checkLabel: 'Email the receipt',
            checkHint: `To ${billToEmail}.`,
            checked: true,
          })
          .pipe(map((r) => (r ? { notify: r.checked } : null)))
      : this.confirm
          .ask({
            title: `Confirm ${p.paymentNumber}?`,
            message: `${amount} was received. A receipt number is assigned.`,
            confirmText: 'Confirm payment',
            icon: 'task_alt',
          })
          .pipe(map((ok) => (ok ? { notify: false } : null)));
    return ask.pipe(
      switchMap((r) => (r ? this.api.adjust(p.id, 'CONFIRM', null, r.notify) : EMPTY)),
      map((r) => this.done(r)),
      this.catchToast(),
    );
  }

  /** FAILED (bounced, declined) or CANCELLED (entered by mistake), with a reason. */
  markNotReceived(p: Payment, action: 'FAILED' | 'CANCELLED'): Observable<boolean> {
    const received = p.status === 'RECEIVED';
    return this.confirm
      .askReason({
        title: action === 'FAILED' ? `Mark ${p.paymentNumber} as failed?` : `Cancel ${p.paymentNumber}?`,
        message: received
          ? 'The payment is reversed: it stays on record, no longer counts toward the invoice, and the balance goes back up.'
          : 'The pending payment stays on record and will not count toward the invoice.',
        confirmText: action === 'FAILED' ? 'Mark as failed' : 'Cancel payment',
        cancelText: 'Keep it',
        danger: true,
        reasonLabel: 'Reason',
        reasonPlaceholder: action === 'FAILED' ? 'e.g. Check bounced' : 'e.g. Recorded twice',
      })
      .pipe(
        switchMap((reason) => (reason ? this.api.adjust(p.id, action, reason) : EMPTY)),
        map((r) => this.done(r)),
        this.catchToast(),
      );
  }

  receipt(p: Payment): void {
    this.api.receipt(p.id).subscribe({
      next: (res) => saveFile(res, `${p.receiptNumber ?? p.paymentNumber}.pdf`),
      error: async (err) => this.toastr.error(await describeBlobError(err)),
    });
  }

  emailReceipt(p: Payment, billToEmail: string | null): Observable<boolean> {
    return this.dialog
      .open<SendEmailDialogComponent, SendEmailData, SendEmailResult>(SendEmailDialogComponent, {
        data: { target: 'RECEIPT', id: p.id, number: p.receiptNumber ?? p.paymentNumber, defaultTo: billToEmail, allowReminder: false },
        autoFocus: 'first-tabbable',
      })
      .afterClosed()
      .pipe(
        tap((r) => r?.sent && this.toastr.success(`Receipt emailed to ${r.sent.to.join(', ')}.`)),
        map((r) => !!r?.attempted),
      );
  }

  /** Toasts the API's message (a warning when an email could not go out); true when something changed. */
  private done(r: ApiResponse<Payment> | undefined | null): boolean {
    if (!r) return false;
    if (/could not|turned off|no email address/i.test(r.message)) this.toastr.warning(r.message);
    else this.toastr.success(r.message);
    return true;
  }

  private catchToast() {
    return (source: Observable<boolean>) =>
      new Observable<boolean>((sub) =>
        source.subscribe({
          next: (v) => sub.next(v),
          error: (err) => {
            this.toastr.error(describeHttpError(err).message);
            sub.complete();
          },
          complete: () => sub.complete(),
        }),
      );
  }
}

