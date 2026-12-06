import { RoleCode } from '../../../core/auth/auth.models';
import { navForRole } from './admin-layout';

describe('navForRole', () => {
  const links = (role: RoleCode | null) => navForRole(role).flatMap((s) => s.items.map((i) => i.link));

  it('shows website management, business screens and settings to admins', () => {
    expect(links(RoleCode.ADMIN)).toEqual(
      expect.arrayContaining([
        '/admin',
        '/admin/events',
        '/admin/pricing',
        '/admin/invoices',
        '/admin/transactions',
        '/admin/payments',
        '/admin/finance',
        '/admin/reports',
        '/admin/taxes/report',
        '/admin/settings/tax-rates',
        '/admin/customers',
        '/admin/products',
        '/admin/settings',
        '/admin/settings/product-categories',
        '/admin/settings/tax-categories',
        '/admin/reminders',
        '/admin/users',
        '/admin/audit-logs',
        '/admin/profile',
      ]),
    );
  });

  it('gives regular users the business screens but hides admin-only items and empty sections', () => {
    expect(links(RoleCode.USER)).toEqual(['/admin/invoices', '/admin/customers', '/admin/products', '/admin/profile']);
    expect(navForRole(RoleCode.USER).map((s) => s.title)).toEqual(['Business', 'Account']);
  });
});
