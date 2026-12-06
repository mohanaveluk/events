import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSortModule, Sort } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { debounceTime, distinctUntilChanged, filter, Observable, switchMap } from 'rxjs';

import { UsersApi } from '../../../core/api/admin.api';
import { AdminUser, UserQuery } from '../../../core/api/admin.models';
import { describeHttpError } from '../../../core/api/api.models';
import { AuthService } from '../../../core/auth/auth.service';
import { RoleCode } from '../../../core/auth/auth.models';
import { ConfirmService } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { UserDialogComponent } from './user-dialog';
import { userActions, userState } from './user-state';

type StatusFilter = 'active' | 'inactive' | 'all';

const SORT_FIELDS: Record<string, string> = { name: 'firstName', email: 'email', lastLogin: 'lastLoginAt', created: 'createdAt' };

@Component({
  selector: 'app-user-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink, MatTableModule, MatPaginatorModule, MatSortModule, MatProgressBarModule, MatMenuModule],
  templateUrl: './user-list.html',
  styleUrls: ['../back-office.scss', '../invoices/invoices.scss'],
  styles: `
    .self { margin-left: 6px; vertical-align: middle; }
    .nowrap { white-space: nowrap; }
    .row-menu { background: none; border: 0; cursor: pointer; color: var(--brand-muted); padding: 4px; border-radius: 8px; }
    .row-menu:hover { background: var(--brand-secondary); color: var(--brand-ink); }
    td.actions { width: 48px; text-align: right; }
    .data-table tr.mat-mdc-row { cursor: default; }
    .menu-icon { font-size: 20px; margin-right: 10px; vertical-align: middle; color: var(--brand-muted); }
  `,
})
export class UserListComponent {
  private readonly api = inject(UsersApi);
  private readonly dialog = inject(MatDialog);
  private readonly confirm = inject(ConfirmService);
  private readonly toastr = inject(ToastrService);
  private readonly auth = inject(AuthService);

  protected readonly columns = ['name', 'role', 'status', 'lastLogin', 'actions'];
  protected readonly state = userState;
  protected readonly ADMIN = RoleCode.ADMIN;

  protected readonly search = signal('');
  protected readonly role = signal<RoleCode | ''>('');
  protected readonly status = signal<StatusFilter>('all');
  protected readonly pageIndex = signal(0);
  protected readonly pageSize = signal(25);
  protected readonly sort = signal<Sort>({ active: 'created', direction: 'desc' });

  private readonly debouncedSearch = toSignal(toObservable(this.search).pipe(debounceTime(300), distinctUntilChanged()), {
    initialValue: '',
  });

  private readonly query = computed<UserQuery>(() => {
    const s = this.sort();
    const field = SORT_FIELDS[s.active] ?? 'createdAt';
    const status = this.status();
    return {
      page: this.pageIndex() + 1,
      pageSize: this.pageSize(),
      sort: s.direction === 'asc' ? field : `-${field}`,
      search: this.debouncedSearch().trim() || undefined,
      role: this.role() || undefined,
      isActive: status === 'all' ? undefined : status === 'active',
    };
  });

  protected readonly result = rxResource({ params: () => this.query(), stream: ({ params }) => this.api.list(params) });
  protected readonly rows = computed<AdminUser[]>(() => this.result.value()?.items ?? []);
  protected readonly total = computed(() => this.result.value()?.total ?? 0);
  protected readonly filtered = computed(() => !!this.debouncedSearch().trim() || !!this.role() || this.status() !== 'all');

  /** Self-registered accounts waiting for an admin to activate them (on the visible page). */
  protected readonly awaiting = computed(() => this.rows().filter((u) => userState(u).label === 'Awaiting approval').length);

  protected isSelf(u: AdminUser): boolean {
    return u.id === this.auth.user()?.id;
  }

  protected actions(u: AdminUser) {
    return userActions(u, this.isSelf(u));
  }

  onSearch(value: string): void {
    this.search.set(value);
    this.pageIndex.set(0);
  }

  onRole(value: string): void {
    this.role.set(value as RoleCode | '');
    this.pageIndex.set(0);
  }

  onStatus(value: string): void {
    this.status.set(value as StatusFilter);
    this.pageIndex.set(0);
  }

  onSort(sort: Sort): void {
    this.sort.set(sort.direction ? sort : { active: 'created', direction: 'desc' });
    this.pageIndex.set(0);
  }

  onPage(e: PageEvent): void {
    this.pageIndex.set(e.pageIndex);
    this.pageSize.set(e.pageSize);
  }

  create(): void {
    this.openDialog(null);
  }

  edit(u: AdminUser): void {
    this.openDialog(u);
  }

  private openDialog(user: AdminUser | null): void {
    this.dialog
      .open<UserDialogComponent, AdminUser | null, AdminUser>(UserDialogComponent, { data: user, autoFocus: 'first-tabbable' })
      .afterClosed()
      .pipe(filter((saved): saved is AdminUser => !!saved))
      .subscribe((saved) => {
        this.toastr.success(user ? `${saved.firstName} ${saved.lastName} updated.` : `${saved.firstName} ${saved.lastName} can now sign in.`);
        if (!user && !saved.isActive) this.toastr.info('The account is inactive until you activate it.');
        this.result.reload();
      });
  }

  setActive(u: AdminUser, isActive: boolean): void {
    const name = `${u.firstName} ${u.lastName}`;
    this.confirmThen(
      isActive
        ? { title: `Activate ${name}?`, message: `${u.email} will be able to sign in.`, confirmText: 'Activate', icon: 'how_to_reg' }
        : {
            title: `Deactivate ${name}?`,
            message: 'They are signed out everywhere and cannot sign in until reactivated. Their records and history are kept.',
            confirmText: 'Deactivate',
            danger: true,
            icon: 'person_off',
          },
      () => this.api.setStatus(u.id, isActive),
      () => `${name} ${isActive ? 'activated' : 'deactivated'}.`,
    );
  }

  unlock(u: AdminUser): void {
    this.confirmThen(
      {
        title: `Unlock ${u.firstName} ${u.lastName}?`,
        message: 'The account was locked after repeated failed sign-ins. Unlocking lets them try again now.',
        confirmText: 'Unlock',
        icon: 'lock_open',
      },
      () => this.api.unlock(u.id),
      () => 'Account unlocked.',
    );
  }

  sendReset(u: AdminUser): void {
    this.confirmThen(
      {
        title: 'Send a password reset link?',
        message: `${u.email} gets the same email as "Forgot password": a link to choose a new password. Their current password keeps working until they do.`,
        confirmText: 'Send link',
        icon: 'mail_lock',
      },
      () => this.api.sendPasswordReset(u.id),
      (r) => (r.emailed ? `Reset link sent to ${u.email}.` : null),
      (r) => {
        if (!r.emailed) this.toastr.warning('Email is turned off on this server, so no link was sent.');
      },
    );
  }

  private confirmThen<T>(
    options: Parameters<ConfirmService['ask']>[0],
    action: () => Observable<T>,
    success: (r: T) => string | null,
    after?: (r: T) => void,
  ): void {
    this.confirm
      .ask(options)
      .pipe(
        filter(Boolean),
        switchMap(() => action()),
      )
      .subscribe({
        next: (r) => {
          const message = success(r);
          if (message) this.toastr.success(message);
          after?.(r);
          this.result.reload();
        },
        error: (err) => this.toastr.error(describeHttpError(err).message),
      });
  }
}
