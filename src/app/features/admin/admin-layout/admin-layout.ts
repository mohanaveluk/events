import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatMenuModule } from '@angular/material/menu';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { LightboxComponent } from '../../../shared/components/lightbox/lightbox';

import { RoleCode } from '../../../core/auth/auth.models';
import { AuthService } from '../../../core/auth/auth.service';

export interface AdminNavItem {
  label: string;
  icon: string;
  link: string;
  exact: boolean;
  /** Roles that see the item; omitted = every signed-in user. */
  roles?: RoleCode[];
}

export interface AdminNavSection {
  title: string;
  items: AdminNavItem[];
}

/**
 * Navigation by section. Hiding items is a convenience: routes are guarded and the
 * API enforces the same permissions.
 */
export const ADMIN_NAV: AdminNavSection[] = [
  {
    title: 'Website',
    items: [
      { label: 'Dashboard', icon: 'dashboard', link: '/admin', exact: true, roles: [RoleCode.ADMIN] },
      { label: 'Manage Events', icon: 'event_note', link: '/admin/events', exact: true, roles: [RoleCode.ADMIN] },
      { label: 'Add Event', icon: 'add_circle', link: '/admin/events/new', exact: false, roles: [RoleCode.ADMIN] },
      { label: 'Pricing Packages', icon: 'sell', link: '/admin/pricing', exact: false, roles: [RoleCode.ADMIN] },
    ],
  },
  {
    title: 'Business',
    items: [
      { label: 'Invoices', icon: 'receipt_long', link: '/admin/invoices', exact: false },
      { label: 'Transactions', icon: 'work_history', link: '/admin/transactions', exact: false, roles: [RoleCode.ADMIN] },
      { label: 'Payments', icon: 'payments', link: '/admin/payments', exact: false, roles: [RoleCode.ADMIN] },
      { label: 'Finance', icon: 'insights', link: '/admin/finance', exact: false, roles: [RoleCode.ADMIN] },
      { label: 'Reports', icon: 'assessment', link: '/admin/reports', exact: false, roles: [RoleCode.ADMIN] },
      { label: 'Tax Report', icon: 'request_quote', link: '/admin/taxes/report', exact: false, roles: [RoleCode.ADMIN] },
      { label: 'Customers', icon: 'groups', link: '/admin/customers', exact: false },
      { label: 'Products & Services', icon: 'inventory_2', link: '/admin/products', exact: false },
    ],
  },
  {
    title: 'Settings',
    items: [
      { label: 'Company', icon: 'storefront', link: '/admin/settings', exact: true, roles: [RoleCode.ADMIN] },
      {
        label: 'Product Categories',
        icon: 'category',
        link: '/admin/settings/product-categories',
        exact: false,
        roles: [RoleCode.ADMIN],
      },
      {
        label: 'Tax Categories',
        icon: 'percent',
        link: '/admin/settings/tax-categories',
        exact: false,
        roles: [RoleCode.ADMIN],
      },
      {
        label: 'Tax Rates',
        icon: 'account_balance',
        link: '/admin/settings/tax-rates',
        exact: false,
        roles: [RoleCode.ADMIN],
      },
      { label: 'Overdue Reminders', icon: 'notifications_active', link: '/admin/reminders', exact: false, roles: [RoleCode.ADMIN] },
      { label: 'Users', icon: 'manage_accounts', link: '/admin/users', exact: false, roles: [RoleCode.ADMIN] },
      { label: 'Audit Log', icon: 'history', link: '/admin/audit-logs', exact: false, roles: [RoleCode.ADMIN] },
    ],
  },
  {
    title: 'Account',
    items: [{ label: 'My Profile', icon: 'person', link: '/admin/profile', exact: false }],
  },
];

/** Sections and items visible to the given role (empty sections dropped). */
export const navForRole = (role: RoleCode | null): AdminNavSection[] =>
  ADMIN_NAV.map((section) => ({
    ...section,
    items: section.items.filter((item) => !item.roles || (role !== null && item.roles.includes(role))),
  })).filter((section) => section.items.length > 0);

@Component({
  selector: 'app-admin-layout',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, MatMenuModule, LightboxComponent],
  templateUrl: './admin-layout.html',
  styleUrl: './admin-layout.scss',
})
export class AdminLayoutComponent {
  protected readonly auth = inject(AuthService);
  protected readonly sidebarOpen = signal(false);
  protected readonly signingOut = signal(false);

  protected readonly nav = computed(() => navForRole(this.auth.role()));
  protected readonly roleLabel = computed(() => (this.auth.isAdmin() ? 'Administrator' : 'User'));

  toggleSidebar(): void {
    this.sidebarOpen.update((v) => !v);
  }

  closeSidebar(): void {
    this.sidebarOpen.set(false);
  }

  signOut(): void {
    this.signingOut.set(true);
    this.auth.logout().subscribe();
  }
}
