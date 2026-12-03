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
import { CreditNote, DISPLAY_STATUS, InvoiceDetail, InvoiceHistoryAction } from '../../../../core/api/invoices.models';
import { AuthService } from '../../../../core/auth/auth.service';
import { ConfirmService } from '../../../../shared/components/confirm-dialog/confirm-dialog';
import { DayjsDatePipe } from '../../../../shared/pipes/dayjs-date.pipe';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { TrimZerosPipe } from '../../../../shared/pipes/trim-zeros.pipe';
import { CreditNoteDialogComponent } from './credit-note-dialog';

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

  readonly id = input.required<string>();

  protected readonly badge = DISPLAY_STATUS;
  protected readonly historyLabel = HISTORY_LABEL;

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
      .askReason({
        title: `Cancel ${inv.invoiceNumber}?`,
        message: 'The invoice stays on record, marked cancelled, and no longer counts as owed. Its number is not reused.',
        confirmText: 'Cancel invoice',
        cancelText: 'Keep it',
        danger: true,
        reasonLabel: 'Reason',
        reasonPlaceholder: 'e.g. Event called off by the customer',
      })
      .pipe(switchMap((reason) => (reason ? this.api.cancel(inv.id, reason) : EMPTY)))
      .subscribe((cancelled) => {
        this.toastr.success(`Invoice ${cancelled.invoiceNumber} cancelled.`);
        this.invoice.set(cancelled);
        this.history.reload();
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
}
