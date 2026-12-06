import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';

import { AuditEntry } from '../../../core/api/admin.models';
import { diffValues, humanize } from './audit-diff';

/** One audit entry: who, when, from where, and the values before and after. */
@Component({
  selector: 'app-audit-entry-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatDialogModule, DatePipe],
  styleUrls: ['../back-office.scss'],
  template: `
    <div class="ae">
      <h2 mat-dialog-title>{{ humanize(e.action) }} · {{ e.entityType }}</h2>
      <dl class="ae__meta">
        <dt>When</dt>
        <dd>{{ e.createdAt | date: 'MMM d, y, h:mm:ss a' }}</dd>
        <dt>By</dt>
        <dd>{{ e.user ? e.user.firstName + ' ' + e.user.lastName + ' (' + e.user.email + ')' : 'System or anonymous' }}</dd>
        <dt>Module</dt>
        <dd>{{ humanize(e.module) }}</dd>
        <dt>Record</dt>
        <dd class="mono">{{ e.entityId ?? '—' }}</dd>
        @if (e.ipAddress) {
          <dt>IP address</dt>
          <dd class="mono">{{ e.ipAddress }}</dd>
        }
        @if (e.userAgent) {
          <dt>Browser</dt>
          <dd class="ae__ua">{{ e.userAgent }}</dd>
        }
        @if (e.requestId) {
          <dt>Request</dt>
          <dd class="mono">{{ e.requestId }}</dd>
        }
      </dl>

      @if (rows().length) {
        <div class="ae__table">
          <table>
            <thead>
              <tr>
                <th>Field</th>
                @if (e.oldValues) { <th>Before</th> }
                @if (e.newValues) { <th>{{ e.oldValues ? 'After' : 'Value' }}</th> }
              </tr>
            </thead>
            <tbody>
              @for (r of rows(); track r.key) {
                <tr [class.changed]="r.changed">
                  <th scope="row" class="mono">{{ r.key }}</th>
                  @if (e.oldValues) { <td>{{ r.before ?? '—' }}</td> }
                  @if (e.newValues) { <td>{{ r.after ?? '—' }}</td> }
                </tr>
              }
            </tbody>
          </table>
        </div>
        @if (changedCount() > 0) {
          <p class="muted">{{ changedCount() }} {{ changedCount() === 1 ? 'field' : 'fields' }} changed, highlighted and listed first.</p>
        }
      } @else {
        <p class="muted">No values were recorded for this entry.</p>
      }

      <div class="ae__actions">
        <button type="button" class="btn-ghost" (click)="ref.close()">Close</button>
      </div>
    </div>
  `,
  styles: `
    .ae { padding: 24px; width: min(760px, 94vw); }
    h2 { margin: 0 0 12px; padding: 0; font-size: 1.2rem; }
    .ae__meta { display: grid; grid-template-columns: 110px 1fr; gap: 6px 14px; margin: 0 0 16px; font-size: 0.88rem; }
    .ae__meta dt { color: var(--brand-muted); }
    .ae__meta dd { margin: 0; word-break: break-word; }
    .ae__ua { font-size: 0.8rem; color: var(--brand-muted); }
    .mono { font-family: ui-monospace, Consolas, monospace; font-size: 0.82rem; }
    .ae__table { max-height: 46vh; overflow: auto; border: 1px solid #eee6d6; border-radius: 10px; }
    table { width: 100%; border-collapse: collapse; font-size: 0.85rem; }
    thead th { position: sticky; top: 0; background: #faf7f0; text-align: left; font-weight: 600; padding: 8px 10px; color: var(--brand-muted); }
    td, tbody th { padding: 7px 10px; border-top: 1px solid #f1ebdd; vertical-align: top; word-break: break-word; text-align: left; font-weight: 400; }
    tr.changed { background: #fdf6e3; }
    tr.changed th { font-weight: 600; }
    p.muted { color: var(--brand-muted); font-size: 0.84rem; margin: 10px 0 0; }
    .ae__actions { display: flex; justify-content: flex-end; margin-top: 18px; }
  `,
})
export class AuditEntryDialogComponent {
  protected readonly e = inject<AuditEntry>(MAT_DIALOG_DATA);
  protected readonly ref = inject(MatDialogRef<AuditEntryDialogComponent>);
  protected readonly humanize = humanize;
  protected readonly rows = computed(() => diffValues(this.e.oldValues, this.e.newValues));
  protected readonly changedCount = computed(() => this.rows().filter((r) => r.changed).length);
}
