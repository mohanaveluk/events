import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSortModule, Sort } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { ActivatedRoute, Router } from '@angular/router';
import { debounceTime, distinctUntilChanged } from 'rxjs';

import { AuditLogsApi } from '../../../core/api/admin.api';
import { AuditEntry, AuditQuery } from '../../../core/api/admin.models';
import { AuditEntryDialogComponent } from './audit-entry-dialog';
import { dayBound, humanize } from './audit-diff';

const SORT_FIELDS: Record<string, string> = { when: 'createdAt', action: 'action', module: 'module', entity: 'entityType' };

/** The audit trail: every recorded change, sign-in and financial action, newest first. Read-only. */
@Component({
  selector: 'app-audit-log',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, MatTableModule, MatPaginatorModule, MatSortModule, MatProgressBarModule],
  templateUrl: './audit-log.html',
  styleUrls: ['../back-office.scss', '../invoices/invoices.scss'],
  styles: `
    .dates { display: flex; gap: 6px; align-items: center; color: var(--brand-muted); font-size: 0.85rem; }
    .dates input { padding: 8px 10px; border: 1.5px solid #e4ddcd; border-radius: 10px; font: inherit; color: var(--brand-ink); }
    .pinned { display: flex; flex-wrap: wrap; gap: 8px; margin: -6px 0 14px; }
    .pin { display: inline-flex; align-items: center; gap: 6px; padding: 4px 6px 4px 12px; border-radius: 999px; background: #fbf6e8; color: #6b5420; font-size: 0.84rem; }
    .pin button { border: 0; background: none; cursor: pointer; color: inherit; display: inline-flex; padding: 2px; border-radius: 50%; }
    .pin button:hover { background: rgba(0,0,0,0.06); }
    .pin .material-icons { font-size: 16px; }
    .mono { font-family: ui-monospace, Consolas, monospace; font-size: 0.8rem; }
    .when { white-space: nowrap; }
  `,
})
export class AuditLogComponent {
  private readonly api = inject(AuditLogsApi);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly params = inject(ActivatedRoute).snapshot.queryParamMap;

  protected readonly columns = ['when', 'user', 'action', 'module', 'entity'];
  protected readonly humanize = humanize;
  protected readonly facets = rxResource({ stream: () => this.api.facets() });

  protected readonly search = signal('');
  protected readonly module = signal(this.params.get('module') ?? '');
  protected readonly action = signal(this.params.get('action') ?? '');
  protected readonly entityType = signal(this.params.get('entityType') ?? '');
  /** Pinned from a deep link (a user's activity, a record's history). */
  protected readonly entityId = signal(this.params.get('entityId') ?? '');
  protected readonly userId = signal(this.params.get('userId') ?? '');
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly pageIndex = signal(0);
  protected readonly pageSize = signal(50);
  protected readonly sort = signal<Sort>({ active: 'when', direction: 'desc' });

  private readonly debouncedSearch = toSignal(toObservable(this.search).pipe(debounceTime(300), distinctUntilChanged()), {
    initialValue: '',
  });

  private readonly query = computed<AuditQuery>(() => {
    const s = this.sort();
    const field = SORT_FIELDS[s.active] ?? 'createdAt';
    return {
      page: this.pageIndex() + 1,
      pageSize: this.pageSize(),
      sort: s.direction === 'asc' ? field : `-${field}`,
      search: this.debouncedSearch().trim() || undefined,
      module: this.module() || undefined,
      action: this.action() || undefined,
      entityType: this.entityType() || undefined,
      entityId: this.entityId() || undefined,
      userId: this.userId() || undefined,
      from: dayBound(this.from(), 'from'),
      to: dayBound(this.to(), 'to'),
    };
  });

  protected readonly result = rxResource({ params: () => this.query(), stream: ({ params }) => this.api.list(params) });
  protected readonly rows = computed<AuditEntry[]>(() => this.result.value()?.items ?? []);
  protected readonly total = computed(() => this.result.value()?.total ?? 0);

  /** The pinned user's name, from the first row once loaded. */
  protected readonly pinnedUser = computed(() => {
    const u = this.rows().find((r) => r.user?.id === this.userId())?.user;
    return u ? `${u.firstName} ${u.lastName}` : 'one user';
  });

  protected set(which: 'module' | 'action' | 'entityType' | 'from' | 'to' | 'search', value: string): void {
    this[which].set(value);
    this.pageIndex.set(0);
  }

  protected unpin(which: 'entityId' | 'userId'): void {
    this[which].set('');
    this.pageIndex.set(0);
    this.router.navigate([], { queryParams: { [which]: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected clear(): void {
    for (const s of [this.search, this.module, this.action, this.entityType, this.from, this.to]) s.set('');
    this.pageIndex.set(0);
  }

  protected readonly filtered = computed(
    () => !!(this.debouncedSearch().trim() || this.module() || this.action() || this.entityType() || this.from() || this.to()),
  );

  onSort(sort: Sort): void {
    this.sort.set(sort.direction ? sort : { active: 'when', direction: 'desc' });
    this.pageIndex.set(0);
  }

  onPage(e: PageEvent): void {
    this.pageIndex.set(e.pageIndex);
    this.pageSize.set(e.pageSize);
  }

  open(entry: AuditEntry): void {
    this.dialog.open(AuditEntryDialogComponent, { data: entry, autoFocus: 'dialog' });
  }

  showRecord(entry: AuditEntry, ev: Event): void {
    ev.stopPropagation();
    if (!entry.entityId) return;
    this.entityId.set(entry.entityId);
    this.pageIndex.set(0);
    this.router.navigate([], { queryParams: { entityId: entry.entityId }, queryParamsHandling: 'merge', replaceUrl: true });
  }
}
