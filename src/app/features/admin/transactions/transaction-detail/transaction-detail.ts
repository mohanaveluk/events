import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { EMPTY, filter, switchMap } from 'rxjs';

import { ApiResponse, describeHttpError } from '../../../../core/api/api.models';
import { describeBlobError, formatBytes, saveFile } from '../../../../core/api/download';
import { InvoicesApi } from '../../../../core/api/invoices.api';
import { DISPLAY_STATUS, StoredDocument } from '../../../../core/api/invoices.models';
import { TransactionsApi } from '../../../../core/api/payments.api';
import {
  ADJUSTMENT_LABEL,
  DOC_TYPE_LABEL,
  METHOD_LABEL,
  Payment,
  PAYMENT_STATUS,
  TRANSACTION_STATUS,
  TransactionDetail,
  TransactionHistoryEntry,
} from '../../../../core/api/payments.models';
import { ConfirmService } from '../../../../shared/components/confirm-dialog/confirm-dialog';
import { DayjsDatePipe } from '../../../../shared/pipes/dayjs-date.pipe';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { PaymentActions } from '../../payments/payment-actions';
import { availableToPay } from '../../payments/payment-dialogs';
import { paidPercent } from '../transaction-list/transaction-list';
import { CloseTransactionData, CloseTransactionDialogComponent } from './close-transaction-dialog';

export const HISTORY_ICON: Record<TransactionHistoryEntry['kind'], string> = {
  TRANSACTION: 'assignment',
  INVOICE: 'receipt_long',
  PAYMENT: 'payments',
  ADJUSTMENT: 'undo',
  CREDIT_NOTE: 'receipt',
  EMAIL: 'mail',
};

/** One order (ADMIN): figures, invoices, payments, documents, full history; close and reopen. */
@Component({
  selector: 'app-transaction-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MoneyPipe, DayjsDatePipe, DatePipe],
  templateUrl: './transaction-detail.html',
  styleUrls: [
    '../../back-office.scss',
    '../../invoices/invoices.scss',
    '../../invoices/invoice-detail/invoice-detail.scss',
    '../transactions.scss',
  ],
})
export class TransactionDetailComponent {
  private readonly api = inject(TransactionsApi);
  private readonly invoicesApi = inject(InvoicesApi);
  private readonly dialog = inject(MatDialog);
  private readonly confirm = inject(ConfirmService);
  private readonly toastr = inject(ToastrService);
  private readonly payments = inject(PaymentActions);

  readonly id = input.required<string>();

  protected readonly statusInfo = TRANSACTION_STATUS;
  protected readonly invoiceBadge = DISPLAY_STATUS;
  protected readonly paymentStatus = PAYMENT_STATUS;
  protected readonly methodLabel = METHOD_LABEL;
  protected readonly adjustmentLabel = ADJUSTMENT_LABEL;
  protected readonly docLabel = DOC_TYPE_LABEL;
  protected readonly historyIcon = HISTORY_ICON;
  protected readonly formatBytes = formatBytes;
  protected readonly paidPercent = paidPercent;

  protected readonly txn = rxResource({
    params: () => this.id(),
    stream: ({ params }) => this.api.get(params),
  });
  protected readonly history = rxResource({
    params: () => this.id(),
    stream: ({ params }) => this.api.history(params),
  });
  /** Bill-to email of the current invoice, for receipts and the closing email. */
  private readonly current = rxResource({
    params: () => this.txn.value()?.invoiceId ?? undefined,
    stream: ({ params }) => this.invoicesApi.get(params),
  });
  protected readonly billToEmail = computed(() => this.current.value()?.billToEmail ?? null);

  protected readonly isClosed = computed(() => this.txn.value()?.status === 'CLOSED');
  protected readonly currentInvoice = computed(() => this.txn.value()?.invoices.find((i) => i.isCurrent) ?? null);
  protected readonly available = computed(() => {
    const t = this.txn.value();
    const inv = this.currentInvoice();
    if (!t || !inv) return '0.00';
    return availableToPay(inv.balanceDue, t.payments.filter((p) => p.invoiceId === inv.id));
  });
  protected readonly canRecordPayment = computed(
    () => !this.isClosed() && this.currentInvoice()?.status === 'ISSUED' && this.available() !== '0.00',
  );
  protected readonly busy = signal(false);

  private reload = (changed: boolean | unknown = true): void => {
    if (changed === false) return;
    this.txn.reload();
    this.history.reload();
    this.current.reload();
  };

  close(t: TransactionDetail): void {
    this.dialog
      .open<CloseTransactionDialogComponent, CloseTransactionData, ApiResponse<TransactionDetail>>(CloseTransactionDialogComponent, {
        data: { transaction: t, billToEmail: this.billToEmail() },
        autoFocus: 'first-tabbable',
      })
      .afterClosed()
      .pipe(filter((r): r is ApiResponse<TransactionDetail> => !!r))
      .subscribe((r) => {
        if (/could not|turned off|no email address/i.test(r.message)) this.toastr.warning(r.message);
        else this.toastr.success(r.message);
        this.txn.set(r.data);
        this.history.reload();
      });
  }

  reopen(t: TransactionDetail): void {
    this.confirm
      .askReason({
        title: `Reopen ${t.transactionNumber}?`,
        message: 'Its invoices and payments can be changed again. The reopening is recorded with your reason.',
        confirmText: 'Reopen',
        icon: 'lock_open',
        reasonLabel: 'Why is it being reopened?',
        reasonPlaceholder: 'e.g. Customer disputed a charge',
      })
      .pipe(switchMap((reason) => (reason ? this.api.reopen(t.id, reason) : EMPTY)))
      .subscribe({
        next: (r) => {
          this.toastr.success(r.message);
          this.txn.set(r.data);
          this.history.reload();
        },
        error: (err) => this.toastr.error(describeHttpError(err).message),
      });
  }

  recordPayment(t: TransactionDetail): void {
    const inv = this.currentInvoice();
    if (!inv) return;
    this.payments
      .record({ invoiceId: inv.id, invoiceNumber: inv.invoiceNumber ?? '', currency: t.currency, available: this.available(), billToEmail: this.billToEmail() })
      .subscribe(this.reload);
  }

  receipt(p: Payment): void {
    this.payments.receipt(p);
  }

  download(d: StoredDocument): void {
    this.invoicesApi.download(d.id).subscribe({
      next: (res) => saveFile(res, d.fileName),
      error: async (err) => this.toastr.error(await describeBlobError(err)),
    });
  }
}
