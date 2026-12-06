import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { filter, switchMap } from 'rxjs';

import { RemindersApi } from '../../../core/api/admin.api';
import { DECISION_LABEL, ReminderDecision, ReminderRun } from '../../../core/api/admin.models';
import { describeHttpError } from '../../../core/api/api.models';
import { CompanySettingsApi } from '../../../core/api/master-data.api';
import { ConfirmService } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';

/** Badge tone per decision: due now, held back for a reason, or finished. */
export const DECISION_TONE: Record<ReminderDecision, 'info' | 'warn' | 'bad' | 'muted'> = {
  SEND: 'info',
  PENDING_PAYMENT: 'warn',
  NO_EMAIL: 'bad',
  RECENTLY_REMINDED: 'muted',
  LIMIT_REACHED: 'muted',
  TURNED_OFF: 'muted',
};

const PHRASE: Record<ReminderDecision, string> = {
  SEND: 'due now',
  PENDING_PAYMENT: 'with a payment pending',
  RECENTLY_REMINDED: 'reminded recently',
  NO_EMAIL: 'without an email address',
  LIMIT_REACHED: 'at the reminder limit',
  TURNED_OFF: 'with reminders off',
};

/** "3 due now, 1 without an email address": the decision counts in a fixed order. */
export function decisionSummary(counts: Partial<Record<ReminderDecision, number>>): string {
  const order: ReminderDecision[] = ['SEND', 'PENDING_PAYMENT', 'RECENTLY_REMINDED', 'NO_EMAIL', 'LIMIT_REACHED', 'TURNED_OFF'];
  const parts = order.filter((d) => counts[d]).map((d) => `${counts[d]} ${PHRASE[d]}`);
  return parts.length ? parts.join(', ') : 'nothing overdue';
}

/** Overdue invoices and their reminder schedule, with a button to send the due ones now. */
@Component({
  selector: 'app-overdue-reminders',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink, MoneyPipe, MatProgressBarModule],
  templateUrl: './overdue-reminders.html',
  styleUrls: ['../back-office.scss', '../invoices/invoices.scss'],
  styles: `
    .facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px; margin-bottom: 20px; }
    .fact { background: #fff; border-radius: 14px; box-shadow: 0 2px 12px rgba(44, 36, 22, 0.06); padding: 16px 18px; }
    .fact small { display: block; color: var(--brand-muted); font-size: 0.8rem; margin-bottom: 4px; }
    .fact strong { font-size: 1.05rem; }
    .fact p { margin: 4px 0 0; color: var(--brand-muted); font-size: 0.8rem; line-height: 1.4; }
    .on { color: #22693b; }
    .off { color: #a5342a; }
    table.plain { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
    table.plain th { text-align: left; font-weight: 600; color: var(--brand-muted); font-size: 0.8rem; padding: 10px 14px; border-bottom: 1px solid #eee6d6; white-space: nowrap; }
    table.plain td { padding: 10px 14px; border-bottom: 1px solid #f4efe4; vertical-align: top; }
    table.plain td.num, table.plain th.num { text-align: right; }
    .nowrap { white-space: nowrap; }
    .sub { display: block; color: var(--brand-muted); font-size: 0.8rem; }
    .run-result { margin-bottom: 20px; }
    .run-result ul { margin: 8px 0 0; padding-left: 20px; }
  `,
})
export class OverdueRemindersComponent {
  private readonly api = inject(RemindersApi);
  private readonly confirm = inject(ConfirmService);
  private readonly toastr = inject(ToastrService);
  private readonly companyApi = inject(CompanySettingsApi);

  protected readonly preview = rxResource({ stream: () => this.api.preview() });
  protected readonly company = rxResource({ stream: () => this.companyApi.get() });
  protected readonly currency = computed(() => this.company.value()?.currency ?? 'USD');
  protected readonly label = DECISION_LABEL;
  protected readonly tone = DECISION_TONE;
  protected readonly summary = decisionSummary;

  protected readonly running = signal(false);
  protected readonly lastResult = signal<ReminderRun | null>(null);
  protected readonly due = computed(() => this.preview.value()?.decisions.SEND ?? 0);
  protected readonly failures = computed(() => this.lastResult()?.outcomes.filter((o) => o.emailStatus === 'FAILED') ?? []);

  run(): void {
    const due = this.due();
    this.confirm
      .ask({
        title: `Send ${due} overdue ${due === 1 ? 'reminder' : 'reminders'} now?`,
        message:
          'Each customer whose reminder is due gets the overdue reminder email with the invoice PDF. Invoices reminded recently, with a payment pending, or without an email address are skipped.',
        confirmText: 'Send reminders',
        icon: 'notifications_active',
      })
      .pipe(
        filter(Boolean),
        switchMap(() => {
          this.running.set(true);
          return this.api.run();
        }),
      )
      .subscribe({
        next: (r) => {
          this.running.set(false);
          this.lastResult.set(r);
          if (r.failed) this.toastr.warning(`${r.sent} sent, ${r.failed} failed.`);
          else this.toastr.success(r.sent ? `${r.sent} ${r.sent === 1 ? 'reminder' : 'reminders'} sent.` : 'No reminders were due.');
          this.preview.reload();
        },
        error: (err) => {
          this.running.set(false);
          this.toastr.error(describeHttpError(err).message);
        },
      });
  }
}
