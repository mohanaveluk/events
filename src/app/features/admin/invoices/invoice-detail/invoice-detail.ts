import { DatePipe, LowerCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { EMPTY, filter, Observable, switchMap } from 'rxjs';

import { describeHttpError } from '../../../../core/api/api.models';
import { InvoicesApi } from '../../../../core/api/invoices.api';
import { describeBlobError, formatBytes, openFile, saveFile } from '../../../../core/api/download';
import {
  ATTACHMENT_ACCEPT,
  CreditNote,
  CreditNoteSummary,
  DISPLAY_STATUS,
  EMAIL_STATUS,
  EMAIL_TEMPLATE_LABEL,
  InvoiceDetail,
  InvoiceHistoryAction,
  MAX_ATTACHMENT_BYTES,
  StoredDocument,
} from '../../../../core/api/invoices.models';
import { AuthService } from '../../../../core/auth/auth.service';
import { ConfirmService } from '../../../../shared/components/confirm-dialog/confirm-dialog';
import { DayjsDatePipe } from '../../../../shared/pipes/dayjs-date.pipe';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { TrimZerosPipe } from '../../../../shared/pipes/trim-zeros.pipe';
import { PaymentsApi } from '../../../../core/api/payments.api';
import { ADJUSTMENT_LABEL, METHOD_LABEL, Payment, PAYMENT_STATUS, TRANSACTION_STATUS, TransactionStatus } from '../../../../core/api/payments.models';
import { PaymentActions } from '../../payments/payment-actions';
import { availableToPay } from '../../payments/payment-dialogs';
import { CreditNoteDialogComponent } from './credit-note-dialog';
import { SendEmailData, SendEmailDialogComponent, SendEmailResult } from './send-email-dialog';

export const HISTORY_LABEL: Record<InvoiceHistoryAction, string> = {
  ISSUED: 'Issued',
  CANCELLED: 'Cancelled',
  REVISION_STARTED: 'Revision started',
  VOIDED: 'Voided (replaced by a revision)',
  CREDIT_NOTE_ISSUED: 'Credit note issued',
};

const AUDIT_LABEL: Record<string, string> = {
  CREATE: 'Draft created',
  UPDATE: 'Draft saved',
  DELETE: 'Draft deleted',
};

@Component({
  selector: 'app-invoice-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatMenuModule, MoneyPipe, DayjsDatePipe, DatePipe, LowerCasePipe, TrimZerosPipe],
  templateUrl: './invoice-detail.html',
  styleUrls: ['../../back-office.scss', '../invoices.scss', './invoice-detail.scss'],
})
export class InvoiceDetailComponent {
  private readonly api = inject(InvoicesApi);
  private readonly router = inject(Router);
  private readonly confirm = inject(ConfirmService);
  private readonly toastr = inject(ToastrService);
  private readonly dialog = inject(MatDialog);
  protected readonly auth = inject(AuthService);
  private readonly paymentsApi = inject(PaymentsApi);
  private readonly paymentActions = inject(PaymentActions);

  readonly id = input.required<string>();

  protected readonly badge = DISPLAY_STATUS;
  protected readonly historyLabel = HISTORY_LABEL;
  protected readonly emailStatus = EMAIL_STATUS;
  protected readonly templateLabel = EMAIL_TEMPLATE_LABEL;
  protected readonly accept = ATTACHMENT_ACCEPT;
  protected readonly formatBytes = formatBytes;
  protected readonly paymentStatus = PAYMENT_STATUS;
  protected readonly methodLabel = METHOD_LABEL;
  protected readonly adjustmentLabel = ADJUSTMENT_LABEL;
  protected readonly txnStatus = (s: string) => TRANSACTION_STATUS[s as TransactionStatus];

  protected readonly invoice = rxResource({
    params: () => this.id(),
    stream: ({ params }) => this.api.get(params),
  });

  protected readonly busy = signal(false);
  protected readonly showHistory = signal(false);
  protected readonly history = rxResource({
    params: () => (this.showHistory() ? this.id() : undefined),
    stream: ({ params }) => this.api.history(params),
  });

  /** Emails about this invoice and its credit notes (not for drafts, which cannot be sent). */
  protected readonly emails = rxResource({
    params: () => (this.invoice.value() && !this.isDraft() ? this.id() : undefined),
    stream: ({ params }) => this.api.emails(params),
  });

  /** Uploaded attachments (generated PDFs are listed separately by the API, not here). */
  protected readonly documents = rxResource({
    params: () => this.id(),
    stream: ({ params }) => this.api.documents(params),
  });
  protected readonly attachments = computed(() => (this.documents.value() ?? []).filter((d) => d.docType === 'ATTACHMENT'));
  protected readonly pdfVersions = computed(() => (this.documents.value() ?? []).filter((d) => d.docType === 'INVOICE_PDF').length);
  protected readonly uploading = signal(false);

  /** Revisions and audit entries merged into one timeline, oldest first. */
  protected readonly timeline = computed(() => {
    const h = this.history.value();
    if (!h) return [];
    const entries = [
      ...h.revisions.map((r) => ({
        at: r.createdAt,
        label: HISTORY_LABEL[r.action] ?? r.action,
        detail: r.reason,
        by: null as string | null,
      })),
      ...h.audit
        .filter((a) => AUDIT_LABEL[a.action])
        .map((a) => ({ at: a.createdAt, label: AUDIT_LABEL[a.action], detail: null as string | null, by: a.userName })),
    ];
    return entries.sort((a, b) => a.at.localeCompare(b.at));
  });

  /** Payments of the invoice (ADMIN; drafts have none). */
  protected readonly payments = rxResource({
    params: () => (this.auth.isAdmin() && this.invoice.value() && !this.isDraft() ? this.id() : undefined),
    stream: ({ params }) => this.paymentsApi.forInvoice(params),
  });
  /** What can still be recorded: the balance less pending payments. */
  protected readonly available = computed(() => {
    const inv = this.invoice.value();
    return inv ? availableToPay(inv.balanceDue, this.payments.value() ?? []) : '0.00';
  });
  protected readonly canRecordPayment = computed(
    () => this.isIssued() && this.auth.isAdmin() && this.available() !== '0.00' && this.invoice.value()?.transaction?.status !== 'CLOSED',
  );
  protected readonly isClosed = computed(() => this.invoice.value()?.transaction?.status === 'CLOSED');
  /** Credits exceed what is still owed: this much is due back to the customer. */
  protected readonly refundDue = computed(() => {
    const b = this.invoice.value()?.balanceDue ?? '0.00';
    return b.startsWith('-') ? b.slice(1) : null;
  });

  protected readonly isDraft = computed(() => this.invoice.value()?.status === 'DRAFT');
  protected readonly isIssued = computed(() => this.invoice.value()?.status === 'ISSUED');
  /** An unissued revision of this invoice, if one was started. */
  protected readonly openRevision = computed(() => this.invoice.value()?.revisions.find((r) => r.status === 'DRAFT') ?? null);

  /** The issued revision that replaced a void invoice. */
  protected readonly replacement = computed(() => this.invoice.value()?.revisions.find((r) => r.status === 'ISSUED') ?? null);

  protected readonly billToAddress = computed(() => {
    const i = this.invoice.value();
    if (!i) return '';
    const cityLine = [i.billToCity, [i.billToState, i.billToPostalCode].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    return [i.billToAddressLine1, i.billToAddressLine2, cityLine, i.billToCountry].filter(Boolean).join('\n');
  });

  /** Runs an action with the page busy. `quiet` requests skip the global error toast, so one is shown here. */
  private run<T>(request: Observable<T>, done: (result: T) => void, quiet = false): void {
    this.busy.set(true);
    request.subscribe({
      next: (r) => {
        this.busy.set(false);
        done(r);
      },
      error: (err) => {
        this.busy.set(false);
        if (quiet) this.toastr.error(describeHttpError(err).message);
      },
    });
  }

  issue(inv: InvoiceDetail): void {
    this.confirm
      .ask({
        title: 'Issue this invoice?',
        message: `It gets its invoice number and can no longer be edited. Total ${new MoneyPipe().transform(inv.grandTotal, inv.currency)}.`,
        confirmText: 'Issue invoice',
        icon: 'task_alt',
      })
      .pipe(filter(Boolean))
      .subscribe(() =>
        this.run(this.api.issue(inv.id), (issued) => {
          this.toastr.success(`Invoice ${issued.invoiceNumber} issued.`);
          this.invoice.set(issued);
          this.history.reload();
        }, true),
      );
  }

  remove(inv: InvoiceDetail): void {
    this.confirm
      .ask({
        title: 'Delete this draft?',
        message: `The draft for ${inv.billToName} will be deleted. This cannot be undone.`,
        confirmText: 'Delete draft',
        danger: true,
      })
      .pipe(filter(Boolean))
      .subscribe(() =>
        this.run(this.api.remove(inv.id), () => {
          this.toastr.success('Draft deleted.');
          this.router.navigate(['/admin/invoices']);
        }),
      );
  }

  duplicate(inv: InvoiceDetail): void {
    this.run(this.api.duplicate(inv.id), (copy) => {
      this.toastr.success('Copied into a new draft.');
      this.router.navigate(['/admin/invoices', copy.id, 'edit']);
    });
  }

  cancel(inv: InvoiceDetail): void {
    this.confirm
      .askReasonWithCheck({
        title: `Cancel ${inv.invoiceNumber}?`,
        message: 'The invoice stays on record, marked cancelled, and no longer counts as owed. Its number is not reused.',
        confirmText: 'Cancel invoice',
        cancelText: 'Keep it',
        danger: true,
        reasonLabel: 'Reason',
        reasonPlaceholder: 'e.g. Event called off by the customer',
        ...(inv.billToEmail
          ? { checkLabel: 'Email the customer', checkHint: `A cancellation notice goes to ${inv.billToEmail}.`, checked: true }
          : {}),
      })
      .pipe(switchMap((r) => (r ? this.api.cancel(inv.id, r.reason, r.checked) : EMPTY)))
      .subscribe((res) => {
        // The message says whether the customer was emailed (a mail problem never undoes the cancel).
        if (/failed|turned off/i.test(res.message)) this.toastr.warning(res.message);
        else this.toastr.success(res.message);
        this.invoice.set(res.data);
        this.history.reload();
        this.emails.reload();
        this.documents.reload();
      });
  }

  revise(inv: InvoiceDetail): void {
    const open = this.openRevision();
    if (open) {
      this.router.navigate(['/admin/invoices', open.id, 'edit']);
      return;
    }
    this.confirm
      .askReason({
        title: `Revise ${inv.invoiceNumber}?`,
        message: `A draft copy is created for you to correct. When you issue it, ${inv.invoiceNumber} is voided and replaced.`,
        confirmText: 'Start revision',
        icon: 'edit_note',
        reasonLabel: 'What needs correcting?',
        reasonPlaceholder: 'e.g. Wrong delivery date and chair count',
      })
      .pipe(switchMap((reason) => (reason ? this.api.revise(inv.id, reason) : EMPTY)))
      .subscribe((draft) => {
        this.toastr.success('Revision draft created.');
        this.router.navigate(['/admin/invoices', draft.id, 'edit']);
      });
  }

  creditNote(inv: InvoiceDetail): void {
    this.dialog
      .open<CreditNoteDialogComponent, InvoiceDetail, CreditNote>(CreditNoteDialogComponent, {
        data: inv,
        autoFocus: 'first-tabbable',
      })
      .afterClosed()
      .pipe(filter((n): n is CreditNote => !!n))
      .subscribe((note) => {
        this.toastr.success(`Credit note ${note.creditNoteNumber} issued for ${new MoneyPipe().transform(note.total, note.currency)}.`);
        this.invoice.reload();
        this.history.reload();
      });
  }

  // --- Payments (ADMIN) ---------------------------------------------------------------------

  private afterPayment = (changed: boolean): void => {
    if (!changed) return;
    this.invoice.reload();
    this.payments.reload();
    this.emails.reload();
    if (this.showHistory()) this.history.reload();
  };

  recordPayment(inv: InvoiceDetail): void {
    this.paymentActions
      .record({ invoiceId: inv.id, invoiceNumber: inv.invoiceNumber ?? '', currency: inv.currency, available: this.available(), billToEmail: inv.billToEmail })
      .subscribe(this.afterPayment);
  }

  confirmPayment(p: Payment, inv: InvoiceDetail): void {
    this.paymentActions.confirmReceived(p, inv.billToEmail).subscribe(this.afterPayment);
  }

  markNotReceived(p: Payment, action: 'FAILED' | 'CANCELLED'): void {
    this.paymentActions.markNotReceived(p, action).subscribe(this.afterPayment);
  }

  refundPayment(p: Payment, inv: InvoiceDetail): void {
    const due = this.refundDue();
    const suggested = due && Number(due) <= Number(p.refundable) ? due : null;
    this.paymentActions.refund(p, inv.billToEmail, suggested).subscribe(this.afterPayment);
  }

  /** Refunds what is due back from the newest payment that can cover it. */
  refundDueAmount(inv: InvoiceDetail): void {
    const due = this.refundDue();
    const list = [...(this.payments.value() ?? [])].reverse();
    const p = list.find((x) => x.status === 'RECEIVED' && due && Number(x.refundable) >= Number(due)) ?? list.find((x) => x.status === 'RECEIVED' && x.refundable !== '0.00');
    if (p) this.refundPayment(p, inv);
  }

  receipt(p: Payment): void {
    this.paymentActions.receipt(p);
  }

  emailReceipt(p: Payment, inv: InvoiceDetail): void {
    this.paymentActions.emailReceipt(p, inv.billToEmail).subscribe((attempted) => attempted && this.emails.reload());
  }

  // --- PDF, email and attachments ----------------------------------------------------------------

  /** Downloads the PDF; `open` shows it in a new tab instead (for printing). */
  pdf(inv: InvoiceDetail, open = false): void {
    this.busy.set(true);
    this.api.pdf(inv.id).subscribe({
      next: (res) => {
        this.busy.set(false);
        const name = `${inv.invoiceNumber ?? 'draft-invoice'}.pdf`;
        if (open) openFile(res, name);
        else saveFile(res, name);
        if (!this.isDraft()) this.documents.reload();
      },
      error: async (err) => {
        this.busy.set(false);
        this.toastr.error(await describeBlobError(err));
      },
    });
  }

  email(inv: InvoiceDetail, reminder = false): void {
    this.openEmailDialog({
      target: 'INVOICE',
      id: inv.id,
      number: inv.invoiceNumber ?? '',
      defaultTo: inv.billToEmail,
      allowReminder: inv.status === 'ISSUED',
      reminder: reminder || inv.isOverdue,
      cancelled: inv.status === 'CANCELLED',
    });
  }

  emailCreditNote(inv: InvoiceDetail, note: CreditNoteSummary): void {
    this.openEmailDialog({
      target: 'CREDIT_NOTE',
      id: note.id,
      number: note.creditNoteNumber,
      defaultTo: inv.billToEmail,
      allowReminder: false,
    });
  }

  private openEmailDialog(data: SendEmailData): void {
    this.dialog
      .open<SendEmailDialogComponent, SendEmailData, SendEmailResult>(SendEmailDialogComponent, { data, autoFocus: 'first-tabbable' })
      .afterClosed()
      .subscribe((r) => {
        if (r?.sent) {
          this.toastr.success(`Emailed to ${r.sent.to.join(', ')}.`);
          this.invoice.reload();
        }
        if (r?.attempted) {
          this.emails.reload();
          this.documents.reload();
        }
      });
  }

  creditNotePdf(note: CreditNoteSummary): void {
    this.api.creditNotePdf(note.id).subscribe({
      next: (res) => saveFile(res, `${note.creditNoteNumber}.pdf`),
      error: async (err) => this.toastr.error(await describeBlobError(err)),
    });
  }

  upload(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (file.size > MAX_ATTACHMENT_BYTES) {
      this.toastr.error('Files can be at most 10 MB.');
      return;
    }
    this.uploading.set(true);
    this.api.upload(this.id(), file, null).subscribe({
      next: (d) => {
        this.uploading.set(false);
        this.toastr.success(`${d.fileName} attached.`);
        this.documents.reload();
      },
      error: (err) => {
        this.uploading.set(false);
        this.toastr.error(describeHttpError(err).message);
      },
    });
  }

  download(d: StoredDocument): void {
    this.api.download(d.id).subscribe({
      next: (res) => saveFile(res, d.fileName),
      error: async (err) => this.toastr.error(await describeBlobError(err)),
    });
  }

  removeAttachment(d: StoredDocument): void {
    this.confirm
      .ask({ title: `Delete ${d.fileName}?`, message: 'The attachment is removed from this invoice.', confirmText: 'Delete', danger: true })
      .pipe(
        filter(Boolean),
        switchMap(() => this.api.removeDocument(d.id)),
      )
      .subscribe(() => {
        this.toastr.success('Attachment deleted.');
        this.documents.reload();
      });
  }
}
