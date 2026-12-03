import { RoleCode } from '../../../core/auth/auth.models';
import { navForRole } from './admin-layout';

describe('navForRole', () => {
  const links = (role: RoleCode | null) => navForRole(role).flatMap((s) => s.items.map((i) => i.link));

  it('shows website management to admins', () => {
    expect(links(RoleCode.ADMIN)).toEqual(
      expect.arrayContaining(['/admin', '/admin/events', '/admin/pricing', '/admin/profile']),
    );
  });

  it('hides admin-only items and empty sections from regular users', () => {
    expect(links(RoleCode.USER)).toEqual(['/admin/profile']);
    expect(navForRole(RoleCode.USER).map((s) => s.title)).toEqual(['Account']);
  });
});
